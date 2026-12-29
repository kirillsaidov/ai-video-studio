// Shared by video.mjs and the studio: projects, script timing, recordings.
import fs from 'fs';
import { spawn } from 'child_process';
import path from 'path';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as Options from './options.mjs';
import * as Users from './users.mjs';
import { parse, placeOld, spoken as heard } from './script.mjs';
export const ROOT = C.ROOT;
const at = C.place;
export const VIDEOS = at(process.env.VIDEOS_DIR, 'videos');
export const videos = () => (C.user() ? `${VIDEOS}/@${C.user()}` : VIDEOS); // the folder of the current user
export const REPOS = process.env.REPOS_DIR ? at(process.env.REPOS_DIR) : null;
export const FOOTAGE = process.env.FOOTAGE_DIR ? at(process.env.FOOTAGE_DIR) : null;
// Shared folders of this computer, for those who may use them
export const footage = () => (FOOTAGE && Users.may('folders') ? FOOTAGE : null),
  reposDir = () => (REPOS && Users.may('folders') ? REPOS : null);
export const FPS = 30,
  COUNT = 3,
  RATE = 48000;
const LEAD = 0.7,
  GAP = 0.25,
  PARA = 0.8,
  TAIL = 1.2; // seconds: before the first line, between sentences, between paragraphs, after the last line
export const pad = n => String(n).padStart(2, '0');
export const mmss = t => `${Math.floor(t / 60)}:${pad(Math.floor(t % 60))}`;
export const validName = n => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(n);
export const dir = n => `${videos()}/${n}`;
// Two kinds of video: a script with drawn pictures (SCRIPT.md), or a timeline of footage (edit.json)
export const kind = n => (fs.existsSync(dir(n) + '/edit.json') ? 'footage' : 'script');
export const exists = n =>
  validName(n) && (fs.existsSync(dir(n) + '/SCRIPT.md') || fs.existsSync(dir(n) + '/edit.json'));
export const list = () => (fs.existsSync(videos()) ? fs.readdirSync(videos()).filter(exists).sort() : []);
const json = C.readJson,
  save = C.saveJson;
// ---- names. The user gives a video any name. The studio makes a short id from it once: its folder, its address, and what commands use.
const LONGEST = 100;
const tidyName = v =>
  String(v ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
// Control characters, and marks that turn the direction of the text around it
const HIDDEN = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
export function checkName(v) {
  v = tidyName(v);
  if (!v.replace(/[\p{C}\p{Z}]/gu, '')) throw Error('Give the video a name.');
  if (HIDDEN.test(v)) throw Error('This name has characters that cannot be shown.');
  if ([...v].length > LONGEST) throw Error(`Use a name of up to ${LONGEST} characters.`);
  return v;
}
// What the user calls it. Projects from before there were names show their id.
export const title = n => {
  const t = json(dir(n) + '/project.json', {})?.title;
  try {
    return typeof t === 'string' ? checkName(t) : n;
  } catch {
    return n;
  }
};
const sameName = v => tidyName(v).normalize('NFKC').toLowerCase();
const LETTERS = Object.fromEntries(
  (
    'а a б b в v г g д d е e ё yo ж zh з z и i й y к k л l м m н n о o п p р r с s т t у u ф f х kh ц ts ч ch ш sh щ shch ъ - ы y ь - э e ю yu я ya ' +
    'ә a ғ g қ q ң n ө o ұ u ү u һ h і i ґ g є ye ї yi ў u ' +
    'α a β v γ g δ d ε e ζ z η i θ th ι i κ k λ l μ m ν n ξ x ο o π p ρ r σ s ς s τ t υ y φ f χ ch ψ ps ω o ' +
    'ß ss æ ae œ oe ø o đ d ð d þ th ł l ı i'
  )
    .split(' ')
    .map((v, i, l) => (i % 2 ? null : [v, l[i + 1] === '-' ? '' : l[i + 1]]))
    .filter(Boolean),
);
// "Изучаем D" -> izuchaem-d. Empty when its letters cannot be written in Latin ones.
export function slug(v) {
  // й and ї are letters of their own, but accents on Greek and Latin letters are left out
  const t = [...tidyName(v).toLowerCase().replace(/ο[υύ]/g, 'ou')]
    .map(c => LETTERS[c] ?? c.normalize('NFKD').replace(/\p{M}/gu, ''))
    .join('')
    .replace(/[^\x00-\x7f]/g, c => LETTERS[c] ?? c);
  const s = t
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)
    .replace(/^-+|-+$/g, '');
  // A letter or two between others would say nothing
  return s && !(/[^\x00-\x7f]/.test(t.replace(/[^\p{L}]/gu, '')) && s.replace(/[^a-z]/g, '').length < 3) ? s : '';
}
// A folder that is free
const freeId = v => {
  // One that could be an id already stays as it is
  const s = validName(v) ? v : slug(v);
  if (!s)
    for (;;) {
      const n = 'video-' + crypto.randomBytes(3).toString('hex');
      if (!fs.existsSync(dir(n))) return n;
    }
  let n = s;
  for (let k = 2; fs.existsSync(dir(n)); k++) n = `${s.slice(0, 50)}-${k}`;
  return n;
};
// The id of a video by its id or its name
export const find = v => {
  if (exists(v)) return v;
  const k = typeof v === 'string' && v ? sameName(v) : '';
  return k ? list().find(n => sameName(title(n)) === k) : undefined;
};
const taken = (v, but) => list().some(n => n !== but && sameName(title(n)) === sameName(v));
const unused = v => {
  const cut = (t, end) =>
    [...t]
      .slice(0, LONGEST - end.length)
      .join('')
      .trimEnd() + end;
  let t = cut(v, '');
  for (let k = 2; taken(t); k++) t = cut(v, ` (${k})`);
  return t;
};
// Names and folders are given to one at a time, also when two processes do it
function naming(f) {
  const d = `${C.home()}/names.lock`,
    nap = new Int32Array(new SharedArrayBuffer(4));
  fs.mkdirSync(C.home(), { recursive: true });
  for (;;)
    try {
      fs.mkdirSync(d);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const s = fs.statSync(d, { throwIfNoEntry: false });
      if (s && Date.now() - s.mtimeMs > 10000) fs.rmSync(d, { recursive: true, force: true });
      else Atomics.wait(nap, 0, 0, 15);
    }
  try {
    return f();
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}
// Gives a name and an id to a new video, and puts it there. other = take another name when this one is taken; id = the wanted id.
export function place(v, put, /** @type {{other?: boolean, id?: string}} */ { other, id } = {}) {
  v = checkName(v);
  return naming(() => {
    if (other) v = unused(v);
    else if (taken(v)) throw Error(`A video named "${v}" already exists.`);
    const n = id && validName(id) && !fs.existsSync(dir(id)) ? id : freeId(v);
    put(n);
    setSettings(n, { title: v });
    return n;
  });
}
// Only the name changes: the id, the folder and the conversation stay
export function rename(n, v) {
  v = checkName(v);
  naming(() => {
    if (taken(v, n)) throw Error(`A video named "${v}" already exists.`);
    setSettings(n, { title: v });
  });
  return v;
}
// The name as a file name, for downloads
export const fileName = n =>
  // A file name has at most 255 bytes
  Buffer.from(title(n))
    .subarray(0, 200)
    .toString()
    .replace(/\ufffd+$/, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '') || n;
export const hash = (...x) =>
  x
    .reduce((h, v) => h.update(v).update('\0'), crypto.createHash('sha256'))
    .digest('hex')
    .slice(0, 16);
// project.json: {wpm, repo, voice, music, style, size, fps, ...}, see options.mjs
export const settings = n => {
  const x = { wpm: 140, ...json(dir(n) + '/project.json', {}) },
    f = x.music?.file;
  if (f !== undefined && !(/^(audio|assets|footage)\/[^\0]+$/.test(f) && !f.split('/').includes('..'))) {
    const { file, ...m } = x.music;
    x.music = m;
  }
  if (x.music?.level !== undefined && !Number.isFinite(x.music.level)) delete x.music.level;
  return x;
};
// The first start after an update: what the studio's settings used to say about voice and pace goes into the projects that relied on it
export function upgrade() {
  const o = C.upgrade();
  if (!o) return;
  const v = o['voice.source'],
    add = {
      ...(o.pace ? { wpm: o.pace } : {}),
      ...(v && v !== 'own'
        ? {
            voice: {
              provider: v,
              model: o['voice.model'] || '',
              voice: o['voice.voice'] || '',
              speed: o['voice.speed'] || 1,
            },
          }
        : {}),
      ...(o['listen.language'] ? { language: o['listen.language'] } : {}),
    };
  if (Object.keys(add).length)
    for (const n of list()) save(dir(n) + '/project.json', { ...add, ...json(dir(n) + '/project.json', {}) });
}
export const setSettings = (n, x) => save(dir(n) + '/project.json', { ...json(dir(n) + '/project.json', {}), ...x });
export const repos = () =>
  reposDir() && fs.existsSync(REPOS)
    ? fs
        .readdirSync(REPOS, { withFileTypes: true })
        .filter(
          d => !d.name.startsWith('.') && fs.statSync(`${REPOS}/${d.name}`, { throwIfNoEntry: false })?.isDirectory(),
        )
        .map(d => d.name)
        .sort()
    : [];
// Long work leaves a mark in the project while it runs, so that no other process renames or removes it meanwhile
export function working(n) {
  const d = dir(n) + '/build',
    f = `${d}/working-${process.pid}`;
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(f, C.born());
  process.on('exit', () => fs.rmSync(f, { force: true }));
}
export const inWork = n => {
  const d = dir(n) + '/build';
  return (
    fs.existsSync(d) &&
    fs.readdirSync(d).some(f => {
      const p = +/^working-(\d+)$/.exec(f)?.[1];
      return p && p !== process.pid && C.alive(p, fs.readFileSync(`${d}/${f}`, 'utf8'));
    })
  );
};
// Answers with the id
export function create(
  name,
  repo,
  /** @type {{footage?: boolean, format?: string, options?: Record<string, any>, other?: boolean}} */ {
    footage,
    format = 'wide',
    options = {},
    other,
  } = {},
) {
  options = Options.checkAll(options, footage ? 'footage' : 'script');
  if (repo && !repos().includes(repo)) throw Error('That repository folder was not found.');
  if (footage && !['wide', 'tall', 'both'].includes(format)) throw Error('Choose wide, tall or both.');
  return place(
    name,
    n => {
      if (footage) {
        fs.mkdirSync(dir(n), { recursive: true });
        save(dir(n) + '/edit.json', { version: 1, format, clips: [], over: [] });
        fs.copyFileSync(ROOT + '/template/PLAN.md', dir(n) + '/PLAN.md');
        fs.copyFileSync(ROOT + '/template/thumbnail.js', dir(n) + '/thumbnail.js');
      } else fs.cpSync(ROOT + '/template', dir(n), { recursive: true });
      for (const d of footage
        ? ['footage', 'assets', 'audio', 'notes', 'output']
        : ['assets', 'audio', 'code', 'notes', 'output'])
        fs.mkdirSync(`${dir(n)}/${d}`, { recursive: true });
      setSettings(n, { wpm: 140, created: Date.now(), ...(repo ? { repo } : {}) });
      const { repo: _, format: __, ...rest } = options;
      Options.write(n, rest);
    },
    { other },
  );
}
// SCRIPT.md -> scenes with the time of every sentence. This is the timing of the recording and of the video.
// was = earlier wordings of the scene with their time now, for pictures that wait for words from before a change
export function timings(n) {
  if (kind(n) === 'footage') {
    fs.mkdirSync(dir(n) + '/build', { recursive: true });
    fs.writeFileSync(dir(n) + '/build/timings.js', 'window.TIMINGS=[]');
    return [];
  }
  const wpm = settings(n).wpm;
  const T = parse(fs.readFileSync(dir(n) + '/SCRIPT.md', 'utf8')).map((s, i) => {
    const rec = recorded(
        n,
        i + 1,
        s.paras.flat().map(l => l.text),
      ),
      lines = [];
    let t = LEAD,
      k = 0;
    for (const p of s.paras) {
      for (const { text } of p) {
        const q = rec[k++],
          d = q?.dur ?? (text.split(' ').length / wpm) * 60;
        t += q?.pause || 0;
        lines.push({ text, start: +t.toFixed(3), end: +(t + d).toFixed(3) });
        t += d + GAP;
      }
      t += PARA - GAP;
    }
    return { title: s.title, lines, duration: +(lines.at(-1).end + TAIL).toFixed(3) };
  });
  placeOld(n, T).forEach((was, i) => was.length && Object.assign(T[i], { was }));
  fs.mkdirSync(dir(n) + '/build', { recursive: true });
  fs.writeFileSync(dir(n) + '/build/timings.js', 'window.TIMINGS=' + JSON.stringify(T));
  return T;
}

// ---- Recordings. Files in audio/03/ are never changed. audio/03/lines.json says where each sentence comes from:
// {lines:[{text,take,at,dur,kind,pause}], undo:[...]}  at = second in the file where the sentence starts; dur = its length in the video;
// kind mic = read along with the video, so neighbours share a file; upload, voice, edit = a clip holding just this sentence;
// pause = extra seconds before it.
const recDir = (n, s) => `${dir(n)}/audio/${pad(s)}`,
  recFile = (n, s) => recDir(n, s) + '/lines.json';
const newId = () => new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
export function recorded(n, s, texts) {
  // one entry per sentence, or null. Matched by text, so editing one sentence keeps the others; a comma or a capital does not matter.
  // lines.json may come from an imported project: a recording is always a file beside it
  const have = []
    .concat(json(recFile(n, s), { lines: [] }).lines || [])
    .filter(r => r && /^[\w-]+$/.test(r.take) && Number.isFinite(r.at) && Number.isFinite(r.dur))
    .map(r => (Number.isFinite(r.pause) ? r : (({ pause, ...x }) => x)(r)));
  // The same words can be there twice: then the place decides
  const out = texts.map(() => null),
    say = texts.map(heard),
    find = ok =>
      texts.forEach((_, k) => {
        const i = out[k] ? -1 : have.findIndex(r => ok(r, k));
        if (i >= 0) out[k] = have.splice(i, 1)[0];
      });
  find((r, k) => r.text === texts[k] && r.line === k);
  find((r, k) => r.text === texts[k]);
  const sounds = (r, k) => !!say[k] && heard(String(r.text)) === say[k];
  find((r, k) => sounds(r, k) && r.line === k);
  find(sounds);
  return out;
}
// Sentences were added or taken out: the recordings after place `from` move along, the one at `gone` has no place any more.
// Answers where they were, for placeLines.
export function moveLines(n, s, from, by, gone) {
  const x = json(recFile(n, s), null),
    was = Object.fromEntries((x?.lines || []).map(r => [`${r.take} ${r.at}`, r.line]));
  if (by && x?.lines?.length)
    save(recFile(n, s), {
      ...x,
      lines: x.lines.map(r => (r.line === gone ? { ...r, line: -1 } : r.line > from ? { ...r, line: r.line + by } : r)),
    });
  return was;
}
export function placeLines(n, s, was) {
  const x = json(recFile(n, s), null);
  if (x?.lines?.length)
    save(recFile(n, s), { ...x, lines: x.lines.map(r => ({ ...r, line: was?.[`${r.take} ${r.at}`] ?? r.line })) });
}
export const recordedIn = (n, s, scene) =>
  recorded(
    n,
    s,
    scene.lines.map(l => l.text),
  );
function keep(n, s, lines) {
  const old = json(recFile(n, s), { lines: [] });
  save(recFile(n, s), {
    lines: lines.map((l, line) => l && { ...l, line }).filter(Boolean),
    undo: [...(old.undo || []), old.lines].slice(-30),
  });
}
// A take read along with the video. `lines` are the sentences as they were when it began, `from` the scene second where the sound begins.
// Everything that was said is kept: whole sentences, the one that was stopped in the middle (part), and sound that no longer fits the script (loose, in Media).
export function addTake(n, s, id, x, { first, from, lines: was, stop }) {
  const step = RATE / 100,
    v = loudness(x, step),
    th = speechLevel(v);
  let top = 0;
  for (const q of x) top = Math.max(top, Math.abs(q));
  let last = v.length - 1;
  while (last >= 0 && v[last] < th) last--;
  const end = Math.min(stop, from + (last + 1) / 100),
    silent = top < 66,
    said = [],
    T = timings(n); // silent: below -54 dB
  if (!silent)
    was.forEach((l, i) => {
      if (i < first) return;
      const e = { text: l.text, take: id, at: +(l.start - from).toFixed(3), kind: 'mic' },
        final = i === was.length - 1;
      if (stop >= l.end - 0.15)
        said.push({
          i,
          ...e,
          dur: +Math.max(l.end - l.start, final ? Math.min(stop, end + 0.15) - l.start : 0).toFixed(3),
        });
      else if (end > l.start + 0.12 && stop > l.start + 0.25) {
        const closed = stop - end >= 0.25;
        said.push({
          i,
          ...e,
          dur: +Math.max(0.3, (closed ? end + 0.15 : stop) - l.start).toFixed(3),
          ...(closed ? {} : { part: true }),
        });
      }
    });
  const like = (a, b) => a === b || (!!heard(a) && heard(a) === heard(b)),
    hit = t => t?.lines.some(l => said.some(q => like(q.text, l.text)));
  let at = s - 1;
  if (!hit(T[at])) at = T.findIndex(hit);
  const to = recDir(n, at < 0 ? s : at + 1);
  fs.mkdirSync(to, { recursive: true });
  fs.writeFileSync(`${to}/${id}.wav`, writeWav(x));
  if (at < 0) return { done: 0, next: first, loose: true, silent };
  const scene = T[at],
    lines = recordedIn(n, at + 1, scene),
    same = scene.lines.length === was.length && scene.lines.every((l, i) => l.text === was[i].text);
  let done = 0,
    next = first,
    part = false,
    kept = false;
  scene.lines.forEach((l, i) => {
    const k = said.findIndex(q => (same ? q.i === i : like(q.text, l.text)));
    if (k < 0) return;
    const { i: _, ...q } = said.splice(k, 1)[0];
    if (q.part && lines[i] && !lines[i].part) {
      kept = true;
      next = i;
      return;
    }
    lines[i] = { ...q, ...(lines[i]?.pause ? { pause: lines[i].pause } : {}) };
    done++;
    part = !!q.part;
    next = q.part ? i : i + 1;
  });
  if (done) keep(n, at + 1, lines);
  return { done, next, part, kept, scene: at + 1 };
}
export function addClips(n, s, scene, clips) {
  // [{line,pcm,kind,pause}] each clip is one whole sentence; one undo step
  // The script may have changed since it was read: then a clip goes to the sentence with its words, or stays a file in Media
  const cur = timings(n)[s - 1];
  if (cur && (cur.lines.length !== scene.lines.length || cur.lines.some((l, i) => l.text !== scene.lines[i].text))) {
    clips = clips.flatMap(c => {
      const line = cur.lines.findIndex(l => l.text === scene.lines[c.line]?.text);
      if (line >= 0) return [{ ...c, line }];
      fs.mkdirSync(recDir(n, s), { recursive: true });
      fs.writeFileSync(`${recDir(n, s)}/${newId()}.wav`, writeWav(c.pcm));
      return [];
    });
    scene = cur;
    if (!clips.length) return;
  }
  const lines = recordedIn(n, s, scene);
  fs.mkdirSync(recDir(n, s), { recursive: true });
  for (const { line, pcm, kind, pause } of clips) {
    if (!scene.lines[line]) throw Error('No such sentence.');
    if (pcm.length < RATE * 0.1) throw Error('There is no sound in it.');
    const id = newId();
    fs.writeFileSync(`${recDir(n, s)}/${id}.wav`, writeWav(pcm));
    const p = pause ?? lines[line]?.pause;
    lines[line] = {
      text: scene.lines[line].text,
      take: id,
      at: 0,
      dur: +(pcm.length / RATE).toFixed(3),
      kind,
      ...(p ? { pause: p } : {}),
    };
  }
  keep(n, s, lines);
}
// Change one sentence: steps [{cut:[a,b]} or {keep:[a,b]}] in seconds, one after the other, then volume in dB, and the pause before it
export function editLine(
  n,
  s,
  scene,
  k,
  /** @type {{steps?: any[], volume?: number, pause?: number}} */ { steps = [], volume = 0, pause } = {},
) {
  let x = sentence(n, s, scene, k);
  const had = recordedIn(n, s, scene)[k].pause || 0;
  pause = pause === undefined || pause === null ? had : Math.max(0, Math.min(5, +pause || 0));
  volume = Math.max(-30, Math.min(30, +volume || 0));
  if (!steps.length && !volume) return setPause(n, s, scene, k, pause);
  const F = (RATE * 0.006) | 0;
  for (const q of steps) {
    const [a, b] = (q.cut || q.keep || []).map(v => Math.round(Math.max(0, Math.min(x.length / RATE, +v)) * RATE));
    if (!(b > a)) throw Error('Give the part as from-to, in seconds.');
    if ((q.cut ? x.length - (b - a) : b - a) < RATE * 0.1)
      throw Error('Something has to remain. To delete the whole sentence, remove its recording.');
    if (q.keep) x = x.slice(a, b);
    else {
      const y = new Int16Array(x.length - (b - a));
      y.set(x.subarray(0, a));
      y.set(x.subarray(b), a);
      for (let i = 0; i < F; i++) {
        if (a - 1 - i >= 0) y[a - 1 - i] *= i / F;
        if (a + i < y.length) y[a + i] *= i / F;
      }
      x = y;
    }
  }
  if (volume) {
    const g = 10 ** (volume / 20);
    x = x.map(v => Math.max(-32768, Math.min(32767, v * g)));
  }
  addClips(n, s, scene, [{ line: k, pcm: x, kind: 'edit', pause }]);
}
export function removeLines(n, s, scene, which) {
  keep(
    n,
    s,
    recordedIn(n, s, scene).map((r, i) => (which.includes(i) ? null : r)),
  );
}
export function undoRecording(n, s) {
  const x = json(recFile(n, s), null);
  if (!x?.undo?.length) return false;
  save(recFile(n, s), { lines: x.undo.at(-1), undo: x.undo.slice(0, -1) });
  return true;
}
export const canUndo = (n, s) => !!json(recFile(n, s), {}).undo?.length;
export const audioStamp = n => {
  const d = dir(n) + '/audio';
  return fs.existsSync(d)
    ? fs
        .readdirSync(d)
        .map(x => fs.statSync(`${d}/${x}/lines.json`, { throwIfNoEntry: false })?.mtimeMs || 0)
        .join('_')
    : '';
};
// Any audio file -> 48 kHz mono samples
export const decode = (file, filters) =>
  new Promise((ok, no) => {
    const o = [];
    let e = '';
    const c = spawn('ffmpeg', [
      '-loglevel',
      'error',
      '-i',
      file,
      '-vn',
      ...(filters ? ['-af', filters] : []),
      '-ac',
      '1',
      '-ar',
      String(RATE),
      '-f',
      's16le',
      '-',
    ]);
    c.stdout.on('data', d => o.push(d));
    c.stderr.on('data', d => (e += d));
    c.on('error', no);
    c.on('close', k => {
      if (k) return no(Error('This file could not be read as audio.'));
      const b = Buffer.concat(o),
        x = new Int16Array(b.length >> 1);
      for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2);
      ok(x);
    });
  });
function loudness(x, step) {
  const o = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < o.length; i++) {
    let e = 0;
    for (let k = i * step; k < (i + 1) * step; k++) e += x[k] * x[k];
    o[i] = Math.sqrt(e / step) / 32768;
  }
  return o;
}
function speechLevel(v) {
  const q = Float32Array.from(v).sort(),
    at = p => q[Math.min(q.length - 1, (q.length * p) | 0)] || 0;
  return Math.max(0.0015, Math.min(at(0.95) * 0.16, Math.max(at(0.08) * 3, at(0.95) * 0.05)));
}
export function trimSilence(x) {
  const step = RATE / 100,
    v = loudness(x, step),
    th = speechLevel(v);
  let a = 0,
    b = v.length - 1;
  while (a < b && v[a] < th) a++;
  while (b > a && v[b] < th) b--;
  return x.slice(Math.max(0, (a - 6) * step), Math.min(x.length, (b + 13) * step));
}
// Divide one long reading into sentences: cut at pauses, preferring long ones and lengths that fit the text. Returns the K+1 cut times.
export function splitSpeech(x, texts) {
  const step = RATE / 50,
    v = loudness(x, step),
    th = speechLevel(v),
    K = texts.length;
  let a = 0,
    b = v.length - 1;
  while (a < b && v[a] < th) a++;
  while (b > a && v[b] < th) b--;
  const sil = [];
  for (let i = a; i <= b;) {
    if (v[i] >= th) {
      i++;
      continue;
    }
    let j = i;
    while (j <= b && v[j] < th) j++;
    if (j - i >= 5) sil.push({ t: (i + j) / 100, d: (j - i) / 50 });
    i = j;
  }
  const t0 = Math.max(0, a / 50 - 0.1),
    t1 = Math.min(x.length / RATE, (b + 1) / 50 + 0.15),
    size = texts.map(t => t.length + 6),
    total = size.reduce((p, c) => p + c, 0),
    want = size.map(z => (z / total) * (t1 - t0));
  const pts = [{ t: t0, d: 0 }, ...sil, { t: t1, d: 0 }],
    M = pts.length;
  if (M - 1 < K) {
    let t = t0;
    return { sure: false, cuts: [t0, ...want.map(w => +(t += w).toFixed(3))] };
  }
  let cost = new Float64Array(M).fill(Infinity);
  cost[0] = 0;
  const from = [];
  for (let k = 0; k < K; k++) {
    const next = new Float64Array(M).fill(Infinity),
      f = new Int32Array(M);
    for (let j = k + 1; j < M; j++) {
      if (k === K - 1 && j < M - 1) continue;
      for (let i = k; i < j; i++) {
        if (cost[i] === Infinity) continue;
        const e = (pts[j].t - pts[i].t - want[k]) / (0.22 * want[k] + 0.35),
          c = cost[i] + e * e - (j < M - 1 ? Math.min(1, pts[j].d) * 3.5 : 0);
        if (c < next[j]) {
          next[j] = c;
          f[j] = i;
        }
      }
    }
    from.push(f);
    cost = next;
  }
  const cuts = [];
  let j = M - 1;
  for (let k = K - 1; k >= 0; k--) {
    cuts.unshift(+pts[j].t.toFixed(3));
    j = from[k][j];
  }
  return { sure: true, cuts: [+t0.toFixed(3), ...cuts] };
}
export const slice = (x, a, b) => x.slice(Math.max(0, Math.round(a * RATE)), Math.round(b * RATE));
export function readWav(b) {
  // 16-bit mono at 48 kHz, as the studio records
  const bad = () => {
    throw Error('Expected a 16-bit mono WAV recording at 48 kHz.');
  };
  if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') bad();
  let p = 12,
    ok = false;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4),
      len = b.readUInt32LE(p + 4);
    if (id === 'fmt ')
      ok =
        b.readUInt16LE(p + 8) === 1 &&
        b.readUInt16LE(p + 10) === 1 &&
        b.readUInt32LE(p + 12) === RATE &&
        b.readUInt16LE(p + 22) === 16;
    if (id === 'data') {
      if (!ok) bad();
      const n = Math.min(len, b.length - p - 8) >> 1,
        o = new Int16Array(n);
      for (let i = 0; i < n; i++) o[i] = b.readInt16LE(p + 8 + i * 2);
      return o;
    }
    p += 8 + len + (len & 1);
  }
  bad();
}
export function writeWav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(x[i], 44 + i * 2);
  return b;
}
// The voice of one scene: sentences from different recordings, joined where it is quietest around the sentence start.
export const voice = (n, s, scene, frames, fps) => mix(n, s, scene, frames, fps).out;
export function sentence(n, s, scene, k) {
  const r = recordedIn(n, s, scene)[k];
  if (!r) throw Error('This sentence has no recording.');
  if (r.kind !== 'mic') return readWav(fs.readFileSync(`${recDir(n, s)}/${r.take}.wav`));
  const { out, cuts } = mix(n, s, scene),
    x = out.slice(Math.max(0, cuts[k]), cuts[k + 1]),
    y = trimSilence(x);
  return y.length > RATE * 0.2 ? y : x;
}
export function setPause(n, s, scene, k, pause) {
  const l = recordedIn(n, s, scene);
  if (!l[k]) throw Error('This sentence has no recording.');
  const { pause: _, ...x } = l[k];
  l[k] = pause > 0 ? { ...x, pause } : x;
  keep(n, s, l);
}
function mix(n, s, scene, frames = Math.round(scene.duration * FPS), fps = FPS) {
  const total = Math.round((frames / fps) * RATE),
    out = new Int16Array(total),
    rec = recordedIn(n, s, scene),
    files = {};
  const pcm = id => (files[id] ??= readWav(fs.readFileSync(`${recDir(n, s)}/${id}.wav`)));
  const src = scene.lines.map(
    (l, i) =>
      rec[i] && {
        x: pcm(rec[i].take),
        d: Math.round((l.start - rec[i].at) * RATE),
        id: rec[i].take,
        clip: rec[i].kind !== 'mic',
      },
  ); // sample k of the scene = x[k-d]
  const joined = (a, b) => a && b && a.id === b.id && Math.abs(a.d - b.d) < RATE * 0.03;
  const get = (q, k) => (q ? q.x[k - q.d] || 0 : 0),
    W = (RATE * 0.04) | 0;
  const energy = (q, k) => {
    let e = 0;
    if (q)
      for (let i = (k - W / 2) | 0; i < k + W / 2; i += 4) {
        const v = get(q, i);
        e += v * v;
      }
    return e;
  };
  const cuts = [0];
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1],
      b = src[i],
      c = Math.round(scene.lines[i].start * RATE);
    if (joined(a, b)) cuts.push(c);
    else if (b?.clip) cuts.push((c - RATE * 0.02) | 0);
    else if (!a) cuts.push((c - RATE * 0.3) | 0);
    else {
      let best = c,
        min = Infinity;
      for (let k = (c - RATE * 0.3) | 0; k <= c + RATE * 0.55; k += (W / 4) | 0) {
        const e = energy(a, k) + energy(b, k);
        if (e < min * 0.98) {
          min = e;
          best = k;
        }
      }
      cuts.push(best);
    }
  }
  cuts.push(total);
  const F = (RATE * 0.012) | 0;
  src.forEach((q, i) => {
    if (!q) return;
    const a = cuts[i],
      b = cuts[i + 1],
      inn = !joined(src[i - 1], q),
      outt = !joined(q, src[i + 1]);
    for (let k = Math.max(0, a); k < Math.min(b, total); k++) {
      let g = 1;
      if (inn && k - a < F) g = (k - a) / F;
      if (outt && b - k < F) g = Math.min(g, (b - k) / F);
      out[k] = get(q, k) * g;
    }
  });
  return { out, cuts };
}
// Words that are pronounced differently than written: {"dub":"dubb"}
export const spoken = (t, say) =>
  Object.entries(say || {}).reduce(
    (t, [w, p]) =>
      t.replace(
        new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'),
        p,
      ),
    t,
  );
