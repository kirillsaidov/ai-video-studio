// Every file of a project that a person may want to see, use, download or delete.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pipeline } from 'stream/promises';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import * as Tunes from './tunes.mjs';
import * as M from './media.mjs';
import * as G from './generate.mjs';
import * as Out from './output.mjs';
// A model for 3D scenes, as one file
const MODEL = /\.(glb|obj|stl|ply|fbx|blend)$/i;
const DOC = /\.(md|txt|srt|json|js|d|pdf|csv|vtt|docx?|xlsx?|pptx?|html?)$/i,
  kindOf = f =>
    /\.svg$/i.test(f)
      ? 'image'
      : Object.keys(M.TYPES).find(k => M.TYPES[k].test(f)) || (MODEL.test(f) ? 'model' : DOC.test(f) ? 'document' : '');
// Videos, photos and sounds are prepared for the timeline, everything else is not
export const prepares = (f, kind = kindOf(f)) => !['document', 'model'].includes(kind) && !/\.svg$/i.test(f);
const read = f => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};
const HIDE =
  /^(build|code|3d|transcripts)\/|(^|\/)\.|^(edit|layers)(-history)?\.json$|^(media|generated|project|look|studio|script-changes|wording)\.json$|lines\.json$|\.part$|^audio\/over\/.*\.json$/;
// Where a file is from, as a person would say it: [name, what belongs to it]
export const ORIGINS = {
  upload: ['Uploaded by you', 'Videos, pictures, sounds, 3D models and documents that were added to this project'],
  footage: ['From the footage folder', 'Files that stay in your footage folder; the project only points at them'],
  generated: ['Made with AI', 'Pictures and clips that were generated'],
  recording: ['Voice recordings', 'Recorded, uploaded or generated voice, also earlier tries'],
  music: ['Music', 'Pieces from the Music page: made here, composed or uploaded'],
  result: ['Finished videos', 'What "Make video" made: videos, the thumbnail, captions and chapters'],
  project: ['Project texts', 'The script, the scenes and other texts the studio works with'],
};
// The groups that exist among these files, with how many files each has
export const groups = l =>
  Object.entries(ORIGINS)
    .map(([origin, [name, about]]) => ({ origin, name, about, count: l.filter(f => f.origin === origin).length }))
    .filter(g => g.count);
// The 3D scenes name their models
const scripts3d = D =>
    (fs.existsSync(D + '/3d') ? fs.readdirSync(D + '/3d') : []).filter(f => f.endsWith('.py')).map(f => '3d/' + f),
  scenes3d = D =>
    scripts3d(D)
      .map(f => read(`${D}/${f}`))
      .join('');
export function list(n, { kind, origin, used, search } = {}) {
  const D = L.dir(n),
    media = E.media(n),
    byFile = new Map(Object.entries(media).map(([id, m]) => [m.file, { id, ...m }])),
    gen = new Map(G.made(n).map(x => [x.file, x])),
    e = E.load(n),
    on = new Set([...e.clips, ...e.over].map(x => x.src).filter(Boolean)),
    code = read(D + '/scenes.js') + read(D + '/thumbnail.js') + read(D + '/look.json') + scenes3d(D),
    songs = new Set([L.settings(n).music?.file, ...e.over.map(o => o.type === 'music' && o.file)].filter(Boolean)),
    S = L.settings(n);
  const takes = new Set(
    L.kind(n) === 'script'
      ? L.timings(n).flatMap((s, i) =>
          L.recordedIn(n, i + 1, s)
            .filter(Boolean)
            .map(r => `audio/${L.pad(i + 1)}/${r.take}.wav`),
        )
      : e.over.filter(o => o.type === 'voice' && o.file).map(o => o.file),
  );
  // Which sentence a recording belongs to, because its file name does not say
  const said = new Map(
    L.kind(n) === 'script'
      ? L.timings(n).flatMap((s, i) =>
          L.recordedIn(n, i + 1, s)
            .map((r, k) => r && [`audio/${L.pad(i + 1)}/${r.take}.wav`, k])
            .filter(Boolean)
            .reduce((a, [f, k]) => {
              const x = a.find(x => x[0] === f);
              x ? x[1].push(k) : a.push([f, [k]]);
              return a;
            }, [])
            .map(([f, ks]) => [
              f,
              `Scene ${i + 1}, sentence${ks.length > 1 ? `s ${ks[0] + 1} to ${ks.at(-1) + 1}` : ' ' + (ks[0] + 1)}`,
            ]),
        )
      : e.over.filter(o => o.type === 'voice' && o.file).map(o => [o.file, `Voice-over: ${o.text.slice(0, 50)}`]),
  );
  const own = fs
      .readdirSync(D, { recursive: true })
      .map(String)
      .filter(f => !HIDE.test(f) && kindOf(f) && fs.lstatSync(`${D}/${f}`).isFile()),
    out = own.filter(f => f !== 'output/clean.mp4');
  const item = (file, f, st) => {
    const m = byFile.get(file),
      g = gen.get(file),
      kind = kindOf(f),
      base =
        songs.has(file) || /^audio\/music-/.test(file)
          ? 'music'
          : g || m?.generated
            ? 'generated'
            : file.startsWith('output/')
              ? 'result'
              : /^audio\/(\d\d|over)\//.test(file)
                ? 'recording'
                : file.startsWith('footage:')
                  ? 'footage'
                  : /^(footage|assets|notes)\//.test(file)
                    ? 'upload'
                    : 'project';
    const use = !!(
      (m && on.has(m.id)) ||
      songs.has(file) ||
      takes.has(file) ||
      (base !== 'project' && base !== 'result' && code.includes(file))
    );
    return {
      file,
      name: path.basename(f),
      ...(said.has(file) ? { label: said.get(file) } : base === 'recording' ? { label: 'Earlier recording' } : {}),
      kind,
      origin: base,
      bytes: st.size,
      at: st.mtimeMs,
      used: use,
      ...(m
        ? {
            id: m.id,
            ready: !!M.measured(n, m.id),
            duration: m.duration || undefined,
            width: m.width,
            height: m.height,
            words: !!M.transcript(n, m.id),
          }
        : {}),
      ...(base === 'music' && !m ? { duration: Tunes.secondsOf(`${D}/${file}`) || undefined } : {}),
      ...(g ? { prompt: g.prompt, model: g.model } : {}),
      external: file.startsWith('footage:'),
    };
  };
  const all = out.map(f => item(f, f, fs.statSync(`${D}/${f}`)));
  for (const [file] of byFile)
    if (file.startsWith('footage:')) {
      let st;
      try {
        st = fs.statSync(M.source(n, { file }));
      } catch {
        all.push({
          file,
          name: path.basename(file),
          kind: byFile.get(file).kind,
          origin: 'footage',
          bytes: 0,
          at: 0,
          used: on.has(byFile.get(file).id),
          id: byFile.get(file).id,
          external: true,
          missing: true,
        });
        continue;
      }
      all.push(item(file, file.slice(8), st));
    }
  const q = String(search || '').toLowerCase();
  return all
    .filter(
      x =>
        (!kind || x.kind === kind) &&
        (!origin || x.origin === origin) &&
        (used === undefined || x.used === used) &&
        (!q || `${x.name} ${x.label || ''} ${x.id || ''} ${x.prompt || ''}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.at - a.at);
}
const get = (n, f) => {
  const x = list(n).find(x => x.file === f || x.id === f);
  if (!x) throw Error(`There is no file "${f}" in this project.`);
  return x;
};
export const where = (n, f) => {
  if (f === 'output/clean.mp4' && fs.existsSync(`${L.dir(n)}/${f}`)) return `${L.dir(n)}/${f}`;
  const x = get(n, f);
  return M.source(n, { file: x.file });
};
const safe = v => {
  v = path
    .basename(String(v || ''))
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}. _()-]/gu, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!v || v.length > 120) throw Error('Use a shorter name with letters, digits, dashes and dots.');
  return v;
};
// Where an uploaded file goes
export function place(n, name, folder = '') {
  name = safe(name);
  const kind = kindOf(name);
  if (!kind) throw Error('This kind of file cannot be used.');
  const d =
      folder || (kind === 'document' ? 'notes' : L.kind(n) === 'footage' && kind !== 'model' ? 'footage' : 'assets'),
    ext = path.extname(name);
  fs.mkdirSync(`${L.dir(n)}/${d}`, { recursive: true });
  let f = name,
    k = 2;
  while (fs.existsSync(`${L.dir(n)}/${d}/${f}`)) f = `${path.basename(name, ext)}-${k++}${ext}`;
  return { file: `${d}/${f}`, kind };
}
const sum = async f => {
  const h = crypto.createHash('sha1');
  await pipeline(fs.createReadStream(f), h);
  return h.digest('hex');
};
// Take a file from another video. It is a real copy, so what happens to the other video later does not matter.
// The answer has `add` when the file still has to be prepared for the timeline.
export async function copy(n, from, f, name) {
  if (n === from) throw Error('This is the same video. Choose another one to copy from.');
  const x = list(from).find(x => x.file === f || x.id === f),
    film = L.kind(n) === 'footage';
  if (x?.origin === 'project' || (!x && /^(code\/|[\w-]+\.(md|js|json)$)/.test(f)))
    throw Error(
      'Scripts and scenes belong to their video. Read them with text.read and write what fits into this one.',
    );
  if (!x) throw Error(`There is no file "${f}" in that video.`);
  if (x.missing) throw Error('The original is not in the footage folder any more.');
  // It stays where it is; both videos point at it
  if (x.external) return { file: x.file, kind: x.kind, add: x.file.slice(8), original: true };
  const src = M.source(from, { file: x.file }),
    music = /^audio\/music-/.test(x.file),
    ext = path.extname(x.file);
  let to = name ? safe(name) : x.name;
  if (name && path.extname(to).toLowerCase() !== ext.toLowerCase()) to += ext;
  // "final.mp4" or "3.wav" would say nothing in another video
  if (!name && ['result', 'recording'].includes(x.origin)) to = safe(`${from}-${x.file.split('/').slice(1).join('-')}`);
  if (music && !/^music-/.test(to)) to = 'music-' + to;
  const same = list(n).filter(y => !y.external && y.kind === x.kind && y.bytes === x.bytes && y.origin !== 'project');
  if (same.length) {
    const s = await sum(src);
    for (const y of same)
      if ((await sum(M.source(n, { file: y.file }))) === s)
        return {
          file: y.file,
          kind: y.kind,
          same: true,
          ...(film && !y.id && prepares(y.file, y.kind) ? { add: y.file } : {}),
        };
  }
  const made = G.made(from).find(g => g.file === x.file),
    p = place(n, to, music ? 'audio' : made ? 'assets' : ''),
    t = `${L.dir(n)}/${p.file}`,
    part = `${t}.${crypto.randomUUID().slice(0, 8)}.part`;
  try {
    await fs.promises.copyFile(src, part, fs.constants.COPYFILE_FICLONE);
    // Fails when another one took the name in the meantime
    await fs.promises.link(part, t).catch(e => {
      if (e.code === 'EEXIST') throw Error(`"${path.basename(t)}" already exists.`);
      return fs.promises.copyFile(part, t, fs.constants.COPYFILE_EXCL);
    });
  } finally {
    fs.rmSync(part, { force: true });
  }
  if (made) G.note(n, { ...made, file: p.file });
  else if (x.origin === 'generated' || (x.origin === 'result' && G.used(from).length))
    G.note(n, {
      file: p.file,
      kind: x.kind,
      prompt: 'From another video, with generated pictures',
      at: new Date().toISOString(),
    });
  const r = music && Tunes.recordOf(from, x.file);
  if (r) Tunes.record(n, { ...r, file: p.file });
  return { ...p, ...(film && !music && prepares(p.file, p.kind) ? { add: p.file } : {}) };
}
// A sound file of the project as the voice of a sentence, a scene, the whole video, or a voice-over over footage. Longer files are split at the pauses.
export async function asVoice(
  n,
  f,
  /** @type {{scene?: number, sentence?: number, over?: string}} */ { scene = 0, sentence = 0, over } = {},
) {
  const x = get(n, f);
  if (x.kind !== 'audio' && x.kind !== 'video') throw Error('This file has no sound.');
  const pcm = await L.decode(where(n, f));
  if (pcm.length < L.RATE * 0.1) throw Error('There is no sound in this file.');
  if (L.kind(n) === 'footage') {
    if (!over) throw Error('Say which voice-over, for example "over":"o2".');
    await E.setVoice(n, over, L.trimSilence(pcm), 'upload');
    return { over };
  }
  const T = L.timings(n);
  if (sentence) {
    if (!T[scene - 1]?.lines[sentence - 1]) throw Error('There is no such sentence.');
    L.addClips(n, scene, T[scene - 1], [{ line: sentence - 1, pcm: L.trimSilence(pcm), kind: 'upload' }]);
    return { sentences: 1, sure: true };
  }
  if (scene && !T[scene - 1]) throw Error('No such scene.');
  const parts = T.flatMap((s, i) =>
      scene && scene !== i + 1 ? [] : s.lines.map((l, k) => ({ s: i + 1, k, text: l.text })),
    ),
    r = L.splitSpeech(
      pcm,
      parts.map(p => p.text),
    ),
    by = new Map();
  parts.forEach((p, i) =>
    by.set(p.s, [
      ...(by.get(p.s) || []),
      { line: p.k, pcm: L.trimSilence(L.slice(pcm, r.cuts[i], r.cuts[i + 1])), kind: 'upload' },
    ]),
  );
  for (const [s, c] of by) L.addClips(n, s, T[s - 1], c);
  return {
    sentences: parts.length,
    sure: r.sure,
    ...(r.sure
      ? {}
      : { note: 'There were fewer pauses than sentences, so the places were guessed from the text. Listen to it.' }),
  };
}
const FIXED = x => x.origin === 'project' || x.origin === 'recording';
export async function rename(n, f, to) {
  const x = get(n, f);
  if (x.external) throw Error('This file is in your footage folder. The studio never changes it.');
  if (FIXED(x) || x.origin === 'result') throw Error('The studio needs this file under its name.');
  to = safe(to);
  const ext = path.extname(x.file);
  if (path.extname(to).toLowerCase() !== ext.toLowerCase()) to += ext;
  const next = path.join(path.dirname(x.file), to),
    D = L.dir(n);
  if (next === x.file) return next;
  if (fs.existsSync(`${D}/${next}`)) throw Error(`"${to}" already exists.`);
  fs.renameSync(`${D}/${x.file}`, `${D}/${next}`);
  await E.changeMedia(n, m => {
    for (const v of Object.values(m)) if (v.file === x.file) v.file = next;
  });
  const swap = file => {
    const t = read(`${D}/${file}`);
    if (t.includes(x.file))
      fs.writeFileSync(
        `${D}/${file}`,
        t.replace(new RegExp(x.file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.-])', 'g'), () => next),
      );
  };
  for (const k of ['scenes.js', 'thumbnail.js', 'look.json', 'generated.json', 'audio/music.json', ...scripts3d(D)])
    swap(k);
  if (L.settings(n).music?.file === x.file) L.setSettings(n, { music: { ...L.settings(n).music, file: next } });
  await E.renamed(n, x.file, next);
  return next;
}
export async function remove(n, f, { force = false } = {}) {
  const x = get(n, f);
  if (FIXED(x))
    throw Error(x.origin === 'recording' ? 'Remove recordings at their sentence.' : 'The project needs this file.');
  if (x.used && !force) throw Object.assign(Error(`"${x.name}" is used in the video.`), { used: true });
  if (x.id) {
    const mine = [...E.load(n).clips, ...E.load(n).over].filter(o => o.src === x.id);
    if (mine.length)
      await E.apply(
        n,
        mine
          .filter(o => o.type)
          .concat(mine.filter(o => !o.type))
          .map(o => ({ op: 'remove', id: o.id }))
          .filter((o, i, a) => {
            const over = E.load(n).over.find(q => q.id === o.id);
            return !over || !mine.some(c => !c.type && c.id === over.clip);
          }),
      );
    await M.forget(n, x.id);
  }
  const songs = E.load(n).over.filter(o => o.type === 'music' && o.file === x.file);
  if (songs.length)
    await E.apply(
      n,
      songs.map(o => ({ op: 'remove', id: o.id })),
    );
  const mu = L.settings(n).music;
  if (mu?.file === x.file) L.setSettings(n, { music: { level: mu.level ?? -14 } });
  if (!x.external) fs.rmSync(`${L.dir(n)}/${x.file}`, { force: true });
  return x;
}
export const describe = n =>
  list(n)
    .map(
      x =>
        `${x.file}  ${x.kind}, ${ORIGINS[x.origin].toLowerCase()}${x.duration ? `, ${x.duration.toFixed(1)} s` : ''}${x.width ? `, ${x.width}x${x.height}` : ''}, ${(x.bytes / 1e6).toFixed(1)} MB${x.used ? ', used' : ''}${x.id ? `  (on the timeline: ${x.id})` : ''}${x.prompt ? `\n    "${x.prompt.slice(0, 120)}"` : ''}`,
    )
    .join('\n') || 'No files yet.';
