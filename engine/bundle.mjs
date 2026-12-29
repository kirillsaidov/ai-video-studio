// What can be downloaded together: the whole project, or everything for YouTube
import fs from 'fs';
import * as L from './lib.mjs';
import * as E from './edit.mjs';
import * as F from './film.mjs';
import * as G from './generate.mjs';
import * as O from './options.mjs';
import * as Out from './output.mjs';
import * as Lib from './library.mjs';
export const outputs = n => {
  const d = L.dir(n) + '/output',
    l = fs.existsSync(d) ? fs.readdirSync(d) : [];
  return [
    ...l.filter(f => Out.FILE.test(f)).sort((a, b) => a.length - b.length || a.localeCompare(b)),
    ...['captions.srt', 'chapters.txt', 'thumbnail.png'].filter(f => l.includes(f)),
  ];
};
export const publish = n => {
  let x = {};
  try {
    x = JSON.parse(fs.readFileSync(L.dir(n) + '/publish.json'));
  } catch {}
  return {
    title: String(x.title || ''),
    description: String(x.description || ''),
    tags: Array.isArray(x.tags) ? x.tags.map(String) : [],
  };
};
export const chapters = (T, fps = 30) => {
  let t = 0;
  return T.map(s => {
    const l = `${L.mmss(t)} ${s.title.replace(/^\d+\.\s*/, '')}`;
    t += Math.round(s.duration * fps) / fps;
    return l;
  }).join('\n');
};
export const name = (n, what) => L.fileName(n) + (what === 'project' ? '-project' : '') + '.zip';
export function files(n, what, footage = true) {
  const D = L.dir(n);
  if (what === 'project') return Lib.pack(n, { footage });
  if (what !== 'youtube') throw Error('There is no such download.');
  if (!fs.existsSync(D + '/output/final.mp4')) throw Error('Make the video first.');
  const p = publish(n),
    text = `TITLE\n${p.title}\n\nDESCRIPTION\n${p.description}\n\n${L.kind(n) === 'footage' ? F.chapters(E.load(n)).trim() : chapters(L.timings(n), O.value(n, 'fps'))}\n\nTAGS\n${p.tags.join(', ')}\n${G.used(n).length ? '\nThis video contains generated pictures or clips. If they look real, answer "Yes" under "Altered content" when you upload.\n' : ''}`;
  return [
    ...outputs(n)
      .filter(f => !Out.FILE.test(f) || /^final(-tall)?\.mp4$/.test(f))
      .map(f => ({
        name: f === 'final.mp4' ? L.fileName(n) + '.mp4' : f === 'final-tall.mp4' ? L.fileName(n) + '-vertical.mp4' : f,
        file: `${D}/output/${f}`,
      })),
    { name: 'youtube.txt', data: Buffer.from(text) },
    ...(L.kind(n) === 'footage' ? [] : [{ name: 'script.md', file: D + '/SCRIPT.md' }]),
  ];
}
