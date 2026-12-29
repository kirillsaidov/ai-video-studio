import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ready, reading, ff } from './helpers.mjs';
const s = await studio();
after(() => s.close());
fs.mkdirSync(s.video('pf'), { recursive: true });
fs.writeFileSync(
  s.video('pf') + '/SCRIPT.md',
  '# x\n\n## 1. One\nFirst sentence of this scene is here. Second one is quite a bit longer than the first sentence. Third.\n\nFourth sentence after a paragraph. Fifth and last sentence of all.\n\n## 2. Two\nOnly one sentence.\n',
);
fs.writeFileSync(
  s.video('pf') + '/scenes.js',
  "scene(c=>{P.title(c,{text:'One'})});scene(c=>{P.title(c,{text:'Two'})});",
);
const proj = () => s.api('projects/pf');
test('upload, edit, undo and remove', async () => {
  const T = (await proj()).scenes[0].lines.map(l => l.text);
  reading(T, s.dir + '/scene.wav');
  ff('-f', 'lavfi', '-i', 'sine=1500:d=1.4', s.dir + '/one.m4a');
  fs.writeFileSync(s.dir + '/bad.mp3', 'not sound');
  const { p, errors, close } = await browser(s.url + '/#/pf');
  try {
    await ready(p);
    await p.click('#upload');
    await p.selectOption('#upscope', 'scene');
    await p.setInputFiles('#upfile', s.dir + '/scene.wav');
    await p.click('#upgo');
    await p.waitForSelector('#splitbox[open]');
    await p.click('#ssave');
    await p.waitForSelector('#splitbox', { state: 'hidden' });
    const a = (await proj()).scenes[0];
    assert.deepEqual(a.recorded, Array(5).fill('upload'));
    a.lines.forEach((l, i) => assert.ok(Math.abs(l.end - l.start - T[i].length / 15) < 0.3, 'length of ' + i));
    await p.click('.scene.on .lines li:nth-child(2) > button');
    await p.click('#edit');
    await p.waitForSelector('#editbox[open]');
    const w = await p.locator('#ewave').boundingBox();
    await p.mouse.move(w.x + w.width * 0.4, w.y + 50);
    await p.mouse.down();
    await p.mouse.move(w.x + w.width * 0.6, w.y + 50, { steps: 4 });
    await p.mouse.up();
    await p.shot('edit');
    await p.click('#ecut');
    await p.fill('#evol', '3');
    await p.fill('#epause', '1');
    await p.click('#esave');
    await p.waitForSelector('#editbox', { state: 'hidden' });
    const e = (await proj()).scenes[0],
      d = x => x.lines[1].end - x.lines[1].start;
    assert.equal(e.recorded[1], 'edit');
    assert.ok(Math.abs(d(e) / d(a) - 0.8) < 0.06);
    assert.ok(Math.abs(e.lines[1].start - a.lines[1].start - 1) < 0.05);
    await p.click('#undo');
    await p.waitForTimeout(600);
    assert.equal((await proj()).scenes[0].recorded[1], 'upload');
    await p.click('.scene:nth-child(2) > button');
    await p.click('#upload');
    await p.selectOption('#upscope', 'line');
    await p.setInputFiles('#upfile', s.dir + '/one.m4a');
    await p.click('#upgo');
    await p.waitForSelector('#upbox', { state: 'hidden' });
    assert.equal((await proj()).scenes[1].recorded[0], 'upload');
    await p.click('#remove');
    await p.waitForTimeout(600);
    assert.equal((await proj()).scenes[1].recorded[0], null);
    await p.click('#upload');
    await p.setInputFiles('#upfile', s.dir + '/bad.mp3');
    await p.click('#upgo');
    await p.waitForFunction(() => /could not be read/.test(document.querySelector('#uperr').textContent));
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
