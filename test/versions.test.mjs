// Everything is saved by itself; versions are what one can go back to. Nothing may get lost on the way.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ready } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  rd = (n, f) => fs.readFileSync(`${s.video(n)}/${f}`, 'utf8'),
  SCRIPT = '## 1. One\n\nHi everyone. This is the second sentence.\n';
const make = async n => {
  await s.api('projects', { name: n });
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', SCRIPT);
  fs.writeFileSync(s.video(n) + '/scenes.js', 'scene(c=>{c.add("<b>Hi</b>")});\n');
};
const speak = async n => {
  const l = (await s.api('projects/' + n)).scenes[0].lines,
    b = new Int16Array(48000 * 6);
  for (let i = 0; i < b.length; i++) b[i] = Math.sin(i * 0.05) * 9000;
  const { id } = await s.api(`projects/${n}/takes`, { scene: 1, first: 0, from: 0, lines: l });
  await s.api(`projects/${n}/takes/${id}?at=0`, new Uint8Array(b.buffer));
  return s.api(`projects/${n}/takes/${id}/finish`, { stop: 6 });
};
test('going back brings back texts, timeline and recordings, and can be taken back', async () => {
  await make('v');
  assert.deepEqual((await s.api('projects/v')).saved.changed, false);
  await act('timeline.edit', { project: 'v', operations: { op: 'title', text: 'Kept', time: 0 } });
  await speak('v');
  assert.equal((await s.api('projects/v')).saved.changed, true);
  const a = await act('versions.save', { project: 'v', name: 'Good' });
  assert.equal((await s.api('projects/v')).saved.changed, false);
  assert.equal((await act('versions.save', { project: 'v' })).same, true);
  await act('timeline.edit', { project: 'v', operations: { op: 'title', text: 'Not kept', time: 3 } });
  await act('text.write', { project: 'v', file: 'SCRIPT.md', text: '## 1. Other\n\nBroken.\n' });
  await act('text.write', { project: 'v', file: 'notes/new.md', text: 'x' });
  await act('voice.remove', { project: 'v', scene: 1, sentence: 1 }).catch(() => {});
  const wavs = () => fs.readdirSync(s.video('v') + '/audio/01').filter(f => f.endsWith('.wav')).length,
    n = wavs(),
    ver = JSON.parse(rd('v', 'layers.json')).version;
  await act('versions.restore', { project: 'v' });
  assert.equal(rd('v', 'SCRIPT.md'), SCRIPT);
  const e = JSON.parse(rd('v', 'layers.json'));
  assert.deepEqual(
    e.over.map(o => o.text),
    ['Kept'],
  );
  assert.ok(e.version > ver, 'an open page notices the change');
  assert.ok(!fs.existsSync(s.video('v') + '/notes/new.md'));
  assert.equal(wavs(), n);
  const p = await s.api('projects/v');
  assert.equal(p.scenes[0].recorded.filter(Boolean).length, 2);
  assert.equal(p.saved.changed, false);
  const l = (await act('versions.list', { project: 'v' })).versions,
    before = l.find(x => /Before/.test(x.name));
  assert.equal(l.find(x => x.current).id, a.id);
  await act('versions.restore', { project: 'v', version: before.id });
  assert.match(rd('v', 'SCRIPT.md'), /Broken/);
  assert.ok(fs.existsSync(s.video('v') + '/notes/new.md'));
  await assert.rejects(act('versions.restore', { project: 'v', version: '../../x' }), /no such version/);
  assert.equal(
    (await act('timeline.edit', { project: 'v', operations: { op: 'title', text: 'Goes on', time: 0 } })).ids.length,
    1,
  );
});
test('versions never leave the project, and old ones make room', async () => {
  await make('many');
  await s.api('projects/many');
  fs.writeFileSync(s.dir + '/outside.d', 'secret');
  fs.mkdirSync(s.video('many') + '/code', { recursive: true });
  fs.symlinkSync(s.dir + '/outside.d', s.video('many') + '/code/link.d');
  await act('versions.save', { project: 'many', name: 'Named' });
  for (let i = 0; i < 64; i++) {
    fs.writeFileSync(s.video('many') + '/PLAN.md', 'plan ' + i);
    await act('versions.save', { project: 'many' });
  }
  const l = (await act('versions.list', { project: 'many' })).versions;
  assert.equal(l.length, 60);
  assert.ok(l.some(v => v.name === 'Named'));
  await act('versions.restore', { project: 'many', version: l.at(-1).id });
  assert.equal(fs.readFileSync(s.dir + '/outside.d', 'utf8'), 'secret');
  assert.ok(!(await s.cli(['do', 'projects.export', '{"project":"many"}'])).out.includes('.versions'));
});
test('the page: saved, Ctrl+S, silent leaving, and a question if something is not saved', async () => {
  await make('page');
  const { p, errors, close } = await browser(s.url + '/#/page');
  const saved = () => p.waitForFunction(() => document.querySelector('#save').disabled),
    changed = () => p.waitForFunction(() => !document.querySelector('#save').disabled),
    add = () => act('timeline.edit', { project: 'page', operations: { op: 'title', text: 'T', time: 0 } }),
    count = () =>
      fs.existsSync(s.video('page') + '/layers.json') ? JSON.parse(rd('page', 'layers.json')).over.length : 0,
    button = t => p.click(`dialog.question button:text-is("${t}")`);
  try {
    await ready(p);
    await saved();
    assert.equal(await p.textContent('#saved'), 'Saved');
    // leaving without changes asks nothing
    await p.click('#back');
    await p.waitForSelector('#home:not([hidden])');
    assert.equal(await p.$$eval('dialog.question', l => l.length), 0);
    await p.goto(s.url + '/#/page');
    await ready(p);
    await p.click('[data-view=tracks]');
    await p.click('#film .add');
    await p.click('.menu >> text="Title"');
    await changed();
    await p.keyboard.press('Control+s');
    await saved();
    assert.equal(count(), 1);
    // leaving with changes asks nothing either, and what changed can be found in the versions
    await add();
    await changed();
    const n = (await act('versions.list', { project: 'page' })).versions.length;
    await p.click('#back');
    await p.waitForSelector('#home:not([hidden])');
    assert.equal(await p.$$eval('dialog.question', l => l.length), 0);
    assert.equal(count(), 2);
    const l = await act('versions.list', { project: 'page' });
    assert.deepEqual([l.versions.length, l.versions[0].auto, l.changed], [n + 1, true, false]);
    await p.goto(s.url + '/#/page');
    await ready(p);
    await saved();
    // the list of versions
    await p.click('#versionsbtn button');
    await p.waitForSelector('dialog.versions li');
    await p.shot('versions');
    await p.locator('dialog.versions li:last-child button').click();
    await p.waitForFunction(() => !document.querySelector('dialog.versions'));
    assert.ok(!fs.existsSync(s.video('page') + '/layers.json') || count() === 0);
    // the studio is gone: the page says so
    await p.click('[data-view=tracks]');
    await p.route('**/api/projects/page/edit', r => r.abort());
    await p.click('#film .add');
    await p.click('.menu >> text="Title"');
    await p.waitForFunction(() => document.querySelector('#saved').textContent === 'Not saved');
    // now there is a reason to ask
    const buttons = () =>
      p.$$eval('dialog.question menu button', l =>
        l.map(b => {
          const r = b.getBoundingClientRect();
          return [b.textContent, Math.round(r.x), Math.round(r.y), Math.round(r.width)];
        }),
      );
    await p.click('#back');
    await p.waitForSelector('dialog.question');
    await p.waitForTimeout(100);
    await p.shot('leave');
    let q = await buttons();
    assert.deepEqual(
      q.map(b => b[0]),
      ['Stay', 'Leave without saving', 'Try again'],
    );
    assert.ok(q[0][2] === q[1][2] && q[1][2] === q[2][2] && q[0][1] < q[1][1] && q[1][1] < q[2][1], 'side by side');
    await p.setViewportSize({ width: 380, height: 800 });
    await p.waitForTimeout(200);
    await p.shot('leave-narrow');
    q = await buttons();
    assert.ok(q[0][3] === q[1][3] && q[1][3] === q[2][3] && q[2][2] < q[1][2] && q[1][2] < q[0][2], 'below each other');
    await p.setViewportSize({ width: 1600, height: 900 });
    await button('Stay');
    assert.match(p.url(), /#\/page\/tracks$/);
    await p.click('#back');
    await button('Try again');
    await p.waitForTimeout(300);
    await p.waitForSelector('dialog.question'); // still not possible
    const k = count();
    await p.unroute('**/api/projects/page/edit');
    await button('Try again');
    await p.waitForSelector('#home:not([hidden])');
    assert.equal(count(), k + 1, 'the change arrived after all');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
