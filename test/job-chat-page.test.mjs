// A job in the chat of its video: live, with messages in between, questions, stop and continue
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browser, firefox, hasFirefox } from './helpers.mjs';
import { make } from './work.mjs';
const PLAN = { write: { 'PLAN.md': '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15) } };
for (const [name, start, on, how] of [
  ['chromium', browser, true, {}],
  ['firefox', firefox, hasFirefox(), {}],
  ['phone', browser, true, { width: 390, height: 800, touch: true }],
])
  test('a job in the chat: ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const s = await make({ 'schedule.on': true }, { STUDIO_POLL: '100' });
    s.does('any', {
      on: {
        Plan: [
          { hold: true, steps: ['ls -la'], answer: 'I looked at **everything**.' },
          { run: [['ask', 'tea', 'Should it be green tea?']] },
          PLAN,
        ],
        Script: { wait: 90000 },
        undefined: [{ answer: 'Shorter, noted.' }],
      },
    });
    await s.act('schedule.add', { order: { title: 'Tea', brief: 'All about tea', when: { type: 'now' } } });
    await s.when(() => s.asked('tea').length, 'its start');
    const { p, errors, close } = await start(s.url + '/#jobs', how),
      see = (q, state = 'visible') => p.waitForSelector(q, { state }),
      write = async t => {
        await p.fill('#say textarea', t);
        await p.click('#say .send');
      };
    try {
      // From the row to the work itself
      await p.click('.job h3 a');
      await see('#talk .msg.job >> text=Step 1 of 8: Plan');
      await see('#talk .steps >> text=Ran ls -la');
      await see('.jobbar >> text=A job is making this video: Plan, step 1 of 8');
      assert.equal(await p.textContent('#say .stop'), 'Stop job');
      assert.equal(await p.getAttribute('#say textarea', 'placeholder'), 'Write the next message');
      assert.equal(await p.textContent('#talk .msg.user .who b'), 'Job');
      assert.equal(await p.locator('#talk .edit').count(), 0);
      await p.click('text="What the AI was told"');
      await see('.told pre >> text=/All about tea[^]*THIS STEP: Plan/');
      await p.shot?.('jobchat1-' + name);
      await write('Make it shorter');
      await see('#chat .queue >> text=Make it shorter');
      s.go('tea');
      // Its question is answered here
      await see('#talk .msg.job >> text=needs your answer');
      await see('#talk >> text=Shorter, noted.');
      assert.deepEqual(await p.$$eval('#talk .msg .who b', l => l.map(b => b.textContent.split(' ')[0])), [
        'Job',
        'Claude',
        'You',
        'Claude',
        'Job',
        'Claude',
        'Job',
      ]);
      assert.equal(await p.getAttribute('#say textarea', 'placeholder'), 'Your answer for the job');
      assert.ok(await p.isHidden('#say .stop'));
      await see('.told pre'); // still open
      await p.shot?.('jobchat2-' + name);
      await p.click('#talk .answers >> text="Yes"');
      await see('#talk >> text=Your answer: Yes');
      await see('#talk >> text=Step 2 of 8: Script');
      await p.click('#say .stop');
      await see('.jobbar >> text=The job is stopped.');
      await see('#talk .msg.ai:last-child >> text=Stopped.');
      assert.equal(await p.locator('#talk .answers').count(), 0);
      await p.shot?.('jobchat3-' + name);
      // Free now, as without a job
      await write('What is left?');
      await p.waitForFunction(() => document.querySelectorAll('#talk .msg.user:not(.job)').length === 2);
      await p.waitForFunction(() => /noted/.test(document.querySelector('#talk .msg:last-child').textContent));
      await p.click('text="Continue job"');
      await see('.jobbar >> text=A job is making this video: Script');
      await p.waitForFunction(() => document.querySelectorAll('#talk .working').length === 1);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('the field is open while the job has an assistant, also when the one in Settings cannot work', async () => {
  const s = await make({ 'schedule.on': true, 'assistant.tool': 'opencode' }, { STUDIO_POLL: '100' });
  s.does('any', {
    on: { Plan: [{ hold: true, run: [['ask', 'tea', 'Should it be green tea?']] }, PLAN], Script: { wait: 90000 } },
  });
  await s.act('schedule.add', {
    order: { title: 'Tea', brief: 'All about tea', assistant: 'claude', when: { type: 'now' } },
  });
  await s.when(() => s.asked('tea').length, 'its start');
  const { p, errors, close } = await browser(s.url + '/#jobs');
  try {
    await p.click('.job h3 a');
    await p.waitForSelector('#say .stop >> text="Stop job"');
    await p.waitForSelector('#say textarea:enabled', { timeout: 5000 });
    assert.ok(await p.isHidden('#chat .news >> text=cannot work yet'));
    await p.shot?.('jobfield-open');
    s.go('tea');
    await p.waitForSelector('#talk .msg.job >> text=needs your answer');
    await p.fill('#say textarea', 'Yes, green');
    await p.click('#say .send');
    await p.waitForSelector('#talk >> text=Your answer: Yes, green');
    await p.click('#say .stop');
    // Now it is the turn of the one in Settings
    await p.waitForSelector('#say textarea:disabled');
    await p.waitForSelector('#chat .news >> text=cannot work yet');
    await p.shot?.('jobfield-locked');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('the Jobs page leads to a message that needs the user; a series says what Stop means', async () => {
  const s = await make({ 'schedule.on': true }, { STUDIO_POLL: '100' }),
    videos = ['Alpha', 'Beta'].map(title => ({
      title,
      covers: `Everything about ${title}, with an example. And more.`,
    }));
  s.does('any', {
    on: {
      'Plan of the series': {
        write: { 'plan.json': { thread: 'From the first step to the whole thing, in small steps.', videos } },
      },
      Plan: { ...PLAN, hold: true },
      Script: { wait: 90000 },
      undefined: { answer: 'Which one?' },
    },
  });
  const { id } = await s.act('series.add', {
    order: { title: 'Tea', brief: 'All about tea', count: 2, folder: 'Tea' },
  });
  await s.when(async () => (await s.act('series.get', { id })).phase === 'review', 'the plan');
  await s.act('series.start', { id });
  await s.when(() => s.asked('alpha').length, 'the first video');
  const { p, errors, close } = await browser(s.url + '/#/alpha');
  try {
    if (await p.isHidden('#chat')) await p.click('#toggleterm');
    await p.waitForSelector('#say .stop >> text="Stop series"');
    await p.fill('#say textarea', 'Another one');
    await p.click('#say .send');
    s.go('alpha');
    await p.waitForSelector('.jobbar >> text=The job goes on after your answer here.');
    await p.click('.jobbar >> text="Show in Jobs"');
    await p.click('.needs >> text="Open the chat"');
    await p.waitForSelector('#talk >> text=Which one?');
    await p.goto(s.url + '/#jobs');
    await p.click('.needs >> text="Continue the job now"');
    await s.when(() => s.asked('alpha').some(x => /THIS STEP: Script/.test(x.prompt)), 'the next step');
    await p.goto(s.url + '/#/alpha');
    await p.click('#say .stop');
    await p.waitForSelector('.jobbar >> text="Continue series"');
    assert.equal((await s.act('series.get', { id })).phase, 'stopped');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
