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
const ends = ['done', 'asked', 'failed', 'stopped'];
export function load(n) {
  const x = C.readJson(file(n), structuredClone(EMPTY)),
    m = x.messages.at(-1);
  if (m?.role === 'assistant' && m.state === 'working' && (m.pid ? !C.alive(m.pid) : Date.now() - m.at > 15000))
    Object.assign(m, { state: 'failed', error: 'The studio stopped before this was finished. Ask again to continue.' });
  return x;
}
export const busy = n => load(n).messages.at(-1)?.state === 'working';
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
    const m = x.messages.at(-1);
    if (m?.state === 'working' && busy(n))
      throw Error('The assistant is still working on this project. Wait, or stop it first.');
    if (m?.state === 'working') m.state = 'failed';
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
      { id, role: 'assistant', tool: t, text: '', steps: [], state: 'working', at: Date.now() },
    );
    x.messages = x.messages.slice(-200);
  });
  if (check) await Script.given(n, id);
  const c = spawn(process.execPath, [C.ROOT + '/video.mjs', 'turn', n, id], {
    cwd: C.ROOT,
    env: { ...process.env, STUDIO_USER: C.user(), STUDIO: '', STUDIO_RUN: '' },
    detached: true,
    stdio: 'ignore',
  });
  c.on('error', () => {});
  c.unref();
  return { id, state: 'working' };
}
export async function stop(n) {
  const m = load(n).messages.at(-1);
  if (m?.state !== 'working') throw Error('The assistant is not working on this project.');
  // Right after sending, its process may not have begun yet. Then it finds this and ends by itself.
  const pid = await change(n, x => {
    const q = x.messages.find(q => q.id === m.id);
    if (q?.state === 'working' && !q.pid) q.state = 'stopped';
    return q?.pid;
  });
  if (pid && C.alive(pid))
    try {
      process.kill(pid, 'SIGTERM');
    } catch {}
  for (let i = 0; i < 40 && busy(n); i++) await new Promise(r => setTimeout(r, 100));
  await change(n, x => {
    const q = x.messages.find(q => q.id === m.id);
    if (q?.state === 'working') Object.assign(q, { state: 'stopped', pid: undefined });
  });
}
// Everything the current user's assistants are doing
export async function stopAll() {
  const d = C.home() + '/chats';
  for (const f of fs.existsSync(d) ? fs.readdirSync(d) : [])
    if (f.endsWith('.json') && busy(f.slice(0, -5))) await stop(f.slice(0, -5)).catch(() => {});
}
export const status = (n, id) => {
  const l = load(n).messages.filter(m => m.role === 'assistant'),
    m = id ? l.find(m => m.id === id) : l.at(-1);
  if (!m) throw Error('There is no such request.');
  const { pid, ...x } = m;
  return { ...x, finished: ends.includes(m.state) };
};
// Start over: the assistant forgets this conversation, the project stays
export const clear = n => {
  if (busy(n)) throw Error('Stop the assistant first.');
  return change(n, x => {
    x.messages = [];
    x.sessions = {};
  });
};
export async function turn(n, id) {
  const x = load(n),
    i = x.messages.findIndex(m => m.id === id),
    me = x.messages[i];
  if (!me || me.state !== 'working') return;
  const u = x.messages[i - 1],
    q =
      (u.task || u.text) +
      (u.files?.length ? `\n\nThe user added these files to the project folder for this: ${u.files.join(', ')}` : ''),
    stopper = new AbortController();
  process.on('SIGTERM', () => stopper.abort());
  const put = f =>
    change(n, x => {
      const m = x.messages.find(m => m.id === id);
      if (m) f(m, x);
    });
  const on = await change(n, x => {
    const m = x.messages.find(m => m.id === id);
    if (m?.state !== 'working') return false;
    m.pid = process.pid;
    return true;
  });
  if (!on) return;
  let wait = Promise.resolve();
  const later = f => (wait = wait.then(() => put(f)).catch(() => {}));
  const paid = me.tool !== 'claude' || !!C.key('anthropic'),
    own = !!C.user() && C.ownKey(me.tool === 'claude' ? 'anthropic' : 'openrouter', 'assistant'),
    end = o =>
      wait.then(() =>
        put((m, x) => {
          Object.assign(m, o);
          delete m.pid;
          if (o.session) x.sessions[me.tool] = o.session;
          delete m.session;
        }),
      );
  const b = paid ? await Spend.begin(n, own) : { usd: null };
  if (b.error) return end({ state: 'failed', error: b.error });
  const spend = b.id;
  const r = await A.work(n, me.tool, {
    prompt: q,
    session: x.sessions[me.tool],
    usd: b.usd,
    web: true,
    chat: true,
    env: { STUDIO_CHAT: '1' },
    signal: stopper.signal,
    minutes: 120,
    onEvent: e => {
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
  if (spend) await Spend.settle(spend, r.cost || 0, { hold: 0, ...(r.guess ? { state: 'estimated' } : {}) });
  if (r.limit && Spend.left(own) > 0.05)
    r.error = `This task used its share of the spending limit, ${Spend.money(b.usd)}. Write "continue" to give it more.`;
  const text = (r.text || '').trim();
  if (u.check) await Script.checked(n, id, !stopper.signal.aborted && !r.error);
  await end({
    session: r.session,
    state: stopper.signal.aborted ? 'stopped' : r.error ? 'failed' : /\?["')*_\s]*$/.test(text) ? 'asked' : 'done',
    ...(r.error && !stopper.signal.aborted ? { error: r.error } : {}),
    ...(text ? { answer: text } : {}),
    cost: r.cost || 0,
    ended: Date.now(),
  });
}
