// Background music made on this computer: no key, no licence questions.
// The same settings and the same number (seed) always give the same piece; the number decides key, chords, melody, rhythm and sounds.
// Every piece ends where it begins, so it can be repeated without a seam.
import { writeFileSync } from 'fs';
// Goes up when the same settings would sound different. It is kept with every piece, which stays as the file it is.
export const VERSION = 2;
export const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const PARTS = { pad: 'Background', chords: 'Chords', melody: 'Melody', bass: 'Bass', drums: 'Drums' };
const R = 44100,
  TAU = Math.PI * 2;
// Chords as steps of the scale. Bright is major, dark is minor.
const BRIGHT = ['0 4 5 3', '0 5 3 4', '0 3 4 3', '3 0 4 5', '0 2 3 4', '5 3 0 4', '0 3 0 4', '3 4 2 5'],
  DARK = ['0 5 2 6', '0 3 5 4', '0 6 5 6', '0 2 6 3', '5 6 0 0', '0 3 6 2', '0 5 3 4', '0 4 5 3'],
  LINGER = ['0 0 3 3', '0 0 5 5', '0 3 0 5', '0 5 0 3', '3 3 0 0'],
  JAZZ = ['1 4 0 5', '0 5 1 4', '2 5 1 4', '3 2 1 0', '0 3 2 5'],
  VAMP = ['0 0 3 3', '0 3 0 3', '0 0 0 4', '0 6 0 3'],
  TENSE = ['0 0 0 5', '0 0 5 5', '0 5 0 6', '0 0 6 5'];
// name: words for people; mood: how often it is dark by itself; more: notes per chord; every list is a choice for the number
export const STYLES = {
  ambient: {
    name: 'Ambient',
    about: 'Slow, open chords',
    bpm: [54, 68],
    dark: 0.5,
    prog: LINGER,
    more: 4,
    energy: 0.1,
    busy: 0.25,
    pad: ['warm', 'strings', 'glass'],
    chords: [],
    melody: ['bell', 'glass', 'epiano'],
    bass: ['sub'],
    line: ['whole'],
    room: 0.55,
  },
  lofi: {
    name: 'Lofi',
    about: 'Soft beat, warm keys',
    bpm: [70, 84],
    dark: 0.4,
    prog: [...JAZZ, '3 2 1 0'],
    more: 5,
    energy: 0.4,
    busy: 0.4,
    pad: ['warm'],
    chords: ['epiano', 'piano', 'guitar'],
    comp: ['lazy', 'held', 'roll'],
    melody: ['epiano', 'bell', 'guitar'],
    bass: ['round', 'sub'],
    line: ['lazy', 'halves'],
    kit: 'dusty',
    beats: ['boombap', 'lofi'],
    swing: 0.17,
    room: 0.25,
    dull: 0.5,
  },
  calm: {
    name: 'Calm',
    about: 'Gentle notes, no beat',
    bpm: [72, 90],
    dark: 0.2,
    prog: [...BRIGHT, ...LINGER],
    more: 3,
    energy: 0.15,
    busy: 0.4,
    pad: ['warm', 'strings'],
    chords: ['guitar', 'epiano', 'piano'],
    comp: ['arp', 'roll'],
    melody: ['bell', 'flute', 'piano'],
    bass: ['round', 'sub'],
    line: ['whole', 'halves'],
    room: 0.4,
  },
  energetic: {
    name: 'Energetic',
    about: 'Fast beat, bright sounds',
    bpm: [116, 130],
    dark: 0.3,
    prog: BRIGHT,
    more: 3,
    energy: 0.85,
    busy: 0.65,
    pad: ['warm'],
    chords: ['saw', 'piano'],
    comp: ['stabs', 'pulse'],
    melody: ['lead', 'bell'],
    bass: ['synth', 'round'],
    line: ['eighths', 'push'],
    kit: 'club',
    beats: ['four', 'rock'],
    room: 0.2,
  },
  piano: {
    name: 'Piano',
    about: 'Piano alone, thoughtful',
    bpm: [62, 84],
    dark: 0.5,
    prog: [...BRIGHT, ...DARK],
    more: 3,
    energy: 0.2,
    busy: 0.5,
    pad: ['strings'],
    padLevel: 0.35,
    chords: ['piano'],
    comp: ['broken', 'arp', 'roll'],
    melody: ['piano'],
    bass: ['piano'],
    line: ['whole', 'halves'],
    room: 0.45,
  },
  acoustic: {
    name: 'Acoustic',
    about: 'Guitar, friendly and warm',
    bpm: [88, 112],
    dark: 0.15,
    prog: BRIGHT,
    more: 3,
    energy: 0.4,
    busy: 0.55,
    pad: ['strings'],
    padLevel: 0.4,
    chords: ['guitar'],
    comp: ['strum', 'pick'],
    melody: ['guitar', 'flute', 'bell'],
    bass: ['upright'],
    line: ['halves', 'push'],
    kit: 'soft',
    beats: ['shaker', 'claps'],
    room: 0.25,
  },
  cinematic: {
    name: 'Cinematic',
    about: 'Strings and drums that grow',
    bpm: [68, 88],
    dark: 0.75,
    prog: DARK,
    more: 3,
    energy: 0.6,
    busy: 0.5,
    pad: ['strings', 'choir'],
    padLevel: 1.3,
    chords: ['strings', 'piano'],
    comp: ['ostinato', 'pulse'],
    melody: ['horn', 'strings', 'piano'],
    bass: ['bow'],
    line: ['whole', 'halves'],
    kit: 'big',
    beats: ['toms', 'march'],
    room: 0.6,
    grows: true,
  },
  suspense: {
    name: 'Suspense',
    about: 'Dark, waiting for something',
    bpm: [64, 92],
    dark: 1,
    prog: TENSE,
    more: 3,
    energy: 0.35,
    busy: 0.3,
    pad: ['choir', 'glass', 'strings'],
    chords: ['muted', 'piano'],
    comp: ['tick', 'pulse'],
    melody: ['glass', 'piano'],
    bass: ['bow', 'sub'],
    line: ['drone', 'heart'],
    kit: 'big',
    beats: ['heart', 'clock'],
    room: 0.6,
    scale: [0, 1, 3, 5, 7, 8, 11],
  },
  corporate: {
    name: 'Corporate',
    about: 'Positive, for presentations',
    bpm: [100, 120],
    dark: 0,
    prog: BRIGHT,
    more: 3,
    energy: 0.55,
    busy: 0.55,
    pad: ['warm', 'strings'],
    chords: ['muted', 'guitar', 'piano'],
    comp: ['pulse', 'pick'],
    melody: ['bell', 'piano'],
    bass: ['round'],
    line: ['eighths', 'halves'],
    kit: 'soft',
    beats: ['four', 'claps'],
    room: 0.3,
    grows: true,
  },
  synthwave: {
    name: 'Synthwave',
    about: 'The eighties at night',
    bpm: [84, 112],
    dark: 0.75,
    prog: DARK,
    more: 3,
    energy: 0.7,
    busy: 0.55,
    pad: ['saw', 'warm'],
    chords: ['saw', 'muted'],
    comp: ['arp', 'pulse'],
    melody: ['lead', 'bell'],
    bass: ['synth'],
    line: ['octaves', 'eighths'],
    kit: 'retro',
    beats: ['rock', 'four'],
    room: 0.35,
  },
  house: {
    name: 'House',
    about: 'Steady dance beat',
    bpm: [120, 126],
    dark: 0.6,
    prog: [...VAMP, ...DARK],
    more: 4,
    energy: 0.8,
    busy: 0.55,
    pad: ['warm'],
    chords: ['piano', 'organ', 'saw'],
    comp: ['offbeat', 'stabs'],
    melody: ['bell', 'epiano', 'flute'],
    bass: ['round', 'synth'],
    line: ['offbeat', 'push'],
    kit: 'club',
    beats: ['four', 'house'],
    pump: 0.55,
    room: 0.25,
  },
  techno: {
    name: 'Techno',
    about: 'Dark, driving, few notes',
    bpm: [126, 134],
    dark: 1,
    prog: TENSE,
    more: 3,
    energy: 0.9,
    busy: 0.45,
    pad: ['glass', 'choir'],
    padLevel: 0.6,
    chords: ['saw', 'muted'],
    comp: ['tick', 'stabs'],
    melody: ['glass', 'lead'],
    bass: ['synth', 'sub'],
    line: ['rumble', 'offbeat'],
    kit: 'club',
    beats: ['techno', 'four'],
    pump: 0.7,
    room: 0.35,
  },
  'drum-and-bass': {
    name: 'Drum and bass',
    about: 'Very fast broken beat',
    bpm: [168, 176],
    dark: 0.8,
    prog: LINGER,
    more: 4,
    energy: 0.9,
    busy: 0.45,
    pad: ['warm', 'glass'],
    padLevel: 1.2,
    chords: ['epiano', 'saw'],
    comp: ['held', 'stabs'],
    melody: ['bell', 'flute'],
    bass: ['synth', 'sub'],
    line: ['reese', 'halves'],
    kit: 'break',
    beats: ['dnb', 'dnb2'],
    room: 0.35,
  },
  'hip-hop': {
    name: 'Hip hop',
    about: 'Heavy beat, short loops',
    bpm: [82, 96],
    dark: 0.8,
    prog: [...VAMP, ...DARK],
    more: 3,
    energy: 0.65,
    busy: 0.45,
    pad: ['strings', 'choir'],
    padLevel: 0.6,
    chords: ['piano', 'epiano', 'muted'],
    comp: ['stabs', 'lazy'],
    melody: ['flute', 'bell', 'piano'],
    bass: ['long808'],
    line: ['trap', 'lazy'],
    kit: 'heavy',
    beats: ['boombap', 'trap'],
    swing: 0.08,
    room: 0.25,
  },
  jazz: {
    name: 'Jazz',
    about: 'Walking bass and brushes',
    bpm: [104, 138],
    dark: 0.35,
    prog: JAZZ,
    more: 5,
    energy: 0.45,
    busy: 0.55,
    pad: [],
    chords: ['piano', 'guitar', 'organ'],
    comp: ['charleston', 'held'],
    melody: ['flute', 'piano', 'horn'],
    bass: ['upright'],
    line: ['walk'],
    kit: 'brush',
    beats: ['ride'],
    swing: 0.32,
    room: 0.3,
  },
  funk: {
    name: 'Funk',
    about: 'Sharp guitar, busy bass',
    bpm: [98, 114],
    dark: 0.7,
    prog: VAMP,
    more: 4,
    energy: 0.75,
    busy: 0.75,
    pad: [],
    chords: ['muted', 'organ', 'epiano'],
    comp: ['scratch', 'stabs'],
    melody: ['horn', 'organ', 'lead'],
    bass: ['slap'],
    line: ['funk'],
    kit: 'soft',
    beats: ['funk', 'funk2'],
    swing: 0.06,
    room: 0.15,
  },
  '8-bit': {
    name: '8-bit',
    about: 'Like an old video game',
    bpm: [120, 156],
    dark: 0.4,
    prog: [...BRIGHT, ...DARK],
    more: 3,
    energy: 0.75,
    busy: 0.8,
    pad: [],
    chords: ['square'],
    comp: ['fastarp', 'pulse'],
    melody: ['square', 'thin'],
    bass: ['triangle'],
    line: ['octaves', 'eighths'],
    kit: 'chip',
    beats: ['rock', 'four'],
    room: 0,
  },
  meditation: {
    name: 'Meditation',
    about: 'Long tones, almost still',
    bpm: [48, 56],
    dark: 0.3,
    prog: ['0 0 0 0', '0 0 3 3', '0 0 4 4', '0 0 5 5'],
    more: 3,
    energy: 0,
    busy: 0.12,
    pad: ['glass', 'warm', 'choir'],
    chords: [],
    melody: ['bowl', 'bell', 'flute'],
    bass: ['sub'],
    line: ['drone'],
    room: 0.7,
    scale: [0, 2, 4, 7, 9],
  },
};
// ---- chance that can be repeated: every part has its own, so taking one part away does not change the others
const chance = (seed, name) => {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  for (const c of name) a = Math.imul(a ^ c.charCodeAt(0), 2654435761) >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(r, { of: l => l[Math.floor(r() * l.length)] });
};
const LEVELS = { low: 0.15, medium: 0.5, high: 0.9 },
  hz = m => 440 * 2 ** ((m - 69) / 12),
  one = (v, list, what) => {
    if (!list.includes(v)) throw Error(`${what} is one of: ${list.join(', ')}.`);
    return v;
  };
// What was asked for, checked, with everything the number decides filled in
export function spec(x) {
  const s = STYLES[x.style];
  if (!s) throw Error('Styles: ' + Object.keys(STYLES).join(', '));
  const seed = Math.floor(+x.seed);
  if (!(seed >= 1 && seed <= 999999999)) throw Error('The number of a piece is from 1 to 999999999.');
  const r = chance(seed, 'plan ' + x.style),
    free = {
      bpm: Math.round(s.bpm[0] + r() * (s.bpm[1] - s.bpm[0])),
      mood: r() < s.dark ? 'dark' : 'bright',
      key: r.of(KEYS),
    },
    bpm = x.bpm ? +x.bpm : free.bpm,
    seconds = x.seconds ? +x.seconds : 90;
  if (!(bpm >= 40 && bpm <= 200)) throw Error('The speed is from 40 to 200 beats a minute.');
  if (!(seconds >= 8 && seconds <= 900)) throw Error('The length is from 8 seconds to 15 minutes.');
  const has = Object.keys(PARTS).filter(p => (p === 'drums' ? s.kit : s[p]?.length)),
    want = x.parts?.length ? [x.parts].flat().map(p => one(p, Object.keys(PARTS), 'A part')) : null;
  return {
    version: VERSION,
    style: x.style,
    seed,
    bpm,
    key: x.key ? one(x.key, KEYS, 'The key') : free.key,
    mood: x.mood ? one(x.mood, ['bright', 'dark'], 'The mood') : free.mood,
    energy: x.energy ? one(x.energy, Object.keys(LEVELS), 'The energy') : '',
    busy: x.busy ? one(x.busy, Object.keys(LEVELS), 'How busy it is') : '',
    parts: want ? Object.keys(PARTS).filter(p => want.includes(p)) : has,
    seconds,
  };
}
// ---- sounds. Each one is drawn once per note and length, and then only added where it is needed.
const wave = (n, f) => {
    const t = new Float32Array(2049);
    for (let h = 1; h <= n; h++)
      for (let i = 0, a = f(h); a && i < 2048; i++) t[i] += a * Math.sin((TAU * h * i) / 2048);
    t[2048] = t[0];
    return t;
  },
  read = (t, p) => {
    const x = (p - Math.floor(p)) * 2048,
      i = x | 0;
    return t[i] + (t[i + 1] - t[i]) * (x - i);
  },
  tables = new Map(),
  // The same shape with fewer overtones for high notes, so nothing whistles
  shape = (kind, f) => {
    const n = Math.max(1, Math.min(48, Math.floor(9000 / f))),
      k = kind + n;
    if (!tables.has(k))
      tables.set(
        k,
        wave(
          n,
          {
            saw: h => 0.55 / h,
            square: h => (h % 2 ? 0.7 / h : 0),
            thin: h => (Math.sin(h * Math.PI * 0.25) * 0.8) / h,
            triangle: h => (h % 2 ? ((h % 4 === 1 ? 1 : -1) * 0.9) / (h * h) : 0),
            organ: h => ({ 1: 0.6, 2: 0.42, 3: 0.3, 4: 0.18, 6: 0.1, 8: 0.09 })[h] || 0,
            choir: h => 0.7 * Math.exp(-(((h * f - 620) / 420) ** 2)) + 0.35 / (h * h),
            horn: h => (0.8 * Math.exp(-h / 4.5)) / Math.sqrt(h),
          }[kind],
        ),
      );
    return tables.get(k);
  },
  make = (len, f) => {
    const n = Math.round(len * R),
      a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = f(i / R, i);
    return a;
  },
  // up, then down to `keep` with speed `fall`, and away in the last `off` seconds
  env = (x, len, up, off, fall = 0, keep = 0) =>
    Math.min(1, x / up) *
    Math.min(1, Math.max(0, (len - x) / off)) *
    (fall ? keep + (1 - keep) * Math.exp(-x * fall) : 1),
  soften = (a, f) => {
    const k = 1 - Math.exp((-TAU * f) / R);
    let y = 0;
    for (let i = 0; i < a.length; i++) a[i] = y += k * (a[i] - y);
    return a;
  },
  // a plucked string
  string = (f, len, bright, hold, r) => {
    const n = Math.round(len * R),
      a = new Float32Array(n),
      p = R / f,
      size = Math.floor(p),
      part = p - size,
      d = new Float32Array(size + 2);
    let last = 0;
    for (let i = 0; i < size; i++) d[i] = last += bright * (r() * 2 - 1 - last);
    let k = 0,
      old = 0;
    for (let i = 0; i < n; i++) {
      const j = (k + 1) % (size + 1),
        v = d[k] * (1 - part) + d[j] * part,
        y = hold * (0.5 * v + 0.5 * old);
      old = v;
      a[i] = v * Math.min(1, (n - i) / 900);
      d[k] = y;
      k = j;
    }
    // without the constant part that chance leaves in it
    let slow = 0;
    for (let i = 0; i < n; i++) a[i] -= slow += 0.004 * (a[i] - slow);
    let mean = 0;
    for (let i = 0; i < Math.min(n, 4000); i++) mean += Math.abs(a[i]);
    mean = mean / Math.min(n, 4000) || 1;
    for (let i = 0; i < n; i++) a[i] *= 0.16 / mean;
    return a;
  };
// Each: [seconds it sounds after the note, (frequency, length, chance) => samples]
const SOUNDS = {
  warm: [
    1.6,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 1.2, 1.5) *
          (0.85 + 0.15 * Math.sin(x * 0.7 + f)) *
          (0.4 * Math.sin(TAU * f * x) + 0.4 * Math.sin(TAU * f * 1.003 * x) + 0.2 * Math.sin(TAU * f * 2.002 * x)),
      ),
  ],
  strings: [
    0.9,
    (f, l) => {
      const t = shape('saw', f);
      return soften(
        make(l, x => {
          const v = 0.0035 * Math.sin(TAU * 5.1 * x) * Math.min(1, x / 0.8);
          return (
            env(x, l, Math.min(0.5, l / 3), 0.8) *
            0.4 *
            (read(t, f * x * 1.002 + v) + read(t, f * x * 0.997) + read(t, f * x + 0.3))
          );
        }),
        1100 + f * 1.6,
      );
    },
  ],
  glass: [
    2.4,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 0.9, 2.2) *
          0.5 *
          Math.sin(TAU * f * x + 1.1 * (0.6 + 0.4 * Math.sin(x * 0.9)) * Math.sin(TAU * f * 2.001 * x)),
      ),
  ],
  choir: [
    1.4,
    (f, l) => {
      const t = shape('choir', f);
      return make(
        l,
        x =>
          env(x, l, 0.9, 1.3) * 0.5 * (read(t, f * x + 0.004 * Math.sin(TAU * 4.6 * x)) + read(t, f * 1.004 * x + 0.4)),
      );
    },
  ],
  saw: [
    0.35,
    (f, l) => {
      const t = shape('saw', f);
      return soften(
        make(
          l,
          x =>
            env(x, l, 0.01, 0.3, 2.2, 0.45) *
            0.42 *
            (read(t, f * x) + read(t, f * 1.006 * x + 0.2) + read(t, f * 0.994 * x + 0.6)),
        ),
        2600,
      );
    },
  ],
  lead: [
    0.2,
    (f, l) => {
      const t = shape('saw', f);
      return soften(
        make(
          l,
          x =>
            env(x, l, 0.012, 0.15, 1.2, 0.6) *
            0.7 *
            read(t, f * x + 0.012 * Math.min(1, x * 3) * Math.sin(TAU * 5.4 * x)),
        ),
        3200,
      );
    },
  ],
  square: [
    0.05,
    (f, l) => ((t = shape('square', f)) => make(l, x => env(x, l, 0.002, 0.03, 3, 0.5) * 0.55 * read(t, f * x)))(),
  ],
  thin: [
    0.05,
    (f, l) => ((t = shape('thin', f)) => make(l, x => env(x, l, 0.002, 0.03, 2, 0.6) * 0.6 * read(t, f * x)))(),
  ],
  triangle: [
    0.03,
    (f, l) => ((t = shape('triangle', f)) => make(l, x => env(x, l, 0.002, 0.02) * 0.9 * read(t, f * x)))(),
  ],
  organ: [
    0.08,
    (f, l) =>
      ((t = shape('organ', f)) =>
        make(l, x => env(x, l, 0.006, 0.07) * 0.6 * read(t, f * x) * (1 + 0.12 * Math.sin(TAU * 6.2 * x))))(),
  ],
  horn: [
    0.3,
    (f, l) =>
      ((t = shape('horn', f)) =>
        make(l, x => env(x, l, 0.07, 0.2) * 0.75 * read(t, f * x + 0.006 * Math.min(1, x) * Math.sin(TAU * 5 * x))))(),
  ],
  flute: [
    0.25,
    (f, l, r) =>
      make(l, x => {
        const v = f * x + 0.01 * Math.min(1, x * 1.5) * Math.sin(TAU * 5.2 * x);
        return env(x, l, 0.05, 0.2) * (0.75 * Math.sin(TAU * v) + 0.12 * Math.sin(TAU * 2 * v) + 0.03 * (r() * 2 - 1));
      }),
  ],
  epiano: [
    0.9,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 0.004, 0.5, 1.8, 0.12) *
          0.8 *
          Math.sin(
            TAU * f * x +
              1.3 * Math.exp(-x * 5) * Math.sin(TAU * f * x) +
              0.5 * Math.exp(-x * 14) * Math.sin(TAU * f * 14 * x),
          ),
      ),
  ],
  piano: [
    1.3,
    (f, l) => {
      const n = Math.max(2, Math.min(9, Math.floor(8500 / f)));
      return make(l, x => {
        let v = 0;
        for (let h = 1; h <= n; h++)
          v +=
            (Math.exp(-x * (0.9 + h * 0.55 + f / 700)) / h ** 1.35) *
            Math.sin(TAU * f * h * Math.sqrt(1 + 0.0004 * h * h) * x);
        return env(x, l, 0.003, 0.4) * 0.62 * v;
      });
    },
  ],
  guitar: [1.4, (f, l, r) => string(f, l, 0.45, 0.9965, r)],
  muted: [0.12, (f, l, r) => string(f, Math.min(l, 0.4), 0.7, 0.975, r)],
  bell: [
    1.8,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 0.002, 0.8, 2.6) *
          0.75 *
          Math.sin(TAU * f * x + 1.6 * Math.exp(-x * 4) * Math.sin(TAU * f * 3.5 * x)),
      ),
  ],
  bowl: [
    7,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 0.03, 3, 0.45) *
          0.4 *
          (Math.sin((TAU * f * x) / 2) +
            0.6 * Math.sin(TAU * f * 1.355 * x) +
            0.3 * Math.exp(-x) * Math.sin(TAU * f * 2.71 * x)) *
          (0.8 + 0.2 * Math.sin(TAU * 1.3 * x)),
      ),
  ],
  // bass
  sub: [
    0.1,
    (f, l) => make(l, x => env(x, l, 0.02, 0.1) * (0.9 * Math.sin(TAU * f * x) + 0.12 * Math.sin(TAU * 2 * f * x))),
  ],
  round: [
    0.08,
    (f, l) =>
      make(
        l,
        x =>
          env(x, l, 0.008, 0.07, 1.6, 0.4) *
          (0.8 * Math.sin(TAU * f * x) + 0.3 * Math.sin(TAU * 2 * f * x) + 0.1 * Math.sin(TAU * 3 * f * x)),
      ),
  ],
  synth: [
    0.06,
    (f, l) =>
      ((t = shape('saw', f)) =>
        soften(
          make(l, x => env(x, l, 0.004, 0.05, 3, 0.5) * (read(t, f * x) + 0.6 * read(t, f * 1.007 * x))),
          620,
        ))(),
  ],
  slap: [0.05, (f, l, r) => string(f, l, 0.75, 0.988, r)],
  upright: [0.25, (f, l, r) => soften(string(f, l, 0.3, 0.991, r), 900)],
  bow: [
    0.8,
    (f, l) =>
      ((t = shape('saw', f)) =>
        soften(
          make(l, x => env(x, l, 0.4, 0.7) * 0.8 * (read(t, f * x) + read(t, f * 1.003 * x))),
          420,
        ))(),
  ],
  long808: [
    0.3,
    (f, l) =>
      make(
        l,
        x => env(x, l, 0.003, 0.2, 1.1, 0.1) * Math.tanh(1.6 * Math.sin(TAU * (f * x + 1.1 * (1 - Math.exp(-x * 40))))),
      ),
  ],
};
// ---- drums: letters of the patterns below
const hiss = (r, len, fall, low, high = 0) => {
    let a = 0,
      b = 0;
    return make(len, x => {
      const n = r() * 2 - 1;
      a += low * (n - a);
      b += high * (a - b);
      return (a - b) * Math.exp(-x * fall) * Math.min(1, (len - x) / 0.01);
    });
  },
  thump = (from, to, drop, fall, len = 0.35, click = 0) =>
    make(
      len,
      x =>
        (Math.sin(TAU * (to * x + ((from - to) / drop) * (1 - Math.exp(-x * drop)))) * Math.exp(-x * fall) +
          (click && x < 0.004 ? click * (1 - x / 0.004) : 0)) *
        Math.min(1, (len - x) / 0.02),
    ),
  plus = (a, b, k = 1) => {
    const o = new Float32Array(Math.max(a.length, b.length));
    for (let i = 0; i < o.length; i++) o[i] = (a[i] || 0) + k * (b[i] || 0);
    return o;
  },
  clap = r => {
    const o = hiss(r, 0.25, 22, 0.5, 0.12);
    for (const [d, g] of [
      [0.011, 0.8],
      [0.023, 0.9],
    ]) {
      const b = hiss(r, 0.2, 26, 0.5, 0.12),
        k = Math.round(d * R);
      for (let i = 0; i < b.length && i + k < o.length; i++) o[i + k] += b[i] * g;
    }
    return o;
  };
const KITS = {
  dusty: r => ({
    k: soften(thump(110, 48, 34, 11), 900),
    s: soften(plus(hiss(r, 0.22, 20, 0.45, 0.05), thump(210, 170, 30, 24, 0.2), 0.5), 3800),
    h: soften(hiss(r, 0.05, 80, 0.9, 0.5), 6000),
    o: soften(hiss(r, 0.18, 18, 0.9, 0.5), 6000),
    p: soften(hiss(r, 0.04, 90, 0.4, 0.1), 3000),
  }),
  soft: r => ({
    k: thump(120, 52, 36, 13, 0.3, 0.15),
    s: plus(hiss(r, 0.2, 22, 0.6, 0.08), thump(230, 185, 30, 22, 0.2), 0.55),
    h: hiss(r, 0.045, 85, 0.95, 0.6),
    o: hiss(r, 0.22, 14, 0.95, 0.6),
    c: clap(r),
    p: hiss(r, 0.07, 45, 0.8, 0.45),
  }),
  club: r => ({
    k: thump(190, 47, 42, 9, 0.38, 0.3),
    s: clap(r),
    c: clap(r),
    h: hiss(r, 0.04, 95, 0.98, 0.7),
    o: hiss(r, 0.16, 17, 0.98, 0.65),
    p: thump(620, 520, 40, 40, 0.12),
  }),
  retro: r => ({
    k: thump(160, 52, 40, 11, 0.32, 0.25),
    s: plus(hiss(r, 0.42, 9, 0.6, 0.06), thump(240, 180, 28, 16, 0.3), 0.6),
    h: hiss(r, 0.045, 85, 0.95, 0.65),
    o: hiss(r, 0.2, 14, 0.95, 0.6),
    p: thump(260, 120, 9, 8, 0.4),
  }),
  big: r => ({
    k: soften(thump(95, 41, 18, 5, 0.9, 0.1), 700),
    s: soften(plus(hiss(r, 0.7, 7, 0.4, 0.03), thump(140, 95, 14, 7, 0.7)), 2600),
    h: hiss(r, 0.03, 120, 0.9, 0.5),
    o: hiss(r, 1.2, 3.4, 0.9, 0.45),
    p: soften(thump(150, 82, 14, 6, 0.7), 1400),
  }),
  heavy: r => ({
    k: thump(150, 44, 34, 6.5, 0.5, 0.25),
    s: plus(hiss(r, 0.24, 18, 0.65, 0.1), thump(220, 175, 30, 20, 0.2), 0.7),
    h: hiss(r, 0.03, 120, 0.98, 0.7),
    o: hiss(r, 0.2, 16, 0.98, 0.65),
    c: clap(r),
    p: thump(480, 400, 40, 45, 0.1),
  }),
  brush: r => ({
    k: soften(thump(90, 55, 25, 14, 0.3), 700),
    s: soften(hiss(r, 0.22, 15, 0.35, 0.1), 3500),
    h: hiss(r, 0.05, 70, 0.95, 0.6),
    o: make(0.7, x => {
      let v = 0;
      for (const f of [3170, 4210, 5430, 6870]) v += Math.sin(TAU * f * x);
      return 0.12 * v * Math.exp(-x * 5) * Math.min(1, (0.7 - x) / 0.05) + 0.12 * (r() * 2 - 1) * Math.exp(-x * 20);
    }),
    p: hiss(r, 0.05, 60, 0.5, 0.1),
  }),
  break: r => ({
    k: thump(150, 55, 40, 14, 0.25, 0.3),
    s: plus(hiss(r, 0.2, 20, 0.7, 0.1), thump(260, 200, 30, 20, 0.2), 0.8),
    h: hiss(r, 0.035, 95, 0.95, 0.6),
    o: hiss(r, 0.15, 18, 0.95, 0.6),
    p: soften(hiss(r, 0.09, 40, 0.6, 0.1), 5000),
  }),
  chip: r => {
    const step = (len, fall, hold) => {
      let v = 0;
      return make(len, (x, i) => {
        if (i % hold === 0) v = r() > 0.5 ? 0.6 : -0.6;
        return v * Math.exp(-x * fall);
      });
    };
    return {
      k: thump(260, 60, 45, 18, 0.18),
      s: step(0.16, 18, 9),
      h: step(0.03, 60, 2),
      o: step(0.12, 16, 2),
      p: step(0.05, 40, 24),
    };
  },
};
// 16 steps of a bar; capital letters are louder
const BEATS = {
  four: ['K...k...K...k...', '....S.......S...', 'h.o.h.o.h.o.h.o.'],
  house: ['K...K...K...K...', '....C.......C..c', '..O...O...O...Oh', 'p..p..p.....p...'],
  techno: ['K...K...K...K...', '........p.....p.', 'hhOhhhOhhhOhhhOh'],
  rock: ['K......kK.k.....', '....S.......S...', 'H.h.H.h.H.h.H.h.'],
  boombap: ['K......k..K.....', '....S.......S..p', 'H.h.H.h.H.h.H.hh'],
  lofi: ['K.....k...k.....', '....S.......S...', 'h.h.h.h.h.h.h.o.'],
  trap: ['K.....k...K..k..', '........S.......', 'H.hhH.h.H.hhhhH.', '....c.......c...'],
  shaker: ['K.......K.......', '....p.......p...', 'hhHhhhHhhhHhhhHh'],
  claps: ['K.......K.k.....', '....C.......C...', 'h.h.h.h.h.h.h.h.'],
  toms: ['K.....p.K...p.p.', '............s...'],
  march: ['K...p.p.K...p.pp', '....s.......s.ss'],
  heart: ['K..k............', '................'],
  clock: ['K...............', 'h...h...h...h...'],
  dnb: ['K.........K.....', '....S.......S...', 'H.h.H.h.H.h.H.h.', '.......p.p.....p'],
  dnb2: ['K..k......K.....', '....S..p.p..S..p', 'H.hhH.h.H.hhH.h.'],
  ride: ['k.......k.......', '....h.......h...', 'O...O..oO...O..o', '......p.......p.'],
  funk: ['K..k..k...k..k..', '....S..p.p..S..p', 'HhhhHhhhHhohHhhh'],
  funk2: ['K.k....k..K.....', '....S..p....S.p.', 'H.hhH.hhH.hhH.oh'],
};
// How chords are played: [step, length in steps, which notes, how loud]. '*' is all of them.
const COMP = {
  held: () => [[0, 15, '*', 0.8]],
  lazy: r => [[0, 6, '*', 0.8], r() < 0.6 ? [7, 3, '*', 0.5] : [10, 5, '*', 0.55]],
  roll: () => [0, 1, 2, 3, 4].map(k => [k * 0.35, 14, k, 0.75]),
  arp: () => [0, 1, 2, 3, 2, 1, 2, 3].map((n, k) => [k * 2, 4, n, k % 4 ? 0.6 : 0.8]),
  fastarp: () => Array.from({ length: 16 }, (_, k) => [k, 1, k % 3, k % 4 ? 0.55 : 0.75]),
  broken: r => [0, 2, 1, 3, 2, 3, 1, r() < 0.5 ? 4 : 2].map((n, k) => [k * 2, 5, n, k % 4 ? 0.55 : 0.75]),
  strum: () =>
    [0, 4, 6, 10, 12, 14].flatMap((s, i) =>
      [0, 1, 2, 3].map(k => [s + (i % 2 ? 3 - k : k) * 0.12, 5, k, [1, 0.6, 0.5, 0.55, 0.8, 0.5][i]]),
    ),
  pick: () => [0, 2, 1, 3, 2, 1, 3, 2].map((n, k) => [k * 2, 6, n, k % 2 ? 0.6 : 0.8]),
  stabs: r => (r() < 0.5 ? [0, 3, 6, 11] : [0, 6, 10, 13]).map((s, i) => [s, 2, '*', i ? 0.6 : 0.85]),
  pulse: () => [0, 2, 4, 6, 8, 10, 12, 14].map(s => [s, 1.6, '*', s % 8 ? 0.5 : 0.75]),
  offbeat: () => [2, 6, 10, 14].map(s => [s, 1.8, '*', 0.75]),
  tick: r => [0, 3, 6, 8, 11, 14].map(s => [s, 1, r() < 0.75 ? 0 : 1, s % 8 ? 0.55 : 0.8]),
  ostinato: () => [0, 1, 2, 1, 0, 1, 2, 1].map((n, k) => [k * 2, 1.7, n, k % 4 ? 0.55 : 0.85]),
  charleston: r => (r() < 0.6 ? [0, 6] : [4, 10]).map(s => [s, 2.4, '*', 0.7]),
  scratch: r =>
    [0, 2, 3, 6, 7, 10, 12, 15].filter((_, i) => !i || r() < 0.8).map(s => [s, 0.8, '*', s % 4 ? 0.5 : 0.8]),
};
// How the bass goes: [step, length, half tones above the root (or 'f' for the fifth), how loud]
const LINE = {
  whole: () => [[0, 15.5, 0, 0.8]],
  drone: () => [[0, 16, 0, 0.7]],
  halves: r => [
    [0, 7.5, 0, 0.8],
    [8, 7, r() < 0.4 ? 'f' : 0, 0.7],
  ],
  lazy: r => [[0, 5, 0, 0.9], r() < 0.6 ? [7, 2, 0, 0.6] : [6, 2, 'f', 0.6], [10, 4, 0, 0.7]],
  eighths: () => [0, 2, 4, 6, 8, 10, 12, 14].map(s => [s, 1.7, 0, s % 4 ? 0.65 : 0.85]),
  octaves: () => [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => [s, 1.5, i % 2 ? 12 : 0, 0.75]),
  push: r => [
    [0, 3, 0, 0.9],
    [3, 3, 0, 0.7],
    [6, 2, 'f', 0.7],
    [10, 3, 0, 0.75],
    ...(r() < 0.5 ? [[14, 2, 12, 0.6]] : []),
  ],
  offbeat: () => [2, 6, 10, 14].map(s => [s, 1.8, 0, 0.85]),
  rumble: () => [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map(s => [s, 0.9, 0, s % 4 === 2 ? 0.8 : 0.5]),
  heart: () => [
    [0, 2.5, 0, 0.9],
    [3, 3, 0, 0.6],
  ],
  reese: r => [
    [0, 6, 0, 0.9],
    [6, 4, r() < 0.5 ? 'f' : 0, 0.7],
    [10, 5.5, r() < 0.4 ? 12 : 0, 0.75],
  ],
  trap: r => [[0, 5, 0, 1], ...(r() < 0.6 ? [[6, 3, 0, 0.8]] : []), [10, 5, r() < 0.3 ? 'f' : 0, 0.9]],
  funk: r =>
    [
      [0, 1.6, 0, 1],
      [3, 0.8, 0, 0.6],
      [4, 1, 12, 0.8],
      [6, 1, 10, 0.6],
      [7, 1, 0, 0.7],
      [10, 1.4, 'f', 0.8],
      [12, 0.8, 0, 0.6],
      [14, 1, 12, 0.75],
    ].filter((_, i) => !i || r() < 0.78),
};
export function generate(x, file, progress = () => {}) {
  const p = spec(x),
    s = STYLES[p.style],
    energy = p.energy ? LEVELS[p.energy] : s.energy,
    busy = p.busy ? LEVELS[p.busy] : s.busy,
    step = 60 / p.bpm / 4,
    // Whole groups of four bars, as near to the length as they come
    bars = Math.max(4, Math.round(p.seconds / (step * 16) / 4) * 4),
    N = Math.round(bars * 16 * step * R),
    dry = [new Float32Array(N), new Float32Array(N)],
    beat = [new Float32Array(N), new Float32Array(N)],
    send = new Float32Array(N),
    on = new Set(p.parts),
    cache = new Map(),
    dark = p.mood === 'dark',
    scale = s.scale && (dark || s.scale.length < 6) ? s.scale : dark ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11],
    root = 48 + KEYS.indexOf(p.key) - (KEYS.indexOf(p.key) > 6 ? 12 : 0),
    tone = d => root + scale[((d % scale.length) + scale.length) % scale.length] + 12 * Math.floor(d / scale.length),
    r0 = chance(p.seed, 'song ' + p.style);
  // Notes wrap around the end, so the piece repeats without a seam
  const add = (bus, a, t, g, pan = 0.5, wet = 0) => {
    const at = Math.round(t * R),
      l = g * Math.cos((pan * Math.PI) / 2) * 1.4,
      r = g * Math.sin((pan * Math.PI) / 2) * 1.4,
      w = g * wet;
    for (let i = 0, k = ((at % N) + N) % N; i < a.length; i++) {
      bus[0][k] += a[i] * l;
      bus[1][k] += a[i] * r;
      if (w) send[k] += a[i] * w;
      if (++k === N) k = 0;
    }
  };
  const note = (name, midi, steps) => {
    const [tail, f] = SOUNDS[name],
      len = Math.min(24, steps * step + tail),
      k = [name, midi, Math.round(len * 1000)].join();
    if (!cache.has(k)) cache.set(k, f(hz(midi), len, chance(p.seed, k)));
    return cache.get(k);
  };
  // ---- the plan of the piece: two chord rows, and which parts play in which group of four bars
  const rows = [r0.of(s.prog), r0.of(s.prog)].map(t => t.split(' ').map(Number)),
    turns = bars / 4,
    second = i => turns > 3 && i % 4 === 2,
    level = i => {
      if (turns < 3) return 1;
      const k = i / turns;
      if (s.grows) return 0.45 + 0.55 * Math.min(1, k * 1.5) * (i === turns - 1 ? 0.6 : 1);
      return i === 0 ? 0.55 : i % 8 === 5 ? 0.6 : 1; // a quiet beginning, and a breath now and then
    },
    pick = (part, list) => list?.length && chance(p.seed, 'sound ' + part).of(list),
    use = Object.fromEntries(
      ['pad', 'chords', 'melody', 'bass'].map(k => [
        k,
        on.has(k) && (pick(k, s[k]) || { pad: 'warm', chords: 'epiano', melody: 'bell', bass: 'sub' }[k]),
      ]),
    ),
    comp = COMP[pick('comp', s.comp) || 'held'],
    line = pick('line', s.line) || 'whole',
    beats = BEATS[pick('beats', s.beats) || 'claps'],
    late = q =>
      Math.round(q) % 4 === 2 || (s.swing > 0.2 && Math.round(q) % 4 === 3)
        ? (s.swing || 0) * 4 * 0.5
        : Math.round(q) % 2
          ? (s.swing || 0) * 1.2
          : 0,
    at = (bar, q) => (bar * 16 + q + late(q)) * step;
  // Chords near each other: every note goes to the nearest place in the middle of the keyboard
  let last = null;
  const chords = Array.from({ length: bars }, (_, b) => {
    const row = rows[second(Math.floor(b / 4)) ? 1 : 0],
      d = row[b % 4],
      n = Math.max(3, Math.min(s.more, 5)),
      notes = [0, 2, 4, 6, 8].slice(0, n).map(k => tone(d + k)),
      center = last ? last.reduce((a, v) => a + v, 0) / last.length : 60 + r0() * 4;
    const v = notes
      .map(m => {
        while (m < center - 7) m += 12;
        while (m > center + 7) m -= 12;
        return m;
      })
      .toSorted((a, c) => a - c)
      .filter((m, i, l) => !i || m !== l[i - 1]);
    last = v.map(m => m + (64 - center) * 0.12); // do not wander away
    return { d, notes: v, low: tone(d) };
  });
  progress(0.1);
  // ---- background
  if (use.pad)
    for (let b = 0; b < bars; b++) {
      // the same chord twice is one long chord
      if (b && chords[b].d === chords[b - 1].d && b % 4) continue;
      let k = 1;
      while (b + k < bars && (b + k) % 4 && chords[b + k].d === chords[b].d) k++;
      const l = 0.75 + 0.25 * level(Math.floor(b / 4)),
        g = 0.085 * (s.padLevel || 1) * l;
      chords[b].notes
        .slice(0, 4)
        .forEach((m, i) => add(dry, note(use.pad, m, 16 * k), at(b, 0), g, 0.25 + 0.17 * i, 0.5));
    }
  progress(0.25);
  // ---- chords
  if (use.chords) {
    const r = chance(p.seed, 'comp'),
      shapes = [comp(r), comp(r)],
      soft = { muted: 1.15, guitar: 1, strings: 0.55, saw: 0.42, organ: 0.45, square: 0.36 }[use.chords] || 0.85;
    for (let b = 0; b < bars; b++) {
      const l = level(Math.floor(b / 4)),
        { notes } = chords[b],
        play = shapes[b % 4 === 3 ? 1 : 0];
      for (const [q, len, which, g] of play) {
        if (q && busy < 0.35 && r() > busy + 0.45) continue;
        const list = which === '*' ? notes : [notes[which % notes.length] + (which >= notes.length ? 12 : 0)],
          human = 0.88 + 0.24 * r();
        list.forEach((m, i) =>
          add(
            dry,
            note(use.chords, m, len),
            at(b, q) + (which === '*' ? i * 0.006 : 0),
            (0.17 * soft * g * human * (0.7 + 0.3 * l)) / (which === '*' ? Math.sqrt(list.length) * 0.75 : 1),
            0.35 + (0.3 * i) / Math.max(1, list.length - 1 || 1),
            s.room * 0.7,
          ),
        );
      }
    }
  }
  progress(0.45);
  // ---- melody: a short thought that comes back, a little changed
  if (use.melody) {
    const r = chance(p.seed, 'melody'),
      thought = () => {
        const out = [];
        let d = r.of([0, 2, 4]) + scale.length;
        for (let q = 0; q < 32;) {
          const strong = q % 8 === 0,
            go = strong ? 0.55 + busy * 0.4 : q % 4 === 0 ? 0.25 + busy * 0.5 : busy * 0.5;
          if (r() < go) {
            const len = r.of(busy > 0.6 ? [1, 2, 2, 3, 4] : busy > 0.35 ? [2, 2, 4, 4, 6] : [4, 6, 8, 12]);
            out.push({ q, len, d, strong });
            d += r.of([-2, -1, -1, 1, 1, 2, r() < 0.3 ? 4 : 1]);
            d = Math.max(scale.length - 3, Math.min(scale.length * 2, d));
            q += len;
          } else q += 2;
        }
        return out;
      },
      A = thought(),
      B = thought(),
      high =
        {
          flute: 12,
          bell: 12,
          glass: 12,
          square: 12,
          thin: 12,
          piano: 12,
          epiano: 12,
          lead: 0,
          horn: 0,
          bowl: 0,
          strings: 12,
          guitar: 0,
          organ: 12,
        }[use.melody] ?? 12,
      soft =
        { lead: 0.6, square: 0.42, thin: 0.42, horn: 0.6, organ: 0.45, strings: 0.6, glass: 0.7, bowl: 0.9 }[
          use.melody
        ] || 0.85;
    for (let b = 0; b < bars; b += 2) {
      const turn = Math.floor(b / 4),
        l = level(turn);
      if (turns > 2 && (turn === 0 || (turn % 4 === 3 && b % 4 === 0 && busy < 0.7))) continue; // music needs rests
      for (const n of second(turn) ? B : A) {
        const bar = b + Math.floor(n.q / 16),
          c = chords[bar],
          vary = b % 8 >= 4 && r() < 0.25;
        if (vary && r() < 0.4) continue;
        let m = tone(n.d + (vary ? r.of([-1, 1]) : 0)) + high;
        if (n.strong || n.len > 4) {
          // long notes belong to the chord
          const near = c.notes
            .flatMap(v => [v - 12, v, v + 12, v + 24])
            .toSorted((a, z) => Math.abs(a - m) - Math.abs(z - m))[0];
          if (Math.abs(near - m) <= 3) m = near;
        }
        const g = 0.17 * soft * (n.strong ? 1 : 0.8) * (0.85 + 0.3 * r()) * (0.6 + 0.4 * l),
          pan = 0.4 + 0.2 * r(),
          a = note(use.melody, m, n.len);
        add(dry, a, at(bar, n.q % 16), g, pan, s.room);
        if (s.room > 0.2) add(dry, a, at(bar, n.q % 16) + step * 3, g * 0.22, 1 - pan, s.room * 0.5);
      }
    }
  }
  progress(0.6);
  // ---- bass
  if (use.bass) {
    const r = chance(p.seed, 'bass');
    let was = null;
    const shapes = LINE[line] && [LINE[line](r), LINE[line](r)];
    for (let b = 0; b < bars; b++) {
      const l = level(Math.floor(b / 4)),
        c = chords[b],
        low = c.low - (c.low > 52 ? 24 : 12),
        fifth = tone(c.d + 4) - c.low,
        next = chords[(b + 1) % bars].low;
      if (line === 'walk') {
        const to = next - (next > 52 ? 24 : 12),
          walk = [low, low + (tone(c.d + 2) - c.low), low + fifth, to + (r() < 0.5 ? 1 : -1)];
        if (r() < 0.4) walk[1] = low + (tone(c.d + 1) - c.low);
        walk.forEach((m, i) => add(dry, note(use.bass, m, 3.6), at(b, i * 4), 0.3 * (i % 2 ? 0.85 : 1), 0.5, 0.06));
        continue;
      }
      if (line === 'drone' && was === c.d && b % 4) continue;
      was = c.d;
      const long = line === 'drone' ? 4 - (b % 4) : 1;
      for (const [q, len, up, g] of shapes[b % 4 === 3 ? 1 : 0])
        add(
          dry,
          note(use.bass, low + (up === 'f' ? fifth : up), long > 1 ? 16 * long : len),
          at(b, q),
          0.3 *
            g *
            ({ sub: 0.5, synth: 0.62, bow: 0.4, slap: 0.95, long808: 0.8, triangle: 0.7, piano: 0.8 }[use.bass] ||
              0.9) *
            (0.75 + 0.25 * l),
          0.5,
          0.03,
        );
    }
  }
  progress(0.75);
  // ---- drums
  if (on.has('drums')) {
    const r = chance(p.seed, 'drums'),
      kit = KITS[s.kit || 'soft'](chance(p.seed, 'kit')),
      loud = 0.45 + 0.55 * energy,
      G = { k: 0.55, s: 0.34, c: 0.3, h: 0.16, o: 0.15, p: 0.16 },
      P = { k: 0.5, s: 0.5, c: 0.52, h: 0.62, o: 0.38, p: 0.3 },
      ghosts = Array.from({ length: 16 }, () => r() < 0.12 + busy * 0.2);
    for (let b = 0; b < bars; b++) {
      const turn = Math.floor(b / 4),
        l = level(turn);
      if (turns > 2 && turn === 0 && b % 4 < 2 && !['clock', 'heart'].includes(s.beats?.[0])) continue;
      const end = b % 8 === 7 && energy > 0.3;
      beats.forEach((t, i) => {
        if (l < 0.6 && i > 1) return;
        for (let q = 0; q < 16; q++) {
          let c = t[q];
          if (c === '.' && i === beats.length - 1 && ghosts[q] && energy > 0.35 && kit.h) c = r() < 0.5 ? 'h' : '.';
          if (c === '.') continue;
          const k = c.toLowerCase(),
            a = kit[k] || kit.s;
          if (end && q > 11 && k !== 'k') continue;
          add(
            beat,
            a,
            at(b, q) + (r() - 0.5) * 0.004,
            G[k] * loud * (c === k ? 0.6 : 1) * (0.85 + 0.3 * r()),
            P[k],
            k === 'k' ? 0.02 : s.room * 0.35,
          );
        }
      });
      if (end)
        for (const q of [12, 13, 14, 15])
          if (r() < 0.75)
            add(
              beat,
              kit[r() < 0.6 ? 's' : 'p'],
              at(b, q),
              0.2 * loud * (0.6 + (q - 11) * 0.1),
              0.3 + 0.1 * (q - 11),
              s.room * 0.3,
            );
    }
  }
  progress(0.85);
  // The other sounds duck under every beat, as dance music does
  if (s.pump && on.has('drums')) {
    const n = Math.round(step * 4 * R);
    for (let i = 0; i < N; i++) {
      const g = 1 - s.pump * Math.exp(-((i % n) / n) * 5);
      dry[0][i] *= g;
      dry[1][i] *= g;
    }
  }
  // A room: twice around, so the end already sounds in the beginning
  if (s.room) {
    const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((n, i) => ({
        d: new Float32Array(n + (i % 2) * 23),
        k: 0,
        y: 0,
        side: i % 2,
      })),
      all = [225, 556].map(n => [0, 23].map(m => ({ d: new Float32Array(n + m), k: 0 }))),
      hold = 0.74 + 0.18 * s.room;
    for (let turn = 0; turn < 2; turn++)
      for (let i = turn ? 0 : Math.max(0, N - 5 * R); i < N; i++) {
        const o = [0, 0];
        for (const c of combs) {
          const v = c.d[c.k];
          c.y += 0.45 * (v - c.y);
          c.d[c.k] = send[i] + c.y * hold;
          if (++c.k === c.d.length) c.k = 0;
          o[c.side] += v;
        }
        for (const a of all)
          for (let e = 0; e < 2; e++) {
            const b = a[e],
              v = b.d[b.k];
            b.d[b.k] = o[e] + v * 0.5;
            if (++b.k === b.d.length) b.k = 0;
            o[e] = v - o[e] * 0.5;
          }
        if (turn) {
          dry[0][i] += o[0] * 0.22;
          dry[1][i] += o[1] * 0.22;
        }
      }
  }
  let top = 0;
  const y = [0, 0],
    k0 = s.dull ? 1 - Math.exp((-TAU * 7000 * (1 - s.dull * 0.4)) / R) : 1;
  for (let e = 0; e < 2; e++) {
    // warmed up with the end, again for the seam
    for (let i = N - 2000; i < N; i++) y[e] += k0 * (dry[e][i] + beat[e][i] - y[e]);
    for (let i = 0; i < N; i++) {
      y[e] += k0 * (dry[e][i] + beat[e][i] - y[e]);
      top = Math.max(top, Math.abs((dry[e][i] = Math.tanh(y[e] * 1.15))));
    }
  }
  const k = top ? 0.84 / top : 0,
    b = Buffer.alloc(44 + N * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + N * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(R, 24);
  b.writeUInt32LE(R * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    b.writeInt16LE((dry[0][i] * k * 32767) | 0, 44 + i * 4);
    b.writeInt16LE((dry[1][i] * k * 32767) | 0, 46 + i * 4);
  }
  writeFileSync(file, b);
  progress(1);
  return { ...p, seconds: Math.round((N / R) * 100) / 100, sounds: use };
}
