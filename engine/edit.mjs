// @ts-check
// The timeline of a footage video, edit.json, and every operation on it. The studio's buttons and the AI both come through apply().
import fs from 'fs';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import { layout, lengthOf, at as findAt, clock, MOVES, FONTS } from './layout.mjs';
// A video with a script has the same timeline: its scenes are the clips and stay as the script says; what lies over them is in layers.json.
const film = n => L.kind(n) === 'footage',
  file = n => L.dir(n) + (film(n) ? '/edit.json' : '/layers.json'),
  past = n => L.dir(n) + (film(n) ? '/edit-history.json' : '/layers-history.json'),
  list = n => L.dir(n) + '/media.json';
// ---- tracks: everything over the clips lies on a track, the first one on top. "visual" tracks hold what is seen, "sound" tracks what is heard.
export const kindOf = type => (['voice', 'sound'].includes(type) ? 'sound' : 'visual');
const HOME = {
    title: 't1',
    text: 't1',
    lower: 't1',
    callout: 't1',
    shape: 't1',
    highlight: 't1',
    blur: 't1',
    captions: 't1',
    picture: 't2',
    background: 't2',
    voice: 't3',
    sound: 't4',
  },
  TRACK = /^t\d{1,6}$/;
const NAMES = {
  title: 'Titles',
  text: 'Text',
  lower: 'Titles',
  callout: 'Callouts',
  shape: 'Shapes',
  highlight: 'Highlights',
  blur: 'Blur',
  captions: 'Captions',
  picture: 'Pictures',
  background: 'Background',
  voice: 'Voice-over',
  sound: 'Sounds',
};
const starters = voice => [
  { id: 't1', kind: 'visual', name: 'Titles' },
  { id: 't2', kind: 'visual', name: 'Pictures' },
  ...(voice ? [{ id: 't3', kind: 'sound', name: 'Voice-over' }] : []),
  { id: 't4', kind: 'sound', name: 'Sounds' },
];
const cleanTracks = l => {
  const seen = new Set();
  return l
    .filter(t => t && TRACK.test(t.id) && ['visual', 'sound'].includes(t.kind) && !seen.has(t.id) && seen.add(t.id))
    .slice(0, 60)
    .map(t => ({
      id: t.id,
      kind: t.kind,
      name: good(v => text(v, 60, 'name'), t.name) || 'Track',
      ...Object.fromEntries(['hidden', 'muted', 'locked'].filter(k => t[k] === true).map(k => [k, true])),
    }));
};
const BASE = { video: ['muted', 'locked'], voice: ['muted'], music: ['muted'] },
  cleanBase = b =>
    Object.fromEntries(
      Object.entries(BASE)
        .map(([k, f]) => [k, Object.fromEntries(f.filter(x => b?.[k]?.[x] === true).map(x => [x, true]))])
        .filter(([, v]) => Object.keys(v).length),
    );
function newTrack(e, kind, name, index) {
  let k = 5;
  for (const t of e.tracks) k = Math.max(k, +t.id.slice(1) + 1);
  const t = { id: 't' + k, kind, name };
  e.tracks.splice(index ?? (kind === 'visual' ? 0 : e.tracks.length), 0, t);
  return t;
}
// A track for something new: its usual one, then one with the same things or none, and a new one when all are taken at that time
function autoTrack(e, o) {
  const l = layout(e),
    me = layout({ ...e, over: [o] }).over[0],
    on = t => l.over.filter(x => x.track === t.id && x.id !== o.id),
    room = t => on(t).every(x => x.end <= me.start + 0.001 || x.start >= me.end - 0.001),
    T = e.tracks.filter(t => t.kind === kindOf(o.type) && !t.locked && !t.hidden),
    home = T.find(t => t.id === HOME[o.type]);
  const t = [
    home,
    ...T.filter(t => on(t).some(x => x.type === o.type)),
    ...T.filter(t => !on(t).length && !Object.values(HOME).includes(t.id)),
  ].find(t => t && room(t));
  if (t) return t.id;
  const base = NAMES[o.type],
    used = new Set(e.tracks.map(t => t.name));
  let name = base;
  for (let k = 2; used.has(name); k++) name = `${base} ${k}`;
  const last = e.tracks.findLastIndex(t => t.kind === 'visual');
  return newTrack(e, kindOf(o.type), name, o.type === 'background' ? last + 1 : undefined).id;
}
export const EMPTY = { version: 1, format: 'wide', clips: [], over: [] };
const fpsOf = n => +L.settings(n).fps || 30;
// Project files can come from elsewhere or be written by an AI. What is read from them ends up in commands and in the page, so every value has to follow the same rules as an operation.
const good = (f, v) => {
    try {
      return f(v);
    } catch {}
  },
  ID = /^[a-z]\d{1,9}$/,
  NAME = /^[a-z0-9-]{1,60}$/,
  sec = v => num(v, -60, 1e6, 'time');
/** @returns {any} */
const keepOnly = (o, rules) => {
  const r = {};
  for (const [k, f] of Object.entries(rules))
    if (o[k] !== undefined && o[k] !== null) {
      const v = good(f, o[k]);
      if (v !== undefined) r[k] = v;
    }
  return r;
};
export function tidy(e, voice = true) {
  const src = v => pick(NAME.test(v), [true], 'src') && v,
    list = l => (Array.isArray(l) ? l : []).filter(o => o && typeof o === 'object' && ID.test(o.id)),
    ref = v => pick(ID.test(v), [true], 'clip') && v;
  const clips = list(e.clips)
    .map(c => /** @type {any} */ ({ id: c.id, ...keepOnly(c, { src, in: sec, out: sec, ...CLIP }) }))
    .filter(c => c.src && c.out > c.in);
  const over = list(e.over)
    .filter(o => Object.hasOwn(OVER, o.type))
    .map(o => ({
      id: o.id,
      type: o.type,
      ...keepOnly(o, {
        src,
        clip: ref,
        offset: v => num(v, -60, 1e6, 'offset'),
        dur: v => num(v, 0, 36000, 'dur'),
        track: v => pick(TRACK.test(v), [true], 'track') && v,
        scene: v => text(v, 500, 'scene'),
        ...OVER[o.type],
        ...(o.type === 'voice'
          ? {
              file: v => pick(/^audio\/over\/[\w-]+\.wav$/.test(v), [true], 'file') && v,
              kind: v => pick(v, ['mic', 'upload', 'voice'], 'kind'),
            }
          : {}),
      }),
    }))
    .filter(
      o =>
        o.dur !== undefined &&
        (!['picture', 'sound'].includes(o.type) || o.src) &&
        (!['title', 'voice', 'text', 'lower', 'callout'].includes(o.type) || o.text),
    );
  // Projects from before there were tracks get the usual ones
  const r = {
      clips,
      over,
      tracks: Array.isArray(e.tracks) ? cleanTracks(e.tracks) : starters(voice || over.some(o => o.type === 'voice')),
      base: cleanBase(e.base),
    },
    ok = new Map(r.tracks.map(t => [t.id, t.kind]));
  for (const o of over)
    if (ok.get(o.track) !== kindOf(o.type)) {
      delete o.track;
      const usual =
        r.tracks.find(t => t.id === HOME[o.type] && t.kind === kindOf(o.type)) ||
        r.tracks.find(t => t.kind === kindOf(o.type));
      o.track = clips.length || !usual ? autoTrack(r, o) : usual.id;
    } // scenes are not known here
  return {
    version: Math.max(1, Math.floor(+e.version) || 1),
    format: ['wide', 'tall', 'both'].includes(e.format) ? e.format : 'wide',
    ...r,
  };
}
export const tidyMedia = x =>
  Object.fromEntries(
    Object.entries(x && typeof x === 'object' ? x : {})
      .filter(
        ([k, m]) => NAME.test(k) && m && typeof m.file === 'string' && ['video', 'image', 'audio'].includes(m.kind),
      )
      .map(([k, m]) => {
        m = { ...m };
        for (const f of ['width', 'height', 'duration', 'fps'])
          if (m[f] !== undefined && !(typeof m[f] === 'number' && Number.isFinite(m[f]) && m[f] >= 0 && m[f] < 1e7))
            delete m[f];
        return [k, m];
      }),
  );
const bare = t => String(t).replace(/^\d+\.\s*/, ''),
  rejoin = (clips, over) =>
    clips.length
      ? over.map(o => {
          const mine = clips.find(c => c.id === o.clip),
            same = c => o.scene && bare(c.title) === bare(o.scene);
          return { ...o, clip: (mine && same(mine) ? mine : clips.find(same) || mine || clips.at(-1)).id };
        })
      : [];
export function load(n) {
  const e = tidy(C.readJson(file(n), {}), film(n));
  if (film(n)) return { ...e, fps: fpsOf(n) };
  const T = L.timings(n),
    clips = T.map((s, i) => ({ id: 's' + (i + 1), src: 'scene', title: s.title, in: 0, out: s.duration }));
  // Things stay with their scene when scenes are added, moved or renumbered
  const over = rejoin(clips, e.over);
  return { version: e.version, format: 'wide', fps: fpsOf(n), clips, over, tracks: e.tracks, base: e.base };
}
const store = (n, e) => {
  const { fps, ...x } = e;
  return film(n)
    ? x
    : {
        version: e.version,
        tracks: e.tracks,
        base: e.base,
        over: e.over.map(o => ({ ...o, scene: e.clips.find(c => c.id === o.clip)?.title })),
      };
};
const back = (n, x) => {
  if (film(n)) return x;
  const e = load(n);
  return { ...e, over: rejoin(e.clips, x.over), tracks: x.tracks, base: x.base };
};
export const media = n => tidyMedia(C.readJson(list(n), {}));
export const HELP = `Operations, as one JSON object or an array of them. They are applied together or not at all, and undone together.
<media> is the name of a file on the timeline: the "id" from files.list, for example beach for beach.mp4. Times are in seconds. "in" and "out" are places in the source; "time" is a place on the timeline.
  {"op":"add","src":"<media>","in":2,"out":6}       a clip at the end; or with "index":0, "before":"c3", "after":"c3"
  {"op":"set","id":"c1", ...}                       change a clip or anything placed over it (null puts a value back):
      clip: in, out, speed (0.25 to 8), volume (dB; -60 = silent), fade (crossfade from the clip before, seconds),
            fit (fill, fit, blur), x and y (what stays visible, 0 to 1), zoom (1 to 4), stabilize (true), motion (photos: in, out, none)
  {"op":"split","id":"c1","time":12.5}              or "source": a second in the source
  {"op":"cut","id":"c1","from":3,"to":4.5}          remove this part of the source from the clip
  {"op":"move","id":"c4","index":0}                 or "before" / "after"
  {"op":"remove","id":"c2"}                         what was placed over the clip goes with it
Placed over the clips. Each needs "time", or "clip" and "offset" (it then follows its clip); "dur" in seconds; "track" if it should lie on a certain one:
  {"op":"title","text":"..","sub":".."}        pos (center, lower, top), size (0.4 to 2), chapter (a name for YouTube)
  {"op":"text","text":".."}                    free text: size (0.3 to 5), bold (true, false), outline (color)
  {"op":"lower","text":"name","sub":"role"}    a name plate at the bottom: accent, box (colors), size
  {"op":"callout","text":".."}                 a note at x, y with a line to the point toX, toY: box, size
  {"op":"shape","shape":"rect"}                rect, circle, line or arrow: color, fill, stroke (width), radius; line and arrow go from x, y to toX, toY
  {"op":"highlight"}                           everything outside the box gets darker: shape (rect, circle), dim (0 to 1)
  {"op":"blur"}                                hides a part of the picture, such as a password: amount (4 to 80)
  {"op":"background","color":"#12161f"}        covers the whole picture: color2 for a gradient
  {"op":"captions"}                            what is said, written into the picture for the whole video, or give "time" and "dur": size, box, shade
  {"op":"picture","src":"<media>"}             a photo or a muted clip: width (0 to 1), in, volume. Here x and y are the place in the free room: 0 and 1 touch the edges
  {"op":"voice","text":".."}                   voice-over, only for footage; record it in the studio or generate it with "speak"
  {"op":"sound","src":"<media>"}               in, volume
      all that is seen: x and y (the middle, 0 to 1), width and height, opacity (0 to 1), rotate (degrees),
      enter and leave (none, fade, left, right, up, down), enterTime and leaveTime (seconds)
      all with text: size 1 is the usual one; white if no color is given, so choose a dark one over a light picture;
      color, box (color behind the text), font (sans, hand, mono), align (left, center, right)
  {"op":"duplicate","id":"o3","time":9}             a copy right after it, or at "time"
  {"op":"trim","id":"o3","side":"start","time":5}   cut it off at this place of the timeline; side: start or end. Also for clips
  {"op":"split","id":"o3","time":6}                 for everything placed too
Tracks: the first one lies on top. "visual" tracks hold what is seen, "sound" tracks what is heard.
  {"op":"track-add","kind":"visual","name":"Notes"}            "index" 0 is the top
  {"op":"track-set","id":"t2","name":"..","hidden":true}       name, hidden, muted, locked, index. "video", "voice" and "music" can be muted
  {"op":"track-remove","id":"t5"}                              with everything on it
  {"op":"set","id":"o3","track":"t2"}                          move to a track, or to "new"
  {"op":"format","value":"wide"}                    wide, tall or both
  {"op":"undo"}  {"op":"redo"}`;
const num = (v, a, b, what) => {
  v = +v;
  if (!Number.isFinite(v) || v < a || v > b) throw Error(`${what} must be a number from ${a} to ${b}.`);
  return Math.round(v * 1000) / 1000;
};
const pick = (v, x, what) => {
  if (!x.includes(v)) throw Error(`${what} must be one of: ${x.join(', ')}.`);
  return v;
};
const text = (v, max, what) => {
  v = String(v ?? '').trim();
  if (v.length > max) throw Error(`${what} is too long.`);
  return v;
};
const CLIP = {
  speed: v => num(v, 0.25, 8, 'speed'),
  volume: v => num(v, -60, 20, 'volume'),
  fade: v => num(v, 0, 5, 'fade'),
  fit: v => pick(v, ['fill', 'fit', 'blur'], 'fit'),
  x: v => num(v, 0, 1, 'x'),
  y: v => num(v, 0, 1, 'y'),
  zoom: v => num(v, 1, 4, 'zoom'),
  stabilize: v => !!v,
  motion: v => pick(v, ['none', 'in', 'out'], 'motion'),
};
const OVER = {
  title: {
    text: v => {
      v = text(v, 300, 'The title');
      if (!v) throw Error('The title is empty.');
      return v;
    },
    sub: v => text(v, 400, 'The second line'),
    pos: v => pick(v, ['center', 'lower', 'top'], 'pos'),
    align: v => pick(v, ['left', 'center', 'right'], 'align'),
    size: v => num(v, 0.4, 2, 'size'),
    color: v => {
      if (!/^#[0-9a-f]{6}$/i.test(v)) throw Error('color looks like #ffcc00.');
      return v;
    },
    shade: v => !!v,
    chapter: v => text(v, 90, 'The chapter'),
  },
  picture: {
    width: v => num(v, 0.05, 1, 'width'),
    in: v => num(v, 0, 1e5, 'in'),
    volume: v => num(v, -60, 20, 'volume'),
  },
  voice: {
    text: v => text(v, 2000, 'The text'),
    in: v => num(v, 0, 1e5, 'in'),
    volume: v => num(v, -30, 20, 'volume'),
  },
  sound: { in: v => num(v, 0, 1e5, 'in'), volume: v => num(v, -60, 20, 'volume') },
};
const hex = what => v => {
    if (!/^#[0-9a-f]{6}$/i.test(v)) throw Error(`${what} looks like #ffcc00.`);
    return v;
  },
  say = v => {
    v = text(v, 600, 'The text');
    if (!v) throw Error('The text is empty.');
    return v;
  },
  part = what => v => num(v, 0.01, 1, what);
const SEEN = {
  x: v => num(v, -0.5, 1.5, 'x'),
  y: v => num(v, -0.5, 1.5, 'y'),
  opacity: v => num(v, 0, 1, 'opacity'),
  rotate: v => num(v, -360, 360, 'rotate'),
  enter: v => pick(v, MOVES, 'enter'),
  leave: v => pick(v, MOVES, 'leave'),
  enterTime: v => num(v, 0.05, 10, 'enterTime'),
  leaveTime: v => num(v, 0.05, 10, 'leaveTime'),
};
const WORDS = {
    color: hex('color'),
    box: hex('box'),
    font: v => pick(v, Object.keys(FONTS), 'font'),
    align: v => pick(v, ['left', 'center', 'right'], 'align'),
    width: part('width'),
    size: v => num(v, 0.3, 5, 'size'),
  },
  AREA = { width: part('width'), height: part('height'), radius: v => num(v, 0, 540, 'radius') },
  TO = { toX: v => num(v, -0.5, 1.5, 'toX'), toY: v => num(v, -0.5, 1.5, 'toY') };
Object.assign(OVER.title, SEEN, { font: WORDS.font, box: WORDS.box, width: WORDS.width });
Object.assign(OVER.picture, SEEN, { x: v => num(v, 0, 1, 'x'), y: v => num(v, 0, 1, 'y') });
Object.assign(OVER, {
  text: { text: say, ...SEEN, ...WORDS, bold: v => !!v, outline: hex('outline') },
  lower: { text: say, sub: v => text(v, 400, 'The second line'), ...SEEN, ...WORDS, accent: hex('accent') },
  callout: { text: say, ...SEEN, ...WORDS, ...TO },
  shape: {
    shape: v => pick(v, ['rect', 'circle', 'line', 'arrow'], 'shape'),
    ...SEEN,
    ...AREA,
    ...TO,
    color: hex('color'),
    fill: hex('fill'),
    stroke: v => num(v, 0, 80, 'stroke'),
  },
  highlight: { shape: v => pick(v, ['rect', 'circle'], 'shape'), ...SEEN, ...AREA, dim: v => num(v, 0, 1, 'dim') },
  blur: { x: SEEN.x, y: SEEN.y, width: AREA.width, height: AREA.height, amount: v => num(v, 4, 80, 'amount') },
  background: {
    color: hex('color'),
    color2: hex('color2'),
    opacity: SEEN.opacity,
    enter: SEEN.enter,
    leave: SEEN.leave,
    enterTime: SEEN.enterTime,
    leaveTime: SEEN.leaveTime,
  },
  captions: {
    x: SEEN.x,
    y: SEEN.y,
    width: WORDS.width,
    size: WORDS.size,
    color: WORDS.color,
    box: WORDS.box,
    font: WORDS.font,
    shade: v => !!v,
    opacity: SEEN.opacity,
    whole: v => !!v,
  },
});
delete OVER.highlight.opacity;
const newId = (e, p) => {
  let k = 1;
  const used = new Set([...e.clips, ...e.over].map(x => x.id));
  for (const x of used) {
    const m = /^[a-z](\d+)$/.exec(x);
    if (m) k = Math.max(k, +m[1] + 1);
  }
  return p + k;
};
function span(m, a, b, id) {
  a = num(a, 0, 1e6, 'in');
  b = num(b, 0, 1e6, 'out');
  if (m.kind !== 'image') {
    if (a >= m.duration) throw Error(`"${id}" is only ${m.duration.toFixed(1)} s long.`);
    b = Math.min(b, Math.floor(m.duration * 1000) / 1000);
  }
  if (b - a < 0.1) throw Error('A clip must be at least 0.1 s long.');
  return [a, b];
}
const SCENES =
  'The scenes follow the script: change SCRIPT.md and scenes.js instead. Titles, pictures and sounds can be placed over them.';
function change(e, M, q, scripted) {
  const isClip = e.clips.some(c => c.id === q.id);
  if (
    scripted &&
    (['add', 'cut', 'move', 'format'].includes(q.op) ||
      (q.op === 'split' && q.id === undefined) ||
      (isClip && !q.op.startsWith('track-')))
  )
    throw Error(SCENES);
  if (q.op === undefined) throw Error('Give an operation.\n' + HELP);
  if (scripted && q.op === 'voice') throw Error('What is said belongs in SCRIPT.md.');
  const clipAt = id => {
      const i = e.clips.findIndex(c => c.id === id);
      if (i < 0) throw Error(`There is no clip "${id}". Clips: ${e.clips.map(c => c.id).join(', ') || 'none'}.`);
      return i;
    },
    get = id => {
      const m = M[id];
      if (!m)
        throw Error(`There is no media "${id}". Media: ${Object.keys(M).join(', ') || 'none yet, add some first'}.`);
      return m;
    };
  const spot = () => {
    if (q.before !== undefined) return clipAt(q.before);
    if (q.after !== undefined) return clipAt(q.after) + 1;
    if (q.index !== undefined) return Math.max(0, Math.min(e.clips.length, num(q.index, -1e4, 1e4, 'index')));
    return e.clips.length;
  };
  const props = (o, rules) => {
    for (const [k, v] of Object.entries(q)) {
      if (
        ['op', 'id', 'src', 'time', 'clip', 'offset', 'dur', 'index', 'before', 'after', 'type', 'track'].includes(k) ||
        (k in o && !rules[k] && ['in', 'out'].includes(k))
      )
        continue;
      if (!rules[k]) throw Error(`"${k}" cannot be used here. Possible: ${Object.keys(rules).join(', ')}.`);
      if (v === null) delete o[k];
      else o[k] = rules[k](v);
    }
  };
  const anchor = o => {
    if (q.time !== undefined) {
      const l = layout(e),
        t = num(q.time, 0, 1e6, 'time'),
        f = findAt(l, t);
      if (!f) throw Error('Add a clip first.');
      o.clip = f.clip.id;
      o.offset = Math.round((t - f.clip.start) * 1000) / 1000;
    } else if (q.clip !== undefined || q.offset !== undefined) {
      o.clip = q.clip ?? o.clip;
      clipAt(o.clip);
      o.offset = num(q.offset ?? o.offset ?? 0, -60, 1e5, 'offset');
    } else if (!o.clip) throw Error('Say where: "time", or "clip" and "offset".');
  };
  const shift = (id, by, to) => {
    for (const o of e.over)
      if (o.clip === id && (to === undefined || o.offset >= by - 1e-6)) {
        o.offset = Math.max(0, Math.round((o.offset - by) * 1000) / 1000);
        if (to) o.clip = to;
      }
  };
  const divide = (i, s) => {
    const c = e.clips[i];
    if (s <= c.in + 0.1 || s >= c.out - 0.1)
      throw Error(`The place to split must be inside the clip, from ${c.in} to ${c.out} s of its source.`);
    const b = { ...c, id: newId(e, 'c'), in: s };
    delete b.fade;
    c.out = s;
    e.clips.splice(i + 1, 0, b);
    shift(c.id, lengthOf(c, e.fps), b.id);
    return b;
  };
  const trackOf = id => {
      const t = e.tracks.find(t => t.id === id);
      if (!t)
        throw Error(
          `There is no track "${id}". Tracks: ${e.tracks.map(t => `${t.id} (${t.name})`).join(', ') || 'none'}.`,
        );
      return t;
    },
    open = o => {
      const t = e.tracks.find(t => t.id === o.track);
      if (t?.locked) throw Error(`The track "${t.name}" is locked. Unlock it first.`);
      return o;
    },
    item = id => {
      const o = e.over.find(o => o.id === id);
      if (!o) throw Error(`There is nothing called "${id}" on the timeline.`);
      return open(o);
    };
  const onto = (o, want) => {
    if (want === 'new') {
      const names = new Set(e.tracks.map(t => t.name));
      let name = NAMES[o.type];
      for (let k = 2; names.has(name); k++) name = `${NAMES[o.type]} ${k}`;
      o.track = newTrack(e, kindOf(o.type), name).id;
    } else if (want !== undefined) {
      const t = trackOf(want);
      if (t.kind !== kindOf(o.type))
        throw Error(
          t.kind === 'sound' ? `"${t.name}" is a sound track.` : `"${t.name}" is a track for pictures and text.`,
        );
      if (t.locked) throw Error(`The track "${t.name}" is locked. Unlock it first.`);
      o.track = t.id;
    } else o.track = autoTrack(e, o);
    return o;
  };
  const put = (o, want) => {
      onto(o, want);
      e.over.push(o);
      return o.id;
    },
    r3 = v => Math.round(v * 1000) / 1000,
    placeOf = o => layout(e).over.find(x => x.id === o.id),
    later = (o, by) => {
      if ((o.src && M[o.src]?.kind !== 'image') || (o.type === 'voice' && o.file)) o.in = r3((o.in || 0) + by);
      o.offset = r3((o.offset || 0) + by);
      o.dur = r3(o.dur - by);
    };
  if (
    e.base?.video?.locked &&
    (['add', 'cut', 'move'].includes(q.op) ||
      (['set', 'split', 'trim', 'remove'].includes(q.op) && (isClip || q.id === undefined)))
  )
    throw Error('The video track is locked. Unlock it first.');
  const drop = id => {
    e.clips.splice(clipAt(id), 1);
    e.over = e.over.filter(o => o.clip !== id);
  };
  switch (q.op) {
    case 'add': {
      const m = get(q.src);
      if (m.kind === 'audio') throw Error('Sound has no picture. Use "sound" to place it.');
      const [a, b] = span(m, q.in ?? 0, q.out ?? (m.kind === 'image' ? (q.in ?? 0) + 4 : m.duration), q.src),
        c = { id: newId(e, 'c'), src: q.src, in: a, out: b },
        i = spot();
      props(c, CLIP);
      e.clips.splice(i, 0, c);
      return c.id;
    }
    case 'set': {
      for (const k of ['src', 'index', 'before', 'after'])
        if (k in q)
          throw Error(
            k === 'src'
              ? '"src" cannot be changed. Remove it and add the other one.'
              : `Use "move" to change the order, not "${k}".`,
          );
      const i = e.clips.findIndex(c => c.id === q.id);
      if (i >= 0) {
        const c = e.clips[i],
          was = c.in,
          sp = c.speed || 1;
        if ('in' in q || 'out' in q) [c.in, c.out] = span(get(c.src), q.in ?? c.in, q.out ?? c.out, c.src);
        props(c, CLIP);
        if (c.in !== was) shift(c.id, (c.in - was) / sp);
        return c.id;
      }
      const o = item(q.id);
      const said = o.text;
      props(o, OVER[o.type]);
      if (o.whole && ('time' in q || 'dur' in q)) {
        const x = placeOf(o);
        delete o.whole;
        o.dur = r3(x.end - x.start);
      }
      if ('time' in q || 'clip' in q || 'offset' in q) anchor(o);
      if ('dur' in q && o.type !== 'voice') o.dur = num(q.dur, 0.1, 36000, 'dur');
      if ('track' in q) onto(o, q.track);
      if (o.type === 'voice' && o.text !== said) {
        delete o.file;
        delete o.kind;
        delete o.in;
        o.dur = guess(o.text);
      }
      return o.id;
    }
    case 'trim': {
      const at = num(q.time, 0, 1e6, 'time'),
        side = pick(q.side, ['start', 'end'], 'side'),
        l = layout(e);
      if (isClip) {
        const c = l.clips.find(c => c.id === q.id),
          raw = e.clips[c.index],
          s = r3(c.in + (at - c.start) * (c.speed || 1));
        if (at <= c.start + 0.05 || at >= c.end - 0.05) throw Error('This place is not inside the clip.');
        if (side === 'end') raw.out = s;
        else {
          const by = (s - c.in) / (c.speed || 1);
          raw.in = s;
          shift(c.id, by);
        }
        return c.id;
      }
      const o = item(q.id),
        p = placeOf(o);
      if (at <= p.start + 0.05 || at >= p.end - 0.05) throw Error('This place is not inside it.');
      if (o.whole) {
        delete o.whole;
        o.clip = l.clips[0].id;
        o.offset = 0;
        o.dur = r3(p.end);
      }
      if (side === 'end') o.dur = r3(at - p.start);
      else later(o, at - p.start);
      return o.id;
    }
    case 'duplicate':
    case 'paste': {
      let o;
      if (q.op === 'duplicate') {
        if (isClip) {
          const i = clipAt(q.id),
            c = { ...structuredClone(e.clips[i]), id: newId(e, 'c') };
          delete c.fade;
          e.clips.splice(i + 1, 0, c);
          return c.id;
        }
        o = structuredClone(item(q.id));
        if (o.whole) throw Error('There is already one for the whole video.');
      } else {
        const x = q.item && typeof q.item === 'object' ? { ...q.item, id: 'o1' } : null;
        if (x && !x.type) {
          if (scripted) throw Error(SCENES);
          const [c] = tidy({ clips: [{ ...x, id: 'c1' }] }).clips;
          if (!c) throw Error('This cannot be pasted.');
          get(c.src);
          delete c.fade;
          c.id = newId(e, 'c');
          e.clips.splice(spot(), 0, c);
          return c.id;
        }
        [o] = x ? tidy({ over: [x], tracks: e.tracks }).over : [];
        if (!o || (scripted && o.type === 'voice')) throw Error('This cannot be pasted here.');
        if (o.src) get(o.src);
        delete o.clip;
      }
      const end = q.op === 'duplicate' ? placeOf(o).end : 0,
        want =
          q.track ??
          (e.tracks.some(t => t.id === o.track && !t.locked && t.kind === kindOf(o.type)) ? o.track : undefined);
      o.id = newId(e, 'o');
      delete o.whole;
      const was = q.time;
      q = { ...q, time: was ?? Math.min(end, Math.max(0, layout(e).duration - 0.1)) };
      anchor(o);
      // On its own track when there is room, otherwise on one that is free
      const me = layout({ ...e, over: [o] }).over[0],
        free = layout(e).over.every(x => x.track !== want || x.end <= me.start + 0.001 || x.start >= me.end - 0.001);
      return put(o, q.track ?? (free ? want : undefined));
    }
    case 'track-add': {
      const kind = pick(q.kind ?? 'visual', ['visual', 'sound'], 'kind');
      if (e.tracks.length >= 60) throw Error('These are enough tracks.');
      const n = e.tracks.filter(t => t.kind === kind).length + 1;
      return newTrack(
        e,
        kind,
        text(q.name || `${kind === 'visual' ? 'Video' : 'Sound'} track ${n}`, 60, 'The name'),
        q.index === undefined ? undefined : Math.max(0, Math.min(e.tracks.length, num(q.index, 0, 1e3, 'index'))),
      ).id;
    }
    case 'track-set': {
      const flags = t => {
        for (const k of ['hidden', 'muted', 'locked'])
          if (k in q) {
            if (BASE[q.id] && !BASE[q.id].includes(k)) throw Error(`This track cannot be ${k}.`);
            if (q[k]) t[k] = true;
            else delete t[k];
          }
        return t;
      };
      if (BASE[q.id]) {
        e.base[q.id] = flags(e.base[q.id] || {});
        return null;
      }
      const t = flags(trackOf(q.id));
      if ('name' in q) {
        t.name = text(q.name, 60, 'The name');
        if (!t.name) throw Error('The name is empty.');
      }
      if ('index' in q) {
        e.tracks.splice(e.tracks.indexOf(t), 1);
        e.tracks.splice(Math.max(0, Math.min(e.tracks.length, num(q.index, 0, 1e3, 'index'))), 0, t);
      }
      return null;
    }
    case 'track-remove': {
      const t = trackOf(q.id);
      if (t.locked) throw Error(`The track "${t.name}" is locked. Unlock it first.`);
      e.tracks.splice(e.tracks.indexOf(t), 1);
      e.over = e.over.filter(o => o.track !== t.id);
      return null;
    }
    case 'split': {
      if (q.id !== undefined && !isClip) {
        const o = item(q.id),
          p = placeOf(o),
          at = num(q.time, 0, 1e6, 'time');
        if (at <= p.start + 0.05 || at >= p.end - 0.05) throw Error('The place to split must be inside it.');
        if (o.whole) {
          delete o.whole;
          o.clip = layout(e).clips[0].id;
          o.offset = 0;
          o.dur = r3(p.end);
        }
        const b = structuredClone(o),
          by = at - p.start;
        b.id = newId(e, 'o');
        later(b, by);
        delete b.chapter;
        if (o.type === 'voice') {
          const w = o.text.split(/\s+/),
            k = Math.max(1, Math.min(w.length - 1, Math.round((w.length * by) / o.dur)));
          if (w.length > 1) {
            o.text = w.slice(0, k).join(' ');
            b.text = w.slice(k).join(' ');
          }
        }
        o.dur = r3(by);
        if (o.type !== 'captions') {
          o.leave = 'none';
          b.enter = 'none';
        }
        if (!OVER[o.type].leave) {
          delete o.leave;
          delete b.enter;
        }
        e.over.push(b);
        return b.id;
      }
      const i = q.id !== undefined ? clipAt(q.id) : findAt(layout(e), num(q.time, 0, 1e6, 'time'))?.clip.index;
      if (i === undefined) throw Error('Add a clip first.');
      let s = q.source;
      if (s === undefined) {
        const l = layout(e).clips[i];
        s = l.in + (num(q.time, 0, 1e6, 'time') - l.start) * (l.speed || 1);
      }
      return divide(i, num(s, 0, 1e6, 'source')).id;
    }
    case 'cut': {
      const c = e.clips[clipAt(q.id)],
        a = Math.max(c.in, num(q.from, 0, 1e6, 'from')),
        b = Math.min(c.out, num(q.to, 0, 1e6, 'to'));
      if (b <= a) throw Error('That part is not in the clip.');
      const left = a - c.in > 0.1,
        right = c.out - b > 0.1;
      if (!left && !right) {
        drop(c.id);
        return null;
      }
      if (!left) {
        shift(c.id, (b - c.in) / (c.speed || 1));
        c.in = b;
        return c.id;
      }
      if (!right) {
        c.out = a;
        return c.id;
      }
      const r = divide(clipAt(c.id), a);
      shift(r.id, (b - a) / (c.speed || 1));
      r.in = b;
      return r.id;
    }
    case 'move': {
      const [c] = e.clips.splice(clipAt(q.id), 1);
      e.clips.splice(spot(), 0, c);
      return c.id;
    }
    case 'remove': {
      if (e.clips.some(c => c.id === q.id)) drop(q.id);
      else {
        const o = item(q.id);
        e.over.splice(e.over.indexOf(o), 1);
      }
      return null;
    }
    case 'format':
      e.format = pick(q.value, ['wide', 'tall', 'both'], 'format');
      return null;
    case 'title':
    case 'picture':
    case 'voice':
    case 'sound':
    case 'text':
    case 'lower':
    case 'callout':
    case 'shape':
    case 'highlight':
    case 'blur':
    case 'background':
    case 'captions': {
      const o = { id: newId(e, 'o'), type: q.op };
      if (q.op === 'picture' || q.op === 'sound') {
        const m = get(q.src);
        if ((m.kind === 'audio') !== (q.op === 'sound') && !(q.op === 'sound' && m.audio))
          throw Error(q.op === 'sound' ? 'This media has no sound.' : 'This media has no picture.');
        o.src = q.src;
        const rest = m.kind === 'image' ? 4 : Math.max(0.1, m.duration - (+q.in || 0));
        o.dur = num(q.dur ?? (q.op === 'picture' ? Math.min(4, rest) : rest), 0.1, 3600, 'dur');
        if (m.kind !== 'image') o.dur = Math.min(o.dur, rest);
      }
      if (q.op === 'title') {
        if (q.text === undefined) throw Error('Give the title its "text".');
        o.dur = num(q.dur ?? 3, 0.3, 600, 'dur');
      } else if (['text', 'lower', 'callout'].includes(q.op) && q.text === undefined)
        throw Error('Give it its "text".');
      if (!['title', 'voice', 'picture', 'sound'].includes(q.op))
        o.dur = num(q.dur ?? (q.op === 'captions' ? 1 : 4), 0.1, 36000, 'dur');
      if (q.op === 'captions' && q.time === undefined && q.clip === undefined) {
        if (!e.clips.length) throw Error('Add a clip first.');
        if (e.over.some(x => x.type === 'captions' && x.whole))
          throw Error('There are already captions for the whole video.');
        o.whole = true;
        o.clip = e.clips[0].id;
        o.offset = 0;
      }
      if (q.op === 'voice') {
        if (!String(q.text || '').trim()) throw Error('Give the voice-over its "text".');
        o.dur = guess(q.text);
      }
      if (!o.whole) anchor(o);
      if (q.op === 'shape') o.shape = 'rect';
      props(o, OVER[q.op]);
      return put(o, q.track);
    }
    default:
      throw Error(`There is no operation "${q.op}".\n${HELP}`);
  }
}
const guess = t => Math.round((String(t).trim().split(/\s+/).length / 140) * 60 * 1000) / 1000;
const locked = (n, f) => C.locked(L.dir(n) + '/.edit-lock', f);
export const changeMedia = (n, f) =>
  locked(n, () => {
    const m = media(n),
      r = f(m);
    C.saveJson(list(n), m);
    return r;
  });
// ops: one or many. version: the timeline the change was based on; if it is older than the current one, the change is refused.
export const apply = (n, ops, /** @type {{version?: number}} */ { version } = {}) =>
  locked(n, () => {
    ops = Array.isArray(ops) ? ops : [ops];
    if (!ops.length || ops.some(q => !q || typeof q !== 'object')) throw Error('Give an operation.\n' + HELP);
    const now = load(n);
    if (!film(n) && !now.clips.length)
      throw Error(
        'SCRIPT.md has no scenes at the moment, so there is nothing to place things on. Each scene starts with a line like "## 1. Opening".',
      );
    const h = C.readJson(past(n), { undo: [], redo: [] });
    if (version !== undefined && +version !== now.version)
      throw Object.assign(
        Error('The timeline was changed in the meantime. Look at it again, then repeat your change.'),
        { conflict: true },
      );
    let e = structuredClone(now);
    const ids = [];
    if (ops[0].op === 'undo' || ops[0].op === 'redo') {
      const a = ops[0].op,
        b = a === 'undo' ? 'redo' : 'undo';
      if (ops.length > 1) throw Error(`Use "${a}" on its own.`);
      if (!h[a].length) throw Error(`There is nothing to ${a}.`);
      h[b].push(store(n, now));
      e = back(n, tidy(h[a].pop(), film(n)));
    } else {
      const M = media(n);
      ops.forEach((q, i) => {
        try {
          ids.push(change(e, M, q, !film(n)));
        } catch (x) {
          throw Error(ops.length > 1 ? `Operation ${i + 1} (${q.op}): ${x.message}` : x.message);
        }
      });
      h.undo.push(store(n, now));
      h.undo = h.undo.slice(-200);
      h.redo = [];
    }
    e.version = now.version + 1;
    C.saveJson(past(n), h);
    C.saveJson(file(n), store(n, e));
    return { ids, edit: { ...e, fps: now.fps } };
  });
// Attach a recorded, uploaded or generated voice to a voice-over; not an undo step of its own
export const setVoice = (n, id, pcm, kind) =>
  locked(n, () => {
    const e = load(n),
      o = e.over.find(o => o.id === id && o.type === 'voice');
    if (!o) throw Error('There is no such voice-over.');
    if (pcm.length < L.RATE * 0.1) throw Error('There is no sound in it.');
    const f = `audio/over/${id}-${crypto.randomBytes(3).toString('hex')}.wav`;
    fs.mkdirSync(L.dir(n) + '/audio/over', { recursive: true });
    fs.writeFileSync(`${L.dir(n)}/${f}`, L.writeWav(pcm));
    const h = C.readJson(past(n), { undo: [], redo: [] });
    h.undo.push(structuredClone(store(n, e)));
    h.redo = [];
    o.file = f;
    o.kind = kind;
    delete o.in;
    o.dur = Math.round((pcm.length / L.RATE) * 1000) / 1000;
    e.version++;
    C.saveJson(past(n), h);
    C.saveJson(file(n), store(n, e));
    return e;
  });
export const canUndo = n => {
  const h = C.readJson(past(n), { undo: [], redo: [] });
  return { undo: h.undo.length > 0, redo: h.redo.length > 0 };
};
export function describe(n) {
  const e = load(n),
    l = layout(e),
    M = media(n),
    show = (o, k) =>
      k
        .filter(k => o[k] !== undefined && o[k] !== '')
        .map(k => `${k}=${typeof o[k] === 'string' ? JSON.stringify(o[k]) : o[k]}`)
        .join(' ');
  return [
    `Timeline of ${n}: ${clock(l.duration)}, format ${e.format}, version ${e.version}`,
    `Tracks, the top one first: ${e.tracks.map(t => `${t.id} "${t.name}" (${[t.kind, ...['hidden', 'muted', 'locked'].filter(k => t[k])].join(', ')})`).join('; ') || 'none'}${Object.entries(
      e.base,
    )
      .map(([k, v]) => `; ${k} (${Object.keys(v).join(', ')})`)
      .join('')}`,
    ...l.clips.flatMap(c => [
      `${clock(c.start)}-${clock(c.end)}  ${c.id}  ${c.src === 'scene' ? c.title : `${c.src} ${c.in}-${c.out}`} ${show(c, ['speed', 'volume', 'fade', 'fit', 'x', 'y', 'zoom', 'stabilize', 'motion'])}${M[c.src]?.generated ? ' (generated)' : ''}`.trimEnd(),
      ...l.over
        .filter(o => o.clip === c.id)
        .map(
          o =>
            `    ${clock(o.start)}-${clock(o.end)}  ${o.id}  ${o.type} on ${o.track} ${show(
              o,
              Object.keys(OVER[o.type])
                .filter(k => k !== 'text')
                .concat('src')
                .toSorted((a, b) => +(b === 'src') - +(a === 'src'))
                .toSpliced(1, 0, 'text'),
            )}${o.type === 'voice' ? (o.file ? ` (${{ mic: 'recorded', upload: 'uploaded', voice: 'generated' }[o.kind]})` : ' (NO VOICE YET)') : ''}`,
        ),
    ]),
    ...(l.clips.length ? [] : ['Empty. Add clips with: edit <video> \'{"op":"add","src":"<media>"}\'']),
  ].join('\n');
}
