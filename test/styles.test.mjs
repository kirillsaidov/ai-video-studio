import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import { studio, browser, sleep, ROOT } from './helpers.mjs';
import { pretend, canLock } from './blender.mjs';
const at = fs.mkdtempSync(os.tmpdir() + '/video-studio-test-blender-'),
  s = await studio({ env: { BLENDER: pretend(at) } });
after(async () => {
  await s.close();
  fs.rmSync(at, { recursive: true, force: true });
});
const names = [
  'stickman',
  'characters',
  'maps',
  'whiteboard',
  'realistic',
  'anime',
  'papercut',
  'blueprint',
  'pixel',
  'bold',
  'isometric',
  'newspaper',
  ...(canLock ? ['3d'] : []),
];
test('every style is complete, and its example has no problems', async () => {
  if (canLock) assert.equal((await s.api('do/blender.test', {})).status, 200);
  const l = (await s.api('do/styles.list', {})).styles.filter(x => canLock || x.name !== '3d');
  assert.deepEqual(
    l.map(x => x.name),
    ['studio', ...names],
  );
  await Promise.all(
    names.map(async n => {
      for (const f of ['STYLE.md', 'preview.jpg', 'style.css', 'parts.js'])
        assert.ok(fs.statSync(`${ROOT}/styles/${n}/${f}`).size > 50, n + ' ' + f);
      assert.equal((await fetch(`${s.url}/api/styles/${n}/picture`)).headers.get('content-type'), 'image/jpeg');
      assert.equal((await s.cli(['new', n, '--style', n])).code, 0);
      fs.cpSync(`${ROOT}/styles/${n}/example`, s.video(n), { recursive: true });
      const r = await s.cli(['review', n]);
      assert.match(r.out, /No problems found/, n + ': ' + r.out + r.err);
    }),
  );
});
test('your own style: copy, change, use, delete', async () => {
  const D = (a, x) => s.api('do/' + a, x);
  assert.equal((await D('styles.copy', { from: 'maps', name: 'atlas', label: 'My atlas' })).status, 200);
  assert.equal(
    (
      await D('styles.write', {
        style: 'atlas',
        file: 'style.css',
        text: fs.readFileSync(ROOT + '/styles/maps/style.css', 'utf8') + '\n:root{--land:#335533}',
      })
    ).status,
    200,
  );
  assert.equal((await D('styles.write', { style: 'maps', file: 'STYLE.md', text: 'x' })).status, 400);
  await s.cli(['new', 'own', '--style', 'atlas']);
  fs.cpSync(ROOT + '/styles/maps/example', s.video('own'), { recursive: true });
  assert.match((await s.cli(['review', 'own'])).out, /No problems found/);
  assert.equal((await D('styles.delete', { style: 'atlas', confirm: true })).status, 200);
  assert.equal((await s.api('projects/own')).status, 200);
});
test('wrong names are explained', async () => {
  await s.cli(['new', 'bad', '--style', 'maps']);
  fs.writeFileSync(s.video('bad') + '/scenes.js', "scene(c=>{const m=P.map(c);m.pin('Germny','x',0)});scene(c=>{})");
  const r = await s.cli(['review', 'bad']);
  assert.match(r.out + r.err, /There is no country "Germny".*Germany/);
});
test('the look of a generated video goes into every request', async () => {
  await s.api('do/look.set', {
    project: 'anime',
    words: 'autumn evening',
    characters: [{ name: 'Yuna', words: 'a yellow raincoat' }],
  });
  const r = await s.cli(['image', 'anime', 'Yuna looks at the sea', '--yes']);
  assert.equal(r.code, 0, r.err);
  const q = JSON.stringify(s.mock.log.filter(x => x.p === '/or/images').at(-1).x);
  for (const t of ['yellow raincoat', 'autumn evening', 'Anime illustration', 'Avoid']) assert.ok(q.includes(t), t);
});
test('the look can be written on the Project page', async () => {
  const { p, errors, close } = await browser(s.url + '/#/anime');
  try {
    await p.click('[data-view=project]');
    await p.waitForSelector('.lookform');
    assert.match(await p.inputValue('.lookform textarea >> nth=1'), /Yuna: a yellow raincoat/);
    await p.fill('.lookform textarea >> nth=1', 'Yuna: a red coat\nBen: a tall man');
    await p.click('text=Save look');
    await p.waitForSelector('.lookform >> text=Saved.');
    assert.equal((await s.api('do/look.get', { project: 'anime' })).characters[1].name, 'Ben');
    await p.shot('look');
    await p.goto(s.url + '/#/maps');
    await sleep(800);
    await p.click('[data-view=project]');
    await p.waitForSelector('text=Organize');
    assert.equal(await p.locator('.lookform').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
