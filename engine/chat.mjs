// Requests to the assistant inside the studio, without a terminal: from the chat in the page, or from another AI over MCP.
// Each request runs in a process of its own (node video.mjs turn ...), so it goes on when the page is closed. chats/<project>.json keeps the conversation.
import fs from 'fs';
import { spawn } from 'child_process';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Script from './script.mjs';
import * as Ver from './versions.mjs';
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
// ---- jobs. One works in the conversation of its video: each step is a message there, written by the runner (runner.mjs).
const files = new Map();
const jobs = () => {
  const d = C.home() + '/runs',
    l = [];
  for (const f of fs.existsSync(d) ? fs.readdirSync(d) : []) {
    const at = `${d}/${f}`,
      s = f.endsWith('.json') && fs.statSync(at, { throwIfNoEntry: false });
    if (!s) continue;
    const sig = `${s.mtimeMs} ${s.size} ${s.ino}`;
    if (files.get(at)?.sig !== sig) files.set(at, { sig, r: C.readJson(at, {}) });
    l.push(files.get(at).r);
  }
  return l;
};
// The job of a project that is not finished. holds = messages wait for the end of its step; asks = the next message is its answer
export function jobOf(n) {
  const r = jobs()
    .filter(r => r.project === n && r.state !== 'done')
    .sort((a, b) => b.created - a.created)[0];
  if (!r) return null;
  const s = r.series ? C.readJson(`${C.home()}/series/${r.series}.json`, null) : null;
  if (s?.dropped?.includes(r.id)) return null;
  const works = r.state === 'running' && !!r.pid && C.alive(r.pid, r.born),
    asks = r.state === 'waiting' && s?.phase !== 'stopped' && !['recordings', 'chat'].includes(r.question?.need);
  return { run: r, works, asks, holds: works || asks };
}
// While a job works, asks or is next in line, its assistant answers in the conversation, whatever is chosen for the project
const worker = n => {
  const j = jobOf(n);
  return j && (j.holds || j.run.state === 'queued')
    ? { tool: j.run.assistant || C.get('assistant.tool'), model: j.run.model }
    : null;
};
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
      const all = C.readJson(`${d}/${f}`, EMPTY),
        ms = all.messages || [];
      k = {
        sig: `${s.mtimeMs} ${s.size} ${s.ino}`,
        m: ms.at(-1)?.role === 'assistant' ? ms.at(-1) : null,
        text: ms.at(-2)?.text || '',
        queue: all.queue?.length || 0,
      };
      kept.set(`${d}/${f}`, k);
    }
    if (k.m) l.push({ project: n, text: k.text, m: now(k.m), queue: k.queue });
  }
  return l;
}
export const busy = n => load(n).messages.at(-1)?.state === 'working';
// Messages that wait in the queue start one after another, as long as each ends well. After a question, a problem or Stop they hold.
const due = (x, n) => {
  const m = x.messages.at(-1);
  if (!x.queue?.length || !m || OPEN.includes(m.state)) return false;
  const j = jobOf(n);
  if (j?.holds) return false;
  return m.job ? !['stopped', 'failed'].includes(j?.run.state) : m.state === 'done';
};
export const open = n => {
  const x = load(n);
  return OPEN.includes(x.messages.at(-1)?.state) || due(x, n);
};
// Why a request is not working at the moment, in words
export function why(m) {
  if (m.state === 'waiting')
    return m.why ? `${m.why} It goes on as soon as there is room.` : 'Waiting for another assistant to finish.';
  return m.state === 'paused' ? `${m.why} It goes on by itself at ${D.recent(m.until, Zone.home())}.` : '';
}
// ---- the assistant and the model of a project: chosen in its chat, otherwise as in Settings
const known = id => {
  if (!Object.hasOwn(A.ASSISTANTS, id)) throw Error('There is no such assistant.');
  return id;
};
const recent = () => C.home() + '/models.json';
export const assistants = n => {
  const x = load(n),
    c = x.choice || {};
  return A.all(c).map(a => ({
    ...a,
    mode: A.modeFor(a.id, x.mode),
    modes: A.modesOf(a.id),
    warn: C.SETTINGS.find(s => s.name === `assistant.${a.id}.mode`).warn,
    ...(x.mode ? { ownMode: true } : {}),
    ...(a.current && c.tool ? { own: true } : {}),
    ...(a.id === 'opencode' ? { recent: C.readJson(recent(), []) } : {}),
  }));
};
// The same for a job, before there is a project
export const forJobs = () =>
  A.all().map(a => ({
    ...a,
    // Reading alone makes no video
    mode: A.jobMode(a.id, A.modeFor(a.id)),
    modes: A.modesOf(a.id).filter(m => m.id !== 'plan'),
    warn: C.SETTINGS.find(s => s.name === `assistant.${a.id}.mode`).warn,
    ...(a.id === 'opencode' ? { recent: C.readJson(recent(), []) } : {}),
  }));
// Without anything, the project follows Settings again
export async function choose(n, id, model) {
  if (id) known(id);
  if (!id && model !== undefined) id = load(n).choice?.tool || C.get('assistant.tool');
  if (model !== undefined) model = A.modelFor(id, model);
  await change(n, x => {
    if (id) x.choice = { tool: id, ...(model !== undefined ? { model } : {}) };
    else delete x.choice;
  });
  if (id === 'opencode' && model)
    await C.locked(recent() + '.lock', () =>
      C.saveJson(recent(), [model, ...C.readJson(recent(), []).filter(m => m !== model)].slice(0, 5)),
    );
  return { assistants: assistants(n) };
}
// What it may do in this project. Without a choice, the project follows Settings.
export async function permit(n, mode) {
  if (mode) {
    const t = load(n).choice?.tool || C.get('assistant.tool'),
      m = A.modesOf(t).find(m => m.id === mode);
    if (!m) throw Error(`Choose one of ${Object.keys(C.MODES).join(', ')}.`);
    if (m.off) throw Error(`"${m.text}" is not possible. ${m.off}.`);
  }
  await change(n, x => {
    if (mode) x.mode = mode;
    else delete x.mode;
  });
  return { assistants: assistants(n) };
}
// Which one works on a request, with which model
function which(n, want, model) {
  const c = load(n).choice || {},
    id = known(want || c.tool || C.get('assistant.tool'));
  return { id, model: A.modelFor(id, model ?? (id === c.tool ? c.model : undefined)) };
}
// Which assistant may work for this user, and why not
export function tool(id, model) {
  const no = A.blocked(known(id), A.modelFor(id, model));
  if (no) throw Error(no);
  return id;
}
// Whether this can be asked, and who works on it
function allowed(n, text, want, model) {
  if (Spend.unattended()) throw Error('This is not possible while a scheduled video is being made.');
  text = String(text || '').trim();
  if (!text) throw Error('Write what the assistant should do.');
  if (text.length > 20000) throw Error('This is too long. Put the details into a file of the project.');
  if (!L.exists(n)) throw Error(`There is no project called "${n}".`);
  const w = which(n, want, model);
  tool(w.id, w.model);
  if (C.key('anthropic') || w.id === 'opencode') U.need('generate');
  return [w, text];
}
const idle = (n, x) => {
  const j = jobOf(n);
  if (j?.works) throw Error('A job is working on this video. Put the message in the queue, or stop the job first.');
  if (j?.asks) throw Error('The job of this video waits for an answer. Answer it first.');
  if (OPEN.includes(x.messages.at(-1)?.state) && OPEN.includes(load(n).messages.at(-1)?.state))
    throw Error('The assistant is still working on this project. Wait, or stop it first.');
};
// How the video is before a request, to go back to. Without room for it the request is still worked on.
const keep = (n, text) => {
  const s = text.replace(/\s+/g, ' ');
  return Ver.before(n, `Before "${s.length > 60 ? s.slice(0, 59).trim() + '…' : s}"`).catch(() => undefined);
};
// A request and its reply. left = the video may hold parts of an attempt that was taken out of the conversation
function push(x, id, w, { text, task, check, files, before, left, job }) {
  const at = Date.now();
  x.messages.push(
    {
      id: id + 'q',
      role: 'user',
      text,
      ...(task ? { task } : {}),
      ...(check ? { check } : {}),
      ...(files?.length ? { files } : {}),
      ...(before ? { before } : {}),
      ...(left ? { left } : {}),
      ...(job ? { job } : {}),
      at,
    },
    {
      id,
      role: 'assistant',
      ...(job ? { job } : {}),
      tool: w.id,
      model: w.model,
      text: '',
      steps: [],
      state: 'waiting',
      at,
    },
  );
  x.messages = x.messages.slice(-200);
}
// task = what the assistant is told, when it is more than what the conversation shows; check = it looks at the changes of the script
export async function ask(
  n,
  text,
  /** @type {{with?: string, model?: string, files?: string[], task?: string, check?: boolean, queue?: boolean}} */ {
    with: want,
    model,
    files = [],
    task,
    check,
    queue,
  } = {},
) {
  const by = want ? null : worker(n),
    [w, said] = allowed(n, text, want || by?.tool, model ?? by?.model),
    id = crypto.randomUUID().slice(0, 8);
  if (queue) {
    // One that could give itself new work would never stop
    if (process.env.STUDIO_AI)
      throw Error('Only the user can add to the queue. Do what they asked for in this message.');
    const place = await change(n, x => {
      if (!OPEN.includes(load(n).messages.at(-1)?.state) && !due(x, n) && !jobOf(n)?.holds) return 0;
      const l = (x.queue ??= []);
      if (l.length >= 50) throw Error('There are already 50 messages waiting.');
      return l.push({
        id,
        text: said,
        ...(files.length ? { files } : {}),
        ...(want ? { with: want } : {}),
        ...(model !== undefined ? { model } : {}),
        at: Date.now(),
      });
    });
    if (place) {
      await beat();
      return { id, queued: place };
    }
  }
  const before = await keep(n, said);
  await change(n, x => {
    idle(n, x);
    push(x, id, w, { text: said, task, check, files, before });
  });
  if (check) await Script.given(n, id);
  await beat();
  return { id, state: load(n).messages.find(m => m.id === id)?.state };
}
// Change an earlier message and send it again. It and everything after it leave the conversation, also what the assistant remembers of it.
// restore = the video goes back to how it was before that message
export async function edit(
  n,
  id,
  /** @type {{text?: string, files?: string[], restore?: boolean}} */ { text, files, restore } = {},
) {
  const of = x => {
    const i = id
      ? x.messages.findIndex(m => m.role === 'user' && (m.id === id || m.id === id + 'q'))
      : x.messages.findLastIndex(m => m.role === 'user');
    if (i < 0) throw Error('This message is no longer in the conversation.');
    if (!editable(x.messages[i]))
      throw Error('The studio wrote this message, so it cannot be edited. Send a new one instead.');
    return i;
  };
  const was = load(n),
    [w, said] = allowed(n, text ?? was.messages[of(was)].text),
    next = crypto.randomUUID().slice(0, 8);
  idle(n, was);
  const before = restore ? null : await keep(n, said);
  const removed = await C.locked(file(n) + '.lock', async () => {
    const x = C.readJson(file(n), structuredClone(EMPTY));
    idle(n, x);
    const i = of(x),
      u = x.messages[i],
      changed = !!u.before && Ver.differ(n, [u.before]).has(u.before);
    if (restore && !u.before) throw Error('How the video was before this message was not kept. See versions.list.');
    if (restore) await Ver.restore(n, u.before);
    const gone = x.messages.splice(i);
    for (const t of Object.keys(A.ASSISTANTS)) {
      const took = m => m.role === 'assistant' && m.tool === t && !m.job?.apart && (m.from || m.ended);
      if (!gone.some(took)) continue;
      // Back to its last answer that stays. Without such a place it begins anew, and is told what was said (missed).
      const spot = x.messages.findLast(took)?.spot;
      x.points ??= {};
      delete x.sessions[t];
      delete x.points[t];
      if (spot) [x.sessions[t], x.points[t]] = [spot.session, spot.id];
    }
    push(x, next, w, {
      text: said,
      files: files ?? u.files,
      before: restore ? u.before : before,
      left: changed && !restore,
    });
    C.saveJson(file(n), x);
    return gone.length;
  });
  await beat();
  return { id: next, removed, state: load(n).messages.find(m => m.id === next)?.state };
}
// ---- messages that wait for their turn
const waits = (x, id) => {
  const i = (x.queue || []).findIndex(q => q.id === id);
  if (i < 0) throw Error('This message is not waiting any more.');
  return i;
};
const listed = (n, x = load(n)) => {
  const l = x.queue || [],
    m = x.messages.at(-1),
    j = l.length ? jobOf(n) : null,
    // After a job that was stopped, its last step may have ended well
    why = (!m || m.job) && ['stopped', 'failed'].includes(j?.run.state) ? j.run.state : m?.state;
  return {
    queue: l.map((q, i) => ({ ...q, place: i + 1 })),
    // It starts only when the user answers or continues
    ...(l.length && ends.includes(why) && !j?.holds && !due(x, n) ? { held: why } : {}),
  };
};
export { listed as queue };
export async function requeue(
  n,
  id,
  /** @type {{text?: string, files?: string[], place?: number}} */ { text, files, place } = {},
) {
  if (text !== undefined) [, text] = allowed(n, text);
  await change(n, x => {
    const i = waits(x, id),
      q = x.queue[i];
    if (text !== undefined) q.text = text;
    if (files?.length) q.files = files;
    else if (files) delete q.files;
    if (place === undefined) return;
    if (!Number.isInteger(place) || place < 1) throw Error('The place is a number from 1.');
    x.queue.splice(i, 1);
    x.queue.splice(Math.min(place - 1, x.queue.length), 0, q);
  });
  return listed(n);
}
export async function unqueue(n, id) {
  await change(n, x => void x.queue?.splice(waits(x, id), 1));
  return listed(n);
}
// The first one that waits becomes a request. now = also after a question, a problem or Stop.
async function next(n, now = false, by = null) {
  const first = load(n).queue?.[0];
  if (!first) return null;
  by ||= worker(n);
  const w = which(n, first.with || by?.tool, first.model ?? (first.with ? undefined : by?.model)),
    before = await keep(n, first.text);
  return change(n, x => {
    const q = x.queue?.[0];
    if (!q || q.id !== first.id || OPEN.includes(x.messages.at(-1)?.state) || !(now || due(x, n))) return null;
    x.queue.shift();
    push(x, q.id, w, {
      text: q.text,
      // A file can be deleted while the message waits
      files: q.files?.filter(f => !f.includes('/') || f.startsWith('footage:') || fs.existsSync(`${L.dir(n)}/${f}`)),
      before,
    });
    return q.id;
  });
}
export async function goOn(n) {
  if (Spend.unattended()) throw Error('This is not possible while a scheduled video is being made.');
  if (!load(n).queue?.length) throw Error('No message is waiting in this project.');
  idle(n, load(n));
  const id = await next(n, true);
  await beat();
  if (!id) throw Error('The queue has just changed. Look at it again.');
  return { id, ...listed(n) };
}
const editable = m => m.role === 'user' && !m.task && !m.check && !m.job;
// The conversation as it is shown. edit: this message can be changed and sent again; changed: the video is not as it was before it
export function history(n) {
  const { messages: l } = load(n),
    may = !OPEN.includes(l.at(-1)?.state) && !jobOf(n)?.holds,
    ids = may ? l.map(m => m.before).filter(Boolean) : [],
    other = ids.length ? Ver.differ(n, ids) : new Set();
  return l.map(m => ({
    ...shown(m),
    ...(may && editable(m) ? { edit: true, ...(other.has(m.before) ? { changed: true } : {}) } : {}),
  }));
}
// Go on with a request that is paused, or that was stopped or failed. It continues in the same conversation.
export async function resume(n) {
  if (Spend.unattended()) throw Error('This is not possible while a scheduled video is being made.');
  const m = load(n).messages.at(-1);
  if (m?.role !== 'assistant' || m.job || !['paused', 'failed', 'stopped', 'waiting'].includes(m.state))
    throw Error('There is nothing to continue in this project.');
  const t = tool(m.tool, m.model);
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
  if (!OPEN.includes(m?.state) || m.job) throw Error('The assistant is not working on this project.');
  // `halt` tells its process that a person stopped it: the end of the computer sends the same signal.
  // Right after sending, its process may not have begun yet. Then it finds this and ends by itself.
  let kid;
  const p = await change(n, x => {
    const q = x.messages.find(q => q.id === m.id);
    if (!OPEN.includes(q?.state)) return {};
    q.halt = true;
    kid = q.kid;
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
    if (!OPEN.includes(q?.state)) return;
    // It does not end by itself. Nothing of it may go on changing the video.
    const k = q.kid || kid;
    if (k?.born && C.born(k.pid) === k.born)
      try {
        process.kill(-k.pid, 'SIGKILL');
      } catch {}
    settle(q, { state: 'stopped' });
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
  for (const { project, m } of latest()) if (OPEN.includes(m.state) && !m.job) await stop(project).catch(() => {});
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
const making = () =>
  // While it lets a message of the user be answered, that is what counts
  jobs().filter(r => r.state === 'running' && !r.paused && !r.talks && r.pid && C.alive(r.pid, r.born)).length;
export const beat = (all = false) =>
  C.locked(C.DATA + '/line.lock', async () => {
    const max = C.get('studio.assistants'),
      me = C.user(),
      line = [],
      on = new Map();
    for (const u of users())
      await C.asUser(u, async () => {
        on.set(u, making());
        for (const { project: n, m, queue } of latest()) {
          if (m.job && OPEN.includes(m.state)) {
            // Its runner looks after it, unless there is none any more
            const j = jobOf(n)?.run.state;
            if ((!j || ['stopped', 'failed'].includes(j)) && (all || u === me))
              await closed(n, m.job.run, { state: 'stopped', over: true });
            continue;
          }
          if (m.state === 'working' && !gone(m)) on.set(u, on.get(u) + 1);
          if (!['waiting', 'paused'].includes(m.state)) {
            if (m.halt) await put(n, m.id, q => gone(q) && settle(q, { state: 'stopped' }));
            if (queue && (all || u === me) && due(load(n), n)) {
              // Without this it would try again and again, and nobody would know why nothing happens
              const id = await next(n).catch(e =>
                change(n, x => {
                  if (!due(x, n)) return null;
                  const q = x.queue.shift(),
                    { tool: id, model } = x.messages.at(-1);
                  push(x, q.id, { id, model }, q);
                  settle(x.messages.at(-1), { state: 'failed', error: e.message });
                  return null;
                }),
              );
              if (id) line.push({ u, n, id, at: Date.now() });
            }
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
    const m = load(n).messages.find(m => m.id === id),
      t = tool(m.tool, m.model);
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
    env: {
      ...process.env,
      STUDIO_USER: C.user(),
      STUDIO: '',
      STUDIO_RUN: '',
      STUDIO_RUN_ID: '',
      STUDIO_PROJECT: '',
      STUDIO_CHAT: '',
    },
    detached: true,
    stdio: 'ignore',
  });
  c.on('error', () => {});
  c.unref();
  return true;
}
// Without what only the studio needs
export const shown = ({ pid, born, kid, task, went, did, last, halt, told, before, left, spot, brief, ...m }) => ({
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
  if (jobOf(n)?.works) throw Error('Stop the job first.');
  if (open(n)) throw Error('Stop the assistant first.');
  return change(n, x => {
    x.messages = [];
    x.sessions = {};
    delete x.points;
    delete x.queue;
  });
};
const HOURS = 12;
// What was said since this assistant last took part, for one that joins a conversation of another. The newest is the most important.
function missed(x, i, t, all) {
  let from = 0;
  if (!all)
    x.messages.slice(0, i).forEach((m, k) => {
      if (m.role === 'assistant' && m.tool === t && !m.job?.apart && (m.from || m.ended)) from = k + 1;
    });
  const l = [];
  let left = 12000;
  for (const m of x.messages.slice(from, i - 1).reverse()) {
    const s = (m.role === 'user' ? m.text : m.answer || m.text || m.error || '').trim(),
      cut = s.length > 1500 ? s.slice(0, 1500) + ' ...' : s;
    if (!cut) continue;
    if ((left -= cut.length) < 0) break;
    l.unshift(`${m.role !== 'user' ? 'Assistant' : m.job ? 'The studio, for a job' : 'User'}: ${cut}`);
  }
  return l.length
    ? `This conversation went on without you, with another assistant or in another session. What was said, shortened:\n\n${l.join('\n\n')}\n\nThat was the past. This is the request now:\n\n`
    : '';
}
// What an assistant does, written into its reply as it happens
const live = (tool, later) => ({
  onStart: kid => later(m => (m.kid = kid)),
  onSession: (s, ran) =>
    later((m, x) => {
      if (m.job) m.brief = s;
      if (!m.job?.apart) x.sessions[tool] = s;
      m.told = true;
      if (ran) m.ran = ran;
    }),
  onEvent: e => {
    // With its first step the shortened conversation is the one that counts
    if (e.text || e.tool)
      later((m, x) => {
        Object.assign(m, { did: (m.did || 0) + 1, last: Date.now() });
        if (x.points && !m.job?.apart) delete x.points[tool];
      });
    if (e.text) later(m => (m.text = (m.text ? m.text + '\n\n' : '') + e.text));
    else if (e.tool)
      later(m => {
        m.steps = [
          ...m.steps,
          { tool: e.tool, about: A.stepAbout(e.tool, e.input, e.fault), bad: !!e.fault || undefined },
        ].slice(-100);
      });
  },
});
// ---- what the runner of a job does here
// A step of a job begins: a message and its reply. Answers with what A.work needs, and with `end` for the reply.
// prompt(known) = what the assistant is told; known = it has the order of this job already. session = one of its own, apart from this conversation
export async function step(n, { tool, model, mode, job, text, prompt, session }) {
  await closed(n, job.run);
  const x = load(n),
    last = x.messages.at(-1),
    // After a pause the same step goes on in the same message
    on = last?.state === 'paused' && last.job?.run === job.run && last.job.step === job.step && last.tool === tool,
    id = on ? last.id : crypto.randomUUID().slice(0, 8),
    from = job.apart ? session : x.sessions[tool],
    known = !!from && x.messages.some(m => m.job?.run === job.run && m.brief === from),
    task =
      (job.apart ? '' : missed(x, on ? x.messages.length - 1 : x.messages.length + 1, tool, !from)) + prompt(known);
  await change(n, x => {
    const m = x.messages.at(-1);
    if (OPEN.includes(m?.state) && !(on && m.id === id)) settle(m, { state: 'stopped' });
    if (on) {
      x.messages.at(-2).task = task;
      for (const k of ['until', 'why', 'text']) delete m[k];
    } else push(x, id, { id: tool, model }, { text, task, job });
    Object.assign(x.messages.at(-1), C.me(), { state: 'working', from: Date.now(), mode });
  });
  const mine = f => put(n, id, (m, x) => (m.pid === process.pid ? (f(m, x), true) : false));
  let wait = Promise.resolve();
  const later = f => (wait = wait.then(() => mine(f)).catch(() => {}));
  return {
    prompt: task,
    session: from,
    point: job.apart ? undefined : x.points?.[tool],
    ...live(tool, later),
    async end(o, { point, session: s, lost } = /** @type {any} */ ({})) {
      await wait;
      await mine((m, x) => {
        if (!job.apart) {
          if (point && x.points) delete x.points[tool];
          if (point && s) m.spot = { session: s, id: point };
          // A conversation that cannot be continued would fail in every attempt
          if (lost) delete x.sessions[tool];
        }
        settle(m, { ...o, cost: (m.cost || 0) + (o.cost || 0) });
      });
    },
  };
}
// The reply of a job that is not at work any more
export const closed = (n, run, o = { state: 'stopped' }) =>
  change(n, x => {
    const m = x.messages.at(-1);
    if (!m?.job || m.job.run !== run || !OPEN.includes(m.state) || (m.state === 'paused' && !o.over)) return;
    const { over, ...with0 } = o;
    if (m.kid?.born && C.born(m.kid.pid) === m.kid.born)
      try {
        process.kill(-m.kid.pid, 'SIGKILL');
      } catch {}
    settle(m, with0);
  });
// Between two steps: the message of the user that is worked on, or the next one that waits. It is answered like any other.
export async function between(n, by) {
  const m = load(n).messages.at(-1);
  if (OPEN.includes(m?.state) && !m.job) {
    await launch(n, m.id);
    return m.id;
  }
  if (!load(n).queue?.length) return null;
  const id = await next(n, true, by).catch(async e => {
    await change(n, x => {
      const q = x.queue?.shift();
      if (!q) return;
      push(x, q.id, { id: by.tool, model: by.model }, q);
      settle(x.messages.at(-1), { state: 'failed', error: C.hide(e.message) });
    });
    return load(n).messages.at(-1)?.id;
  });
  if (id) await launch(n, id);
  return id;
}
// A job that began before its steps stood here brings its conversation along
export const bring = (n, tool, session) =>
  change(n, x => {
    if (!x.messages.length) x.sessions[tool] ??= session;
  });
export const toldTo = (n, id) => {
  const m = load(n).messages.find(m => m.role === 'user' && (m.id === id || m.id === id + 'q'));
  if (!m) throw Error('This message is no longer in the conversation.');
  return { text: m.task || m.text };
};
export async function turn(n, id) {
  const x = load(n),
    i = x.messages.findIndex(m => m.id === id),
    me = x.messages[i],
    u = x.messages[i - 1],
    stopper = new AbortController();
  if (!me || me.state !== 'working') return;
  process.on('SIGTERM', () => stopper.abort());
  let may;
  const on = await put(n, id, (m, y) => {
    if (m.state !== 'working' || m.halt) return false;
    // As it is chosen now, also for one that goes on
    Object.assign(m, C.me(), { went: m.did || 0, mode: (may = A.modeFor(m.tool, y.mode)) });
    return true;
  });
  if (!on) return;
  // After Stop, or when the message was edited, this process may still be ending. Then it writes nothing any more.
  const mine = f => put(n, id, (m, x) => (m.pid === process.pid ? (f(m, x), true) : false));
  let wait = Promise.resolve();
  const later = f => (wait = wait.then(() => mine(f)).catch(() => {}));
  const paid = me.tool !== 'claude' || !!C.key('anthropic'),
    own = !!C.user() && C.ownKey(me.tool === 'claude' ? 'anthropic' : 'openrouter', 'assistant'),
    end = async o => {
      await wait;
      await mine(m => settle(m, o));
      await beat();
    };
  const q =
    (me.again
      ? 'You were interrupted before this was finished. Look at what is already done, then finish all of it, without doing anything twice:\n\n'
      : '') +
    (u.task || u.text) +
    (u.left
      ? '\n\n(An earlier attempt at this was taken out of the conversation, but what it changed in the video is still there. Look at what is there first, then keep, change or replace it as this request needs.)'
      : '') +
    (u.files?.length ? `\n\nThe user added these files to the project folder for this: ${u.files.join(', ')}` : '') +
    (jobOf(n)?.works
      ? '\n\n(The user wrote this while you make this video by yourself, step by step, for the studio. Do what this message asks, and only that. Afterwards the studio gives you the next step.)'
      : '') +
    (x.queue?.length
      ? `\n\n(${x.queue.length === 1 ? 'One more message of the user waits' : `${x.queue.length} more messages of the user wait`} for you after this one, and they may be away. Do only this one now. Decide small things yourself and say how you decided. End with a question only if you cannot go on without the answer, because it holds up the others. Before anything that costs money you still have to ask.)`
      : '');
  // After an error that passes by itself. A step forward since the last one starts the count again.
  const pause = p => {
    const m = load(n).messages.find(m => m.id === id) || {},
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
  const work = (session, point) =>
    A.work(n, me.tool, {
      prompt: (me.told && session ? '' : missed(x, i, me.tool, !session)) + q,
      session,
      point,
      model: me.model,
      may,
      usd: b.usd,
      web: true,
      chat: true,
      env: { STUDIO_CHAT: '1' },
      signal: stopper.signal,
      minutes: Math.max(1, HOURS * 60 - (me.worked || 0) / 6e4),
      quiet: 60,
      ...live(me.tool, later),
      onCost: c => {
        if (!spend) return false;
        Spend.settle(spend, c);
        return Spend.over(spend, c, own);
      },
    }).catch(e => ({ error: C.hide(e.message) }));
  let r = await work(x.sessions[me.tool], x.points?.[me.tool]);
  // A conversation, or a place in it, that is no longer there would fail every time
  if (
    x.sessions[me.tool] &&
    !stopper.signal.aborted &&
    /(no|not find|unknown|missing).{0,20}(conversation|session)|(conversation|session).{0,40}not found|no message found/i.test(
      r.error || '',
    )
  )
    r = await work(undefined);
  if (spend) await Spend.settle(spend, r.cost || 0, { hold: 0, ...(r.guess ? { state: 'estimated' } : {}) });
  await wait;
  // When the computer shuts down, the assistant can be ended a moment before this process
  if (r.killed && !stopper.signal.aborted) await new Promise(r => setTimeout(r, 1000));
  const cost = (me.cost || 0) + (r.cost || 0);
  const still = await mine((m, x) => {
    m.cost = cost;
    if (r.point && x.points) delete x.points[me.tool];
  });
  if (!still) return beat();
  if ((stopper.signal.aborted || r.killed) && !load(n).messages.find(m => m.id === id)?.halt) {
    await mine(cutOff);
    return stopper.signal.aborted ? undefined : beat();
  }
  if (r.pause && !stopper.signal.aborted) return pause(r.pause);
  if (r.limit && Spend.left(own) > 0.05)
    r.error = `This task used its share of the spending limit, ${Spend.money(b.usd)}. Continue gives it more.`;
  const text = (r.text || '').trim();
  if (u.check) await Script.checked(n, id, !stopper.signal.aborted && !r.error);
  await end({
    state: stopper.signal.aborted ? 'stopped' : r.error ? 'failed' : /\?["')*_\s]*$/.test(text) ? 'asked' : 'done',
    ...(r.error && !stopper.signal.aborted ? { error: r.error } : {}),
    ...(text ? { answer: text } : {}),
    ...(r.point && r.session && !stopper.signal.aborted ? { spot: { session: r.session, id: r.point } } : {}),
    cost,
  });
}
