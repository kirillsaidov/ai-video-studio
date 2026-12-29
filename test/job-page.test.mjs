// The Jobs page: who works on a job, in both browsers and on a phone
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox } from './helpers.mjs';
import { make } from './work.mjs';
const BRIEF = 'For people who never made tea.\n\n- Water first\n- Then <b>leaves</b>';
const WHERE = [
  ['chromium', browser, true, {}],
  ['firefox', firefox, hasFirefox(), {}],
  ['phone', browser, true, { width: 390, height: 800, touch: true }],
];
for (const [name, start, on, how] of WHERE)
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
        await p.click('.job .arrow');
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

for (const [name, start, on, how] of WHERE)
  test('rows, and what a job was given: ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const s = await make({ 'schedule.on': true, 'assistant.claude': 'sonnet' }),
      run = (id, x) =>
        fs.writeFileSync(
          `${s.dir}/data/runs/${id}.json`,
          JSON.stringify({
            id,
            brief: BRIEF,
            kind: 'script',
            created: Date.now(),
            stage: 1,
            tries: 0,
            active: 0,
            options: {},
            log: [{ at: Date.now(), text: 'It wrote the plan.' }],
            ...x,
          }),
        ),
      row = id => `.job[data-id="${id}"]`,
      info = async id => {
        await p.click(`${row(id)} [aria-label^="About this job"]`);
        await p.waitForSelector('.jobinfo[open]');
        return p.textContent('.jobinfo');
      },
      shut = () => p.click('.jobinfo menu >> text="Close"');
    fs.mkdirSync(s.dir + '/data/runs', { recursive: true });
    run('aaaa-1', { title: 'Stopped one', state: 'stopped' });
    run('bbbb-1', {
      title: 'Asks',
      state: 'waiting',
      question: { text: 'Green or black?' },
      answers: [{ question: 'Which kettle?', answer: 'The old one' }],
      options: { size: 720, style: 'stickman' },
    });
    run('cccc-1', { title: 'Done one', state: 'done', stage: 8, finished: Date.now() });
    const { id } = await s.act('schedule.add', {
      order: {
        title: 'Weekly',
        brief: BRIEF,
        when: { type: 'repeat', times: ['09:00'], weekdays: [1] },
        model: 'haiku',
      },
    });
    const { p, errors, close } = await start(s.url + '/#jobs', how);
    try {
      await p.waitForSelector(row('bbbb-1'));
      // The question is there without opening anything, and its job is first
      assert.ok(await p.isVisible('text=Green or black?'));
      assert.equal(await p.locator('.job').first().getAttribute('data-id'), 'bbbb-1');
      assert.equal(await p.locator('.log').count(), 0);
      assert.match(await p.textContent(row(id)), /Weekly.*Repeating.*Every Monday.*Claude Code · Haiku · This video/);
      // With the keyboard; what happens meanwhile takes neither the focus nor what is open
      await p.focus(row('aaaa-1') + ' .arrow');
      await p.keyboard.press('Enter');
      await p.waitForSelector(row('aaaa-1') + ' .log >> text=It wrote the plan.');
      run('cccc-1', { title: 'Done again', state: 'done', stage: 8, finished: Date.now() });
      await p.waitForSelector('text=Done again');
      assert.ok(await p.isVisible(row('aaaa-1') + ' .log'));
      assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Less about Stopped one');
      // An answer that is being typed stays
      await p.fill(row('bbbb-1') + ' textarea', 'Gre');
      run('cccc-1', { title: 'Done a third time', state: 'done', stage: 8 });
      await p.waitForResponse(r => /api\/schedule$/.test(r.url()));
      assert.equal(await p.inputValue(row('bbbb-1') + ' textarea'), 'Gre');
      await p.fill(row('bbbb-1') + ' textarea', '');
      await p.waitForSelector('text=Done a third time');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      // What it was given
      const t = await info('bbbb-1');
      for (const x of ['Water first', '<b>leaves</b>', 'Stickman', '720p', 'Which kettle?', 'The old one'])
        assert.ok(t.includes(x), x);
      assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Close');
      await p.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async t => (window.copied = t) },
        }),
      );
      await p.click('.jobinfo [aria-label="Copy your instructions"]');
      assert.equal(await p.evaluate(() => window.copied), BRIEF);
      // Another model for a job that is being made
      await p.click('.jobinfo >> text="Change"');
      await p.selectOption('#jmodel', 'opus', { force: true });
      await p.shot?.('change-' + name);
      await p.click('.jobinfo >> text="Save"');
      await p.waitForSelector('.jobinfo dd >> text=Claude Code · Opus · This video');
      assert.equal((await s.act('schedule.list')).runs.find(r => r.id === 'bbbb-1').model, 'opus');
      await shut();
      await p.waitForSelector(row('bbbb-1') + ' .facts >> text=Opus');
      // Finished: to read, not to change
      await info('cccc-1');
      assert.equal(await p.locator('.jobinfo >> text="Change"').count(), 0);
      await p.keyboard.press('Escape');
      await p.waitForSelector('.jobinfo', { state: 'detached' });
      // The same once more, for a new job
      assert.match(await info(id), /Every Monday/);
      await p.click('.jobinfo >> text="New job like this"');
      assert.equal(await p.inputValue('.order textarea >> nth=0'), BRIEF);
      assert.equal(await p.inputValue('.order input >> nth=0'), 'Weekly');
      assert.equal(await p.inputValue('#jmodel'), 'haiku');
      await p.waitForSelector('.order .says >> text=Every Monday');
      await p.fill('.order input >> nth=0', 'Weekly two');
      await p.click('.order >> text="Add"');
      await p.waitForSelector('.order', { state: 'detached' });
      const l = (await s.act('schedule.list')).planned;
      assert.deepEqual(
        l.map(x => [x.title, x.brief, x.model, x.words]),
        ['Weekly', 'Weekly two'].map(t => [t, BRIEF, 'haiku', l[0].words]),
      );
      // A series as well
      const { id: sid } = await s.act('series.add', {
        order: {
          title: 'Tea',
          brief: BRIEF,
          count: 4,
          folder: 'Tea',
          mode: 'full',
          options: { size: 720 },
          start: { type: 'once', at: '2090-01-01T09:00' },
          pace: { type: 'repeat', times: ['07:00'] },
        },
      });
      await p.waitForSelector(row(sid));
      assert.match(await info(sid), /Full access.*Tea.*720p.*Every day at 07:00/);
      await p.click('.jobinfo >> text="New job like this"');
      assert.equal(await p.inputValue('.order textarea >> nth=0'), BRIEF);
      assert.equal(await p.inputValue('.order input[type=number] >> nth=0'), '4');
      assert.equal(await p.inputValue('#ssize'), '720');
      assert.equal(await p.inputValue('#pace'), 'rule');
      assert.equal(await p.inputValue('#jmode'), 'full');
      await p.click('.order >> text="Cancel"');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
