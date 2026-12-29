// @ts-check
// Where everything is on a footage timeline. Used by the studio page and by rendering, so both agree.
export const FPS = 30,
  SIZES = { wide: [1920, 1080], tall: [1080, 1920] };
export const sizesOf = e => (e.format === 'both' ? ['wide', 'tall'] : [e.format === 'tall' ? 'tall' : 'wide']);
// The real size in pixels. Positions are always worked out for 1080p and then scaled.
export const dims = (shape, size = 1080) => {
  const long = Math.round((size * 8) / 9) * 2;
  return shape === 'tall' ? [size, long] : [long, size];
};
export const lengthOf = (c, fps = FPS) => Math.max(1 / fps, Math.round(((c.out - c.in) / (c.speed || 1)) * fps) / fps);
export function layout(e) {
  let t = 0;
  const fps = e.fps || FPS,
    frame = t => Math.round(t * fps) / fps,
    lengthOf0 = c => lengthOf(c, fps);
  const clips = e.clips.map((c, i) => {
    const len = lengthOf0(c),
      before = i ? lengthOf0(e.clips[i - 1]) : 0,
      fade = i ? frame(Math.max(0, Math.min(c.fade || 0, len / 2, before / 2))) : 0,
      start = frame(t - fade);
    t = start + len;
    return { ...c, index: i, start, end: t, length: len, fade };
  });
  const T = e.tracks || [],
    by = new Map(clips.map(c => [c.id, c])),
    over = e.over
      .map(o => {
        const c = by.get(o.clip),
          start = o.whole ? 0 : frame(Math.max(0, (c ? c.start : 0) + (o.offset || 0))),
          k = T.findIndex(t => t.id === o.track),
          r = T[k];
        return {
          ...o,
          start,
          end: o.whole ? frame(t) : frame(start + (o.dur || 0)),
          until: o.whole ? frame(t) : Math.min(frame(t), frame(start + (o.dur || 0))),
          z: k < 0 ? 1e3 : T.length - k,
          ...(r?.hidden ? { hidden: true } : {}),
          ...(r?.muted ? { muted: true } : {}),
        };
      })
      .sort((a, b) => a.start - b.start);
  const k = T.findIndex(t => t.id === MAIN);
  return { clips, over, duration: frame(t), main: k < 0 ? 0 : T.length - k };
}
// The main row: scenes, or the joined clips. Its place among the tracks decides what covers it and what lies behind it.
export const MAIN = 'main';
// Where the main row is seen at a time, as parts of the frame: the row's own values for scenes, those of the clip for footage
const WINDOW = ['scale', 'atX', 'atY', 'opacity'];
export function windowOf(c, row, m, [W, H]) {
  const v = Object.fromEntries(WINDOW.map(k => [k, c[k] ?? row?.[k]])),
    s = v.scale ?? 1,
    w = even(W * s),
    h = even(H * s),
    // "Show everything" leaves room at the sides, and that room is open for what lies behind
    b = c.fit === 'fit' && m ? box(c, m, [W, H]) : { left: 0, top: 0, w: W, h: H },
    cl = Math.max(0, b.left),
    ct = Math.max(0, b.top);
  return {
    w,
    h,
    left: s >= 0.999 ? 0 : Math.round(((W - w) * (v.atX ?? 0.5)) / 2) * 2,
    top: s >= 0.999 ? 0 : Math.round(((H - h) * (v.atY ?? 0.5)) / 2) * 2,
    opacity: v.opacity ?? 1,
    crop: { left: cl, top: ct, w: Math.min(W, b.w), h: Math.min(H, b.h) },
    plain: s >= 0.999 && (v.opacity ?? 1) >= 1,
  };
}
// Timeline time -> the clip there and the second in its source. During a crossfade the newer clip wins.
export function at(l, t) {
  let c = null;
  for (const x of l.clips) if (t >= x.start - 1e-6) c = x;
  return c && { clip: c, source: c.in + Math.min(c.length, Math.max(0, t - c.start)) * (c.speed || 1) };
}
// How many small pictures show a video on its track
export const stripCount = seconds => Math.max(1, Math.min(100, Math.ceil(seconds / 1.5)));
export const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const HEARD = ['voice', 'sound', 'music'];
// How loud something is `k` seconds after its start: 0 to 1, for what fades in and out
// Sounds without their own fades get short ones, so that they do not click. What lasts longer than the video fades out with it.
export const fadesOf = o => {
  const soft = o.type === 'sound' || o.type === 'picture';
  return { a: o.fadeIn ?? (soft ? 0.05 : 0), z: o.fadeOut ?? (soft ? 0.3 : 0) };
};
export const fadeAt = (o, k) => {
  const { a, z } = fadesOf(o);
  return Math.max(0, Math.min(1, a ? k / a : 1, z ? ((o.until ?? o.end) - o.start - k) / z : 1));
};
// What is drawn, the lowest track first
export const stacked = over =>
  [...over].filter(o => !o.hidden && !HEARD.includes(o.type)).sort((a, b) => a.z - b.z || a.start - b.start);
// How something comes and goes, `k` seconds after its start: the same numbers are used in the page and by ffmpeg
export const MOVES = ['none', 'fade', 'left', 'right', 'up', 'down'];
export function moves(o) {
  const d = Math.max(0.01, (o.until ?? o.end) - o.start),
    dflt = o.type === 'picture' || o.type === 'captions' || o.type === 'blur' ? 'none' : 'fade',
    one = (how, time) => ({
      how: MOVES.includes(how) ? how : dflt,
      time: Math.max(0.01, Math.min(+time || 0.35, d / 3)),
    }),
    way = h => ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] })[h] || [0, 0];
  const a = one(o.enter, o.enterTime),
    b = one(o.leave, o.leaveTime);
  return { d, a: { ...a, way: way(a.how) }, b: { ...b, way: way(b.how) } };
}
export function moveAt(o, k, [W, H]) {
  const { d, a, b } = moves(o),
    p = a.how === 'none' ? 1 : Math.max(0, Math.min(1, k / a.time)),
    q = b.how === 'none' ? 1 : Math.max(0, Math.min(1, (d - k) / b.time)),
    x = (1 - p) ** 3,
    y = (1 - q) ** 3;
  return {
    opacity: Math.min(p, q),
    x: W * 0.08 * (a.way[0] * x + b.way[0] * y),
    y: H * 0.08 * (a.way[1] * x + b.way[1] * y),
  };
}
// Text stands out from the picture by a shadow, dark text by a light one
const shadow = (o, wide) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt((COL(o.color) || '#ffffff').slice(i, i + 2), 16)),
    c = 0.3 * r + 0.59 * g + 0.11 * b < 110 ? '255,255,255' : '0,0,0';
  return `text-shadow:0 2px 6px rgba(${c},.55)${wide ? `,0 0 44px rgba(${c},.6)` : ''};`;
};
// Titles look the same in the page and in the video: HTML in a box of the video's size
const esc = s =>
  String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function titleHtml(o, size) {
  o = {
    ...o,
    size: +o.size || 1,
    align: ['left', 'center', 'right'].includes(o.align) ? o.align : '',
    color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '',
  };
  const [w, h] = SIZES[size],
    k = (size === 'tall' ? 0.82 : 1) * (o.size || 1),
    pos = o.pos || 'center',
    m = Math.round(w * 0.07),
    shade = o.shade === false ? '' : shadow(o, true);
  if (
    o.x !== undefined ||
    o.y !== undefined ||
    o.box ||
    o.font ||
    o.rotate ||
    o.width !== undefined ||
    o.opacity !== undefined
  )
    return free(
      o,
      size,
      `<div style="font-size:${Math.round((pos === 'center' ? 124 : 72) * k)}px;font-weight:700;line-height:1.1;letter-spacing:-.02em;text-wrap:balance;white-space:pre-line">${esc(o.text)}</div>${o.sub ? `<div style="font-size:${Math.round((pos === 'center' ? 50 : 40) * k)}px;font-weight:500;line-height:1.35;margin-top:${Math.round(20 * k)}px;white-space:pre-line">${esc(o.sub)}</div>` : ''}`,
      {
        width: 0.86,
        align: o.align || (pos === 'lower' ? 'left' : 'center'),
        y: pos === 'top' ? 0.18 : pos === 'lower' ? 0.82 : 0.5,
        css: shade,
      },
    );
  return `<div data-box style="position:absolute;left:${m}px;width:${w - 2 * m}px;${pos === 'top' ? `top:${Math.round(h * 0.1)}px` : pos === 'lower' ? `bottom:${Math.round(h * (size === 'tall' ? 0.2 : 0.1))}px` : `top:0;height:${h}px;display:flex;flex-direction:column;justify-content:center`};text-align:${o.align || (pos === 'lower' ? 'left' : 'center')};color:${esc(o.color || '#fff')};font-family:Inter,sans-serif;${shade}"><div style="font-size:${Math.round((pos === 'center' ? 124 : 72) * k)}px;font-weight:700;line-height:1.1;letter-spacing:-.02em;text-wrap:balance;white-space:pre-line">${esc(o.text)}</div>${o.sub ? `<div style="font-size:${Math.round((pos === 'center' ? 50 : 40) * k)}px;font-weight:500;line-height:1.35;margin-top:${Math.round(20 * k)}px;text-wrap:balance;white-space:pre-line">${esc(o.sub)}</div>` : ''}</div>`;
}
// Where a source picture lands in the frame, in pixels of the finished video. x and y choose what stays visible.
const even = v => Math.max(2, Math.round(v / 2) * 2);
export function box(c, m, [W, H]) {
  const fit = c.fit || 'fill',
    w = m.width || W,
    h = m.height || H,
    s = (fit === 'fill' ? Math.max(W / w, H / h) : Math.min(W / w, H / h)) * (c.zoom || 1),
    bw = even(w * s),
    bh = even(h * s),
    place = (full, size, p) =>
      size >= full ? -Math.round(((size - full) * p) / 2) * 2 : Math.round((full - size) / 4) * 2;
  return { w: bw, h: bh, left: place(W, bw, c.x ?? 0.5), top: place(H, bh, c.y ?? 0.5) };
}
export function inset(o, m, [W, H]) {
  const f = o.width ?? 1;
  if (f >= 0.999) return { w: W, h: H, left: 0, top: 0, cover: true };
  const w = even(W * f),
    h = even((w * (m.height || 9)) / (m.width || 16));
  return {
    w,
    h,
    left: Math.round(((W - w) * (o.x ?? 0.5)) / 2) * 2,
    top: Math.round(((H - h) * (o.y ?? 0.5)) / 2) * 2,
    cover: false,
  };
}

// A closer look at a part of a picture that lies on a track: how large it is drawn, and how far it is moved, inside its own frame
export function closer(o, b) {
  const z = o.zoom || 1,
    w = even(b.w * z),
    h = even(b.h * z);
  return {
    w,
    h,
    x: Math.round(((w - b.w) * (o.cropX ?? 0.5)) / 2) * 2,
    y: Math.round(((h - b.h) * (o.cropY ?? 0.5)) / 2) * 2,
  };
}

// ---- everything else that is drawn over the picture. x and y are the middle, width and height parts of the frame, all from 0 to 1.
const N = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d),
  COL = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
export const FONTS = { sans: 'Inter,"Inter Variable",sans-serif', hand: 'Hand,cursive', mono: 'JB,monospace' };
export const DRAWN = ['title', 'text', 'lower', 'callout', 'shape', 'highlight', 'background'];
export const LINES = o => o.type === 'shape' && (o.shape === 'line' || o.shape === 'arrow');
function free(
  o,
  size,
  inner,
  /** @type {{width?: number, height?: number, align?: string, y?: number, css?: string, box?: boolean}} */ {
    width,
    height,
    align = 'center',
    y = 0.5,
    css = '',
    box = true,
  } = {},
) {
  const [w, h] = SIZES[size],
    fw = N(o.width, width);
  return `<div data-box style="position:absolute;box-sizing:border-box;left:${Math.round(w * N(o.x, 0.5))}px;top:${Math.round(h * N(o.y, y))}px;${fw ? `width:${['text', 'callout', 'title', 'lower'].includes(o.type) && o.width === undefined ? 'max-content;max-width:' + Math.round(w * fw) : Math.round(w * fw)}px;` : ''}${height ? `height:${Math.round(h * N(o.height, height))}px;` : ''}transform:translate(-50%,-50%) rotate(${N(o.rotate, 0)}deg);opacity:${N(o.opacity, 1)};text-align:${['left', 'center', 'right'].includes(o.align) ? o.align : align};color:${COL(o.color, '#ffffff')};font-family:${esc(FONTS[o.font] || FONTS.sans).replaceAll('&quot;', "'")};${box && COL(o.box) ? `background:${o.box};padding:.35em .6em;border-radius:18px;` : ''}${css}">${inner}</div>`;
}
export function drawHtml(o, size) {
  const [w, h] = SIZES[size],
    k = N(o.size, 1);
  switch (o.type) {
    case 'title':
      return titleHtml(o, size);
    case 'text':
      return free(
        o,
        size,
        `<div style="font-size:${Math.round(60 * k)}px;font-weight:${o.bold === false ? 450 : 700};line-height:1.25;white-space:pre-line;${COL(o.outline) ? `-webkit-text-stroke:${Math.max(2, Math.round(5 * k))}px ${o.outline};paint-order:stroke fill;` : ''}">${esc(o.text)}</div>`,
        { width: 0.8, css: COL(o.box) || COL(o.outline) ? '' : shadow(o) },
      );
    case 'lower':
      return free(
        o,
        size,
        `<div style="border-left:${Math.round(12 * k)}px solid ${COL(o.accent, '#f0c36a')};background:${COL(o.box, '#12161f')};padding:${Math.round(20 * k)}px ${Math.round(34 * k)}px;border-radius:0 14px 14px 0"><div style="font-size:${Math.round(50 * k)}px;font-weight:700;line-height:1.2;white-space:pre-line">${esc(o.text)}</div>${o.sub ? `<div style="font-size:${Math.round(32 * k)}px;font-weight:500;line-height:1.35;opacity:.8;white-space:pre-line">${esc(o.sub)}</div>` : ''}</div>`,
        {
          width: size === 'tall' ? 0.7 : 0.4,
          align: 'left',
          y: 0.84,
          box: false,
          css: o.x === undefined ? `left:${Math.round(w * (size === 'tall' ? 0.42 : 0.26))}px;` : '',
        },
      );
    case 'callout': {
      const x = w * N(o.x, 0.5),
        y = h * N(o.y, 0.35),
        tx = w * N(o.toX, 0.5),
        ty = h * N(o.toY, 0.65),
        c = COL(o.box, '#f0c36a');
      return (
        `<svg width="${w}" height="${h}" style="position:absolute;inset:0;opacity:${N(o.opacity, 1)}"><line x1="${x}" y1="${y}" x2="${tx}" y2="${ty}" stroke="${c}" stroke-width="6"/><circle cx="${tx}" cy="${ty}" r="14" fill="${c}"/></svg>` +
        free(
          { ...o, color: COL(o.color, '#12161f'), box: c, y: N(o.y, 0.35) },
          size,
          `<div style="font-size:${Math.round(44 * k)}px;font-weight:650;line-height:1.25;white-space:pre-line">${esc(o.text)}</div>`,
          { width: 0.3 },
        )
      );
    }
    case 'shape': {
      const c = COL(o.color, '#f0c36a'),
        s = N(o.stroke, 8);
      if (LINES(o)) {
        const x = w * N(o.x, 0.3),
          y = h * N(o.y, 0.5),
          X = w * N(o.toX, 0.7),
          Y = h * N(o.toY, 0.5),
          a = Math.atan2(Y - y, X - x),
          L = s * 3.2 + 14,
          q = o.shape === 'arrow',
          p = (r, z) => `${(X - L * Math.cos(a + r) * z).toFixed(1)},${(Y - L * Math.sin(a + r) * z).toFixed(1)}`,
          ex = q ? X - L * 0.7 * Math.cos(a) : X,
          ey = q ? Y - L * 0.7 * Math.sin(a) : Y;
        return `<svg width="${w}" height="${h}" style="position:absolute;inset:0;opacity:${N(o.opacity, 1)}"><line x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="${s}" stroke-linecap="round"/>${q ? `<polygon points="${X},${Y} ${p(0.45, 1.1)} ${p(-0.45, 1.1)}" fill="${c}"/>` : ''}</svg>`;
      }
      return free(o, size, '', {
        width: 0.3,
        height: 0.3,
        box: false,
        css: `border:${s}px solid ${c};${COL(o.fill) ? `background:${o.fill};` : ''}border-radius:${o.shape === 'circle' ? '50%' : N(o.radius, 12) + 'px'};`,
      });
    }
    case 'highlight':
      return free({ ...o, opacity: 1 }, size, '', {
        width: 0.4,
        height: 0.3,
        box: false,
        css: `border-radius:${o.shape === 'circle' ? '50%' : N(o.radius, 12) + 'px'};box-shadow:0 0 0 4000px rgba(0,0,0,${N(o.dim, 0.65)});`,
      });
    case 'background':
      return `<div style="position:absolute;inset:0;opacity:${N(o.opacity, 1)};background:${COL(o.color2) ? `linear-gradient(135deg,${COL(o.color, '#12161f')},${o.color2})` : COL(o.color, '#12161f')}"></div>`;
    default:
      return '';
  }
}
export const captionHtml = (o, text, size) => {
  const k = N(o.size, 1) * (size === 'tall' ? 1.1 : 1);
  return free(
    { ...o, type: 'captions', box: undefined },
    size,
    `<span style="display:inline-block;font-size:${Math.round(44 * k)}px;font-weight:600;line-height:1.35;white-space:pre-line;padding:.18em .5em;border-radius:12px;${o.shade === false ? shadow(o) : `background:${COL(o.box, '#000000')}cc`}">${esc(text)}</span>`,
    { width: 0.9, y: size === 'tall' ? 0.78 : 0.9 },
  );
};
// A box in the frame that is blurred, in pixels
export function blurBox(o, [W, H]) {
  const w = even(Math.min(W, W * N(o.width, 0.3))),
    h = even(Math.min(H, H * N(o.height, 0.3)));
  return {
    w,
    h,
    left: Math.max(0, Math.min(W - w, Math.round((W * N(o.x, 0.5) - w / 2) / 2) * 2)),
    top: Math.max(0, Math.min(H - h, Math.round((H * N(o.y, 0.5) - h / 2) / 2) * 2)),
    blur: N(o.amount, 24),
  };
}
