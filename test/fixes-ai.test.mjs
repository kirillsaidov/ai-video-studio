// Faults that a review found where an AI works: dates, the chat, scheduled videos, commands and MCP.
// Claude Code is a small program here that does what the test tells it, and notes what it was asked.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, sleep, unzip, ff, ROOT } from './helpers.mjs';
import * as D from '../engine/dates.mjs';
const s = await studio({ env: { STUDIO_TICK: '200', ADMIN_PANEL: 'on' }, start: false }),
  F = s.dir + '/fake';
after(() => s.close());
fs.mkdirSync(F + '/bin', { recursive: true });
fs.writeFileSync(
  F + '/bin/claude',
  `#!${process.execPath}
const fs = require('fs'), { execSync } = require('child_process'), a = process.argv.slice(2),
  get = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined), out = x => console.log(JSON.stringify(x));
if (!get('-p')) { console.log('2.1.300 (Claude Code)'); process.exit(); }
fs.appendFileSync('${F}/log', JSON.stringify({ prompt: get('-p'), session: get('--resume') }) + '\\n');
const l = JSON.parse(fs.readFileSync('${F}/steps')), x = l.shift() || {};
fs.writeFileSync('${F}/steps', JSON.stringify(l));
const session_id = get('--resume') || 'session-' + Date.now();
out({ type: 'system', subtype: 'init', session_id, apiKeySource: 'none' });
for (const [f, t] of Object.entries(x.files || {})) fs.writeFileSync(f, t);
for (const c of x.run || []) try { execSync(c, { stdio: 'pipe' }); } catch (e) { fs.appendFileSync('${F}/errors', String(e.stderr)); }
setTimeout(() => {
  out({ type: 'result', subtype: x.error ? 'error_during_execution' : 'success', is_error: !!x.error, result: x.error || 'Done.', session_id });
  process.exit(x.error ? 1 : 0);
}, x.wait || 0);
`,
  { mode: 0o755 },
);
s.env.PATH = F + '/bin:' + s.env.PATH;
s.env.HOME = s.dir;
s.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.HOME + '/.cache/ms-playwright';
s.env.ADMIN_PANEL = '';
fs.writeFileSync(
  s.dir + '/data/settings.json',
  JSON.stringify({ 'assistant.tool': 'claude', 'schedule.on': true, 'limits.amount': 5 }),
);
await s.launch();
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  steps = (...l) => {
    fs.writeFileSync(F + '/steps', JSON.stringify(l));
    fs.writeFileSync(F + '/log', '');
  },
  asked = () =>
    fs
      .readFileSync(F + '/log', 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(x => JSON.parse(x)),
  V = `node ${ROOT}/video.mjs`;
const script = async (n, text = '## 1. One\n\nHi everyone. This is a sentence of the script.\n') => {
  await act('projects.create', { name: n });
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', text);
  fs.writeFileSync(s.video(n) + '/scenes.js', 'scene(c=>{c.add("<b>One</b>")});\n');
};
let id = 0;
const { token } = await act('connections.create', { name: 'test' }),
  use = async (name, a = {}) => {
    const r = await fetch(s.url + '/mcp', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: a } }),
      }),
      t = await r.text(),
      d = t
        .split('\n')
        .filter(l => l.startsWith('data:'))
        .at(-1),
      x = JSON.parse(d ? d.slice(5) : t).result;
    return { bad: !!x.isError, text: x.content.map(c => c.text).join('\n') };
  };
test('only exact dates are taken, and the answer has one', async () => {
  for (const x of [
    '05/01/2027',
    '05/01/2027 09:00',
    '2027-02-30T09:00',
    '2027-13-01',
    'tomorrow',
    1799000000000,
    '5 January 2027',
  ])
    assert.ok(Number.isNaN(D.read(x, 'Europe/Berlin')), String(x));
  assert.equal(D.read('2027-01-05T09:00', 'Europe/Berlin'), Date.UTC(2027, 0, 5, 8));
  assert.equal(D.read('2027-01-05 09:00', 'UTC'), Date.UTC(2027, 0, 5, 9));
  assert.equal(D.read('2027-01-05T09:00:00Z', 'Europe/Berlin'), Date.UTC(2027, 0, 5, 9));
  assert.equal(D.read('2027-01-05T09:00+05:00', 'Europe/Berlin'), Date.UTC(2027, 0, 5, 4));
  const order = at => ({ order: { title: 'Later', brief: 'Something short', when: { type: 'once', at } } });
  for (const at of ['05/01/2037 09:00', '2037-02-30T09:00']) {
    const r = await use('schedule_video', order(at));
    assert.ok(r.bad && /2027-01-05T09:00/.test(r.text), r.text);
  }
  const r = JSON.parse((await use('schedule_video', order('2037-01-05T09:00'))).text);
  assert.equal(r.starts, '2037-01-05T09:00');
  assert.ok(r.zone);
  assert.equal(JSON.parse((await use('list_schedule')).text).planned.at(-1).starts, '2037-01-05T09:00');
  await act('schedule.remove', { id: r.id });
});
test('an AI reads what the values mean, what a job reported, and gets everything for YouTube', async () => {
  const l = (await use('list_actions')).text;
  assert.match(l, /projects\.export[^\n]*\n[^\n]*\n\s+project: The project's id or name\n\s+what: /);
  assert.match(l, /footage: Include the original footage/);
  assert.match((await s.cli(['do'])).out, /footage: Include the original footage/);
  assert.match(JSON.stringify(fs.readFileSync(ROOT + '/engine/edit.mjs', 'utf8')), /mark-set/);
  await script('bundle');
  const no = await use('run_action', { action: 'projects.export', input: { project: 'bundle', what: 'youtube' } });
  assert.ok(no.bad && /Make the video first/.test(no.text), no.text);
  fs.mkdirSync(s.video('bundle') + '/output', { recursive: true });
  ff('-f', 'lavfi', '-i', 'color=red:s=320x180:d=1', s.video('bundle') + '/output/final.mp4');
  await act('publish.set', { project: 'bundle', title: 'My title', tags: ['one'] });
  const y = JSON.parse(
      (await use('run_action', { action: 'projects.export', input: { project: 'bundle', what: 'youtube' } })).text,
    ),
    z = s.dir + '/y.zip';
  fs.writeFileSync(z, Buffer.from(await (await fetch(y.link)).arrayBuffer()));
  assert.ok(unzip(z)['bundle.mp4'] && /My title/.test(unzip(z)['youtube.txt']), Object.keys(unzip(z)).join());
  const c = await s.cli(['do', 'projects.export', '{"project":"bundle","what":"youtube"}']);
  assert.equal(c.code, 0, c.err);
  assert.ok(unzip(JSON.parse(c.out).file)['youtube.txt']);
  // a finished job tells what it made
  const m = JSON.parse(
    (await use('run_action', { action: 'music.make', input: { project: 'bundle', style: 'ambient' } })).text,
  );
  let j;
  for (let i = 0; i < 5 && j?.state !== 'done'; i++) j = JSON.parse((await use('jobs', { id: m.job.id })).text);
  assert.match(j.result, /audio\/music-ambient/);
});
test('commands: music like another piece, pictures of an empty script, rights and keys', async () => {
  await script('cmd');
  assert.equal((await s.cli(['music', 'cmd', 'jazz', '--length', '8'])).code, 0);
  const a = (await act('music.list', { project: 'cmd' })).pieces[0],
    r = await s.cli(['music', 'cmd', '--like', a.file, '--length', '8']);
  assert.equal(r.code, 0, r.err);
  assert.equal((await act('music.list', { project: 'cmd' })).pieces.filter(p => p.style === 'jazz').length, 2);
  await script('none', '# Nothing yet\n');
  const p = await use('timeline_pictures', { project: 'none', seconds: [1] });
  assert.ok(p.bad && /no scenes/.test(p.text), p.text);
  for (const c of [
    ['settings', 'key', 'openrouter'],
    ['do', 'keys.set', '{"name":"openrouter","key":"abcdefgh12345"}'],
  ]) {
    const k = await s.cli(c, { env: { STUDIO_CHAT: '1' }, input: 'abcdefgh12345' });
    assert.notEqual(k.code, 0, c.join(' '));
    assert.match(k.err, /by a person/);
  }
  assert.match(fs.readFileSync(s.dir + '/data/keys.json', 'utf8'), /router-secret-5678/);
});
test('a wrong publish.json is a problem to correct, not a crash', async () => {
  await script('pub');
  for (const [t, re] of [
    ['{"title": "x"', /cannot be read/],
    ['{"title":"x","description":"y","tags":"a, b"}', /"tags".*list/],
    ['{"title":5}', /"title".*text/],
    ['[]', /not an object/],
  ]) {
    fs.writeFileSync(s.video('pub') + '/publish.json', t);
    assert.match((await act('video.verify', { project: 'pub' })).problems.join('\n'), re);
  }
});
test('Stop right after Send', async () => {
  await script('chat');
  steps({ wait: 8000, files: { 'late.txt': 'x' } });
  await act('assistant.ask', { project: 'chat', text: 'Do something' });
  await act('assistant.stop', { project: 'chat' });
  assert.equal((await act('assistant.status', { project: 'chat' })).state, 'stopped');
  await sleep(2500);
  assert.equal(asked().length, 0, 'the assistant never began');
  assert.equal((await act('assistant.status', { project: 'chat' })).state, 'stopped');
  steps({ wait: 20000 });
  await act('assistant.ask', { project: 'chat', text: 'Do something' });
  for (let i = 0; i < 50 && !asked().length; i++) await sleep(100);
  const t = Date.now();
  await act('assistant.stop', { project: 'chat' });
  assert.ok(Date.now() - t < 5000);
  assert.equal((await act('assistant.status', { project: 'chat' })).state, 'stopped');
});
const runs = async () => (await s.api('schedule')).runs,
  until = async (id, ...st) => {
    for (let i = 0; i < 400; i++) {
      const r = (await runs()).find(r => r.item === id);
      if (r && st.includes(r.state)) return r;
      await sleep(150);
    }
    throw Error('It took too long: ' + JSON.stringify((await runs()).map(r => [r.state, r.stage, r.log.slice(-6)])));
  };
const PLAN = { files: { 'PLAN.md': '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15) } },
  SCRIPT = {
    files: {
      'SCRIPT.md': '## 1. Start\n\n' + 'This sentence has enough words to take a few seconds. '.repeat(3) + '\n',
    },
  },
  SCENES = { files: { 'scenes.js': "scene(c=>{P.title(c,{text:'Start'})});\n" } },
  TEXT = { files: { 'publish.json': '{"title":"Short","description":"A test.","tags":["test"]}' } };
test('scheduled: answers arrive, a new assistant starts afresh, and music is not skipped by an error', async () => {
  steps(
    { run: [`${V} ask one-run "Which color?"`] },
    PLAN,
    { ...SCRIPT },
    SCENES,
    TEXT,
    { error: 'The work broke off.' },
    { run: [`${V} music one-run ambient --length 8`] },
  );
  const o = await act('schedule.add', {
    order: {
      title: 'One run',
      brief: 'Short',
      voice: 'openrouter',
      options: { 'voice.model': 'acme/say', 'voice.voice': 'anna' },
      when: { type: 'now' },
    },
  });
  let r = await until(o.id, 'waiting', 'failed', 'done');
  assert.equal(r.question?.text, 'Which color?', JSON.stringify(r.log));
  // Two answers before the assistant could read the first, and a project that got another name
  const f = `${s.dir}/data/runs/${r.id}.json`,
    // Its conversation is that of the video
    talk = `${s.dir}/data/chats/one-run.json`,
    sessions = () => JSON.parse(fs.readFileSync(talk)).sessions,
    x = sessions();
  assert.ok(x.claude);
  await act('schedule.stop', { id: r.id });
  await act('projects.rename', { project: 'one-run', name: 'renamed-run' });
  assert.deepEqual(sessions(), x, 'another name does not end the conversation');
  const y = JSON.parse(fs.readFileSync(f));
  fs.writeFileSync(talk, JSON.stringify({ ...JSON.parse(fs.readFileSync(talk)), sessions: {} })); // lost
  fs.writeFileSync(
    f,
    JSON.stringify({
      ...y,
      state: 'waiting',
      question: { text: 'And which size?' },
      answers: [{ question: 'Which color?', answer: 'Emerald' }],
    }),
  );
  assert.equal((await s.cli(['schedule', 'answer', r.id, 'Very', 'large'])).code, 0);
  r = await until(o.id, 'waiting', 'failed', 'done');
  assert.equal(r.state, 'done', JSON.stringify([r.question, r.error, r.log.slice(-8)]));
  const second = asked()[1];
  assert.equal(second.session, undefined);
  assert.match(second.prompt, /Emerald/);
  assert.match(second.prompt, /Very large/);
  assert.ok(!/Emerald/.test(asked()[2].prompt), 'an answer is said once');
  const e = JSON.parse(fs.readFileSync(s.video('one-run') + '/layers.json'));
  assert.ok(
    e.over.some(o => o.type === 'music'),
    'the music was made in the second attempt',
  );
});
test('commands of an assistant run with the Node of the studio', async () => {
  const { PATH } = await import('../engine/components.mjs');
  const first = PATH()
    .split(':')
    .find(d => fs.existsSync(d + '/node'));
  assert.equal(fs.realpathSync(first + '/node'), fs.realpathSync(process.execPath));
  assert.deepEqual(fs.readdirSync(first), ['node'], 'nothing else is preferred to what the user has');
});
test('without the right to plan, commands cannot either', async () => {
  fs.writeFileSync(
    s.dir + '/data/users.json',
    JSON.stringify({ users: [{ id: 'bob', login: 'bob', rights: { generate: true }, admin: false }] }),
  );
  for (const c of [
    ['add', '{"title":"x","brief":"y","when":{"type":"now"}}'],
    ['answer', 'x', 'y'],
    ['run', 'x'],
    ['continue', 'x'],
  ]) {
    const r = await s.cli(['schedule', ...c], { env: { STUDIO_USER: 'bob', ADMIN_PANEL: 'on' } });
    assert.notEqual(r.code, 0);
    assert.doesNotMatch(r.err, /no such/i, c[0] + ' did not check the right: ' + r.err);
  }
});
test('every value of every action and tool says what it is', async () => {
  const { ACTIONS, fields } = await import('../engine/actions.mjs');
  for (const [name, a] of Object.entries(ACTIONS))
    for (const f of fields(a)) assert.ok(f.about || f.options, `${name}: ${f.name} has no description`);
  const rule = /\{.*\}/.exec(ACTIONS['schedule.preview'].in.when)[0];
  assert.equal((await ACTIONS['schedule.preview'].run({ when: JSON.parse(rule) })).next.length, 5);
});
