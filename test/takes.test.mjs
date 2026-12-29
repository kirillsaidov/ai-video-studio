// Nothing that was said may be lost: stopped in the middle, page closed, script changed, no sound. And the voice plays from any place.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, firefox, hasFirefox, ready, reading, sleep } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const SCRIPT =
  '## 1. One\n\nHi everyone. This is the second sentence of the script. And here is the third sentence, which is longer.\n';
reading(['a sentence of some length here'], s.dir + '/mic.wav', { pause: 0.1 });
const make = async n => {
  await s.api('projects', { name: n });
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', SCRIPT);
  fs.writeFileSync(s.video(n) + '/scenes.js', 'scene(c=>{c.add("<b>Hi</b>")});\n');
};
const wavs = n => {
  const d = s.video(n) + '/audio/01';
  return fs.existsSync(d)
    ? fs
        .readdirSync(d)
        .filter(f => f.endsWith('.wav'))
        .map(f => {
          const b = fs.readFileSync(`${d}/${f}`);
          let m = 0;
          for (let i = 44; i + 1 < b.length; i += 2) m = Math.max(m, Math.abs(b.readInt16LE(i)));
          return { f, seconds: (b.length - 44) / 96000, peak: m };
        })
    : [];
};
const rate = 48000,
  pcm = (sec, loud = () => true) => {
    const b = new Int16Array((sec * rate) | 0);
    for (let i = 0; i < b.length; i++) b[i] = loud(i / rate) ? Math.sin(i * 0.05) * 9000 : 0;
    return new Uint8Array(b.buffer);
  };
const send = async (n, first, from, sound, stop, change) => {
  const sc = (await s.api('projects/' + n)).scenes[0],
    { id } = await s.api(`projects/${n}/takes`, { scene: 1, first, from, lines: sc.lines });
  for (let at = 0; at < sound.length; at += 96000)
    await s.api(`projects/${n}/takes/${id}?at=${at}`, sound.slice(at, at + 96000));
  change?.();
  return s.api(`projects/${n}/takes/${id}/finish`, { stop });
};
test('takes: whole and unfinished sentences, a changed script, silence, and a repeated piece', async () => {
  await make('a');
  const L = (await s.api('projects/a')).scenes[0].lines;
  let r = await send('a', 0, 0, pcm(L[1].start + 1), L[1].start + 1);
  assert.deepEqual([r.done, r.next, r.part], [2, 1, true]);
  assert.deepEqual(r.project.scenes[0].parts, [false, true, false]);
  assert.ok(Math.abs(r.project.scenes[0].spans[1].dur - 1) < 0.05);
  const l1 = r.project.scenes[0].lines[1].start;
  r = await send(
    'a',
    1,
    l1 - 0.5,
    pcm(1.8, t => t < 1.3),
    l1 + 1.3,
  );
  assert.equal(r.part, false, 'silence after the words means the sentence was finished early');
  assert.deepEqual(r.project.scenes[0].parts, [false, false, false]);
  r = await send('a', 1, l1 - 0.5, pcm(1), l1 + 0.5);
  assert.equal(r.kept, true, 'a finished sentence is not replaced by an unfinished one');
  assert.equal(wavs('a').length, 3);
  r = await send('a', 2, 0, pcm(3), 3, () =>
    fs.writeFileSync(s.video('a') + '/SCRIPT.md', '## 1. One\n\nSomething else.\n'),
  );
  assert.equal(r.loose, true);
  assert.equal(wavs('a').length, 4);
  r = await send(
    'a',
    0,
    0,
    pcm(2, () => false),
    2,
  );
  assert.equal(r.silent, true);
  assert.equal(r.project.scenes[0].recorded[0], null);
  assert.equal(wavs('a').length, 5);
  assert.ok((await s.api('do/files.list', { project: 'a', origin: 'recording' })).files.length >= 5);
  const { id } = await s.api('projects/a/takes', { scene: 1, lines: [{ text: 'x', start: 0, end: 1 }] });
  await s.api(`projects/a/takes/${id}?at=0`, pcm(1));
  assert.equal((await s.api(`projects/a/takes/${id}?at=0`, pcm(1))).bytes, 96000);
  assert.equal((await s.api(`projects/a/takes/${id}?at=999999`, pcm(1))).status, 400);
  assert.equal((await s.api('projects/a/takes/..%2f..%2fx?at=0', pcm(1))).status, 400);
});
test('the voice can be asked for in parts', async () => {
  await make('v');
  await send('v', 0, 0, pcm(9), 9);
  const u = s.url + '/api/projects/v/scenes/1/voice',
    all = Buffer.from(await (await fetch(u)).arrayBuffer()),
    r = await fetch(u, { headers: { range: 'bytes=1000-1999' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), `bytes 1000-1999/${all.length}`);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), all.subarray(1000, 2000));
  assert.equal((await fetch(u, { headers: { range: 'bytes=99999999-' } })).status, 416);
});
const watch = p =>
  p.evaluate(() => {
    window.heard = [];
    const o = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('timeupdate', () => {
        if (!this.paused && !this.seeking) heard.push(this.currentTime);
      });
      return o.call(this);
    };
  });
for (const [name, open, skip] of [
  ['Chromium', u => browser(u, { mic: s.dir + '/mic.wav' })],
  ['Firefox', firefox, !hasFirefox() && 'Firefox for tests is not installed'],
])
  test(`${name}: stop in the middle, close the page while speaking, play from the middle`, { skip }, async () => {
    const n = name.toLowerCase();
    await make(n);
    const { p, errors, close } = await open(s.url + '/#/' + n);
    try {
      await ready(p);
      await p.click('#rec');
      await p.waitForFunction(() => /^Recording/.test(document.querySelector('#hint').textContent));
      await sleep(2600);
      assert.ok(
        (await p.evaluate(() => {
          const c = document.querySelector('#barwave'),
            d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 110 && d[i + 3] > 200) n++;
          return n;
        })) > 20,
        'the wave grows while recording',
      );
      await p.click('#rec');
      await p.waitForFunction(() => /^Saved/.test(document.querySelector('#hint').textContent));
      assert.equal(await p.textContent('.scene .n'), '2/3');
      assert.equal(wavs(n).length, 1);
      assert.ok(wavs(n)[0].peak > 500);
      await watch(p);
      const b = await (await p.$('#bar')).boundingBox();
      await p.mouse.click(b.x + b.width * 0.3, b.y + 12);
      const at = await p.evaluate(
        () =>
          (document.querySelector('#fill').getBoundingClientRect().width / document.querySelector('#bar').clientWidth) *
          1,
      );
      const dur = (await s.api('projects/' + n)).scenes[0].duration;
      await p.click('#play');
      await p.waitForFunction(() => heard.length > 2);
      const h = await p.evaluate(() => heard);
      assert.ok(h[0] >= at * dur - 0.1 && h[0] < at * dur + 1, `from ${at * dur}: ${h}`);
      await p.click('#play');
      await p.click('[data-view=tracks]');
      await p.waitForSelector('#film .ruler span');
      await p.evaluate(() => {
        heard = [];
      });
      const z = await p.evaluate(() => +document.querySelector('#film .zoom').value),
        r = await (await p.$('#film .ruler')).boundingBox();
      await p.mouse.click(r.x + 3 * z, r.y + 8);
      await p.click('#film .play');
      await p.waitForFunction(() => heard.length > 2);
      const g = await p.evaluate(() => heard);
      assert.ok(g[0] > 2.9 && g[0] < 4.2, 'tracks: ' + g);
      await p.click('#film .play');
      await p.mouse.click(r.x + 1 * z, r.y + 8);
      await p.evaluate(() => {
        heard = [];
      });
      await p.keyboard.press('Space');
      await p.waitForFunction(() => heard.length > 1);
      assert.ok((await p.evaluate(() => heard[0])) < 2.2, 'back to an earlier place');
      await p.keyboard.press('Space');
      await p.click('[data-view=record]');
      await p.click('#rec');
      await p.waitForFunction(() => /^Recording/.test(document.querySelector('#hint').textContent));
      await sleep(2600);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
    const d = s.video(n) + '/audio/01',
      part = fs.readdirSync(d).find(f => f.endsWith('.pcm.part'));
    assert.ok(part, 'the sound is on the disk');
    assert.ok(fs.statSync(`${d}/${part}`).size > 96000);
    const old = new Date(Date.now() - 20000);
    fs.utimesSync(`${d}/${part}`, old, old);
    const x = await s.api('projects/' + n);
    assert.equal(x.recovered, 1);
    assert.equal(wavs(n).length, 2);
  });
test('the sound wave of a voice shows how loud it is, not only that there is sound', async () => {
  await s.api('projects', { name: 'wave' });
  fs.writeFileSync(
    s.video('wave') + '/SCRIPT.md',
    '## 1. One\n\nA sentence that is read quietly at first, and loudly after that.\n',
  );
  const quiet = new Int16Array(rate * 4).map((_, i) => Math.sin(i * 0.05) * (i < rate * 2 ? 600 : 16000));
  await send('wave', 0, 0, new Uint8Array(quiet.buffer), 4);
  const b = new Uint8Array(await (await fetch(s.url + '/api/projects/wave/peaks?of=scene:1')).arrayBuffer()),
    heights = new Set([...b].filter(v => v > 8));
  assert.ok(Math.min(...heights) < 120 && Math.max(...heights) > 140, [...heights].join());
  assert.ok(!heights.has(255), 'nothing is cut off at the top');
});
