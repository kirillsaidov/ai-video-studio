// What a finished video file looks like: size, pictures per second, quality and format. The project says what is usual; an export can differ.
import * as L from './lib.mjs';
import * as O from './options.mjs';
import { dims, sizesOf } from './layout.mjs';
const CRF = { h264: { small: 23, standard: 17, high: 13 }, h265: { small: 27, standard: 21, high: 17 } };
export const usual = n => ({
  size: O.value(n, 'size'),
  fps: O.value(n, 'fps'),
  quality: O.value(n, 'quality'),
  codec: O.value(n, 'codec'),
});
export function spec(n, x = {}) {
  const u = usual(n),
    s = {
      ...u,
      ...O.checkAll(
        Object.fromEntries(['size', 'fps', 'quality', 'codec'].filter(k => x[k] !== undefined).map(k => [k, x[k]])),
      ),
    };
  return { ...s, main: Object.keys(u).every(k => u[k] === s[k]) };
}
// final.mp4 is the project's video; exports with other values sit beside it
export const suffix = s =>
  s.main
    ? ''
    : `-${s.size}p${s.fps}${s.quality === 'standard' ? '' : '-' + s.quality}${s.codec === 'h265' ? '-h265' : ''}`;
export const fileName = (s, tall) => `final${tall ? '-tall' : ''}${suffix(s)}.mp4`;
export const FILE = /^final(-tall)?(-\d+p\d+(-small|-high)?(-h265)?)?\.mp4$/;
export const TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
export const encoder = s => [
  ...(s.codec === 'h265'
    ? [
        '-c:v',
        'libx265',
        '-preset',
        'fast',
        '-tag:v',
        'hvc1',
        '-x265-params',
        'log-level=error:colorprim=bt709:transfer=bt709:colormatrix=bt709',
      ]
    : ['-c:v', 'libx264', '-preset', 'fast']),
  '-crf',
  String(CRF[s.codec][s.quality]),
  '-pix_fmt',
  'yuv420p',
  ...TAGS,
  '-r',
  String(s.fps),
  '-video_track_timescale',
  String(s.fps * 512),
  '-an',
];
// A rough size in bytes, from what such videos usually need
export function estimate(n, s, seconds) {
  const film = L.kind(n) === 'footage',
    px = dims('wide', s.size).reduce((a, b) => a * b),
    bits =
      px ** 0.82 *
      s.fps ** 0.6 *
      (film ? 0.62 : 0.115) *
      { small: 0.5, standard: 1, high: 1.75 }[s.quality] *
      (s.codec === 'h265' ? 0.62 : 1);
  return Math.round(((bits + 192000) * seconds) / 8);
}
