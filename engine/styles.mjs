// Video styles: a folder with style.json (name and generation settings), STYLE.md (rules for the AI), and optional style.css and parts.js
// that are loaded into every scene. The studio's own are in styles/, yours in the data folder.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as Zip from './zip.mjs';
import { run } from './media.mjs';
import { problem as blender } from './blender.mjs';
const valid = n => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(n),
  mine = () => C.home() + '/styles',
  ours = () => C.ROOT + '/styles';
const at = n =>
  valid(n) ? [mine() + '/' + n, ours() + '/' + n].find(d => fs.existsSync(d + '/style.json')) : undefined;
export const dir = n => at(n) || ours() + '/studio'; // a style that was removed falls back to the usual one
export const load = n => {
  const d = dir(n),
    x = C.readJson(d + '/style.json', {});
  return {
    name: n,
    label: n,
    about: '',
    made: 'drawn',
    ...x,
    own: d.startsWith(mine() + '/'),
    dir: d,
    missing: !at(n),
    // Why it cannot be chosen now
    locked: x.needs === 'blender' ? blender() : '',
  };
};
export function list() {
  const names = d =>
    fs.existsSync(d) ? fs.readdirSync(d).filter(n => valid(n) && fs.existsSync(`${d}/${n}/style.json`)) : [];
  return [...new Set([...names(ours()), ...names(mine())])]
    .map(load)
    .sort((a, b) => a.own - b.own || (a.order || 99) - (b.order || 99) || a.label.localeCompare(b.label));
}
export const rules = n => {
  try {
    return fs.readFileSync(dir(n) + '/STYLE.md', 'utf8');
  } catch {
    return '';
  }
};
export const files = n => ['style.css', 'parts.js'].filter(f => fs.existsSync(`${dir(n)}/${f}`));
// Your own style starts as a copy of another one
export function copy(from, name, { label, about } = {}) {
  name ||= free(label);
  if (!valid(name)) throw Error('Use lowercase letters, digits and dashes for the name of the style.');
  if (at(name)) throw Error(`There is already a style called "${name}".`);
  const d = at(from);
  if (!d)
    throw Error(
      `There is no style called "${from}". Styles: ${list()
        .map(s => s.name)
        .join(', ')}.`,
    );
  const to = `${mine()}/${name}`;
  fs.cpSync(d, to, { recursive: true });
  const x = C.readJson(to + '/style.json', {});
  delete x.order;
  C.saveJson(to + '/style.json', {
    ...x,
    label: String(label || name).slice(0, 60),
    ...(about ? { about: String(about).slice(0, 300) } : {}),
    from,
  });
  return load(name);
}
export function remove(n) {
  const s = load(n);
  if (s.missing) throw Error(`There is no style called "${n}".`);
  if (!s.own) throw Error('This style belongs to the studio and stays.');
  fs.rmSync(s.dir, { recursive: true });
}
const FILES = ['STYLE.md', 'style.css', 'parts.js', 'style.json'];
export function write(n, file, text) {
  const s = load(n);
  if (s.missing) throw Error(`There is no style called "${n}".`);
  if (!s.own) throw Error('This style belongs to the studio. Copy it first, then change the copy.');
  if (!FILES.includes(file)) throw Error('Files of a style: ' + FILES.join(', '));
  text = String(text);
  if (text.length > 1e6) throw Error('This is too long.');
  if (file === 'style.json') {
    let x;
    try {
      x = JSON.parse(text);
    } catch (e) {
      throw Error('This is not valid JSON: ' + e.message);
    }
    if (!x.label || !['drawn', 'generated'].includes(x.made))
      throw Error('style.json needs "label", and "made": drawn or generated.');
  }
  fs.writeFileSync(`${s.dir}/${file}`, text);
  return load(n);
}

// ---- to give a style to others, and take one from them
const KNOWN =
    /^(STYLE\.md|style\.css|parts\.js|style\.json|preview\.(jpg|png)|example\/(SCRIPT\.md|scenes\.js|3d\/[\w-]{1,60}\.py|assets\/[\w-][\w. -]{0,80}\.(jpe?g|png|webp)))$/,
  TEXT = /\.(md|css|js|json|py)$/,
  MOST = 25e6;
// The files of a style and nothing else that may lie in its folder
export function parts(n) {
  const s = load(n);
  if (s.missing) throw Error(`There is no style called "${n}".`);
  return fs
    .readdirSync(s.dir, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => `${e.parentPath}/${e.name}`.slice(s.dir.length + 1))
    .filter(f => KNOWN.test(f))
    .sort();
}
export const packed = n => parts(n).map(f => ({ name: `${n}/${f}`, file: `${load(n).dir}/${f}` }));
const word = (v, most) =>
  typeof v === 'string'
    ? v
        .replace(/[\0-\x1f]+/g, ' ')
        .trim()
        .slice(0, most)
    : '';
// The file of somebody else, unpacked beside the styles. Only known files are taken, and only known words of style.json.
async function opened(f, to) {
  if (fs.statSync(f).size > MOST) throw Error('This file is too large for a style.');
  const z = await Zip.read(f, { max: 300, bytes: MOST });
  try {
    const root = z.list
      .map(e => e.fileName)
      .filter(n => /^([^/]+\/)?style\.json$/.test(n))
      .sort((a, b) => a.length - b.length)[0]
      ?.slice(0, -'style.json'.length);
    if (root === undefined) throw Error('This is not a video style: it has no style.json.');
    const left = [];
    for (const e of z.list) {
      const n = e.fileName.startsWith(root) ? e.fileName.slice(root.length) : '';
      if (!KNOWN.test(n)) {
        if (!/(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/.test(e.fileName)) left.push(e.fileName.slice(0, 120));
        continue;
      }
      if (e.uncompressedSize > (n === 'STYLE.md' ? 1e5 : TEXT.test(n) ? 1e6 : 8e6)) throw Error(`"${n}" is too large.`);
      fs.mkdirSync(path.dirname(`${to}/${n}`), { recursive: true });
      await z.save(e, `${to}/${n}`);
    }
    const x = C.readJson(to + '/style.json', null),
      label = word(x?.label, 60);
    if (!label || !['drawn', 'generated'].includes(x.made)) throw Error('Its style.json is damaged.');
    C.saveJson(to + '/style.json', {
      label,
      about: word(x.about, 300),
      made: x.made,
      ...(x.prompt ? { prompt: word(x.prompt, 2000) } : {}),
      ...(x.avoid ? { avoid: word(x.avoid, 1000) } : {}),
      ...(x.needs === 'blender' ? { needs: 'blender' } : {}),
    });
    return { label, left };
  } finally {
    z.close();
  }
}
async function within(f) {
  const d = `${C.home()}/import/style-${crypto.randomUUID()}`;
  fs.mkdirSync(d, { recursive: true });
  try {
    return await f(d);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}
// What is in it, before anything of it is used
export const look = f =>
  within(async d => {
    const { left } = await opened(f, d),
      read = n => (fs.existsSync(`${d}/${n}`) ? fs.readFileSync(`${d}/${n}`, 'utf8') : ''),
      all = fs
        .readdirSync(d, { recursive: true, withFileTypes: true })
        .filter(e => e.isFile())
        .map(e => `${e.parentPath}/${e.name}`.slice(d.length + 1))
        .sort();
    return {
      ...C.readJson(d + '/style.json', {}),
      rules: read('STYLE.md'),
      code: Object.fromEntries(all.filter(n => /\.(css|js|py)$/.test(n)).map(n => [n, read(n)])),
      files: all,
      left,
    };
  });
const slug = t =>
  word(t, 60)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 36)
    .replace(/^-+|-+$/g, '') || 'style';
// A name that no style has yet, so nothing is ever replaced
export function free(label) {
  const n = slug(label);
  for (let i = 1; ; i++) if (!at(i === 1 ? n : `${n}-${i}`)) return i === 1 ? n : `${n}-${i}`;
}
export const bring = (f, as) =>
  within(async d => {
    const { label } = await opened(f, d),
      wish = word(as, 60) || label,
      taken = list().map(s => s.label);
    let shown = wish;
    for (let i = 2; taken.includes(shown); i++) shown = `${wish} ${i}`;
    const name = free(shown);
    C.saveJson(d + '/style.json', { ...C.readJson(d + '/style.json', {}), label: shown });
    fs.mkdirSync(mine(), { recursive: true });
    fs.cpSync(d, `${mine()}/${name}`, { recursive: true });
    return load(name);
  });
// A file that came through the page or a link waits here until somebody has read what is in it
const HELD = () => C.home() + '/import';
export const hold = () => {
  fs.mkdirSync(HELD(), { recursive: true });
  for (const n of fs.readdirSync(HELD()))
    if (/^held-.*\.zip$/.test(n) && fs.statSync(`${HELD()}/${n}`).mtimeMs < Date.now() - 36e5)
      fs.rmSync(`${HELD()}/${n}`, { force: true });
  const id = crypto.randomUUID();
  return { id, file: `${HELD()}/held-${id}.zip` };
};
export const held = id => {
  const f = `${HELD()}/held-${id}.zip`;
  if (!/^[0-9a-f-]{36}$/.test(String(id)) || !fs.existsSync(f)) throw Error('Choose the file of the style again.');
  return f;
};
export async function picture(n, from) {
  const s = load(n);
  if (s.missing) throw Error(`There is no style called "${n}".`);
  if (!s.own) throw Error('This style belongs to the studio. Copy it first, then change the copy.');
  const t = `${s.dir}/preview.${crypto.randomUUID()}.jpg`;
  try {
    await run('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      from,
      '-vf',
      'scale=640:360:force_original_aspect_ratio=increase,crop=640:360',
      '-frames:v',
      '1',
      '-q:v',
      '3',
      t,
    ]);
    fs.rmSync(s.dir + '/preview.png', { force: true });
    fs.renameSync(t, s.dir + '/preview.jpg');
  } finally {
    fs.rmSync(t, { force: true });
  }
  return load(n);
}
