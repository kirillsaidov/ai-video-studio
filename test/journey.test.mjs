// One person, one sitting: everything only through the page, in both browsers
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, firefox, hasFirefox, ready, reading, ff, probe, sleep } from './helpers.mjs';
const s = await studio();
after(() => s.close());
reading(['a sentence of some length here'], s.dir + '/mic.wav', { pause: 0.1 });
ff(
  '-f',
  'lavfi',
  '-i',
  'testsrc2=s=1280x720:r=30:d=4',
  '-f',
  'lavfi',
  '-i',
  'sine=440:d=4',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  s.dir + '/walk.mp4',
);
ff('-f', 'lavfi', '-i', 'testsrc=s=1200x900', '-frames:v', '1', s.dir + '/lake.jpg');
const open = { chromium: () => browser(s.url + '/', { mic: s.dir + '/mic.wav' }), firefox: () => firefox(s.url + '/') };
const text = (p, sel, re) =>
  p.waitForFunction(([q, r]) => new RegExp(r).test(document.querySelector(q)?.textContent || ''), [sel, re.source], {
    timeout: 20000,
  });
const make = async p => {
  await p.waitForFunction(() => !document.querySelector('#make').disabled);
  await p.click('#make');
  await p.waitForSelector('#xform select');
  await p.click('#xgo');
  await p.waitForSelector('#player[open]', { timeout: 120000 });
  await p.click('#closeplayer');
};
const publish = async (p, title) => {
  await p.click('[data-view=publish]');
  await p.fill('#publish input >> nth=0', title);
  await p.fill('#publish textarea', 'About this video');
  await p.keyboard.press('Tab');
  await sleep(1200);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Download for YouTube')]);
  const f = `${s.dir}/${title}.zip`;
  await d.saveAs(f);
  assert.ok(fs.readFileSync(f).includes(title), 'the title is in the download');
};
const leave = async (p, answer) => {
  await p.click('#back');
  if (await p.waitForSelector('dialog.question[open]', { timeout: 1500 }).catch(() => null))
    await p.click(`dialog.question button:text-is("${answer}")`);
  await p.waitForSelector('#home:not([hidden])');
};
for (const b of ['chromium', 'firefox'])
  test(
    'from an empty page to files for YouTube: ' + b,
    { skip: b === 'firefox' && !hasFirefox() && 'Firefox is not installed' },
    async () => {
      const v = 'talk-' + b,
        w = 'trip-' + b,
        { p, errors, close } = await open[b](),
        disk = f => JSON.parse(fs.readFileSync(`${s.video(v)}/${f}`, 'utf8'));
      try {
        // a folder, and a video with a script in it
        await p.click('#newfolder');
        await p.fill('dialog.question input', 'For ' + b);
        await p.click('dialog.question button.primary');
        await p.click(`#dirs >> text=For ${b}`);
        await p.click('#new');
        await p.fill('#nname', v);
        await p.waitForSelector('#nopts select', { state: 'attached' });
        await p.click('#ncreate');
        await ready(p);
        // record one sentence, and let a voice speak the others
        await p.click('#rec');
        await text(p, '#hint', /^Recording/);
        await sleep(3500);
        await p.click('#rec');
        await p.waitForFunction(() => !document.querySelector('#undo').disabled);
        const have = async () => (await s.api('projects/' + v)).scenes.map(x => x.recorded.filter(Boolean).length);
        assert.ok((await have())[0] > 0, 'the recording is kept');
        for (const i of [1, 2]) {
          await p.click(`.scene:nth-child(${i}) > button`);
          if ((await have())[i - 1] === 2) continue;
          await p.click('#speak');
          await p.waitForFunction(() => !document.querySelector('#ggo').disabled);
          await p.selectOption('#gscope', 'missing');
          await p.click('#ggo');
          await p.waitForFunction(
            () => [...document.querySelectorAll('.scene')].every(x => x.classList.contains('full')),
            null,
            { timeout: 40000 },
          );
        }
        assert.deepEqual(await have(), [2, 2]);
        // tracks: a title, a version to go back to, a second title, and back
        await p.click('[data-view=tracks]');
        const title = async () => {
          await p.click('#film .add');
          await p.click('.menu >> text="Title"');
        };
        await title();
        await p.waitForSelector('.block.title.on');
        await p.fill('.props textarea', 'Hello from ' + b);
        await p.keyboard.press('Tab');
        await text(p, '.block.title', /Hello from/);
        await p.keyboard.press('Control+s');
        await p.waitForFunction(() => document.querySelector('#save').disabled);
        await title();
        await p.waitForFunction(() => document.querySelectorAll('.block.title').length === 2);
        assert.equal(disk('layers.json').over.length, 2);
        await p.click('#versionsbtn button');
        await p.waitForSelector('dialog.versions li');
        const rows = p.locator('dialog.versions li:has(button)');
        assert.ok((await rows.count()) > 0);
        await rows.first().locator('button').first().click();
        await p.waitForFunction(() => document.querySelectorAll('.block.title').length === 1);
        assert.equal(disk('layers.json').over[0].text, 'Hello from ' + b);
        await make(p);
        assert.ok(probe(s.video(v) + '/output/final.mp4').streams.length >= 2);
        await publish(p, 'Talk in ' + b);
        await leave(p, 'Keep changes');
        // the same from footage
        await p.click('#new');
        await p.fill('#nname', w);
        await p.check('[value=film]');
        await p.click('#ncreate');
        await p.waitForSelector('#film:not([hidden])');
        for (const [f, n] of [
          ['walk.mp4', 'walk'],
          ['lake.jpg', 'lake'],
        ]) {
          await p.click('text=Add footage');
          await p.setInputFiles('#fup', `${s.dir}/${f}`);
          await p.waitForSelector(`#film .media >> text=${n}`);
          await p.click(`#film .media >> text=${n}`);
          await p.click('#film .source >> text=Add to video');
        }
        await p.waitForFunction(() => document.querySelectorAll('.block.clip').length === 2);
        await make(p);
        await publish(p, 'Trip in ' + b);
        await leave(p, 'Keep changes');
        // both lie in the folder, and a reload changes nothing
        await p.reload();
        await p.goto(s.url + '/#/');
        await p.waitForSelector('#dirs');
        await p.click(`#dirs >> text=For ${b}`);
        for (const n of [v, w]) await p.waitForSelector(`#cards >> text=${n}`);
        assert.deepEqual(errors, []);
      } finally {
        await close();
      }
    },
  );
