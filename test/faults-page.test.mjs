// Faults that a review found in the page, each with the steps that showed it. FIREFOX=1 runs the keyboard part there too.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser as chromium, firefox as fox, hasFirefox, ready, reading, sleep, ff } from './helpers.mjs';
const s = await studio(),
  opened = [],
  kept =
    f =>
    async (...a) => {
      const b = await f(...a);
      opened.push(b);
      return b;
    },
  browser = kept(chromium),
  firefox = kept(fox);
after(async () => {
  for (const b of opened) await b.close().catch(() => {});
  await s.close();
});
const J = n => JSON.parse(fs.readFileSync(s.video(n) + '/layers.json')),
  J0 = n => (fs.existsSync(s.video(n) + '/layers.json') ? J(n).over : []);
for (const n of ['aa', 'bb']) {
  await s.api('projects', { name: n });
  fs.writeFileSync(
    s.video(n) + '/SCRIPT.md',
    '## 1. One\n\nHi everyone. This is the second sentence of the script.\n\n## 2. Two\n\nAnd this is the second scene of it.\n',
  );
  fs.writeFileSync(
    s.video(n) + '/scenes.js',
    `scene(c=>{c.add("<b style='font-size:90px'>One ${n}</b>")});\nscene(c=>{c.add("<b>Two</b>")});\n`,
  );
}
async function say(n, scene) {
  const l = (await s.api('projects/' + n)).scenes[scene - 1].lines,
    sec = l.at(-1).end + 0.2,
    b = new Int16Array((sec * 48000) | 0);
  for (let i = 0; i < b.length; i++) b[i] = Math.sin(i * 0.05) * 9000;
  const { id } = await s.api(`projects/${n}/takes`, { scene, first: 0, from: 0, lines: l });
  await s.api(`projects/${n}/takes/${id}?at=0`, new Uint8Array(b.buffer));
  return s.api(`projects/${n}/takes/${id}/finish`, { stop: sec });
}
await say('aa', 1);
await say('aa', 2);
ff('-f', 'lavfi', '-i', 'sine=440:d=30', s.dir + '/m.wav');
for (const n of [1, 2, 3]) ff('-f', 'lavfi', '-i', 'color=red:s=400x300', '-frames:v', '1', `${s.dir}/p${n}.png`);
reading(['a sentence of some length here that goes on'], s.dir + '/mic.wav', { pause: 0.1 });
const late = (p, re, ms) =>
    p.route(re, async r => {
      const x = await r.fetch();
      await sleep(ms);
      await r.fulfill({ response: x }).catch(() => {});
    }),
  keep = async p => {
    await sleep(600);
    if (await p.$('dialog.question[open]')) await p.click('dialog.question button.primary');
  },
  go = async (p, h) => {
    await p.evaluate(h => (location.hash = h), h);
    await keep(p);
  },
  rec = async () => (await s.api('projects/aa')).scenes[0].recorded.map(Boolean),
  until = async (f, ms = 8000) => {
    let x;
    for (let i = 0; i < ms / 150; i++) {
      if ((x = await f())) return x;
      await sleep(150);
    }
    return x;
  };
const spy = () => {
  window.els = new Set();
  const o = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    els.add(this);
    return o.call(this);
  };
  window.playing = () => [...els].filter(e => !e.paused && !e.ended).length;
};
const open = async (at, opt = {}) => {
  const b = await browser(s.url + '/', opt);
  await b.p.addInitScript(spy);
  await b.p.goto(s.url + '/' + at);
  await b.p.reload();
  return b;
};
const tracks = async p => {
  await ready(p);
  await p.click('[data-view=tracks]');
  await p.waitForSelector('#film .block.scene');
};

test('quick navigation and late answers stay with their project', async () => {
  const { p, errors, close } = await open('#/');
  await late(p, /api\/projects\/aa$/, 1500);
  await p.evaluate(() => (location.hash = '#/aa'));
  await sleep(200);
  await p.evaluate(() => (location.hash = '#/bb'));
  await sleep(2500);
  assert.equal(await p.textContent('#title'), 'bb');
  await go(p, '#/');
  await p.evaluate(() => (location.hash = '#/aa'));
  await sleep(200);
  await p.evaluate(() => (location.hash = '#settings'));
  await sleep(2200);
  assert.ok(await p.$eval('#work', e => e.hidden));
  await p.unroute(/api\/projects\/aa$/);
  await p.evaluate(() => (location.hash = '#/nosuch'));
  await until(async () => /nosuch/.test(await p.$eval('#toast', e => e.textContent).catch(() => '')));
  assert.match(await p.textContent('#toast'), /nosuch/);
  await go(p, '#/aa');
  await tracks(p);
  await late(p, /aa\/edit/, 2500);
  await p.click('#film .add');
  await p.click('.menu >> text="Text"');
  await sleep(200);
  await p.evaluate(() => (location.hash = '#/bb'));
  await keep(p);
  await ready(p);
  await sleep(2800);
  await p.evaluate(() => {
    const w = document.querySelector('#wpm');
    w.value = 110;
    w.dispatchEvent(new Event('change'));
  });
  await until(async () => (await s.api('projects/bb')).wpm === 110);
  assert.equal((await s.api('projects/bb')).wpm, 110);
  assert.notEqual((await s.api('projects/aa')).wpm, 110);
  await p.click('[data-view=media]');
  await p.waitForSelector('#mup', { state: 'attached' });
  await late(p, /files\/upload/, 700);
  await p.setInputFiles(
    '#mup',
    [1, 2, 3].map(n => `${s.dir}/p${n}.png`),
  );
  await sleep(200);
  await p.evaluate(() => (location.hash = '#/aa'));
  await keep(p);
  await sleep(2800);
  assert.equal(fs.readdirSync(s.video('bb') + '/assets').filter(f => /^p\d/.test(f)).length, 3);
  assert.deepEqual(errors, []);
  await close();
});
test('sound stops when its page is left', async () => {
  const { p, errors, close } = await open('#/aa');
  await tracks(p);
  for (const to of ['#settings', '#/']) {
    await s.api('do/versions.save', { project: 'aa' });
    await p.click('#film .play');
    await p.waitForFunction(() => playing() > 0);
    await go(p, to);
    await sleep(400);
    assert.equal(await p.evaluate(() => playing()), 0, to);
    assert.ok(await p.$eval('#work', e => e.hidden), to);
    await go(p, '#/aa');
    await tracks(p);
  }
  fs.copyFileSync(s.dir + '/m.wav', s.video('aa') + '/assets/m.wav');
  await s.api('do/music.use', { project: 'aa', file: 'assets/m.wav' });
  await p.click('[data-view=music]');
  await p.click('#music .playbar .iconbtn');
  await p.waitForFunction(() => playing() > 0);
  await p.click('[data-view=publish]');
  assert.equal(await p.evaluate(() => playing()), 0);
  await p.click('#make');
  await p.waitForSelector('#exportbox[open]');
  await go(p, '#settings');
  await sleep(300);
  assert.equal(await p.$$eval('dialog[open]', l => l.length), 0);
  assert.deepEqual(errors, []);
  await close();
});
test('what others change shows up, and is not written over', async () => {
  const { p, errors, close } = await open('#/aa');
  await ready(p);
  fs.writeFileSync(
    s.video('aa') + '/publish.json',
    JSON.stringify({ title: 'AI title', description: 'AI description', tags: ['x'] }),
  );
  await sleep(2200);
  await p.click('[data-view=publish]');
  await until(async () => (await p.$eval('#publish textarea', e => e.value)) === 'AI description');
  await p.fill('#publish input >> nth=0', 'Mine');
  await until(() => JSON.parse(fs.readFileSync(s.video('aa') + '/publish.json')).title === 'Mine');
  assert.deepEqual(JSON.parse(fs.readFileSync(s.video('aa') + '/publish.json')), {
    title: 'Mine',
    description: 'AI description',
    tags: ['x'],
  });
  await p.click('[data-view=project]');
  const b = p.locator('#project button', { hasText: /archive/i });
  await b.click();
  await until(async () => /Take out/.test(await b.textContent()));
  assert.match(await b.textContent(), /Take out/);
  await b.click();
  await until(async () => !(await s.api('projects/aa')).archived);
  assert.ok(!(await s.api('projects/aa')).archived);
  await s.api('do/video.make', { project: 'aa', size: '720' });
  assert.ok(await until(async () => (await p.textContent('#job')) !== ''), 'work started elsewhere is shown');
  assert.ok(!(await p.$eval('#stopjob', e => e.hidden)));
  assert.equal((await s.done()).state, 'done');
  assert.ok(await until(() => p.$eval('#watch', e => !e.hidden)), 'the finished video can be watched');
  assert.deepEqual(errors, []);
  await close();
});
async function keys(name, openIt) {
  const { p, errors, close } = await openIt(s.url + '/#/aa');
  await ready(p);
  await p.focus('#edit');
  await p.keyboard.press('Space');
  await p.waitForSelector('#editbox[open]');
  await p.keyboard.press('Escape');
  await p.locator('.lines li > button').nth(1).focus();
  await p.keyboard.press('Enter');
  await sleep(400);
  assert.ok(await p.evaluate(() => !!document.activeElement.closest('.at')), 'the sentence keeps the focus');
  const old = J0('aa')
    .filter(o => o.type === 'title')
    .map(o => ({ op: 'remove', id: o.id }));
  if (old.length) await s.api('do/timeline.edit', { project: 'aa', operations: old });
  await tracks(p);
  await p.click('#film .add');
  await p.click('.menu >> text="Title"');
  await p.waitForSelector('#film .props textarea');
  await sleep(500);
  await p.locator('#film .props textarea').first().click();
  await p.keyboard.press('Control+a');
  await p.keyboard.type('Hello', { delay: 40 });
  await p.keyboard.press('Tab');
  await p.keyboard.type('Second', { delay: 90 });
  await sleep(500);
  await p.keyboard.press('Tab');
  await until(() => J('aa').over.some(o => o.sub === 'Second'));
  const o = J('aa').over.filter(o => o.type === 'title');
  assert.deepEqual(
    o.map(o => [o.text, o.sub]),
    [['Hello', 'Second']],
  );
  const r = () => p.locator('#film .props input[type=range]').first(),
    v0 = +(await r().inputValue());
  await r().focus();
  for (let i = 0; i < 3; i++) {
    await p.keyboard.press('ArrowRight');
    await sleep(350);
  }
  assert.ok(+(await r().inputValue()) > v0 + 0.1);
  assert.equal(await p.evaluate(() => document.activeElement.type), 'range');
  await p.locator('#film .block.title').first().click({ button: 'right' });
  await p.click('.menu >> text="Properties"');
  await sleep(300);
  assert.ok(await p.evaluate(() => !!document.activeElement.closest('.props')));
  const id = J('aa').over.find(o => o.type === 'title').track,
    lock = async on => {
      await s.api('do/timeline.edit', { project: 'aa', operations: [{ op: 'track-set', id, locked: on }] });
      await p.evaluate(() => document.activeElement.blur());
      await until(() => p.$(on ? '#film .lane.locked' : '#film .lane:not(.locked) .block.title'));
    };
  await lock(true);
  await p.locator('#film .block.title').first().click();
  await p.evaluate(() => document.querySelector('#toast')?.replaceChildren());
  await p.keyboard.press('Delete');
  await sleep(600);
  assert.doesNotMatch((await p.$eval('#toast', e => e.textContent).catch(() => '')) || '', /Deleted/);
  assert.ok(J('aa').over.some(o => o.type === 'title'));
  await lock(false);
  await p.locator('#film .block.title').first().click();
  await p.keyboard.press('Delete');
  await until(() => !J('aa').over.some(o => o.type === 'title'));
  await p.focus('#versionsbtn button');
  await p.keyboard.press('Space');
  await p.waitForSelector('dialog.versions[open]');
  assert.equal(await p.textContent('#film .play'), 'Play');
  await p.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  await close();
}
test('keyboard and typing', () => keys('chromium', browser));
test('keyboard and typing in Firefox', { skip: !hasFirefox() }, () => keys('firefox', firefox));
test('Undo and Redo keep the order of recordings and other changes', async () => {
  const { p, errors, close } = await open('#/aa');
  await tracks(p);
  const texts = () => J('aa').over.filter(o => o.type === 'text').length,
    n0 = texts(),
    b = async w => {
      await p.waitForSelector(`#film .${w}:not(:disabled)`);
      await p.click('#film .' + w);
      await sleep(700);
    };
  assert.deepEqual(await rec(), [true, true]);
  await p.locator('#film .block.said').nth(1).click({ button: 'right' });
  await p.click('.menu >> text="Delete recording"');
  await until(async () => !(await rec())[1]);
  await p.click('#film .add');
  await p.click('.menu >> text="Text"');
  await until(() => texts() === n0 + 1);
  await b('undo');
  assert.equal(texts(), n0);
  await b('redo');
  assert.equal(texts(), n0 + 1);
  await b('undo');
  await b('undo');
  assert.deepEqual(await rec(), [true, true]);
  await p.locator('#film .block.said').nth(0).click();
  await p
    .locator('#film .block.said')
    .nth(1)
    .click({ modifiers: ['Control'] });
  await p.keyboard.press('Delete');
  await until(async () => !(await rec()).some(Boolean));
  await b('undo');
  await until(async () => (await rec()).every(Boolean));
  assert.deepEqual(await rec(), [true, true]);
  assert.deepEqual(errors, []);
  await close();
});
test('unsaved texts stay', async () => {
  await s.api('do/settings.set', { name: 'schedule.on', value: true });
  await s.api('do/project.set', { project: 'bb', options: { style: 'realistic' } });
  const { p, errors, close } = await open('#jobs');
  await p.click('text="New job"');
  await p.click('[data-kind=one]');
  await p.fill('.order textarea >> nth=0', 'A long brief I typed');
  await go(p, '#settings');
  await sleep(300);
  await go(p, '#jobs');
  await sleep(500);
  assert.equal(await p.inputValue('.order textarea >> nth=0'), 'A long brief I typed');
  await p.locator('.order button', { hasText: /^Cancel$/ }).click();
  await s.api('do/schedule.add', {
    order: { title: 'Later', brief: 'Something', when: { type: 'daily', time: '03:00' } },
  });
  await p.click('.job .arrow');
  await p.waitForSelector('#jobs button >> text="Edit"');
  await p.click('text="New job"');
  await p.click('[data-kind=one]');
  await p.locator('#jobs button', { hasText: /^Edit$/ }).click();
  assert.equal(await p.locator('.order').count(), 1);
  await go(p, '#settings');
  await p.waitForSelector('#key-openrouter');
  await p.fill('#key-openrouter', 'typed-not-saved');
  await p.evaluate(() => {
    const m = document.querySelector('[id="set-listen.provider"]');
    m.selectedIndex = 1;
    m.dispatchEvent(new Event('change'));
  });
  await sleep(900);
  assert.equal(await p.inputValue('#key-openrouter'), 'typed-not-saved');
  await go(p, '#/bb');
  await ready(p);
  await p.click('[data-view=project]');
  await p.waitForSelector('.lookform textarea');
  await p.fill('.lookform textarea >> nth=0', 'A harbor in autumn');
  await p.focus('#versionsbtn button');
  fs.appendFileSync(s.video('bb') + '/SCRIPT.md', '\nOne more sentence here.\n');
  await sleep(3500);
  assert.equal(await p.inputValue('.lookform textarea >> nth=0'), 'A harbor in autumn');
  await p.click('[data-view=media]');
  await p.waitForSelector('#mfind');
  await p.route(/settings\/models/, async r => {
    await sleep(900);
    await r.continue();
  });
  for (let i = 0; i < 3; i++) {
    await p.click('.mediabar button.primary');
    await sleep(150);
  }
  await sleep(2200);
  assert.equal(await p.locator('#generate textarea').count(), 1);
  assert.deepEqual(errors, []);
  await close();
});
test('chat: drafts belong to their project and typing goes on while sending', async () => {
  const b = await browser(s.url + '/#/bb', { side: true }),
    { p } = b;
  await p.evaluate(() => {
    localStorage.side = '1';
    localStorage.kind = 'chat';
  });
  await p.reload();
  await ready(p);
  await p.waitForSelector('.ideas button');
  await p.focus('.ideas button >> nth=1');
  await sleep(4500);
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'BUTTON');
  await p.evaluate(() => (document.querySelector('#say textarea').disabled = false));
  await p.route(/assistant\.ask/, async r => {
    await sleep(900);
    await r.fulfill({ json: { ok: true } });
  });
  await p.fill('#say textarea', 'First');
  await p.keyboard.press('Enter');
  await sleep(200);
  await p.keyboard.type('more');
  await sleep(1500);
  assert.equal(await p.inputValue('#say textarea'), 'more');
  await p.unroute(/assistant\.ask/);
  await p.fill('#say textarea', 'Delete the second scene');
  await go(p, '#/aa');
  await ready(p);
  await sleep(600);
  assert.equal(await p.inputValue('#say textarea'), '');
  await go(p, '#/bb');
  await ready(p);
  await sleep(600);
  assert.equal(await p.inputValue('#say textarea'), 'Delete the second scene');
  await b.close();
});
test('microphone: the choice is kept, and it is switched off after leaving', async () => {
  const { p, errors, close } = await browser(s.url + '/', { mic: s.dir + '/mic.wav' });
  await p.addInitScript(() => {
    const o = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.streams = [];
    window.asked = [];
    navigator.mediaDevices.enumerateDevices = async () =>
      ['one', 'two'].map(d => ({ kind: 'audioinput', deviceId: d, label: 'Microphone ' + d }));
    navigator.mediaDevices.getUserMedia = async c => {
      asked.push(c.audio.deviceId?.exact || 'default');
      const x = await o({ audio: { ...c.audio, deviceId: undefined } });
      streams.push(x);
      return x;
    };
  });
  await p.goto(s.url + '/#/bb');
  await p.reload();
  await ready(p);
  const hint = re => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#hint').textContent), re);
  await p.click('#rec');
  await hint('^Recording');
  await sleep(1200);
  await p.click('#rec');
  await hint('^Saved');
  await go(p, '#settings');
  await sleep(500);
  assert.deepEqual(await p.evaluate(() => streams.map(x => x.getTracks()[0].readyState)), ['ended']);
  await go(p, '#/bb');
  await ready(p);
  const last = await p.$eval('#mic', m => m.options[m.options.length - 1].value);
  assert.ok(last);
  await p.evaluate(v => {
    const m = document.querySelector('#mic');
    m.value = v;
    m.dispatchEvent(new Event('change'));
  }, last);
  await p.reload();
  await ready(p);
  await sleep(300);
  assert.equal(await p.inputValue('#mic'), last);
  await p.click('#rec');
  await hint('^Recording');
  assert.equal(await p.evaluate(() => asked.at(-1)), last);
  await p.click('#rec');
  assert.deepEqual(errors, []);
  await close();
});
test('voice-over goes on after the end of the video; files are dragged from Media to Tracks', async () => {
  ff(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=30:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=440:d=4',
    '-shortest',
    '-pix_fmt',
    'yuv420p',
    s.dir + '/footage/a.mp4',
  );
  await s.api('do/projects.create', { name: 'ff', kind: 'footage' });
  await s.cli(['media', 'ff', 'add', 'a.mp4']);
  await s.api('do/timeline.edit', {
    project: 'ff',
    operations: [
      { op: 'add', src: 'a' },
      { op: 'voice', text: 'What I want to say here.', time: 2.5 },
    ],
  });
  const { p, errors, close } = await browser(s.url + '/#/ff', { mic: s.dir + '/mic.wav' });
  await p.click('#film .block.voice');
  await p.click('#film .props button.rec');
  await p.waitForFunction(() => /Recording/.test(document.querySelector('#film .note').textContent));
  await sleep(4000);
  assert.match(await p.textContent('#film .note'), /Recording/);
  await p.click('#film .play');
  await p.waitForFunction(() => /^Recorded/.test(document.querySelector('#film .note').textContent));
  const o = JSON.parse(fs.readFileSync(s.video('ff') + '/edit.json')).over.find(o => o.type === 'voice');
  // 1.5 s are left of the video; silence at both ends is cut off
  assert.ok(o.dur > 2, 'length ' + o.dur);
  assert.deepEqual(errors, []);
  fs.copyFileSync(s.dir + '/p1.png', s.video('bb') + '/assets/p1.png');
  await go(p, '#/bb');
  await ready(p);
  await p.click('[data-view=media]');
  await p.waitForSelector('#media figure[draggable=true]');
  const a = await p.locator('#media figure[draggable=true] .shot').first().boundingBox(),
    tab = await p.locator('[data-view=tracks]').boundingBox();
  await p.mouse.move(a.x + 40, a.y + 40);
  await p.mouse.down();
  await p.mouse.move(a.x + 70, a.y + 60, { steps: 4 });
  await p.mouse.move(tab.x + 10, tab.y + 10, { steps: 6 });
  await p.mouse.move(tab.x + 14, tab.y + 12, { steps: 3 });
  await p.waitForFunction(() => !document.querySelector('#film').hidden && document.querySelector('#film .lane'));
  const l = await p.locator('#film .lane').first().boundingBox();
  await p.mouse.move(l.x + 60, l.y + 12, { steps: 6 });
  await sleep(200);
  await p.mouse.up();
  assert.ok(
    await until(
      () => fs.existsSync(s.video('bb') + '/layers.json') && J('bb').over.some(o => o.type === 'picture'),
      15000,
    ),
    await p.textContent('#film .note'),
  );
  await close();
});
