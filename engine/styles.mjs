// Video styles: a folder with style.json (name and generation settings), STYLE.md (rules for the AI), and optional style.css and parts.js
// that are loaded into every scene. The studio's own are in styles/, yours in the data folder.
import fs from 'fs';
import * as C from './config.mjs';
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
