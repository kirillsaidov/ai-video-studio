import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ff, sleep } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const F = s.dir + '/footage',
  J = () => JSON.parse(fs.readFileSync(s.video('trip') + '/edit.json'));
ff(
  '-f',
  'lavfi',
  '-i',
  'testsrc2=s=1280x720:r=30:d=6',
  '-f',
  'lavfi',
  '-i',
  'sine=440:d=6',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  F + '/walk.mp4',
);
ff('-f', 'lavfi', '-i', 'testsrc=s=1200x900', '-frames:v', '1', s.dir + '/lake.jpg');
ff('-f', 'lavfi', '-i', 'sine=500:d=2', s.dir + '/say.wav');
test('make a video from footage by hand', async () => {
  fs.writeFileSync(
    s.dir + '/data/settings.json',
    JSON.stringify({ 'listen.provider': 'openrouter', 'listen.model': 'acme/hear' }),
  );
  const { p, errors, close } = await browser(s.url);
  try {
    await p.click('#new');
    await p.fill('#nname', 'trip');
    await p.check('[value=film]');
    await p.selectOption('#nformat', 'both');
    await p.click('#ncreate');
    await p.waitForSelector('#film:not([hidden])');
    await p.click('text=Add footage');
    await p.click('#flist >> text=walk.mp4');
    await p.waitForSelector('#film .media >> text=walk');
    await p.click('text=Add footage');
    await p.setInputFiles('#fup', s.dir + '/lake.jpg');
    await p.waitForSelector('#film .media >> text=lake');
    await p.click('#film .media >> text=walk');
    await p.click('#film .source >> text=Add to video');
    await p.waitForSelector('.block.on');
    await p.click('#film .media >> text=lake');
    await p.click('#film .source >> text=Add to video');
    await p.waitForFunction(() => document.querySelectorAll('.block.clip').length === 2);
    assert.deepEqual(
      J().clips.map(c => c.src),
      ['walk', 'lake'],
    );
    // trim the end of the first clip by dragging, then split, title, undo
    let b = await p.locator('.block.clip').first().boundingBox();
    await p.mouse.move(b.x + b.width - 3, b.y + 20);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width - 43, b.y + 20, { steps: 5 });
    await p.mouse.up();
    await p.waitForFunction(
      () =>
        /^\d:09/.test(document.querySelector('#film .time').textContent.split(' of ')[1]) ||
        document.querySelector('#film .time').textContent.includes('of 0:08.9') ||
        document.querySelector('#film .time').textContent.includes('of 0:09.0'),
    );
    assert.ok(Math.abs(J().clips[0].out - 5) < 0.1, String(J().clips[0].out));
    await p.mouse.click(b.x + 80, b.y + 20);
    await p.click('.split');
    await p.waitForFunction(() => document.querySelectorAll('.block.clip').length === 3);
    await p.click('#film .add');
    await p.click('.menu >> text="Title"');
    await p.waitForSelector('.block.title.on');
    await p.fill('.props textarea', 'У озера');
    await p.locator('.props textarea').first().blur();
    await p.waitForFunction(() => /У озера/.test(document.querySelector('.block.title').textContent));
    await p.shot('film');
    assert.equal(J().over[0].text, 'У озера');
    await p.keyboard.press('Control+z');
    await p.waitForFunction(() => /Title/.test(document.querySelector('.block.title').textContent));
    await p.click('.redo');
    await p.waitForFunction(() => /У озера/.test(document.querySelector('.block.title').textContent));
    // move the photo to the front
    b = await p.locator('.block.clip').nth(2).boundingBox();
    await p.mouse.move(b.x + 60, b.y + 20);
    await p.mouse.down();
    await p.mouse.move(b.x - 300, b.y + 20, { steps: 6 });
    await p.mouse.up();
    await p.waitForFunction(() => /lake/.test(document.querySelector('.block.clip').textContent));
    // the preview plays, and shows the vertical version
    await p.click('.play');
    await sleep(1200);
    await p.click('.play');
    assert.match(await p.textContent('#film .time'), /^0:0[1-9]/);
    await p.selectOption('.which select', 'tall');
    await p.shot('film-tall');
    // a change made elsewhere appears here; a voice-over stops the export until it has a voice
    assert.equal((await s.cli(['edit', 'trip', '{"op":"voice","text":"We reached the lake.","time":1}'])).code, 0);
    await p.waitForSelector('.block.voice.todo');
    await p.waitForFunction(() => document.querySelector('#make').disabled);
    await p.click('.block.voice');
    await p.setInputFiles('.props input[type=file]', s.dir + '/say.wav');
    await p.waitForSelector('.block.voice:not(.todo)');
    await p.waitForFunction(() => !document.querySelector('#make').disabled);
    // cut by words
    await p.locator('.block.clip').nth(1).click();
    await p.click('[data-tab=text]');
    p.once('dialog', d => d.accept());
    await p.click('text=Find the words');
    await p.click('dialog.question button.primary');
    await p.waitForSelector('.words span');
    await p.shot('film-words');
    const was = J().clips.length,
      len = () => J().clips.reduce((a, c) => a + c.out - c.in, 0),
      l0 = len();
    await p.evaluate(() => {
      const w = document.querySelectorAll('.words span'),
        r = document.createRange();
      r.selectNodeContents(w[1]);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await p.click('text=Cut selected words');
    await sleep(600);
    assert.ok(l0 - len() > 0.2, `${was} clips, ${l0} to ${len()}`);
    await p.click('[data-view=publish]');
    await p.waitForSelector('#publish h2');
    await p.click('[data-view=record]');
    await p.click('#make');
    await p.waitForSelector('#xform select');
    await p.shot('export');
    await p.click('#xgo');
    await p.waitForSelector('#player[open]', { timeout: 120000 });
    for (const f of ['final.mp4', 'final-tall.mp4', 'captions.srt'])
      assert.ok(fs.existsSync(s.video('trip') + '/output/' + f), f);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('changes based on an old timeline are refused, and paths stay inside', async () => {
  const v = J().version;
  assert.equal(
    (await s.api('projects/trip/edit', { ops: { op: 'title', text: 'x', time: 0 }, version: v - 1 })).status,
    409,
  );
  assert.equal(J().version, v);
  assert.equal((await s.api('footage?sub=../..')).status, 400);
  assert.equal((await s.api('projects/trip/media/upload?name=x.sh', new Uint8Array(3))).status, 400);
  assert.equal((await s.api('projects/trip/media/walk/remove', {})).status, 400);
});
