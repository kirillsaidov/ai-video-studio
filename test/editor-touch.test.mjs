// The track editor with a finger on a phone, and the bars that resize the page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ff, sleep } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const J = n => JSON.parse(fs.readFileSync(`${s.video(n)}/edit.json`)),
  edit = async (project, ...operations) => {
    const r = await s.api('do/timeline.edit', { project, operations });
    if (r.error) throw Error(r.error);
    return r;
  },
  // The page has drawn the present state of the file
  drawn = (p, n) =>
    until(async () => +(await p.getAttribute('#film', 'data-version')) === J(n).version, 'the page is up to date'),
  until = async (f, what) => {
    for (let i = 0; i < 100; i++) {
      if (await f()) return;
      await sleep(60);
    }
    assert.fail('Never happened: ' + what);
  };
const make = async n => {
  const r = await s.cli(['new', n, '--footage']);
  assert.equal(r.code, 0, r.err);
  const D = s.video(n);
  fs.mkdirSync(D + '/assets', { recursive: true });
  ff(
    ...['-f', 'lavfi', '-i', 'color=red:s=320x180:r=30:d=10', '-f', 'lavfi', '-i', 'sine=400:d=10'],
    ...['-pix_fmt', 'yuv420p', '-shortest', D + '/assets/red.mp4'],
  );
  ff('-f', 'lavfi', '-i', 'sine=800:d=4', D + '/assets/song.wav');
  await s.cli(['media', n, 'add', 'assets/red.mp4']);
  await edit(n, { op: 'add', src: 'red' }, { op: 'add', src: 'red' });
};
test('with a finger on a phone: scroll, hold a name to move the track, hold a thing for its menu', async () => {
  const n = 'phone';
  await make(n);
  await edit(n, ...Array.from({ length: 12 }, (_, i) => ({ op: 'track-add', kind: 'visual', name: 'T' + i })));
  await edit(n, { op: 'music', file: 'assets/song.wav' });
  const { p, errors, close } = await browser(s.url + '/#/' + n, { touch: true });
  try {
    await p.waitForSelector('#film .block');
    const c = await p.context().newCDPSession(p),
      box = q => p.locator(q).boundingBox(),
      top = () => p.evaluate(() => document.querySelector('#film .scroll').scrollTop),
      finger = (type, x, y) =>
        c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const l = await box('#film .scroll');
    assert.ok(l.y + l.height > 835, 'the tracks reach the end of the page');
    await c.send('Input.synthesizeScrollGesture', {
      x: l.x + 100,
      y: l.y + l.height - 30,
      yDistance: -150,
      speed: 900,
    });
    const a = await top();
    assert.ok(a > 60, 'scrolls over the tracks: ' + a);
    await c.send('Input.synthesizeScrollGesture', { x: 30, y: l.y + 90, yDistance: 90, speed: 900 });
    assert.ok((await top()) < a, 'and over the names');
    await p.evaluate(() => (document.querySelector('#film .scroll').scrollTop = 0));
    await sleep(150);
    const order = () => J(n).tracks.map(t => t.id),
      was = order(),
      n0 = await box('#film .name >> nth=0'),
      n2 = await box('#film .name >> nth=2');
    await finger('touchStart', n0.x + 20, n0.y + 12);
    await sleep(500);
    for (let i = 1; i <= 6; i++) {
      await finger('touchMove', n0.x + 20, n0.y + 12 + ((n2.y + n2.height - n0.y - 14) * i) / 6);
      await sleep(25);
    }
    await finger('touchEnd');
    await until(() => order()[0] !== was[0], 'the track moved');
    await p.locator('#film .block').first().scrollIntoViewIfNeeded();
    await sleep(200);
    const b = await box('#film .block >> nth=0');
    await finger('touchStart', b.x + 30, b.y + 15);
    await sleep(650);
    await finger('touchEnd');
    await p.waitForSelector('.menu');
    assert.ok(await p.isVisible('.menu >> text=Choose several'));
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('the list of scenes and the assistant can be made wider, and stay so', async () => {
  await s.cli(['new', 'wide']);
  fs.writeFileSync(s.video('wide') + '/SCRIPT.md', '## 1. One\n\nHello there.\n');
  fs.writeFileSync(s.video('wide') + '/scenes.js', 'scene(c=>{});\n');
  const { p, errors, close } = await browser(s.url + '/#/wide', { side: true });
  try {
    await p.waitForSelector('#scenes button');
    const w = q => p.$eval(q, e => e.offsetWidth),
      drag = async (name, dx) => {
        const b = await p.getByRole('separator', { name }).boundingBox();
        await p.mouse.move(b.x + b.width / 2, b.y + 300);
        await p.mouse.down();
        await p.mouse.move(b.x + b.width / 2 + dx, b.y + 300, { steps: 4 });
        await p.mouse.up();
      };
    const a = await w('#scenes'),
      z = await w('#side');
    await drag('Width of the list of scenes', 80);
    await drag('Width of the assistant', -70);
    assert.ok(Math.abs((await w('#scenes')) - a - 80) < 3);
    assert.ok(Math.abs((await w('#side')) - z - 70) < 3);
    await p.reload();
    await p.waitForSelector('#scenes button');
    assert.ok(Math.abs((await w('#scenes')) - a - 80) < 3, 'remembered');
    await p.getByRole('separator', { name: 'Width of the list of scenes' }).dblclick();
    assert.equal(await w('#scenes'), a);
    await p.getByRole('separator', { name: 'Width of the assistant' }).focus();
    await p.keyboard.press('ArrowRight');
    assert.ok(Math.abs((await w('#side')) - z - 55) < 3, 'by key');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
