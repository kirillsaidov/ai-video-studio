// The assistant and the model of a project: chosen in its chat, otherwise as in Settings. Both assistants are small programs here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make({ 'assistant.model': 'acme/think' }),
  set = x => s.act('settings.set', x),
  last = n => s.asked(n).at(-1),
  of = async (n, id) => (await s.act('assistant.list', { project: n })).assistants.find(a => a.id === id),
  chosen = async n => (await s.act('assistant.list', { project: n })).assistants.find(a => a.current);
const say = async (n, text, x) => {
  await s.act('assistant.ask', { project: n, text, ...x });
  await s.until(n, 'done');
  return last(n);
};
test('a project follows Settings until it has a choice of its own', async () => {
  await s.act('projects.create', { name: 'm' });
  assert.equal((await say('m', 'One')).model, undefined);
  await set({ name: 'assistant.claude', value: 'opus' });
  assert.equal((await say('m', 'Two')).model, 'opus');
  assert.equal(last('m').session, 'session-m');
  await s.act('assistant.choose', { project: 'm', model: 'sonnet' });
  assert.equal((await say('m', 'Three')).model, 'sonnet');
  assert.deepEqual([last('m').session, last('m').prompt], ['session-m', 'Three'], 'the same conversation');
  await set({ name: 'assistant.claude', value: 'haiku' });
  assert.equal((await say('m', 'Four')).model, 'sonnet');
  await s.act('assistant.choose', { project: 'm', model: 'default' });
  assert.equal((await say('m', 'Five')).model, undefined);
  assert.equal((await say('m', 'Six', { model: 'fable' })).model, 'fable');
  assert.equal((await chosen('m')).model, '', 'one task does not change the choice');
  await s.act('assistant.choose', { project: 'm' });
  assert.equal((await say('m', 'Seven')).model, 'haiku');
  assert.equal((await s.act('assistant.status', { project: 'm' })).ran, 'claude-haiku-5-6');
  await assert.rejects(s.act('assistant.choose', { project: 'm', model: 'gpt; rm' }), /no such model/);
  await assert.rejects(s.act('assistant.choose', { project: 'm', with: 'constructor' }), /./);
  await assert.rejects(s.act('assistant.choose', { project: 'm', with: 'opencode', model: '--x' }), /not the name/);
});
test('another assistant knows what was said, each time only what it missed', async () => {
  await s.act('projects.create', { name: 'sw' });
  s.does('sw', { answer: 'The answer of Claude.' });
  await say('sw', 'The first question');
  await s.act('assistant.choose', { project: 'sw', with: 'opencode' });
  let x = await say('sw', 'The second question');
  assert.deepEqual([x.tool, x.model, x.session], ['opencode', 'openrouter/acme/think', undefined]);
  assert.match(x.prompt, /User: The first question\n\nAssistant: The answer of Claude\.[^]*The second question$/);
  await s.act('assistant.choose', { project: 'sw', with: 'opencode', model: 'other/model' });
  x = await say('sw', 'The third question');
  assert.deepEqual([x.model, x.session, x.prompt], ['openrouter/other/model', 'o-sw', 'The third question']);
  await s.act('assistant.choose', { project: 'sw', with: 'claude' });
  x = await say('sw', 'The fourth question');
  assert.equal(x.session, 'session-sw');
  assert.match(
    x.prompt,
    /The second question[^]*OpenCode is done with sw[^]*The third question[^]*The fourth question$/,
  );
  assert.doesNotMatch(x.prompt, /The first question/);
  assert.deepEqual((await of('sw', 'opencode')).recent, ['other/model']);
});
test('continue keeps the model of the task', async () => {
  await s.act('projects.create', { name: 'co' });
  s.does('co', [{ hold: true }, {}]);
  await s.act('assistant.ask', { project: 'co', text: 'Long', model: 'opus' });
  await s.when(() => s.asked('co').length === 1, 'the start');
  await s.act('assistant.choose', { project: 'co', model: 'sonnet' });
  await s.act('assistant.stop', { project: 'co' });
  await s.act('assistant.continue', { project: 'co' });
  await s.until('co', 'done');
  assert.equal(last('co').model, 'opus');
  assert.equal((await say('co', 'Next')).model, 'sonnet');
});
for (const [name, start, on, how] of [
  ['Chromium', browser, true, { side: true }],
  ['Firefox', firefox, hasFirefox(), { side: true }],
  ['a phone', browser, true, { touch: true }],
])
  test('choosing in the chat in ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'pg-' + name.at(-1).toLowerCase(),
      phone = name === 'a phone',
      keys = s.dir + '/data/keys.json',
      kept = fs.readFileSync(keys, 'utf8');
    await s.act('projects.create', { name: n });
    await set({ name: 'assistant.tool', value: 'claude' });
    await set({ name: 'assistant.claude', value: 'sonnet' });
    const { p, errors, close } = await start(`${s.url}/#/${n}`, how),
      who = p.locator('#say .who'),
      tabs = () => p.$$eval('.tabs [data-kind]:not([hidden])', l => l.map(b => b.textContent)),
      item = x => p.locator('.menu').getByText(x, { exact: true }),
      text = t => who.filter({ hasText: t }).waitFor(),
      send = async t => {
        await p.fill('#say textarea', t);
        await p.click('#say .send');
      };
    try {
      if (phone) await p.click('#toggleterm');
      await text(/^Claude Code · Sonnet$/);
      assert.deepEqual(await tabs(), ['Chat', 'Claude Code', 'Terminal']);
      // The model
      await who.click();
      assert.equal(await p.textContent('.menu [aria-checked=true]'), 'Sonnet');
      await p.shot?.('model-menu-' + n);
      await item('Opus').click();
      await text(/^Claude Code · Opus$/);
      await send('Hello');
      await p.locator('.msg.ai .who b', { hasText: 'Claude Code · Opus 5.6' }).waitFor();
      assert.equal(last(n).model, 'opus');
      // Its terminal starts with it as well
      if (!phone) {
        await p.click('.tabs [data-kind=claude]');
        await p.locator('.xterm-rows', { hasText: 'Claude opus' }).waitFor();
        await p.click('.tabs [data-kind=chat]');
      }
      // The other assistant; the tab goes with it, and the one that is running stays
      await who.click();
      await item('think').click();
      await text(/^OpenCode · think$/);
      assert.deepEqual(await tabs(), ['Chat', ...(phone ? [] : ['Claude Code']), 'OpenCode', 'Terminal']);
      await send('And you?');
      await p.locator('.msg.ai .who b', { hasText: 'OpenCode · think' }).waitFor();
      await p.locator('.msg.ai').getByText(`OpenCode is done with ${n}.`).waitFor();
      // All models, with a search
      await who.click();
      await item('All models …').click();
      const find = p.locator('.chooser input');
      await find.waitFor();
      await p.shot?.('models-' + n);
      const first = (await p.locator('.chooser li button').first().getAttribute('title')) || '';
      await find.fill('nothing like this');
      await p.getByText('Nothing found').waitFor();
      await find.fill(first);
      await find.press('Enter');
      await text(first.split('/').pop());
      assert.equal((await chosen(n)).model, first);
      // It is kept with the project, not in the browser
      await p.evaluate(() => (localStorage.chatWith = 'claude'));
      await p.reload();
      if (phone) await p.click('#toggleterm');
      await text(/^OpenCode/);
      // Without a key: said, with a way out, and nothing else is used silently
      fs.writeFileSync(keys, '{}');
      await p.reload();
      if (phone) await p.click('#toggleterm');
      await p.locator('#chat .news', { hasText: 'OpenCode cannot work yet. Add your OpenRouter key' }).waitFor();
      await text(/^OpenCode/);
      assert.ok(await p.isDisabled('#say textarea'));
      assert.ok((await tabs()).includes('OpenCode'));
      await p.shot?.('no-key-' + n);
      await who.click();
      await p.locator('.menu .head', { hasText: 'Add your OpenRouter key' }).waitFor();
      await p.keyboard.press('Escape');
      await p.getByRole('button', { name: 'Use Claude Code' }).click();
      await text(/^Claude Code · Sonnet$/);
      assert.ok(!(await p.isDisabled('#say textarea')));
      await who.click();
      await item('As in Settings').click();
      await s.when(async () => !(await chosen(n)).own, 'as in Settings');
      // Changed in Settings: the project shows it when it is opened again
      await set({ name: 'assistant.tool', value: 'opencode' });
      await p.reload();
      if (phone) await p.click('#toggleterm');
      await text(/^OpenCode · think$/);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.locator('#chat').getByRole('button', { name: 'Open Settings' }).click();
      await p.waitForFunction(() => location.hash === '#settings');
      assert.deepEqual(errors, []);
    } finally {
      fs.writeFileSync(keys, kept);
      await close();
    }
  });
