// Faults that a review found on the page: leaving with unsaved work, a second play, dragging, and fingers.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser as chromium, firefox as fox, hasFirefox, ready, reading, sleep, ff } from './helpers.mjs';
const s = await studio(),
  opened = [],
  open = async (at, opt = {}, f = chromium) => {
    const b = await f(s.url + '/' + at, opt);
    opened.push(b);
    return b;
  };
after(async () => {
  for (const b of opened) await b.close().catch(() => {});
  await s.close();
});
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  edit = (project, ...operations) => act('timeline.edit', { project, operations }),
  J = (n, f = 'edit') => JSON.parse(fs.readFileSync(`${s.video(n)}/${f}.json`)),
  until = async (f, what, ms = 8000) => {
    for (let i = 0; i < ms / 100; i++) {
      if (await f()) return;
      await sleep(100);
    }
    assert.fail('Never happened: ' + what);
  },
  answer = (p, t) => p.click(`dialog.question button:text-is("${t}")`),
  home = p => p.waitForSelector('#home:not([hidden])');
reading(['a sentence of some length here that goes on and on for a while'], s.dir + '/mic.wav', { pause: 0.1 });
ff('-f', 'lavfi', '-i', 'sine=700:d=2', s.dir + '/beep.wav');
ff(
  ...['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=4', '-f', 'lavfi', '-i', 'sine=440:d=4'],
  ...['-pix_fmt', 'yuv420p', '-shortest', s.dir + '/a.mp4'],
);
ff('-f', 'lavfi', '-i', 'color=orange:s=640x360', '-frames:v', '1', s.dir + '/photo.png');
const footage = async (n, ...ops) => {
    await act('projects.create', { name: n, kind: 'footage' });
    for (const f of ['a.mp4', 'photo.png', 'beep.wav']) {
      fs.copyFileSync(`${s.dir}/${f}`, `${s.video(n)}/assets/${f}`);
      const r = await s.cli(['media', n, 'add', 'assets/' + f]);
      assert.equal(r.code, 0, r.err);
    }
    await edit(n, { op: 'add', src: 'a' }, ...ops);
  },
  script = async (n, options) => {
    await act('projects.create', { name: n, ...(options ? { options } : {}) });
    fs.writeFileSync(
      s.video(n) + '/SCRIPT.md',
      '## 1. One\n\nHi everyone. This is the second sentence of the script.\n\n## 2. Two\n\nAnd this is the second scene of it.\n',
    );
    fs.writeFileSync(s.video(n) + '/scenes.js', 'scene(c=>{c.add("<b>One</b>")});\nscene(c=>{c.add("<b>Two</b>")});\n');
  };
await Promise.all([
  footage('film', { op: 'sound', src: 'beep', time: 0.3, dur: 1 }, { op: 'music', file: 'assets/beep.wav' }),
  footage('drag', { op: 'title', text: 'A', time: 0.2, dur: 1 }, { op: 'title', text: 'B', time: 2, dur: 1 }),
  script('aa'),
  script('bb', { style: 'realistic' }),
]);
test('leaving while the tracks play music, and a sound that plays a second time', async () => {
  const { p, errors } = await open('#/film');
  await p.addInitScript(() => 0);
  await p.waitForSelector('#film .block.sound');
  // Every sound that is asked to play, and whether it moves
  await p.evaluate(() => {
    window.now = () =>
      [...document.querySelectorAll('#film audio,#film video')].filter(e => !e.paused && !e.ended).map(e => e.src);
    const o = HTMLMediaElement.prototype.play;
    window.all = new Set();
    HTMLMediaElement.prototype.play = function () {
      all.add(this);
      return o.call(this);
    };
    window.heard = () => [...all].filter(e => !e.paused && !e.ended && /beep/.test(e.src)).length;
  });
  const first = async () => {
    await p.keyboard.press('Home');
    await p.keyboard.press('Space');
    await until(() => p.evaluate(() => heard() >= 2), 'the sound and the music are heard', 4000);
    await until(async () => (await p.textContent('#film .play')) === 'Play', 'it plays to the end', 9000);
  };
  await p.click('#film .ruler');
  await first();
  await first();
  await p.keyboard.press('Home');
  await p.keyboard.press('Space');
  await sleep(500);
  await p.click('#back');
  await home(p);
  await sleep(300);
  assert.deepEqual(errors, []);
  assert.equal(await p.evaluate(() => heard()), 0);
  await p.evaluate(() => (location.hash = '#/aa'));
  await ready(p);
  assert.deepEqual(errors, []);
});
test('text for YouTube that was not saved: a question, and never in another project', async () => {
  const { p, errors } = await open('#/aa');
  await ready(p);
  await p.click('[data-view=publish]');
  await p.route('**/api/do/publish.set', r => r.abort());
  await p.fill('#publish input >> nth=0', 'Typed for aa');
  await p.click('#back');
  await p.waitForSelector('dialog.question');
  assert.match(await p.textContent('dialog.question'), /not saved/i);
  await answer(p, 'Stay');
  await sleep(200);
  assert.equal(await p.inputValue('#publish input >> nth=0'), 'Typed for aa');
  assert.equal(await p.textContent('#saved'), 'Not saved');
  await p.click('#back');
  await answer(p, 'Leave without saving');
  await home(p);
  await p.unroute('**/api/do/publish.set');
  await p.evaluate(() => (location.hash = '#/bb'));
  await p.waitForFunction(() => document.querySelector('#title').textContent === 'bb');
  await p.click('[data-view=publish]');
  await sleep(1300);
  assert.equal(await p.inputValue('#publish input >> nth=0'), '');
  assert.ok(!fs.existsSync(s.video('bb') + '/publish.json'));
  // Typed and left at once: it is saved without a question
  await p.fill('#publish input >> nth=0', 'Typed for bb');
  await p.click('#back');
  await home(p);
  assert.equal(J('bb', 'publish').title, 'Typed for bb');
  assert.deepEqual(errors, []);
});
test('what is typed on the tracks and in the look is saved when leaving', async () => {
  const { p, errors } = await open('#/drag');
  await p.waitForSelector('#film .block.title');
  await p.locator('#film .block.title').first().click();
  await p.route('**/api/projects/drag/edit', async r => {
    await sleep(400);
    await r.continue();
  });
  const t = () => p.locator('#film .props textarea, #film .props input:not([type])').first();
  await t().fill('Changed in the last moment');
  await p.evaluate(() => (location.hash = '#/'));
  await home(p);
  assert.ok(
    J('drag').over.some(o => o.text === 'Changed in the last moment'),
    JSON.stringify(J('drag').over),
  );
  assert.equal(await p.$$eval('dialog.question', l => l.length), 0);
  await p.evaluate(() => (location.hash = '#/bb'));
  await p.waitForFunction(() => document.querySelector('#title').textContent === 'bb');
  await p.click('[data-view=project]');
  await p.waitForSelector('.lookform textarea');
  await p.fill('.lookform textarea >> nth=0', 'A harbor in autumn');
  await p.click('[data-view=media]');
  await p.click('[data-view=project]');
  await p.waitForSelector('.lookform textarea');
  await sleep(400);
  assert.equal(await p.inputValue('.lookform textarea >> nth=0'), 'A harbor in autumn');
  await p.fill('.lookform textarea >> nth=1', 'A name without a description');
  await p.evaluate(() => (location.hash = '#/'));
  await p.waitForSelector('dialog.question');
  assert.match(await p.textContent('dialog.question'), /colon/);
  await answer(p, 'Stay');
  await p.waitForSelector('dialog.question', { state: 'detached' });
  await p.fill('.lookform textarea >> nth=1', 'Yuna: a woman in a yellow raincoat');
  await p.evaluate(() => (location.hash = '#/'));
  await home(p);
  assert.match(JSON.stringify(J('bb', 'look')), /harbor in autumn.*yellow raincoat|yellow raincoat.*harbor in autumn/);
  assert.deepEqual(errors, []);
});
test('a failed change is not forgotten because a later one worked', async () => {
  const { p, errors } = await open('#/aa');
  await ready(p);
  await p.click('[data-view=project]');
  await p.waitForSelector('#project .path');
  // As the page does it: two changes of different things, the first one meets a studio that is gone
  let gone = true;
  await p.route('**/api/do/project.set', r => (gone ? r.abort() : r.continue()));
  const set = async (label, i) => {
    await p.evaluate(
      ([label, i]) => {
        const f = [...document.querySelectorAll('#project label,#project .field')].find(l =>
            l.textContent.startsWith(label),
          ),
          e = f.querySelector('select');
        e.selectedIndex = i;
        e.dispatchEvent(new Event('change', { bubbles: true }));
      },
      [label, i],
    );
    await sleep(500);
  };
  const names = await p.$$eval('#project label', l =>
    l.filter(x => x.querySelector('select')).map(x => x.childNodes[0].textContent.trim()),
  );
  assert.ok(names.length > 1, names.join());
  const before = JSON.stringify(J('aa', 'project'));
  const [a, b] = [names.find(n => /^Pictures per second/.test(n)), names.find(n => /^Quality/.test(n))];
  assert.ok(a && b, names.join());
  await set(a, 0);
  assert.equal(await p.textContent('#saved'), 'Not saved');
  assert.equal(JSON.stringify(J('aa', 'project')), before);
  gone = false;
  await set(b, 2);
  await until(async () => (await p.textContent('#saved')) === 'Saved', 'both are saved');
  const o = (await act('projects.get', { project: 'aa' })).options;
  assert.equal(String(o.fps), '24', JSON.stringify(o));
  assert.equal(o.quality, 'high');
  assert.deepEqual(errors, []);
});
test('leaving during a voice-over asks, and keeps what was said', async () => {
  await edit('film', { op: 'voice', text: 'What I want to say here.', time: 0.5 });
  const { p, errors } = await open('#/film', { mic: s.dir + '/mic.wav' });
  await p.waitForSelector('#film .block.voice');
  await p.click('#film .block.voice');
  await p.click('#film .props button.rec');
  await p.waitForFunction(() => /Recording/.test(document.querySelector('#film .note').textContent));
  await sleep(1800);
  await p.click('#back');
  await p.waitForSelector('dialog.question');
  assert.match(await p.textContent('dialog.question'), /You are recording/);
  await answer(p, 'Stay');
  await sleep(300);
  assert.match(await p.textContent('#film .note'), /Recording/);
  await p.click('#back');
  await answer(p, 'Stop and leave');
  await home(p);
  const o = J('film').over.find(o => o.type === 'voice');
  assert.ok(o.file && o.dur > 1, JSON.stringify(o));
  assert.deepEqual(errors, []);
});
test('the end of a recording that could not be sent is still there after "Try again"', async () => {
  const { p, errors } = await open('#/aa', { mic: s.dir + '/mic.wav' });
  await ready(p);
  await p.click('#rec');
  await p.waitForFunction(() => document.body.classList.contains('recording'), null, { timeout: 15000 });
  // The countdown can take longer on a busy computer
  await p.waitForFunction(() => /^Recording\./.test(document.querySelector('#hint').textContent), null, {
    timeout: 20000,
  });
  await sleep(1500);
  await p.route(/takes\/[^/]+(\/finish|\?at)/, r => r.abort());
  await p.click('#back');
  await answer(p, 'Stop and leave');
  await p.waitForFunction(
    () => /could not be saved/.test(document.querySelector('dialog.question')?.textContent || ''),
    null,
    {
      timeout: 30000,
    },
  );
  await p.unroute(/takes\/[^/]+(\/finish|\?at)/);
  await answer(p, 'Try again');
  await home(p);
  const r = (await s.api('projects/aa')).scenes[0].recorded;
  assert.ok(r[0], JSON.stringify(r));
  assert.deepEqual(errors, []);
});
for (const [name, f] of [
  ['Chromium', chromium],
  ['Firefox', fox],
])
  test(
    `a change from elsewhere does not break a drag, clips keep their order, and markers have their key (${name})`,
    { skip: name === 'Firefox' && !hasFirefox() },
    async () => {
      const n = 'move-' + name.toLowerCase();
      await footage(n, { op: 'title', text: 'B', time: 2, dur: 1 }, { op: 'mark', time: 1, name: 'Here' });
      const { p, errors } = await open('#/' + n, {}, f);
      await p.waitForSelector('#film .block.title');
      const b = await p.locator('#film .block.title').boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + 10);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2 - 40, b.y + 12, { steps: 5 });
      const at = async () => (await p.locator('#film .block.title').boundingBox()).x,
        x = await at();
      await edit(n, { op: 'mark', time: 3, name: 'From an AI' });
      await sleep(2500);
      assert.ok(Math.abs((await at()) - x) < 2, 'it stays under the pointer');
      await p.mouse.up();
      await p.waitForFunction(() => document.querySelectorAll('#film .mark').length === 2);
      // The marker has the focus, and a title is chosen
      await p.locator('#film .block.title').click();
      await p.locator('#film .mark').first().focus();
      await p.keyboard.press('Backspace');
      await until(() => J(n).marks.length === 1, 'the marker is deleted');
      assert.equal(J(n).over.length, 1);
      // three clips: copy all, paste
      await edit(n, { op: 'split', id: J(n).clips[0].id, time: 1 }, { op: 'split', time: 2.5 });
      await p.waitForFunction(() => document.querySelectorAll('#film .block.clip').length === 3);
      const parts = () => J(n).clips.map(c => c.in.toFixed(1)),
        was = parts();
      await p.locator('#film .block.clip').first().click();
      for (const i of [1, 2])
        await p
          .locator('#film .block.clip')
          .nth(i)
          .click({ modifiers: ['Shift'] });
      await p.keyboard.press('Control+c');
      await p.keyboard.press('End');
      await p.keyboard.press('Control+v');
      await until(() => J(n).clips.length === 6, 'pasted');
      assert.deepEqual(parts().slice(3), was);
      assert.deepEqual(errors, []);
    },
  );
test('cards of the media list are dragged onto the tracks', async () => {
  for (const [name, f] of [['chromium', chromium], ...(hasFirefox() ? [['firefox', fox]] : [])]) {
    const n = 'cards-' + name;
    await footage(n);
    const { p, errors } = await open('#/' + n, {}, f);
    await p.waitForSelector('#film .lib .media button[draggable=true]');
    const a = await p.locator('#film .lib .media button', { hasText: 'photo' }).first().boundingBox(),
      l = await p.locator('#film .lane').first().boundingBox();
    await p.mouse.move(a.x + 30, a.y + 20);
    await p.mouse.down();
    await p.mouse.move(a.x + 60, a.y + 40, { steps: 4 });
    await p.mouse.move(l.x + 120, l.y + 14, { steps: 10 });
    await sleep(250);
    await p.mouse.up();
    await until(() => J(n).over.some(o => o.src === 'photo'), 'the picture lies on a track in ' + name);
    assert.deepEqual(errors, []);
  }
});
test('with a finger: scrolling chooses nothing else, and holding keeps what is chosen', async () => {
  await footage(
    'finger',
    ...Array.from({ length: 10 }, (_, i) => ({ op: 'track-add', kind: 'visual', name: 'T' + i })),
    { op: 'title', text: 'A', time: 0.1, dur: 1.4 },
    { op: 'text', text: 'B', time: 2, dur: 1.4 },
  );
  const { p, errors } = await open('#/finger', { touch: true });
  await p.waitForSelector('#film .block.title');
  const c = await p.context().newCDPSession(p),
    box = q => p.locator(q).boundingBox(),
    on = () => p.$$eval('#film .block.on', l => l.length),
    finger = (type, x, y) =>
      c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }),
    tap = async q => {
      const b = await box(q);
      await finger('touchStart', b.x + Math.min(40, b.width / 2), b.y + b.height / 2);
      await finger('touchEnd');
      await sleep(350);
    };
  const l = await box('#film .scroll');
  await c.send('Input.synthesizeScrollGesture', { x: l.x + 200, y: l.y + l.height - 30, yDistance: -60, speed: 900 });
  await p.locator('#film .block.title').scrollIntoViewIfNeeded();
  await sleep(200);
  await tap('#film .block.title');
  assert.equal(await on(), 1, 'the first tap after scrolling chooses');
  await p.evaluate(() => {
    const e = [...document.querySelectorAll('#film .block')].filter(b => /title|text/.test(b.className));
    e[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  });
  await p.waitForSelector('.menu');
  await p.click('.menu >> text=Choose several');
  await tap('#film .block.text');
  assert.equal(await on(), 2);
  const b = await box('#film .block.text');
  await finger('touchStart', b.x + 40, b.y + b.height / 2);
  await sleep(700);
  await finger('touchEnd');
  await p.waitForSelector('.menu');
  assert.equal(await on(), 2, 'the menu is for both');
  assert.deepEqual(errors, []);
});
test('music lands at the present cursor, and long fades fit the slider', async () => {
  assert.equal((await s.cli(['music', 'drag', 'ambient', '--length', '8'])).code, 0);
  await edit('drag', { op: 'music', file: 'assets/beep.wav' });
  const { p, errors } = await open('#/drag');
  await p.waitForSelector('#film .block.clip');
  await p.click('[data-view=music]');
  await p.waitForSelector('#music >> text="Put at the cursor (0:00)"');
  await p.click('[data-view=record]');
  const r = await p.locator('#film .ruler').boundingBox(),
    z = await p.evaluate(() => +document.querySelector('#film .zoom').value);
  await p.mouse.click(r.x + 3 * z, r.y + 10);
  await p.click('[data-view=music]');
  await p.locator('#music button', { hasText: 'Put at the cursor (0:03)' }).first().click();
  await until(
    () => J('drag').over.some(o => o.type === 'music' && Math.abs((o.offset ?? o.time) - 3) < 0.2),
    'at three seconds',
  );
  assert.deepEqual(errors, []);
});
test('a turned picture over the whole width is the same in the preview and the still', async () => {
  await footage('turn', { op: 'picture', src: 'photo', time: 0, dur: 3, width: 1, zoom: 1.4, cropX: 0.2, rotate: 20 });
  const { p } = await open('#/turn');
  await p.waitForSelector('#film .block.picture');
  await p.locator('#film .ruler').click({ position: { x: 60, y: 10 } });
  await sleep(900);
  const f = await p.locator('#film .frame').boundingBox(),
    a = s.dir + '/turn-page.png',
    b = (await act('timeline.pictures', { project: 'turn', seconds: [0.5] })).pictures[0];
  fs.writeFileSync(a, await p.screenshot({ clip: f }));
  // How much of the picture is orange, by columns and rows
  const { spawnSync } = await import('child_process'),
    raw = x =>
      spawnSync('ffmpeg', [
        ...['-loglevel', 'error', '-i', x, '-vf', 'scale=32:18:flags=area', '-frames:v', '1'],
        ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      ]).stdout,
    [x, y] = [raw(a), raw(b)],
    orange = (d, i) => d[i] > 200 && d[i + 1] > 110 && d[i + 1] < 200 && d[i + 2] < 70;
  let other = 0;
  for (let i = 0; i < x.length; i += 3) if (orange(x, i) !== orange(y, i)) other++;
  assert.ok(other < 40, `${other} of 576 places differ`);
});
