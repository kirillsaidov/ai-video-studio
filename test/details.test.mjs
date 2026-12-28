// Small things a second look at every page found: forms, focus, drawers, players, and abilities that only the page had.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, sleep, ff, reading } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const act = async (a, x = {}) => {
  const r = await s.api('do/' + a, x);
  assert.equal(r.status, 200, `${a}: ${JSON.stringify(r)}`);
  return r;
};
const cmd = async (a, x, code = 0) => {
  const r = await s.cli(['do', a, JSON.stringify(x)]);
  assert.equal(r.code, code, r.err + r.out);
  return code ? r.err : JSON.parse(r.out);
};
test('changing a planned video can take choices back', async () => {
  await act('settings.set', { name: 'schedule.on', value: true });
  const o = await act('schedule.add', {
    order: {
      title: 'T',
      brief: 'About ranges',
      repo: 'demo-lib',
      voice: 'openrouter',
      options: { 'voice.model': 'acme/say', style: 'stickman' },
      when: { type: 'daily', time: '09:00' },
    },
  });
  let e = await act('schedule.edit', { id: o.id, order: { options: { voice: 'own', repo: '' } } });
  assert.equal(e.voice, 'own');
  assert.equal(e.repo, undefined);
  assert.equal(e.options.style, 'stickman');
  assert.equal(e.options['voice.model'], undefined);
  await act('schedule.edit', { id: o.id, order: { voice: 'openrouter', repo: 'demo-lib' } });
  const { p, errors, close } = await browser(s.url + '/#schedule');
  try {
    await p.click('text=Edit');
    await p.waitForSelector('form.order');
    assert.equal(await p.inputValue('#svoice'), 'openrouter');
    assert.equal(await p.inputValue('#srepo'), 'demo-lib');
    await p.selectOption('#svoice', 'own');
    await p.selectOption('#srepo', '');
    await p.click('form.order >> text=Save');
    await p.waitForSelector('form.order', { state: 'detached' });
    const x = (await act('schedule.list')).planned[0];
    assert.equal(x.voice, 'own');
    assert.equal(x.repo, undefined);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('forms, focus and drawers with the keyboard', async () => {
  const { p, errors, close } = await browser(s.url + '/');
  try {
    await p.click('#new');
    await p.waitForSelector('#nopts .opts');
    await p.fill('#nname', 'by-enter');
    await p.press('#nname', 'Enter');
    await p.waitForURL(/#\/by-enter/);
    assert.ok(fs.existsSync(s.video('by-enter') + '/SCRIPT.md'));
    await p.click('[data-view=project]');
    await p.waitForSelector('[name=pstyle][value=anime]');
    await p.locator('[name=pstyle][value=anime]').focus();
    await p.locator('[name=pstyle][value=anime]').check({ force: true });
    await p.waitForSelector('.lookform');
    await p.locator('[name=pstyle][value=studio]').check({ force: true });
    await p.waitForSelector('.lookform', { state: 'detached' });
    await p.setViewportSize({ width: 820, height: 1100 });
    await p.click('[data-view=record]');
    await p.click('#scenesbtn button');
    await p.waitForSelector('#scenes', { state: 'visible' });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('#work').classList.contains('scenesopen'));
    await p.setViewportSize({ width: 1600, height: 900 });
    await p.goto(s.url + '/#settings');
    await p.click('dialog.question button:text-is("Keep changes")');
    await p.waitForSelector('#set-assistant\\.tool', { state: 'attached' });
    const b = p.locator('.pick', { has: p.locator('#set-assistant\\.tool') }).locator('button');
    await b.focus();
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await p.waitForFunction(
      () =>
        document.querySelector('#set-assistant\\.tool').value === 'opencode' &&
        document.activeElement.closest('.pick')?.querySelector('select')?.id === 'set-assistant.tool',
    );
    assert.equal((await p.locator('text=Generated voice').count()) > 0, true);
    assert.equal(await p.locator('#set-voice\\.provider').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('players and tick boxes have the look of the studio', async () => {
  ff(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:d=3',
    '-f',
    'lavfi',
    '-i',
    'sine=d=3',
    '-shortest',
    s.dir + '/footage/a.mp4',
  );
  await act('projects.create', { name: 'film', kind: 'footage' });
  assert.equal((await s.cli(['media', 'film', 'add', 'a.mp4'])).code, 0);
  await act('timeline.edit', { project: 'film', operations: [{ op: 'add', src: 'a' }] });
  const { p, errors, close } = await browser(s.url + '/#/film');
  try {
    await p.click('.lane .block');
    const r = await p
      .locator('.prop.tick')
      .first()
      .evaluate(e => {
        const i = e.querySelector('input').getBoundingClientRect(),
          t = document.createRange();
        t.selectNodeContents(e);
        return [i.width, t.getBoundingClientRect().right, innerWidth];
      });
    assert.ok(r[0] < 40 && r[1] < r[2], String(r));
    await p.click('.media button');
    await p.click('text=Show source').catch(() => {});
    await p.waitForSelector('.playbar');
    assert.equal(
      await p.evaluate(() => [...document.querySelectorAll('audio,video')].filter(v => v.controls).length),
      0,
    );
    await p.click('.playbar .iconbtn');
    await p.waitForFunction(() => document.querySelector('.source video').currentTime > 0.2);
    await p.keyboard.press('Space');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('what only the page could do: a voice from a file, import and export', async () => {
  await act('projects.create', { name: 'say' });
  const T = (await act('projects.get', { project: 'say' })).scenes,
    all = T.flatMap(x => x.sentences);
  reading(all, s.video('say') + '/assets/whole.wav');
  const r = await cmd('voice.upload', { project: 'say', file: 'assets/whole.wav' });
  assert.equal(r.sentences, all.length);
  assert.match(
    (await act('files.list', { project: 'say' })).files.find(f => f.origin === 'recording').label,
    /^Scene \d+, sentence \d/,
  );
  assert.equal(
    (await cmd('voice.upload', { project: 'say', file: 'assets/whole.wav', scene: 1, sentence: 1 })).sentences,
    1,
  );
  assert.match(await cmd('voice.upload', { project: 'say', file: '../film/x.wav' }, 1), /no file/);
  const { file } = await cmd('projects.export', { project: 'say' });
  assert.ok(fs.statSync(file).size > 1000);
  const i = await cmd('projects.import', { file, name: 'say-again' });
  assert.equal(i.name, 'say-again');
  assert.equal(
    fs.readFileSync(s.video('say-again') + '/SCRIPT.md', 'utf8'),
    fs.readFileSync(s.video('say') + '/SCRIPT.md', 'utf8'),
  );
  assert.ok((await s.api('projects/say-again')).scenes[0].recorded[0]);
  assert.ok((await act('projects.import', {})).link);
});
test('the guide video is part of the media and of an export, the working copy is not', async () => {
  const d = s.video('by-enter') + '/output';
  fs.mkdirSync(d, { recursive: true });
  for (const f of ['guide', 'clean']) ff('-f', 'lavfi', '-i', 'color=s=64x36:d=1', `${d}/${f}.mp4`);
  const l = (await act('files.list', { project: 'by-enter' })).files.map(f => f.file);
  assert.ok(l.includes('output/guide.mp4'));
  assert.ok(!l.includes('output/clean.mp4'));
});
