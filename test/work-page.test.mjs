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
      const t = x => p.locator('#workcards li', { hasText: n(x) });
      await t('one').getByText('AI is working, under 1 min').waitFor();
      await t('two').getByText('Needs your answer').waitFor();
      await t('three')
        .getByText(/Paused until/)
        .waitFor();
      assert.match(await t('three').locator('.about').getAttribute('title'), /connection was lost/);
      assert.doesNotMatch(await p.textContent('#tasks'), /Improve the pictures|Shall I add|review one/, 'no messages');
      await p.shot?.('work-' + k);
      // Cards of one height, each filled by its picture
      const [tops, gaps] = await p.$$eval('#workcards li', l => [
        l.map(e => Math.round(e.getBoundingClientRect().top)),
        l.map(e => Math.round(e.clientWidth - e.querySelector('.cover').getBoundingClientRect().width)),
      ]);
      assert.equal(new Set(tops).size, 1, 'not in one row: ' + tops);
      assert.ok(
        gaps.every(g => Math.abs(g) <= 1),
        'beside the picture: ' + gaps,
      );
      // The focus stays while the page looks for news
      await t('one').getByRole('button', { name: 'Stop' }).focus();
      await sleep(2000);
      assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Stop');
      await p.keyboard.press('Enter');
      await t('one').getByText('Stopped', { exact: true }).waitFor();
      await t('one').getByRole('button', { name: 'Continue' }).click();
      await t('one')
        .getByText(/AI is working/)
        .waitFor();
      // A question is answered in the chat
      await t('two').locator('a').click();
      await p.locator('#chat .msg.ai').getByText('Shall I add titles?').waitFor();
      await p.locator('#chat .answers').getByRole('button', { name: 'Yes' }).click();
      await s.until(n('two'), 'working');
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
      const card2 = async x => (await s.act('work.list')).cards.find(c => c.project === n(x));
      await s.when(async () => !(await card2('one')), 'its card is gone after opening');
      // In the project itself with the AI closed, a message says it
      await p.evaluate(() =>
        document.querySelector('#work').classList.contains('noside')
          ? 0
          : document.querySelector('#toggleterm').click(),
      );
      await s.ask(n('one'), { wait: 5500 }, 'Again');
      await p.locator('#toast', { hasText: `"${n('one')}" is finished.` }).waitFor();
      await p.locator('#toast button').click();
      await p.locator('#chat .msg.ai').nth(1).waitFor();
      await s.when(async () => !(await card2('one')), 'seen');
      // The paused task in its chat
      s.does(n('three'), { error: "You've hit your limit" });
      await p.goto(s.url + '/#tasks');
      await t('three').locator('a').click();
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
      // Looking at the page does not clear it
      await p.goto(s.url + '/#tasks');
      await t('two').getByText('Finished').waitFor();
      await sleep(3500);
      assert.ok(await t('two').isVisible());
      await p.getByRole('button', { name: 'Clear finished' }).click();
      await p.getByText('Nothing is going on.').waitFor();
      assert.ok(await p.locator('#nav .count').isHidden());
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
    await p.locator('#workcards li', { hasText: 'tel' }).locator('a').click();
    await p.locator('#chat .msg.ai').getByText('Finished with tel.').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
