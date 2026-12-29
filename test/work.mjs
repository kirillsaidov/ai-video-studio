// Studios with an assistant that does what the test tells it, for the tests of long work.
// Claude Code is a small program here. What it does in a project is in a file with the project's name; what it was asked is noted.
import assert from 'node:assert/strict';
import fs from 'fs';
import { after } from 'node:test';
import { studio, sleep, ROOT } from './helpers.mjs';
const FAKE = F => `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), get = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined),
  out = x => fs.writeSync(1, JSON.stringify(x) + '\\n'), nap = ms => new Promise(r => setTimeout(r, ms));
if (!get('-p')) { if (process.stdout.isTTY) { console.log('Claude ' + get('--model') + ' ' + (get('--permission-mode') || 'asks')); setInterval(() => {}, 1000); } else { console.log('2.1.300 (Claude Code)'); process.exit(); } return; }
const prompt = get('-p'), name = process.cwd().split('/').pop(), session_id = get('--resume') || 'session-' + name;
const before = fs.existsSync('${F}/log') ? fs.readFileSync('${F}/log', 'utf8').split('\\n').filter(Boolean).map(x => JSON.parse(x)).filter(x => x.name === name).length : 0;
fs.appendFileSync('${F}/log', JSON.stringify({ name, prompt, model: get('--model'), mode: get('--permission-mode'), args: a.slice(2), session: get('--resume'), pid: process.pid, at: Date.now() }) + '\\n');
let l = {}; try { l = JSON.parse(fs.readFileSync(fs.existsSync('${F}/' + name) ? '${F}/' + name : '${F}/any')); } catch {}
// For the steps of videos made alone: what it does in the step it is given, the last entry again and again
const step = (/THIS STEP: (.*)/.exec(prompt) || [])[1], k = l.on && (l.on[step + ' ' + name] ? step + ' ' + name : step),
  nth = l.on && fs.existsSync('${F}/did-' + k) ? +fs.readFileSync('${F}/did-' + k) : 0;
if (l.on) { fs.writeFileSync('${F}/did-' + k, String(nth + 1)); l = l.on[k] || {}; if (Array.isArray(l)) l = l[Math.min(nth, l.length - 1)]; l = [l]; }
const x = Array.isArray(l) ? l[Math.min(before, l.length - 1)] : l;
(async () => {
  if (x.gone && get('--resume')) { console.error('No conversation found with session ID: ' + session_id); process.exit(1); }
  if (x.nopoint && get('--resume-session-at')) { console.error('No message found with message.uuid of: ' + get('--resume-session-at')); process.exit(1); }
  if (x.deaf) process.on('SIGTERM', () => {});
  out({ type: 'system', subtype: 'init', session_id, model: 'claude-' + (get('--model') || 'opus') + '-5-6', permissionMode: x.mode || get('--permission-mode'), apiKeySource: 'none' });
  for (const t of x.refused || []) { out({ type: 'assistant', message: { id: 'r' + t, content: [{ type: 'tool_use', id: 'u' + t, name: 'Bash', input: { command: t } }] } }); out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u' + t, is_error: true, content: 'Permission to use Bash has been denied. Other text.' }] } }); }
  for (const t of x.steps || []) { out({ type: 'assistant', message: { id: 'm' + t, content: [{ type: 'tool_use', name: 'Bash', input: { command: t } }] } }); await nap(60); }
  if (x.reset) out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: Math.round((Date.now() + x.reset) / 1000) } });
  if (x.die) process.kill(process.pid, 'SIGKILL');
  await nap(x.wait || 0);
  while (x.hold && !fs.existsSync('${F}/go-' + name)) await nap(50);
  for (const [f, t] of Object.entries(x.write || {})) { fs.mkdirSync(require('path').dirname(require('path').resolve(f)), { recursive: true }); fs.writeFileSync(f, typeof t === 'string' ? t : JSON.stringify(t)); }
  for (const c of x.run || []) { const r = require('child_process').spawnSync(process.execPath, ['${ROOT}/video.mjs', ...c], { encoding: 'utf8' }); fs.appendFileSync('${F}/ran', JSON.stringify({ c, code: r.status, out: r.stdout + r.stderr }) + '\\n'); }
  if (x.late) fs.writeFileSync('late.txt', 'late');
  out({ type: 'assistant', uuid: 'point-' + before, message: { id: 'e', content: [] } });
  out({ type: 'result', subtype: 'success', is_error: !!x.error, result: x.error || x.answer || 'Finished with ' + name + '.', session_id });
  process.exit(x.error ? 1 : 0);
})();
`;
// OpenCode as well: `run --format json --model m [--session id] prompt`
const OPEN = F => `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), get = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
if (a[0] !== 'run') { process.stdout.write('OpenCode ' + JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}').model + '\\n'); setInterval(() => {}, 1000); }
else {
  const name = process.cwd().split('/').pop();
  fs.appendFileSync('${F}/log', JSON.stringify({ name, tool: 'opencode', rules: JSON.parse(process.env.OPENCODE_CONFIG_CONTENT).permissions, prompt: a.at(-1), model: get('--model'), session: get('--session'), at: Date.now() }) + '\\n');
  const no = fs.existsSync('${F}/' + name) ? JSON.parse(fs.readFileSync('${F}/' + name, 'utf8')).refused || [] : [];
  for (const x of [...no.map(c => ({ type: 'tool_use', sessionID: 'o-' + name, part: { tool: 'shell', state: { input: { command: c }, error: 'Permission denied: shell' } } })), { type: 'text', sessionID: 'o-' + name, part: { text: 'OpenCode is done with ' + name + '.' } }, { type: 'step_finish', sessionID: 'o-' + name, part: { cost: 0.001 } }]) console.log(JSON.stringify(x));
}
`;
const open = [];
after(async () => {
  for (const s of open) {
    await s.halt();
    kill(s);
    await s.close();
  }
});
export async function make(set = {}, env = {}) {
  const s = await studio({ start: false, env: { STUDIO_TICK: '200', STUDIO_MINUTE: '400', ...env } }),
    F = s.dir + '/fake';
  open.push(s);
  fs.mkdirSync(F + '/bin', { recursive: true });
  fs.writeFileSync(F + '/bin/claude', FAKE(F), { mode: 0o755 });
  fs.writeFileSync(F + '/bin/opencode', OPEN(F), { mode: 0o755 });
  s.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.HOME + '/.cache/ms-playwright';
  Object.assign(s.env, { PATH: F + '/bin:' + s.env.PATH, HOME: s.dir });
  fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify({ 'assistant.tool': 'claude', ...set }));
  await s.launch();
  s.act = async (a, x = {}) => {
    const r = await s.api('do/' + a, x);
    if (r.error && r.status !== 200) throw Error(r.error);
    return r;
  };
  s.does = (n, x) => fs.writeFileSync(`${F}/${n}`, JSON.stringify(x));
  s.go = n => fs.writeFileSync(`${F}/go-${n}`, '');
  s.asked = n =>
    fs.existsSync(F + '/log')
      ? fs
          .readFileSync(F + '/log', 'utf8')
          .split('\n')
          .filter(Boolean)
          .map(x => JSON.parse(x))
          .filter(x => !n || x.name === n)
      : [];
  s.ask = async (n, x, text = 'Do this') => {
    if (x) s.does(n, x);
    if (!fs.existsSync(s.video(n))) await s.act('projects.create', { name: n });
    return s.act('assistant.ask', { project: n, text });
  };
  s.state = async n => (await s.act('assistant.status', { project: n })).state;
  s.raw = n => JSON.parse(fs.readFileSync(`${s.dir}/data/chats/${n}.json`)).messages.at(-1);
  s.until = async (n, st, ms = 20000) => {
    let is;
    for (const e = Date.now() + ms; Date.now() < e; await sleep(40))
      if ((is = await s.state(n)) === st) return s.act('assistant.status', { project: n });
    assert.fail(`${n} is ${is}, not ${st}: ${JSON.stringify(s.raw(n))}`);
  };
  // Nothing of one test holds up the next
  s.rest = async () => {
    for (const x of (await s.act('work.list', { brief: true })).items)
      if (x.type === 'assistant' && x.group !== 'ended')
        await s.act('assistant.stop', { project: x.project }).catch(() => {});
  };
  s.when = async (f, what, ms = 20000) => {
    for (const e = Date.now() + ms; Date.now() < e; await sleep(40)) if (await f()) return;
    assert.fail('never: ' + what);
  };
  return s;
}
// Everything the studio of a test has started, found by its data folder
export const kill = (s, sig = 'SIGKILL') => {
  for (const p of fs.readdirSync('/proc').filter(p => /^\d+$/.test(p) && +p !== process.pid))
    try {
      if (fs.readFileSync(`/proc/${p}/environ`, 'utf8').includes(`DATA_DIR=${s.dir}/data`)) process.kill(+p, sig);
    } catch {}
};
