// What the tracks show: the loudness of a sound, 40 values for every second, and small pictures of a video side by side. Kept in build/, so they are made once.
import fs from 'fs';
import crypto from 'crypto';
import { spawn } from 'child_process';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import * as M from './media.mjs';
import { stripCount } from './layout.mjs';
const PER = 40,
  RATE = 8000,
  working = new Map();
const once = (k, f) => {
  if (!working.has(k))
    working.set(
      k,
      f().finally(() => working.delete(k)),
    );
  return working.get(k);
};
const run = (args, data = () => {}) =>
  new Promise((ok, no) => {
    let e = '';
    const c = spawn('ffmpeg', ['-v', 'error', '-nostdin', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', data);
    c.stderr.on('data', d => (e = (e + d).slice(-1000)));
    c.on('error', no);
    c.on('close', k => (k ? no(Error(e.trim() || 'ffmpeg failed.')) : ok()));
  });
const byte = m => Math.min(255, Math.round(Math.sqrt(m) * 255)); // the root makes quiet speech visible
async function ofFile(f) {
  const out = [],
    each = RATE / PER;
  let k = 0,
    m = 0,
    rest = null;
  await run(['-i', f, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], d => {
    if (rest) d = Buffer.concat([rest, d]);
    const n = d.length >> 1;
    for (let i = 0; i < n; i++) {
      m = Math.max(m, Math.abs(d.readInt16LE(i * 2)));
      if (++k === each) {
        out.push(byte(m / 32768));
        k = m = 0;
      }
    }
    rest = d.length & 1 ? d.subarray(-1) : null;
  });
  return Buffer.from(out);
}
function ofSamples(x) {
  const each = L.RATE / PER,
    out = Buffer.alloc(Math.ceil(x.length / each));
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let k = i * each, e = Math.min(x.length, k + each); k < e; k += 3) m = Math.max(m, Math.abs(x[k]));
    out[i] = byte(m / 32768);
  }
  return out;
}
// what: scene:2, media:<name>, or file:<path in the project>
export async function peaks(n, what) {
  const [kind, ...r] = String(what).split(':'),
    id = r.join(':');
  if (kind === 'scene') {
    const s = L.timings(n)[+id - 1];
    if (!s) throw Error('There is no such scene.');
    return ofSamples(L.voice(n, +id, s));
  }
  let f;
  if (kind === 'media') {
    const m = E.media(n);
    if (!Object.hasOwn(m, id)) throw Error('There is no such media.');
    f = ['proxy.m4a', 'proxy.mp4'].map(x => `${M.home(n, id)}/${x}`).find(x => fs.existsSync(x));
    if (!f) throw Error('This media is not ready yet.');
  } else {
    f = (await import('./files.mjs')).where(n, id);
  }
  const st = fs.statSync(f),
    key = crypto.createHash('sha1').update(`${f}|${st.mtimeMs}|${st.size}`).digest('hex').slice(0, 20),
    to = `${L.dir(n)}/build/peaks/${key}.bin`;
  if (fs.existsSync(to)) return fs.readFileSync(to);
  return once(to, async () => {
    const b = await ofFile(f).catch(() => Buffer.alloc(0));
    fs.mkdirSync(L.dir(n) + '/build/peaks', { recursive: true });
    fs.writeFileSync(to + '.new', b);
    fs.renameSync(to + '.new', to);
    return b;
  });
}
export async function strip(n, id) {
  const m = E.media(n)[id],
    d = M.home(n, id),
    f = d + '/proxy.mp4',
    to = d + '/strip.jpg';
  if (!m || m.kind !== 'video' || !fs.existsSync(f)) throw Error('There are no pictures of this.');
  if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= fs.statSync(f).mtimeMs) return to;
  return once(to, async () => {
    const k = stripCount(m.duration);
    await run([
      '-i',
      f,
      '-vf',
      `fps=${k}/${m.duration},scale=128:72:force_original_aspect_ratio=increase,crop=128:72,tile=${k}x1`,
      '-frames:v',
      '1',
      '-q:v',
      '5',
      '-y',
      to + '.new.jpg',
    ]);
    fs.renameSync(to + '.new.jpg', to);
    return to;
  });
}
