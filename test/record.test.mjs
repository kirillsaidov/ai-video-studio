import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ready, reading, probe } from './helpers.mjs';
const s = await studio();
after(() => s.close());
test('create a video, record it with a pause in between, play it and make the final file', async () => {
  reading(['a sentence of some length here'], s.dir + '/mic.wav', { pause: 0.1 });
  const { p, errors, close } = await browser(s.url, { mic: s.dir + '/mic.wav', side: true });
  try {
    const rec = () => p.$$eval('.scene .n', x => x.map(e => e.textContent).join(' '));
    await p.click('#new');
    await p.fill('#nname', 'demo');
    await p.selectOption('#nrepo', 'demo-lib');
    await p.click('#ncreate');
    await ready(p);
    await p.click('.tabs [data-kind=shell]');
    await p.waitForTimeout(700);
    await p.keyboard.type('echo term-$((40+2))\n');
    await p.waitForFunction(() => document.querySelector('.xterm-rows').innerText.includes('term-42'));
    await p.click('#title');
    await p.keyboard.press('r');
    await p.waitForFunction(() => document.querySelector('#hint').textContent.startsWith('Recording'));
    await p.waitForFunction(() => document.querySelector('#clock').textContent.startsWith('0:04'));
    await p.waitForTimeout(500);
    await p.keyboard.press('r');
    await p.waitForFunction(() => !document.querySelector('#undo').disabled);
    assert.equal(await rec(), '2/2 0/2');
    assert.deepEqual(
      (await s.api('projects/demo')).scenes[0].parts,
      [false, true],
      'the sentence that was stopped is kept and marked',
    );
    await p.keyboard.press('r');
    await p.waitForFunction(() => /^Scene recorded/.test(document.querySelector('#hint').textContent), null, {
      timeout: 30000,
    });
    assert.deepEqual((await s.api('projects/demo')).scenes[0].parts, [false, false]);
    await p.click('.scene:nth-child(2) > button');
    await p.keyboard.press('r');
    await p.waitForFunction(
      () => [...document.querySelectorAll('.scene')].every(s => s.classList.contains('full')),
      null,
      { timeout: 40000 },
    );
    await p.keyboard.press('Space');
    await p.waitForTimeout(1200);
    assert.equal(await p.textContent('#play'), 'Pause');
    await p.keyboard.press('Space');
    await p.click('#make');
    await p.waitForSelector('#xform select');
    await p.shot('export');
    await p.click('#xgo');
    await p.waitForSelector('#player[open]', { timeout: 120000 });
    await p.shot('done');
    const f = probe(s.video('demo') + '/output/final.mp4'),
      v = f.streams.find(x => x.codec_type === 'video');
    assert.equal(v.width, 1920);
    assert.equal(v.r_frame_rate, '30/1');
    assert.ok(f.streams.some(x => x.codec_type === 'audio'));
    assert.match(fs.readFileSync(s.video('demo') + '/output/captions.srt', 'utf8'), /-->/);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
