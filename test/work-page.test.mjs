// The Work page: what goes on and what was not read yet, in rows; messages on the other pages
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { browser, firefox, hasFirefox, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make();
afterEach(() => s.rest());
const BOTH = [
    ['Chromium', browser, true],
    ['Firefox', firefox, hasFirefox()],
  ],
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
    ),
  row = (p, n) => p.locator('#worklist li', { hasText: n }),
  chat = (p, text) => p.locator('#chat .msg.ai').getByText(text).waitFor();
for (const [name, start, on] of BOTH)
  test(`rows, reading and marking in ${name}`, { skip: !on && 'Firefox is not installed' }, async () => {
    const k = name[0].toLowerCase(),
      n = x => `${k}-${x}`,
      card = async x => (await s.act('work.list')).cards.find(c => c.project === n(x));
    await s.act('work.seen');
    await s.ask(n('one'), { hold: true, steps: ['node video.mjs review one'] }, 'Improve the pictures');
    await s.ask(n('two'), [{ answer: 'It is ready. Shall I add titles?' }, { hold: true }], 'Check it');
    await s.ask(n('three'), { error: "You've hit your limit", reset: 3e5 }, 'Write the script');
    await s.until(n('two'), 'asked');
    await s.until(n('three'), 'paused');
    const { p, errors, close } = await start(s.url + '/', { side: true });
    try {
      await p.waitForSelector('#cards li a');
      // Three rows: one is being worked on, one is paused, one is unread
      const sign = (x = '#nav .count') =>
        p.$eval(x, e => [e.hidden, e.textContent, e.classList.contains('new'), e.classList.contains('busy'), e.title]);
      await p.waitForFunction(() => document.querySelector('#nav .count').textContent === '3');
      assert.deepEqual(await sign(), [false, '3', true, true, '1 in progress, 1 waiting, 1 not read yet']);
      const turns = () => p.$eval('#nav .count', e => getComputedStyle(e, '::before').animationName);
      assert.equal(await turns(), 'turn');
      await p.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await turns(), 'none');
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      assert.doesNotMatch(
        await p.textContent('#home'),
        /AI is working|Needs|New reply/,
        'videos are only for browsing',
      );
      await p.click('#nav [data-page=tasks]');
      const t = x => row(p, n(x));
      await t('two').getByText('New reply').waitFor();
      await t('one').getByText('AI is working, under 1 min').waitFor();
      await t('three')
        .getByText(/Paused until/)
        .waitFor();
      assert.match(await t('three').locator('.about').getAttribute('title'), /usage limit/);
      assert.doesNotMatch(await p.textContent('#tasks'), /Improve the pictures|Shall I add|review one/, 'no messages');
      await p.shot?.('work-' + k);
      const l = await boxes(p, '#worklist');
      for (const [i, b] of l.entries()) {
        assert.ok(b.li.h < 72, 'a narrow row: ' + b.li.h);
        assert.equal(Math.round(b.pic.w), 72);
        assert.ok(b.name.x > b.pic.x + b.pic.w, 'the name is beside the picture');
        assert.ok(b.about.x === b.name.x && b.about.y > b.name.y, 'the status is below the name');
        if (i) assert.ok(b.li.y >= l[i - 1].li.y + l[i - 1].li.h - 1, 'one below the other');
      }
      // The focus stays while the page looks for news
      await t('one').getByRole('button', { name: 'Stop' }).focus();
      await sleep(2000);
      assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Stop');
      await p.keyboard.press('Enter');
      await t('one').waitFor({ state: 'detached' });
      // Marked as read
      await t('two').getByRole('button', { name: 'as read' }).click();
      await t('two').waitFor({ state: 'detached' });
      await p.waitForFunction(() => document.querySelector('#nav .count').textContent === '1');
      assert.deepEqual(await sign(), [false, '1', false, false, '1 waiting']);
      // A reply that comes while its chat is open is read; the user is told nothing
      await p.goto(s.url + '/#/' + n('one'));
      await p.waitForSelector('#chat .msg.ai');
      s.does(n('one'), { answer: 'Hello. What shall I do?', wait: 300 });
      await p.fill('#say textarea', 'hi');
      await p.press('#say textarea', 'Enter');
      await chat(p, 'What shall I do?');
      await s.when(async () => !(await card('one')), 'read in the chat');
      await sleep(4500);
      assert.equal(await p.locator('#toast', { hasText: 'New reply' }).count(), 0);
      await p.click('#back');
      await p.waitForSelector('#cards li a');
      assert.deepEqual((await sign()).slice(1, 4), ['1', false, false]);
      // One that comes on another page is new, and is read by opening it
      await s.ask(n('one'), { wait: 300 }, 'Again');
      await p.locator('#toast', { hasText: `New reply in "${n('one')}".` }).waitFor();
      assert.deepEqual((await sign()).slice(1, 4), ['2', true, false]);
      await p.locator('#toast button').click();
      await chat(p, `Finished with ${n('one')}.`);
      await s.when(async () => !(await card('one')), 'read after opening');
      // In the project itself with the AI closed: a message, and a dot until it is opened
      await p.click('#toggleterm');
      await s.ask(n('one'), { wait: 300, answer: 'The third answer.' }, 'Once more');
      await p.waitForSelector('#toggleterm.hasnews');
      assert.ok((await card('one')).unread);
      await p.click('#toggleterm');
      await chat(p, 'The third answer.');
      await p.waitForSelector('#toggleterm:not(.hasnews)');
      await s.when(async () => !(await card('one')), 'read with the panel open');
      // Right after sending: nothing on top for the open project itself, and at once in the menu
      s.does(n('one'), { hold: true });
      await p.fill('#say textarea', 'Something long');
      await p.press('#say textarea', 'Enter');
      await p.waitForSelector('#chat .working');
      assert.doesNotMatch(await p.getAttribute('#towork', 'title'), /in progress/);
      await p.click('#back');
      await p.waitForSelector('#nav .count.busy', { timeout: 1500 });
      assert.deepEqual((await sign()).slice(1, 4), ['2', false, true]);
      await p.goto(s.url + '/#/' + n('two'));
      await p.waitForSelector('#towork.busy');
      assert.deepEqual((await sign('#towork')).slice(1), [
        'Work 2',
        false,
        true,
        '1 in progress, 1 waiting in other projects',
      ]);
      s.go(n('one'));
      await p.waitForSelector('#towork.new');
      await p.goto(s.url + '/#/' + n('one'));
      await s.when(async () => !(await card('one')), 'read');
      // Beside a terminal, the chat is not on the screen
      await p.click('.tabs [data-kind=shell]');
      await s.ask(n('one'), { wait: 300, answer: 'The fourth answer.' }, 'And again');
      await p.waitForSelector('.tabs [data-kind=chat].hasnews');
      assert.ok((await card('one')).unread);
      await p.click('.tabs [data-kind=chat]');
      await s.when(async () => !(await card('one')), 'read in its tab');
      // The paused task in its chat
      await p.goto(s.url + '/#tasks');
      s.does(n('three'), {});
      await s.when(async () => ['paused', 'done'].includes(await s.state(n('three'))), 'a pause');
      if ((await s.state(n('three'))) === 'paused') await s.act('assistant.continue', { project: n('three') });
      await s.until(n('three'), 'done');
      await s.ask(n('two'), {}, 'Go');
      await s.until(n('two'), 'done');
      // Looking at the page does not mark anything
      await t('two').getByText('New reply').waitFor();
      await t('three').getByText('New reply').waitFor();
      await sleep(2500);
      assert.equal(await p.locator('#worklist li').count(), 2);
      await p.getByRole('button', { name: 'Mark all as read' }).click();
      await p.getByText('Nothing is going on.').waitFor();
      await p.waitForFunction(() => document.querySelector('#nav .count').hidden);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('notifications of the browser, allowed and refused; a phone', async () => {
  await s.act('work.seen');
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
    await p.waitForFunction(() => sent.includes('New reply in "tel".'));
    await row(p, 'tel').getByText('New reply').waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await p.shot('work-phone');
    await row(p, 'tel').locator('a').click();
    await chat(p, 'Finished with tel.');
    await s.when(async () => !(await s.act('work.list')).cards.some(c => c.project === 'tel'), 'read');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
