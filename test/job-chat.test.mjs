// A job works in the conversation of its video: its steps stand there, the user can write in between, and answer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { ROOT } from './helpers.mjs';
import { make, kill } from './work.mjs';
const PLAN = { write: { 'PLAN.md': '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15) } },
  LONG = { wait: 90000 },
  start = async (on, order = {}, set = {}) => {
    const s = await make({ 'schedule.on': true, ...set }, { STUDIO_POLL: '100' });
    s.does('any', { on });
    await s.act('schedule.add', {
      order: { title: 'Tea', brief: 'All about TEALEAVES', when: { type: 'now' }, ...order },
    });
    await s.when(() => s.asked('tea').length, 'its start');
    s.chat = () => s.act('assistant.history', { project: 'tea' });
    s.run = async () => (await s.act('schedule.list', { log: 300 })).runs[0];
    s.say = (text, x = {}) => s.act('assistant.ask', { project: 'tea', text, queue: true, ...x });
    s.step = async n => {
      await s.when(async () => (await s.chat()).messages.findLast(m => m.job)?.job.step === n, 'step ' + n);
      const l = (await s.chat()).messages;
      await s.when(() => s.asked('tea').length >= l.length / 2, 'its assistant');
      return l;
    };
    return s;
  },
  told = s => s.asked('tea').map(x => /THIS STEP: (.*)/.exec(x.prompt)?.[1] || x.prompt.split('\n')[0]),
  words = l => l.filter(m => m.role === 'user').map(m => [m.job ? 'Job' : 'You', m.text.split('\n')[0]]);

test('steps, a message in between, stop, a talk, and on again: one conversation', async () => {
  const s = await start({ Plan: [{ hold: true, steps: ['ls'] }, PLAN], Script: LONG });
  await s.when(async () => (await s.chat()).messages[1]?.steps.length, 'its first action');
  let c = await s.chat();
  assert.deepEqual(words(c.messages), [['Job', 'Step 1 of 8: Plan']]);
  assert.deepEqual([c.messages[1].state, c.job.state, c.job.holds], ['working', 'running', true]);
  assert.match(c.job.text, /making this video: Plan, step 1 of 8/);
  assert.ok(!c.messages.some(m => m.edit || m.task || m.brief), 'nothing to edit, and no long text');
  assert.match(
    (await s.act('assistant.told', { project: 'tea', id: c.messages[0].id })).text,
    /TEALEAVES[^]*THIS STEP: Plan/,
  );
  // Not at the same time
  await assert.rejects(s.say('Now', { queue: false }), /job is working/);
  await assert.rejects(s.act('assistant.edit', { project: 'tea', text: 'x' }), /wrote this message|job is working/);
  await assert.rejects(s.act('assistant.clear', { project: 'tea' }), /Stop/);
  await assert.rejects(
    s.act('script.edit', { project: 'tea', op: 'change', scene: 1, sentence: 1, text: 'B.' }),
    /working/,
  );
  assert.equal((await s.say('Use short words')).queued, 1);
  assert.equal((await s.say('And be kind')).queued, 2);
  assert.equal((await s.chat()).held, undefined);
  s.go('tea');
  await s.step(2);
  assert.deepEqual(told(s), ['Plan', 'Use short words', 'And be kind', 'Plan', 'Script']);
  c = await s.chat();
  assert.deepEqual(words(c.messages), [
    ['Job', 'Step 1 of 8: Plan'],
    ['You', 'Use short words'],
    ['You', 'And be kind'],
    ['Job', 'Step 1 of 8: Plan, attempt 2'],
    ['Job', 'Step 2 of 8: Script'],
  ]);
  assert.match(c.messages[6].text, /The check found:\nPLAN\.md is not written/);
  const l = s.asked('tea');
  assert.deepEqual(
    l.map(x => x.session),
    [undefined, ...Array(4).fill('session-tea')],
    'one conversation',
  );
  assert.equal(l.filter(x => x.prompt.includes('TEALEAVES')).length, 1, 'the order is told once');
  assert.match(l[1].prompt, /while you make this video by yourself/);
  // One entry for the job, and no news for its steps
  const w = await s.act('work.list');
  assert.deepEqual([w.cards.length, w.count, w.cards[0].type], [1, 0, 'schedule']);
  // Stop in the chat stops the job
  await s.act('assistant.stop', { project: 'tea' });
  assert.equal((await s.run()).state, 'stopped');
  c = await s.chat();
  assert.deepEqual([c.messages.at(-1).state, c.job.state, c.job.holds], ['stopped', 'stopped', false]);
  await s.when(() => {
    try {
      process.kill(l[4].pid, 0);
    } catch {
      return true;
    }
  }, 'the end of its assistant');
  // Then the chat is free, and the assistant knows it all
  await s.say('How far are you?');
  await s.when(async () => (await s.state('tea')) === 'done', 'the reply');
  assert.equal(s.asked('tea').at(-1).session, 'session-tea');
  assert.doesNotMatch(s.asked('tea').at(-1).prompt, /by yourself|went on without you/);
  c = await s.chat();
  assert.ok(c.messages.at(-2).edit && !c.messages[0].edit);
  await s.act('assistant.continue', { project: 'tea' });
  await s.when(() => told(s).at(-1) === 'Script' && told(s).length === 7, 'it goes on');
  assert.equal(s.asked('tea').at(-1).session, 'session-tea');
  assert.doesNotMatch(s.asked('tea').at(-1).prompt, /TEALEAVES/);
});
test('a reply that is a question holds the job until it is settled in the chat', async () => {
  const s = await start({
    Plan: { ...PLAN, hold: true },
    undefined: [{ answer: 'Green or black?' }, {}],
    Script: LONG,
  });
  await s.say('Another tea');
  s.go('tea');
  await s.when(async () => (await s.chat()).job?.need === 'chat', 'it waits');
  let c = await s.chat();
  assert.deepEqual([c.messages.at(-1).state, c.job.holds, c.job.asks], ['asked', false, undefined]);
  assert.match((await s.run()).question.text, /message in the chat/);
  await s.say('Green');
  const l = await s.step(2);
  assert.deepEqual(
    words(l).map(x => x[1]),
    ['Step 1 of 8: Plan', 'Another tea', 'Green', 'Step 2 of 8: Script'],
  );
  assert.equal((await s.run()).answers, undefined);
});
test('a question of the job is answered in the chat; the answer of an AI takes its freedom back', async () => {
  const ask = q => ({ run: [['ask', 'tea', q]] });
  const s = await start(
    { Plan: [ask('Which color should it have?'), ask('Which size should it have?'), PLAN], Script: LONG },
    { mode: 'full' },
  );
  await s.when(async () => (await s.chat()).job?.asks, 'its question');
  assert.deepEqual((await s.chat()).job.asks, { text: 'Which color should it have?', need: 'answer' });
  assert.equal((await s.say('Red')).answered, true);
  await s.when(async () => /size/.test((await s.chat()).job?.asks?.text), 'the next question');
  assert.match((await s.chat()).messages[2].text, /Asked: Which color should it have\?\nYour answer: Red/);
  assert.match(s.asked('tea')[1].prompt, /The user answered: Red/);
  assert.equal((await s.run()).uses.mode, 'full');
  execFileSync(process.execPath, [ROOT + '/video.mjs', 'do', 'assistant.ask', '{"project":"tea","text":"Big"}'], {
    env: { ...s.env, STUDIO_AI: '1' },
  });
  assert.equal((await s.run()).uses.mode, 'video');
  await s.step(2);
  assert.doesNotMatch((await s.chat()).messages[4].text, /Red/, 'each answer once');
});
test('the studio stops in a step and starts again: it goes on, nothing twice', async () => {
  const s = await start({ Plan: [LONG, PLAN], Script: LONG });
  await s.when(async () => (await s.chat()).messages[1]?.state === 'working', 'the step');
  await s.say('Shorter');
  await s.halt();
  kill(s);
  await s.launch();
  const l = await s.step(2);
  assert.deepEqual(
    l.filter(m => m.role === 'assistant').map(m => m.state),
    ['stopped', 'done', 'done', 'working'],
  );
  assert.deepEqual(told(s), ['Plan', 'Shorter', 'Plan', 'Script']);
  assert.equal(s.asked('tea').filter(x => x.prompt.includes('TEALEAVES')).length, 1);
});
test('another assistant gets the order and what was said; a cleared chat begins anew', async () => {
  const s = await start({ Plan: { ...PLAN, hold: true, answer: 'The plan is about GREENTEA.' }, Script: LONG });
  const { id } = await s.run();
  s.go('tea');
  await s.step(2);
  await s.act('assistant.stop', { project: 'tea' });
  fs.writeFileSync(
    s.dir + '/data/settings.json',
    JSON.stringify({ 'schedule.on': true, 'schedule.attempts': 1, 'assistant.tool': 'claude' }),
  );
  await s.act('keys.set', { name: 'openrouter', key: 'sk-or-test' });
  await s.act('settings.set', { name: 'limits.amount', value: 5 });
  await s.act('schedule.choose', { id, assistant: 'opencode', model: 'x/y' });
  await s.act('schedule.continue', { id });
  await s.when(() => s.asked('tea').some(x => x.tool === 'opencode'), 'the other one');
  const p = s.asked('tea').find(x => x.tool === 'opencode').prompt;
  assert.match(p, /went on without you[^]*for a job: Step 1 of 8[^]*GREENTEA[^]*TEALEAVES[^]*THIS STEP: Script/);
  await s.when(async () => (await s.run()).state === 'waiting', 'its question');
  await s.act('assistant.clear', { project: 'tea' });
  await s.act('schedule.choose', { id, assistant: 'claude' });
  await s.act('assistant.ask', { project: 'tea', text: 'Try again' });
  await s.when(() => s.asked('tea').at(-1).tool !== 'opencode', 'the first one again');
  const l = s.asked('tea').at(-1);
  assert.equal(l.session, undefined);
  assert.match(l.prompt, /TEALEAVES[^]*THIS STEP: Script/);
});
test('the assistant of the job counts while it works or asks, not the one in Settings', async () => {
  const s = await start(
    { Plan: [{ hold: true, run: [['ask', 'tea', 'Which color should it have?']] }, PLAN], Script: LONG },
    { assistant: 'claude' },
    { 'assistant.tool': 'opencode' },
  );
  assert.equal((await s.say('Use short words')).queued, 1);
  s.go('tea');
  await s.when(async () => (await s.chat()).job?.asks, 'its question');
  assert.equal((await s.say('Red')).answered, true);
  await s.step(2);
  assert.ok(s.asked('tea').every(x => x.tool !== 'opencode'));
  assert.ok(told(s).includes('Use short words'));
  await s.act('assistant.stop', { project: 'tea' });
  await assert.rejects(s.say('And now?'), /OpenCode|model/);
});
test('a job from before brings its conversation along', async () => {
  const s = await start({ Plan: { ...PLAN, hold: true }, Script: LONG });
  await s.act('assistant.stop', { project: 'tea' });
  await s.when(async () => (await s.run()).state === 'stopped', 'the stop');
  const r = await s.run(),
    f = `${s.dir}/data/runs/${r.id}.json`;
  fs.rmSync(s.dir + '/data/chats/tea.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), session: 'old-one', by: 'claude' }));
  s.go('tea');
  await s.act('schedule.continue', { id: r.id });
  await s.step(2);
  assert.equal(s.asked('tea')[1].session, 'old-one');
  assert.equal(JSON.parse(fs.readFileSync(f)).session, undefined);
});
