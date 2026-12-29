// The track editor by hand, in both browsers: many tracks, sizes, order, music, choosing several things, and every shortcut.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, firefox, hasFirefox, ff, sleep } from './helpers.mjs';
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
for (const [name, open, skip] of [
  ['Chromium', u => browser(u), false],
  ['Firefox', u => firefox(u), !hasFirefox()],
]) {
  test(`${name}: music is an ordinary thing on a track`, { skip }, async () => {
    const n = 'm' + name.toLowerCase();
    await make(n);
    await edit(n, { op: 'music', file: 'assets/song.wav' });
    const { p, errors, close } = await open(s.url + '/#/' + n);
    try {
      const m = () => J(n).over.filter(o => o.type === 'music'),
        block = () => p.locator('#film .block.music'),
        z = await p
          .waitForSelector('#film .block.music')
          .then(() => p.evaluate(() => +document.querySelector('#film .zoom').value)),
        seen = async l => {
          return l.evaluate(e => {
            e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const r = e.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          });
        },
        pull = async (l, dx, dy = 0) => {
          const [x, y] = l;
          await p.mouse.move(x, y);
          await p.mouse.down();
          await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 });
          await p.mouse.move(x + dx, y + dy, { steps: 4 });
          await p.mouse.up();
        };
      await p.keyboard.press('n'); // without snapping, so the numbers are exact
      // from the beginning: cut two seconds off, then the end, then move it
      let b = await seen(block());
      await pull([b.x + 2, b.y + 20], 2 * z);
      await until(() => !m()[0].whole && Math.abs(m()[0].offset - 2) < 0.1, 'the beginning is cut off');
      await drawn(p, n);
      assert.ok(Math.abs(m()[0].in - 2) < 0.1, 'and what remains sounds as before');
      await p.keyboard.press('f');
      await sleep(200);
      const z2 = await p.evaluate(() => +document.querySelector('#film .zoom').value);
      b = await seen(block());
      await pull([b.x + b.width - 3, b.y + 20], -8 * z2);
      await until(() => Math.abs(m()[0].dur - 10) < 0.2, 'the end is cut off');
      await drawn(p, n);
      b = await seen(block());
      await pull([b.x + b.width / 2, b.y + 20], 3 * z2);
      await until(() => Math.abs(m()[0].offset - 5) < 0.2, 'it moves');
      await drawn(p, n);
      // split it at the cursor
      const r = await p.locator('#film .ruler').boundingBox();
      await p.mouse.click(r.x + 9 * z2, r.y + 8);
      await block().click({ position: { x: 4 * z2, y: 20 } });
      await p.keyboard.press('s');
      await until(() => m().length === 2, 'it is split');
      await drawn(p, n);
      assert.ok(Math.abs(m()[0].dur + m()[1].dur - 10) < 0.2);
      // a fade by its handle
      await block().first().click();
      const h = await p.locator('#film .block.on .fader.in').boundingBox();
      await pull([h.x + 6, h.y + 6], z2);
      await until(
        () => Math.abs((m()[0].fadeIn || 0) - 1) < 0.3 || Math.abs(m()[0].fadeIn - 2.5) < 0.3,
        'the fade is set',
      );
      await drawn(p, n);
      // the menu names the keys
      await block().first().click({ button: 'right' });
      await p.waitForSelector('.menu');
      const keys = await p.$$eval('.menu button', l =>
        l.map(b => [b.querySelector('span')?.textContent, b.querySelector('kbd')?.textContent]),
      );
      for (const [t, k] of [
        ['Cut', 'Ctrl+X'],
        ['Copy', 'Ctrl+C'],
        ['Split at the cursor', 'S'],
        ['Delete', 'Delete'],
      ])
        assert.equal(keys.find(x => x[0] === t)?.[1], k, t);
      await p.shot?.('music-menu');
      await p.keyboard.press('Escape');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
  test(`${name}: many tracks scroll, parts get other sizes, tracks change places`, { skip }, async () => {
    const n = 't' + name.toLowerCase();
    await make(n);
    await edit(
      n,
      ...Array.from({ length: 28 }, (_, i) => ({
        op: 'track-add',
        kind: i % 4 ? 'visual' : 'sound',
        name: 'Row ' + i,
      })),
    );
    const { p, errors, close } = await open(s.url + '/#/' + n);
    try {
      await p.waitForSelector('#film .name >> text="Row 27"');
      const at = () =>
          p.evaluate(() => {
            const y = q => document.querySelector('#film ' + q).getBoundingClientRect().top;
            return [document.querySelector('#film .scroll').scrollTop, y('.name') - y('.lane')];
          }),
        box = q => p.locator(q).first().boundingBox();
      for (const q of ['#film .scroll', '#film .names']) {
        const b = await box(q);
        await p.mouse.move(b.x + 40, b.y + 80);
        await p.mouse.wheel(0, 400);
        await until(async () => (await at())[0] > 150 && Math.abs((await at())[1]) < 2, 'both scroll: ' + q);
        for (let i = 0; i < 8; i++) await p.mouse.wheel(0, -500); // Firefox scrolls at most one page at a time
        await until(async () => (await at())[0] === 0 && Math.abs((await at())[1]) < 2, 'back to the top: ' + q);
      }
      // a row and its name stay beside each other at the very end
      await p.evaluate(() => (document.querySelector('#film .scroll').scrollTop = 1e6));
      await sleep(200);
      const ends = await p.evaluate(() => {
        const l = [...document.querySelectorAll('#film .lane')].at(-1).getBoundingClientRect(),
          m = [...document.querySelectorAll('#film .name')].at(-1).getBoundingClientRect(),
          b = document.querySelector('#film .scroll').getBoundingClientRect();
        return [l.top - m.top, b.bottom - l.bottom];
      });
      assert.ok(Math.abs(ends[0]) < 2 && ends[1] > 0, 'the last row is visible: ' + ends);
      await p.evaluate(() => (document.querySelector('#film .scroll').scrollTop = 0));
      // sizes
      for (const [label, dx, dy, q, side] of [
        ['Height of the tracks', 0, -90, '.strip', 'height'],
        ['Width of the media list', 60, 0, '.lib', 'width'],
        ['Width of the properties', -60, 0, '.props', 'width'],
        ['Width of the track names', 50, 0, '.names', 'width'],
      ]) {
        const was = (await box('#film ' + q))[side],
          g = await box(`#film .sizer[aria-label="${label}"]`),
          x = g.x + g.width / 2,
          y = g.y + Math.min(g.height / 2, 60);
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + dx, y + dy, { steps: 4 });
        await p.mouse.up();
        const now = (await box('#film ' + q))[side];
        assert.ok(Math.abs(now - was - Math.abs(dx || dy)) < 3, `${label}: ${was} to ${now}`);
      }
      const wide = (await box('#film .names')).width;
      await p.reload();
      await p.waitForSelector('#film .name >> text="Row 27"');
      assert.equal((await box('#film .names')).width, wide, 'the size is remembered');
      await p.locator('#film .sizer[aria-label="Width of the track names"]').dblclick({ position: { x: 4, y: 60 } });
      await until(async () => (await box('#film .names')).width < wide, 'a double-click brings back the usual size');
      // order: by its name, by the keys, and the main row too
      const names = () =>
          J(n)
            .tracks.filter(t => t.kind === 'visual')
            .map(t => t.name),
        first = names()[0],
        a = await box('#film .name >> nth=0'),
        c = await box('#film .name >> nth=2');
      await p.mouse.move(a.x + 20, a.y + 12);
      await p.mouse.down();
      await p.mouse.move(a.x + 20, c.y + c.height - 4, { steps: 6 });
      await p.shot?.('track-drag');
      await p.mouse.up();
      await until(() => names()[2] === first, 'the first track is now the third');
      await p.keyboard.press('Alt+ArrowUp');
      await until(() => names()[1] === first, 'and up by one with the keys');
      await p.locator('#film .name[data-track=main]').click({ position: { x: 20, y: 30 } });
      await p.keyboard.press('Alt+ArrowUp');
      const before = names().indexOf('Video');
      await until(() => names().indexOf('Video') <= before && names().at(-1) !== 'Video', 'the main row moves too');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
  test(
    `${name}: a frame chooses several, they move together, and every shortcut does something`,
    { skip },
    async () => {
      const n = 'k' + name.toLowerCase();
      await make(n);
      await edit(
        n,
        { op: 'title', text: 'A', time: 1, dur: 2 },
        { op: 'picture', src: 'red', time: 2, dur: 2, width: 0.3, volume: 0 },
        { op: 'title', text: 'C', time: 12, dur: 2 },
        { op: 'sound', src: 'red', time: 1, dur: 3 },
      );
      const { p, errors, close } = await open(s.url + '/#/' + n);
      try {
        await p.waitForSelector('#film .block.sound');
        const step = async (f, what) => {
          await until(f, what);
          await drawn(p, n);
        };
        const over = t => J(n).over.filter(o => o.type === t),
          on = () => p.$$eval('#film .block.on', l => l.length),
          time = () => p.$eval('#film .time', e => e.textContent.split(' of ')[0]),
          press = k => p.keyboard.press(k),
          r = await p.locator('#film .ruler').boundingBox(),
          z = await p.evaluate(() => +document.querySelector('#film .zoom').value),
          t1 = await p.locator('#film .lane').nth(0).boundingBox(),
          t2 = await p.locator('#film .lane').nth(1).boundingBox();
        await p.mouse.move(r.x + 0.4 * z, t1.y + 6);
        await p.mouse.down();
        await p.mouse.move(r.x + 5 * z, t2.y + 20, { steps: 6 });
        await p.mouse.up();
        assert.equal(await on(), 2, 'the frame chose the title and the video');
        const x = await p.locator('#film .block.title').first().boundingBox();
        await press('n');
        await p.mouse.move(x.x + x.width / 2, x.y + 18);
        await p.mouse.down();
        await p.mouse.move(x.x + x.width / 2 + z, x.y + 18, { steps: 5 });
        await p.mouse.up();
        await step(
          () => Math.abs(over('title')[0].offset - 2) < 0.1 && Math.abs(over('picture')[0].offset - 3) < 0.1,
          'both moved',
        );
        await press('Escape');
        assert.equal(await on(), 0);
        // the cursor
        await press('Home');
        assert.equal(await time(), '0:00.0');
        await press('Shift+ArrowRight');
        assert.equal(await time(), '0:01.0');
        await press('ArrowDown');
        assert.equal(await time(), '0:02.0', 'the next edge');
        await press('ArrowUp');
        assert.equal(await time(), '0:01.0');
        await press('End');
        assert.match(await time(), /0:20/);
        // cut off, split, copy, properties, gap
        const go = async t => p.mouse.click(r.x + t * z, r.y + 8),
          title = p.locator('#film .block.title').first();
        await title.click();
        await go(3);
        await press('w');
        await step(() => Math.abs(over('title')[0].dur - 1) < 0.1, 'W cuts off the end');
        await press('Control+z');
        await step(() => over('title')[0].dur === 2, 'undo');
        await press('Control+Shift+z');
        await step(() => over('title')[0].dur < 2, 'redo');
        await press('Control+z');
        await step(() => over('title')[0].dur === 2, 'undo');
        await edit(n, { op: 'set', id: over('title')[0].id, color: '#ff0000' });
        await p.reload(); // what others change is seen at the latest then
        await p.waitForSelector('#film .block.sound');
        await title.click();
        await press('Control+Alt+c');
        await p.locator('#film .block.title').nth(1).click();
        await press('Control+Alt+v');
        await step(() => over('title').every(o => o.color === '#ff0000'), 'the properties are pasted');
        await press('Control+c');
        await go(16);
        await press('Control+v');
        await step(() => over('title').length === 3, 'pasted');
        await press('Shift+Delete');
        await step(() => over('title').length === 2, 'deleted');
        const count = J(n).clips.length + J(n).over.length;
        await go(3);
        await press('Shift+s');
        await step(() => J(n).clips.length + J(n).over.length > count + 1, 'all tracks are split');
        await go(5);
        await press('k');
        await step(() => J(n).marks?.length === 1, 'a marker');
        await p.waitForSelector('#film .mark');
        // the track
        await p.locator('#film .block.sound').first().click();
        const snd = () => J(n).tracks.find(t => t.id === over('sound')[0].track);
        await press('m');
        await step(() => snd().muted, 'M mutes');
        await press('l');
        await step(() => snd().locked, 'L locks');
        await press('l');
        await step(() => !snd().locked, 'and unlocks');
        await press('o');
        await p.waitForSelector('#film .solobadge');
        await press('o');
        await p.locator('#film .block.title').first().click();
        await press('h');
        await step(() => J(n).tracks[0].hidden || J(n).tracks[1].hidden, 'H hides');
        // the view
        const seen = async l => {
          return l.evaluate(e => {
            e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const r = e.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          });
        };
        const zoom = () => p.$eval('#film .zoom', e => +e.value);
        const z0 = await zoom();
        await press('+');
        assert.ok((await zoom()) > z0);
        await press('-');
        await press('t');
        assert.equal(await p.getAttribute('#film .board', 'data-rows'), 'tall');
        await press('?');
        await p.waitForSelector('dialog.keys');
        await p.shot?.('shortcuts-' + name);
        await press('Escape');
        await p.waitForSelector('dialog.keys', { state: 'detached' });
        await press('t');
        assert.equal(await p.getAttribute('#film .board', 'data-rows'), 'low');
        // a clip leaves the main row and comes back
        const clips = J(n).clips.length,
          k = await seen(p.locator('#film .block.clip').last()),
          top = await p.locator('#film .lane').nth(1).boundingBox();
        await p.mouse.move(k.x + Math.min(200, k.width / 2), k.y + 15);
        await p.mouse.down();
        await p.mouse.move(k.x + Math.min(200, k.width / 2) + 6, top.y + 12, { steps: 6 });
        await p.mouse.up();
        await step(() => J(n).clips.length === clips - 1, 'the clip lies on another track');
        await p.shot?.('editor');
        assert.deepEqual(errors, []);
      } finally {
        await close();
      }
    },
  );
}
