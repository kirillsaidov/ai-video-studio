// Music made here: the same number gives the same piece, others differ, nothing clips, and it repeats without a seam. Then the page and the commands.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import crypto from 'crypto';
import { STYLES, generate, spec } from '../engine/music.mjs';
import { studio, browser } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const sum = f => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex'),
  samples = f => {
    const b = fs.readFileSync(f);
    return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
  };
test('every style: repeatable, different, clean and without a seam', () => {
  assert.equal(Object.keys(STYLES).length, 18);
  const seen = new Set();
  for (const style of Object.keys(STYLES)) {
    const f = `${s.dir}/${style}.wav`,
      a = generate({ style, seed: 7, seconds: 24 }, f),
      one = sum(f),
      x = samples(f);
    generate({ style, seed: 7, seconds: 24 }, f);
    assert.equal(sum(f), one, style + ': the same number is the same piece');
    generate({ style, seed: 8, seconds: 24 }, f);
    assert.notEqual(sum(f), one, style + ': another number is another piece');
    seen.add(one);
    let top = 0,
      step = 0,
      mean = 0;
    for (let i = 0; i < x.length; i += 2) {
      top = Math.max(top, Math.abs(x[i]));
      mean += x[i];
      if (i) step = Math.max(step, Math.abs(x[i] - x[i - 2]));
    }
    assert.ok(top > 9000 && top < 32000, `${style}: loud enough and not clipped, ${top}`);
    assert.ok(Math.abs(x[0] - x[x.length - 2]) <= step, style + ': no jump where it repeats');
    assert.ok(Math.abs(mean / (x.length / 2)) < 300, style + ': no constant part');
    assert.ok(a.bpm >= STYLES[style].bpm[0] && a.bpm <= STYLES[style].bpm[1]);
  }
  assert.equal(seen.size, 18);
});
test('settings are kept, and wrong ones are refused', () => {
  const x = spec({
    style: 'jazz',
    seed: 5,
    bpm: 100,
    key: 'D',
    mood: 'bright',
    energy: 'low',
    parts: ['bass', 'melody'],
  });
  assert.deepEqual([x.bpm, x.key, x.mood, x.energy, x.parts], [100, 'D', 'bright', 'low', ['melody', 'bass']]);
  for (const [bad, re] of [
    [{ style: 'polka' }, /Styles:/],
    [{ bpm: 900 }, /speed/],
    [{ key: 'H' }, /key/],
    [{ seed: -1 }, /number/],
    [{ seconds: 1e5 }, /length/],
    [{ parts: ['tuba'] }, /part/],
  ])
    assert.throws(() => spec({ style: 'jazz', seed: 5, ...bad }), re);
  // Taking a part away leaves the others as they were: the drums alone are the same with another melody
  const f = s.dir + '/d.wav';
  generate({ style: 'funk', seed: 3, seconds: 16, parts: ['drums'] }, f);
  const a = sum(f);
  generate({ style: 'funk', seed: 3, seconds: 16, parts: ['drums'], busy: '' }, f);
  assert.equal(sum(f), a);
});
test('commands: number, variation, length of the video, and nothing is replaced', async () => {
  const run = async (...a) => {
    const r = await s.cli(a);
    assert.equal(r.code, 0, r.err + r.out);
    return r.out;
  };
  await run('new', 'tune');
  fs.writeFileSync(s.video('tune') + '/SCRIPT.md', '## 1. One\n\nHello there, this is a sentence.\n');
  fs.writeFileSync(s.video('tune') + '/scenes.js', 'scene(c=>{});\n');
  const list = async () => JSON.parse(await run('do', 'music.list', '{"project":"tune"}')).pieces;
  assert.match(
    await run('music', 'tune', 'funk', '42', '--bpm', '100', '--length', '16'),
    /Funk 42, 100 beats a minute/,
  );
  let l = await list();
  assert.deepEqual([l.length, l[0].seed, l[0].bpm, l[0].used, l[0].from], [1, 42, 100, true, 'made']);
  const first = l[0].file;
  await run('music', 'tune', 'funk', '42', '--bpm', '100', '--length', '16');
  assert.equal((await list()).length, 1, 'the same wish is the same file');
  await run('music', 'tune', 'funk', '--like', first);
  l = await list();
  assert.equal(l.length, 2);
  const other = l.find(p => p.file !== first);
  assert.ok(other.seed !== 42 && other.bpm === 100 && !other.used);
  await run('music', 'tune', 'calm', '--length', 'video', '--use');
  l = await list();
  assert.deepEqual(
    l.filter(p => p.used).map(p => p.style),
    ['calm'],
  );
  await run('do', 'files.rename', JSON.stringify({ project: 'tune', file: other.file, name: 'nice' }));
  assert.equal((await list()).find(p => /nice/.test(p.file))?.seed, other.seed, 'its settings follow the new name');
});
test('the page: make, make again with the same number, vary, put at the cursor, delete', async () => {
  await s.cli(['new', 'page']);
  fs.writeFileSync(s.video('page') + '/SCRIPT.md', '## 1. One\n\nHello there, this is a sentence of the script.\n');
  fs.writeFileSync(s.video('page') + '/scenes.js', 'scene(c=>{});\n');
  const { p, errors, close } = await browser(s.url + '/#/page'),
    list = async () => (await s.api('do/music.list', { project: 'page' })).pieces,
    count = n => p.waitForFunction(n => document.querySelectorAll('.tunes li').length === n, n);
  try {
    await p.click('[data-view=music]');
    await p.selectOption('.maker select >> nth=0', '8-bit');
    await p.fill('.maker input >> nth=0', '77');
    assert.ok(await p.isChecked('.maker label.tick input >> nth=0'), 'a typed number is kept');
    await p.selectOption('.maker select >> nth=1', '30');
    await p.click('text="Make music"');
    await count(1);
    assert.equal((await list())[0].seed, 77);
    await p.uncheck('.maker label.tick input >> nth=0');
    await p.click('text="Make music"');
    await count(2);
    assert.notEqual((await list())[0].seed, 77, 'without a number: another piece');
    await p.locator('.tunes li').nth(1).getByRole('button', { name: /^More/ }).click();
    await p.click('.menu >> text="Make a variation"');
    await count(3);
    await p.shot('music-page');
    await p.locator('.tunes li').first().getByText('Put at the cursor').click();
    await p.waitForFunction(() => document.querySelectorAll('.tunes .badge').length === 2);
    assert.equal(
      JSON.parse(fs.readFileSync(s.video('page') + '/layers.json')).over.filter(o => o.type === 'music').length,
      2,
    );
    await p.locator('.tunes li').nth(1).getByRole('button', { name: /^More/ }).click();
    await p.click('.menu >> text="Delete"');
    await p.click('dialog.question button.danger');
    await count(2);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
