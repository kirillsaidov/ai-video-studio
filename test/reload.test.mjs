// What stays after a reload: what was typed, and the page that was open. Copying a message, and lists with a search that stays in its place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox, ready, sleep, ff } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make({ 'assistant.model': 'acme/think' });
const kinds = [['Chromium', browser], ...(hasFirefox() ? [['Firefox', firefox]] : [])];
const page = p => p.$eval('[data-view][aria-selected=true]', b => b.dataset.view),
  is = (p, v) =>
    p.waitForFunction(v => document.querySelector('[data-view][aria-selected=true]')?.dataset.view === v, v),
  hash = p => p.evaluate(() => location.hash);
for (const [name, open] of kinds) {
  const n = name[0].toLowerCase();
  test(`${name}: what was typed is there after a reload, for each video`, async () => {
    for (const k of ['one', 'two']) await s.act('projects.create', { name: n + k });
    await s.act('assistant.ask', { project: n + 'one', text: 'Hello **you**' });
    await s.until(n + 'one', 'done');
    const { p, errors, close } = await open(`${s.url}/#/${n}one`, { side: true });
    const field = p.locator('#say textarea'),
      has = v => p.waitForFunction(v => document.querySelector('#say textarea').value === v, v);
    try {
      await p.waitForSelector('.msg.ai');
      await field.fill('Half a thought');
      await p.setInputFiles('#say input[type=file]', {
        name: 'plan.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('x'),
      });
      await p.waitForSelector('#say .chip');
      await p.reload();
      await has('Half a thought');
      assert.match(await p.textContent('#say .chip'), /plan/);
      assert.ok(await p.$eval('#say .send', b => !b.disabled));
      await p.goto(`${s.url}/#/${n}two`);
      await has('');
      await field.fill('For the other');
      await p.reload();
      await has('For the other');
      await p.goto(`${s.url}/#/${n}one`);
      await has('Half a thought');
      // An earlier message that is being changed
      await p.locator('.msg.user').hover();
      await p.click('.msg.user .edit');
      await p.locator('.msg.user .editing textarea').fill('Hello again');
      await p.reload();
      await p.waitForFunction(() => document.querySelector('.msg.user .editing textarea')?.value === 'Hello again');
      await has('Half a thought');
      await p.locator('.msg.user .editing textarea').press('Escape');
      await p.reload();
      await p.waitForSelector('.msg.ai');
      assert.equal(await p.locator('.editing').count(), 0);
      // Sent: nothing is left of it
      s.does(n + 'one', { answer: 'Good.' });
      await has('Half a thought');
      await field.press('Enter');
      await has('');
      await s.until(n + 'one', 'done');
      await p.reload();
      await p.waitForFunction(() => document.querySelectorAll('.msg.ai').length === 2);
      assert.equal(await field.inputValue(), '');
      assert.equal(await p.locator('#say .chip').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
  test(`${name}: a message is copied as it was written`, async () => {
    const { p, errors, close } = await open(`${s.url}/#/${n}one`, { side: true });
    try {
      await p.waitForSelector('.msg.ai');
      await p.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => (window.copied = t) } });
      });
      const m = p.locator('.msg.user').first();
      await m.hover();
      await m.locator('.copy').click();
      assert.equal(
        await p.evaluate(() => window.copied),
        await s.act('assistant.history', { project: n + 'one' }).then(r => r.messages[0].text),
      );
      await m.locator('.copy .i-check').waitFor({ state: 'attached' });
      const a = p.locator('.msg.ai').last();
      await a.hover();
      await a.locator('.who .copy').click();
      assert.equal(await p.evaluate(() => window.copied), 'Good.');
      await m.locator('.copy .i-copy').waitFor({ state: 'attached' });
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
  test(`${name}: the open page stays, and Back goes to the one before`, async () => {
    const { p, errors, close } = await open(`${s.url}/#/${n}one`);
    try {
      await ready(p);
      assert.equal(await hash(p), `#/${n}one/record`);
      for (const v of ['tracks', 'media', 'music', 'publish', 'project']) {
        await p.click(`[data-view=${v}]`);
        assert.equal(await hash(p), `#/${n}one/${v}`);
        await p.reload();
        await p.waitForSelector('#work:not([hidden])');
        await is(p, v);
        assert.ok(await p.locator(v === 'tracks' ? '#film' : '#' + v).isVisible());
        if (v === 'tracks') await p.waitForSelector('#film .block');
        assert.equal(await p.locator('#center').isVisible(), false);
      }
      // Playwright's reload adds a step in Firefox, so these are new ones
      for (const v of ['music', 'publish', 'project']) await p.click(`[data-view=${v}]`);
      await p.goBack();
      await is(p, 'publish');
      await p.goBack();
      await is(p, 'music');
      await p.goForward();
      await is(p, 'publish');
      // The preview of a page that was hidden at first
      await p.click('[data-view=record]');
      await ready(p);
      await p.waitForFunction(() => document.querySelector('#center iframe')?.getBoundingClientRect().width > 300);
      // From the list of videos one comes back to the page one left
      await p.click('[data-view=media]');
      await p.click('#back');
      await p.waitForSelector('#home:not([hidden])');
      await p.goto(`${s.url}/#/${n}two`);
      await is(p, 'record');
      await p.goto(`${s.url}/#/${n}one`);
      await is(p, 'media');
      // Back from another video
      await p.goBack();
      await is(p, 'record');
      await p.waitForFunction(h => location.hash === h, `#/${n}two/record`);
      await p.goto(`${s.url}/#/${n}one/nonsense`);
      await is(p, 'media');
      await p.goto(`${s.url}/#/${n}one/tracks`);
      await is(p, 'tracks');
      // Changing the page is not leaving: a form that was begun is still there, and nothing is asked
      await p.click('[data-view=publish]');
      const name = p.locator('#publish input:visible').first();
      await name.fill('Something else');
      await p.click('[data-view=media]');
      await p.goBack();
      await is(p, 'publish');
      assert.equal(await name.inputValue(), 'Something else');
      assert.equal(await p.locator('dialog[open]').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
  test(`${name}: also in a video from footage`, async () => {
    const id = n + 'film';
    ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-pix_fmt', 'yuv420p', `${s.dir}/footage/${id}.mp4`);
    await s.act('projects.create', { name: id, kind: 'footage' });
    const { p, errors, close } = await open(`${s.url}/#/${id}/tracks`);
    try {
      await p.waitForSelector('#film:not([hidden])');
      assert.equal(await hash(p), `#/${id}/record`);
      await p.click('[data-view=publish]');
      await p.reload();
      await is(p, 'publish');
      await p.click('[data-view=record]');
      await p.waitForSelector('#film >> text=Add footage');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
}
for (const [name, open, o] of [...kinds.map(k => [...k, {}]), ['a phone', browser, { touch: true }]])
  test(`${name}: the search of a list stays where it is`, async () => {
    const { p, errors, close } = await open(`${s.url}/#settings`, o);
    try {
      await p.waitForSelector('[id="set-listen.provider"]', { state: 'attached' });
      // A long list
      await p.evaluate(() => {
        const e = document.createElement('select');
        e.id = 'long';
        for (let i = 0; i < 80; i++) e.append(new Option('Entry ' + i, i));
        document.querySelector('#settings').prepend(e);
      });
      await p.click('.pick:has(#long) .pickbtn');
      const q = p.locator('.pop .find'),
        top = async () => (await q.boundingBox()).y,
        before = await top();
      await p.waitForSelector('.pop .options li:nth-child(80)', { state: 'attached' });
      for (const k of [1, 2]) await p.evaluate(k => (document.querySelector('.pop .options').scrollTop = k * 700), k);
      assert.ok((await p.$eval('.pop .options', u => u.scrollTop)) > 900, 'the list scrolls');
      assert.equal(await p.$eval('.pop', u => u.scrollTop), 0);
      assert.equal(await p.$eval('.pop', u => u.scrollHeight - u.clientHeight), 0, 'only the list');
      assert.equal(await top(), before);
      const b = await p.$eval('.pop', u => (({ top, bottom }) => ({ top, bottom }))(u.getBoundingClientRect())),
        h = await p.evaluate(() => innerHeight);
      assert.ok(b.top >= 0 && b.bottom <= h + 1, JSON.stringify([b, h]));
      await q.fill('entry 7');
      assert.equal(await p.locator('.pop .options li').count(), 17);
      for (let i = 0; i < 3; i++) await q.press('ArrowDown');
      await q.press('Enter');
      assert.equal(await p.$eval('#long', e => e.value), '37');
      if (p.shot) {
        await p.click('.pick:has(#long) .pickbtn');
        await p.shot('search-' + name.replace(/ /g, '-'));
      }
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('any model name can be typed in Settings', async () => {
  await s.act('settings.set', { name: 'listen.provider', value: 'openrouter' });
  const { p, errors, close } = await browser(`${s.url}/#settings`);
  const pick = '.pick:has([id="set-listen.model"])',
    note = t =>
      p.waitForFunction(t => [...document.querySelectorAll('.set .note')].some(n => n.textContent.includes(t)), t);
  try {
    await p.waitForFunction(() => document.querySelector('[id="set-listen.model"]')?.options.length === 3);
    await p.click(pick + ' .pickbtn');
    assert.match(await p.textContent('.pop .options'), /acme\/textonly, text only/);
    await p.fill('.pop .find', 'acme/textonly');
    await p.keyboard.press('Enter');
    await note('gives no word times');
    await p.click(pick + ' .pickbtn');
    await p.fill('.pop .find', 'acme/hidden');
    await p.click('.pop >> text=Use "acme/hidden"');
    await note('not in the list for this');
    assert.equal(JSON.parse(fs.readFileSync(s.dir + '/data/settings.json'))['listen.model'], 'acme/hidden');
    await p.click(pick + ' .pickbtn');
    await p.fill('.pop .find', 'acme/wrong');
    await p.keyboard.press('Enter');
    await note('does not know this model');
    await p.reload();
    await note('does not know this model');
    assert.equal(await p.$eval('[id="set-listen.model"]', e => e.value), 'acme/wrong');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('models without word times: the chat takes the text, footage estimates the times', async () => {
  // Two bursts with a pause between them
  const W = s.dir + '/footage/talk.wav';
  ff('-f', 'lavfi', '-i', "aevalsrc='if(between(t,0.5,2)+between(t,3.5,6),0.4*sin(1800*t),0)':d=7:s=16000", W);
  await s.act('projects.create', { name: 'talk', kind: 'footage' });
  const r = await s.cli(['media', 'talk', 'add', W]);
  assert.equal(r.code, 0, r.err);
  const id = Object.keys(JSON.parse(fs.readFileSync(s.video('talk') + '/media.json')))[0];
  const words = async model => {
    await s.act('settings.set', { name: 'listen.model', value: model });
    fs.rmSync(s.video('talk') + '/transcripts', { recursive: true, force: true });
    const x = await s.cli(['transcribe', 'talk', '--yes']);
    assert.equal(x.code, 0, x.err);
    return JSON.parse(fs.readFileSync(`${s.video('talk')}/transcripts/${id}.json`));
  };
  const exact = await words('acme/hear');
  assert.equal(exact.guessed, undefined);
  for (const m of ['acme/textonly', 'acme/quiet']) {
    const x = await words(m);
    assert.equal(x.guessed, true, m);
    assert.equal(x.words.length, 6, 'both parts, each alone');
    const [a, b] = [x.words.slice(0, 3), x.words.slice(3)];
    assert.ok(a[0].start > 0.4 && a[2].end < 2.2, JSON.stringify(a));
    assert.ok(b[0].start > 3.3 && b[2].end < 6.2, JSON.stringify(b));
    for (let i = 1; i < 6; i++)
      assert.ok(x.words[i].start >= x.words[i - 1].start && x.words[i].end > x.words[i].start);
  }
  for (const m of ['acme/hear', 'acme/textonly', 'acme/quiet']) {
    await s.act('settings.set', { name: 'listen.model', value: m });
    const h = await fetch(`${s.url}/api/projects/talk/hear`, {
      method: 'POST',
      headers: { origin: s.url },
      body: fs.readFileSync(W),
    });
    assert.equal((await h.json()).text, 'hello there friends', m);
  }
  await s.act('settings.set', { name: 'listen.model', value: 'acme/wrong' });
  assert.deepEqual((await s.act('models.list', { kind: 'listen', id: 'acme/wrong' })).models, []);
  assert.equal((await s.act('models.list', { kind: 'listen', id: 'acme/hidden' })).models[0].other, true);
  await sleep(1);
});
