// Everything that describes one video. It is chosen when the project is created and can be changed there later; it is never a studio setting.
// Used by the New video form, Project settings, scheduled orders, `node video.mjs new` and `project`, and MCP.
import fs from 'fs';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Styles from './styles.mjs';
export const SIZES = { 720: '720p', 1080: '1080p, Full HD', 1440: '1440p', 2160: '4K' },
  RATES = { 24: '24, like cinema', 25: '25', 30: '30', 50: '50', 60: '60, very smooth' },
  QUALITY = { small: 'Small file', standard: 'Standard', high: 'High' },
  CODECS = { h264: 'H.264, plays everywhere', h265: 'H.265, smaller file' },
  LANGUAGES = { auto: 'Detect', en: 'English', ru: 'Russian', kz: 'Kazakh' };
// kind: only for this kind of project. more = under "More options" in the form
export const OPTIONS = [
  {
    name: 'style',
    type: 'choice',
    get options() {
      return Object.fromEntries(Styles.list().map(s => [s.name, s.label]));
    },
    default: 'studio',
    label: 'Video style',
    help: 'How the video looks and how the AI makes it.',
  },
  {
    name: 'format',
    type: 'choice',
    options: { wide: 'Wide 16:9, for YouTube', tall: 'Vertical 9:16, for Shorts', both: 'Both' },
    default: 'wide',
    kind: 'footage',
    label: 'Shape',
    help: '',
  },
  { name: 'size', type: 'choice', options: SIZES, number: true, default: 1080, label: 'Size', help: '' },
  { name: 'fps', type: 'choice', options: RATES, number: true, default: 30, label: 'Pictures per second', help: '' },
  {
    name: 'quality',
    type: 'choice',
    options: QUALITY,
    default: 'standard',
    more: true,
    label: 'Quality',
    help: 'YouTube compresses videos again, so Standard is enough for it.',
  },
  {
    name: 'render3d',
    type: 'choice',
    options: { fast: 'Fast', realistic: 'Realistic, very slow without a graphics card' },
    default: 'fast',
    kind: 'script',
    more: true,
    label: '3D rendering',
    help: 'For scenes made with Blender. Fast draws them up to 1080p and 30 pictures per second.',
  },
  { name: 'codec', type: 'choice', options: CODECS, default: 'h264', more: true, label: 'Video format', help: '' },
  {
    name: 'voice',
    type: 'choice',
    options: { own: 'My own recordings', elevenlabs: 'ElevenLabs', openrouter: 'OpenRouter' },
    default: 'own',
    label: 'Voice',
    help: 'You can still record or generate any single sentence.',
  },
  {
    name: 'voice.model',
    type: 'text',
    default: '',
    pick: 'voice',
    when: { voice: ['elevenlabs', 'openrouter'] },
    label: 'Voice model',
    help: '',
  },
  {
    name: 'voice.voice',
    type: 'text',
    default: '',
    pick: 'voices',
    when: { voice: ['elevenlabs', 'openrouter'] },
    label: 'Which voice',
    help: 'With ElevenLabs, your own cloned voices are listed first.',
  },
  {
    name: 'voice.speed',
    type: 'number',
    min: 0.7,
    max: 1.2,
    step: 0.05,
    default: 1,
    more: true,
    when: { voice: ['elevenlabs', 'openrouter'] },
    label: 'Speaking speed',
    help: '1 is normal.',
  },
  {
    name: 'music.level',
    type: 'number',
    min: -40,
    max: 0,
    step: 1,
    default: -14,
    more: true,
    label: 'Music level under the voice, in dB',
    help: 'Lower is quieter.',
  },
  {
    name: 'pace',
    type: 'number',
    min: 90,
    max: 220,
    step: 5,
    default: 140,
    kind: 'script',
    more: true,
    label: 'Reading pace, in words per minute',
    help: '',
  },
  {
    name: 'language',
    type: 'choice',
    options: LANGUAGES,
    default: 'auto',
    kind: 'footage',
    more: true,
    label: 'Language spoken in the footage',
    help: 'Detect tries every language you downloaded.',
  },
  {
    name: 'repo',
    type: 'choice',
    get options() {
      return { '': 'None', ...Object.fromEntries(L.repos().map(r => [r, r])) };
    },
    default: '',
    kind: 'script',
    label: 'Repository it is about',
    help: '',
  },
];
const find = n => {
  const o = OPTIONS.find(o => o.name === n);
  if (!o) throw Error(`A project has no option "${n}". Options: ${OPTIONS.map(o => o.name).join(', ')}.`);
  return o;
};
const file = n => L.dir(n) + '/project.json',
  edit = n => L.dir(n) + '/edit.json',
  saved = n => C.readJson(file(n), {});
export const fits = (o, kind) => !o.kind || o.kind === kind;
// The value stored in project.json; voice is one object there and pace is called wpm
const read = (x, n, name) =>
  name === 'voice'
    ? x.voice?.provider || 'own'
    : name.startsWith('voice.')
      ? x.voice?.[name.slice(6)]
      : name === 'pace'
        ? x.wpm
        : name === 'music.level'
          ? x.music?.level
          : name === 'format'
            ? C.readJson(edit(n), {}).format
            : x[name];
export const values = n => {
  const x = saved(n),
    k = L.kind(n);
  return Object.fromEntries(OPTIONS.filter(o => fits(o, k)).map(o => [o.name, read(x, n, o.name) ?? o.default]));
};
export const value = (n, name) => read(saved(n), n, name) ?? find(name).default;
// kept = it was chosen before, for example in a project from another computer
export function check(name, v, kind, kept) {
  const o = find(name);
  if (kind && !fits(o, kind))
    throw Error(`${o.label} does not apply to a video ${kind === 'footage' ? 'from footage' : 'with a script'}.`);
  if (v === undefined || v === null || v === '') return o.default;
  if (name === 'style' && !kept) {
    const s = Styles.load(String(v));
    if (!s.missing && s.locked) throw Error(`The style "${s.label}" cannot be used yet. ${s.locked}`);
  }
  if (o.type === 'choice') {
    if (!Object.hasOwn(o.options, String(v)))
      throw Error(`${o.label}: choose one of ${Object.keys(o.options).filter(Boolean).join(', ')}.`);
    return o.number ? +v : String(v);
  }
  if (o.type === 'number') {
    v = typeof v === 'string' ? +v.replace(',', '.') : +v;
    if (!(v >= o.min && v <= o.max)) throw Error(`${o.label}: enter a number from ${o.min} to ${o.max}.`);
    return v;
  }
  v = String(v).trim();
  if (v.length > 200 || /[\x00-\x1f]/.test(v)) throw Error(`${o.label}: this text cannot be used.`);
  return v;
}
export const checkAll = (x, kind) =>
  Object.fromEntries(
    Object.entries(x || {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, check(k, v, kind)]),
  );
export async function set(n, x) {
  const kind = L.kind(n);
  // The page sends all options; a style that was chosen before stays, also when Blender is gone
  if (x?.style && x.style === value(n, 'style')) x = { ...x, style: undefined };
  x = checkAll(x, kind);
  if ((x['voice.model'] || x['voice.voice']) && x.voice === undefined && value(n, 'voice') === 'own')
    throw Error(
      'This video uses your own recordings. Choose a voice service too: voice=elevenlabs or voice=openrouter.',
    );
  if (x.format && x.format !== value(n, 'format'))
    await (await import('./edit.mjs')).apply(n, [{ op: 'format', value: x.format }]);
  write(n, x);
  return values(n);
}
// Without checks and history, for a project that was just created
export function write(n, x) {
  const p = saved(n);
  for (const [k, v] of Object.entries(x).sort(([a], [b]) => (b === 'voice') - (a === 'voice'))) {
    if (k === 'format') continue;
    if (k === 'voice') {
      if (v === 'own') delete p.voice;
      else
        p.voice =
          p.voice?.provider === v
            ? p.voice
            : { speed: 1, model: '', voice: '', ...(p.voice?.say ? { say: p.voice.say } : {}), provider: v };
    } else if (k.startsWith('voice.')) {
      if (p.voice) p.voice[k.slice(6)] = v;
    } else if (k === 'pace') p.wpm = v;
    else if (k === 'music.level') {
      if (p.music || v !== -14) p.music = { ...p.music, level: v };
    } else if (v === '' || (v === find(k).default && !(k in p))) delete p[k];
    else p[k] = v;
  }
  C.saveJson(file(n), p);
}
export const form = () => OPTIONS.map(o => ({ ...o, options: o.options }));
