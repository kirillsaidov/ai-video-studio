// The last step for sound, the same for both kinds of video: clean voice, YouTube's loudness (-14 LUFS), and music that gets quieter under sound.
// The music comes from film.mjs as one file as long as the video, at -20 LUFS where it plays.
import fs from 'fs';
import { spawn } from 'child_process';
const RATE = 48000;
const ff = (args, o = {}) =>
  new Promise((ok, no) => {
    let e = '';
    const c = spawn('ffmpeg', ['-hide_banner', '-y', ...args]);
    c.stderr.on('data', d => (e = (e + d).slice(-20000)));
    c.on('error', no);
    c.on('close', k => (k ? no(Error(e.trim().split('\n').slice(-3).join('\n'))) : ok(e)));
  });
// remove rumble and steady noise, even out the level
export const TIDY = 'highpass=f=75,afftdn=nr=10:nf=-45,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=160';
export async function loudness(file, pre = 'anull') {
  const log = await ff([
    '-nostats',
    '-i',
    file,
    '-vn',
    '-af',
    `${pre},loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json`,
    '-f',
    'null',
    '-',
  ]);
  return JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
}
export async function master({ picture, sound, seconds, music, level = -14, out, pre = 'anull', quiet = false }) {
  const m = await loudness(sound, pre),
    silent = !isFinite(+m.input_i) || +m.input_i < -65;
  if (silent && !quiet) throw Error('The recordings are silent. Check the microphone.');
  const goal = quiet ? Math.min(-14, +m.input_i + 22) : -14; // footage that is quiet all through is not blown up into noise
  const fixed = silent
    ? `aresample=${RATE},aformat=channel_layouts=stereo,volume=0`
    : `${pre},loudnorm=I=${goal.toFixed(1)}:TP=-1.5:LRA=9:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${goal === -14 ? m.target_offset : 0}:linear=true,aresample=${RATE},aformat=channel_layouts=stereo`;
  const end = ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', seconds.toFixed(3), '-movflags', '+faststart', out];
  if (music && fs.existsSync(music)) {
    // Under sound the music keeps its usual level. The nearer the sound comes to silence, the more the music takes its place.
    const under = silent ? 0 : Math.min(1, (+m.input_i + 65) / 15),
      gain = -14 + level * under + 20;
    await ff([
      '-i',
      picture,
      '-i',
      sound,
      '-i',
      music,
      '-filter_complex',
      `[1:a]${fixed},asplit[v][k];[2:a]aresample=${RATE},aformat=channel_layouts=stereo,atrim=0:${seconds.toFixed(3)},volume=${gain.toFixed(1)}dB[m];[m][k]sidechaincompress=threshold=0.02:ratio=1.45:attack=40:release=700[d];[v][d]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.84:level=false[a]`,
      '-map',
      '0:v',
      '-map',
      '[a]',
      ...end,
    ]);
  } else await ff(['-i', picture, '-i', sound, '-map', '0:v', '-map', '1:a', '-af', fixed, ...end]);
}
