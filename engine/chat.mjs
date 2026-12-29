// Requests to the assistant inside the studio, without a terminal: from the chat in the page, or from another AI over MCP.
// Each request runs in a process of its own (node video.mjs turn ...), so it goes on when the page is closed. chats/<project>.json keeps the conversation.
import fs from 'fs';
import { spawn } from 'child_process';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Script from './script.mjs';
import * as A from './assistants.mjs';
import * as Spend from './spend.mjs';
import * as U from './users.mjs';
import * as D from './dates.mjs';
import * as Zone from './zone.mjs';
const file = n => `${C.home()}/chats/${n}.json`,
  EMPTY = { messages: [], sessions: {} },
  change = (n, f) => {
    fs.mkdirSync(C.home() + '/chats', { recursive: true });
    return C.locked(file(n) + '.lock', () => {
      const x = C.readJson(file(n), structuredClone(EMPTY)),
        r = f(x);
      C.saveJson(file(n), x);
      return r;
    });
  };
// A request is waiting (in line), working, or paused (an error that passes by itself). It ends as done, asked, failed or stopped.
const ends = ['done', 'asked', 'failed', 'stopped'],
  OPEN = ['waiting', 'working', 'paused'],
  CUT = 'The computer or the studio stopped in the middle of the work.';
const gone = m => m.state === 'working' && (m.pid ? !C.alive(m.pid, m.born) : Date.now() - (m.from || m.at) > 15000);
// As it is right now: one whose process is gone waits to go on
const now = m => (gone(m) ? { ...m, state: m.halt ? 'stopped' : 'waiting', why: CUT, pid: undefined } : m);
export function load(n) {
  const x = C.readJson(file(n), structuredClone(EMPTY)),
    m = x.messages.at(-1);
  if (m?.role === 'assistant') x.messages[x.messages.length - 1] = now(m);
  return x;
}
// The last request of every project of the current user. Files that did not change are not read again.
const kept = new Map();
export function latest() {
  const d = C.home() + '/chats',
    l = [];
  for (const f of fs.existsSync(d) ? fs.readdirSync(d) : []) {
    if (!f.endsWith('.json')) continue;
    const n = f.slice(0, -5),
      s = fs.statSync(`${d}/${f}`, { throwIfNoEntry: false });
    if (!s || !L.exists(n)) continue;
    let k = kept.get(`${d}/${f}`);
    if (k?.sig !== `${s.mtimeMs} ${s.size} ${s.ino}`) {
      const ms = C.readJson(`${d}/${f}`, EMPTY).messages || [];
      k = {
        sig: `${s.mtimeMs} ${s.size} ${s.ino}`,
        m: ms.at(-1)?.role === 'assistant' ? ms.at(-1) : null,
        text: ms.at(-2)?.text || '',
      };
      kept.set(`${d}/${f}`, k);
    }
    if (k.m) l.push({ project: n, text: k.text, m: now(k.m) });
  }
  return l;
}
export const busy = n => load(n).messages.at(-1)?.state === 'working';
export const open = n => OPEN.includes(load(n).messages.at(-1)?.state);
// Why a request is not working at the moment, in words
export function why(m) {
  if (m.state === 'waiting')
    return m.why ? `${m.why} It goes on as soon as there is room.` : 'Waiting for another assistant to finish.';
  return m.state === 'paused' ? `${m.why} It goes on by itself at ${D.recent(m.until, Zone.home())}.` : '';
}
// Which assistant may work for this user, and why not
export function tool(want) {
  const id = want || C.get('assistant.tool');
  if (!Object.hasOwn(A.ASSISTANTS, id)) throw Error('There is no such assistant.');
  const no = A.blocked(id);
  if (no) throw Error(no);
  return id;
}
// task = what the assistant is told, when it is more than what the conversation shows; check = it looks at the changes of the script
export async function ask(
  n,
  text,
  /** @type {{with?: string, files?: string[], task?: string, check?: boolean}} */ {
    with: want,
    files = [],
    task,
    check,
  } = {},
) {
  if (Spend.unattended()) throw Error('This is not possible while a scheduled video is being made.');
  text = String(text || '').trim();
  if (!text) throw Error('Write what the assistant should do.');
  if (text.length > 20000) throw Error('This is too long. Put the details into a file of the project.');
  if (!L.exists(n)) throw Error(`There is no project called "${n}".`);
  const t = tool(want);
  if (C.key('anthropic') || t === 'opencode') U.need('generate');
  const id = crypto.randomUUID().slice(0, 8);
  await change(n, x => {
    if (OPEN.includes(x.messages.at(-1)?.state) && open(n))
      throw Error('The assistant is still working on this project. Wait, or stop it first.');
    x.messages.push(
      {
        id: id + 'q',
        role: 'user',
        text,
        ...(task ? { task } : {}),
        ...(check ? { check } : {}),
        ...(files.length ? { files } : {}),
        at: Date.now(),
      },
      { id, role: 'assistant', tool: t, text: '', steps: [], state: 'waiting', at: Date.now() },
    );
    x.messages = x.messages.slice(-200);
  });
  if (check) await Script.given(n, id);
  await beat();
  return { id, state: load(n).messages.find(m => m.id === id)?.state };
}
// Go on with a request that is paused, or that was stopped or failed. It continues in the same conversation.
export async function resume(n) {
  if (Spend.unattended()) throw Error('This is not possible while a scheduled video is being made.');
  const m = load(n).messages.at(-1);
  if (m?.role !== 'assistant' || !['paused', 'failed', 'stopped', 'waiting'].includes(m.state))
    throw Error('There is nothing to continue in this project.');
  const t = tool(m.tool);
  if (C.key('anthropic') || t === 'opencode') U.need('generate');
  const check = await change(n, x => {
    const q = x.messages.at(-1);
    if (q.id !== m.id || (q.state === 'working' && !gone(q))) return;
    if (['failed', 'stopped'].includes(q.state)) for (const k of ['tries', 'since', 'cut', 'worked']) delete q[k];
    for (const k of ['error', 'answer', 'ended', 'until', 'why', 'halt', 'pid', 'born']) delete q[k];
    if (q.from) q.again = true;
    q.state = 'waiting';
    return x.messages.at(-2)?.check;
  });
  if (check) await Script.given(n, m.id);
  await beat();
  return { id: m.id, state: load(n).messages.at(-1)?.state };
}
export async function stop(n) {
  const m = load(n).messages.at(-1);
  if (!OPEN.includes(m?.state)) throw Error('The assistant is not working on this project.');
  // `halt` tells its process that a person stopped it: the end of the computer sends the same signal.
  // Right after sending, its process may not have begun yet. Then it finds this and ends by itself.
  const p = await change(n, x => {
    const q = x.messages.find(q => q.id === m.id);
    if (!OPEN.includes(q?.state)) return {};
    q.halt = true;
    if (q.state === 'working' && q.pid && !gone(q)) return { pid: q.pid, born: q.born };
    settle(q, { state: 'stopped' });
    return {};
  });
  if (p.pid && C.alive(p.pid, p.born))
    try {
      process.kill(p.pid, 'SIGTERM');
    } catch {}
  for (let i = 0; i < 40 && busy(n); i++) await new Promise(r => setTimeout(r, 100));
  await change(n, x => {
    const q = x.messages.find(q => q.id === m.id);
    if (OPEN.includes(q?.state)) settle(q, { state: 'stopped' });
  });
  await beat();
}
// The end of a request, or a break in it
function settle(m, o) {
  // Of one that was cut off, only the time until its last sign of life: the computer may have been off since
  if (m.pid && m.from) m.worked = (m.worked || 0) + Math.max(0, (gone(m) ? m.last || m.from : Date.now()) - m.from);
  for (const k of ['pid', 'born', 'kid', 'halt']) delete m[k];
  if (o.state !== 'paused') for (const k of ['until', 'why']) delete m[k];
  Object.assign(m, ends.includes(o.state) ? { ended: Date.now() } : {}, o);
}
// Everything the current user's assistants are doing
export async function stopAll() {
  for (const { project, m } of latest()) if (OPEN.includes(m.state)) await stop(project).catch(() => {});
}
// ---- the line: starts what is next, goes on with what was paused or cut off. The studio calls this every few seconds for all users.
// Other processes start only what belongs to their own user: a key in their environment must not pay for anybody else.
const users = () => {
  const l = U.PANEL
    ? U.all()
        .map(u => u.id)
        .filter(id => U.actor(id))
    : [''];
  return [...new Set([...l, ...(!U.PANEL || U.actor(C.user()) ? [C.user()] : [])])];
};
// A scheduled video that is being made is an assistant too, but never waits for others here
const making = () => {
  const d = C.home() + '/runs';
  return (fs.existsSync(d) ? fs.readdirSync(d) : []).filter(f => {
    const r = f.endsWith('.json') ? C.readJson(`${d}/${f}`, {}) : {};
    return r.state === 'running' && !r.paused && r.pid && C.alive(r.pid, r.born);
  }).length;
};
export const beat = (all = false) =>
  C.locked(C.DATA + '/line.lock', async () => {
    const max = C.get('studio.assistants'),
      me = C.user(),
      line = [],
      on = new Map();
    for (const u of users())
      await C.asUser(u, async () => {
        on.set(u, making());
        for (const { project: n, m } of latest()) {
          if (m.state === 'working' && !gone(m)) on.set(u, on.get(u) + 1);
          if (!['waiting', 'paused'].includes(m.state)) {
            if (m.halt) await put(n, m.id, q => gone(q) && settle(q, { state: 'stopped' }));
            continue;
          }
          if (!all && u !== me) continue;
          const s = await put(n, m.id, q => {
            if (gone(q)) cutOff(q);
            if (q.state === 'paused' && q.until <= Date.now()) q.state = 'waiting';
            return q.state;
          });
          if (s === 'waiting') line.push({ u, n, id: m.id, at: m.at });
        }
      });
    const busy = () => [...on.values()].reduce((a, b) => a + b, 0);
    while (line.length && busy() < max) {
      // Users take turns; of one user, the oldest first
      line.sort((a, b) => on.get(a.u) - on.get(b.u) || a.at - b.at);
      const { u, n, id } = line.shift();
      await C.asUser(u, async () => {
        if (await launch(n, id)) on.set(u, on.get(u) + 1);
      });
    }
  });
const put = (n, id, f) =>
  change(n, x => {
    const m = x.messages.find(m => m.id === id);
    return m ? f(m, x) : undefined;
  });
// A request whose process is gone. One that is cut off again and again without a new step may itself be the reason, so it is given up.
function cutOff(m) {
  const { kid, went } = m;
  if (kid && C.born(kid.pid) === kid.born && kid.born)
    try {
      process.kill(-kid.pid, 'SIGKILL');
    } catch {}
  m.cut = (m.did || 0) > (went || 0) ? 1 : (m.cut || 0) + 1;
  if (m.halt) return settle(m, { state: 'stopped' });
  if (m.cut >= 3)
    return settle(m, {
      state: 'failed',
      error: 'It was cut off three times at the same place, so it does not go on by itself.',
    });
  settle(m, { state: 'waiting', why: CUT });
  if (m.from) m.again = true;
}
async function launch(n, id) {
  // What was allowed when it was sent may not be any more
  let no = '';
  try {
    const t = tool(load(n).messages.find(m => m.id === id)?.tool);
    if (C.key('anthropic') || t === 'opencode') U.need('generate');
  } catch (e) {
    no = e.message;
  }
  const on = await put(n, id, m => {
    if (m.state !== 'waiting') return false;
    if (no) return (settle(m, { state: 'failed', error: no }), false);
    Object.assign(m, { state: 'working', from: Date.now(), again: !!m.again });
    delete m.why;
    return true;
  });
  if (!on) return false;
  const c = spawn(process.execPath, [C.ROOT + '/video.mjs', 'turn', n, id], {
    cwd: C.ROOT,
    env: { ...process.env, STUDIO_USER: C.user(), STUDIO: '', STUDIO_RUN: '', STUDIO_CHAT: '' },
    detached: true,
    stdio: 'ignore',
  });
  c.on('error', () => {});
  c.unref();
  return true;
}
// Without what only the studio needs
export const shown = ({ pid, born, kid, task, went, did, last, halt, ...m }) => ({
  ...m,
  ...(why(m) ? { why: why(m) } : {}),
});
export const status = (n, id) => {
  const l = load(n).messages.filter(m => m.role === 'assistant'),
    m = id ? l.find(m => m.id === id) : l.at(-1);
  if (!m) throw Error('There is no such request.');
  return { ...shown(m), finished: ends.includes(m.state) };
};
// Start over: the assistant forgets this conversation, the project stays
export const clear = n => {
  if (open(n)) throw Error('Stop the assistant first.');
  return change(n, x => {
    x.messages = [];
    x.sessions = {};
  });
};
const HOURS = 12;
export async function turn(n, id) {
  const x = load(n),
    i = x.messages.findIndex(m => m.id === id),
    me = x.messages[i],
    u = x.messages[i - 1],
    stopper = new AbortController();
  if (!me || me.state !== 'working') return;
  process.on('SIGTERM', () => stopper.abort());
  const on = await put(n, id, m => {
    if (m.state !== 'working' || m.halt) return false;
    Object.assign(m, C.me(), { went: m.did || 0 });
    return true;
  });
  if (!on) return;
  let wait = Promise.resolve();
  const later = f => (wait = wait.then(() => put(n, id, f)).catch(() => {}));
  const paid = me.tool !== 'claude' || !!C.key('anthropic'),
    own = !!C.user() && C.ownKey(me.tool === 'claude' ? 'anthropic' : 'openrouter', 'assistant'),
    end = async o => {
      await wait;
      await put(n, id, m => settle(m, o));
      await beat();
    };
  const q =
    (me.again
      ? 'You were interrupted before this was finished. Look at what is already done, then finish all of it, without doing anything twice:\n\n'
      : '') +
    (u.task || u.text) +
    (u.files?.length ? `\n\nThe user added these files to the project folder for this: ${u.files.join(', ')}` : '');
  // After an error that passes by itself. A step forward since the last one starts the count again.
  const pause = p => {
    const m = load(n).messages.find(m => m.id === id),
      on = (m.did || 0) > (m.went || 0),
      since = (!on && m.since) || Date.now(),
      tries = on ? 0 : m.tries || 0,
      until = A.again(p, tries);
    if (Math.max(Date.now(), p.until || 0) - since > A.DAY)
      return end({
        state: 'failed',
        error: `${p.why} ${p.until ? `It is reset at ${D.recent(p.until, Zone.home())}, which is more than a day away.` : 'It did not work for a whole day.'} Continue when it is possible again.`,
      });
    return end({ state: 'paused', why: p.why, until, since, tries: tries + 1, again: true });
  };
  const b = paid ? await Spend.begin(n, own) : { usd: null };
  if (b.error) return b.wait ? pause({ kind: 'busy', why: b.error }) : end({ state: 'failed', error: b.error });
  const spend = b.id;
  const work = session =>
    A.work(n, me.tool, {
      prompt: q,
      session,
      usd: b.usd,
      web: true,
      chat: true,
      env: { STUDIO_CHAT: '1' },
      signal: stopper.signal,
      minutes: Math.max(1, HOURS * 60 - (me.worked || 0) / 6e4),
      quiet: 60,
      onStart: kid => later(m => (m.kid = kid)),
      onSession: s => later((m, x) => (x.sessions[me.tool] = s)),
      onEvent: e => {
        if (e.text || e.tool) later(m => Object.assign(m, { did: (m.did || 0) + 1, last: Date.now() }));
        if (e.text) later(m => (m.text = (m.text ? m.text + '\n\n' : '') + e.text));
        else if (e.tool)
          later(m => {
            m.steps = [
              ...m.steps,
              { tool: e.tool, about: A.stepAbout(e.tool, e.input, e.fault), bad: !!e.fault || undefined },
            ].slice(-100);
          });
      },
      onCost: c => {
        if (!spend) return false;
        Spend.settle(spend, c);
        return Spend.over(spend, c, own);
      },
    }).catch(e => ({ error: C.hide(e.message) }));
  let r = await work(x.sessions[me.tool]);
  // A conversation that is no longer there would fail every time
  if (
    x.sessions[me.tool] &&
    !stopper.signal.aborted &&
    /(no|not find|unknown|missing).{0,20}(conversation|session)|(conversation|session).{0,40}not found/i.test(
      r.error || '',
    )
  )
    r = await work(undefined);
  if (spend) await Spend.settle(spend, r.cost || 0, { hold: 0, ...(r.guess ? { state: 'estimated' } : {}) });
  await wait;
  // When the computer shuts down, the assistant can be ended a moment before this process
  if (r.killed && !stopper.signal.aborted) await new Promise(r => setTimeout(r, 1000));
  const cost = (me.cost || 0) + (r.cost || 0);
  if ((stopper.signal.aborted || r.killed) && !load(n).messages.find(m => m.id === id)?.halt) {
    await put(n, id, m => {
      m.cost = cost;
      cutOff(m);
    });
    return stopper.signal.aborted ? undefined : beat();
  }
  if (r.pause && !stopper.signal.aborted) {
    await put(n, id, m => (m.cost = cost));
    return pause(r.pause);
  }
  if (r.limit && Spend.left(own) > 0.05)
    r.error = `This task used its share of the spending limit, ${Spend.money(b.usd)}. Continue gives it more.`;
  const text = (r.text || '').trim();
  if (u.check) await Script.checked(n, id, !stopper.signal.aborted && !r.error);
  await end({
    state: stopper.signal.aborted ? 'stopped' : r.error ? 'failed' : /\?["')*_\s]*$/.test(text) ? 'asked' : 'done',
    ...(r.error && !stopper.signal.aborted ? { error: r.error } : {}),
    ...(text ? { answer: text } : {}),
    cost,
  });
}
