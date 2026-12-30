// A separate reviewer: a conversation of its own that cannot change the video. The author corrects once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'child_process';
import { ROOT, browser } from './helpers.mjs';
import { make } from './work.mjs';
import { stagesOf } from '../engine/runner.mjs';
const SCRIPT = '# X\n\n## 1. Start\n' + 'This calm sentence has enough words to take a few seconds. '.repeat(3) + '\n',
  FAULT = { problem: 'Says that water boils at 90', change: 'It boils at 100 degrees' },
  finds = (...findings) => ({ write: { 'notes/review.json': { findings } } }),
  ON = {
    'Plan of the series': {
      write: {
        'plan.json': {
          thread: 'From the first step to the whole thing, one after another, in small steps.',
          videos: ['Alpha', 'Beta'].map(title => ({
            title,
            covers: `Everything about ${title}, with an example at home.`,
          })),
        },
      },
    },
    Plan: { write: { 'PLAN.md': '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15) } },
    Script: { write: { 'SCRIPT.md': SCRIPT } },
    Pictures: { write: { 'scenes.js': "scene(c=>{P.title(c,{text:'Start'})});\n" } },
    'Title, text and thumbnail': {
      write: { 'publish.json': { title: 'Short test', description: 'A test.', tags: ['test'] } },
    },
    'Notes for the series': {
      write: { 'notes/series.json': { covered: ['Water'], terms: [], examples: [], next: [] } },
    },
    'Final check': {
      write: {
        'notes/series-check.json': { findings: [] },
        'notes/report.md': 'The videos hold together, look once more.',
      },
    },
  },
  studio = async on => {
    const s = await make({ 'schedule.on': true }, { STUDIO_POLL: '100' });
    s.does('any', { on: { ...ON, ...on } });
    s.steps = n => s.asked(n).map(x => /THIS STEP: (.*)/.exec(x.prompt)?.[1]);
    return s;
  };
test('one video: its own conversation, only its list, and one correction', async () => {
  const s = await studio({
    Review: [{ write: { 'notes/review.json': '{}' } }, finds(FAULT)],
    Pictures: { wait: 90000 },
  });
  await s.act('schedule.add', {
    order: { title: 'Tea', brief: 'All about TEALEAVES', when: { type: 'now' }, review: true, mode: 'full' },
  });
  await s.when(() => s.steps('tea').includes('Pictures'), 'the pictures', 30000);
  assert.deepEqual(s.steps('tea'), ['Plan', 'Script', 'Review', 'Review', 'Corrections', 'Pictures']);
  const l = s.asked('tea');
  assert.deepEqual(
    l.map(x => x.session),
    [undefined, 'session-tea', undefined, 'session-tea', 'session-tea', 'session-tea'],
  );
  // It knows the order and not how the video was made
  assert.match(l[2].prompt, /reviewing a video that another AI is making[^]*TEALEAVES/);
  assert.doesNotMatch(l[2].prompt, /video\.mjs ask|went on without you/);
  assert.match(l[3].prompt, /needs "findings"/);
  // Whatever the job may do, the reviewer writes one file and runs only what looks
  assert.deepEqual([l[1].mode, l[2].mode, l[4].mode], ['bypassPermissions', 'dontAsk', 'bypassPermissions']);
  const ok = l[2].args.join('\n');
  assert.match(ok, /Write\(.*notes\/review\.json\)/);
  assert.doesNotMatch(ok, /video\.mjs \*\)|tea\/\*\*\)\nWrite|Write\([^)]*\*\*/);
  assert.match(l[4].prompt, /boils at 90\n {3}Change: It boils at 100/);
  const { messages: m } = await s.act('assistant.history', { project: 'tea' });
  assert.deepEqual([m[5].job.apart, m[3].job.apart], [true, undefined]);
  assert.match(m[8].text, /Corrections\n\nThe review found:\n1\. Says that water boils at 90/);
  assert.equal(m[8].text.match(/Step (\d+) of (\d+)/)[0], 'Step 4 of 10');
});
test('another assistant in the middle of the review begins a conversation of its own', async () => {
  const s = await studio({ Review: [{ hold: true, write: { 'notes/review.json': '{}' } }, finds()] });
  await s.act('keys.set', { name: 'openrouter', key: 'sk-or-test' });
  await s.act('settings.set', { name: 'limits.amount', value: 5 });
  await s.act('schedule.add', {
    order: { title: 'Tea', brief: 'All about TEALEAVES', when: { type: 'now' }, review: true },
  });
  await s.when(() => s.steps('tea').includes('Review'), 'the review', 30000);
  const { id } = (await s.act('schedule.list')).runs[0];
  await s.act('schedule.choose', { id, assistant: 'opencode', model: 'x/y' });
  s.go('tea');
  await s.when(() => s.asked('tea').some(x => x.tool === 'opencode'), 'the other one', 30000);
  const x = s.asked('tea').find(x => x.tool === 'opencode');
  assert.equal(x.session, undefined);
  assert.match(x.prompt, /reviewing a video that another AI is making[^]*TEALEAVES[^]*THIS STEP: Review/);
  const run = (await s.act('schedule.list')).runs[0];
  assert.deepEqual([run.session, run.apart], [undefined, undefined]);
});
test('a video from footage is reviewed after the edit', () => {
  const l = stagesOf({ kind: 'footage', review: true });
  assert.deepEqual(l.slice(1, 5), ['Plan', 'Edit', 'Review', 'Corrections']);
  assert.ok(!stagesOf({ kind: 'footage' }).includes('Review'));
});
test('nothing found: no correction; without a choice: no review', async () => {
  const s = await studio({ Review: finds(), Pictures: { wait: 90000 } });
  const run = x => s.act('schedule.add', { order: { title: 'Tea', brief: 'Tea', when: { type: 'now' }, ...x } });
  await run({ review: true });
  await s.when(() => s.steps('tea').includes('Pictures'), 'the pictures', 30000);
  assert.deepEqual(s.steps('tea'), ['Plan', 'Script', 'Review', 'Pictures']);
  await s.act('assistant.stop', { project: 'tea' });
  await run({ title: 'Pot', review: false });
  await s.when(() => s.steps('pot').includes('Pictures'), 'the pictures', 30000);
  assert.deepEqual(s.steps('pot'), ['Plan', 'Script', 'Pictures']);
  await assert.rejects(run({ review: 'often' }), /review must be/);
});
test('a series: it compares with the earlier videos in place of the author', async () => {
  const s = await studio({
    // The first list names a video that is not there
    'Review alpha': [finds({ ...FAULT, video: 7 }), finds()],
    'Review beta': finds({ ...FAULT, video: 1 }, { ...FAULT, video: 2, problem: 'Nobody explained the pot here' }),
    Review: finds(),
    Correction: { write: { 'SCRIPT.md': SCRIPT.replace('calm', 'corrected') } },
  });
  const { id } = await s.act('series.add', {
      order: { title: 'Tea', brief: 'All about tea', count: 2, folder: 'Tea', review: true },
    }),
    get = () => s.act('series.get', { id });
  await s.when(async () => (await get()).phase === 'review', 'the plan');
  await s.act('series.start', { id });
  await s.when(() => s.steps('alpha').includes('Correction'), 'the correction in the first video', 60000);
  assert.deepEqual(s.steps('alpha').slice(0, 5), ['Plan', 'Script', 'Review', 'Review', 'Pictures']);
  assert.ok(!s.steps().includes('Fits the series'));
  const beta = s.asked('beta'),
    fix = beta.find(x => x.prompt.includes('THIS STEP: Corrections')).prompt;
  assert.match(beta[2].prompt, /VIDEO TO REVIEW, NUMBER 2[^]*add "video"/);
  assert.match(fix, /Nobody explained the pot/);
  assert.doesNotMatch(fix, /boils at 90/);
  // The correction stands in the chat of the first video, with the order of this new job
  const m = (await s.act('assistant.history', { project: 'alpha' })).messages.findLast(m => m.job && m.role === 'user');
  assert.match(m.text, /Correction/);
  const c = s.asked('alpha').at(-1);
  assert.equal(c.session, 'session-alpha');
  assert.match(c.prompt, /correcting one video of a series[^]*THIS STEP: Correction/);
});
test('chosen on the page, shown in the window, and changed by a command', async () => {
  const s = await make({ 'schedule.on': true }),
    { p, errors, close } = await browser(s.url + '/#jobs');
  try {
    await p.click('text="New job"');
    await p.click('[data-kind=one]');
    assert.equal(await p.isChecked('#jreview'), false);
    await p.check('#jreview');
    await p.fill('.order input', 'Tips');
    await p.fill('.order textarea', 'A tip.');
    await p.selectOption('#when', 'once', { force: true });
    await p.fill('.order input[type=datetime-local]', '2090-01-01T09:00');
    await p.locator('.worker').scrollIntoViewIfNeeded();
    await p.shot?.('review-form');
    await p.click('.order >> text="Add"');
    await p.waitForSelector('.order', { state: 'detached' });
    const i = (await s.act('schedule.list')).planned[0];
    assert.equal(i.review, true);
    await p.click('.job [aria-label^=About]');
    await p.waitForSelector('.jobinfo dt:has-text("Review by a separate AI") + dd >> text="Yes"');
    await p.click('text="Change"');
    assert.equal(await p.locator('.jobinfo #jreview').count(), 0);
    await p.click('.jobinfo >> text="New job like this"');
    assert.equal(await p.isChecked('#jreview'), true);
    execFileSync(
      process.execPath,
      [ROOT + '/video.mjs', 'do', 'schedule.edit', JSON.stringify({ id: i.id, order: { review: false } })],
      { env: s.env },
    );
    assert.equal((await s.act('schedule.list')).planned[0].review, undefined);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
