// Simple background music made on this computer: no key, no licence questions. The same style and seed give the same piece.
import { writeFileSync } from 'fs';
export const STYLES = {
  ambient: {
    bpm: 60,
    chords: [
      [57, 60, 64, 71],
      [53, 57, 60, 67],
      [48, 55, 64, 71],
      [55, 59, 62, 69],
    ],
    pad: 0.5,
    pluck: 0.1,
    bass: 0.18,
    drums: 0,
  },
  lofi: {
    bpm: 76,
    chords: [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [48, 52, 55, 59],
    ],
    pad: 0.22,
    pluck: 0.24,
    bass: 0.3,
    drums: 0.5,
    swing: 0.16,
  },
  calm: {
    bpm: 84,
    chords: [
      [48, 55, 60, 64],
      [45, 52, 57, 60],
      [53, 57, 60, 65],
      [55, 59, 62, 67],
    ],
    pad: 0.26,
    pluck: 0.3,
    bass: 0.22,
    drums: 0,
  },
  energetic: {
    bpm: 118,
    chords: [
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [48, 52, 55, 60],
      [55, 59, 62, 67],
    ],
    pad: 0.2,
    pluck: 0.26,
    bass: 0.42,
    drums: 0.9,
  },
};
export function generate(style, seconds, seed, file) {
  const s = STYLES[style];
  if (!s) throw Error('Styles: ' + Object.keys(STYLES).join(', '));
  const R = 44100,
    beat = 60 / s.bpm,
    bars = Math.max(4, Math.round(seconds / (beat * 4) / 4) * 4),
    N = Math.round(bars * 4 * beat * R),
    L = new Float32Array(N),
    Rr = new Float32Array(N);
  let q = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => {
      q ^= q << 13;
      q ^= q >>> 17;
      q ^= q << 5;
      return (q >>> 0) / 4294967296;
    },
    hz = m => 440 * 2 ** ((m - 69) / 12);
  // notes wrap around the end, so the piece loops without a seam
  const add = (t, len, f) => {
    const a = Math.round(t * R),
      n = Math.round(len * R);
    for (let i = 0; i < n; i++) {
      const [l, r] = f(i / R),
        k = (((a + i) % N) + N) % N;
      L[k] += l;
      Rr[k] += r;
    }
  };
  const pad = (t, len, m, g) => {
    const f = hz(m),
      d = 1 + 0.0025 * (1 + rnd()),
      p = rnd() * 6,
      w = 2 * Math.PI;
    add(t, len + 1.6, x => {
      const e = Math.min(1, x / 1.4) * Math.min(1, Math.max(0, (len + 1.6 - x) / 1.6)),
        v = 0.85 + 0.15 * Math.sin(x * 0.7 + p),
        o = h => Math.sin(w * f * x * h) + 0.32 * Math.sin(w * f * 2 * x * h) + 0.1 * Math.sin(w * f * 3 * x * h);
      return [g * e * v * o(1), g * e * v * o(d)];
    });
  };
  const pluck = (t, m, g) => {
    const f = hz(m),
      pan = 0.35 + 0.3 * rnd(),
      w = 2 * Math.PI;
    for (const [dl, k] of [
      [0, 1],
      [beat * 0.75, 0.32],
      [beat * 1.5, 0.12],
    ])
      add(t + dl, 1.6, x => {
        const e = Math.min(1, x / 0.006) * Math.exp(-x * 3.4),
          v =
            g *
            k *
            e *
            (Math.sin(w * f * x) +
              0.35 * Math.exp(-x * 6) * Math.sin(w * f * 2 * x) +
              0.12 * Math.exp(-x * 12) * Math.sin(w * f * 4 * x));
        return [v * (1 - pan) * 1.4, v * pan * 1.4];
      });
  };
  const bass = (t, len, m, g) => {
    const f = hz(m);
    add(t, len, x => {
      const e = Math.min(1, x / 0.015) * Math.min(1, (len - x) / 0.05) * Math.exp(-x * 0.8),
        v = g * e * (Math.sin(2 * Math.PI * f * x) + 0.22 * Math.sin(4 * Math.PI * f * x));
      return [v, v];
    });
  };
  const kick = (t, g) =>
    add(t, 0.3, x => {
      const v = g * Math.exp(-x * 15) * Math.sin(2 * Math.PI * (48 * x + 9 * (1 - Math.exp(-x * 32))));
      return [v, v];
    });
  const noise = (t, len, g, dec, lp) => {
    let y = 0;
    add(t, len, x => {
      const n = rnd() * 2 - 1;
      y += lp * (n - y);
      const v = g * Math.exp(-x * dec) * (lp < 0.5 ? y * 2 : n - y);
      return [v, v * 0.9];
    });
  };
  for (let b = 0; b < bars; b++) {
    const t = b * 4 * beat,
      ch = s.chords[b % 4],
      full = b % 16 >= 4 || bars < 8;
    ch.forEach(m => pad(t, 4 * beat, m, s.pad * 0.11));
    bass(t, beat * (s.drums > 0.7 ? 0.9 : 3.6), ch[0] - 12, s.bass * 0.5);
    if (s.drums > 0.7) for (const k of [1, 1.5, 2, 3, 3.5]) bass(t + k * beat, beat * 0.45, ch[0] - 12, s.bass * 0.4);
    for (let e = 0; e < 8; e++)
      if (rnd() < (s.drums > 0.7 ? 0.62 : 0.42)) {
        const m = ch[(rnd() * 4) | 0] + 12 * (rnd() < 0.35 ? 2 : 1);
        pluck(t + (e / 2 + (e % 2 ? s.swing || 0 : 0)) * beat, m, s.pluck * (0.55 + 0.45 * rnd()) * 0.42);
      }
    if (s.drums && full) {
      const g = s.drums;
      if (g > 0.7) for (let k = 0; k < 4; k++) kick(t + k * beat, 0.42 * g);
      else {
        kick(t, 0.5 * g);
        kick(t + 2.5 * beat, 0.4 * g);
      }
      for (const k of [1, 3]) noise(t + k * beat, 0.2, 0.28 * g, 24, 0.32);
      for (let e = 0; e < 8; e++)
        noise(t + (e / 2 + (e % 2 ? s.swing || 0 : 0)) * beat, 0.05, (e % 2 ? 0.09 : 0.055) * g, 75, 0.6);
    }
  }
  let top = 0;
  for (let i = 0; i < N; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(Rr[i]));
  const k = 0.8 / top,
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
    b.writeInt16LE((L[i] * k * 32767) | 0, 44 + i * 4);
    b.writeInt16LE((Rr[i] * k * 32767) | 0, 46 + i * 4);
  }
  writeFileSync(file, b);
  return N / R;
}
