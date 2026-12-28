// Looking into the repository a video is about, without its secrets. Scheduled videos have no other way in.
import fs from 'fs';
import path from 'path';
import * as L from './lib.mjs';
const SKIP = /^(\.git|\.hg|\.svn|node_modules|\.dub|\.venv|venv|__pycache__|\.ssh|\.aws|\.gnupg)$/,
  SECRET =
    /^(\.env(\..*)?|.*\.(pem|key|p12|pfx|jks|keystore|kdbx)|id_[a-z0-9]+(\.pub)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|.*(credential|secret|password|token)s?.*\.(json|ya?ml|toml|ini|txt|env|conf|cfg)|keys?\.json)$/i;
function base(n) {
  if (!L.reposDir() || !fs.existsSync(L.reposDir())) throw Error('REPOS_DIR is not set.');
  const r = L.settings(n).repo;
  return fs.realpathSync(r ? `${L.reposDir()}/${r}` : L.reposDir());
}
function find(n, f = '.') {
  const b = base(n);
  let r;
  try {
    r = fs.realpathSync(path.resolve(b, f));
  } catch {
    throw Error(`"${f}" was not found.`);
  }
  if (r !== b && !r.startsWith(b + path.sep)) throw Error('This is outside the repository.');
  const parts = path.relative(b, r).split(path.sep);
  if (parts.some(p => SKIP.test(p)) || SECRET.test(path.basename(r)))
    throw Error('This file is left out, because it can hold secrets or is not source.');
  return { b, r };
}
const walk = (d, out = []) => {
  for (const x of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (x.isDirectory() ? SKIP.test(x.name) : !x.isFile() || SECRET.test(x.name)) continue;
    const f = d + '/' + x.name;
    if (x.isDirectory()) walk(f, out);
    else out.push(f);
    if (out.length > 20000) return out;
  }
  return out;
};
const text = f => {
  if (fs.statSync(f).size > 3e6) return null;
  const b = fs.readFileSync(f);
  return b.subarray(0, 4000).includes(0) ? null : b.toString('utf8');
};
export function files(n, sub) {
  const { b, r } = find(n, sub),
    all = walk(r).map(f => path.relative(b, f));
  return (
    all.slice(0, 800).join('\n') +
    (all.length > 800 ? `\n... and ${all.length - 800} more. Name a folder to see less.` : '')
  );
}
export function search(n, q, sub) {
  let re;
  try {
    re = new RegExp(q);
  } catch (e) {
    throw Error('This is not a valid search: ' + e.message);
  }
  const { b, r } = find(n, sub),
    out = [];
  for (const f of fs.statSync(r).isFile() ? [r] : walk(r)) {
    const t = text(f);
    if (t === null) continue;
    for (const [i, l] of t.split('\n').entries())
      if (re.test(l.slice(0, 2000))) {
        out.push(`${path.relative(b, f)}:${i + 1}: ${l.trim().slice(0, 240)}`);
        if (out.length >= 200) return out.join('\n') + '\n... more. Search for something narrower.';
      }
  }
  return out.join('\n') || 'Nothing found.';
}
export function read(n, f, part) {
  const { r } = find(n, f),
    t = text(r);
  if (t === null) throw Error('This is not a text file. Use "copy" for pictures.');
  const l = t.split('\n'),
    m = /^(\d+)-(\d+)$/.exec(part || ''),
    a = m ? +m[1] : 1,
    z = Math.min(l.length, m ? +m[2] : a + 599);
  return (
    l
      .slice(a - 1, z)
      .map((x, i) => `${a + i}\t${x}`)
      .join('\n') +
    (z < l.length ? `\n... ${l.length} lines. Continue with ${z + 1}-${Math.min(l.length, z + 600)}.` : '')
  );
}
export function copy(n, f) {
  const { r } = find(n, f);
  if (!fs.statSync(r).isFile()) throw Error('Choose one file.');
  const d = L.dir(n) + '/assets';
  fs.mkdirSync(d, { recursive: true });
  const x = path.extname(r),
    b = path.basename(r, x);
  let to = b + x,
    k = 2;
  while (fs.existsSync(`${d}/${to}`) && !fs.readFileSync(`${d}/${to}`).equals(fs.readFileSync(r)))
    to = `${b}-${k++}${x}`;
  fs.copyFileSync(r, `${d}/${to}`);
  return 'assets/' + to;
}
