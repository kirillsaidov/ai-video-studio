// Tasks of the assistant that go on until they are done: several at once, in line, after a restart, after a limit or a lost connection
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { spawn, execFileSync } from 'child_process';
import { sleep, ROOT } from './helpers.mjs';
import { make, kill } from './work.mjs';
import { passing, again } from '../engine/assistants.mjs';
import * as C from '../engine/config.mjs';
const s = await make();
afterEach(() => s.rest());

test('two projects are worked on while a third is edited; the fourth waits in line', async () => {
  for (const n of ['a', 'b', 'c'])
    assert.equal((await s.ask(n, { hold: true, steps: ['look at ' + n] })).state, 'working');
  assert.equal((await s.ask('d', { hold: true })).state, 'waiting');
  await s.when(() => s.asked().length === 3, 'three at work');
  await sleep(700);
  assert.equal(s.asked('d').length, 0);
  const l = await s.act('work.list');
  assert.deepEqual(l.items.map(x => [x.project, x.group]).sort(), [
    ['a', 'working'],
    ['b', 'working'],
    ['c', 'working'],
    ['d', 'waiting'],
  ]);
  assert.match(l.items.find(x => x.project === 'd').say, /another assistant/);
  assert.deepEqual(l.items.find(x => x.project === 'a').say, { tool: 'Bash', about: 'look at a' });
  // While it waits, the script can be edited; while it works, it cannot
  fs.writeFileSync(s.video('d') + '/SCRIPT.md', '## 1. One\n\nHi everyone. This is a sentence.\n');
  fs.writeFileSync(s.video('a') + '/SCRIPT.md', '## 1. One\n\nHi everyone. This is a sentence.\n');
  const say = n => s.act('script.edit', { project: n, scene: 1, sentence: 1, op: 'change', text: 'Hello everyone.' });
  await say('d');
  await assert.rejects(say('a'), /working/);
  await assert.rejects(s.act('projects.trash', { project: 'd', confirm: true }), /Stop it first/);
  // A name can be changed at any time: the folder stays
  assert.equal((await s.act('projects.rename', { project: 'd', name: 'Fourth' })).title, 'Fourth');
  await assert.rejects(s.act('assistant.ask', { project: 'd', text: 'More' }), /still working/);
  s.go('b');
  await s.until('b', 'done');
  await s.until('d', 'working');
  for (const n of ['a', 'c', 'd']) s.go(n);
  for (const n of ['a', 'c', 'd']) await s.until(n, 'done');
  assert.equal(s.asked('d').length, 1);
  assert.doesNotMatch(s.asked('d')[0].prompt, /interrupted/);
});
test('what is finished counts as new until it was seen', async () => {
  let l = await s.act('work.list', { brief: true });
  assert.equal(l.count, 4);
  assert.ok(!('answer' in l.items[0]));
  await s.act('work.seen', { project: 'a' });
  assert.equal((await s.act('work.list')).count, 3);
  await s.act('work.seen');
  l = await s.act('work.list');
  assert.equal(l.count, 0);
  assert.equal(l.items.length, 4);
  assert.match(l.items[0].answer, /Finished with/);
  assert.deepEqual(l.cards, []);
});
test('one row for each project: what is unread, and what goes on', async () => {
  const cards = async () => (await s.act('work.list', { brief: true })).cards,
    one = async n => (await cards()).find(c => c.project === n);
  await s.ask('k1', { hold: true }, 'A secret task text');
  await s.ask('k2', { error: 'fetch failed' });
  await s.ask('k3', { answer: 'Shall I go on?' });
  await s.ask('k4', { error: 'It broke.' });
  await s.until('k2', 'paused');
  await s.until('k3', 'asked');
  await s.until('k4', 'failed');
  assert.deepEqual(
    (await cards()).map(c => c.project),
    ['k4', 'k3', 'k1', 'k2'],
  );
  let c = await one('k1');
  assert.equal(c.status, 'AI is working, under 1 min');
  assert.deepEqual(c.stop, [{ do: 'assistant.stop', with: { project: 'k1' } }]);
  assert.doesNotMatch(JSON.stringify(await cards()), /secret task|go on\?/);
  c = await one('k2');
  assert.match(c.status, /^Paused until \d\d:\d\d$/);
  assert.match(c.why, /connection was lost/);
  assert.equal(c.next.do, 'assistant.continue');
  c = await one('k3');
  assert.deepEqual([c.status, c.unread, c.open], ['New reply', true, 'project']);
  c = await one('k4');
  assert.deepEqual([c.status, c.why, c.next.do], ['Stopped by a problem', 'It broke.', 'assistant.continue']);
  assert.equal((await s.act('work.list')).count, 2);
  // Stopped by the user: nothing to tell
  await s.act('assistant.stop', { project: 'k1' });
  assert.equal(await one('k1'), undefined);
  assert.equal((await s.act('work.list')).count, 2);
  await s.act('work.seen', { project: 'k4' });
  assert.equal(await one('k4'), undefined);
  // When it goes on and fails again, that is new
  await s.act('assistant.continue', { project: 'k4' });
  await s.when(async () => (await one('k4'))?.unread, 'the second problem');
  await s.act('work.seen', { id: s.raw('k4').id });
  assert.equal(await one('k4'), undefined);
  // Several things in one project are one card; without a project there is one of its own
  const at = Date.now();
  const code = `process.stdout.write(JSON.stringify((await import('${ROOT}/engine/work.mjs')).list({brief:true,jobs:[
    {id:'j1',project:'k3',cmd:'final',state:'running',p:.45,at:1,began:1},{id:'j2',project:'k4',cmd:'final',state:'running',p:.45,at:${at},began:${at}},
    {id:'j3',project:'k4',cmd:'guide',state:'waiting',at:${at}},{id:'j4',project:'',cmd:'components',state:'running',p:.1,at:${at},began:${at}},
    {id:'j5',project:'',cmd:'components',state:'done',at:${at},ended:${at + 9e5}}]})))`;
  const out = JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: s.env }).toString(),
    ).cards,
    of = n => out.filter(c => c.id === n);
  assert.deepEqual(
    of('k3').map(c => c.status),
    ['New reply. Making the video, 45%'],
  );
  assert.deepEqual(
    of('k4').map(c => [c.status, c.stop.length]),
    [['Making the video, 45%', 2]],
  );
  assert.deepEqual(
    of('j4').map(c => [c.name, c.status, c.open]),
    [['Studio', 'Downloading, 10%', '']],
  );
  assert.equal(of('j5').length, 0);
});
test('the computer stops in the middle: tasks go on in the same conversation', async () => {
  await s.ask('r1', { hold: true, steps: ['one', 'two'] }, 'Make the first video');
  await s.ask('r2', { hold: true }, 'Make the second video');
  await s.when(() => s.raw('r1').steps.length === 2 && s.asked('r2').length, 'work');
  kill(s);
  await sleep(300);
  await s.launch();
  await s.when(() => s.asked('r1').length === 2 && s.asked('r2').length === 2, 'going on');
  const [, x] = s.asked('r1');
  assert.equal(x.session, 'session-r1');
  assert.match(x.prompt, /You were interrupted/);
  assert.match(x.prompt, /Make the first video/);
  s.go('r1');
  s.go('r2');
  const m = await s.until('r1', 'done');
  await s.until('r2', 'done');
  assert.equal(m.steps.length, 4, 'the steps before stay');
  assert.equal((await s.act('assistant.history', { project: 'r1' })).messages.length, 2);
});
test('closing the studio, or a shutdown that ends every program politely', async () => {
  await s.ask('q', { hold: true, steps: ['one'] });
  await s.when(() => s.asked('q').length, 'work');
  await s.halt();
  assert.equal(s.raw('q').state, 'working', 'it does not need the studio');
  kill(s, 'SIGTERM');
  await s.when(() => s.raw('q').state === 'waiting', 'waiting');
  await sleep(500);
  assert.equal(s.asked('q').length, 1, 'nothing starts while the computer shuts down');
  await s.launch();
  await s.when(() => s.asked('q').length === 2, 'going on');
  s.go('q');
  await s.until('q', 'done');
});
test('one that is cut off again and again is given up', async () => {
  await s.ask('x', { die: true });
  const m = await s.until('x', 'failed');
  assert.match(m.error, /three times/);
  assert.equal(s.asked('x').length, 3);
  // With steps in between it goes on
  await s.ask('y', [...Array(5).fill({ die: true, steps: ['step'] }), {}]);
  await s.until('y', 'done', 40000);
  assert.equal(s.asked('y').length, 6);
});
test('a number that now belongs to another program is not taken for the task', async () => {
  await s.ask('n', {});
  await s.until('n', 'done');
  const f = `${s.dir}/data/chats/n.json`,
    x = JSON.parse(fs.readFileSync(f)),
    c = spawn(process.execPath, [ROOT + '/test/services.mjs', 'x.mjs'], { stdio: ['pipe', 'ignore', 'ignore'] }),
    k = spawn(process.execPath, ['-e', 'setTimeout(()=>{},30000)', 'x.mjs']);
  try {
    assert.ok(C.alive(k.pid) && C.alive(k.pid, C.born(k.pid)));
    assert.ok(!C.alive(k.pid, 'other-1'));
    Object.assign(x.messages.at(-1), {
      state: 'working',
      pid: k.pid,
      born: 'other-1',
      from: Date.now() - 9 * 36e5,
      last: Date.now() - 9 * 36e5 + 5000,
    });
    fs.writeFileSync(f, JSON.stringify(x));
    await s.when(() => s.asked('n').length === 2, 'going on');
    await s.until('n', 'done');
    assert.ok(s.raw('n').worked < 60000, 'the time the computer was off is no work');
    assert.equal(k.exitCode, null, 'the other program is left alone');
  } finally {
    c.kill();
    k.kill();
  }
});
test('limits and lost connections: it waits and goes on; other errors end it', async () => {
  const LOST = { error: 'API Error: Connection error.' };
  await s.ask('l', [{ error: "You've hit your limit · resets 3pm", reset: 2500, steps: ['one'] }, {}]);
  let m = await s.until('l', 'paused');
  assert.match(m.why, /usage limit.*goes on by itself at \d\d:\d\d/i);
  assert.equal((await s.act('work.list')).items.find(x => x.project === 'l').group, 'waiting');
  await sleep(1200);
  assert.equal(s.asked('l').length, 1, 'not before the time');
  await s.until('l', 'done');
  assert.match(s.asked('l')[1].prompt, /interrupted/);
  await s.ask('m', [LOST, LOST, { error: 'API Error: 529 Overloaded' }, {}]);
  m = await s.until('m', 'done', 30000);
  assert.equal(s.asked('m').length, 4);
  const at = s.asked('m').map(x => x.at);
  assert.ok(at[2] - at[1] > 4 * (at[1] - at[0] - 1100) || at[2] - at[1] > 1800, 'the second wait is longer');
  // Continue at once
  await s.ask('o', [{ error: 'Claude AI usage limit reached' }, {}]);
  await s.until('o', 'paused');
  await s.act('assistant.continue', { project: 'o' });
  await s.until('o', 'done', 5000);
  for (const e of [
    'Invalid API key · Please run /login',
    "You've hit your monthly spend limit",
    'Something else is wrong',
  ]) {
    await s.ask('p', { error: e });
    assert.equal((await s.until('p', 'failed')).error, e);
  }
  const n = s.asked('p').length;
  await sleep(800);
  assert.equal(s.asked('p').length, n);
  // More than a day away
  await s.ask('w', { error: "You've hit your weekly limit", reset: 3600e3 });
  assert.match((await s.until('w', 'failed')).error, /more than a day/);
});
test('Stop in every state, and nothing starts again', async () => {
  await s.ask('s1', { hold: true, steps: ['one'] });
  await s.when(() => s.asked('s1').length, 'work');
  await s.act('assistant.stop', { project: 's1' });
  assert.equal(await s.state('s1'), 'stopped');
  await s.ask('s2', { error: 'fetch failed' });
  await s.until('s2', 'paused');
  await s.act('assistant.stop', { project: 's2' });
  assert.equal(await s.state('s2'), 'stopped');
  for (const n of ['f1', 'f2', 'f3']) await s.ask(n, { hold: true });
  await s.ask('s3', {});
  assert.equal(await s.state('s3'), 'waiting');
  await s.act('assistant.stop', { project: 's3' });
  const was = ['s1', 's2', 's3'].map(n => s.asked(n).length);
  for (const n of ['f1', 'f2', 'f3']) s.go(n);
  for (const n of ['f1', 'f2', 'f3']) await s.until(n, 'done');
  await s.halt();
  await s.launch();
  await sleep(1500);
  assert.deepEqual(
    ['s1', 's2', 's3'].map(n => s.asked(n).length),
    was,
  );
  assert.deepEqual(await Promise.all(['s1', 's2', 's3'].map(s.state)), ['stopped', 'stopped', 'stopped']);
  // Continue takes up the same request
  s.does('s1', {});
  await s.act('assistant.continue', { project: 's1' });
  await s.until('s1', 'done');
  assert.match(s.asked('s1').at(-1).prompt, /interrupted/);
  assert.equal((await s.act('assistant.history', { project: 's1' })).messages.length, 2);
  await assert.rejects(s.act('assistant.continue', { project: 's1' }), /nothing to continue/);
});
test('a question waits for the user; a lost conversation is begun anew', async () => {
  await s.ask('g', [{ answer: 'Two ways are possible. Shall I go on?' }, {}]);
  await s.until('g', 'asked');
  await sleep(600);
  assert.equal(s.asked('g').length, 1);
  const l = await s.act('work.list');
  assert.equal(l.items.find(x => x.project === 'g').group, 'ended');
  assert.equal(l.cards.find(x => x.project === 'g').status, 'New reply');
  await s.act('assistant.ask', { project: 'g', text: 'Yes' });
  await s.until('g', 'done');
  s.does('g', { gone: true });
  await s.act('assistant.ask', { project: 'g', text: 'One more thing' });
  await s.until('g', 'done');
  assert.equal(s.asked('g').at(-1).session, undefined);
});
test('which errors pass, and when a limit is reset', () => {
  const now = Date.parse('2026-12-31T10:00:00Z'),
    at = (e, r) => passing(e, r, now)?.until;
  assert.equal(at("You've hit your limit · resets 3pm (Asia/Almaty)"), Date.parse('2027-01-01T10:00:00Z'));
  assert.equal(at("You've hit your session limit · resets 3:45pm (Asia/Almaty)"), Date.parse('2026-12-31T10:45:00Z'));
  assert.equal(at("You've hit your weekly limit · resets Jan 2, 9am (UTC)"), Date.parse('2027-01-02T09:00:00Z'));
  assert.equal(at('Claude AI usage limit reached|1798718400'), 1798718400000);
  assert.equal(at("You've hit your limit"), 0);
  assert.equal(at("You've hit your limit", now + 5000), now + 5000);
  for (const [e, k] of [
    ['API Error: Unable to connect to API (ECONNREFUSED)', 'net'],
    ['getaddrinfo ENOTFOUND api.anthropic.com', 'net'],
    ['Request timed out.', 'net'],
    ['API Error: 500 Internal server error', 'busy'],
    ['Provider returned error', 'busy'],
    ['Rate limit exceeded: free-models-per-min', 'busy'],
  ])
    assert.equal(passing(e)?.kind, k, e);
  for (const e of [
    '',
    'Insufficient credits',
    'Your credit balance is too low',
    '401 Unauthorized',
    'The spending limit was reached.',
    'No conversation found with session ID: x',
    'Choose a model for OpenCode in Settings.',
  ])
    assert.equal(passing(e), null, e);
  const wait = (k, n) => Math.round((again({ kind: k }, n) - Date.now()) / 60000);
  assert.deepEqual(
    [0, 1, 2, 9].map(n => wait('net', n)),
    [1, 5, 15, 15],
  );
  assert.equal(wait('limit', 0), 30);
});
test('a scheduled video waits as well, and it is no failed attempt', async () => {
  const s = await make({ 'schedule.on': true, 'schedule.attempts': 1 }),
    LOST = { error: 'API Error: Connection error.' },
    PLAN = { hold: true };
  s.does('short', [LOST, LOST, PLAN]);
  await s.act('schedule.add', {
    order: { title: 'Short', brief: 'A short one', kind: 'script', when: { type: 'now' } },
  });
  const run = async () => (await s.api('schedule')).runs[0];
  await s.when(async () => (await run())?.paused, 'the pause');
  const x = (await s.act('work.list')).items[0];
  assert.deepEqual([x.type, x.group, x.state], ['schedule', 'waiting', 'paused']);
  await s.when(() => s.asked('short').length === 3, 'the third try');
  assert.equal((await run()).state, 'running');
  assert.equal((await s.act('work.list')).items[0].group, 'working');
  const { id } = await run();
  await s.act('schedule.stop', { id });
  // What the user stopped is no news
  assert.deepEqual((await s.act('work.list')).cards, []);
  // A question and a problem are, until they were seen; each new question again
  const f = `${s.dir}/data/runs/${id}.json`,
    put = x => fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), ...x })),
    card = async () => (await s.act('work.list')).cards[0];
  put({ state: 'waiting', question: { text: 'Which one?' }, log: [{ at: Date.now(), text: 'It asks.' }] });
  let c = await card();
  assert.deepEqual([c.status, c.open, c.unread], ['Needs your answer', 'schedule', true]);
  await s.act(c.seen.do, c.seen.with);
  assert.equal(await card(), undefined);
  assert.equal((await s.act('work.list')).items[0].group, 'needs');
  put({ log: [{ at: Date.now() + 5, text: 'It asks again.' }] });
  assert.equal((await card()).status, 'Needs your answer');
  put({ state: 'failed', error: 'It broke.', log: [{ at: Date.now() + 9, text: 'Failed.' }] });
  c = await card();
  assert.deepEqual([c.status, c.open, c.next.do], ['Stopped by a problem', 'schedule', 'schedule.continue']);
});
test('users have lists of their own and take turns', async () => {
  const s = await make({ 'studio.assistants': 1 }, { ADMIN_PANEL: 'on' }),
    U = { id: 'bob', login: 'bob', role: 'user', rights: { generate: true } };
  fs.writeFileSync(
    s.dir + '/data/users.json',
    JSON.stringify({ users: [{ id: '', login: 'ann', role: 'admin', hash: 'x' }, U] }),
  );
  fs.mkdirSync(s.dir + '/data/users/bob', { recursive: true });
  fs.writeFileSync(s.dir + '/data/users/bob/keys.json', JSON.stringify({ anthropic: 'bobs-own-key-1234' }));
  const as = (u, a, x) => s.cli(['do', a, JSON.stringify(x || {})], { env: { STUDIO_USER: u } }),
    list = async u => JSON.parse((await as(u, 'work.list')).out).items.map(x => x.project);
  for (const [u, n] of [
    ['', 'ann1'],
    ['', 'ann2'],
    ['bob', 'bob1'],
  ]) {
    s.does(n, { hold: true });
    await as(u, 'projects.create', { name: n });
    const r = await as(u, 'assistant.ask', { project: n, text: 'Go' });
    assert.equal(r.code, 0, r.err);
  }
  await s.when(() => s.asked('ann1').length, 'the first');
  assert.deepEqual(await list(''), ['ann1', 'ann2']);
  assert.deepEqual(await list('bob'), ['bob1']);
  s.go('ann1');
  await s.when(() => s.asked().length === 2, 'the second');
  s.go('ann2');
  s.go('bob1');
  await s.when(() => s.asked().length === 3, 'the third');
  await s.when(async () => JSON.parse((await as('bob', 'work.list')).out).items[0].state === 'done', 'its end');
  // Someone whose account was closed does not go on
  s.does('bob1', { hold: true });
  fs.rmSync(s.dir + '/fake/go-bob1');
  await s.when(
    async () => !(await as('bob', 'assistant.ask', { project: 'bob1', text: 'More' })).code,
    'one more task',
  );
  await s.when(() => s.asked().length === 4, 'the fourth');
  await s.halt();
  kill(s);
  fs.writeFileSync(
    s.dir + '/data/users.json',
    JSON.stringify({
      users: [
        { id: '', login: 'ann', role: 'admin', hash: 'x' },
        { ...U, off: true, disabled: true },
      ],
    }),
  );
  await s.launch();
  await sleep(1200);
  assert.equal(s.asked().length, 4);
});
test('making a video goes on after a restart; what costs money is not repeated', async () => {
  await s.act('projects.create', { name: 'film' });
  fs.writeFileSync(s.video('film') + '/SCRIPT.md', '## 1. One\n\nHi everyone. This is a sentence of the script.\n');
  fs.writeFileSync(s.video('film') + '/scenes.js', 'scene(c=>{c.add("<b>One</b>")});\n');
  await s.act('video.guide', { project: 'film' });
  await s.when(async () => (await s.act('jobs.list')).jobs[0]?.p > 0, 'progress');
  kill(s);
  const f = s.dir + '/data/jobs.json',
    l = JSON.parse(fs.readFileSync(f));
  assert.equal(l.at(-1).state, 'running');
  l.push({
    id: 'paid',
    user: '',
    project: 'film',
    cmd: 'image',
    args: ['a cat', '--yes'],
    state: 'running',
    at: Date.now(),
    out: '',
  });
  fs.writeFileSync(f, JSON.stringify(l));
  await s.launch();
  const jobs = async () => (await s.act('jobs.list')).jobs;
  const paid = (await jobs()).find(j => j.id === 'paid');
  assert.equal(paid.state, 'failed');
  assert.match(paid.error, /not repeated/);
  await s.when(async () => (await jobs()).find(j => j.cmd === 'guide').state === 'done', 'the video', 90000);
  assert.ok(fs.readdirSync(s.video('film') + '/output').some(f => /guide.*mp4/.test(f)));
  const w = (await s.act('work.list')).items.find(x => x.type === 'job' && x.cmd === 'guide');
  assert.deepEqual([w.group, w.state, w.project], ['ended', 'done', 'film']);
});
