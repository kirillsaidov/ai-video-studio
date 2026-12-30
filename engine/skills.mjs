// Skills: what the assistants know how to do. The studio's own are in skills/ and never change here; what a user changed, added or took away is in the data folder.
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import { PANEL } from './users.mjs';
const OURS = () => C.ROOT + '/skills',
  mine = () => C.home() + '/skills',
  INDEX = () => mine() + '/index.json',
  KEPT = 10;
// The steps of jobs name these (runner.mjs, series.mjs)
export const JOBS = [
  'make-video',
  'make-series',
  'plan-video',
  'build-scenes',
  'blender-scenes',
  'edit-footage',
  'review-script',
  'review-video',
  'publish-video',
];
const valid = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(id),
  readText = f => {
    try {
      return fs.readFileSync(f, 'utf8');
    } catch {
      return '';
    }
  },
  own = id => `${mine()}/${id}/SKILL.md`,
  original = id => `${OURS()}/${id}/SKILL.md`,
  names = d => (fs.existsSync(d) ? fs.readdirSync(d).filter(n => valid(n) && fs.existsSync(`${d}/${n}/SKILL.md`)) : []),
  mark = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16),
  words = id => (id[0].toUpperCase() + id.slice(1)).replaceAll('-', ' ');
// A file: a header with name and description, a heading that is the name for people, and the text
export function parse(t, id = '') {
  const m = /^---\r?\n([^]*?)\r?\n---\r?\n?/.exec(t),
    of = k => {
      const v = new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(m?.[1] || '')?.[1].trim() || '';
      if (!/^".*"$/.test(v)) return v;
      try {
        return JSON.parse(v);
      } catch {
        return v.slice(1, -1);
      }
    };
  let text = (m ? t.slice(m[0].length) : t).trim();
  const h = /^# (.+)(?:\r?\n|$)/.exec(text);
  if (h) text = text.slice(h[0].length).trim();
  return { title: h?.[1].trim() || (id ? words(id) : ''), about: of('description'), text };
}
const whole = (id, x) => `---\nname: ${id}\ndescription: ${JSON.stringify(x.about)}\n---\n# ${x.title}\n\n${x.text}\n`;
const same = (a, b) => ['title', 'about', 'text'].every(k => a[k] === b[k]);
const line = (v, what, least, most) => {
  v = String(v ?? '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim();
  if (v.length < least) throw Error(least > 1 ? `${what} needs at least ${least} characters.` : `${what} is missing.`);
  if (v.length > most) throw Error(`${what} has at most ${most} characters.`);
  return v;
};
function clean(x) {
  let text = String(x.text ?? '')
    .replaceAll('\r\n', '\n')
    .trim();
  // The heading with the name is written by the studio
  const h = /^# (.+)(?:\n|$)/.exec(text);
  if (
    h &&
    h[1].trim().toLowerCase() ===
      String(x.title ?? '')
        .trim()
        .toLowerCase()
  )
    text = text.slice(h[0].length).trim();
  if (text.length < 20) throw Error('The instructions are too short to help.');
  if (text.length > 60000) throw Error('The instructions are too long. An assistant reads all of them each time.');
  // Claude Code would run these by itself while it opens the skill, without asking what it may do
  if (/(^|[^\\`\w])!`[^`]+`|```!/.test(`${x.title}\n${x.about}\n${text}`))
    throw Error(
      'A skill cannot run commands by itself: take away the "!" before the command. Say in words when to run it.',
    );
  return {
    title: line(x.title, 'The name', 1, 60),
    about: line(x.about, 'When to use it', 20, 1000),
    text,
  };
}
const index = () => C.readJson(INDEX(), {});
const change = f =>
  C.locked(mine() + '.lock', async () => {
    const x = index(),
      r = await f(x);
    for (const [k, v] of Object.entries(x)) if (!v || !Object.keys(v).length) delete x[k];
    C.saveJson(INDEX(), x);
    share();
    return r;
  });
const put = (id, x) => {
  fs.mkdirSync(`${mine()}/${id}`, { recursive: true });
  const t = `${own(id)}.${process.pid}.tmp`;
  fs.writeFileSync(t, whole(id, x));
  fs.renameSync(t, own(id));
};
const one = (id, x = index()) => {
  const there = fs.existsSync(own(id)),
    builtin = fs.existsSync(original(id)),
    m = x[id] || {},
    raw = readText(there ? own(id) : original(id));
  return {
    id,
    ...parse(raw, id),
    state: mark(raw),
    builtin,
    ...(builtin && there ? { changed: true } : {}),
    // The studio brought another original since it was changed
    ...(builtin && there && m.base !== mark(readText(original(id))) ? { newer: true } : {}),
    ...(builtin && m.removed ? { removed: true } : {}),
    ...(JOBS.includes(id) ? { jobs: true } : {}),
    ...(m.at ? { at: m.at, by: m.by } : {}),
  };
};
const everything = () => {
  const x = index();
  return [...new Set([...names(OURS()), ...names(mine())])]
    .map(id => one(id, x))
    .sort((a, b) => Number(b.builtin) - Number(a.builtin) || a.title.localeCompare(b.title));
};
// Also by the name that people see
const find = n => {
  const l = everything(),
    s =
      l.find(s => s.id === n) ||
      l.find(
        s =>
          s.title.toLowerCase() ===
          String(n ?? '')
            .trim()
            .toLowerCase(),
      );
  if (!s) throw Error(`There is no skill called "${n}". Skills: ${l.map(s => s.id).join(', ')}.`);
  return s;
};
export const list = () => everything().map(({ text, state, ...s }) => s);
const old = (id, v) => `${mine()}/${id}/old/${v}.md`;
export function read(n) {
  const s = find(n);
  return {
    ...s,
    ...(s.changed ? { original: parse(readText(original(s.id)), s.id) } : {}),
    ...(s.builtin
      ? {}
      : { versions: (index()[s.id]?.old || []).map(o => ({ ...o, ...parse(readText(old(s.id, o.id)), s.id) })) }),
  };
}
const taken = (title, but) => {
  const s = everything().find(s => s.id !== but && s.title.toLowerCase() === title.toLowerCase());
  if (s)
    throw Error(
      `There is already a skill called "${s.title}"${s.removed ? '. It was removed and can be restored' : ''}.`,
    );
};
// A whole SKILL.md can be given as the text too
const given = x => {
  if (!/^---\r?\n/.test(x.text ?? '')) return x;
  const p = parse(x.text);
  return { title: x.title || p.title, about: x.about || p.about, text: p.text };
};
export const add = (x, by) =>
  change(m => {
    const y = clean(given(x));
    taken(y.title);
    const s = L.slug(y.title) || 'skill-' + crypto.randomBytes(3).toString('hex');
    let id = s;
    for (let i = 2; fs.existsSync(own(id)) || fs.existsSync(original(id)); i++) id = `${s}-${i}`;
    fs.rmSync(`${mine()}/${id}`, { recursive: true, force: true });
    put(id, y);
    m[id] = { at: Date.now(), by };
    return one(id, m);
  });
// The version before is kept, for skills without an original
const keepOld = (m, id) => {
  const l = m[id]?.old || [],
    v = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 4)}`;
  fs.mkdirSync(`${mine()}/${id}/old`, { recursive: true });
  fs.copyFileSync(own(id), old(id, v));
  const all = [{ id: v, at: m[id]?.at || 0, by: m[id]?.by }, ...l];
  for (const o of all.slice(KEPT)) fs.rmSync(old(id, o.id), { force: true });
  return all.slice(0, KEPT);
};
// Only what is given changes. With `was`, the state it was read in, nothing newer is replaced unseen.
export const write = (n, x, by) =>
  change(m => {
    const s = find(n);
    if (s.removed) throw Error(`"${s.title}" was removed. Restore it first.`);
    if (x.was && x.was !== s.state)
      throw Object.assign(
        Error(`"${s.title}" was changed ${s.by === 'ai' ? 'by the AI' : 'elsewhere'} meanwhile. Read it again first.`),
        { status: 409 },
      );
    const g = given(x),
      y = clean({ title: g.title ?? s.title, about: g.about ?? s.about, text: g.text ?? s.text });
    if (same(y, s)) return s;
    taken(y.title, s.id);
    if (!s.builtin) {
      m[s.id] = { ...m[s.id], old: keepOld(m, s.id), at: Date.now(), by };
      put(s.id, y);
    } else if (same(y, parse(readText(original(s.id)), s.id))) back(m, s.id);
    else {
      put(s.id, y);
      m[s.id] = { at: Date.now(), by, base: mark(readText(original(s.id))) };
    }
    return one(s.id, m);
  });
const back = (m, id) => {
  fs.rmSync(`${mine()}/${id}`, { recursive: true, force: true });
  delete m[id];
};
export const remove = (n, by) =>
  change(m => {
    const s = find(n);
    back(m, s.id);
    if (s.builtin) m[s.id] = { removed: true, at: Date.now(), by };
  });
// A built-in skill is again as the studio brings it, whoever changed it. Of one that was added, an earlier version comes back.
export const restore = (n, version, by) =>
  change(m => {
    const s = find(n);
    if (s.builtin) {
      back(m, s.id);
      return one(s.id, m);
    }
    const o = m[s.id]?.old?.find(o => o.id === version);
    if (!o)
      throw Error(
        version
          ? 'This version is no longer there.'
          : 'This skill was added by you, so it has no original. Name one of its versions from skills.read.',
      );
    const y = parse(readText(old(s.id, o.id)), s.id);
    taken(y.title, s.id);
    m[s.id] = { ...m[s.id], old: keepOld(m, s.id), at: Date.now(), by };
    put(s.id, y);
    return one(s.id, m);
  });
export const restoreAll = () =>
  change(m => {
    const l = everything().filter(s => s.changed);
    for (const s of l) back(m, s.id);
    return { restored: l.map(s => s.title) };
  });
// ---- where the assistants find them
// The skills that count now, as a folder. Only what differs is written, so one that is being read stays. `.studio` names what we put there.
function fill(d, want) {
  const M = d + '/.studio',
    had = C.readJson(M, []);
  if (!want.length && !had.length) return;
  fs.mkdirSync(d, { recursive: true });
  for (const id of had) if (valid(id) && !want.includes(id)) fs.rmSync(`${d}/${id}`, { recursive: true, force: true });
  for (const id of want) {
    const t = readText(fs.existsSync(own(id)) ? own(id) : original(id)),
      f = `${d}/${id}/SKILL.md`;
    if (readText(f) === t) continue;
    fs.mkdirSync(`${d}/${id}`, { recursive: true });
    fs.writeFileSync(`${f}.${process.pid}.tmp`, t);
    fs.renameSync(`${f}.${process.pid}.tmp`, f);
  }
  if (JSON.stringify(had) !== JSON.stringify(want)) C.saveJson(M, want);
}
const current = () =>
  everything()
    .filter(s => !s.removed)
    .map(s => s.id);
// Claude Code also takes the skills of every folder above. So the studio's folder has the same ones, which serves an assistant started there by hand as well.
// Not with several users, who have different ones, and not for a data folder that is only there for a while, as in tests.
const lasting = () => C.DATA === C.ROOT + '/data' || !(C.DATA + '/').startsWith(path.resolve(os.tmpdir()) + '/'),
  shares = () => !PANEL && lasting(),
  SHARED = () => C.ROOT + '/.claude/skills';
export function share() {
  try {
    if (shares()) fill(SHARED(), current());
    else if (lasting()) fill(SHARED(), []);
  } catch {} // the studio's folder may be closed to writing
}
export const where = (n, tool) =>
  tool !== 'opencode' && above(n) ? SHARED() : L.dir(n) + '/build/assistant/.claude/skills';
// Whether the folders above this project have them already
export const above = n => {
  share();
  return shares() && L.dir(n).startsWith(C.ROOT + '/') && fs.existsSync(SHARED() + '/.studio');
};
// A project's own copy goes when it is not needed: Claude Code finds skills in the folders below as well
export function clear(n) {
  const b = L.dir(n) + '/build',
    link = f => fs.lstatSync(f, { throwIfNoEntry: false })?.isSymbolicLink();
  if (![b, b + '/assistant'].some(link)) fs.rmSync(b + '/assistant/.claude', { recursive: true, force: true });
}
// For a project: a folder whose .claude/skills holds them
export function folder(n) {
  const d = L.dir(n) + '/build/assistant',
    k = d + '/.claude/skills',
    want = current(),
    away = f => fs.rmSync(f, { recursive: true, force: true }),
    link = f => fs.lstatSync(f, { throwIfNoEntry: false })?.isSymbolicLink();
  // An assistant may write in the project, but not decide here what it knows
  for (const f of [d, d + '/.claude', k]) if (link(f)) away(f);
  if (!fs.existsSync(k + '/.studio')) away(d);
  else
    for (const f of fs.readdirSync(k))
      if (f !== '.studio' && (!want.includes(f) || link(`${k}/${f}`))) away(`${k}/${f}`);
  fill(k, want);
  return d;
}
