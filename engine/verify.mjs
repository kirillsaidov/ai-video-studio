// Checks a finished video file itself, for both kinds of video. Returns a list of problems.
import fs from 'fs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import { layout, dims, sizesOf } from './layout.mjs';
import * as Out from './output.mjs';
import { run } from './media.mjs';
import { loudness } from './mix.mjs';
export async function verify(n) {
  const V = L.dir(n) + '/output',
    bad = [],
    o = Out.usual(n),
    film = L.kind(n) === 'footage',
    e = film && E.load(n),
    want = film ? layout(e).duration : L.timings(n).reduce((a, s) => a + Math.round(s.duration * o.fps) / o.fps, 0),
    files = film
      ? sizesOf(e).map((s, i) => [i ? 'final-tall.mp4' : 'final.mp4', dims(s, o.size)])
      : [['final.mp4', dims('wide', o.size)]];
  await Promise.all(
    files.map(async ([f, [w, h]]) => {
      const p = `${V}/${f}`;
      if (!fs.existsSync(p)) {
        bad.push(`${f} is missing.`);
        return;
      }
      const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', p])),
        v = j.streams.find(s => s.codec_type === 'video'),
        a = j.streams.find(s => s.codec_type === 'audio'),
        d = +j.format.duration;
      if (!v || v.width !== w || v.height !== h) bad.push(`${f} should be ${w}x${h}.`);
      const rate = v && (([p, q]) => p / (q || 1))(v.avg_frame_rate.split('/'));
      if (v && Math.abs(rate - o.fps) > 0.1)
        bad.push(`${f} has ${rate.toFixed(1)} pictures per second instead of ${o.fps}. Make the video again.`);
      if (!a) bad.push(`${f} has no sound.`);
      if (Math.abs(d - want) > 0.3)
        bad.push(`${f} is ${d.toFixed(1)} s long, but should be ${want.toFixed(1)} s. Make the video again.`);
      let log = '';
      await run(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i',
          p,
          '-vf',
          'scale=320:-2,blackdetect=d=2:pix_th=0.03:pic_th=0.995',
          '-af',
          'silencedetect=n=-55dB:d=6',
          '-f',
          'null',
          '-',
        ],
        { onLine: l => (log += l + '\n') },
      );
      if (film)
        for (const m of log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g))
          bad.push(`${f} is black from ${(+m[1]).toFixed(1)} to ${(+m[2]).toFixed(1)} s.`);
      for (const m of log.matchAll(/silence_start: ([\d.-]+)/g))
        bad.push(`${f} has no sound for more than 6 seconds from ${Math.max(0, +m[1]).toFixed(1)} s.`);
      if (a) {
        const lu = +(await loudness(p)).input_i;
        if (!film && (lu < -17 || lu > -11)) bad.push(`${f} has a loudness of ${lu} LUFS instead of about -14.`);
        if (film && lu > -10) bad.push(`${f} is too loud (${lu} LUFS).`);
      }
    }),
  );
  if (!film && !fs.existsSync(V + '/captions.srt')) bad.push('captions.srt is missing.');
  return bad;
}
export function publishProblems(n) {
  let p = {};
  if (fs.existsSync(L.dir(n) + '/publish.json'))
    try {
      p = JSON.parse(fs.readFileSync(L.dir(n) + '/publish.json', 'utf8'));
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw Error('it is not an object');
    } catch (e) {
      return [`publish.json cannot be read: ${e.message}`];
    }
  const wrong = [
    ...['title', 'description']
      .filter(k => p[k] !== undefined && typeof p[k] !== 'string')
      .map(k => `"${k}" in publish.json must be text.`),
    ...(p.tags === undefined || (Array.isArray(p.tags) && p.tags.every(t => typeof t === 'string'))
      ? []
      : ['"tags" in publish.json must be a list of texts.']),
  ];
  if (wrong.length) return wrong;
  const bad = [],
    ch = fs.existsSync(L.dir(n) + '/output/chapters.txt')
      ? fs.readFileSync(L.dir(n) + '/output/chapters.txt', 'utf8')
      : '',
    tags = (p.tags || []).join(', ');
  if (!p.title?.trim()) bad.push('publish.json has no title.');
  else if (p.title.length > 100) bad.push('The title is longer than 100 characters.');
  if (!p.description?.trim()) bad.push('publish.json has no description.');
  else if (p.description.length + ch.length + 2 > 5000)
    bad.push('The description with chapters is longer than 5000 characters.');
  if (tags.length > 500) bad.push('The tags are longer than 500 characters.');
  if (/[<>]/.test((p.title || '') + (p.description || '')))
    bad.push('YouTube does not allow < or > in the title and description.');
  if (!fs.existsSync(L.dir(n) + '/output/thumbnail.png')) bad.push('There is no thumbnail yet.');
  return bad;
}
