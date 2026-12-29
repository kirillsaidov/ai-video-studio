// Faults that a review found on the tracks and in the finished video. Each test fails without its correction.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { spawnSync } from 'child_process';
import { studio, ff } from './helpers.mjs';
import { captionHtml, drawHtml, fadeAt, layout } from '../engine/layout.mjs';
const s = await studio();
after(() => s.close());
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  edit = (project, ...operations) => act('timeline.edit', { project, operations }),
  J = (n, f = 'edit') => JSON.parse(fs.readFileSync(`${s.video(n)}/${f}.json`)),
  run = async (...a) => {
    const r = await s.cli(a);
    assert.equal(r.code, 0, a.join(' ') + '\n' + r.err + r.out);
    return r.out;
  },
  level = (f, hz, a, b) =>
    +/mean_volume: (-?[\d.]+)/.exec(
      spawnSync('ffmpeg', [
        ...['-hide_banner', '-ss', String(a), '-t', String(b - a), '-i', f],
        ...['-af', `bandpass=f=${hz}:w=30,bandpass=f=${hz}:w=30,volumedetect`, '-vn', '-f', 'null', '-'],
      ]).stderr.toString(),
    )[1];
const script = async n => {
  await s.api('projects', { name: n });
  fs.writeFileSync(
    s.video(n) + '/SCRIPT.md',
    '## 1. One\n\nHi everyone. This is the second sentence of the script.\n\n## 2. Two\n\nAnd this is the second scene of it.\n',
  );
  fs.writeFileSync(s.video(n) + '/scenes.js', 'scene(c=>{c.add("<b>One</b>")});\nscene(c=>{c.add("<b>Two</b>")});\n');
};
const footage = async (n, volume = 1) => {
  await run('new', n, '--footage', '--size', '720');
  const D = s.video(n);
  fs.mkdirSync(D + '/assets', { recursive: true });
  ff(
    ...['-f', 'lavfi', '-i', 'color=red:s=320x180:r=30:d=6'],
    ...['-f', 'lavfi', '-i', `sine=400:d=6,volume=${volume}`],
    ...['-pix_fmt', 'yuv420p', '-shortest', D + '/assets/red.mp4'],
  );
  ff('-f', 'lavfi', '-i', 'color=yellow:s=320x180', '-frames:v', '1', D + '/assets/photo.png');
  ff('-f', 'lavfi', '-i', 'sine=2500:d=6', D + '/assets/song.wav');
  await run('media', n, 'add', 'assets/red.mp4');
  await run('media', n, 'add', 'assets/photo.png');
  await edit(n, { op: 'add', src: 'red' });
};
test('"split all" works in a video with a script, and leaves a locked main row alone', async () => {
  await script('split');
  await edit('split', { op: 'title', text: 'A', time: 0, dur: 3 }, { op: 'text', text: 'B', time: 0, dur: 3 });
  await edit('split', { op: 'split', all: true, time: 1.5 });
  assert.equal(J('split', 'layers').over.length, 4);
  await footage('rows');
  await edit('rows', { op: 'title', text: 'A', time: 0, dur: 3 }, { op: 'track-set', id: 'main', locked: true });
  await edit('rows', { op: 'split', all: true, time: 1.5 });
  assert.deepEqual([J('rows').clips.length, J('rows').over.length], [1, 2]);
  const c = J('rows').clips[0];
  await assert.rejects(edit('rows', { op: 'split', time: 1 }), /locked/);
  await assert.rejects(edit('rows', { op: 'duplicate', id: c.id }), /locked/);
  await assert.rejects(edit('rows', { op: 'paste', item: { src: 'red', in: 0, out: 2 }, time: 0 }), /locked/);
  assert.equal(J('rows').clips.length, 1);
});
test('an empty text does not delete a voice-over, and a picture may stay longer than an hour', async () => {
  await footage('texts');
  const { ids } = await edit('texts', { op: 'voice', text: 'What I say', time: 1 });
  for (const text of ['', '  ', null]) await assert.rejects(edit('texts', { op: 'set', id: ids[0], text }), /empty/);
  assert.equal(J('texts').over.find(o => o.id === ids[0]).text, 'What I say');
  const t = await edit('texts', { op: 'title', text: 'Title', time: 0 });
  await assert.rejects(edit('texts', { op: 'set', id: t.ids[0], text: '' }), /empty/);
  await edit('texts', { op: 'picture', src: 'photo', time: 0, dur: 5400 });
  assert.equal(J('texts').over.at(-1).dur, 5400);
});
test('the timeline with a deleted file can be opened, and says what is missing', async () => {
  await footage('gone');
  await edit('gone', { op: 'picture', src: 'photo', time: 0, dur: 2 });
  await act('files.delete', { project: 'gone', file: 'assets/photo.png', confirm: true });
  assert.equal(J('gone').over.length, 0);
  // Undo gives the picture back, but not its file
  await edit('gone', { op: 'undo' }).catch(() => {});
  const r = await s.api('projects/gone/film');
  assert.equal(r.status, 200, r.error);
  if (J('gone').over.length) {
    assert.match(r.problems.join(' '), /deleted from the project/);
    const f = await s.cli(['final', 'gone']);
    assert.notEqual(f.code, 0);
    assert.match(f.err, /deleted from the project/);
    assert.doesNotMatch(f.err, /TypeError|undefined|at .*\.mjs/);
  }
});
test('the width of a title, and fades at the end, are the same in the preview and the file', () => {
  const o = { type: 'title', text: 'A long title', dur: 3 },
    html = x => drawHtml({ id: 'a', start: 0, end: 3, ...o, ...x }, 'wide');
  assert.notEqual(html({ width: 0.3 }), html({}), 'the width changes something');
  const e = {
      clips: [{ id: 'c1', src: 'x', in: 0, out: 4 }],
      over: [{ id: 'a', type: 'sound', src: 'y', clip: 'c1', offset: 3, dur: 8, track: 't', fadeOut: 1 }],
      tracks: [{ id: 't', kind: 'audio' }],
    },
    l = layout(e),
    q = l.over[0];
  assert.equal(l.duration, 4);
  assert.ok(Math.abs(fadeAt(q, 0.5) - 0.5) < 0.01, 'it fades where the video ends');
  assert.ok(fadeAt({ ...q, fadeOut: undefined }, 0.999) < 0.1, 'a sound without a fade ends softly too');
  assert.equal(fadeAt({ type: 'music', start: 0, end: 5 }, 4.999), 1);
});
test('music stays there under footage that is nearly silent', async () => {
  for (const [n, v] of [
    ['quiet', 0.02],
    ['usual', 0.5],
  ]) {
    await footage(n, v);
    await edit(n, { op: 'music', file: 'assets/song.wav' });
  }
  await Promise.all(['quiet', 'usual'].map(n => run('final', n)));
  const [q, u] = ['quiet', 'usual'].map(n => level(s.video(n) + '/output/final.mp4', 2500, 1.5, 4.5));
  assert.ok(q > u - 8, `music at ${q} dB under quiet and ${u} dB under usual sound`);
});
test('cutting a picture with sound leaves no gap in it', async () => {
  await footage('cut');
  const { ids } = await edit('cut', { op: 'picture', src: 'red', time: 0, dur: 5, volume: 0 });
  await edit('cut', { op: 'split', id: ids[0], time: 2 });
  const l = layout(J('cut')).over.sort((a, b) => a.start - b.start);
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].fadeOut, l[1].fadeIn], [0, 0], 'the finished video has no dip either');
  assert.equal(fadeAt(l[0], 1.99), 1);
  assert.equal(fadeAt(l[1], 0), 1);
});
test('isometric: what is drawn after a parcel keeps its place behind other things', async () => {
  const scene = parcel =>
    `scene(c=>{P.block(c,{x:0,y:0,w:1,d:1,h:2});${parcel}P.block(c,{x:-1,y:-1,w:1,d:1,h:1,color:'gold'});});\n`;
  await act('projects.create', { name: 'iso', options: { style: 'isometric' } });
  fs.writeFileSync(s.video('iso') + '/SCRIPT.md', '## 1. One\n\nOne sentence is enough for this.\n');
  const see = async x => {
    fs.writeFileSync(s.video('iso') + '/scenes.js', scene(x));
    const { pictures } = await act('timeline.pictures', { project: 'iso', seconds: [2] });
    return spawnSync('ffmpeg', ['-loglevel', 'error', '-i', pictures[0], '-f', 'md5', '-']).stdout.toString();
  };
  assert.equal(await see('P.parcel(c,{points:[[0,0],[1,0]],t:99});'), await see(''));
});
test('still pictures show a title as it is at that moment, while it comes and goes', async () => {
  await script('still');
  await edit('still', { op: 'title', text: 'MMMMMM', time: 0, dur: 4, leave: 'fade', leaveTime: 1.2 });
  const { pictures } = await act('timeline.pictures', { project: 'still', seconds: [2, 3.4, 3.9] }),
    bright = f =>
      ff(...['-i', f, '-vf', 'crop=iw/2:ih/4:iw/4:3*ih/8,format=gray,scale=200:-2'], '-f', 'rawvideo', '-').reduce(
        (a, v) => a + (v > 200),
        0,
      );
  const [full, half, end] = pictures.map(bright);
  assert.ok(full > 300, 'the title is seen: ' + full);
  assert.ok(half < full / 2 && end < full / 10, [full, half, end].join(' '));
});
test('dark text gets a light glow, light text a dark one', () => {
  const css = color => drawHtml({ type: 'title', text: 'A', color, start: 0, end: 2 }, 'wide');
  assert.match(css('#12161f'), /text-shadow:[^"]*rgba\(255,255,255/);
  assert.match(css('#ffffff'), /text-shadow:[^"]*rgba\(0,0,0/);
  assert.match(css(undefined), /text-shadow:[^"]*rgba\(0,0,0/);
});
