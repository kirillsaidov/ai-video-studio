// Footage, photos and sounds of a video. Originals are only read. Small copies and measurements are kept in build/media.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import { clock } from './layout.mjs';
export const TYPES = {
  video: /\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|3gp|insv)$/i,
  image: /\.(jpe?g|png|webp|heic|avif|bmp|tiff?)$/i,
  audio: /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i,
};
const typeOf = f => Object.keys(TYPES).find(k => TYPES[k].test(f));
export const run = (cmd, args, { onLine, cwd, out } = {}) =>
  new Promise((ok, no) => {
    const o = [];
    let e = '',
      b = '';
    const c = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', d => o.push(d));
    c.stderr.on('data', d => {
      e = (e + d).slice(-6000);
      if (onLine) {
        b += d;
        const x = b.split(/[\r\n]/);
        b = x.pop();
        x.forEach(onLine);
      }
    });
    c.on('error', x => no(x));
    c.on('close', k =>
      k
        ? no(Error(e.trim().split('\n').slice(-3).join('\n') || cmd + ' failed'))
        : ok(out ? Buffer.concat(o) : Buffer.concat(o).toString()),
    );
  });
export const home = (n, id) => `${L.dir(n)}/build/media/${id}`;
// footage:<path> = in FOOTAGE_DIR; anything else = inside the video's folder
export function source(n, m) {
  if (!m) throw Error('This file was deleted from the project. Take it off the timeline, or add it again.');
  const [base, rel] = m.file.startsWith('footage:') ? [L.footage(), m.file.slice(8)] : [L.dir(n), m.file];
  if (!base) throw Error('FOOTAGE_DIR is not set, so this footage cannot be found.');
  const f = path.resolve(base, rel);
  let real;
  try {
    real = fs.realpathSync(f);
  } catch {
    throw Error(`The original file is missing: ${m.file.replace('footage:', '')}`);
  }
  if (!real.startsWith(fs.realpathSync(base) + path.sep)) throw Error('This file is outside the footage folder.');
  return real;
}
export function browse(sub = '') {
  if (!L.footage() || !fs.existsSync(L.footage())) return { folder: null, items: [] };
  const base = fs.realpathSync(L.footage()),
    d = path.resolve(base, sub);
  let real;
  try {
    real = fs.realpathSync(d);
  } catch {
    throw Error('There is no such folder.');
  }
  if (real !== base && !real.startsWith(base + path.sep)) throw Error('This is outside the footage folder.');
  return {
    folder: L.footage(),
    sub,
    items: fs
      .readdirSync(real, { withFileTypes: true })
      .filter(x => !x.name.startsWith('.'))
      .map(x => ({
        name: x.name,
        path: path.join(sub, x.name),
        dir: x.isDirectory(),
        kind: x.isDirectory() ? '' : typeOf(x.name),
      }))
      .filter(x => x.dir || x.kind)
      .sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name, undefined, { numeric: true })),
  };
}
// Phones save photos sideways and note the right way up in EXIF. ffmpeg turns them itself; this is for the width and height.
function orientation(f) {
  const b = Buffer.alloc(65536),
    h = fs.openSync(f),
    n = fs.readSync(h, b, 0, b.length, 0);
  fs.closeSync(h);
  let p = 2;
  while (p + 4 < n && b[p] === 0xff) {
    const len = b.readUInt16BE(p + 2);
    if (b[p + 1] === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') {
      const t = p + 10,
        le = b.toString('latin1', t, t + 2) === 'II',
        u16 = o => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)),
        u32 = o => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
      try {
        const d = t + u32(t + 4),
          k = u16(d);
        for (let i = 0; i < k; i++) if (u16(d + 2 + i * 12) === 0x112) return u16(d + 2 + i * 12 + 8);
      } catch {}
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}
async function examine(f) {
  const kind = typeOf(f);
  let j;
  try {
    j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', f]));
  } catch {
    throw Error(`${path.basename(f)} could not be read.`);
  }
  const v = j.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic),
    a = j.streams.find(s => s.codec_type === 'audio');
  if (kind === 'audio' ? !a : !v) throw Error(`${path.basename(f)} has nothing usable in it.`);
  const m = {
    kind,
    duration: kind === 'image' ? 0 : +(+(v?.duration || j.format.duration || a?.duration || 0)).toFixed(3),
    audio: !!a && kind !== 'image',
  };
  if (kind !== 'image' && !(m.duration > 0)) throw Error(`${path.basename(f)} has no length.`);
  if (kind !== 'audio') {
    const turn =
      Math.abs(Math.round(v.side_data_list?.find(s => s.rotation !== undefined)?.rotation || 0)) % 180 === 90;
    [m.width, m.height] = turn ? [v.height, v.width] : [v.width, v.height];
    if (/smpte2084|arib-std-b67/.test(v.color_transfer || '')) m.hdr = true;
    if (kind === 'video' && (!v.color_space || v.color_space === 'unknown') && Math.min(m.width, m.height) >= 720)
      m.matrix = 'bt709';
    if (kind === 'video') {
      const [p, q] = (v.avg_frame_rate || '30/1').split('/');
      m.fps = +(p / (q || 1)).toFixed(2);
    }
  }
  if (kind === 'image' && /jpe?g$/i.test(f) && !v.side_data_list?.some(s => s.rotation !== undefined)) {
    const t = orientation(f);
    if (t > 4) [m.width, m.height] = [m.height, m.width];
  }
  const when = j.format.tags?.creation_time;
  if (when) m.taken = when.slice(0, 19);
  return m;
}
const idFor = (all, f) => {
  const b =
    path
      .basename(f)
      .replace(/\.[^.]+$/, '')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'media';
  let id = b === 'scene' ? 'scene-1' : b,
    k = 2;
  while (all[id]) id = `${b}-${k++}`;
  return id;
};
export async function add(n, what, progress = () => {}, extra = {}) {
  // a file or folder; returns the new names
  const roots = [L.footage(), L.dir(n)].filter(d => d && fs.existsSync(d)).map(d => fs.realpathSync(d));
  let f;
  for (const c of [
    path.isAbsolute(what) ? what : null,
    L.footage() && path.join(L.footage(), what),
    path.join(L.dir(n), what),
  ])
    if (c && fs.existsSync(c)) {
      f = fs.realpathSync(c);
      break;
    }
  if (!f)
    throw Error(
      `"${what}" was not found${L.footage() ? ` in ${L.footage()}` : '. Set FOOTAGE_DIR in .env to your footage folder, or upload files in the studio'}.`,
    );
  const base = roots.find(r => f === r || f.startsWith(r + path.sep));
  if (!base) throw Error("Footage must be in the footage folder or in the video's own folder.");
  const files = fs.statSync(f).isDirectory()
    ? fs
        .readdirSync(f, { recursive: true })
        .map(x => path.join(f, String(x)))
        .filter(x => typeOf(x) && !path.basename(x).startsWith('.') && fs.statSync(x).isFile())
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : [f];
  if (!files.length || !typeOf(files[0])) throw Error('There are no videos, photos or sounds here.');
  const ids = [],
    bad = [];
  for (const [i, x] of files.entries()) {
    progress((i / files.length) * 0.2, 'Reading footage');
    const own = base !== (L.footage() && fs.existsSync(L.footage()) ? fs.realpathSync(L.footage()) : ''),
      file = (own ? '' : 'footage:') + path.relative(base, x);
    try {
      const m = await examine(x);
      ids.push(
        await E.changeMedia(n, all => {
          const old = Object.keys(all).find(k => all[k].file === file);
          if (old) return old;
          const id = idFor(all, x);
          all[id] = { file, ...m, ...extra };
          return id;
        }),
      );
    } catch (e) {
      bad.push(e.message);
    }
  }
  if (!ids.length) throw Error(bad.join('\n'));
  let k = 0;
  for (const id of ids)
    await prepare(n, id, p => progress(0.2 + (0.8 * (k + p)) / ids.length, 'Preparing footage')).then(() => k++);
  return { ids, bad };
}
// Every picture is converted to the colours of the finished video (BT.709), whatever the camera used
export const colors = m =>
  `in_color_matrix=${m.hdr || m.matrix ? 'bt709' : 'auto'}:out_color_matrix=bt709:out_range=tv`;
export { TAGS } from './output.mjs';
import { TAGS } from './output.mjs';
export const TONE =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';
// A small copy that plays in the browser, and what can be measured: cuts, sharpness, shake, loudness
export async function prepare(n, id, progress = () => {}) {
  const m = E.media(n)[id];
  if (!m) throw Error(`There is no media "${id}".`);
  const d = home(n, id),
    f = source(n, m),
    done = d + '/ready.json',
    st = fs.statSync(f),
    stamp = `3:${st.size}:${Math.round(st.mtimeMs)}`;
  if (C.readJson(done, {}).stamp === stamp) return;
  fs.mkdirSync(d, { recursive: true });
  const tone = m.hdr ? TONE + ',' : '',
    track = (a, b) => l => {
      const t = /time=(\d+):(\d+):([\d.]+)/.exec(l);
      if (t && m.duration) progress(a + (b - a) * Math.min(1, (t[1] * 3600 + t[2] * 60 + +t[3]) / m.duration));
    },
    info = { stamp };
  if (m.kind === 'image')
    await run('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      f,
      '-vf',
      tone + "scale='min(1600,iw)':-2",
      '-frames:v',
      '1',
      '-q:v',
      '3',
      d + '/proxy.jpg',
    ]);
  else if (m.kind === 'audio')
    await run('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      f,
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '48000',
      d + '/proxy.m4a',
    ]);
  else {
    await run(
      'ffmpeg',
      [
        '-y',
        '-stats',
        '-loglevel',
        'error',
        '-i',
        f,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-vf',
        tone +
          'scale=w=960:h=960:force_original_aspect_ratio=decrease:force_divisible_by=2:' +
          colors(m) +
          ',fps=30,format=yuv420p',
        ...TAGS,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '26',
        '-g',
        '15',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        d + '/proxy.mp4',
      ],
      { onLine: track(0, 0.6) },
    );
    const cuts = [],
      blur = [];
    let t = 0;
    for (const l of (
      await run('ffmpeg', [
        '-loglevel',
        'error',
        '-i',
        d + '/proxy.mp4',
        '-an',
        '-vf',
        'fps=10,scale=480:-2,scdet=threshold=12,blurdetect,metadata=print:file=-',
        '-f',
        'null',
        '-',
      ])
    ).split('\n')) {
      let q;
      if ((q = /pts_time:([\d.]+)/.exec(l))) t = +q[1];
      else if ((q = /lavfi\.scd\.time=([\d.]+)/.exec(l))) cuts.push(+q[1]);
      else if ((q = /lavfi\.blur=([\d.]+)/.exec(l))) (blur[t | 0] ??= []).push(+q[1]);
    }
    progress(0.75);
    info.cuts = cuts;
    const mean = a => (a?.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    info.blur = Array.from(blur, a => (a ? +mean(a).toFixed(1) : null));
    try {
      await run(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-i',
          d + '/proxy.mp4',
          '-an',
          '-vf',
          'fps=15,scale=480:-2,vidstabdetect=shakiness=8:accuracy=6:result=shake.trf',
          '-f',
          'null',
          '-',
        ],
        { cwd: d },
      );
      await run(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-i',
          d + '/proxy.mp4',
          '-an',
          '-vf',
          'fps=15,scale=480:-2,vidstabtransform=input=shake.trf:debug=1:smoothing=0',
          '-f',
          'null',
          '-',
        ],
        { cwd: d },
      );
      const mo = fs
          .readFileSync(d + '/global_motions.trf', 'utf8')
          .split('\n')
          .filter(l => /^\d/.test(l))
          .map(l => l.trim().split(/\s+/).map(Number)),
        sh = [];
      for (let i = 1; i < mo.length; i++)
        (sh[(i / 15) | 0] ??= []).push(Math.hypot(mo[i][1] - mo[i - 1][1], mo[i][2] - mo[i - 1][2]));
      info.shake = Array.from(sh, a => (a ? +mean(a).toFixed(2) : null));
    } catch {
      info.shake = [];
    } // a very short clip cannot be measured
    fs.rmSync(d + '/shake.trf', { force: true });
    fs.rmSync(d + '/global_motions.trf', { force: true });
    progress(0.9);
  }
  if (m.audio) {
    const x = await L.decode(f),
      lv = [];
    for (let i = 0; i < x.length; i += L.RATE / 10) {
      let e = 0,
        k = 0;
      for (let j = i; j < Math.min(x.length, i + L.RATE / 10); j += 4) {
        e += x[j] * x[j];
        k++;
      }
      lv.push(Math.round(20 * Math.log10(Math.sqrt(e / Math.max(1, k)) / 32768 + 1e-5)));
    }
    info.loud = lv;
  }
  if (m.kind !== 'audio')
    await run('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      ...(m.kind === 'video' ? ['-ss', String(Math.min(1, m.duration / 3))] : []),
      '-i',
      `${d}/proxy.${m.kind === 'video' ? 'mp4' : 'jpg'}`,
      '-vf',
      'scale=-2:120',
      '-frames:v',
      '1',
      '-q:v',
      '4',
      d + '/thumb.jpg',
    ]);
  C.saveJson(done, info);
  progress(1);
}
// Take footage out of the project again. The original stays where it is.
export const forget = (n, id) =>
  E.changeMedia(n, all => {
    if (!all[id]) throw Error(`There is no media "${id}".`);
    const e = E.load(n);
    if ([...e.clips, ...e.over].some(x => x.src === id))
      throw Error(`"${id}" is used on the timeline. Remove it there first.`);
    delete all[id];
    fs.rmSync(home(n, id), { recursive: true, force: true });
    fs.rmSync(`${L.dir(n)}/transcripts/${id}.json`, { force: true });
  });
export const measured = (n, id) => C.readJson(home(n, id) + '/ready.json', null);
export const transcript = (n, id) => C.readJson(`${L.dir(n)}/transcripts/${id}.json`, null);
// Pictures from the footage with their times, for people and for an AI that can only see still pictures
export async function sheet(n, id, from = 0, to) {
  const m = E.media(n)[id];
  if (!m) throw Error(`There is no media "${id}".`);
  const d = home(n, id);
  if (m.kind === 'audio') throw Error('This is only sound.');
  if (m.kind === 'image') return [d + '/proxy.jpg'];
  await prepare(n, id);
  to = Math.min(to || m.duration, m.duration);
  const cols = 5,
    tall = m.height > m.width,
    rows = tall ? 3 : 5,
    per = cols * rows,
    step = Math.max(
      0.25,
      Math.min(m.duration > 600 ? 6 : m.duration > 120 ? 4 : 2, (to - from) / per > 2 ? 99 : (to - from) / per),
    ),
    count = Math.min(per * 6, Math.ceil((to - from) / step)),
    font = C.ROOT + '/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2',
    tag = `${d}/sheet-${from.toFixed(1)}-${to.toFixed(1)}`;
  for (const f of fs.readdirSync(d)) if (f.startsWith(path.basename(tag))) fs.rmSync(`${d}/${f}`);
  await run('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    String(from),
    '-t',
    String(to - from),
    '-i',
    d + '/proxy.mp4',
    '-an',
    '-vf',
    `fps=1/${step}:round=up:start_time=0,scale=${tall ? 270 : 384}:-2,drawtext=fontfile='${font}':text='%{eif\\:trunc((t+${from})/60)\\:d}\\:%{eif\\:mod(trunc(t+${from})\\,60)\\:d\\:2}.%{eif\\:trunc(mod((t+${from})*10\\,10))\\:d}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=5,tile=${cols}x${rows}:padding=4`,
    '-frames:v',
    String(Math.ceil(count / per)),
    '-q:v',
    '4',
    tag + '-%d.jpg',
  ]);
  return fs
    .readdirSync(d)
    .filter(f => f.startsWith(path.basename(tag)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map(f => `${d}/${f}`);
}
export function describe(n, id) {
  const M = E.media(n);
  if (!id)
    return (
      Object.entries(M)
        .map(
          ([k, m]) =>
            `${k}  ${m.kind}${m.duration ? ` ${clock(m.duration)}` : ''}${m.width ? ` ${m.width}x${m.height}` : ''}${m.hdr ? ' HDR' : ''}${m.kind === 'video' && !m.audio ? ' no sound' : ''}${m.taken ? ` taken ${m.taken}` : ''}${m.generated ? ' generated' : ''}${transcript(n, k) ? ' transcript' : ''}  ${m.file.replace('footage:', '')}`,
        )
        .join('\n') || 'No media yet.'
    );
  const m = M[id];
  if (!m) throw Error(`There is no media "${id}".`);
  const q = measured(n, id) || {},
    T = transcript(n, id),
    out = [`${id}: ${m.kind}, ${clock(m.duration || 0)}${m.width ? `, ${m.width}x${m.height}` : ''}`];
  if (m.kind === 'image') return out[0];
  const avg = (a, s, e) => {
      const x = (a || []).slice(s, e).filter(v => v !== null);
      return x.length ? x.reduce((p, c) => p + c, 0) / x.length : null;
    },
    words = T?.words || [],
    marks = [0, ...(q.cuts || []).filter((c, i, a) => c > 1 && (!i || c - a[i - 1] > 1)), m.duration],
    parts = [];
  for (let i = 1; i < marks.length; i++) {
    const len = marks[i] - marks[i - 1],
      k = Math.max(1, Math.ceil(len / 10));
    for (let j = 0; j < k; j++)
      parts.push([marks[i - 1] + (len * j) / k, marks[i - 1] + (len * (j + 1)) / k, j === 0 && i > 1]);
  }
  const med = a => {
      const s = (a || []).filter(v => v !== null).sort((x, y) => x - y);
      return s[s.length >> 1] ?? 0;
    },
    mb = med(q.blur);
  for (const [a, b, cut] of parts) {
    const s = Math.floor(a),
      e = Math.max(s + 1, Math.ceil(b)),
      bl = avg(q.blur, s, e),
      sh = avg(q.shake, s, e),
      lo = avg(q.loud, s * 10, e * 10),
      say = words
        .filter(w => w.start >= a && w.start < b)
        .map(w => w.word)
        .join(' ');
    out.push(
      `${clock(a)}-${clock(b)}${cut ? ' [new shot]' : ''}${sh === null ? '' : sh > 6 ? ' very shaky' : sh > 2.5 ? ' shaky' : ' steady'}${bl !== null && bl > mb * 1.35 && bl > 6 ? ' blurry' : ''}${lo === null ? '' : ` ${lo < -55 ? 'silent' : lo < -38 ? 'quiet' : lo > -16 ? 'loud' : 'normal sound'} (${Math.round(lo)} dB)`}${say ? `  "${say}"` : ''}`,
    );
  }
  return out.join('\n');
}
