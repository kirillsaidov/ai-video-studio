import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { studio, ff, probe } from './helpers.mjs';
const s = await studio({ start: false });
after(() => s.close());
const F = s.dir + '/footage/',
  n = 'hike',
  run = async (...a) => {
    const r = await s.cli(a);
    assert.equal(r.code, 0, a.join(' ') + '\n' + r.err + r.out);
    return r.out;
  },
  edit = q => run('edit', n, JSON.stringify(q)),
  json = () => JSON.parse(fs.readFileSync(s.video(n) + '/edit.json'));
// The average colour of a part of the picture (0..1) at a time: [r,g,b]
const color = (f, t = 0, [x, y, w, h] = [0.4, 0.4, 0.2, 0.2]) => {
  const b = execFileSync('ffmpeg', [
      '-nostdin',
      '-loglevel',
      'error',
      ...(t ? ['-ss', String(t)] : []),
      '-i',
      f,
      '-vf',
      `scale=in_color_matrix=${f.endsWith('.jpg') ? 'bt601' : 'bt709'},format=rgb24,crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-',
    ]),
    c = [0, 0, 0];
  for (let i = 0; i < b.length; i++) c[i % 3] += b[i];
  return c.map(v => Math.round((v * 3) / b.length));
};
const is = (c, name, msg) => {
  const [r, g, b] = c,
    q = {
      red: r > 240 && g < 14 && b < 14,
      green: Math.abs(g - 128) < 9 && r < 14 && b < 14,
      blue: b > (msg?.startsWith('hdr') ? 120 : 240) && r < 30 && g < 30,
      black: r < 40 && g < 40 && b < 40,
      white: r > 200 && g > 200 && b > 200,
    }[name];
  assert.ok(q, `${msg || ''} expected ${name}, got ${c}`);
};
const level = (f, a, d) => {
  const b = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-ss',
    String(a),
    '-t',
    String(d),
    '-i',
    f,
    '-ac',
    '1',
    '-ar',
    '16000',
    '-f',
    's16le',
    '-',
  ]);
  let e = 0;
  for (let i = 0; i < b.length; i += 2) e += b.readInt16LE(i) ** 2;
  return 10 * Math.log10(e / (b.length / 2) / 32768 ** 2 + 1e-9);
};
const src = (c, size, d, more = []) => ['-f', 'lavfi', '-i', `color=${c}:s=${size}:r=30:d=${d},format=rgb24`, ...more];
test('prepare a short timeline', async () => {
  ff(
    ...src('blue', '1280x720', 4),
    '-f',
    'lavfi',
    '-i',
    'sine=440:d=4',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    F + 'trail 01.mp4',
  );
  await run('new', n, '--footage', 'wide');
  await run('media', n, 'add', '.');
  await edit({ op: 'add', src: 'trail-01' });
  process.env.VIDEOS_DIR = s.env.VIDEOS_DIR;
  process.env.DATA_DIR = s.env.DATA_DIR;
});
test('vertical and wide together, with voice-over and music', async () => {
  await edit([
    { op: 'format', value: 'both' },
    { op: 'voice', text: 'We started early in the morning.', time: 1 },
  ]);
  assert.match((await s.cli(['final', n])).err, /no voice yet/);
  fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify({ 'voice.source': 'elevenlabs' }));
  const E = await import('../engine/edit.mjs'),
    L = await import('../engine/lib.mjs');
  const x = new Int16Array(48000 * 2);
  for (let i = 0; i < x.length; i++) x[i] = 9000 * Math.sin(i / 20);
  const o = json().over.find(o => o.type === 'voice');
  await E.setVoice(n, o.id, x, 'mic');
  await run('music', n, 'ambient', '20');
  await run('final', n);
  const a = probe(s.video(n) + '/output/final.mp4').streams[0],
    b = probe(s.video(n) + '/output/final-tall.mp4').streams[0];
  assert.deepEqual([a.width, b.width, b.height], [1920, 1080, 1920]);
  assert.ok(level(s.video(n) + '/output/final-tall.mp4', 1.4, 1) > -32, 'voice-over is heard');
  assert.match(fs.readFileSync(s.video(n) + '/output/captions.srt', 'utf8'), /We started early/);
  const r = await s.cli(['verify', n]);
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.out, /final/, r.out);
  assert.match(r.out, /no title/);
});
test('speech recognition through OpenRouter, and corrections', async () => {
  fs.writeFileSync(
    s.dir + '/data/settings.json',
    JSON.stringify({ 'listen.provider': 'openrouter', 'listen.model': 'acme/hear' }),
  );
  const no = await s.cli(['transcribe', n, 'trail-01']);
  assert.equal(no.code, 2, no.err + no.out);
  const r = await s.cli(['transcribe', n, 'trail-01', '--yes']);
  assert.equal(r.code, 0, r.err + r.out);
  const T = () => JSON.parse(fs.readFileSync(s.video(n) + '/transcripts/trail-01.json'));
  const w = T().words;
  assert.ok(w.length > 0);
  await run('transcribe', n, 'trail-01', 'text', w.map((x, i) => (i ? x.word : 'Fixed')).join(' '));
  assert.equal(T().words[0].word, 'Fixed');
  assert.equal(T().words[0].start, w[0].start);
});
