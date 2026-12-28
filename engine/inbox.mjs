// Files sent for a planned video, before its project exists. In an order they are called "upload:<id>/<name>".
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as M from './media.mjs';
const DIR = () => C.home() + '/inbox',
  REF = /^upload:([a-f0-9]{12})\/([^/\0]+)$/;
export const isUpload = f => /^upload:/.test(f);
export function place(name) {
  name = path
    .basename(String(name || ''))
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}. _()-]/gu, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!name || name.length > 120) throw Error('Use a shorter name with letters, digits, dashes and dots.');
  if (!Object.values(M.TYPES).some(t => t.test(name))) throw Error('Only videos, photos and sounds can be used here.');
  const id = crypto.randomBytes(6).toString('hex');
  fs.mkdirSync(`${DIR()}/${id}`, { recursive: true });
  return { file: `upload:${id}/${name}`, path: `${DIR()}/${id}/${name}` };
}
export function find(ref) {
  const m = REF.exec(ref),
    f = m && m[2] !== '..' && `${DIR()}/${m[1]}/${m[2]}`;
  if (!f || !fs.existsSync(f))
    throw Error(`The uploaded file "${String(ref).split('/').pop()}" is not here any more. Upload it again.`);
  return f;
}
// Files that no order needs any more, a week after they came
export function tidy(used) {
  const d = DIR(),
    keep = new Set(used.map(r => REF.exec(r)?.[1]));
  for (const id of fs.existsSync(d) ? fs.readdirSync(d) : [])
    if (/^[a-f0-9]{12}$/.test(id) && !keep.has(id) && Date.now() - fs.statSync(`${d}/${id}`).mtimeMs > 7 * 864e5)
      fs.rmSync(`${d}/${id}`, { recursive: true, force: true });
}
