// The pieces of music of a project: made here, composed, or uploaded. audio/music.json keeps how each one was made, so it can be made again or varied.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { execFileSync } from 'child_process';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import { STYLES, PARTS, KEYS, VERSION, generate, spec } from './music.mjs';
export { STYLES, PARTS, KEYS };
const book = n => L.dir(n) + '/audio/music.json',
  records = n => {
    const l = C.readJson(book(n), []);
    return Array.isArray(l)
      ? l.filter(x => x && /^(audio|assets|footage)\/[^\0]+$/.test(x.file) && !x.file.split('/').includes('..'))
      : [];
  };
export const record = (n, x) => C.saveJson(book(n), [...records(n).filter(r => r.file !== x.file), x]);
// How a piece was made, to take along with it
export const recordOf = (n, file) => records(n).find(r => r.file === file);
const lengths = new Map();
// How long a sound file is, measured once
export function secondsOf(f) {
  try {
    const st = fs.statSync(f),
      k = `${f}|${st.size}|${st.mtimeMs}`;
    if (!lengths.has(k))
      lengths.set(
        k,
        +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], {
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: 10000,
        }) || 0,
      );
    return lengths.get(k);
  } catch {
    return 0;
  }
}
const NAMES = ['style', 'seed', 'bpm', 'key', 'mood', 'energy', 'busy', 'parts'];
export const about = x =>
  x.style && STYLES[x.style]
    ? [
        `${STYLES[x.style].name} ${x.seed}`,
        x.bpm && `${x.bpm} beats a minute`,
        x.key && `${x.key} ${x.mood === 'dark' ? 'minor' : 'major'}`,
      ]
        .filter(Boolean)
        .join(', ')
    : x.about || path.basename(x.file);
// All pieces, the newest first
export function list(n) {
  const D = L.dir(n),
    by = new Map(records(n).map(r => [r.file, r])),
    m = E.musicOf(n),
    used = new Set((m?.pieces || []).map(p => p.file).concat(m?.file || [])),
    own = fs.existsSync(D + '/audio')
      ? fs
          .readdirSync(D + '/audio')
          .filter(f => /^music-.*\.(wav|mp3|m4a|ogg|opus|flac)$/i.test(f))
          .map(f => 'audio/' + f)
      : [];
  return [...new Set([...own, ...by.keys(), ...used])]
    .filter(f => fs.existsSync(`${D}/${f}`))
    .map(file => {
      const r = by.get(file) || {},
        old = !r.style && /^audio\/music-([a-z0-9-]+)-(\d+)\.wav$/.exec(file),
        x = { ...r, file };
      if (old && STYLES[old[1]]) Object.assign(x, { style: old[1], seed: +old[2], old: true }); // from before settings were kept
      return {
        ...x,
        name: path.basename(file),
        about: about(x),
        from: x.style ? 'made' : /^audio\/music-composed/.test(file) ? 'composed' : 'uploaded',
        seconds: r.seconds || secondsOf(`${D}/${file}`),
        used: used.has(file),
        at: Math.round(fs.statSync(`${D}/${file}`).mtimeMs),
      };
    })
    .toSorted((a, b) => b.at - a.at);
}
// How long the video is, for music as long as it
export async function videoLength(n) {
  const { layout } = await import('./layout.mjs');
  return layout(E.load(n)).duration;
}
// What to make: the wishes of a person or an assistant, over the settings of a piece they liked
export async function wish(n, x) {
  let from = {};
  if (x.like) {
    const p = list(n).find(p => p.file === x.like || p.name === x.like);
    if (!p?.style) throw Error('Only the settings of a piece that was made here can be taken.');
    from = Object.fromEntries(NAMES.filter(k => k !== 'seed' && p[k]).map(k => [k, p[k]]));
    from.seconds = p.seconds;
  }
  const w = { ...from, ...Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== '')) };
  if (w.length !== undefined)
    w.seconds = w.length === 'video' ? Math.max(8, Math.min(900, await videoLength(n))) : +w.length;
  // Any other number, as long as none is asked for
  w.seed ||= crypto.randomInt(1, 1e6);
  return spec(w);
}
// Makes a piece, or finds it if these settings and this number were made before
export function make(n, x, progress) {
  const D = L.dir(n),
    key = p => JSON.stringify([p.version, ...NAMES.map(k => p[k]), p.asked]),
    want = { ...x, asked: x.seconds },
    same = records(n).find(r => r.version === VERSION && key(r) === key(want) && fs.existsSync(`${D}/${r.file}`));
  if (same) return { ...same, again: true };
  fs.mkdirSync(D + '/audio', { recursive: true });
  let file = `audio/music-${x.style}-${x.seed}.wav`;
  for (let k = 2; fs.existsSync(`${D}/${file}`); k++) file = `audio/music-${x.style}-${x.seed}-${k}.wav`;
  const tmp = `${D}/${file}.part`,
    r = generate(x, tmp, progress);
  fs.renameSync(tmp, `${D}/${file}`);
  const p = { ...r, file, asked: x.seconds };
  record(n, p);
  return p;
}
// A new piece lies under the video at once only if there was no music
export async function use(n, p, always) {
  if (!always && E.musicOf(n)?.file) return false;
  await E.useMusic(n, p.file, { about: about(p) });
  return true;
}
