// The Videos page as a list and as a grid: every part is measured, in both browsers and three widths
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make();
afterEach(() => s.rest());
const BOTH = [
    ['Chromium', browser, true],
    ['Firefox', firefox, hasFirefox()],
  ],
  PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
  // Position and size of each row, its picture and its name
  boxes = (p, ul) =>
    p.$$eval(ul + ' li', l =>
      l.map(li => {
        const r = e => {
          const { x, y, width: w, height: h } = e.getBoundingClientRect();
          return { x, y, w, h };
        };
        return {
          li: r(li),
          pic: r(li.querySelector('.cover')),
          name: r(li.querySelector('b')),
          about: r(li.querySelector('.about')),
        };
      }),
    );
for (const [name, start, on] of BOTH)
  test(`videos as a list and as a grid in ${name}`, { skip: !on && 'Firefox is not installed' }, async () => {
    for (const x of ['pic', 'plain']) {
      if (!fs.existsSync(s.video(x))) await s.act('projects.create', { name: x });
      fs.writeFileSync(
        s.video(x) + '/SCRIPT.md',
        '# A title that is much longer than the row is wide, because it says everything that the video is about, twice over\n\n## 1. One\n\nHi.\n',
      );
    }
    fs.mkdirSync(s.video('pic') + '/output', { recursive: true });
    fs.writeFileSync(s.video('pic') + '/output/thumbnail.png', PNG);
    await s.ask('pic', { hold: true });
    const { p, close } = await start(s.url + '/');
    try {
      for (const how of ['list', 'grid'])
        for (const width of [1600, 1000, 390]) {
          await p.setViewportSize({ width, height: 900 });
          await p.evaluate(h => (localStorage.projects = h), how);
          await p.reload();
          await p.waitForSelector('#cards li a');
          await sleep(300);
          const at = `${how} at ${width}: `;
          for (const b of await boxes(p, '#cards')) {
            if (how === 'list') {
              assert.equal(Math.round(b.pic.w), width < 600 ? 76 : 112, at + 'the picture');
              assert.ok(b.li.h < (width < 600 ? 170 : 125), at + 'the row is ' + b.li.h);
              assert.ok(b.name.x > b.pic.x + b.pic.w, at + 'the name is beside the picture');
            } else {
              assert.ok(Math.abs(b.pic.w - b.li.w) <= 3, at + 'the picture fills the card');
              assert.ok(Math.abs(b.pic.y - b.li.y) <= 2, at + 'and is on top');
              assert.ok(b.name.y > b.pic.y + b.pic.h - 1, at + 'the name is below');
            }
          }
          await p.shot?.(`videos-${name[0]}-${how}-${width}`);
        }
    } finally {
      await close();
    }
  });
