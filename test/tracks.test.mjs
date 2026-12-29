// Tracks and what lies on them: by hand in both browsers, by operation, and in the finished picture.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { spawnSync } from 'child_process';
import { studio, browser, firefox, hasFirefox, ff } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  J = (n, f = 'layers') => JSON.parse(fs.readFileSync(`${s.video(n)}/${f}.json`)),
  edit = (project, ...operations) => act('timeline.edit', { project, operations }),
  fails = (p, re) => assert.rejects(p, re);
const script = async n => {
  await s.api('projects', { name: n });
  fs.writeFileSync(
    s.video(n) + '/SCRIPT.md',
    '## 1. One\n\nHi everyone. This is the second sentence of the script.\n\n## 2. Two\n\nAnd this is the second scene of it.\n',
  );
  fs.writeFileSync(
    s.video(n) + '/scenes.js',
    'scene(c=>{c.add("<b style=\'font-size:90px\'>One</b>")});\nscene(c=>{c.add("<b style=\'font-size:90px\'>Two</b>")});\n',
  );
};
const say = async (n, scene = 1) => {
  const l = (await s.api('projects/' + n)).scenes[scene - 1].lines,
    sec = l.at(-1).end + 0.2,
    b = new Int16Array((sec * 48000) | 0);
  for (let i = 0; i < b.length; i++) b[i] = Math.sin(i * 0.05) * 9000;
  const { id } = await s.api(`projects/${n}/takes`, { scene, first: 0, from: 0, lines: l });
  await s.api(`projects/${n}/takes/${id}?at=0`, new Uint8Array(b.buffer));
  return s.api(`projects/${n}/takes/${id}/finish`, { stop: sec });
};
test('operations: tracks, room, locks, copies, splits and undo', async () => {
  await script('ops');
  await edit(
    'ops',
    { op: 'title', text: 'A', time: 0, dur: 3 },
    { op: 'title', text: 'B', time: 1, dur: 3 },
    { op: 'title', text: 'C', time: 5, dur: 1 },
  );
  let e = J('ops');
  assert.equal(e.over[0].track, 't1');
  assert.notEqual(e.over[1].track, 't1', 'what overlaps gets a track of its own');
  assert.equal(e.over[2].track, 't1');
  assert.equal(e.tracks[0].id, e.over[1].track, 'the new track lies on top');
  await edit('ops', { op: 'track-set', id: 't1', locked: true, name: 'Mine' });
  await fails(edit('ops', { op: 'remove', id: e.over[0].id }), /locked/);
  await fails(edit('ops', { op: 'track-remove', id: 't1' }), /locked/);
  await fails(edit('ops', { op: 'set', id: e.over[1].id, track: 't4' }), /sound track/);
  await edit('ops', { op: 'track-set', id: 't1', locked: false });
  let r = await edit('ops', { op: 'split', id: e.over[0].id, time: 1.5 });
  e = J('ops');
  const [a, b] = [e.over[0], e.over.find(o => o.id === r.ids[0])];
  assert.deepEqual([a.dur, b.offset, b.dur], [1.5, 1.5, 1.5]);
  r = await edit('ops', { op: 'duplicate', id: b.id });
  assert.equal(J('ops').over.find(o => o.id === r.ids[0]).offset, 3);
  await edit('ops', { op: 'trim', id: b.id, side: 'start', time: 2 });
  assert.deepEqual([J('ops').over.find(o => o.id === b.id).offset, J('ops').over.find(o => o.id === b.id).dur], [2, 1]);
  const n = J('ops').over.length;
  await edit('ops', { op: 'track-remove', id: 't1' });
  assert.ok(J('ops').over.length < n);
  assert.ok(!J('ops').tracks.some(t => t.id === 't1'));
  await edit('ops', { op: 'undo' });
  assert.equal(J('ops').over.length, n);
  await edit('ops', { op: 'captions' });
  await fails(edit('ops', { op: 'captions' }), /already/);
  for (const x of [
    { op: 'text', text: 'x', time: 0, color: 'red;x' },
    { op: 'shape', shape: 'star', time: 0 },
    { op: 'track-set', id: 'music', locked: true },
    { op: 'paste', item: { type: 'picture', src: 'nothing', dur: 2, offset: 0 }, time: 0 },
    { op: 'split', time: 1 },
    { op: 'remove', id: 's1' },
  ])
    await fails(edit('ops', x), /./);
  assert.match(r.text, /Tracks, the top one first/);
});
test('projects from before there were tracks keep everything', async () => {
  await script('old');
  fs.writeFileSync(
    s.video('old') + '/layers.json',
    JSON.stringify({
      version: 4,
      over: [
        { id: 'o1', type: 'title', text: 'One', clip: 's1', offset: 0, dur: 2, scene: '1. One' },
        { id: 'o2', type: 'title', text: 'Two', clip: 's2', offset: 0, dur: 2, scene: '2. Two' },
      ],
    }),
  );
  await edit('old', { op: 'track-set', id: 't1', name: 'Titles' });
  const e = J('old');
  assert.deepEqual(
    e.over.map(o => [o.id, o.track, o.text]),
    [
      ['o1', 't1', 'One'],
      ['o2', 't1', 'Two'],
    ],
  );
  assert.deepEqual(
    e.tracks.map(t => t.name),
    ['Titles', 'Pictures', 'Video', 'Sounds'],
  );
});
test('the preview, the still and the finished video show the same elements', async () => {
  const F = s.dir + '/footage';
  ff(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=30:d=3',
    '-f',
    'lavfi',
    '-i',
    'sine=440:d=3',
    '-shortest',
    '-pix_fmt',
    'yuv420p',
    F + '/a.mp4',
  );
  ff('-f', 'lavfi', '-i', 'color=c=orange:s=400x300', '-frames:v', '1', F + '/p.png');
  await act('projects.create', { name: 'el', kind: 'footage' });
  for (const f of ['a.mp4', 'p.png']) assert.equal((await s.cli(['media', 'el', 'add', f])).code, 0);
  const all = { time: 0, dur: 3 };
  await edit(
    'el',
    { op: 'add', src: 'a' },
    { op: 'background', ...all, color: '#223355', opacity: 0.6 },
    { op: 'picture', src: 'p', ...all, width: 0.2, x: 0.95, y: 0.1, rotate: 12, opacity: 0.9, enter: 'right' },
    { op: 'title', text: 'Title', sub: 'second', ...all, pos: 'top', box: '#aa3355', font: 'hand' },
    { op: 'text', text: 'Free text', ...all, x: 0.2, y: 0.4, outline: '#000000', rotate: -8, enter: 'up' },
    { op: 'lower', text: 'Ada', sub: 'Engineer', ...all },
    { op: 'callout', text: 'Look', ...all, x: 0.75, y: 0.4, toX: 0.6, toY: 0.6 },
    { op: 'shape', shape: 'circle', ...all, width: 0.1, height: 0.15, fill: '#336699' },
    { op: 'shape', shape: 'arrow', ...all, x: 0.8, y: 0.9, toX: 0.6, toY: 0.75 },
    { op: 'highlight', ...all, width: 0.9, height: 0.9 },
    { op: 'blur', ...all, x: 0.12, y: 0.12, width: 0.2, height: 0.2 },
    { op: 'text', text: 'NOT SEEN', ...all, size: 4, track: 'new' },
  );
  const e = J('el', 'edit');
  await edit(
    'el',
    { op: 'track-set', id: e.over.at(-1).track, hidden: true },
    { op: 'track-set', id: 'video', muted: true },
  );
  const [still, done, seen] = await Promise.all([
    act('timeline.pictures', { project: 'el', seconds: [1.5] }).then(r => r.pictures[0]),
    s.cli(['final', 'el']).then(r => {
      assert.equal(r.code, 0, r.out + r.err);
      return s.video('el') + '/output/final.mp4';
    }),
    (async () => {
      const { p, errors, close } = await browser(s.url + '/#/el');
      try {
        await p.waitForSelector('#film .block.clip');
        await p
          .evaluate(() => {
            const r = document.querySelector('#film .ruler').getBoundingClientRect(),
              z = +document.querySelector('#film .zoom').value;
            const o = {
              clientX: r.left + 1.5 * z,
              clientY: r.top + 5,
              bubbles: true,
              pointerId: 1,
              pointerType: 'mouse',
              button: 0,
            };
            document.querySelector('#film .ruler').dispatchEvent(new PointerEvent('pointerdown', o));
          })
          .catch(() => {});
        await p.waitForTimeout(1200);
        await p.evaluate(() => {
          document.querySelector('.edge').style.visibility = 'hidden';
        });
        const f = s.dir + '/seen.png';
        await p.locator('#film .frame').screenshot({ path: f });
        assert.deepEqual(errors, []);
        return f;
      } finally {
        await close();
      }
    })(),
  ]);
  const shot = s.dir + '/done.png';
  ff('-ss', '1.5', '-i', done, '-frames:v', '1', shot);
  const same = (a, b, w = 640) =>
    +/All:([\d.]+)/.exec(
      spawnSync(
        'ffmpeg',
        [
          '-i',
          a,
          '-i',
          b,
          '-lavfi',
          `[0]scale=${w}:360,format=yuv444p[a];[1]scale=${w}:360,format=yuv444p[b];[a][b]ssim`,
          '-f',
          'null',
          '-',
        ],
        { encoding: 'utf8' },
      ).stderr,
    )?.[1];
  const x = same(still, shot),
    y = same(seen, shot);
  assert.ok(x > 0.97, 'still ' + x);
  assert.ok(y > 0.85, 'preview ' + y);
  assert.match(
    spawnSync('ffmpeg', ['-i', done, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr,
    /mean_volume: -(9\d|inf)/,
    'the muted video track is silent',
  );
});
test('a picture of a drawn scene has what lies over it', async () => {
  await script('still');
  const get = async () => (await act('timeline.pictures', { project: 'still', seconds: [2] })).pictures[0],
    px = f => [
      ...spawnSync('ffmpeg', [
        '-loglevel',
        'error',
        '-i',
        f,
        '-vf',
        'crop=40:40:300:300,scale=1:1',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        '-',
      ]).stdout,
    ],
    size = f => fs.readFileSync(f).readUInt32BE(20);
  const a = await get(),
    dark = px(a);
  assert.equal(size(a), 1080);
  await edit('still', {
    op: 'shape',
    shape: 'rect',
    time: 1,
    dur: 3,
    x: 0.17,
    y: 0.3,
    width: 0.1,
    height: 0.2,
    fill: '#ff0000',
    color: '#ff0000',
  });
  const red = px(await get());
  assert.ok(red[0] > 230 && red[1] < 30 && dark[0] < 100, dark + ' ' + red);
  const r = await s.cli(['stills', 'still', '1:2']);
  assert.equal(r.code, 0, r.err);
  const f = s.video('still') + '/build/stills/01_0020.png';
  assert.equal(size(f), 1380, 'with the narration below');
  assert.ok(px(f)[0] > 230);
});
for (const [name, open, skip] of [
  ['Chromium', u => browser(u)],
  ['Firefox', firefox, !hasFirefox() && 'Firefox for tests is not installed'],
])
  test(`${name}: tracks by hand`, { skip }, async () => {
    const n = 'h' + name.toLowerCase();
    await script(n);
    const { p, errors, close } = await open(s.url + '/#/' + n);
    const over = () => J(n).over,
      names = () => p.$$eval('#film .names .name[data-track] span', l => l.map(x => x.textContent)),
      wait = (f, a) => p.waitForFunction(f, a),
      pick = t => p.click(`.menu >> text="${t}"`);
    try {
      await p.click('[data-view=tracks]');
      await p.waitForSelector('#film .block.scene');
      assert.equal(
        await p.$$eval('#film .block.said', l => l.length),
        0,
        'nothing is recorded, so the voice track is empty',
      );
      await say(n);
      await p.waitForSelector('#film .block.said');
      assert.equal(await p.$$eval('#film .block.said', l => l.length), 2);
      // add, delete by right-click, undo
      await p.click('#film .add');
      await pick('Text');
      await p.waitForSelector('#film .block.text.on');
      await p.click('#film .block.text', { button: 'right' });
      await pick('Delete');
      await wait(() => !document.querySelector('#film .block.text'));
      await p.click('#film .undo');
      await p.waitForSelector('#film .block.text');
      // copy, paste, choose both, delete both
      await p.click('#film .block.text');
      await p.keyboard.press('Control+d');
      await wait(() => document.querySelectorAll('#film .block.text').length === 2);
      await p
        .locator('#film .block.text')
        .first()
        .click({ modifiers: ['Control'] });
      await wait(() => document.querySelectorAll('#film .block.on').length === 2);
      await p.keyboard.press('Delete');
      await wait(() => !document.querySelector('#film .block.text'));
      await p.keyboard.press('Control+z');
      await wait(() => document.querySelectorAll('#film .block.text').length === 2);
      // tracks: add, rename, move, hide, lock, delete
      await p.click('#film .addtrack');
      await pick('Text and shapes');
      await wait(() => document.querySelectorAll('#film .name[data-track]').length === 5);
      await p.locator('#film .names .iconbtn[aria-label^="Menu of"]').first().click();
      await pick('Rename');
      await p.fill('dialog.question input', 'Notes');
      await p.click('dialog.question button.primary');
      await wait(() => document.querySelector('#film .name[data-track] span').textContent === 'Notes');
      await p.locator('#film .names .iconbtn[aria-label="Menu of Notes"]').click();
      await pick('Move down');
      await wait(() => document.querySelectorAll('#film .name[data-track] span')[1].textContent === 'Notes');
      assert.deepEqual((await names()).slice(0, 2), ['Titles', 'Notes']);
      // drag a text to the other track
      const id = over()[0].id,
        b = await p.locator(`#film .block[data-id=${id}]`).boundingBox(),
        l = await p.locator('#film .lane').nth(1).boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + 15);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2 + 10, l.y + 15, { steps: 5 });
      await p.mouse.up();
      const notes = J(n).tracks.find(t => t.name === 'Notes').id;
      for (let i = 0; i < 40 && over().find(o => o.id === id).track !== notes; i++) await p.waitForTimeout(50);
      assert.equal(over().find(o => o.id === id).track, notes);
      // move it in the preview
      await p.locator(`#film .block[data-id=${id}]`).click();
      await p.waitForSelector('#film .grab:not([hidden])');
      const g = await p.locator('#film .grab').boundingBox();
      await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await p.mouse.down();
      await p.mouse.move(g.x + g.width / 2 - 120, g.y + g.height / 2 - 60, { steps: 5 });
      await p.mouse.up();
      for (let i = 0; i < 40 && over().find(o => o.id === id).x === undefined; i++) await p.waitForTimeout(50);
      const o = over().find(o => o.id === id);
      assert.ok(o.x < 0.45 && o.y < 0.45, JSON.stringify(o));
      await p.shot?.('tracks');
      await p.click('#film .iconbtn[aria-label="Hide Notes"]');
      await p.waitForSelector('#film .lane.offline');
      await p.click('#film .iconbtn[aria-label="Lock Notes"]');
      await p.waitForSelector('#film .lane.locked');
      await p.click('#film .iconbtn[aria-label="Unlock Notes"]');
      await p.waitForSelector('#film .lane.locked', { state: 'detached' });
      await p.click('#film .iconbtn[aria-label="Menu of Notes"]');
      await pick('Delete track');
      await wait(() => document.querySelectorAll('#film .name[data-track]').length === 4);
      await p.click('#film .undo');
      await wait(() => document.querySelectorAll('#film .name[data-track]').length === 5);
      // the voice: delete one sentence, bring it back, make it shorter
      await p.locator('#film .block.said').nth(1).click({ button: 'right' });
      await pick('Delete recording');
      await wait(() => document.querySelectorAll('#film .block.said').length === 1);
      await p.click('#film .undo');
      await wait(() => document.querySelectorAll('#film .block.said').length === 2);
      const len = async () => {
          const l = (await s.api('projects/' + n)).scenes[0].lines[1];
          return l.end - l.start;
        },
        l0 = await len(),
        v = await p.locator('#film .block.said').nth(1).boundingBox();
      await p.mouse.move(v.x + v.width - 3, v.y + 30);
      await p.mouse.down();
      await p.mouse.move(v.x + v.width - 33, v.y + 30, { steps: 5 });
      await p.mouse.up();
      for (let i = 0; i < 60 && (await len()) > l0 - 0.3; i++) await p.waitForTimeout(50);
      assert.ok((await len()) < l0 - 0.3);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
