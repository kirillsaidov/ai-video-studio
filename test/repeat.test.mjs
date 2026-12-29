// When planned videos are made: every kind of rule, ends of months, leap years, clock changes, wrong rules, the editor in both browsers.
process.env.TZ = 'Europe/Berlin';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, firefox, hasFirefox, sleep } from './helpers.mjs';
import * as Dates from '../engine/dates.mjs';
import { nextTime, following, clean, words, preview } from '../engine/repeat.mjs';
const at = (...x) => new Date(...x).getTime(),
  show = t => new Date(t).toLocaleString('sv').slice(0, 16),
  list = (w, from, n = 5) => following(clean(w), n, from).map(show),
  J = at(2027, 0, 4, 10, 0);
test('rules and their next times', () => {
  const R = (times, x) => ({ type: 'repeat', times, ...x });
  assert.deepEqual(list({ type: 'daily', time: '09:00' }, J, 2), ['2027-01-05 09:00', '2027-01-06 09:00']);
  assert.deepEqual(list({ type: 'weekly', day: 1, time: '09:00' }, J, 2), ['2027-01-11 09:00', '2027-01-18 09:00']);
  assert.deepEqual(list(R(['18:00', '09:00'], { weekdays: [1, 4] }), J, 4), [
    '2027-01-04 18:00',
    '2027-01-07 09:00',
    '2027-01-07 18:00',
    '2027-01-11 09:00',
  ]);
  assert.deepEqual(list(R(['09:00'], { days: [31] }), J, 4), [
    '2027-01-31 09:00',
    '2027-03-31 09:00',
    '2027-05-31 09:00',
    '2027-07-31 09:00',
  ]);
  assert.deepEqual(list(R(['09:00'], { days: ['last'] }), J, 3), [
    '2027-01-31 09:00',
    '2027-02-28 09:00',
    '2027-03-31 09:00',
  ]);
  assert.deepEqual(list(R(['09:00'], { days: ['last'], months: [2] }), J, 2), ['2027-02-28 09:00', '2028-02-29 09:00']);
  assert.deepEqual(list(R(['09:00'], { days: [29], months: [2] }), J, 2), ['2028-02-29 09:00', '2032-02-29 09:00']);
  assert.deepEqual(list(R(['09:00'], { days: [29], months: [2] }), at(2096, 2, 1), 1), ['2104-02-29 09:00']);
  assert.deepEqual(list({ type: 'hours', every: 6, from: '09:00' }, J, 4), [
    '2027-01-04 15:00',
    '2027-01-04 21:00',
    '2027-01-05 03:00',
    '2027-01-05 09:00',
  ]);
  assert.deepEqual(list(R(['09:00'], { until: '2027-01-06' }), J), ['2027-01-05 09:00', '2027-01-06 09:00']);
  assert.equal(list(R(['09:00'], { count: 3 }), J).length, 3);
  assert.equal(nextTime(clean(R(['09:00'], { count: 3 })), J, 3), null);
});
test('cron lines', () => {
  const c = (cron, n = 3) => list({ type: 'cron', cron }, J, n);
  assert.deepEqual(c('0 9 * * 1-5'), ['2027-01-05 09:00', '2027-01-06 09:00', '2027-01-07 09:00']);
  assert.deepEqual(c('30 */8 * * *'), ['2027-01-04 16:30', '2027-01-05 00:30', '2027-01-05 08:30']);
  assert.deepEqual(c('0 9 13 * fri'), ['2027-01-08 09:00', '2027-01-13 09:00', '2027-01-15 09:00']);
  assert.deepEqual(c('0 9 * * 7', 1), ['2027-01-10 09:00']);
  assert.deepEqual(c('0 9 * * 5-7'), ['2027-01-08 09:00', '2027-01-09 09:00', '2027-01-10 09:00']);
  assert.deepEqual(c('0 9 L * *', 2), ['2027-01-31 09:00', '2027-02-28 09:00']);
  assert.deepEqual(c('0 0 1 jan,JUL *', 2), ['2027-07-01 00:00', '2028-01-01 00:00']);
  for (const x of [
    '',
    '* * * * *',
    '0,30 9 * * *',
    '0 24 * * *',
    '60 9 * * *',
    '0 9 0 * *',
    '0 9 * 13 *',
    '0 9 * * 8',
    '0 9 5-1 * *',
    '0 9 */0 * *',
    '0 9 * * mo',
    '0 9 * * * *',
    'a b c d e',
    '0 9 1--2 * *',
  ])
    assert.throws(() => clean({ type: 'cron', cron: x }), undefined, x);
  assert.throws(() => preview({ type: 'cron', cron: '0 9 30 2 *' }), /never/);
});
test('clock changes: never twice, never left out', () => {
  const w = { type: 'repeat', times: ['02:30'] };
  assert.deepEqual(list(w, at(2027, 2, 27, 12), 3), ['2027-03-28 03:30', '2027-03-29 02:30', '2027-03-30 02:30']);
  assert.deepEqual(list(w, at(2027, 9, 30, 12), 3), ['2027-10-31 02:30', '2027-11-01 02:30', '2027-11-02 02:30']);
  for (const from of [at(2027, 2, 27, 20), at(2027, 9, 30, 20)]) {
    const l = following(clean({ type: 'hours', every: 1 }), 30, from);
    for (let i = 1; i < l.length; i++) assert.ok(l[i] - l[i - 1] > 0 && l[i] - l[i - 1] <= 2 * 36e5);
  }
});
test('in words, and wrong rules', () => {
  const w = x => words(clean(x));
  assert.equal(
    w({ type: 'repeat', times: ['09:00'], weekdays: [1, 2, 3, 4, 5] }),
    'Every weekday, Monday to Friday at 09:00',
  );
  assert.equal(
    w({ type: 'repeat', times: ['09:00', '18:00'], weekdays: [0, 4] }),
    'Every Thursday and Sunday at 09:00 and 18:00',
  );
  assert.equal(
    w({ type: 'repeat', times: ['09:00'], days: [1, 15, 'last'], months: [1, 6] }),
    'On day 1 and 15 and the last day of January and June at 09:00',
  );
  assert.equal(
    w({ type: 'hours', every: 6, from: '06:00', count: 4 }),
    'Every 6 hours, starting at 06:00, 4 videos in all',
  );
  assert.match(
    w({ type: 'repeat', times: ['09:00'], days: [31], until: '2027-12-31' }),
    /until 31\/12\/2027\. Months without day 31 are left out/,
  );
  assert.match(w({ type: 'cron', cron: '0 9 13 * 5' }), /On day 13 of every month and also every Friday at 09:00/);
  for (const x of [
    null,
    {},
    { type: 'yearly' },
    { type: 'repeat', times: [] },
    { type: 'repeat', times: ['9'] },
    { type: 'repeat', times: ['09:00', '09:30'] },
    { type: 'repeat', times: ['23:30', '00:00'] },
    { type: 'repeat', times: ['09:00'], days: [32] },
    { type: 'repeat', times: ['09:00'], weekdays: [1], days: [1] },
    { type: 'hours', every: 5 },
    { type: 'daily', time: '25:00' },
    { type: 'repeat', times: ['09:00'], until: '2027-02-30' },
    { type: 'repeat', times: ['09:00'], count: -1 },
  ])
    assert.throws(() => clean(x), undefined, JSON.stringify(x));
});
test('a rule in a zone of its own, whatever the clock of the studio', () => {
  const w = zone => clean({ type: 'repeat', times: ['09:00'], weekdays: [1], zone }),
    z = (zone, from, n = 3) => following(w(zone), n, from).map(t => new Date(t).toISOString().slice(0, 16));
  assert.deepEqual(z('Asia/Almaty', J, 2), ['2027-01-11T04:00', '2027-01-18T04:00']);
  // nine o'clock stays nine o'clock when the clocks change
  assert.deepEqual(z('America/New_York', Date.UTC(2027, 2, 1, 20), 2), ['2027-03-08T14:00', '2027-03-15T13:00']);
  assert.deepEqual(
    z('Europe/Berlin', J),
    following(w(), 3, J).map(t => new Date(t).toISOString().slice(0, 16)),
  );
  // Sunday evening here is Monday morning there
  assert.deepEqual(z('Pacific/Auckland', Date.UTC(2027, 0, 9, 12), 1), ['2027-01-10T20:00']);
  assert.equal(clean({ type: 'once', at: '2027-01-05T09:00' }, 'Asia/Almaty').at, '2027-01-05T04:00:00.000Z');
  assert.equal(clean({ type: 'once', at: '2027-01-05T09:00Z' }, 'Asia/Almaty').at, '2027-01-05T09:00:00.000Z');
  assert.throws(() => clean({ type: 'daily', time: '09:00', zone: 'Mars/Base' }), /time zone/);
  assert.equal(preview({ type: 'daily', time: '09:00' }, 'Asia/Almaty').times[0].slice(-5), '09:00');
  const t = Date.UTC(2026, 11, 29, 9, 5);
  assert.deepEqual(
    [Dates.day(t, 'Asia/Almaty'), Dates.moment(t, 'Asia/Almaty'), Dates.time(Date.UTC(2026, 0, 1), 'UTC')],
    ['29/12/2026', '29/12/2026 14:05', '00:00'],
  );
});
const s = await studio({ env: { STUDIO_TICK: '100000' } });
after(() => s.close());
fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify({ 'schedule.on': true }));
test('orders: count, uploaded files, old orders', async () => {
  const add = x => s.api('do/schedule.add', { order: { title: 'Clips', brief: 'A test.', ...x } }),
    up = await (
      await fetch(s.url + '/api/schedule/files?name=' + encodeURIComponent('../my clip.mp4'), {
        method: 'POST',
        headers: { origin: s.url },
        body: 'abc',
      })
    ).json();
  assert.match(up.file || up.error, /^upload:[a-f0-9]{12}\/my clip\.mp4$/);
  const a = await add({ kind: 'footage', footage: [up.file], when: { type: 'repeat', times: ['09:00'], count: 2 } });
  assert.ok(a.next > Date.now(), JSON.stringify(a));
  for (const f of [
    'upload:../x',
    'upload:aaaaaaaaaaaa/../../settings.json',
    'upload:' + 'a'.repeat(12) + '/x.mp4',
    '/etc/passwd',
  ])
    assert.match((await add({ kind: 'footage', footage: [f] })).error || '', /./, f);
  assert.match(
    (
      await (
        await fetch(s.url + '/api/schedule/files?name=a.exe', {
          method: 'POST',
          headers: { origin: s.url },
          body: 'abc',
        })
      ).json()
    ).error,
    /Only videos/,
  );
  process.env.DATA_DIR = s.env.DATA_DIR;
  const f = s.dir + '/data/schedule.json',
    R = await import('../engine/runner.mjs'),
    turn = async () => {
      const l = JSON.parse(fs.readFileSync(f));
      l.find(i => i.id === a.id).next = Date.now() - 1000;
      fs.writeFileSync(f, JSON.stringify(l));
      await R.due();
      return JSON.parse(fs.readFileSync(f)).find(i => i.id === a.id);
    };
  let i = await turn();
  assert.equal(i.made, 1);
  assert.ok(i.next > Date.now());
  await R.runNow(a.id);
  await R.due();
  assert.equal(R.items().find(x => x.id === a.id).made, 1, 'started by hand is not counted');
  assert.match(
    (await s.api('do/schedule.edit', { id: a.id, order: { when: { type: 'repeat', times: ['09:00'], count: 1 } } }))
      .error,
    /already made 1/,
  );
  i = await turn();
  assert.equal(i, undefined, 'an order that is finished leaves the plan');
  const l = JSON.parse(fs.readFileSync(f));
  l.push({
    id: 'old00001',
    title: 'Old',
    brief: 'x',
    kind: 'script',
    format: 'wide',
    options: {},
    when: { type: 'weekly', day: 1, time: '09:00' },
    created: 1,
    next: Date.now() + 1e7,
  });
  fs.writeFileSync(f, JSON.stringify(l));
  assert.equal(
    (await s.api('do/schedule.list', {})).planned.find(i => i.id === 'old00001').words,
    'Every Monday at 09:00',
  );
});
for (const [name, open] of [
  ['chromium', browser],
  ['firefox', firefox],
])
  test('the editor in ' + name, { skip: name === 'firefox' && !hasFirefox() && 'no Firefox' }, async () => {
    const { p, errors, close } = await open(s.url + '/#jobs');
    try {
      await p.route('**/api/schedule', async r => {
        const x = await r.fetch();
        r.fulfill({ response: x, json: { ...(await x.json()), footage: false } });
      });
      await p.reload();
      await p.click('text=New job');
      await p.click('[data-kind=again]');
      await p.selectOption('.order label:has-text("Made from") select', 'footage', { force: true });
      assert.ok(await p.isVisible('text=No footage folder is set'));
      await p.unroute('**/api/schedule');
      await p.reload();
      await p.click('text=New job');
      await p.click('[data-kind=again]');
      await p.fill('.order input', 'Tips ' + name);
      await p.fill('.order textarea', 'Short tips.');
      const pick = (label, v) => p.selectOption(`.order label:has-text("${label}") select`, v, { force: true });
      assert.deepEqual(await p.$$eval('.order label.field select', l => [...l[0].options].map(o => o.value)), [
        'script',
        'footage',
        'files',
      ]);
      await pick('Made from', 'footage');
      assert.ok(await p.isVisible('.order label:has-text("footage folder") textarea'));
      await pick('Made from', 'files');
      await p.setInputFiles('.order input[type=file]', {
        name: 'a.mp4',
        mimeType: 'video/mp4',
        buffer: Buffer.from('abc'),
      });
      await p.waitForSelector('.sent li');
      await pick('Made from', 'script');
      await p.waitForSelector('.says >> text=Every day at 09:00');
      assert.equal(await p.$$eval('.nexts li', l => l.length), 5);
      await p.click('.seg >> text=Days of the week');
      await p.click('.toggles [aria-label=Thursday]');
      await p.click('text=Add a time');
      await p.waitForSelector('.says >> text=Every Monday and Thursday at 09:00 and 12:00');
      await p.shot?.('repeat-week-' + name);
      await p.click('.seg >> text=Days of the month');
      await p.click('[aria-label="Last day of the month"]');
      await p.click('.toggles [aria-label=June]');
      await p.waitForSelector('.says >> text=On day 1 and the last day of June at 09:00 and 12:00');
      await p.selectOption('.repeat select[aria-label=Ends]', 'count', { force: true });
      await p.waitForSelector('.says >> text=10 videos in all');
      await p.shot?.('repeat-month-' + name);
      await p.click('.seg >> text=Cron line');
      await p.fill('.repeat .mono', '0 9 * *');
      await p.waitForSelector('.says.bad >> text=five parts');
      await p.fill('.repeat .mono', '0 7 * * mon');
      await p.waitForSelector('.says >> text=Every Monday at 07:00');
      await p.click('.order >> text="Add"');
      await p.waitForSelector(`.run:has-text("Tips ${name}") >> text=Every Monday at 07:00, 10 videos in all`);
      await p.click(`.run:has-text("Tips ${name}") .arrow`);
      await p.click(`.run:has-text("Tips ${name}") >> text="Edit"`);
      assert.equal(await p.inputValue('.repeat .mono'), '0 7 * * mon');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('dates and time zones on the page: 24 hours, dd/mm/yyyy, and the zone of the browser', async () => {
  // The studio runs in Berlin, the person sits in Almaty with an American browser
  const { p, errors, close } = await browser(s.url + '/#jobs', { zone: 'Asia/Almaty' }),
    file = s.dir + '/data/schedule.json',
    all = () => JSON.parse(fs.readFileSync(file));
  try {
    await p.click('text=New job');
    await p.click('[data-kind=again]');
    await p.fill('.order input', 'Zone');
    await p.fill('.order textarea', 'Short tips.');
    await p.waitForSelector('.says >> text=Time zone: Asia/Almaty');
    assert.match(await p.textContent('.nexts li'), /^\w{3} \d\d\/\d\d\/\d{4} 09:00$/);
    await p.click('.order >> text="Add"');
    await p.waitForSelector('.run:has-text("Zone")');
    const o = all().find(i => i.title === 'Zone');
    assert.equal(o.when.zone, 'Asia/Almaty');
    assert.equal(new Date(o.next).toISOString().slice(11, 16), '04:00');
    assert.match(await p.textContent('.run:has-text("Zone")'), /\d\d\/\d\d\/\d{4} 09:00/);
    // An assistant or a command that names no zone means the clock of the person
    const x = await s.api('do/schedule.add', {
      order: { title: 'Said', brief: 'A test.', when: { type: 'daily', time: '09:00' } },
    });
    assert.equal(x.when.zone, 'Asia/Almaty');
    // An order from before: it follows the studio until the person changes that
    fs.writeFileSync(
      file,
      JSON.stringify(
        all().map(i => (i.id === o.id ? { ...i, when: { type: 'repeat', times: ['09:00'] }, title: 'Older' } : i)),
      ),
    );
    await p.reload();
    await p.click('.run:has-text("Older") .arrow');
    await p.click('.run:has-text("Older") >> text="Edit"');
    await p.waitForSelector('.says >> text=This rule follows the time zone Europe/Berlin');
    assert.match(await p.textContent('.nexts li'), / 1[23]:00$/);
    await p.click('text=Use my time zone');
    await p.waitForSelector('.says >> text=Time zone: Asia/Almaty');
    assert.match(await p.textContent('.nexts li'), / 09:00$/);
    await p.selectOption('#when', 'once', { force: true });
    await p.click('.order input[type=datetime-local] ~ .pickbtn');
    await p.waitForSelector('.moment');
    await p.shot('calendar');
    await p.locator('.moment .days button:not([disabled])').last().click();
    assert.match(
      await p.locator('.order input[type=datetime-local] ~ .pickbtn').first().textContent(),
      /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/,
    );
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
