// The media page, tracks of a script video, dragging, and the designs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ff, ready, sleep, ROOT } from './helpers.mjs';
const s = await studio();
after(() => s.close());
await s.cli(['new', 'vid']);
const V = s.video('vid');
ff('-f', 'lavfi', '-i', 'color=red:s=400x300', '-frames:v', '1', V + '/assets/red.png');
ff('-f', 'lavfi', '-i', 'sine=440:d=2', V + '/assets/beep.wav');
ff('-f', 'lavfi', '-i', 'color=blue:s=400x300', '-frames:v', '1', s.dir + '/blue.png');
test('media: search, kinds, upload, rename, delete', async () => {
  const { p, errors, close } = await browser(s.url + '/#/vid');
  try {
    await ready(p);
    await p.click('[data-view=media]');
    await p.waitForSelector('figure >> text=red.png');
    const count = () => p.$$eval('figure', f => f.length),
      all = await count();
    await p.fill('.mediabar input[type=search], .mediabar input >> nth=0', 'beep');
    await p.waitForFunction(() => document.querySelectorAll('figure').length === 1);
    await p.fill('.mediabar input >> nth=0', '');
    await p.click('text=Images');
    await p.waitForFunction(() =>
      [...document.querySelectorAll('figure b')].every(b => /png|svg|jpg/.test(b.textContent)),
    );
    await p.setInputFiles('#mup', s.dir + '/blue.png');
    await p.waitForSelector('figure >> text=blue.png');
    // Where is it from? Only what there is, with numbers, and a word about what belongs to it
    const sources = await p.$$eval('#morigin option', l => l.map(o => [o.value, o.textContent]));
    assert.equal(sources[0][1], 'Where is it from?');
    assert.ok(!sources.some(o => o[0] === 'footage'), 'nothing from the footage folder here');
    for (const [v, t] of sources.slice(1)) {
      await p.click('[data-kind=""]');
      await p.selectOption('#morigin', v, { force: true });
      assert.equal(await count(), +/\((\d+)\)$/.exec(t)[1], t);
      assert.equal(+(await p.textContent('[data-kind=""] small')), await count());
      assert.ok(await p.isVisible('#mabouts'));
    }
    await p.selectOption('#morigin', 'upload', { force: true });
    assert.ok(await p.isVisible('figure >> text=blue.png'), 'what I uploaded is "Uploaded by you"');
    await p.shot('media-from');
    await p.selectOption('#morigin', '', { force: true });
    await p.click('[aria-label="More for blue.png"]');
    await p.click('[role=menuitem]:text("Rename")');
    await p.fill('dialog.question input', 'sky');
    await p.click('dialog.question button.primary');
    await p.waitForSelector('figure >> text=sky.png');
    await p.click('[aria-label="More for sky.png"]');
    await p.click('[role=menuitem]:text-is("Delete")');
    await p.click('dialog.question button.danger');
    await p.waitForFunction(() => ![...document.querySelectorAll('figure b')].some(b => b.textContent === 'sky.png'));
    await p.click('text="All" >> visible=true').catch(() => {});
    assert.ok(all >= 5);
    await p.click('#media button:text("Generate")');
    await p.waitForSelector('[aria-label="Kind"]', { state: 'attached' });
    await p.shot('generator');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('tracks: drag a picture and a sound onto a script video, undo, mute', async () => {
  const { p, errors, close } = await browser(s.url + '/#/vid');
  try {
    await ready(p);
    await p.click('[data-view=tracks]');
    await p.waitForSelector('.block');
    const over = async () =>
      JSON.parse(fs.existsSync(V + '/layers.json') ? fs.readFileSync(V + '/layers.json') : '{"over":[]}').over;
    const drag = async (text, x) => {
      const from = p.locator(`.libbody [draggable=true]:has-text("${text}")`),
        to = p.locator('.tracks');
      const b = await to.boundingBox();
      await from.dragTo(to, { targetPosition: { x, y: Math.min(30, b.height - 4) } });
    };
    await drag('red.png', 160);
    await p.waitForFunction(() => document.querySelectorAll('.block.picture').length === 1);
    await drag('beep.wav', 240);
    await p.waitForFunction(() => document.querySelectorAll('.block.sound').length === 1);
    const o = await over();
    assert.deepEqual(o.map(x => x.kind || x.type).sort(), ['picture', 'sound']);
    assert.ok(
      o.every(x => x.offset > 1),
      JSON.stringify(o),
    );
    await p.shot('drag');
    await p.click('#film button:text("Undo"), .bar button:text("Undo")');
    await p.waitForFunction(() => document.querySelectorAll('.block.sound').length === 0);
    assert.equal((await over()).length, 1);
    await p.click('button:text("Play") >> visible=true');
    await sleep(700);
    await p.click('button:text("Pause") >> visible=true');
    assert.ok(!/^0:00\.0/.test(await p.textContent('#film .bar').catch(() => 'x')));
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('readable text in every design, light and dark', () => {
  const css = fs
      .readFileSync(ROOT + '/studio/public/themes.css', 'utf8')
      .replace(/\s*([{}:;,])\s*/g, '$1')
      .replaceAll("'", ''),
    lum = c => {
      const v = [1, 3, 5]
        .map(i => parseInt(c.slice(i, i + 2), 16) / 255)
        .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    },
    cr = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((a, b) => b - a);
      return (x + 0.05) / (y + 0.05);
    };
  let n = 0;
  for (const [, d, m, body] of css.matchAll(/\[data-design=(\w+)\]\[data-mode=(\w+)\]\{(color-scheme[^}]+)\}/g)) {
    const v = Object.fromEntries([...body.matchAll(/--([\w-]+):(#[0-9a-f]{6})/g)].map(x => [x[1], x[2]]));
    n++;
    for (const [a, bs, min] of [
      ['ink', ['bg', 'panel', 'raise', 'hover', 'well', 'scene', 'title', 'picture', 'voice', 'sound', 'music'], 4.5],
      ['mute', ['bg', 'panel', 'raise'], 4.5],
      ['on-accent', ['accent'], 4.5],
      ['accent-ink', ['bg', 'panel'], 4.5],
      ['bad', ['bg', 'panel'], 4.5],
      ['green', ['bg', 'panel'], 4.5],
      ['edge', ['bg', 'panel'], 3],
    ])
      for (const b of bs) assert.ok(cr(v[a], v[b]) >= min, `${d} ${m}: ${a} on ${b} is ${cr(v[a], v[b]).toFixed(2)}`);
  }
  assert.equal(n, 32);
});
test('nothing sticks out on a phone, a tablet and a wide screen; no plain browser controls', async () => {
  const { p, errors, close } = await browser(s.url + '/');
  try {
    for (const w of [390, 820, 1920]) {
      await p.setViewportSize({ width: w, height: 900 });
      for (const h of ['#/', '#settings', '#schedule', '#/vid']) {
        await p.goto(s.url + '/' + h);
        await sleep(h === '#/vid' ? 900 : 450);
        const bad = await p.evaluate(() =>
          [
            document.documentElement.scrollWidth > innerWidth + 1 && 'the page is wider than the screen',
            ...[...document.querySelectorAll('select,input:not([type=hidden]):not([hidden]),input[type=checkbox]')]
              .filter(
                e =>
                  e.offsetParent &&
                  e.matches('select,[type=checkbox],[type=radio],[type=file],[type=color],[type=date],[type=time]') &&
                  !e.closest('.pick,.drop,.check,.radio,.swatch,label') &&
                  getComputedStyle(e).appearance !== 'none',
              )
              .map(e => 'plain control ' + (e.id || e.type)),
          ].filter(Boolean),
        );
        assert.deepEqual(bad, [], `${w} ${h}`);
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
