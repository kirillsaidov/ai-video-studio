// The order of tracks, video on tracks and pieces of music: what the finished file shows and sounds like, and that the preview agrees.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { spawnSync } from 'child_process';
import { studio, browser, ff } from './helpers.mjs';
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
  // The color at a place of the picture at a time
  pixel = (f, t, x, y) => {
    const b = spawnSync('ffmpeg', [
      ...['-loglevel', 'error', ...(t ? ['-ss', String(t)] : []), '-i', f, '-frames:v', '1'],
      ...['-vf', `scale=1920:1080,crop=8:8:${x - 4}:${y - 4},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    ]).stdout;
    assert.equal(b.length, 3, 'no picture in ' + f);
    return [...b];
  },
  NAMES = { red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0], black: [0, 0, 0] },
  nameOf = c =>
    Object.entries(NAMES).toSorted(
      (a, b) => Math.hypot(...a[1].map((v, i) => v - c[i])) - Math.hypot(...b[1].map((v, i) => v - c[i])),
    )[0][0],
  // How loud a tone is in a part of a file, in dB
  tone = (f, hz, a, b) => {
    const e = spawnSync('ffmpeg', [
      ...['-hide_banner', '-ss', String(a), '-t', String(b - a), '-i', f],
      ...['-af', `bandpass=f=${hz}:w=30,bandpass=f=${hz}:w=30,volumedetect`, '-vn', '-f', 'null', '-'],
    ]).stderr.toString();
    return +/mean_volume: (-?[\d.]+)/.exec(e)[1];
  };
async function footage(n) {
  await run('new', n, '--footage', '--size', '720');
  const D = s.video(n);
  fs.mkdirSync(D + '/assets', { recursive: true });
  const clip = (name, color, hz) =>
    ff(
      ...['-f', 'lavfi', '-i', `color=${color}:s=640x360:r=30:d=6`, '-f', 'lavfi', '-i', `sine=${hz}:d=6`],
      ...['-pix_fmt', 'yuv420p', '-shortest', `${D}/assets/${name}.mp4`],
    );
  clip('red', 'red', 400);
  clip('blue', 'blue', 1000);
  ff('-f', 'lavfi', '-i', 'color=yellow:s=640x360', '-frames:v', '1', D + '/assets/yellow.png');
  ff('-f', 'lavfi', '-i', 'sine=2500:d=3', D + '/assets/song.wav');
  for (const f of ['red.mp4', 'blue.mp4', 'yellow.png']) await run('media', n, 'add', 'assets/' + f);
}
test('what lies above covers what lies below, also around the main row', async () => {
  await footage('order');
  await edit('order', { op: 'add', src: 'red' });
  // 0-2 s: a blue video over red. 2-4 s: a smaller red one before the yellow photo. 4-6 s: red alone.
  let r = await edit(
    'order',
    { op: 'picture', src: 'blue', time: 0, dur: 2, width: 0.5, x: 1, y: 1, volume: 0, speed: 2 },
    { op: 'split', time: 2 },
    { op: 'split', time: 4 },
    { op: 'track-add', kind: 'visual', name: 'Behind', index: 99 },
  );
  const behind = J('order').tracks.find(t => t.name === 'Behind');
  assert.equal(
    J('order')
      .tracks.filter(t => t.kind === 'visual')
      .at(-1).id,
    behind.id,
    'below the main row',
  );
  await edit(
    'order',
    { op: 'picture', src: 'yellow', time: 2, dur: 2, track: behind.id },
    { op: 'set', id: r.ids[1], scale: 0.5, atX: 0, atY: 0 },
  );
  await run('final', 'order');
  const f = s.video('order') + '/output/final.mp4',
    look = (t, x, y) => nameOf(pixel(f, t, x, y));
  assert.deepEqual([look(1, 300, 200), look(1, 1500, 900)], ['red', 'blue'], 'above the main row');
  assert.deepEqual([look(3, 300, 200), look(3, 1500, 900)], ['red', 'yellow'], 'behind a smaller main row');
  assert.deepEqual([look(5, 300, 200), look(5, 1500, 900)], ['red', 'red']);
  assert.ok(tone(f, 1000, 0.3, 1.7) > -45, 'the video on the track is heard');
  assert.ok(tone(f, 1000, 2.5, 5.5) < -60, 'and only as long as it is there');
  // The same in the preview, in the page
  const { p, close } = await browser(s.url + '/#/order');
  try {
    await p.waitForSelector('#film .block.clip');
    for (const [t, a, z] of [
      [1, 'red', 'blue'],
      [3, 'red', 'yellow'],
      [5, 'red', 'red'],
    ]) {
      const box = await p.locator('#film .ruler').boundingBox(),
        zoom = await p.evaluate(() => +document.querySelector('#film .zoom').value);
      await p.mouse.click(box.x + t * zoom, box.y + 10);
      await p.waitForTimeout(700);
      const fr = await p.locator('#film .frame').boundingBox(),
        got = await Promise.all(
          [
            [300, 200],
            [1500, 900],
          ].map(async ([x, y], i) => {
            const o = `${s.dir}/shot-${t}-${i}.png`;
            fs.writeFileSync(
              o,
              await p.screenshot({
                clip: { x: fr.x + (x / 1920) * fr.width, y: fr.y + (y / 1080) * fr.height, width: 4, height: 4 },
              }),
            );
            return nameOf(pixel(o, 0, 960, 540));
          }),
        );
      assert.deepEqual(got, [a, z], `preview at ${t} s`);
    }
  } finally {
    await close();
  }
  // Track above to below: the blue video disappears behind the main row
  const up = J('order').over.find(o => o.src === 'blue').track;
  await edit('order', { op: 'track-set', id: up, index: 99 });
  const pic = await act('timeline.pictures', { project: 'order', seconds: [1] });
  assert.equal(nameOf(pixel(pic.pictures[0], 0, 1500, 900)), 'red');
  await edit('order', { op: 'track-set', id: 'main', hidden: true });
  const p2 = await act('timeline.pictures', { project: 'order', seconds: [1, 5] });
  assert.equal(nameOf(pixel(p2.pictures[0], 0, 1500, 900)), 'blue');
  assert.equal(nameOf(pixel(p2.pictures[1], 0, 1500, 900)), 'black');
});
test('clips move between the main row and other tracks, and nothing else moves', async () => {
  await footage('lift');
  await edit(
    'lift',
    { op: 'add', src: 'red', out: 3 },
    { op: 'add', src: 'blue', out: 3 },
    { op: 'add', src: 'red', out: 3 },
  );
  await edit('lift', { op: 'title', text: 'Late', time: 5, dur: 1 });
  const [, b] = J('lift').clips;
  const { layout } = await import('../engine/layout.mjs'),
    when = () => layout({ ...J('lift'), fps: 30 }).over.find(o => o.text === 'Late').start;
  const { ids } = await edit('lift', { op: 'move', id: b.id, track: 'new', time: 1 });
  let e = J('lift');
  assert.deepEqual([e.clips.length, when()], [2, 5]);
  const o = e.over.find(o => o.id === ids[0]);
  assert.deepEqual([o.type, o.src, o.dur, o.volume], ['picture', 'blue', 3, 0]);
  await edit('lift', { op: 'move', id: o.id, track: 'main', index: 1 });
  e = J('lift');
  assert.deepEqual([e.clips.map(c => c.src).join(), when()], ['red,blue,red', 5]);
  assert.equal(e.clips[1].volume, undefined, 'still heard');
  await assert.rejects(edit('lift', { op: 'move', id: e.over[0].id, track: 'main' }), /videos and photos/);
  await assert.rejects(edit('lift', { op: 'track-remove', id: 'main' }), /cannot be deleted/);
});
test('music is made of pieces: several, moved, split, trimmed, faded and muted', async () => {
  await footage('tune');
  ff('-f', 'lavfi', '-i', 'sine=5000:d=2', s.video('tune') + '/assets/other.wav');
  await edit('tune', { op: 'add', src: 'red', volume: -60 }, { op: 'add', src: 'red', volume: -60 });
  await edit(
    'tune',
    { op: 'music', file: 'assets/song.wav', time: 1, dur: 5, fadeIn: 0, fadeOut: 0 },
    { op: 'music', file: 'assets/other.wav', time: 8, dur: 3, fadeIn: 0, fadeOut: 0 },
  );
  let e = J('tune');
  const [a, b] = e.over;
  assert.equal(e.tracks.find(t => t.id === a.track).name, 'Music');
  assert.equal(a.track, b.track, 'one after the other on one track');
  const { ids } = await edit('tune', { op: 'split', id: a.id, time: 3 });
  await edit('tune', { op: 'remove', id: a.id });
  await edit('tune', { op: 'trim', id: ids[0], side: 'end', time: 5 });
  e = J('tune').over.find(o => o.id === ids[0]);
  assert.deepEqual([e.in, e.dur], [2, 2]);
  await run('final', 'tune');
  const f = s.video('tune') + '/output/final.mp4';
  assert.ok(tone(f, 2500, 1, 2.8) < -60, 'the removed part is gone: ' + tone(f, 2500, 1, 2.8));
  assert.ok(tone(f, 2500, 3.2, 4.8) > -40, 'the rest is there, also after the file starts again');
  assert.ok(tone(f, 2500, 5.3, 7.8) < -60, 'cut off at the end');
  assert.ok(tone(f, 5000, 8.2, 10.8) > -40, 'the second piece, repeated');
  assert.ok(tone(f, 5000, 11.2, 11.9) < -60);
  await edit('tune', { op: 'track-set', id: 'music', muted: true });
  assert.ok(J('tune').tracks.find(t => t.name === 'Music').muted);
});
test('music of an older project becomes a piece at the first change, also after Undo', async () => {
  await footage('older');
  await edit('older', { op: 'add', src: 'red' });
  const f = s.video('older') + '/project.json',
    p = JSON.parse(fs.readFileSync(f));
  fs.writeFileSync(f, JSON.stringify({ ...p, music: { file: 'assets/song.wav', level: -20, about: 'Song' } }));
  assert.match((await act('timeline.get', { project: 'older' })).text, /music on t\d+ .*song\.wav/);
  assert.equal(J('older').over.length, 0, 'looking changes nothing');
  await edit('older', { op: 'title', text: 'Hi', time: 1 });
  let e = J('older');
  assert.deepEqual(e.over.map(o => o.type).toSorted(), ['music', 'title']);
  assert.deepEqual(JSON.parse(fs.readFileSync(f)).music, { level: -20 });
  await edit('older', { op: 'undo' });
  assert.deepEqual(
    J('older').over.map(o => o.type),
    ['music'],
    'Undo does not lose the music',
  );
  await act('music.use', { project: 'older', file: '' });
  assert.equal(J('older').over.length, 0);
  assert.equal((await act('timeline.get', { project: 'older' })).text.includes('music on'), false);
});
test('markers, all tracks split at once, and closing the gap', async () => {
  await footage('more');
  await edit('more', { op: 'add', src: 'red' });
  await edit(
    'more',
    { op: 'title', text: 'A', time: 0, dur: 2 },
    { op: 'title', text: 'B', time: 3, dur: 2 },
    { op: 'mark', time: 4, name: 'Here' },
  );
  await edit('more', { op: 'split', time: 1, all: true });
  let e = J('more');
  assert.deepEqual([e.clips.length, e.over.length, e.marks[0].name], [2, 3, 'Here']);
  const a = e.over.find(o => o.text === 'A');
  await edit('more', { op: 'remove', id: a.id, close: true });
  const { layout } = await import('../engine/layout.mjs'),
    l = layout({ ...J('more'), fps: 30 });
  assert.deepEqual(l.over.map(o => [o.text, o.start]).toSorted(), [
    ['A', 0],
    ['B', 2],
  ]);
  await edit('more', { op: 'mark-remove', id: e.marks[0].id });
  assert.ok(!J('more').marks?.length);
});
