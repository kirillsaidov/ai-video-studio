// The script, sentence by sentence: where each one stands in SCRIPT.md, changing one without touching the rest, taking that back,
// and what was changed since the pictures were last checked against it. script-changes.json in the project keeps the last two:
// {base: the script before the first unchecked change, given: {id, text} for a check that runs, undo: [{before, after, lines}]}
import fs from 'fs';
import * as C from './config.mjs';
import * as L from './lib.mjs';

// Scenes with their paragraphs and sentences: {title, paras: [[{text, from, to}]]}, from and to = the place in the file.
// This is the only place that says what a sentence is; the timing of the video uses it too.
export function parse(t) {
  const heads = [...t.matchAll(/^## /gm)].map(m => m.index),
    out = [];
  heads.forEach((h, i) => {
    const end = heads[i + 1] ?? t.length,
      nl = t.indexOf('\n', h),
      body = nl < 0 || nl >= end ? end : nl + 1,
      paras = [],
      part = t.slice(body, end);
    let at = 0;
    for (const p of [...part.matchAll(/\n\s*\n/g), null]) {
      const raw = part.slice(at, p ? p.index : part.length),
        start = body + at + (raw.length - raw.trimStart().length),
        x = raw.trim();
      if (p) at = p.index + p[0].length;
      if (!x) continue;
      const l = [];
      let from = 0;
      for (const g of [...x.matchAll(/(?<=[.?!])\s+/g), null]) {
        const to = g ? g.index : x.length;
        l.push({ text: x.slice(from, to).replace(/\s+/g, ' '), from: start + from, to: start + to });
        if (g) from = to + g[0].length;
      }
      paras.push(l);
    }
    if (paras.length) out.push({ title: t.slice(h + 3, body).trim(), paras });
  });
  return out;
}
const sentences = t => parse(t).map(s => ({ title: s.title, lines: s.paras.flat().map(l => l.text) }));

// The words as they are spoken: without capitals and the marks around words. "?" and "!" stay, because they sound different.
export const spoken = t =>
  t
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[–—]|(?<=[\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, ' ')
    .split(/\s+/)
    .map(w => w.replace(/^(?:(?![-.]\d)[.,;:"'“”„‘«»()…`*_-])+|[.,;:"'“”‘«»()…`*_-]+$/g, ''))
    .filter(Boolean)
    .join(' ');

const clean = t =>
    String(t ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  // Another sentence can only follow after a full stop, a question mark or an exclamation mark
  closed = t =>
    /[.?!]$/.test(t)
      ? t
      : /[.?!]["'”’)]+$/.test(t)
        ? t.replace(/([.?!])(["'”’)]+)$/, '$2$1')
        : t.replace(/\s*[,;:–—-]+$/, '') + '.';
// "I", names and words like NASA keep their capital when two sentences become one
const lower = (t, all) => {
  const w = /^[\p{L}\p{N}'’]+/u.exec(t)?.[0] || '';
  return /^I(['’]|$)/.test(w) ||
    /[\p{Lu}\p{N}]/u.test(w.slice(1)) ||
    new RegExp(`[\\p{Ll},] ${w}(?![\\p{L}\\p{N}])`, 'u').test(all)
    ? t
    : t[0].toLowerCase() + t.slice(1);
};
// The script with one sentence changed, and how many sentences there are more or fewer. Everything else stays as it is, to the last character.
export function change(t, { scene, sentence, was, op, text }) {
  const S = parse(t),
    s = S[scene - 1],
    all = s?.paras.flat() || [],
    k = sentence - 1,
    me = all[k];
  if (!me || (was !== undefined && clean(was) !== me.text))
    throw Error('The script was changed in the meantime, so this sentence is no longer the same. Look at it again.');
  const p = s.paras.find(p => p.includes(me)),
    i = p.indexOf(me),
    after = p[i + 1],
    put = (from, to, x) => t.slice(0, from) + x + t.slice(to);
  text = clean(text);
  if (text.length > 3000) throw Error('This is too long for one sentence.');
  if ((op === 'change' || op === 'add') && !/[\p{L}\p{N}]/u.test(text)) throw Error('Write the sentence first.');
  if (/^##? /.test(text)) throw Error('A sentence cannot begin with "#". That is how a scene begins.');
  let out;
  if (op === 'change') out = put(me.from, me.to, after ? closed(text) : text);
  else if (op === 'add')
    out = put(
      me.from,
      me.to,
      `${closed(me.text) === me.text ? t.slice(me.from, me.to) : closed(me.text)} ${after ? closed(text) : text}`,
    );
  else if (op === 'join') {
    const next = all[k + 1];
    if (!next) throw Error('This is the last sentence of the scene, so there is none to join it with.');
    const two = text || me.text.replace(/[.?!,;:]+$/, '') + ', ' + lower(next.text, t);
    // The next one may stand in the next paragraph; what follows it there then follows here
    const rest = after ? p[i + 2] : s.paras[s.paras.indexOf(p) + 1][1];
    out = put(me.from, next.to, rest ? closed(two) : two);
  } else if (op === 'remove') {
    if (all.length < 2)
      throw Error('This is the only sentence of the scene. Change its text, or let the AI take the whole scene out.');
    const q = s.paras.indexOf(p);
    if (after) out = put(me.from, after.from, '');
    else if (i) out = put(p[i - 1].to, me.to, '');
    else if (s.paras[q + 1]) out = put(me.from, s.paras[q + 1][0].from, '');
    else out = put(s.paras[q - 1].at(-1).to, me.to, '');
  } else throw Error('There is no such change.');
  // Whatever was typed, only this scene may have become different
  const N = parse(out),
    same = (a, b) =>
      JSON.stringify([a.title, a.paras.flat().map(l => l.text)]) ===
      JSON.stringify([b.title, b.paras.flat().map(l => l.text)]);
  if (N.length !== S.length || N.some((x, j) => x.title !== S[j].title || (j !== scene - 1 && !same(x, S[j]))))
    throw Error('This text would change the scenes of the script.');
  return { text: out, more: N[scene - 1].paras.flat().length - all.length };
}

// ---- in a project
const script = n => L.dir(n) + '/SCRIPT.md',
  notes = n => L.dir(n) + '/script-changes.json',
  read = n => {
    const x = C.readJson(notes(n), {});
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  },
  text = n => fs.readFileSync(script(n), 'utf8'),
  store = (n, x) => {
    if (!x.undo?.length) delete x.undo;
    if (x.base === undefined && !x.given && !x.undo) fs.rmSync(notes(n), { force: true });
    else C.saveJson(notes(n), x);
  },
  write = (n, t) => {
    fs.writeFileSync(script(n) + '.new', t);
    fs.renameSync(script(n) + '.new', script(n));
  },
  locked = (n, f) => C.locked(L.dir(n) + '/build/script.lock', f);
// own: the change is made by the assistant in the studio, which looks after the pictures itself
export const edit = (n, x, { own = false } = {}) =>
  locked(n, () => {
    const before = text(n),
      r = change(before, x),
      notes = read(n);
    if (r.text === before) return { sentences: 0, same: true };
    const k = x.sentence - 1 + (x.op === 'join' ? 1 : 0),
      lines = L.moveLines(n, x.scene, k, r.more, ['join', 'remove'].includes(x.op) ? k : null);
    if (!own) remember(n, x.scene, before);
    write(n, r.text);
    if (!own) notes.base ??= before;
    notes.undo = [...(notes.undo || []), { before, after: r.text, scene: x.scene, lines }].slice(-10);
    store(n, notes);
    return { sentences: r.more };
  });
export const canUndo = n => {
  const u = read(n).undo?.at(-1);
  return !!u && u.after === text(n);
};
export const undo = n =>
  locked(n, () => {
    const x = read(n),
      u = x.undo?.pop();
    if (!u) throw Error('There is no change of the script to take back.');
    if (u.after !== text(n))
      throw Error('The script was changed again since then, so this can no longer be taken back.');
    write(n, u.before);
    L.placeLines(n, u.scene, u.lines);
    store(n, x);
    return { scene: u.scene };
  });

// Which sentences belong together: the same ones first, then those that share the most words. Answers pairs of places, null where one has no counterpart.
function align(a, b) {
  const words = t => new Set(spoken(t).split(' ')),
    A = a.map(words),
    B = b.map(words),
    cost = (i, j) => {
      if (a[i] === b[j]) return 0;
      let n = 0;
      for (const w of A[i]) if (B[j].has(w)) n++;
      return 1 - (0.9 * 2 * n) / (A[i].size + B[j].size);
    },
    LONE = 0.55,
    D = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : (i + j) * LONE)),
    );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      D[i][j] = Math.min(D[i - 1][j - 1] + cost(i - 1, j - 1), D[i - 1][j] + LONE, D[i][j - 1] + LONE);
  const out = [];
  let i = a.length,
    j = b.length;
  while (i || j)
    if (i && j && Math.abs(D[i][j] - D[i - 1][j - 1] - cost(i - 1, j - 1)) < 1e-9) out.push([--i, --j]);
    else if (j && Math.abs(D[i][j] - D[i][j - 1] - LONE) < 1e-9) out.push([null, --j]);
    else out.push([--i, null]);
  return out.reverse();
}
function compare(a, b) {
  let after = 0;
  return align(a, b).flatMap(([i, j]) => {
    if (j === null) return [{ kind: 'removed', after, was: a[i] }];
    after = j + 1;
    if (i === null) return [{ kind: 'added', sentence: after, text: b[j] }];
    return a[i] === b[j] ? [] : [{ kind: 'changed', sentence: after, was: a[i], text: b[j] }];
  });
}
// ---- earlier wordings. Pictures wait for words, and those may be gone after a change by hand. The sentences of a scene as they were
// stay in wording.json: [{scene, title, lines}], the newest last. So the words still have a place, and the pictures keep their moment.
const WORDING = '/wording.json',
  id = w => JSON.stringify([w.title, w.lines]);
const wordings = n => {
  const l = C.readJson(L.dir(n) + WORDING, []);
  return [].concat(l).filter(w => w && Array.isArray(w.lines) && w.lines.every(t => typeof t === 'string' && t));
};
// With what is kept for taking changes back, which is all there is from before wording.json existed
function earlier(n) {
  const u = read(n).undo,
    out = new Map();
  for (const x of Array.isArray(u) ? u : []) {
    const s = sentences(String(x?.before || ''))[x?.scene - 1];
    if (s) out.set(id(s), { scene: x.scene, ...s });
  }
  for (const w of wordings(n)) {
    out.delete(id(w));
    out.set(id(w), w);
  }
  return [...out.values()];
}
function remember(n, scene, before) {
  const s = sentences(before)[scene - 1],
    now = { scene, ...s },
    all = [...earlier(n).filter(w => id(w) !== id(now)), now],
    of = all.filter(w => w.title === s.title),
    old = new Set(of.slice(0, Math.max(0, of.length - 30)));
  C.saveJson(
    L.dir(n) + WORDING,
    all.filter(w => !old.has(w)),
  );
}
// Old sentences with their time in the scene as it is now
function placed(old, lines) {
  const words = t => spoken(t).replace(/[?!]/g, '').split(' ').filter(Boolean),
    N = lines.map(l => words(l.text)),
    // The part of a sentence that has all these words, one after the other
    part = (w, j) => {
      const k = w.length && N[j] ? N[j].findIndex((_, i) => w.every((x, q) => N[j][i + q] === x)) : -1;
      if (k < 0) return null;
      const { start, end } = lines[j],
        at = i => +(start + ((end - start) * i) / N[j].length).toFixed(3);
      return { start: at(k), end: at(k + w.length) };
    };
  let next = 0;
  return align(
    old,
    lines.map(l => l.text),
  )
    .map(([i, j]) => {
      if (j !== null) next = j + 1;
      if (i === null) return null;
      const text = old[i],
        w = words(text);
      if (j === null) {
        // Taken out, or joined with the one before or after it
        const p = part(w, next - 1) || part(w, next);
        if (p) return { text, ...p };
        const t = lines[next]?.start ?? lines.at(-1).end;
        return { text, start: t, end: t };
      }
      if (text !== lines[j].text) {
        const p = part(w, j);
        if (p) return { text, ...p };
        // Split into several
        for (let a = Math.max(0, j - 4); a <= j; a++)
          for (let b = Math.max(a + 1, j); b < Math.min(lines.length, a + 5); b++)
            if (
              N.slice(a, b + 1)
                .flat()
                .join(' ') === w.join(' ')
            )
              return { text, start: lines[a].start, end: lines[b].end };
      }
      return { text, start: lines[j].start, end: lines[j].end };
    })
    .filter(Boolean);
}
// For every scene its earlier wordings, the newest first; scenes = [{title, lines: [{text, start, end}]}]
export function placeOld(n, scenes) {
  const all = earlier(n).reverse(),
    titles = new Set(scenes.map(s => s.title));
  return scenes.map((s, i) =>
    all
      .filter(w => w.title === s.title || (w.scene === i + 1 && !titles.has(w.title)))
      .filter(w => w.lines.join('\n') !== s.lines.map(l => l.text).join('\n'))
      .map(w => placed(w.lines, s.lines)),
  );
}
export function differences(before, now) {
  const a = sentences(before),
    b = sentences(now),
    out = [],
    same = a.length === b.length;
  // Scenes are only added or taken out by the AI or in another editor; then their titles say which is which
  const from = b.map((s, i) => (same ? i : a.findIndex(q => q.title === s.title)));
  b.forEach((s, i) => {
    const l = compare(a[from[i]]?.lines || [], s.lines);
    if (l.length) out.push({ scene: i + 1, title: s.title, changes: l });
  });
  a.forEach((s, i) => {
    if (!from.includes(i)) out.push({ scene: null, title: s.title, changes: compare(s.lines, []) });
  });
  return out;
}
// What was changed since the pictures were last checked
export function changes(n) {
  const x = read(n),
    none = { count: 0, text: '', undo: false, scenes: [] };
  if (L.kind(n) === 'footage' || !fs.existsSync(script(n))) return none;
  const now = text(n),
    scenes = typeof x.base === 'string' ? differences(x.base, now) : [],
    all = scenes.flatMap(s => s.changes),
    many = k => all.filter(c => c.kind === k).length,
    parts = ['changed', 'added', 'removed']
      .filter(many)
      .map((k, i) => `${many(k)}${i ? '' : ` sentence${many(k) > 1 ? 's' : ''}`} ${k}`);
  return { count: all.length, text: parts.join(', '), undo: x.undo?.at(-1)?.after === now, scenes };
}
export const stamp = n => fs.statSync(notes(n), { throwIfNoEntry: false })?.mtimeMs || 0;
export const dismiss = n =>
  locked(n, () => {
    const { undo } = read(n);
    store(n, { undo });
  });
export function forget(n) {
  const w = earlier(n);
  if (w.length && !fs.existsSync(L.dir(n) + WORDING)) C.saveJson(L.dir(n) + WORDING, w);
  fs.rmSync(notes(n), { force: true });
}
// A check begins with the script as it is now. When it ends well, only what was changed after that is still open.
export const given = (n, id) => locked(n, () => store(n, { ...read(n), given: { id, text: text(n) } }));
export const checked = (n, id, well) =>
  locked(n, () => {
    const { given: g, ...x } = read(n);
    if (g?.id !== id) return;
    if (well) {
      if (g.text === text(n)) delete x.base;
      else x.base = g.text;
    }
    store(n, x);
  });
// What the assistant is asked to do
export function task(n) {
  const c = changes(n),
    T = L.timings(n),
    out = [];
  for (const s of c.scenes) {
    const rec = s.scene ? L.recordedIn(n, s.scene, T[s.scene - 1]) : [];
    out.push('', s.scene ? `Scene ${s.scene}, "${s.title}":` : `The scene "${s.title}" is gone:`);
    for (const x of s.changes) {
      const again = x.sentence && rec.some(Boolean) && !rec[x.sentence - 1] ? ' (has to be recorded again)' : '';
      out.push(
        x.kind === 'changed'
          ? `- sentence ${x.sentence} changed${again}\n  before: ${x.was}\n  now: ${x.text}`
          : x.kind === 'added'
            ? `- sentence ${x.sentence} is new${again}\n  now: ${x.text}`
            : `- a sentence was taken out ${x.after ? `after sentence ${x.after}` : 'at the beginning'}\n  before: ${x.was}`,
      );
    }
  }
  let list = out.join('\n').trim();
  if (list.length > 14000)
    list = list.slice(0, 14000) + `\n... and more. All of them: node video.mjs do script.changes '{"project":"${n}"}'`;
  return `The user changed the wording of the script by hand. All changes since the last check:

${list}

Find out whether the pictures still fit, and decide yourself whether anything has to be done. Often nothing has to.
- Look at these scenes in scenes.js: phrases the pictures are tied to, and words, numbers, names or code on the screen that the changed sentences speak of. Look at the titles on the tracks too, if there are any. Run the review of the video: it also names pictures that still wait for words from before the change. They follow the new sentence by themselves; tie them to its words.
- If everything fits, change nothing and say so in one sentence.
- Otherwise change only the pictures, and titles that quote the old words, as little as needed, and check them again.
- The wording is the user's decision: never change SCRIPT.md or a recording. If a sentence looks like a mistake, say so.
- Finish with what you changed, and ${
    T.some((s, i) => L.recordedIn(n, i + 1, s).some(Boolean))
      ? 'which sentences have to be recorded again, if any'
      : 'nothing about recordings: there are none yet'
  }.`;
}
