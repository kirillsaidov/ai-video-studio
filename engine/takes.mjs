// What is recorded in the page arrives here while the person is still speaking, so nothing is lost when the page or the computer stops.
// A take in progress is audio/<scene>/<id>.pcm.part with what belongs to it in <id>.json.part; finish() makes the .wav.
import fs from 'fs';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
const place = (n, x) => `${L.dir(n)}/audio/${x.over ? 'over' : L.pad(x.scene)}`,
  ID = /^[\w-]{10,60}$/;
function find(n, id) {
  if (!ID.test(id || '')) throw Error('Unknown recording.');
  const A = L.dir(n) + '/audio';
  for (const d of fs.existsSync(A) ? fs.readdirSync(A) : []) {
    const f = `${A}/${d}/${id}`;
    if (fs.existsSync(f + '.json.part')) return { f, meta: C.readJson(f + '.json.part', {}) };
  }
  throw Error('Unknown recording.');
}
// {scene, first, from, lines:[{text,start,end}]} read along with a scene, or {over} the voice of a voice-over
export function begin(n, { scene, first = 0, from = 0, lines = [], over } = {}) {
  const id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
  let meta;
  if (over) {
    if (!E.load(n).over.some(o => o.id === over && o.type === 'voice')) throw Error('There is no such voice-over.');
    meta = { over };
  } else {
    if (!L.timings(n)[+scene - 1]) throw Error('No such scene.');
    lines = (Array.isArray(lines) ? lines : [])
      .slice(0, 500)
      .map(l => ({ text: String(l.text), start: +l.start, end: +l.end }));
    if (
      !lines.length ||
      lines.some(l => !Number.isFinite(l.start) || !Number.isFinite(l.end)) ||
      !Number.isFinite(+from) ||
      !lines[+first]
    )
      throw Error('Say what is being read.');
    meta = { scene: +scene, first: +first, from: +from, lines };
  }
  const d = place(n, meta);
  fs.mkdirSync(d, { recursive: true });
  C.saveJson(`${d}/${id}.json.part`, meta);
  fs.writeFileSync(`${d}/${id}.pcm.part`, '');
  return { id };
}
// 16-bit samples from byte `at` on. A piece that was sent twice changes nothing.
export function add(n, id, at, b) {
  const { f } = find(n, id),
    have = fs.statSync(f + '.pcm.part').size;
  if (!(at >= 0) || at > have) throw Error('A part of the recording is missing.');
  if (at + b.length > have) fs.appendFileSync(f + '.pcm.part', b.subarray(have - at));
  return { bytes: Math.max(have, at + b.length) };
}
export async function finish(n, id, stop) {
  const { f, meta } = find(n, id),
    b = fs.readFileSync(f + '.pcm.part'),
    x = new Int16Array(b.length >> 1);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2);
  const drop = () => {
    for (const e of ['.pcm.part', '.json.part']) fs.rmSync(f + e, { force: true });
  };
  if (x.length < L.RATE * 0.3) {
    drop();
    return { done: 0, next: meta.first || 0, empty: true };
  }
  if (meta.over) {
    let r = { over: meta.over };
    try {
      await E.setVoice(n, meta.over, L.trimSilence(x), 'mic');
    } catch (e) {
      fs.writeFileSync(f + '.wav', L.writeWav(x));
      r = { ...r, loose: true, why: e.message };
    }
    drop();
    return r;
  }
  const end = meta.from + x.length / L.RATE,
    r = L.addTake(n, meta.scene, id, x, {
      ...meta,
      stop: Number.isFinite(+stop) && stop !== null && stop !== undefined ? Math.min(+stop, end) : end,
    });
  drop();
  return r;
}
// Takes that were never finished, because the page was closed or the computer stopped
export async function recover(n) {
  const A = L.dir(n) + '/audio',
    out = [];
  for (const d of fs.existsSync(A) ? fs.readdirSync(A) : []) {
    let l;
    try {
      l = fs.readdirSync(`${A}/${d}`);
    } catch {
      continue;
    }
    for (const q of l) {
      if (!q.endsWith('.pcm.part') || Date.now() - fs.statSync(`${A}/${d}/${q}`).mtimeMs < 12000) continue;
      try {
        const r = await finish(n, q.slice(0, -9));
        if (!r.empty) out.push(r);
      } catch (e) {
        console.error('A recording could not be restored:', e.message);
      }
    }
  }
  return out;
}
