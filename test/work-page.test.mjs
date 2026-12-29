// The Work page, the marks and messages on the other pages, and a task that waits in its chat
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { browser, firefox, hasFirefox, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make();
afterEach(() => s.rest());
for (const [name, start, on] of [
  ['Chromium', browser, true],
  ['Firefox', firefox, hasFirefox()],
])
  test(`the page in ${name}`, { skip: !on && 'Firefox is not installed' }, async () => {
    const k = name[0].toLowerCase(),
      n = x => `${k}-${x}`;
    await s.act('work.seen');
    await s.ask(n('one'), { hold: true, steps: ['node video.mjs review one'] }, 'Improve the pictures');
    await s.ask(n('two'), [{ answer: 'It is ready. Shall I add titles?' }, { hold: true }], 'Check it');
    await s.ask(n('three'), { error: 'fetch failed' }, 'Write the script');
    await s.until(n('two'), 'asked');
    await s.until(n('three'), 'paused');
    const { p, errors, close } = await start(s.url + '/');
    try {
      const card = x => p.locator(`#cards li[data-name="${n(x)}"] .mark`);
      await card('one').filter({ hasText: 'AI is working' }).waitFor();
      await card('two').filter({ hasText: 'Needs you' }).waitFor();
      assert.equal(await p.textContent('#nav .count'), '1');
      await p.click('#nav [data-page=tasks]');
      const t = x => p.locator('#tasks .task', { hasText: n(x) });
      await t('one').getByText('Ran node video.mjs review one').first().waitFor();
      assert.match(await t('one').textContent(), /Improve the pictures/);
      assert.match(await t('two').textContent(), /Shall I add titles\?/);
      assert.ok(await t('two').getByRole('button', { name: 'Yes' }).isVisible());
      // What is being written stays when the list changes
      await t('two').locator('textarea').fill('Yes, but small ones');
      await sleep(2200);
      assert.equal(await t('two').locator('textarea').inputValue(), 'Yes, but small ones');
      await p.shot?.('work-' + k);
      await t('two').locator('textarea').press('Enter');
      await s.until(n('two'), 'working');
      assert.equal(
        s.asked(n('two')).length <= 2 && (await s.act('assistant.history', { project: n('two') })).messages.at(-2).text,
        'Yes, but small ones',
      );
      await p.waitForFunction(() => document.querySelector('#nav .count').hidden);
      // A message on another page when one is finished
      await p.goto(s.url + '/#settings');
      await sleep(4500);
      s.go(n('one'));
      await p.locator('#toast', { hasText: `"${n('one')}" is finished.` }).waitFor();
      await p.locator('#toast button').click();
      await p.waitForFunction(x => document.querySelector('#title').textContent === x, n('one'));
      await p
        .locator('#chat .msg.ai')
        .getByText(`Finished with ${n('one')}.`)
        .waitFor();
      await s.when(async () => (await s.act('work.list')).count === 0, 'seen in the chat');
      // The paused task in its chat
      s.does(n('three'), { error: "You've hit your limit" });
      await p.goto(s.url + '/#tasks');
      await t('three').getByRole('link', { name: 'Open' }).click();
      await p
        .locator('#chat .msg.ai .note')
        .getByText(/goes on by itself at/)
        .waitFor();
      assert.ok(await p.locator('#say').getByRole('button', { name: 'Stop' }).isVisible());
      s.does(n('three'), {});
      await s.when(async () => ['paused', 'done'].includes(await s.state(n('three'))), 'a pause');
      if ((await s.state(n('three'))) === 'paused')
        await p.locator('#chat').getByRole('button', { name: 'Continue now' }).click();
      await s.until(n('three'), 'done');
      s.go(n('two'));
      await s.until(n('two'), 'done');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('notifications of the browser, allowed and refused; a phone', async () => {
  const { p, errors, close } = await browser(s.url + '/#tasks', { touch: true });
  try {
    await p.addInitScript(() => {
      if (window !== top) return;
      window.sent = [];
      window.Notification = class {
        static permission = localStorage.np || 'default';
        static async requestPermission() {
          return (Notification.permission = localStorage.np = localStorage.want);
        }
        constructor(t, o) {
          sent.push(o.body);
        }
        close() {}
      };
      document.hasFocus = () => false;
    });
    await p.evaluate(() => (localStorage.want = 'denied'));
    await p.reload();
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.locator('#toast', { hasText: 'does not allow' }).waitFor();
    await p.evaluate(() => {
      localStorage.want = 'granted';
      localStorage.np = 'default';
    });
    await p.reload();
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByRole('button', { name: 'Notifications are on' }).waitFor();
    await s.ask('tel', { wait: 2500 });
    await p.waitForFunction(() => sent.includes('"tel" is finished.'));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await p.shot('work-phone');
    await p.locator('#tasks .task', { hasText: 'tel' }).getByRole('link', { name: 'Open' }).click();
    await p.locator('#chat .msg.ai').getByText('Finished with tel.').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
