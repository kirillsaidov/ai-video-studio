// The Jobs page: who works on a job, in both browsers and on a phone
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browser, firefox, hasFirefox } from './helpers.mjs';
import { make } from './work.mjs';
const LATER = { type: 'once', at: '2090-01-01T09:00' };
for (const [name, start, on, how] of [
  ['chromium', browser, true, {}],
  ['firefox', firefox, hasFirefox(), {}],
  ['phone', browser, true, { width: 390, height: 800, touch: true }],
])
  test(
    'assistant, model and permissions in the form: ' + name,
    { skip: !on && 'Firefox is not installed' },
    async () => {
      const s = await make({
        'schedule.on': true,
        'assistant.claude': 'sonnet',
        'assistant.claude.mode': 'full',
        'assistant.model': 'acme/think',
        'assistant.opencode.mode': 'plan',
      });
      const { p, errors, close } = await start(s.url + '/#jobs', how),
        text = q => p.$eval(q, e => e.selectedOptions[0].textContent),
        put = (q, v) => p.selectOption(q, v, { force: true }),
        last = async () => (await s.act('schedule.list')).planned.at(-1);
      try {
        await p.click('text="New job"');
        await p.click('[data-kind=again]');
        // As in Settings
        assert.match(await text('#jassistant'), /As in Settings \(Claude Code\)/);
        assert.match(await text('#jmodel'), /As in Settings \(Sonnet\)/);
        assert.equal(await p.inputValue('#jmode'), 'full');
        assert.ok(await p.isVisible('.worker >> text=Nobody watches a job'));
        assert.deepEqual(await p.$$eval('#jmode option', l => l.map(o => o.value)), ['video', 'auto', 'full']);
        await p.locator('.worker').scrollIntoViewIfNeeded();
        await p.shot?.('worker-' + name);
        // Another assistant has its own models and permissions
        await put('#jassistant', 'opencode');
        assert.equal(await p.inputValue('#jmode'), 'video', 'reading alone makes no video');
        await p.waitForSelector('#jmodel option[value="acme/think"]', { state: 'attached' });
        assert.equal(await p.$eval('#jmode option[value=auto]', o => o.disabled), true);
        // Full access is asked for once more
        await put('#jmode', 'full');
        await p.click('dialog[open] >> text="Cancel"');
        await p.waitForFunction(() => document.querySelector('#jmode').value === 'video');
        await put('#jmode', 'full');
        await p.click('dialog[open] >> text="Allow"');
        await p.waitForSelector('.worker .note');
        // A name that is not in the list, typed
        await p.click('.field:has(#jmodel) .pickbtn');
        await p.keyboard.type('maker/new-model');
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.querySelector('#jmodel').value === 'maker/new-model');
        await p.fill('.order input', 'Tips');
        await p.fill('.order textarea', 'A tip.');
        await p.click('.order >> text="Add"');
        await p.waitForSelector('.order', { state: 'detached' });
        let i = await last();
        assert.deepEqual([i.assistant, i.model, i.mode], ['opencode', 'maker/new-model', 'full']);
        // Open it again: everything is there, and can be taken back
        await p.click('text="Edit"');
        assert.equal(await p.inputValue('#jmodel'), 'maker/new-model');
        assert.equal(await p.inputValue('#jmode'), 'full');
        await put('#jassistant', '');
        assert.equal(await p.inputValue('#jmodel'), '');
        await put('#jmode', 'video');
        await p.click('.order >> text="Save"');
        await p.waitForSelector('.order', { state: 'detached' });
        i = await last();
        assert.deepEqual([i.assistant, i.model, i.mode], [undefined, undefined, undefined]);
        assert.deepEqual(errors, []);
      } finally {
        await close();
      }
    },
  );
