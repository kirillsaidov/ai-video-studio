// Speaking in the chat: the words come into the message field, are never sent by themselves, and the sound is not kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox, ff, sleep } from './helpers.mjs';
import { make } from './work.mjs';
// Vosk that hears what the file says it hears, and notes what it was given
const s = await make({ 'listen.provider': 'off' }),
  K = s.dir + '/data/components',
  part = (n, f) => {
    fs.mkdirSync(`${K}/${n}/bin`, { recursive: true });
    if (f) fs.writeFileSync(`${K}/${n}/bin/python`, f, { mode: 0o755 });
    fs.writeFileSync(`${K}/${n}/.done`, '');
  },
  gone = n => fs.rmSync(`${K}/${n}`, { recursive: true, force: true }),
  heard = () =>
    fs.existsSync(s.dir + '/heard')
      ? fs
          .readFileSync(s.dir + '/heard', 'utf8')
          .trim()
          .split('\n')
          .map(l => JSON.parse(l))
      : [],
  FAKE = `#!${process.execPath}
const fs = require('fs'), dir = process.argv[3], a = Date.now(), pcm = fs.readFileSync(0);
const say = fs.existsSync('${s.dir}/says') ? fs.readFileSync('${s.dir}/says', 'utf8') : 'draw a duck';
setTimeout(() => {
  fs.appendFileSync('${s.dir}/heard', JSON.stringify({ dir: dir.split('/').pop(), seconds: pcm.length / 32000, a, b: Date.now() }) + '\\n');
  const sure = dir.includes('-ru-') ? 0.6 : 0.95;
  say.split(' ').filter(Boolean).forEach((word, i) => console.log(JSON.stringify({ word, start: i, end: i + 0.5, conf: sure })));
}, fs.existsSync('${s.dir}/slow') ? 1500 : 50);
`,
  set = (name, value) => s.act('settings.set', { name, value }),
  hear = async (n, f) => {
    const r = await fetch(`${s.url}/api/projects/${n}/hear`, {
      method: 'POST',
      headers: { origin: s.url },
      body: fs.readFileSync(f),
    });
    return { status: r.status, ...(await r.json()) };
  },
  left = n =>
    fs.existsSync(s.video(n) + '/build/upload')
      ? fs.readdirSync(s.video(n) + '/build/upload').filter(f => /said|in-/.test(f))
      : [],
  view = async n => (await s.api('projects/' + n)).hear;
const W = s.dir + '/say.wav',
  Q = s.dir + '/quiet.wav';
ff('-f', 'lavfi', '-i', 'sine=300:d=2', '-ar', '16000', W);
ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '2', Q);
await s.act('projects.create', { name: 'a' });
await s.act('projects.create', { name: 'b' });
test('it says what is missing', async () => {
  assert.equal(await view('a'), 'off');
  assert.match((await hear('a', W)).error, /is off/);
  await set('listen.provider', 'vosk');
  assert.equal(await view('a'), 'vosk');
  assert.match((await hear('a', W)).error, /not downloaded yet/);
  part('vosk', FAKE);
  assert.match((await hear('a', W)).error, /at least one language/);
  part('vosk-en-small');
});
test('Vosk writes it down, and the sound is deleted', async () => {
  const r = await hear('a', W);
  assert.deepEqual([r.status, r.text, r.language], [200, 'draw a duck', 'en']);
  assert.ok(Math.abs(heard().at(-1).seconds - 2) < 0.1);
  assert.deepEqual(left('a'), []);
  const n = heard().length;
  assert.match((await hear('a', Q)).error, /Nothing was heard/);
  assert.equal(heard().length, n, 'silence is not even tried');
  fs.writeFileSync(s.dir + '/says', '');
  assert.match((await hear('a', W)).error, /Nothing was heard/);
  fs.rmSync(s.dir + '/says');
  fs.writeFileSync(s.dir + '/bad', 'no sound');
  assert.notEqual((await hear('a', s.dir + '/bad')).status, 200);
  assert.deepEqual(left('a'), []);
});
test('languages take turns, and so do two people', async () => {
  part('vosk-ru-small');
  fs.writeFileSync(s.dir + '/slow', '');
  const n = heard().length,
    l = await Promise.all([hear('a', W), hear('b', W)]);
  fs.rmSync(s.dir + '/slow');
  assert.ok(l.every(r => r.language === 'en'));
  const h = heard()
    .slice(n)
    .sort((x, y) => x.a - y.a);
  assert.equal(h.length, 6);
  for (let i = 1; i < h.length; i++) assert.ok(h[i].a >= h[i - 1].b - 20, 'one after another');
  gone('vosk-ru-small');
});
test('the same as an action', async () => {
  fs.mkdirSync(s.video('a') + '/assets', { recursive: true });
  fs.copyFileSync(W, s.video('a') + '/assets/task.wav');
  assert.equal((await s.act('assistant.hear', { project: 'a', file: 'assets/task.wav' })).text, 'draw a duck');
  await assert.rejects(s.act('assistant.hear', { project: 'a', file: '../../say.wav' }), /no sound file/);
  assert.ok(fs.existsSync(s.video('a') + '/assets/task.wav'), 'a file of the project stays');
});
test('OpenRouter: the page does not ask, the limit counts, an action tells the price', async () => {
  await set('listen.provider', 'openrouter');
  assert.equal(await view('a'), 'openrouter');
  const r = await hear('a', W);
  assert.deepEqual([r.status, r.text], [200, 'hello there friends']);
  assert.equal((await s.act('spending.status', {})).day, 0.001);
  const x = await s.act('assistant.hear', { project: 'a', file: 'assets/task.wav' });
  assert.ok(x.confirm && x.price > 0, JSON.stringify(x));
  assert.equal(
    (await s.act('assistant.hear', { project: 'a', file: 'assets/task.wav', confirm: true })).text,
    'hello there friends',
  );
  await set('limits.amount', 0.000001);
  assert.match((await hear('a', W)).error, /limit/);
  assert.deepEqual(left('a'), []);
  await set('limits.amount', null).catch(() => {});
  await set('listen.provider', 'vosk');
});
const ffmic = s.dir + '/mic.wav';
ff('-f', 'lavfi', '-i', 'sine=400:d=30', '-ar', '48000', ffmic);
for (const [what, start, on, how] of [
  ['Chromium', browser, true, { side: true, mic: ffmic }],
  ['Firefox', firefox, hasFirefox(), { side: true }],
  ['a phone', browser, true, { touch: true, mic: ffmic }],
])
  test('speaking in ' + what, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'p-' + what.at(-1).toLowerCase();
    await s.act('projects.create', { name: n });
    await s.act('projects.create', { name: n + '2' });
    await set('listen.provider', 'off');
    const { p, errors, close } = await start(`${s.url}/#/${n}`, how),
      mic = p.getByRole('button', { name: 'Speak' }),
      field = p.getByLabel('Message to the assistant'),
      strip = p.getByRole('group', { name: 'Speaking' }),
      finish = p.getByRole('button', { name: 'Finish' }),
      value = () => field.inputValue(),
      speak = async (ms = 700) => {
        await mic.click();
        await p.waitForFunction(() => /0:0[1-9]/.test(document.querySelector('.ear')?.textContent), null, {
          timeout: 15000,
        });
        await sleep(ms - 700);
      };
    try {
      if (what === 'a phone') await p.click('#toggleterm');
      await field.waitFor();
      assert.ok(!(await mic.isVisible()), 'off: no microphone');
      await set('listen.provider', 'vosk');
      await mic.waitFor(); // without loading again
      await p.shot?.('mic-' + n);
      await field.fill('First  then');
      await field.evaluate(e => (e.selectionStart = e.selectionEnd = 5));
      const before = await field.boundingBox();
      await speak(1200);
      assert.deepEqual(await p.locator('.speakfield').boundingBox(), before, 'nothing moves');
      const drawn = await strip.locator('canvas').evaluate(c =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some(v => v),
      );
      assert.ok(drawn, 'the level is shown');
      assert.ok(await p.locator('#say .send').isDisabled());
      await p.shot?.('mic-on-' + n);
      await p.keyboard.press('Enter');
      await strip.waitFor({ state: 'detached' });
      assert.equal(await value(), 'First draw a duck  then');
      assert.ok(await field.evaluate(e => e === document.activeElement));
      assert.equal(s.asked(n).length, 0, 'nothing is sent by itself');
      // Escape throws it away, also a key of the page does nothing
      const k = heard().length;
      await speak();
      await p.keyboard.press('r');
      await p.keyboard.press('Escape');
      await strip.waitFor({ state: 'detached' });
      await sleep(300);
      assert.deepEqual([await value(), heard().length], ['First draw a duck  then', k]);
      assert.ok(!(await p.evaluate(() => document.body.classList.contains('recording'))));
      // Into the project where it was said, although another one is open now
      await field.fill('Here');
      fs.writeFileSync(s.dir + '/slow', '');
      await speak();
      await finish.click();
      await p.getByText('Writing down…').waitFor();
      await p.goto(`${s.url}/#/${n}2`);
      await p.waitForFunction(
        () => document.querySelector('#say textarea')?.value === '' && !document.querySelector('.ear'),
      );
      await sleep(400);
      assert.equal(await value(), '');
      await p.goto(`${s.url}/#/${n}`);
      await p.waitForFunction(() => /Here draw a duck/.test(document.querySelector('#say textarea').value));
      // Thrown away while it is written down
      await speak();
      await finish.click();
      await p.getByText('Writing down…').waitFor();
      await p.getByRole('button', { name: 'Throw away' }).click();
      await sleep(1800);
      assert.equal(await value(), 'Here draw a duck');
      fs.rmSync(s.dir + '/slow');
      // A spoken message can wait in the queue
      s.does(n, { hold: true });
      await field.press('Enter');
      await s.when(() => s.asked(n).length === 1, 'it works');
      await speak();
      await finish.click();
      await strip.waitFor({ state: 'detached' });
      await field.press('Enter');
      await p.locator('.queue li').waitFor();
      assert.equal(await p.textContent('.queue li p'), 'draw a duck');
      await s.act('assistant.stop', { project: n });
      // Something is missing: it says so, with the way to Settings
      gone('vosk-en-small');
      await speak();
      await finish.click();
      await p.getByText('Download at least one language').waitFor();
      await p.getByRole('button', { name: 'Open Settings' }).last().waitFor();
      part('vosk-en-small');
      // Recording the narration takes the microphone; what was said is written down
      if (what !== 'a phone') {
        await field.fill('');
        await speak();
        await p.click('#rec');
        await p.waitForFunction(() => document.querySelector('#say textarea').value === 'draw a duck');
        await p.waitForFunction(() => /Recording/.test(document.querySelector('#hint').textContent));
        await mic.click();
        await p.getByText('Stop that first').waitFor();
        assert.equal(await strip.count(), 0);
        await p.click('#rec');
        await p.waitForFunction(() => !document.body.classList.contains('recording'));
        // Again, now that the Record page has its microphone open already
        await p.waitForFunction(() => !document.querySelector('#rec').disabled);
        await field.fill('');
        await speak();
        await p.click('#rec');
        await p.waitForFunction(() => document.querySelector('#say textarea').value === 'draw a duck');
        await p.waitForFunction(() => /Recording/.test(document.querySelector('#hint').textContent));
        await p.click('#rec');
        await p.waitForFunction(() => !document.body.classList.contains('recording'));
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(left(n), []);
    } finally {
      await close();
    }
  });
test('a browser that has no microphone, or may not use it', async () => {
  const { p, close } = await browser(`${s.url}/#/a`, { side: true });
  try {
    await p.getByRole('button', { name: 'Speak' }).click();
    await p.getByText(/browser blocked the microphone|No microphone was found/).waitFor();
    await p.waitForFunction(() => !document.querySelector('.ear'));
  } finally {
    await close();
  }
});
