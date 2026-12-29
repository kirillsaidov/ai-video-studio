// Speech recognition for footage and for speaking in the chat, off until chosen in Settings. Vosk works on this computer; OpenRouter is paid and receives the sound.
import fs from 'fs';
import { spawn } from 'child_process';
import * as C from './config.mjs';
import * as K from './components.mjs';
import * as L from './lib.mjs';
import * as M from './media.mjs';
import * as E from './edit.mjs';
import * as S from './services.mjs';
import { paid } from './spend.mjs';
const samples = (f, from, len) =>
  M.run(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      ...(from ? ['-ss', String(from)] : []),
      ...(len ? ['-t', String(len)] : []),
      '-i',
      f,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      's16le',
      '-',
    ],
    { out: true },
  );
const vosk = (dir, pcm, tick = () => {}) =>
  new Promise((ok, no) => {
    const words = [];
    let b = '',
      e = '';
    const c = spawn(K.voskPython(), [C.ROOT + '/engine/hear.py', dir], { stdio: ['pipe', 'pipe', 'pipe'] });
    c.stdout.setEncoding('utf8').on('data', d => {
      b += d;
      const x = b.split('\n');
      b = x.pop();
      for (const l of x) {
        const q = JSON.parse(l);
        if (q.word) words.push(q);
        else tick(q.at / (pcm.length / 32000));
      }
    });
    c.stderr.on('data', d => (e = (e + d).slice(-2000)));
    c.stdin.on('error', () => {});
    c.on('error', no);
    c.on('close', k => (k ? no(Error('Vosk stopped: ' + e.trim().split('\n').pop())) : ok(words)));
    c.stdin.end(pcm);
  });
// Vosk does not know which language it hears. Try a piece with each downloaded one; the right one is sure of more words.
async function language(pcm, models, slowly) {
  if (models.length === 1) return models[0];
  const step = 16000,
    lv = [];
  for (let i = 0; i + step * 2 <= pcm.length; i += step * 2) {
    let e = 0;
    for (let j = i; j < i + step * 2; j += 16) e += Math.abs(pcm.readInt16LE(j));
    lv.push(e);
  }
  const n = 20;
  let best = 0,
    top = -1;
  for (let i = 0; i < Math.max(1, lv.length - n); i++) {
    const s = lv.slice(i, i + n).reduce((a, b) => a + b, 0);
    if (s > top) {
      top = s;
      best = i;
    }
  }
  const piece = pcm.subarray(best * step * 2, (best + n) * step * 2);
  let r = [];
  // A large model needs several GB, so in the chat they take turns
  if (slowly) for (const m of models) r.push(await vosk(m.dir, piece));
  else r = await Promise.all(models.map(m => vosk(m.dir, piece)));
  const score = r.map(w => w.reduce((a, x) => a + Math.max(0, x.conf - 0.5) * (x.end - x.start), 0));
  return models[score.indexOf(Math.max(...score))];
}
const NAMES = { en: 'English', ru: 'Russian', kz: 'Kazakh' };
// Which one is chosen, if it can work
function chosen() {
  const provider = C.get('listen.provider');
  if (provider === 'off') throw Error('Speech recognition is off. Choose Vosk or OpenRouter in Settings.');
  if (provider === 'vosk') {
    if (!K.voskPython()) throw Error('Vosk is not downloaded yet. Add it in Settings, under Speech recognition.');
    if (!K.voskModels().length) throw Error('Download at least one language for Vosk in Settings.');
  }
  return provider;
}
export function plan(n, ids) {
  const M0 = E.media(n),
    all = ids?.length ? ids : Object.keys(M0).filter(k => M0[k].audio && !M.transcript(n, k));
  for (const k of all) {
    if (!M0[k]) throw Error(`There is no media "${k}".`);
    if (!M0[k].audio) throw Error(`"${k}" has no sound.`);
  }
  return { ids: all, provider: chosen(), project: n, seconds: all.reduce((a, k) => a + M0[k].duration, 0) };
}
// The model from Settings, or the cheapest one with a known price
async function model() {
  const id = C.get('listen.model');
  if (id) return id;
  const l = (
    await Promise.all(
      (await S.models('listen'))
        .filter(m => m.words)
        .map(async m => ({
          id: m.id,
          usd: m.price ? await S.price('listen', m.id, 600) : null,
        })),
    )
  )
    .filter(m => m.usd !== null)
    .sort((a, b) => a.usd - b.usd);
  if (!l.length) throw Error('Choose a speech recognition model in Settings.');
  return l[0].id;
}
export async function estimate(p) {
  return p.provider === 'vosk' ? 0 : S.price('listen', await model(), p.seconds);
}
export async function transcribe(n, p, progress = () => {}) {
  const M0 = E.media(n);
  let k = 0;
  for (const id of p.ids) {
    const f = M.source(n, M0[id]),
      say = x => progress((k + x) / p.ids.length, 'Listening to ' + id);
    say(0);
    const r = p.provider === 'vosk' ? await local(n, f, say) : await online(n, f, M0[id].duration, say);
    fs.mkdirSync(L.dir(n) + '/transcripts', { recursive: true });
    C.saveJson(`${L.dir(n)}/transcripts/${id}.json`, { ...r, by: p.provider });
    k++;
  }
  return p.ids;
}
// What someone said in a sound file, as text to read. The times of the words do not matter here.
const TOP = 600;
let turn = Promise.resolve();
export async function hear(n, f) {
  const provider = chosen(),
    x = await L.decode(f);
  if (x.length > L.RATE * TOP) throw Error(`This is too long. At most ${TOP / 60} minutes at a time.`);
  // Silence is not worth waiting or paying for
  let loud = 0;
  for (let i = 0; i < x.length; i++) loud = Math.max(loud, Math.abs(x[i]));
  if (x.length < L.RATE * 0.2 || loud < 200) throw Error(NOTHING);
  const go = () => (provider === 'vosk' ? local(n, f, () => {}, true) : online(n, f, 0, () => {}, true)),
    // One at a time, for the memory that Vosk needs
    r = await (provider === 'vosk' ? (turn = turn.catch(() => {}).then(go)) : go()),
    text = (r.text || r.words.map(w => w.word).join(' ')).trim();
  if (!text) throw Error(NOTHING);
  return { text, language: r.language };
}
const NOTHING = 'Nothing was heard. Speak closer to the microphone, or choose another one on the Record page.';
export const hearing = async seconds => (chosen() === 'vosk' ? 0 : S.price('listen', await model(), seconds));
const language0 = n => L.settings(n).language || 'auto';
async function local(n, f, say, slowly = false) {
  const want = language0(n),
    big = C.get('listen.size') === 'small' ? -1 : 1,
    size = x => (x.size === 'large' ? big : 0);
  let models = K.voskModels()
    .sort((a, b) => size(b) - size(a))
    .filter((m, i, a) => a.findIndex(q => q.lang === m.lang) === i);
  if (want !== 'auto') {
    models = models.filter(m => m.lang === want);
    if (!models.length) throw Error(`Vosk ${NAMES[want]} is not downloaded. Add it in Settings.`);
  }
  const pcm = await samples(f),
    m = await language(pcm, models, slowly);
  return { language: m.lang, words: (await vosk(m.dir, pcm, say)).map(({ conf, ...w }) => w) };
}
// Loudness of every 20 ms, and from which loudness on someone speaks
const FRAME = (L.RATE / 50) | 0;
function levels(x) {
  const e = new Float32Array(Math.ceil(x.length / FRAME));
  for (let i = 0; i < e.length; i++) {
    let s = 0;
    const to = Math.min(x.length, (i + 1) * FRAME);
    for (let j = i * FRAME; j < to; j += 4) s += Math.abs(x[j]);
    e[i] = s / Math.max(1, (to - i * FRAME) / 4);
  }
  const l = Float32Array.from(e).sort(),
    at = q => l[Math.min(l.length - 1, (l.length * q) | 0)] || 0,
    low = at(0.1),
    top = at(0.95);
  return { e, from: Math.max(20, low + (top - low) * 0.12) };
}
// The parts in which someone speaks, divided at pauses: [from, to] in samples
export function spoken(x) {
  const { e, from } = levels(x),
    runs = [];
  for (let i = 0; i < e.length; i++) {
    if (e[i] < from) continue;
    const r = runs.at(-1);
    if (r && i - r[1] < 15) r[1] = i + 1;
    else runs.push([i, i + 1]);
  }
  const l = [];
  for (const r of runs) {
    const p = l.at(-1);
    // Very short parts are hard to understand alone
    if (p && r[0] - p[1] < 50 && r[1] - p[0] < 200) p[1] = r[1];
    else l.push([...r]);
  }
  const out = [];
  for (let [a, b] of l) {
    if (b - a < 6) continue;
    while (b - a > 1000) {
      let k = a + 600;
      for (let i = a + 600; i < a + 1000; i++) if (e[i] < e[k]) k = i;
      out.push([a, k]);
      a = k;
    }
    out.push([a, b]);
  }
  return out.map(([a, b]) => [Math.max(0, a - 5) * FRAME, Math.min(x.length, (b + 5) * FRAME)]);
}
// Words without times, spread over the moments in which someone speaks, longer words over more of it
export function spread(text, x, at = 0) {
  const w = String(text).trim().split(/\s+/).filter(Boolean);
  if (!w.length) return [];
  const { e, from } = levels(x),
    on = [...e.keys()].filter(i => e[i] >= from),
    f = on.length ? on : [...e.keys()],
    all = w.reduce((a, y) => a + y.length + 1, 0),
    sec = k => +(at + (k * FRAME) / L.RATE).toFixed(3);
  let n = 0;
  return w.map(word => {
    const a = f[Math.min(f.length - 1, ((n / all) * f.length) | 0)];
    n += word.length + 1;
    const b = f[Math.max(0, Math.min(f.length - 1, Math.ceil((n / all) * f.length) - 1))] + 1;
    return { word, start: sec(a), end: sec(Math.max(b, a + 1)) };
  });
}
async function online(n, f, duration, say, loose = false) {
  const model0 = await model(),
    want = language0(n),
    x = await L.decode(f),
    R = L.RATE,
    words = [],
    known = (await S.models('listen').catch(() => [])).find(m => m.id === model0);
  let lang = '',
    text = '',
    // A model that is not in the list is asked for the times of the words; it may not know them
    exact = !loose && (known ? known.words : true),
    guessed = false;
  const ask = async (part, times) => {
    const form = new FormData(),
      sec = part.length / R;
    form.set('file', new Blob([L.writeWav(part)], { type: 'audio/wav' }), 'sound.wav');
    form.set('model', model0);
    form.set('response_format', times ? 'verbose_json' : 'json');
    if (times) form.append('timestamp_granularities[]', 'word');
    if (want !== 'auto') form.set('language', want === 'kz' ? 'kk' : want);
    const r = await paid(
      {
        project: n,
        what: `Speech recognition, ${Math.round(sec)} s`,
        estimate: await S.price('listen', model0, sec),
        key: ['openrouter', 'listen'],
      },
      async () => {
        const j = await (
          await S.call('openrouter', S.OR() + '/audio/transcriptions', {
            purpose: 'listen',
            method: 'POST',
            body: form,
          })
        ).json();
        return { cost: j.usage?.cost ?? null, value: j };
      },
    );
    if (r.text?.trim()) text += (text ? ' ' : '') + r.text.trim();
    lang ||= r.language || '';
    return r;
  };
  let a = 0;
  while ((exact || loose) && a < x.length - R * 0.2) {
    let b = Math.min(x.length, a + 50 * R);
    if (b < x.length) {
      let best = b,
        min = Infinity;
      for (let i = a + 35 * R; i < b; i += (R / 10) | 0) {
        let e = 0;
        for (let j = i; j < i + R * 0.3; j += 8) e += Math.abs(x[j]);
        if (e < min) {
          min = e;
          best = (i + R * 0.15) | 0;
        }
      }
      b = best;
    }
    const part = x.slice(a, b),
      at = a / R;
    let r;
    try {
      r = await ask(part, exact);
    } catch (e) {
      if (known || loose || ![400, 404, 415, 422].includes(e.status)) throw e;
      exact = false;
      break;
    }
    if (!loose && !Array.isArray(r.words) && r.text?.trim()) {
      // It does not say when the words were spoken: from here on in short parts
      words.push(...spread(r.text, part, at));
      guessed = true;
      exact = false;
    }
    for (const w of r.words || [])
      words.push({
        word: w.word.trim(),
        start: +(at + w.start).toFixed(3),
        end: +(at + Math.max(w.end, w.start + 0.02)).toFixed(3),
      });
    a = b;
    say(a / x.length);
  }
  if (!exact && !loose && a < x.length) {
    const rest = x.subarray(a);
    for (const [p, q] of spoken(rest)) {
      const part = rest.slice(p, q),
        r = await ask(part, false);
      words.push(...spread(r.text || '', part, (a + p) / R));
      guessed = true;
      say((a + q) / x.length);
    }
  }
  return { language: lang, words, ...(guessed ? { guessed: true } : {}), ...(loose ? { text } : {}) };
}
// Correct the text by hand: the same number of words keeps every time; otherwise the changed part shares its time evenly.
export function correct(n, id, text) {
  const t = M.transcript(n, id);
  if (!t) throw Error('There is no transcript yet.');
  const a = t.words,
    b = String(text).trim().split(/\s+/).filter(Boolean);
  let i = 0,
    j = 0;
  while (i < a.length && i < b.length && a[i].word === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j].word === b[b.length - 1 - j]) j++;
  const old = a.slice(i, a.length - j),
    neu = b.slice(i, b.length - j);
  let mid;
  if (old.length === neu.length) mid = old.map((w, k) => ({ ...w, word: neu[k] }));
  else {
    const s = old[0]?.start ?? a[i - 1]?.end ?? 0,
      e = old.at(-1)?.end ?? a[i]?.start ?? s + neu.length * 0.3,
      L0 = neu.reduce((p, w) => p + w.length + 1, 0) || 1;
    let p = 0;
    mid = neu.map(w => {
      const x = s + ((e - s) * p) / L0;
      p += w.length + 1;
      return { word: w, start: +x.toFixed(3), end: +(s + ((e - s) * p) / L0).toFixed(3) };
    });
  }
  const r = { ...t, words: [...a.slice(0, i), ...mid, ...a.slice(a.length - j)] };
  C.saveJson(`${L.dir(n)}/transcripts/${id}.json`, r);
  return r;
}
