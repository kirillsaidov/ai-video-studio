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
test('prepare footage', () => {
  ff(
    ...src('red', '1280x720', 3),
    ...src('blue', '1280x720', 3),
    '-f',
    'lavfi',
    '-i',
    'sine=440:d=6',
    '-filter_complex',
    '[0:v][1:v]concat=n=2:v=1,scale=out_color_matrix=bt709[v]',
    '-map',
    '[v]',
    '-map',
    '2:a',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    F + 'Trail 01.mp4',
  );
  ff(
    ...src('green', '1280x720', 4),
    '-vf',
    'scale=out_color_matrix=bt601',
    '-colorspace',
    'smpte170m',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    F + 't.mp4',
  );
  try {
    ff('-display_rotation', '90', '-i', F + 't.mp4', '-c', 'copy', F + 'phone.mov');
  } catch {
    ff('-i', F + 't.mp4', '-c', 'copy', '-metadata:s:v', 'rotate=270', F + 'phone.mov'); /* before ffmpeg 6 */
  }
  fs.rmSync(F + 't.mp4'); // held upright, stored sideways, no sound
  ff(
    '-f',
    'lavfi',
    '-i',
    'color=red:s=640x360:r=30:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=300:d=4',
    '-vf',
    "select='not(mod(n,3))+gt(n,60)'",
    '-fps_mode',
    'vfr',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    F + 'vfr.mp4',
  );
  ff(
    ...src('0x0000ff', '1280x720', 3),
    '-vf',
    'format=yuv420p10le',
    '-c:v',
    'libx265',
    '-x265-params',
    'log-level=none:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc',
    '-color_primaries',
    'bt2020',
    '-color_trc',
    'smpte2084',
    '-colorspace',
    'bt2020nc',
    F + 'hdr.mp4',
  );
  ff(
    '-f',
    'lavfi',
    '-i',
    'color=red:s=400x600',
    '-f',
    'lavfi',
    '-i',
    'color=green:s=400x600',
    '-filter_complex',
    'hstack',
    '-frames:v',
    '1',
    F + 'p.jpg',
  );
  const j = fs.readFileSync(F + 'p.jpg'),
    x = Buffer.from(
      'ffe1002245786966000049492a000800000001001201030001000000060000000000000000000000'.slice(0, 72),
      'hex',
    );
  fs.writeFileSync(F + 'photo.jpg', Buffer.concat([j.subarray(0, 2), x, j.subarray(2)]));
  fs.rmSync(F + 'p.jpg');
  ff('-f', 'lavfi', '-i', 'sine=900:d=2', F + 'bell.wav');
  fs.writeFileSync(F + 'broken.mp4', 'nothing');
});
test('add and describe footage', async () => {
  await run('new', n, '--footage', 'wide');
  const out = await run('media', n, 'add', '.');
  assert.match(out, /Not usable: broken/);
  const m = JSON.parse(fs.readFileSync(s.video(n) + '/media.json'));
  assert.deepEqual(Object.keys(m).sort(), ['bell', 'hdr', 'phone', 'photo', 'trail-01', 'vfr']);
  assert.deepEqual([m.phone.width, m.phone.height, m.phone.audio], [720, 1280, false]);
  assert.equal(m.hdr.hdr, true);
  assert.deepEqual([m.photo.width, m.photo.height], [600, 800]);
  assert.equal(m.bell.kind, 'audio');
  assert.match(await run('media', n, 'trail-01'), /0:03\.0-0:06\.0 \[new shot\]/);
  const pics = (await run('media', n, 'trail-01', 'pictures')).trim().split('\n');
  assert.ok(fs.existsSync(pics[0]));
  for (const bad of ['/etc', '../data/keys.json']) assert.equal((await s.cli(['media', n, 'add', bad])).code, 1);
  assert.equal((await s.cli(['transcribe', n])).code, 1);
  assert.match((await s.cli(['stills', n, '1:1'])).err, /made from footage/);
});
test('operations, undo and conflicts', async () => {
  await edit([
    { op: 'add', src: 'trail-01' },
    { op: 'add', src: 'phone', in: 1, out: 3 },
    { op: 'title', text: 'Привет, горы', time: 3.5, dur: 2, chapter: 'Start' },
  ]);
  let e = json();
  assert.deepEqual(
    e.clips.map(c => c.id),
    ['c1', 'c2'],
  );
  assert.equal(e.over[0].offset, 3.5);
  await edit({ op: 'cut', id: 'c1', from: 1, to: 2 });
  e = json();
  assert.deepEqual(
    e.clips.map(c => [c.src, c.in, c.out]),
    [
      ['trail-01', 0, 1],
      ['trail-01', 2, 6],
      ['phone', 1, 3],
    ],
  );
  assert.equal(e.over[0].clip, e.clips[1].id);
  assert.equal(e.over[0].offset, 1.5);
  const bad = await s.cli([
    'edit',
    n,
    JSON.stringify([
      { op: 'remove', id: 'c2' },
      { op: 'set', id: 'c1', speed: 50 },
    ]),
  ]);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /Operation 2/);
  assert.deepEqual(json(), e);
  await edit({ op: 'undo' });
  assert.equal(json().clips.length, 2);
  await edit({ op: 'redo' });
  assert.deepEqual(json().clips, e.clips);
  await edit({ op: 'split', time: 2 });
  e = json();
  assert.equal(e.clips.length, 4);
  await edit({ op: 'move', id: e.clips[3].id, index: 0 });
  assert.equal(json().clips[0].src, 'phone');
  await edit({ op: 'undo' });
  await edit({ op: 'undo' });
  process.env.VIDEOS_DIR = s.env.VIDEOS_DIR;
  process.env.DATA_DIR = s.env.DATA_DIR;
  const E = await import('../engine/edit.mjs'),
    v = E.load(n).version;
  await E.apply(n, { op: 'set', id: 'c1', volume: -3 }, { version: v });
  await assert.rejects(E.apply(n, { op: 'set', id: 'c1', volume: -9 }, { version: v }), x => x.conflict);
  await Promise.all(Array.from({ length: 8 }, (_, i) => E.apply(n, { op: 'title', text: 'T' + i, time: i / 4 })));
  e = json();
  assert.equal(new Set(e.over.map(o => o.id)).size, 9);
  for (let i = 0; i < 9; i++) await E.apply(n, { op: 'undo' });
});
test('the finished video matches the timeline', async () => {
  const ids = json().clips.map(c => c.id);
  await edit([
    ...ids.map(id => ({ op: 'remove', id })),
    { op: 'add', src: 'trail-01', in: 0, out: 5 },
    { op: 'add', src: 'phone', in: 0, out: 3, fade: 1 },
    { op: 'add', src: 'vfr', in: 0, out: 4, speed: 2 },
    { op: 'add', src: 'hdr', in: 0, out: 2 },
    { op: 'add', src: 'photo', out: 2, motion: 'in' },
    { op: 'add', src: 'trail-01', in: 1, out: 2.5, stabilize: true, volume: -60 },
    { op: 'title', text: 'Hello', time: 0.5, dur: 1.5, pos: 'lower' },
    { op: 'title', text: 'End', time: 9.2, dur: 1.5, chapter: 'Later' },
    { op: 'picture', src: 'photo', time: 3.2, dur: 0.7, width: 0.3, x: 1, y: 0 },
    { op: 'sound', src: 'bell', time: 11.2, dur: 1 },
  ]);
  assert.match(await run('timeline', n), /Timeline of hike: 0:14\.5/);
  const pics = (await run('frames', n, '0.2,1,3.5,6,8,9,12,14')).trim().split('\n');
  assert.equal(pics.length, 8);
  assert.match(await run('frames', n, '1', 'keep'), /assets\/frame-1-00\.jpg/);
  assert.ok(fs.existsSync(s.video(n) + '/assets/frame-1-00.jpg'));
  is(color(pics[0]), 'red');
  is(color(pics[2]), 'blue');
  is(color(pics[3]), 'green');
  const t0 = Date.now();
  await run('final', n);
  const f = s.video(n) + '/output/final.mp4',
    v = probe(f),
    q = v.streams.find(x => x.codec_type === 'video');
  assert.deepEqual([q.width, q.height, q.r_frame_rate], [1920, 1080, '30/1']);
  assert.ok(Math.abs(+v.format.duration - 14.5) < 0.05, v.format.duration);
  assert.equal(+q.nb_frames, 435);
  is(color(f, 0.2), 'red');
  is(color(f, 2.9), 'red');
  is(color(f, 3.1), 'blue');
  is(color(f, 5.5), 'green', 'phone');
  is(color(f, 5.5, [0.05, 0.4, 0.1, 0.1]), 'green', 'fills the frame');
  is(color(f, 8), 'red', 'vfr');
  is(color(f, 9), 'blue', 'hdr ' + color(f, 9));
  is(color(f, 12, [0.4, 0.2, 0.1, 0.1]), 'red', 'photo is upright, red on top');
  is(color(f, 12, [0.4, 0.75, 0.1, 0.1]), 'green');
  is(color(f, 14), 'red', 'stabilized');
  is(color(f, 3.5, [0.85, 0.05, 0.05, 0.05]), 'red', 'picture over the video');
  const mid = color(f, 4.5);
  assert.ok(mid[1] > 30 && mid[2] > 60, 'crossfade ' + mid);
  const text = color(f, 1.2, [0.05, 0.8, 0.25, 0.1]),
    plain = color(f, 0.2, [0.05, 0.8, 0.25, 0.1]);
  assert.ok(text[1] > plain[1] + 8, 'title visible');
  assert.ok(level(f, 1, 1) > -35);
  assert.ok(level(f, 5.5, 1) < -60, 'phone has no sound');
  assert.ok(level(f, 11.4, 0.6) > -40, 'bell');
  assert.ok(level(f, 13.5, 0.8) < -60, 'muted clip');
  assert.match(fs.readFileSync(s.video(n) + '/output/chapters.txt', 'utf8'), /0:00 Later/);
  const t1 = Date.now();
  await run('final', n);
  assert.ok(Date.now() - t1 < t1 - t0, 'prepared clips are reused');
});

test('where files are from: the footage folder, or uploaded, whatever their kind', async () => {
  await run('new', 'from', '--footage');
  await run('media', 'from', 'add', 'Trail 01.mp4');
  for (const d of ['footage', 'assets', 'notes']) fs.mkdirSync(`${s.video('from')}/${d}`, { recursive: true });
  fs.copyFileSync(F + 'Trail 01.mp4', s.video('from') + '/footage/mine.mp4');
  fs.writeFileSync(s.video('from') + '/notes/facts.pdf', 'x');
  const x = JSON.parse(await run('do', 'files.list', '{"project":"from"}')),
    of = f => x.files.find(y => y.name === f).origin;
  assert.deepEqual([of('Trail 01.mp4'), of('mine.mp4'), of('facts.pdf')], ['footage', 'upload', 'upload']);
  assert.deepEqual(
    x.groups.filter(g => ['upload', 'footage'].includes(g.origin)).map(g => [g.name, g.count]),
    [
      ['Uploaded by you', 2],
      ['From the footage folder', 1],
    ],
  );
});
