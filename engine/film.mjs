// Makes a finished video from a footage timeline. Every clip is prepared once and kept until it changes.
import fs from 'fs';
import os from 'os';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import * as M from './media.mjs';
import { TIDY, master, loudness } from './mix.mjs';
import {
  SIZES,
  dims,
  sizesOf,
  layout,
  at,
  box,
  inset,
  drawHtml,
  captionHtml,
  DRAWN,
  stacked,
  moves,
  moveAt,
  blurBox,
  windowOf,
  closer,
  fadesOf,
} from './layout.mjs';
import * as Out from './output.mjs';
const RATE = L.RATE;
const ff = (args, cwd) => M.run('ffmpeg', ['-y', '-loglevel', 'error', ...args], { cwd }),
  frames = (t, fps) => Math.round(t * fps);
const tagOf = o => [o.size, o.fps, o.quality, o.codec].join('/');
const pre = m => (m.hdr ? M.TONE + ',' : '');
// ffmpeg filters that put one source picture into the frame, the same way box() does for the preview
function framed(c, m, [W, H]) {
  const b = box(c, m, [W, H]),
    fit = c.fit || 'fill',
    crop = `crop=${Math.min(W, b.w)}:${Math.min(H, b.h)}:${Math.max(0, -b.left)}:${Math.max(0, -b.top)}`,
    main = `scale=${b.w}:${b.h}:flags=lanczos:${M.colors(m)},setsar=1,format=${m.kind === 'image' ? 'yuv444p' : 'yuv420p'},${crop}`,
    x = Math.max(0, b.left),
    y = Math.max(0, b.top);
  if (b.w >= W && b.h >= H) return main;
  if (fit !== 'blur') return `${main},pad=${W}:${H}:${x}:${y}:black`;
  return `split[a][b];[b]scale=${W / 8}:${H / 8}:force_original_aspect_ratio=increase:${M.colors(m)},format=${m.kind === 'image' ? 'yuv444p' : 'yuv420p'},crop=${W / 8}:${H / 8},gblur=sigma=6,eq=brightness=-0.12,scale=${W}:${H}:flags=bicubic,setsar=1[bg];[a]${main}[fg];[bg][fg]overlay=${x}:${y}`;
}
// Two equal clips are one file, so the second waits for the first
const making = new Map();
async function segment(n, c, m, size, dir, o) {
  const FPS = o.fps,
    N = frames(c.length, FPS),
    S = dims(size, o.size),
    src = M.source(n, m),
    key = L.hash(
      '7',
      size,
      tagOf(o),
      JSON.stringify([
        c.in,
        c.out,
        c.speed || 1,
        c.fit || '',
        c.x ?? 0.5,
        c.y ?? 0.5,
        c.zoom || 1,
        !!c.stabilize,
        c.motion || '',
        N,
        m,
      ]),
      src,
      String(fs.statSync(src).mtimeMs),
    ),
    out = `${dir}/${key}.mp4`;
  if (making.has(out)) return making.get(out);
  if (fs.existsSync(out)) return out;
  const p = piece(c, m, S, N, src, dir, key, out, o);
  making.set(out, p);
  return p.finally(() => making.delete(out));
}
async function piece(c, m, S, N, src, dir, key, out, o) {
  const FPS = o.fps,
    ENC = Out.encoder(o),
    tmp = `${dir}/${key}.part.mp4`,
    sp = c.speed || 1;
  let vf = pre(m) + framed(c, m, S);
  if (m.kind === 'image') {
    const [W, H] = S,
      mo = c.motion && c.motion !== 'none',
      z = c.motion === 'in' ? `1+0.12*on/${N}` : `1.12-0.12*on/${N}`;
    if (mo)
      vf =
        pre(m) +
        framed(c, m, [W * 2, H * 2]) +
        `,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${N}:s=${W}x${H}:fps=${FPS}`;
    else vf += `,loop=${N}:1:0,setpts=N/${FPS}/TB,fps=${FPS}`;
    await ff(['-i', src, '-vf', vf + ',format=yuv420p', '-frames:v', String(N), ...ENC, tmp]);
  } else {
    const from = ['-ss', String(c.in), '-t', (c.out - c.in + 0.5).toFixed(3), '-i', src, '-map', '0:v:0'],
      trf = `${key}.trf`;
    if (c.stabilize) {
      await ff([...from, '-vf', `vidstabdetect=shakiness=7:accuracy=12:result=${trf}`, '-f', 'null', '-'], dir);
      vf = `vidstabtransform=input=${trf}:smoothing=20:optzoom=1:interpol=bilinear,${pre(m)}${framed(c, m, S)}`;
    }
    await ff(
      [
        ...from,
        '-vf',
        `${vf},setpts=(PTS-STARTPTS)/${sp},fps=${FPS}:start_time=0,tpad=stop_mode=clone:stop_duration=2,format=yuv420p`,
        '-frames:v',
        String(N),
        ...ENC,
        tmp,
      ],
      dir,
    );
    fs.rmSync(`${dir}/${trf}`, { force: true });
  }
  fs.renameSync(tmp, out);
  return out;
}
async function pool(items, k, f) {
  const q = [...items.entries()],
    r = [];
  await Promise.all(
    Array.from({ length: Math.min(k, q.length) }, async () => {
      let x;
      while ((x = q.shift())) r[x[0]] = await f(x[1], x[0]);
    }),
  );
  return r;
}
// Everything that is drawn becomes a transparent picture of the whole frame. Captions: one picture for each line.
async function titles(n, e, l, size, dir, px = 1080) {
  const out = new Map(),
    todo = [],
    add = html => {
      const f = `${dir}/t-${L.hash('3', size, html, String(px))}.png`;
      if (!fs.existsSync(f) && !todo.some(x => x[1] === f)) todo.push([html, f]);
      return f;
    };
  for (const o of stacked(l.over))
    if (DRAWN.includes(o.type)) out.set(o.id, add(drawHtml(o, size)));
    else if (o.type === 'captions')
      out.set(o.id, {
        empty: add(''),
        rows: spoken(n, e)
          .filter(r => r.b > o.start && r.a < o.end)
          .map(r => ({ a: Math.max(r.a, o.start), b: Math.min(r.b, o.end), f: add(captionHtml(o, r.t, size)) })),
      });
  if (todo.length) {
    const { browser, confine } = await import('./browser.mjs'),
      b = await browser({ offline: true }),
      [w, h] = SIZES[size];
    try {
      const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: px / 1080 });
      await confine(p, [C.ROOT + '/engine', C.ROOT + '/node_modules'], true);
      await p.goto(`file://${C.ROOT}/engine/title.html`);
      for (const [html, f] of todo) {
        await p.evaluate(
          async ([x, w, h]) => {
            const t = document.getElementById('t');
            t.style.width = w + 'px';
            t.style.height = h + 'px';
            t.innerHTML = x;
            await Promise.all([...document.fonts].filter(f => /Inter|Hand|JB/.test(f.family)).map(f => f.load()));
          },
          [html, w, h],
        );
        await p.screenshot({ path: f, omitBackground: true });
      }
    } finally {
      await b.close();
    }
  }
  return out;
}
// Things placed over the clips, the lowest track first: inputs and filters for one ffmpeg command
function placed(n, l, media, pngs, size, only, o0, dir, row = {}) {
  const FPS = o0.fps,
    S = dims(size, o0.size),
    [W, H] = S,
    inputs = [],
    chain = [],
    still = only !== undefined,
    on = o => !still || (only >= o.start && only < o.end),
    all = stacked(l.over).filter(on),
    under = all.filter(o => o.z < l.main),
    // The main row as it is seen: one piece for as long as its place stays the same
    seen = [];
  for (const c of l.clips) {
    if (still ? c !== l.clips.findLast(x => only >= x.start - 1e-6) && l.clips.length > 1 : false) continue;
    const w = windowOf(c, row, media[c.src], S),
      p = seen.at(-1);
    if (p && JSON.stringify(p.w) === JSON.stringify(w)) p.end = c.end;
    else {
      if (p) p.end = c.start;
      seen.push({ w, start: c.start, end: c.end });
    }
  }
  const main = still ? 'base' : '0:v',
    open = row.hidden || under.length > 0 || seen.some(x => !x.w.plain);
  let last = main,
    k = 1,
    j = 0;
  if (open) {
    chain.push(
      `color=c=black:s=${W}x${H}:r=${FPS}:d=${still ? 1 : (l.duration + 1).toFixed(3)},format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[ground]`,
    );
    last = 'ground';
  }
  const theMain = () => {
    if (!open) return;
    // A still has a labelled input, and every label must be used
    if (row.hidden) return void (still && chain.push(`[${main}]nullsink`));
    const from = seen.length > 1 ? seen.map((_, i) => `[m${i}]`) : [`[${main}]`];
    if (seen.length > 1) chain.push(`[${main}]split=${seen.length}${from.join('')}`);
    seen.forEach(({ w, start, end }, i) => {
      const c = w.crop,
        kx = w.w / W,
        ky = w.h / H,
        cut = c.w < W || c.h < H,
        when =
          still || (seen.length < 2 && !i)
            ? ''
            : `:enable='between(t,${(start - 0.001).toFixed(4)},${(end - 0.001).toFixed(4)})'`;
      chain.push(
        `${from[i]}${[
          cut && `crop=${c.w}:${c.h}:${c.left}:${c.top}`,
          (kx < 1 || ky < 1) &&
            `scale=${Math.round((c.w * kx) / 2) * 2}:${Math.round((c.h * ky) / 2) * 2}:flags=lanczos`,
          w.opacity < 1 ? `format=yuva444p,colorchannelmixer=aa=${w.opacity}` : 'null',
        ]
          .filter(Boolean)
          .join(',')}[w${i}]`,
        `[${last}][w${i}]overlay=${w.left + Math.round((c.left * kx) / 2) * 2}:${w.top + Math.round((c.top * ky) / 2) * 2}:eof_action=pass:format=yuv420${when}[g${i}]`,
      );
      last = `g${i}`;
    });
  };
  let done = false;
  for (const o of [...all, null]) {
    if (!done && (!o || o.z >= l.main)) {
      theMain();
      done = true;
    }
    if (!o) break;
    const s = o.start,
      d = Math.min(o.end, l.duration) - s;
    if (d <= 0) continue;
    const id = ++j,
      when = still ? '' : `:enable='between(t,${(s - 0.001).toFixed(4)},${(s + d - 0.001).toFixed(4)})'`;
    if (o.type === 'blur') {
      const b = blurBox(o, S);
      chain.push(
        `[${last}]split[ba${id}][bb${id}];[bb${id}]crop=${b.w}:${b.h}:${b.left}:${b.top},gblur=sigma=${((b.blur * o0.size) / 1080).toFixed(2)}[bc${id}];[ba${id}][bc${id}]overlay=${b.left}:${b.top}:format=yuv420${when}[v${id}]`,
      );
      last = `v${id}`;
      continue;
    }
    const m = moves({ ...o, end: s + d }),
      now = still && moveAt({ ...o, until: s + d }, only - s, [W, H]),
      fades = now
        ? now.opacity < 1
          ? `,colorchannelmixer=aa=${now.opacity.toFixed(3)}`
          : ''
        : [
            m.a.how !== 'none' ? `,fade=in:st=0:d=${m.a.time.toFixed(3)}:alpha=1` : '',
            m.b.how !== 'none' ? `,fade=out:st=${(d - m.b.time).toFixed(3)}:d=${m.b.time.toFixed(3)}:alpha=1` : '',
          ].join('');
    let f,
      x = 0,
      y = 0;
    if (o.type === 'captions') {
      const { empty, rows } = pngs.get(o.id);
      if (!rows.length) continue;
      if (still) {
        const r = rows.find(r => only >= r.a && only < r.b);
        if (!r) continue;
        inputs.push('-loop', '1', '-framerate', String(FPS), '-t', '1', '-i', r.f);
      } else {
        const parts = [];
        let t = s;
        for (const r of rows) {
          const a = Math.max(t, r.a);
          if (a - t > 0.001) parts.push([empty, a - t]);
          if (r.b - a > 0.001) {
            parts.push([r.f, r.b - a]);
            t = r.b;
          }
        }
        if (s + d - t > 0.001) parts.push([empty, s + d - t]);
        const list = `${dir}/c-${L.hash('1', JSON.stringify(parts))}.txt`,
          q = f => `file '${f.replace(/'/g, "'\\''")}'`;
        fs.writeFileSync(
          list,
          parts.map(([f, t]) => `${q(f)}\nduration ${t.toFixed(4)}`).join('\n') + '\n' + q(parts.at(-1)[0]) + '\n',
        );
        inputs.push('-f', 'concat', '-safe', '0', '-t', d.toFixed(3), '-i', list);
      }
      f = `scale=out_color_matrix=bt709:out_range=tv,format=yuva444p,fps=${FPS}`;
    } else if (DRAWN.includes(o.type)) {
      inputs.push('-loop', '1', '-framerate', String(FPS), '-t', still ? '1' : d.toFixed(3), '-i', pngs.get(o.id));
      f = `scale=out_color_matrix=bt709:out_range=tv,format=yuva444p${fades}`;
    } else {
      const q = media[o.src],
        b = inset(o, q, S),
        near = closer(o, b);
      x = b.left;
      y = b.top;
      const phone = q.kind === 'image' && /\.(avif|hei[cf])$/i.test(q.file);
      if (phone) inputs.push('-i', M.source(n, q));
      else if (q.kind === 'image')
        inputs.push('-loop', '1', '-framerate', String(FPS), '-t', still ? '1' : d.toFixed(3), '-i', M.source(n, q));
      else
        inputs.push(
          '-ss',
          String((o.in || 0) + (still ? (only - s) * (o.speed || 1) : 0)),
          '-t',
          still ? '1' : (d * (o.speed || 1)).toFixed(3),
          '-i',
          M.source(n, q),
        );
      f =
        (phone ? `loop=${still ? 0 : Math.ceil(d * FPS)}:1:0,setpts=N/${FPS}/TB,` : '') +
        pre(q) +
        (b.cover
          ? framed({ zoom: o.zoom, x: o.cropX, y: o.cropY }, q, S)
          : `scale=${near.w}:${near.h}:flags=lanczos:${M.colors(q)},setsar=1${o.zoom > 1 ? `,crop=${b.w}:${b.h}:${near.x}:${near.y}` : ''}`) +
        (o.speed && o.speed !== 1 && q.kind !== 'image' ? `,setpts=(PTS-STARTPTS)/${o.speed}` : '') +
        `,fps=${FPS}`;
      const a = ((o.rotate || 0) * Math.PI) / 180,
        op = o.opacity ?? 1;
      if (a || op < 1 || fades) f += `,format=yuva444p,setpts=PTS-STARTPTS`;
      if (a) {
        const c = Math.abs(Math.cos(a)),
          z = Math.abs(Math.sin(a)),
          w = Math.ceil((b.w * c + b.h * z) / 2) * 2,
          h = Math.ceil((b.w * z + b.h * c) / 2) * 2;
        f += `,rotate=${a.toFixed(5)}:c=none:ow=${w}:oh=${h}`;
        x -= (w - b.w) / 2;
        y -= (h - b.h) / 2;
      }
      if (op < 1) f += `,colorchannelmixer=aa=${op}`;
      f += fades;
    }
    if (f.includes('[')) f = f.replaceAll(/\[(a|b|bg|fg)\]/g, `[$1${id}]`);
    const go = (base, i, D) => {
      if (now) return String(Math.round(base + (i ? now.y : now.x)));
      const p = [
        m.a.way[i] &&
          `${(D * 0.08 * m.a.way[i]).toFixed(1)}*pow(1-clip((t-${s.toFixed(4)})/${m.a.time.toFixed(4)},0,1),3)`,
        m.b.way[i] &&
          `${(D * 0.08 * m.b.way[i]).toFixed(1)}*pow(1-clip((${(s + d).toFixed(4)}-t)/${m.b.time.toFixed(4)},0,1),3)`,
      ].filter(Boolean);
      return p.length ? `'${base}+${p.join('+')}'` : String(base);
    };
    chain.push(
      `[${k}:v]${f},setpts=PTS-STARTPTS+${still ? 0 : s.toFixed(4)}/TB[o${id}]`,
      `[${last}][o${id}]overlay=${go(x, 0, W)}:${go(y, 1, H)}:eof_action=pass:format=yuv420${when}[v${id}]`,
    );
    last = `v${id}`;
    k++;
  }
  return { inputs, chain, last };
}
async function picture(n, e, size, progress, o) {
  const FPS = o.fps,
    ENC = Out.encoder(o),
    tag = tagOf(o),
    media = E.media(n),
    l = layout(e),
    dir = `${L.dir(n)}/build/film`;
  fs.mkdirSync(dir, { recursive: true });
  let done = 0;
  const segs = await pool(
    l.clips,
    Math.max(1, Math.min(+process.env.RENDER_JOBS || 4, Math.ceil(os.cpus().length / 3))),
    async c => {
      const f = await segment(n, c, media[c.src], size, dir, o);
      progress((++done / l.clips.length) * 0.7, 'Preparing clips');
      return f;
    },
  );
  const list = (
    await pool(l.clips, 3, async (c, i) => {
      const list = [];
      const N = frames(c.length, FPS),
        a = frames(c.fade, FPS),
        z = frames(l.clips[i + 1]?.fade || 0, FPS);
      if (a) {
        const p = l.clips[i - 1],
          P = frames(p.length, FPS),
          f = `${dir}/x-${L.hash('3', tag, segs[i - 1], segs[i], String(a))}.mp4`;
        if (!fs.existsSync(f)) {
          await ff([
            '-i',
            segs[i - 1],
            '-i',
            segs[i],
            '-filter_complex',
            `[0:v]trim=start_frame=${P - a},setpts=PTS-STARTPTS[p];[1:v]trim=end_frame=${a},setpts=PTS-STARTPTS[q];[p][q]xfade=duration=${(a / FPS).toFixed(4)}:offset=0,format=yuv420p[o]`,
            '-map',
            '[o]',
            '-frames:v',
            String(a),
            ...ENC,
            f + '.part.mp4',
          ]);
          fs.renameSync(f + '.part.mp4', f);
        }
        list.push(f);
      }
      if (!a && !z) list.push(segs[i]);
      else if (N - a - z > 0) {
        const f = `${dir}/b-${L.hash('3', tag, segs[i], String(a), String(z))}.mp4`;
        if (!fs.existsSync(f)) {
          await ff([
            '-i',
            segs[i],
            '-vf',
            `trim=start_frame=${a}:end_frame=${N - z},setpts=PTS-STARTPTS`,
            '-frames:v',
            String(N - a - z),
            ...ENC,
            f + '.part.mp4',
          ]);
          fs.renameSync(f + '.part.mp4', f);
        }
        list.push(f);
      }
      return list;
    })
  ).flat();
  progress(0.75, 'Joining clips');
  const txt = `${dir}/${size}.txt`,
    base = `${dir}/${size}-base.mp4`;
  fs.writeFileSync(txt, list.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  await ff(['-f', 'concat', '-safe', '0', '-i', txt, '-c', 'copy', base]);
  return overlay(n, e, l, media, size, dir, base, list, o, progress);
}
// Titles and pictures over a finished picture; also used for videos with a script
// Pictures of drawn scenes, with what lies over them on the tracks. Below 1080 lines there may be the narration, which stays.
export async function cover(n, shots) {
  whole(n);
  const e = E.load(n);
  const l = layout(e);
  if (!shots.length || !covered(e, l)) return;
  const media = E.media(n),
    dir = `${L.dir(n)}/build/film`;
  fs.mkdirSync(dir, { recursive: true });
  const png = await titles(n, e, l, 'wide', dir);
  await pool(shots, 3, async s => {
    const p = placed(
      n,
      l,
      media,
      png,
      'wide',
      Math.min(Math.max(0, s.time), l.duration - 1 / 30),
      { fps: 30, size: 1080 },
      dir,
      e.base.video,
    );
    if (!p.chain.length) return;
    const out = s.file + '.over.png';
    await ff([
      '-i',
      s.file,
      ...p.inputs,
      '-filter_complex',
      [
        `[0:v]split[whole][top];[top]crop=1920:1080:0:0,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p[base]`,
        ...p.chain,
        `[${p.last}]scale=in_color_matrix=bt709:in_range=tv,format=rgb24[seen];[whole][seen]overlay=0:0:format=gbrp[out]`,
      ].join(';'),
      '-map',
      '[out]',
      '-frames:v',
      '1',
      out,
    ]);
    fs.renameSync(out, s.file);
  });
}
// Whether anything on the tracks changes the picture of the main row
export const covered = (e, l) =>
  stacked(l.over).length > 0 || ['hidden', 'scale', 'opacity'].some(k => e.base?.video?.[k] !== undefined);
export async function overlay(n, e, l, media, size, dir, base, list, o, progress = () => {}) {
  const FPS = o.fps,
    ENC = Out.encoder(o),
    tag = tagOf(o),
    p = placed(n, l, media, await titles(n, e, l, size, dir, o.size), size, undefined, o, dir, e.base?.video);
  if (!p.chain.length) return base;
  progress(0.8, 'Adding titles');
  const out = `${dir}/f-${L.hash('3', size, tag, ...list, JSON.stringify(p), ...p.inputs.filter(x => x.startsWith?.('/')).map(x => String(fs.statSync(x).mtimeMs)))}.mp4`;
  if (fs.existsSync(out)) return out;
  await ff([
    '-i',
    base,
    ...p.inputs,
    '-filter_complex',
    p.chain.join(';'),
    '-map',
    `[${p.last}]`,
    '-frames:v',
    String(frames(l.duration, FPS)),
    ...ENC,
    out + '.part.mp4',
  ]);
  fs.renameSync(out + '.part.mp4', out);
  return out;
}
// ---- sound
const tempo = s => {
  const f = [];
  while (s > 2) {
    f.push('atempo=2');
    s /= 2;
  }
  while (s < 0.5) {
    f.push('atempo=0.5');
    s /= 0.5;
  }
  if (Math.abs(s - 1) > 1e-3) f.push('atempo=' + s.toFixed(4));
  return f;
};
async function stereo(file, from, len, filters = []) {
  const b = await M.run(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-ss',
      String(from),
      '-t',
      len.toFixed(4),
      '-i',
      file,
      '-vn',
      ...(filters.length ? ['-af', filters.join(',')] : []),
      '-ac',
      '2',
      '-ar',
      String(RATE),
      '-f',
      's16le',
      '-',
    ],
    { out: true },
  );
  const x = new Int16Array(b.length >> 1);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2);
  return x;
}
// The sound of a thing on a track, with its speed, volume and fades
const heardOf = (n, o, m, len) =>
  stereo(M.source(n, m), o.in || 0, (len / RATE) * (o.speed || 1), [
    ...tempo(o.speed || 1),
    ...(o.volume ? [`volume=${o.volume}dB`] : []),
  ]);
// All music as one file, every piece as loud as the others, for master() to put under the voice
export async function tune(n, l, dir) {
  const S = l.over.filter(
    o => o.type === 'music' && !o.muted && !o.hidden && o.start < l.duration && (o.volume ?? 0) > -60,
  );
  if (!S.length) return null;
  const V = L.dir(n),
    level = new Map();
  for (const f of new Set(S.map(o => o.file))) {
    if (!fs.existsSync(`${V}/${f}`)) throw Error(`The music ${f} is missing.`);
    const i = +(await loudness(`${V}/${f}`)).input_i;
    level.set(f, i > -70 ? i : -16);
  }
  const out = dir + '/music.wav',
    parts = S.map((o, i) => {
      const d = Math.min(o.end, l.duration) - o.start,
        a = o.in || 0,
        z = Math.min(o.fadeOut || 0, d),
        ms = Math.round(o.start * 1000);
      return `[${i}:a]aresample=${RATE},aformat=channel_layouts=stereo,atrim=${a.toFixed(3)}:${(a + d).toFixed(3)},asetpts=PTS-STARTPTS,volume=${(-20 - level.get(o.file) + (o.volume || 0)).toFixed(2)}dB${o.fadeIn ? `,afade=t=in:d=${Math.min(o.fadeIn, d)}` : ''}${z ? `,afade=t=out:st=${(d - z).toFixed(3)}:d=${z}` : ''}${ms ? `,adelay=${ms}:all=1` : ''}[p${i}]`;
    });
  await ff([
    ...S.flatMap(o => [...(o.loop === false ? [] : ['-stream_loop', '-1']), '-i', `${V}/${o.file}`]),
    '-filter_complex',
    `${parts.join(';')};${S.map((_, i) => `[p${i}]`).join('')}amix=inputs=${S.length}:normalize=0:duration=longest,aresample=${RATE}:async=1:first_pts=0,apad,atrim=0:${l.duration.toFixed(3)}[a]`,
    '-map',
    '[a]',
    '-c:a',
    'pcm_f32le',
    out,
  ]);
  return out;
}
function lay(bus, x, start, count, fadeIn, fadeOut) {
  const o = Math.round(start * RATE),
    n = Math.min(count, x.length >> 1, (bus.length >> 1) - o),
    a = Math.max(240, Math.round(fadeIn * RATE)),
    z = Math.max(240, Math.round(fadeOut * RATE));
  for (let i = 0; i < n; i++) {
    let g = 1;
    if (i < a) g = Math.sin(((i / a) * Math.PI) / 2);
    if (n - i < z) g *= Math.sin((((n - i) / z) * Math.PI) / 2);
    for (const k of [0, 1]) {
      const j = (o + i) * 2 + k,
        v = bus[j] + x[i * 2 + k] * g;
      bus[j] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
  }
}
function saveStereo(f, x) {
  const h = Buffer.alloc(44),
    n = x.length * 2;
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + n, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(n, 40);
  const d = fs.openSync(f, 'w');
  fs.writeSync(d, h);
  const b = Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  for (let p = 0; p < b.length;) p += fs.writeSync(d, b, p, Math.min(b.length - p, 1 << 26));
  fs.closeSync(d);
}
async function sound(n, e, FPS) {
  const PER = RATE / FPS,
    media = E.media(n),
    l = layout(e),
    N = frames(l.duration, FPS) * PER,
    dir = `${L.dir(n)}/build/film`,
    cam = new Int16Array(N * 2),
    talk = new Int16Array(N * 2);
  let voices = 0;
  await pool(l.clips, 4, async (c, i) => {
    const m = media[c.src];
    if (e.base?.video?.muted || !m.audio || (c.volume ?? 0) <= -60) return;
    const x = await stereo(M.source(n, m), c.in, c.out - c.in, [
      ...tempo(c.speed || 1),
      ...(c.volume ? [`volume=${c.volume}dB`] : []),
    ]);
    lay(cam, x, c.start, frames(c.length, FPS) * PER, c.fade, l.clips[i + 1]?.fade || 0);
  });
  for (const o of l.over) {
    if (o.muted || o.hidden) continue;
    const len = Math.round((Math.min(o.end, l.duration) - o.start) * RATE);
    if (len <= 0) continue;
    if (o.type === 'voice' && o.file) {
      const y = L.readWav(fs.readFileSync(`${L.dir(n)}/${o.file}`)).subarray(Math.round((o.in || 0) * RATE)),
        g = 10 ** ((o.volume || 0) / 20),
        x = new Int16Array(y.length * 2);
      for (let i = 0; i < y.length; i++) x[i * 2] = x[i * 2 + 1] = Math.max(-32768, Math.min(32767, y[i] * g));
      lay(talk, x, o.start, len, o.fadeIn || 0, o.fadeOut || 0);
      voices++;
    } else if (
      (o.type === 'sound' || (o.type === 'picture' && o.volume !== undefined)) &&
      media[o.src].audio &&
      (o.volume ?? 0) > -60
    )
      lay(cam, await heardOf(n, o, media[o.src], len), o.start, len, fadesOf(o).a, fadesOf(o).z);
  }
  const a = dir + '/camera.wav',
    v = dir + '/voice.wav',
    out = dir + '/sound.wav';
  saveStereo(a, cam);
  if (!voices) return a;
  saveStereo(v, talk);
  await ff([
    '-i',
    a,
    '-i',
    v,
    '-filter_complex',
    `[1:a]${TIDY},loudnorm=I=-15:TP=-2:LRA=9,aresample=${RATE},aformat=channel_layouts=stereo,asplit[v][k];[0:a][k]sidechaincompress=threshold=0.015:ratio=3:attack=60:release=600[c];[v][c]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.9:level=false`,
    '-ac',
    '2',
    '-ar',
    String(RATE),
    out,
  ]);
  return out;
}
const tc = t => {
  const ms = Math.round(t * 1000);
  return `${L.pad(Math.floor(ms / 3600000))}:${L.pad(Math.floor(ms / 60000) % 60)}:${L.pad(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};
// What is said as rows {t, a, b}: from the script, or from transcripts and voice-over texts
export function spoken(n, e) {
  if (L.kind(n) === 'footage') return heard(n, e);
  const l = layout(e),
    rows = [];
  L.timings(n).forEach((s, i) => {
    const base = l.clips[i]?.start || 0;
    for (const x of s.lines) {
      const two = [''];
      for (const w of x.text.split(' ')) {
        if (two.at(-1) && (two.at(-1) + ' ' + w).length > 42) two.push('');
        two[two.length - 1] += (two.at(-1) ? ' ' : '') + w;
      }
      let c = 0;
      const f = k => base + x.start + (x.end - x.start) * Math.min(1, k / (x.text.length + 1));
      for (let j = 0; j < two.length; j += 2) {
        const t = two.slice(j, j + 2),
          len = t.join(' ').length + 1;
        rows.push({ t: t.join('\n'), a: f(c), b: f(c + len) });
        c += len;
      }
    }
  });
  return rows;
}
const srt = rows => rows.map((r, i) => `${i + 1}\n${tc(r.a)} --> ${tc(Math.max(r.b, r.a + 0.3))}\n${r.t}\n`).join('\n');
export const captions = (n, e) => srt(spoken(n, e));
function heard(n, e) {
  const l = layout(e),
    words = [];
  const talk = l.over.filter(o => o.type === 'voice' && o.file && !o.muted && !o.hidden);
  for (const c of l.clips) {
    if ((c.volume ?? 0) <= -40 || e.base?.video?.muted) continue;
    const T = M.transcript(n, c.src);
    for (const w of T?.words || [])
      if (w.end > c.in && w.start < c.out && (w.start + w.end) / 2 >= c.in && (w.start + w.end) / 2 < c.out) {
        const t = x => c.start + (Math.min(c.out, Math.max(c.in, x)) - c.in) / (c.speed || 1),
          a = t(w.start);
        if (!talk.some(o => a >= o.start && a < o.end)) words.push({ w: w.word, a, b: t(w.end), c: c.id });
      }
  }
  const rows = [];
  for (const x of words.sort((p, q) => p.a - q.a)) {
    const r = rows.at(-1);
    if (r && r.c === x.c && x.a - r.b < 0.7 && (r.t + ' ' + x.w).length <= 80 && x.b - r.a < 6)
      Object.assign(r, { t: r.t + ' ' + x.w, b: x.b });
    else rows.push({ t: x.w, a: x.a, b: x.b, c: x.c });
  }
  for (const o of talk) {
    const s = o.text.trim().split(/(?<=[.?!])\s+/),
      all = s.reduce((a, t) => a + t.length + 1, 0);
    let p = 0;
    for (const t of s)
      for (const part of t.match(/.{1,80}(?:\s|$)|\S+/g)) {
        const a = o.start + ((o.end - o.start) * p) / all;
        p += part.length;
        rows.push({ t: part.trim(), a, b: o.start + (o.end - o.start) * Math.min(1, p / all) });
      }
  }
  return rows
    .sort((p, q) => p.a - q.a)
    .map(r => {
      const mid = r.t.length > 42 ? r.t.lastIndexOf(' ', Math.ceil(r.t.length / 2) + 4) : -1;
      return { t: mid > 0 ? r.t.slice(0, mid) + '\n' + r.t.slice(mid + 1) : r.t, a: r.a, b: r.b };
    });
}
export function chapters(e) {
  const l = layout(e),
    x = l.over.filter(o => o.type === 'title' && o.chapter && !o.hidden).map(o => [o.start, o.chapter]);
  if (!x.length) return '';
  if (x[0][0] > 0) x[0][0] = 0;
  return x.map(([t, c]) => `${L.mmss(t)} ${c}`).join('\n') + '\n';
}
export const problems = n => {
  const e = E.load(n),
    M0 = E.media(n),
    l = layout(e),
    out = [];
  if (!e.clips.length) return [L.kind(n) === 'footage' ? 'The timeline is empty.' : 'SCRIPT.md has no scenes yet.'];
  for (const o of l.over) {
    if (o.hidden || o.muted) continue;
    if (o.type === 'voice' && !o.file) out.push(`Voice-over ${o.id} has no voice yet: "${o.text.slice(0, 50)}"`);
    if (o.start >= l.duration) out.push(`${o.id} starts after the end of the video.`);
    else if (o.end > l.duration + 0.05 && !['sound', 'music'].includes(o.type))
      out.push(`${o.id} is cut off by the end of the video.`);
  }
  const v = l.over.filter(o => o.type === 'voice' && !o.muted && !o.hidden);
  for (let i = 1; i < v.length; i++)
    if (v[i].start < v[i - 1].end - 0.05) out.push(`Voice-overs ${v[i - 1].id} and ${v[i].id} overlap.`);
  const t = l.over.filter(o => o.type === 'title' && !o.hidden && o.x === undefined && o.y === undefined);
  for (let i = 0; i < t.length; i++)
    for (let j = i + 1; j < t.length; j++)
      if (t[j].start < t[i].end - 0.05 && (t[i].pos || 'center') === (t[j].pos || 'center'))
        out.push(`Titles ${t[i].id} and ${t[j].id} overlap.`);
  for (const o of l.over.filter(o => ['title', 'text', 'lower', 'callout'].includes(o.type) && !o.hidden))
    if (o.end - o.start < Math.max(1, (o.text + (o.sub || '')).length / 22))
      out.push(
        `${o.type === 'title' ? 'Title' : 'Text'} ${o.id} is too short to read (${(o.end - o.start).toFixed(1)} s).`,
      );
  for (const id of new Set([...e.clips, ...e.over].map(x => x.src).filter(x => x && x !== 'scene')))
    try {
      M.source(n, M0[id]);
    } catch (x) {
      out.push(`${id}: ${x.message}`);
    }
  return out;
};
// Extra sounds of a video with a script, mixed with its voice; the voice stays in front
export async function withSounds(n, l, wav, seconds, dir) {
  const media = E.media(n),
    S = l.over
      .filter(o => !o.muted && !o.hidden)
      .filter(o => o.type === 'sound' || (o.type === 'picture' && o.volume !== undefined && media[o.src]?.audio));
  if (!S.length) return null;
  const bus = new Int16Array(Math.round(seconds * RATE) * 2);
  for (const o of S) {
    const len = Math.round((Math.min(o.end, l.duration) - o.start) * RATE);
    if (len > 0 && (o.volume ?? 0) > -60)
      lay(bus, await heardOf(n, o, media[o.src], len), o.start, len, fadesOf(o).a, fadesOf(o).z);
  }
  const a = dir + '/sounds.wav',
    out = dir + '/sound.wav';
  saveStereo(a, bus);
  await ff([
    '-i',
    wav,
    '-i',
    a,
    '-filter_complex',
    `[0:a]${TIDY},loudnorm=I=-15:TP=-2:LRA=9,aresample=${RATE},aformat=channel_layouts=stereo,asplit[v][k];[1:a][k]sidechaincompress=threshold=0.02:ratio=2.5:attack=40:release=500[c];[v][c]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.9:level=false`,
    '-ac',
    '2',
    '-ar',
    String(RATE),
    out,
  ]);
  return out;
}
export async function render(n, progress = () => {}, want = {}) {
  const o = Out.spec(n, want),
    e = { ...E.load(n), fps: o.fps },
    bad = problems(n).filter(p => /no voice yet|empty|missing|deleted|outside|FOOTAGE/.test(p));
  if (bad.length) throw Error(bad.slice(0, 5).join('\n'));
  const V = L.dir(n),
    l = layout(e),
    sizes = sizesOf(e);
  fs.mkdirSync(V + '/output', { recursive: true });
  fs.mkdirSync(V + '/build/film', { recursive: true });
  const wav = await sound(n, e, o.fps),
    music = await tune(n, l, V + '/build/film');
  let main;
  for (const [i, size] of sizes.entries()) {
    const p = (x, t) => progress(((i + x) / sizes.length) * 0.97, sizes.length > 1 ? `${t} (${size})` : t),
      pic = await picture(n, e, size, p, o);
    p(0.92, 'Adding sound');
    const out = `${V}/output/${Out.fileName(o, i > 0)}`,
      tmp = `${V}/build/film/${size}-final.mp4`;
    main ??= out;
    await master({
      picture: pic,
      sound: wav,
      seconds: l.duration,
      music,
      level: L.settings(n).music?.level ?? -14,
      out: tmp,
      quiet: true,
    });
    fs.renameSync(tmp, out);
  }
  if (sizes.length < 2 && o.main) fs.rmSync(V + '/output/final-tall.mp4', { force: true });
  const cap = captions(n, e),
    ch = chapters(e);
  for (const [f, t] of [
    ['captions.srt', cap],
    ['chapters.txt', ch],
  ])
    if (t) fs.writeFileSync(`${V}/output/${f}`, t);
    else fs.rmSync(`${V}/output/${f}`, { force: true });
  const keep = Date.now() - 7 * 864e5;
  for (const f of fs.readdirSync(V + '/build/film')) {
    const x = `${V}/build/film/${f}`;
    if (/^(x-|b-|f-|[0-9a-f]{16}\.mp4)/.test(f) && fs.statSync(x).atimeMs < keep) fs.rmSync(x);
  }
  progress(1, 'Done');
  return main;
}
// Single pictures of the timeline, exactly as they will be in the video
// Undo can bring back what lay on the timeline, but not a file that was deleted
export function whole(n) {
  const m = E.media(n),
    e = E.load(n);
  for (const x of new Set([...e.clips, ...e.over].map(x => x.src).filter(x => x && x !== 'scene')))
    if (!m[x]) throw Error(`${x}: This file was deleted from the project. Take it off the timeline, or add it again.`);
}
export async function stills(n, times, size) {
  whole(n);
  const e = E.load(n),
    l = layout(e),
    media = E.media(n),
    S = size || sizesOf(e)[0],
    dir = `${L.dir(n)}/build/frames`,
    film = `${L.dir(n)}/build/film`;
  if (!l.clips.length) throw Error('The timeline is empty.');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir))
    if (Date.now() - fs.statSync(`${dir}/${f}`).mtimeMs > 36e5) fs.rmSync(`${dir}/${f}`);
  fs.mkdirSync(film, { recursive: true });
  const png = await titles(n, e, l, S, film);
  return pool(times, 3, async t0 => {
    const t = Math.min(Math.max(0, t0), l.duration - 1 / (e.fps || 30)),
      { clip: c, source } = at(l, t),
      m = media[c.src],
      p = placed(n, l, media, png, S, t, { fps: e.fps || 30, size: 1080 }, film, e.base?.video),
      f = `${dir}/${t.toFixed(2).padStart(7, '0')}.jpg`;
    await ff([
      ...(m.kind === 'image' ? [] : ['-ss', Math.min(source, Math.max(0, m.duration - 0.1)).toFixed(3)]),
      '-i',
      M.source(n, m),
      ...p.inputs,
      '-filter_complex',
      [
        `[0:v]${pre(m)}${framed(c, m, SIZES[S])},setpts=0,format=yuv420p[base]`,
        ...p.chain,
        `[${p.last}]scale=in_color_matrix=bt709:in_range=tv:out_color_matrix=bt601:out_range=pc,format=yuvj420p[out]`,
      ].join(';'),
      '-map',
      '[out]',
      '-frames:v',
      '1',
      '-q:v',
      '3',
      f,
    ]);
    return f;
  });
}
