// All projects of a user: search, folders, archive, trash, copies, export and import. library.json: {folders:[..], projects:{name:{folder,archived,opened}}}
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { isDeepStrictEqual } from 'util';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as O from './options.mjs';
import * as Zip from './zip.mjs';
import * as Spend from './spend.mjs';
import * as M from './media.mjs';
import * as Chat from './chat.mjs';
import * as E from './edit.mjs';
const FILE = () => C.home() + '/library.json',
  TRASH = () => L.videos() + '/.trash',
  EMPTY = { folders: [], projects: {} };
const read = () => ({ ...EMPTY, ...C.readJson(FILE(), {}) }),
  locked = f => {
    fs.mkdirSync(C.home(), { recursive: true });
    return C.locked(C.home() + '/library.lock', f);
  };
const change = f =>
  locked(() => {
    const x = read(),
      r = f(x);
    for (const k of Object.keys(x.projects)) if (!Object.keys(x.projects[k]).length) delete x.projects[k];
    C.saveJson(FILE(), x);
    return r;
  });
const folderName = v => {
  v = String(v || '').trim();
  if (!v || v.length > 60 || /[\x00-\x1f]/.test(v)) throw Error('Give the folder a name of up to 60 characters.');
  return v;
};
const must = n => {
    if (!L.exists(n)) throw Error(`There is no project called "${n}".`);
    return n;
  },
  mtime = f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0;
export const folders = () => read().folders;
// A picture for the project's card
export const cover = n => ['output/thumbnail.png'].find(f => fs.existsSync(`${L.dir(n)}/${f}`));
function words(n) {
  const D = L.dir(n),
    t = f => {
      try {
        return fs.readFileSync(`${D}/${f}`, 'utf8');
      } catch {
        return '';
      }
    };
  return [
    n,
    C.readJson(D + '/publish.json', {}).title,
    t('SCRIPT.md'),
    L.kind(n) === 'footage' ? t('PLAN.md') + ' ' + t('edit.json') : '',
  ]
    .join('\n')
    .toLowerCase();
}
const changed = n =>
  Math.max(
    ...[
      'SCRIPT.md',
      'scenes.js',
      'edit.json',
      'project.json',
      'publish.json',
      'PLAN.md',
      'layers.json',
      'media.json',
      'output/final.mp4',
    ].map(f => mtime(`${L.dir(n)}/${f}`)),
  );
// state: active, archived or all; folder: a name, or '' for those in none; sort: changed, name, created
export function list({ search = '', folder, state = 'active', sort = 'changed', kind, style } = {}) {
  const lib = read(),
    q = String(search).toLowerCase().split(/\s+/).filter(Boolean);
  const all = L.list().map(n => {
    const x = lib.projects[n] || {},
      s = L.settings(n),
      k = L.kind(n);
    return {
      name: n,
      title: String(C.readJson(L.dir(n) + '/publish.json', {}).title || ''),
      kind: k,
      style: s.style || 'studio',
      repo: s.repo,
      folder: x.folder || '',
      archived: !!x.archived,
      changed: changed(n),
      created: s.created || fs.statSync(L.dir(n)).birthtimeMs,
      cover: cover(n),
      final: fs.existsSync(L.dir(n) + '/output/final.mp4'),
    };
  });
  return all
    .filter(
      p =>
        (state === 'all' || p.archived === (state === 'archived')) &&
        (folder === undefined || folder === null || p.folder === folder) &&
        (!kind || p.kind === kind) &&
        (!style || p.style === style) &&
        (!q.length || (t => q.every(w => t.includes(w)))(words(p.name))),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'created'
          ? b.created - a.created
          : b.changed - a.changed,
    );
}
export const addFolder = v =>
  change(x => {
    v = folderName(v);
    if (x.folders.some(f => f.toLowerCase() === v.toLowerCase()))
      throw Error(`There is already a folder called "${v}".`);
    x.folders.push(v);
    x.folders.sort((a, b) => a.localeCompare(b));
    return v;
  });
export const renameFolder = (a, b) =>
  change(x => {
    b = folderName(b);
    if (!x.folders.includes(a)) throw Error(`There is no folder called "${a}".`);
    if (x.folders.some(f => f !== a && f.toLowerCase() === b.toLowerCase()))
      throw Error(`There is already a folder called "${b}".`);
    x.folders = x.folders.map(f => (f === a ? b : f)).sort((p, q) => p.localeCompare(q));
    for (const p of Object.values(x.projects)) if (p.folder === a) p.folder = b;
    return b;
  });
// The projects in it stay, without a folder
export const removeFolder = v =>
  change(x => {
    if (!x.folders.includes(v)) throw Error(`There is no folder called "${v}".`);
    x.folders = x.folders.filter(f => f !== v);
    for (const p of Object.values(x.projects)) if (p.folder === v) delete p.folder;
  });
export const move = (n, folder) =>
  change(x => {
    must(n);
    const p = (x.projects[n] ??= {});
    if (!folder) {
      delete p.folder;
      return;
    }
    folder = folderName(folder);
    const f = x.folders.find(f => f.toLowerCase() === folder.toLowerCase());
    if (!f) {
      x.folders.push(folder);
      x.folders.sort((a, b) => a.localeCompare(b));
    }
    p.folder = f || folder;
  });
export const archive = (n, on = true) =>
  change(x => {
    must(n);
    const p = (x.projects[n] ??= {});
    if (on) p.archived = true;
    else delete p.archived;
  });
const fresh = n => {
  if (!L.validName(n)) throw Error('Use lowercase letters, digits and dashes for the name.');
  if (fs.existsSync(L.dir(n))) throw Error(`A project named "${n}" already exists.`);
  return n;
};
export const free = base => {
  base =
    String(base)
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'video';
  let n = base,
    k = 2;
  while (fs.existsSync(L.dir(n))) n = `${base}-${k++}`;
  return n;
};
const same = n => (L.validName(n) && !fs.existsSync(L.dir(n)) ? n : free(n));
export const idle = n => {
  const f = fs.existsSync(C.home() + '/runs') ? fs.readdirSync(C.home() + '/runs') : [];
  if (
    f.some(f => {
      const r = C.readJson(`${C.home()}/runs/${f}`, {});
      return r.project === n && r.state === 'running';
    })
  )
    throw Error('This project is being made right now. Stop that first.');
  if (L.inWork(n)) throw Error('Something is being made in this project right now. Wait, or stop it first.');
  if (Chat.open(n)) throw Error('The assistant has not finished its work on this project. Stop it first.');
};
// The conversation goes where the project goes. In another folder the assistant cannot resume its session, but the messages stay.
const chatOf = n => `${C.home()}/chats/${n}.json`,
  moveChat = (a, b, resume) => {
    fs.rmSync(chatOf(b), { force: true });
    if (!fs.existsSync(chatOf(a))) return;
    fs.renameSync(chatOf(a), chatOf(b));
    if (!resume) C.saveJson(chatOf(b), { ...C.readJson(chatOf(b), { messages: [] }), sessions: {} });
  };
const runs = f => {
  const d = C.home() + '/runs';
  for (const x of fs.existsSync(d) ? fs.readdirSync(d) : [])
    if (x.endsWith('.json')) {
      const r = C.readJson(`${d}/${x}`, null);
      if (r && f(r)) C.saveJson(`${d}/${x}`, r);
    }
};
export async function rename(n, to) {
  must(n);
  if (n === to) return to;
  fresh(to);
  idle(n);
  fs.renameSync(L.dir(n), L.dir(to));
  moveChat(n, to);
  await change(x => {
    if (x.projects[n]) {
      x.projects[to] = x.projects[n];
      delete x.projects[n];
    }
  });
  // Assistants keep a conversation by the folder it was in
  runs(r => r.project === n && ((r.project = to), delete r.session, true));
  await Spend.rename(n, to);
  return to;
}
const SKIP =
  /^(build|output\/clean\.mp4|generating\.json|script-changes\.json)(\/|$)|(^|\/)(\.dub|node_modules|\.git|\.versions)(\/|$)/;
export const filesOf = n => {
  const D = L.dir(n);
  return fs
    .readdirSync(D, { recursive: true })
    .map(String)
    .filter(f => !SKIP.test(f) && !/\.(part|lock)$|(^|\/)\.edit-lock/.test(f) && fs.lstatSync(`${D}/${f}`).isFile())
    .sort();
};
export async function duplicate(n, to) {
  must(n);
  to = to ? fresh(to) : free(n + '-copy');
  const tmp = `${L.videos()}/.copy-${crypto.randomUUID()}`;
  try {
    for (const f of filesOf(n)) {
      if (f.startsWith('output/')) continue;
      fs.mkdirSync(path.dirname(`${tmp}/${f}`), { recursive: true });
      fs.copyFileSync(`${L.dir(n)}/${f}`, `${tmp}/${f}`);
    }
    fs.mkdirSync(tmp + '/output', { recursive: true });
    fs.renameSync(tmp, L.dir(to));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const x = C.readJson(L.dir(to) + '/project.json', {});
  C.saveJson(L.dir(to) + '/project.json', { ...x, created: Date.now() });
  await change(l => {
    const f = l.projects[n]?.folder;
    if (f) l.projects[to] = { folder: f };
  });
  return to;
}
// ---- trash: nothing is deleted before the user empties it
export async function trash(n) {
  must(n);
  idle(n);
  fs.mkdirSync(TRASH(), { recursive: true });
  const id = `${n}~${Date.now().toString(36)}`;
  fs.renameSync(L.dir(n), `${TRASH()}/${id}`);
  moveChat(n, id, true);
  await change(x => {
    const p = x.projects[n];
    if (p) {
      (x.trashed ??= {})[id] = p;
      delete x.projects[n];
    }
  });
  return id;
}
const inTrash = id => {
  if (!/^[a-z0-9][a-z0-9-]{0,60}~[a-z0-9]+$/.test(id || '') || !fs.existsSync(`${TRASH()}/${id}`))
    throw Error('This is not in the trash.');
  return id;
};
const sizeOf = d => {
  let s = 0;
  for (const f of fs.readdirSync(d, { recursive: true })) {
    const x = fs.lstatSync(`${d}/${f}`, { throwIfNoEntry: false });
    if (x?.isFile()) s += x.size;
  }
  return s;
};
export const size = n => sizeOf(L.dir(must(n)));
export const trashed = () =>
  (fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()) : [])
    .filter(d => /~/.test(d))
    .map(id => ({ id, name: id.split('~')[0], at: parseInt(id.split('~')[1], 36), bytes: sizeOf(`${TRASH()}/${id}`) }))
    .sort((a, b) => b.at - a.at);
export async function restore(id) {
  inTrash(id);
  const n = same(id.split('~')[0]);
  fs.renameSync(`${TRASH()}/${id}`, L.dir(n));
  moveChat(id, n, n === id.split('~')[0]);
  await change(x => {
    if (x.trashed?.[id]) {
      x.projects[n] = x.trashed[id];
      delete x.trashed[id];
    }
  });
  return n;
}
export async function erase(id) {
  inTrash(id);
  fs.rmSync(`${TRASH()}/${id}`, { recursive: true });
  fs.rmSync(chatOf(id), { force: true });
  await change(x => {
    if (x.trashed) delete x.trashed[id];
  });
}
export async function empty() {
  const l = trashed();
  for (const t of l) await erase(t.id);
  return l.length;
}
// ---- one file with the whole project. Footage that lies in the footage folder is put inside, so it works on another computer.
export function pack(n, { footage = true } = {}) {
  must(n);
  const D = L.dir(n),
    list = filesOf(n),
    out = [],
    put = (name, x) => out.push({ name: `${n}/${name}`, ...x }),
    media = C.readJson(D + '/media.json', null),
    edited = media && structuredClone(media);
  if (edited && footage) {
    const used = new Set(list.map(f => f.toLowerCase()));
    for (const m of Object.values(edited))
      if (m.file?.startsWith('footage:')) {
        let src;
        try {
          src = M.source(n, m);
        } catch {
          continue;
        }
        const base = path.basename(src);
        let f = 'footage/' + base,
          k = 2;
        while (used.has(f.toLowerCase()))
          f = `footage/${path.basename(base, path.extname(base))}-${k++}${path.extname(base)}`;
        used.add(f.toLowerCase());
        put(f, { file: src });
        m.file = f;
      }
  }
  for (const f of list)
    if (f === 'media.json' && edited) put(f, { data: Buffer.from(JSON.stringify(edited, null, 1)) });
    else put(f, { file: `${D}/${f}` });
  put('studio.json', { data: Buffer.from(JSON.stringify({ format: 1, name: n, exported: new Date().toISOString() })) });
  return out;
}
const MAY =
  /^(SCRIPT\.md|wording\.json|PLAN\.md|scenes\.js|thumbnail\.js|project\.json|publish\.json|edit\.json|edit-history\.json|layers\.json|layers-history\.json|media\.json|generated\.json|look\.json|studio\.json|(code|audio|assets|footage|notes|output|transcripts)\/.+)$/;
export async function unpack(file, { name } = {}) {
  const z = await Zip.read(file),
    tmp = `${L.videos()}/.import-${crypto.randomUUID()}`;
  fs.mkdirSync(L.videos(), { recursive: true });
  try {
    const roots = new Set(z.list.map(e => e.fileName.split('/')[0])),
      flat = z.list.some(e => /^(SCRIPT\.md|edit\.json)$/.test(e.fileName));
    if (!flat && roots.size !== 1) throw Error('This is not an exported project.');
    const root = flat ? '' : [...roots][0] + '/',
      seen = new Set(),
      skipped = [];
    if (!z.list.some(e => [root + 'SCRIPT.md', root + 'edit.json'].includes(e.fileName)))
      throw Error('This is not an exported project: it has no script and no timeline.');
    const disk = fs.statfsSync(L.videos());
    if (z.bytes > disk.bavail * disk.bsize * 0.95) throw Error('There is not enough free space for this project.');
    for (const e of z.list) {
      const f = e.fileName.slice(root.length);
      if (!MAY.test(f) || f.split('/').some(p => !p || p.startsWith('.') || p === 'node_modules') || f.length > 400) {
        skipped.push(f);
        continue;
      }
      const to = path.join(tmp, f);
      if (!to.startsWith(tmp + path.sep)) throw Error('This file contains unsafe paths.');
      if (seen.has(f) || fs.existsSync(to)) throw Error(`"${f}" is in the file twice.`);
      seen.add(f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      await z.save(e, to);
    }
    verify(tmp);
    for (const d of ['assets', 'audio', 'notes', 'output']) fs.mkdirSync(`${tmp}/${d}`, { recursive: true });
    const about = C.readJson(tmp + '/studio.json', {});
    fs.rmSync(tmp + '/studio.json', { force: true });
    const n = name ? fresh(name) : same(about.name || root.slice(0, -1) || 'imported');
    fs.renameSync(tmp, L.dir(n));
    return { name: n, skipped };
  } finally {
    z.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// What the studio reads later has to have the right form, whoever wrote it
function verify(d) {
  const json = f => {
    if (!fs.existsSync(`${d}/${f}`)) return;
    let x;
    try {
      x = JSON.parse(fs.readFileSync(`${d}/${f}`, 'utf8'));
    } catch {
      throw Error(`${f} in this project is damaged.`);
    }
    if (!x || typeof x !== 'object') throw Error(`${f} in this project is damaged.`);
    return x;
  };
  const inside = f =>
      typeof f === 'string' &&
      !f.startsWith('footage:') &&
      !path.isAbsolute(f) &&
      path.join(d, f).startsWith(d + path.sep),
    p = json('project.json') || {},
    ok = {};
  for (const o of O.OPTIONS) {
    const v =
      o.name === 'pace'
        ? p.wpm
        : o.name === 'voice'
          ? p.voice?.provider
          : o.name.includes('.')
            ? p[o.name.split('.')[0]]?.[o.name.split('.')[1]]
            : p[o.name];
    if (v === undefined || o.name === 'repo') continue;
    try {
      ok[o.name] = O.check(o.name, v);
    } catch {}
  }
  const clean = {
    wpm: ok.pace || 140,
    ...Object.fromEntries(
      ['style', 'size', 'fps', 'quality', 'codec', 'language'].filter(k => ok[k] !== undefined).map(k => [k, ok[k]]),
    ),
    ...(ok.voice && ok.voice !== 'own'
      ? {
          voice: {
            provider: ok.voice,
            model: ok['voice.model'] || '',
            voice: ok['voice.voice'] || '',
            speed: ok['voice.speed'] || 1,
            ...(p.voice.say && typeof p.voice.say === 'object'
              ? { say: Object.fromEntries(Object.entries(p.voice.say).filter(([, v]) => typeof v === 'string')) }
              : {}),
          },
        }
      : {}),
    ...(p.music && (!p.music.file || inside(p.music.file))
      ? {
          music: {
            ...(p.music.file ? { file: p.music.file } : {}),
            level: ok['music.level'] ?? -14,
            about: String(p.music.about || '').slice(0, 200),
          },
        }
      : {}),
    ...(typeof p.repo === 'string' && L.repos().includes(p.repo) ? { repo: p.repo } : {}),
    created: Date.now(),
  };
  C.saveJson(d + '/project.json', clean);
  const m = json('media.json');
  if (m)
    for (const [k, x] of Object.entries(m)) {
      if (
        !/^[a-z0-9-]{1,60}$/.test(k) ||
        !x ||
        !['video', 'image', 'audio'].includes(x.kind) ||
        !(
          inside(x.file) ||
          (typeof x.file === 'string' &&
            /^footage:(?!.*(^|\/)\.\.(\/|$))[^\0]+$/.test(x.file) &&
            !path.isAbsolute(x.file.slice(8)))
        )
      )
        throw Error('media.json in this project is damaged.');
    }
  const id = v => typeof v === 'string' && /^[a-z]\d{1,9}$/.test(v),
    timeline = e => {
      if (!e) return;
      if (
        !Array.isArray(e.over) ||
        (e.clips !== undefined && !Array.isArray(e.clips)) ||
        [...e.over, ...(e.clips || [])].some(o => !o || !id(o.id) || (o.file !== undefined && !inside(o.file)))
      )
        throw Error('The timeline in this project is damaged.');
    };
  for (const f of ['edit.json', 'layers.json']) {
    const e = json(f);
    timeline(e);
    if (e) {
      const t = E.tidy(e, f === 'edit.json'),
        x = f === 'edit.json' ? t : { version: t.version, tracks: t.tracks, base: t.base, over: t.over };
      if (t.over.length < e.over.length || t.clips.length < (e.clips || []).length)
        throw Error('The timeline in this project is damaged.');
      if (!isDeepStrictEqual({ ...e }, x)) C.saveJson(`${d}/${f}`, x);
    }
  }
  if (m) C.saveJson(d + '/media.json', E.tidyMedia(m));
  for (const s of fs.existsSync(d + '/audio') ? fs.readdirSync(d + '/audio') : []) {
    const l = json(`audio/${s}/lines.json`);
    if (l && !Array.isArray(l.lines)) throw Error('The recordings in this project are damaged.');
  }
  for (const f of ['edit-history.json', 'layers-history.json']) {
    const h = json(f);
    if (h)
      try {
        for (const e of [...h.undo, ...h.redo]) timeline(e);
      } catch {
        fs.rmSync(`${d}/${f}`);
      }
  }
  if ((json('wording.json') || []).some?.(w => !Array.isArray(w?.lines)) ?? true)
    throw Error('wording.json in this project is damaged.');
  json('publish.json');
  json('generated.json');
  json('look.json');
}
