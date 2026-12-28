import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, ff, probe, reading } from './helpers.mjs';
const s = await studio();
after(() => s.close());
ff(
  '-f',
  'lavfi',
  '-i',
  'testsrc2=s=1280x720:r=30:d=2',
  '-f',
  'lavfi',
  '-i',
  'sine=440:d=2',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  s.dir + '/footage/walk.mp4',
);
const video = f => {
  const p = probe(f),
    v = p.streams.find(x => x.codec_type === 'video');
  return [
    v.width,
    v.height,
    v.r_frame_rate,
    v.codec_name,
    v.color_space,
    Math.abs(+v.duration - p.format.duration) < 0.1,
  ];
};
test('footage: the size, speed and format that were chosen', async () => {
  const run = async (...a) => {
    const r = await s.cli(a);
    assert.equal(r.code, 0, r.err || r.out);
    return r.out;
  };
  await run('new', 'trip', '--footage', 'both', '--size', '720', '--fps', '24');
  await run('media', 'trip', 'add', 'walk.mp4');
  await run('edit', 'trip', '[{"op":"add","src":"walk"},{"op":"title","text":"Hi","time":0,"dur":1}]');
  await run('final', 'trip');
  const o = s.video('trip') + '/output/';
  assert.deepEqual(video(o + 'final.mp4'), [1280, 720, '24/1', 'h264', 'bt709', true]);
  assert.deepEqual(video(o + 'final-tall.mp4').slice(0, 3), [720, 1280, '24/1']);
  await run('final', 'trip', '--size', '1080', '--fps', '60', '--quality', 'small', '--codec', 'h265');
  assert.deepEqual(video(o + 'final-1080p60-small-h265.mp4'), [1920, 1080, '60/1', 'hevc', 'bt709', true]);
  assert.equal((await s.api('projects/trip')).options.size, 720, 'the project keeps its values');
  assert.notEqual((await s.cli(['final', 'trip', '--size', '333'])).code, 0);
  const e = await s.api('do/video.estimate', { project: 'trip', size: 2160 });
  assert.deepEqual([e.file, e.smaller], ['final-2160p24.mp4', ['walk']]);
});
test('a script video: drawn in the real size, with a title, a picture and a sound over it', async () => {
  await s.cli(['new', 'vid']);
  const V = s.video('vid');
  fs.writeFileSync(V + '/SCRIPT.md', '# V\n\n## 1. One\nHello there my friend.\n');
  fs.writeFileSync(
    V + '/scenes.js',
    "scene(c=>{c.add('<div style=\"width:1920px;height:1080px;background:#003366\"></div>','left:0;top:0')});",
  );
  ff('-f', 'lavfi', '-i', 'color=red:s=400x400', '-frames:v', '1', V + '/assets/red.png');
  ff('-f', 'lavfi', '-i', 'sine=880:d=1', V + '/assets/beep.wav');
  for (const f of ['red.png', 'beep.wav']) assert.equal((await s.cli(['media', 'vid', 'add', 'assets/' + f])).code, 0);
  const e = await s.cli([
    'edit',
    'vid',
    '[{"op":"picture","src":"red","time":0,"dur":1.5,"width":0.2,"x":0,"y":0},{"op":"sound","src":"beep","time":0},{"op":"title","text":"Over","time":0,"dur":1}]',
  ]);
  assert.equal(e.code, 0, e.err);
  assert.notEqual((await s.cli(['edit', 'vid', '{"op":"remove","id":"s1"}'])).code, 0, 'scenes follow the script');
  const w = s.dir + '/line.wav';
  reading(['Hello there my friend.'], w);
  assert.equal((await s.api('projects/vid/scenes/1/lines/0/upload', new Uint8Array(fs.readFileSync(w)))).status, 200);
  const r = await s.cli(['final', 'vid', '--size', '1440', '--fps', '25']);
  assert.equal(r.code, 0, r.err || r.out);
  const f = V + '/output/final-1440p25.mp4';
  assert.deepEqual(video(f).slice(0, 4), [2560, 1440, '25/1', 'h264']);
  const at = (x, y) => {
    ff(
      '-ss',
      '0.6',
      '-i',
      f,
      '-frames:v',
      '1',
      '-vf',
      `crop=20:20:${x}:${y},scale=1:1`,
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      s.dir + '/px',
    );
    return [...fs.readFileSync(s.dir + '/px')];
  };
  const a = at(200, 200),
    b = at(2300, 1200);
  assert.ok(a[0] > 180 && a[2] < 80, String(a));
  assert.ok(b[2] > 70 && b[0] < 40, String(b));
});
