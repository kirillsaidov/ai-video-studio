// Versions of a project to go back to. Everything is saved at once anyway; a version is a moment the person (or the AI) wants to keep.
// A version holds the texts of a project: script, scenes, code, timeline, choices, and which recording belongs to which sentence.
// Sounds, pictures and videos are not copied and never deleted here, so going back always finds them.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Script from './script.mjs';
const TOP = [
    'SCRIPT.md',
    'wording.json',
    'PLAN.md',
    'scenes.js',
    'thumbnail.js',
    'look.json',
    'project.json',
    'edit.json',
    'edit-history.json',
    'layers.json',
    'layers-history.json',
    'media.json',
    'publish.json',
    'generated.json',
  ],
  KEEP = 60,
  MAX = 2e6;
const home = n => L.dir(n) + '/.versions',
  index = n => home(n) + '/index.json',
  read = n => ({ list: [], ...C.readJson(index(n), {}) }),
  locked = (n, f) => {
    fs.mkdirSync(home(n), { recursive: true });
    return C.locked(home(n) + '/lock', f);
  };
const plain = f => {
  try {
    const s = fs.lstatSync(f);
    return s.isFile() && s.size <= MAX ? s : null;
  } catch {
    return null;
  }
};
function files(n) {
  const D = L.dir(n),
    out = TOP.filter(f => plain(`${D}/${f}`)),
    walk = (d, ok) => {
      let l;
      try {
        if (!fs.lstatSync(`${D}/${d}`).isDirectory()) return;
        l = fs.readdirSync(`${D}/${d}`);
      } catch {
        return;
      }
      for (const f of l) {
        const p = `${d}/${f}`;
        if (/^(node_modules|report|\..*)$/.test(f) || out.length > 2000) continue;
        if (ok(p) && plain(`${D}/${p}`)) out.push(p);
        else walk(p, ok);
      }
    };
  walk('code', f => /\.\w{1,5}$/.test(f));
  walk('3d', f => /\.py$/.test(f));
  walk('notes', f => /\.(md|txt|json|csv)$/.test(f));
  walk('audio', f => /^audio\/\d+\/lines\.json$/.test(f));
  return out;
}
// What counts as a change: not the counters and the steps for Undo
const bare = (f, t) => {
  if (/-history\.json$|^generated\.json$/.test(f)) return null;
  if (f === 'edit.json' || f === 'layers.json')
    try {
      const { version, ...x } = JSON.parse(t);
      return JSON.stringify(x);
    } catch {}
  // The name of the video belongs to the video, not to a version
  if (f === 'project.json')
    try {
      const { title, ...x } = JSON.parse(t);
      if (title !== undefined) return JSON.stringify(x, null, 1) + '\n';
    } catch {}
  if (/lines\.json$/.test(f))
    try {
      return JSON.stringify(JSON.parse(t).lines);
    } catch {}
  return t;
};
const take = n => Object.fromEntries(files(n).map(f => [f, fs.readFileSync(`${L.dir(n)}/${f}`, 'utf8')]));
const print = x => {
  const h = crypto.createHash('sha1');
  for (const f of Object.keys(x).sort()) {
    const b = bare(f, x[f]);
    if (b !== null) h.update(f + '\0' + b + '\0');
  }
  return h.digest('hex');
};
const seen = new Map();
function now(n) {
  const D = L.dir(n),
    key = files(n)
      .map(f => {
        const s = fs.statSync(`${D}/${f}`);
        return f + s.mtimeMs + ':' + s.size;
      })
      .join('|'),
    old = seen.get(D);
  if (old?.key === key) return old.print;
  const p = print(take(n));
  if (seen.size > 200) seen.clear();
  seen.set(D, { key, print: p });
  return p;
}
function add(n, x, { name = '', auto, spare } = {}) {
  const files = take(n),
    p = print(files),
    id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + crypto.randomBytes(2).toString('hex');
  fs.writeFileSync(`${home(n)}/${id}.json.gz`, zlib.gzipSync(JSON.stringify(files)));
  x.list.unshift({
    id,
    at: Date.now(),
    name: String(name || '')
      .trim()
      .slice(0, 80),
    ...(auto ? { auto: true } : {}),
    print: p,
  });
  // The oldest ones the studio made by itself go first, then those without a name
  while (x.list.length > KEEP) {
    const may = (v, i) => i > 0 && v.id !== x.base && v.id !== spare,
      i = [v => v.auto, v => !v.name, () => true]
        .map(f => x.list.findLastIndex((v, i) => may(v, i) && f(v)))
        .find(i => i > 0),
      [v] = x.list.splice(i, 1);
    fs.rmSync(`${home(n)}/${v.id}.json.gz`, { force: true });
  }
  return x.list[0];
}
export function status(n) {
  const x = read(n),
    b = x.list.find(v => v.id === x.base);
  return { changed: !!b && b.print !== now(n), at: b?.at || null };
}
// Called when a project is opened in the studio, so there is always something to go back to
export const begin = n =>
  read(n).base
    ? status(n)
    : locked(n, () => {
        const x = read(n);
        if (!x.base) {
          x.base = add(n, x, { name: 'When first opened', auto: true }).id;
          C.saveJson(index(n), x);
        }
        return status(n);
      });
// The state just before something happens, such as a task of the assistant. It is no version the person chose, so the current one stays.
export const before = (n, name) =>
  locked(n, () => {
    const x = read(n),
      p = now(n),
      v = x.list.find(v => v.print === p);
    if (v) return v.id;
    const { id } = add(n, x, { name, auto: true });
    C.saveJson(index(n), x);
    return id;
  });
// Which of these states can still be gone back to and differ from what is there now
export function differ(n, ids) {
  const p = now(n);
  return new Set(
    read(n)
      .list.filter(v => ids.includes(v.id) && v.print !== p)
      .map(v => v.id),
  );
}
export const save = (n, { name, auto } = {}) =>
  locked(n, () => {
    const x = read(n),
      b = x.list.find(v => v.id === x.base);
    if (b && b.print === now(n)) {
      if (name) {
        b.name = String(name).trim().slice(0, 80);
        delete b.auto;
      }
      C.saveJson(index(n), x);
      return { id: b.id, same: true };
    }
    const v = add(n, x, { name, auto });
    x.base = v.id;
    C.saveJson(index(n), x);
    return { id: v.id };
  });
export const list = n => {
  const x = read(n);
  return x.list.map(({ print, ...v }) => ({ ...v, ...(v.id === x.base ? { current: true } : {}) }));
};
// Back to a version, or without one to the last one. What was there is kept as a version of its own.
export const restore = (n, id) =>
  locked(n, () => {
    const x = read(n);
    id ??= x.base;
    const v = x.list.find(v => v.id === id);
    if (!v) throw Error('There is no such version.');
    let kept;
    const D = L.dir(n),
      to = JSON.parse(zlib.gunzipSync(fs.readFileSync(`${home(n)}/${v.id}.json.gz`)));
    if (now(n) !== x.list.find(q => q.id === x.base)?.print)
      kept = add(n, x, { name: 'Before going back', auto: true, spare: v.id }).id;
    const bump = Object.fromEntries(
        ['edit.json', 'layers.json'].map(f => [f, (+C.readJson(`${D}/${f}`, {}).version || 0) + 1]),
      ),
      real = fs.realpathSync(D),
      made = C.readJson(D + '/generated.json', []);
    for (const [f, t] of Object.entries(to)) {
      const p = path.join(D, f);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      if (!fs.realpathSync(path.dirname(p)).startsWith(real))
        throw Error('A folder of this project leads outside of it.');
      let s = t;
      // The name is not a part of a version
      if (f === 'project.json') {
        const { title: _, ...was } = JSON.parse(t),
          { title } = C.readJson(p, {});
        s = JSON.stringify({ ...was, ...(title ? { title } : {}) }, null, 1) + '\n';
      }
      if (bump[f])
        s =
          JSON.stringify({ ...JSON.parse(t), version: Math.max(bump[f], JSON.parse(t).version || 1) }, null, 1) + '\n';
      if (plain(p) && fs.readFileSync(p, 'utf8') === s) continue;
      fs.writeFileSync(p + '.new', s);
      fs.renameSync(p + '.new', p);
    }
    for (const f of files(n)) if (!(f in to)) fs.rmSync(`${D}/${f}`);
    Script.forget(n); // it speaks of another script
    // Pictures made since then are still there, and stay marked as generated
    if (made.length) {
      const was = C.readJson(D + '/generated.json', []);
      C.saveJson(D + '/generated.json', [...was, ...made.filter(m => !was.some(w => w.file === m.file))]);
    }
    x.base = v.id;
    C.saveJson(index(n), x);
    return { id: v.id, at: v.at, ...(kept ? { before: kept } : {}) };
  });
