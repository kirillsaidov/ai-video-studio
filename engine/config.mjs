// Settings and keys. This list makes the Settings page, `node video.mjs settings` and what the AI reads.
// What describes one video is not here: it is in the project, see options.mjs.
// Files: settings.json and keys.json (readable only by you), in DATA_DIR for the studio and the first user, in DATA_DIR/users/<name> for others.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AsyncLocalStorage } from 'async_hooks';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (fs.existsSync(ROOT + '/.env')) process.loadEnvFile(ROOT + '/.env'); // variables already set win
export const place = (v, d) => path.resolve(ROOT, (v || d).replace(/^~(?=\/|$)/, process.env.HOME || '~'));
// Whose work is being done. '' = the first user, whose files are directly in DATA_DIR and VIDEOS_DIR; others have folders of their own in there.
// The server answers several users at once; processes it starts get STUDIO_USER.
export const DATA = place(process.env.DATA_DIR, 'data');
const who = new AsyncLocalStorage();
// For a program that works for one user from start to end
export const enter = id => {
  if (id && !valid(id)) throw Error('Unknown user.');
  who.enterWith(id || '');
};
const valid = id => /^[a-z0-9][a-z0-9-]{0,39}$/.test(id);
export const asUser = (id, f) => {
  if (id && !valid(id)) throw Error('Unknown user.');
  return who.run(id || '', f);
};
export const user = () => who.getStore() ?? process.env.STUDIO_USER ?? '';
export const home = () => (user() ? `${DATA}/users/${user()}` : DATA);
export const readJson = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(f));
  } catch {
    return d;
  }
};
export const saveJson = (f, x, mode) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const t = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(t, JSON.stringify(x, null, 1) + '\n', mode ? { mode } : {});
  fs.renameSync(t, f);
};

// Only one process at a time changes a file. A lock left behind by a crash is removed after ten seconds.
export async function locked(d, f) {
  fs.mkdirSync(path.dirname(d), { recursive: true });
  for (;;) {
    try {
      fs.mkdirSync(d);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const s = fs.statSync(d, { throwIfNoEntry: false });
      if (s && Date.now() - s.mtimeMs > 10000) {
        try {
          fs.rmdirSync(d);
        } catch {}
        continue;
      }
      await new Promise(r => setTimeout(r, 20 + Math.random() * 30));
    }
  }
  try {
    return await f();
  } finally {
    try {
      fs.rmdirSync(d);
    } catch {}
  }
}
export const GROUPS = {
  assistant: 'AI assistant',
  voice: 'Generated voice',
  listen: 'Speech recognition',
  images: 'Images',
  video: 'Video clips',
  limits: 'Spending',
  schedule: 'Jobs',
  d: 'D compiler',
  blender: 'Blender',
  look: 'Appearance',
  studio: 'Studio',
};
export const DESIGNS = {
  default: 'Default',
  simple: 'Simple',
  terminal: 'Terminal',
  rainbow: 'Rainbow',
  nature: 'Nature',
  sunmoon: 'Sun & Moon',
  solaris: 'Solaris',
  retro: 'Retro',
  paper: 'Paper',
  contrast: 'High contrast',
  glass: 'Glass',
  brutalist: 'Brutalist',
  blueprint: 'Blueprint',
  newspaper: 'Newspaper',
  console: 'Console',
  sketch: 'Sketch',
};
// type: text | number | choice | yes. A number may be empty when `empty` says what that means. pick = the list of models that fits; auto = what an empty choice means.
// when = shown only with this value of another setting. studio = for everyone, so only an admin changes it.
// What an assistant may do by itself: [name, in words]. Used in Settings and for each project in its chat.
export const MODES = {
  plan: ['Plan only', 'Reads and proposes, changes nothing'],
  video: ['This video', "Changes this video with the studio's commands; everything else is refused"],
  auto: ['Auto', 'May do more. Claude judges each step itself and blocks risky ones'],
  full: ['Full access', 'Any command and any file, without asking'],
};
const FULL =
  'The AI can then read, change and delete everything that your user account can, also outside the studio, including saved keys. What it starts by itself is not held by your spending limit. Nobody asks you before.';
const modes = (...l) => ({
  type: 'choice',
  options: Object.fromEntries(l.map(k => [k, MODES[k][0]])),
  about: Object.fromEntries(l.map(k => [k, MODES[k][1]])),
  default: 'video',
  label: 'Permissions',
  help: 'What it may do without asking, in the chat and in its terminal. Each project can have others: choose them in its chat. A new job starts with the same choice, and keeps it.',
  person: true,
  warn: { full: FULL },
});
export const SETTINGS = [
  {
    name: 'assistant.tool',
    type: 'choice',
    options: { claude: 'Claude Code', opencode: 'OpenCode' },
    default: 'claude',
    label: 'Assistant',
    help: 'Works in the panel and does the jobs.',
  },
  {
    name: 'assistant.claude',
    type: 'choice',
    options: { '': 'Default of your plan', fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' },
    default: '',
    when: { 'assistant.tool': 'claude' },
    label: 'Model',
    help: 'Larger models think more thoroughly and use up a plan or a budget sooner. Each project can have another one: choose it in its chat.',
  },
  { name: 'assistant.claude.mode', when: { 'assistant.tool': 'claude' }, ...modes('plan', 'video', 'auto', 'full') },
  {
    name: 'assistant.model',
    type: 'text',
    default: '',
    pick: 'chat',
    when: { 'assistant.tool': 'opencode' },
    label: 'Model',
    help: 'An OpenRouter model. It must be able to see images, or it cannot check pictures and footage.',
  },
  { name: 'assistant.opencode.mode', when: { 'assistant.tool': 'opencode' }, ...modes('plan', 'video', 'full') },
  {
    name: 'listen.provider',
    type: 'choice',
    options: { off: 'Off', vosk: 'Vosk, free, on this computer', openrouter: 'OpenRouter, paid' },
    default: 'off',
    label: 'Speech recognition',
    help: 'Finds out what people say in your footage, and lets you speak to the AI in the chat. Recording from a script never uses it.',
  },
  {
    name: 'listen.size',
    type: 'choice',
    options: { best: 'The most accurate one downloaded', small: 'Small, fast', large: 'Large, accurate' },
    default: 'best',
    when: { 'listen.provider': 'vosk' },
    label: 'Vosk model to use',
    help: 'For languages with both sizes downloaded.',
  },
  {
    name: 'listen.model',
    type: 'text',
    default: '',
    pick: 'listen',
    auto: 'Let the studio choose the cheapest',
    when: { 'listen.provider': 'openrouter' },
    label: 'Model',
    help: 'Models with word times are best for cutting footage by words. With the others, which return only text, the times are estimated from the pauses. In the chat all work alike.',
  },
  {
    name: 'images.model',
    type: 'text',
    default: '',
    pick: 'images',
    auto: 'Let the AI decide',
    label: 'Image model',
    help: 'The AI picks a model that fits each video, and stays with it so the pictures match.',
  },
  {
    name: 'video.model',
    type: 'text',
    default: '',
    pick: 'video',
    auto: 'Let the AI decide',
    label: 'Video model',
    help: 'The AI picks a model that fits each video. Clips cost much more than pictures.',
  },
  {
    name: 'limits.amount',
    studio: true,
    type: 'number',
    min: 0,
    max: 100000,
    step: 1,
    default: null,
    empty: 'No limit while you work. Jobs spend nothing.',
    label: 'Spending limit, in US dollars',
    help: 'Counts everything the studio spends.',
  },
  {
    name: 'limits.period',
    studio: true,
    type: 'choice',
    options: { day: 'Every day', week: 'Every week, from Monday', month: 'Every month' },
    default: 'month',
    label: 'The limit starts again',
    help: '',
  },
  {
    name: 'limits.elevenlabs',
    studio: true,
    type: 'number',
    min: 0,
    max: 100,
    step: 0.01,
    default: null,
    empty: 'Unknown. Jobs cannot use ElevenLabs.',
    label: 'Your ElevenLabs price for 1,000 characters, in US dollars',
    help: "ElevenLabs does not report what a request costs. Divide your plan's price by its characters.",
  },
  {
    name: 'schedule.on',
    type: 'yes',
    default: false,
    label: 'Allow jobs',
    help: "An AI makes videos and series without asking you first: it writes files in its video and runs the studio's commands.",
  },
  {
    name: 'schedule.web',
    type: 'yes',
    default: false,
    label: 'Let jobs read websites',
    help: 'Useful for research. A website could contain text that misleads the AI.',
  },
  {
    name: 'schedule.attempts',
    type: 'number',
    min: 1,
    max: 10,
    step: 1,
    default: 3,
    label: 'Attempts for each stage',
    help: 'After that it asks you.',
  },
  {
    name: 'schedule.hours',
    type: 'number',
    min: 0.25,
    max: 48,
    step: 0.25,
    default: 4,
    label: 'Time limit in hours',
    help: 'For one video. Each video of a series has its own.',
  },
  {
    name: 'd.active',
    studio: true,
    type: 'text',
    default: '',
    label: 'Compiler in use',
    help: 'Compiles and runs the D code shown in videos.',
    hidden: true,
  },
  {
    name: 'blender.path',
    studio: true,
    person: true,
    type: 'text',
    default: '',
    label: 'Where Blender is',
    help: 'The program or its folder. Empty: the studio looks for it.',
    hidden: true,
  },
  {
    name: 'blender.window',
    person: true,
    type: 'yes',
    default: false,
    label: 'Let the AI in the chat use the open Blender',
    help: 'Its code then runs inside your Blender and can reach all your files. Jobs never use it.',
    hidden: true,
  },
  {
    name: 'look.design',
    type: 'choice',
    options: DESIGNS,
    default: 'default',
    label: 'Design',
    help: 'Changes the studio, never your videos.',
  },
  {
    name: 'look.mode',
    type: 'choice',
    options: { system: 'Like the system', light: 'Light', dark: 'Dark' },
    default: 'system',
    label: 'Light or dark',
    help: '',
  },
  {
    name: 'studio.jobs',
    studio: true,
    type: 'number',
    min: 1,
    max: 8,
    step: 1,
    default: 1,
    label: 'Videos made at the same time',
    help: "More needs a faster computer. Others wait in line. Of one user's jobs, one video is made at a time.",
  },
  {
    name: 'studio.assistants',
    studio: true,
    type: 'number',
    min: 1,
    max: 8,
    step: 1,
    default: 3,
    label: 'Assistants working at the same time',
    help: 'In different projects. Each needs memory, and more while it draws pictures. Further tasks wait in line and start by themselves.',
  },
].map(s => ({ ...s, group: s.name.split('.')[0] }));
export const PURPOSES = {
  assistant: 'AI assistant',
  voice: 'Voice',
  listen: 'Speech recognition',
  images: 'Images',
  video: 'Video clips',
};
export const KEYS = [
  {
    name: 'openrouter',
    label: 'OpenRouter',
    env: 'OPENROUTER_API_KEY',
    help: 'One key for everything below, unless you add a separate one.',
  },
  ...Object.entries(PURPOSES).map(([p, t]) => ({
    name: 'openrouter.' + p,
    label: `OpenRouter, only for: ${t}`,
    group: p,
    help: 'Optional. A separate key can have its own spending limit at OpenRouter.',
  })),
  {
    name: 'elevenlabs',
    label: 'ElevenLabs',
    env: 'ELEVENLABS_API_KEY',
    help: 'For voices, including your own cloned voice, and composed music.',
  },
  {
    name: 'anthropic',
    label: 'Anthropic',
    env: 'ANTHROPIC_API_KEY',
    help: 'Optional. Without it, log in once inside the Claude Code panel.',
  },
];
const FILE = s => (s?.studio ? DATA : home()) + '/settings.json',
  SECRET = () => home() + '/keys.json',
  SHARED = DATA + '/keys.json';
const find = n => {
  const s = SETTINGS.find(s => s.name === n);
  if (!s) throw Error(`There is no setting called "${n}". Run "node video.mjs settings" to see them.`);
  return s;
};
const stored = s => readJson(FILE(s), {});
export const get = n => {
  const s = find(n);
  return stored(s)[n] ?? s.default;
};
// Shown now? A setting for one provider is hidden while another is chosen
export const applies = s => Object.entries(s.when || {}).every(([k, v]) => get(k) === v);
export const all = () => {
  const a = stored({ studio: true }),
    b = stored();
  return SETTINGS.map(s => {
    const x = s.studio ? a : b;
    return { ...s, value: x[s.name] ?? s.default, changed: s.name in x, applies: applies(s) };
  });
};
export function set(n, v) {
  const s = find(n);
  if (v === null || v === undefined || (v === '' && s.type !== 'text')) {
    if (s.type === 'number' && !s.empty && v !== null && v !== '') throw Error(`${s.label}: enter a number.`);
    v = null;
  } else if (s.type === 'number') {
    v = typeof v === 'string' ? +v.replace(',', '.') : +v;
    if (!Number.isFinite(v) || v < s.min || v > s.max)
      throw Error(`${s.label}: enter a number from ${s.min} to ${s.max}.`);
  } else if (s.type === 'yes') {
    if (![true, false, 'yes', 'no', 'true', 'false'].includes(v)) throw Error(`${s.label}: use yes or no.`);
    v = v === true || v === 'yes' || v === 'true';
  } else if (s.type === 'choice') {
    if (!Object.hasOwn(s.options, v)) throw Error(`${s.label}: choose one of ${Object.keys(s.options).join(', ')}.`);
  } else {
    v = String(v).trim();
    if (v.length > 200 || /[\x00-\x1f]/.test(v)) throw Error(`${s.label}: this text cannot be used.`);
  }
  const x = stored(s);
  if (v === null) delete x[n];
  else x[n] = v;
  saveJson(FILE(s), x);
  return get(n);
}

// Settings of earlier versions: what belongs to a video is returned once, so it can be written into the projects that relied on it
const OLD = [
  'voice.source',
  'voice.provider',
  'voice.model',
  'voice.voice',
  'voice.speed',
  'listen.language',
  'pace',
  'music.style',
  'music.level',
  'limits.video',
  'limits.month',
];
export function upgrade() {
  const f = FILE(),
    x = readJson(f, null);
  if (!x || !OLD.some(k => k in x)) return null;
  const old = Object.fromEntries(OLD.filter(k => k in x).map(k => [k, x[k]]));
  for (const k of OLD) delete x[k];
  if (old['limits.month'] !== undefined && x['limits.amount'] === undefined && !user()) {
    x['limits.amount'] = old['limits.month'];
    x['limits.period'] = 'month';
  }
  saveJson(f, x);
  return old;
}

// ---- keys: only the studio's own requests ever see them in full. Other users share the first user's keys, unless they add their own.
const secret = () => readJson(SECRET(), {}),
  shared = () => (user() ? readJson(SHARED, {}) : {});
export function setKey(n, v) {
  if (!KEYS.some(k => k.name === n))
    throw Error('There is no key called "' + n + '". Keys: ' + KEYS.map(k => k.name).join(', '));
  // What is written in a chat is kept there, so a key does not belong in it
  if (process.env.STUDIO_CHAT === '1')
    throw Error('Keys are entered by a person, in Settings. Never ask for one in the chat.');
  v = String(v || '').trim();
  if (v && !/^[\x21-\x7e]{8,400}$/.test(v))
    throw Error('This does not look like a key. Copy it again, without spaces.');
  const x = secret();
  if (v) x[n] = v;
  else delete x[n];
  saveJson(SECRET(), x, 0o600);
}
const env = n => process.env[KEYS.find(k => k.name === n)?.env] || '';
const pick = (x, service, purpose) =>
  (service === 'openrouter' && purpose && x['openrouter.' + purpose]) || x[service] || '';
export const ownKey = (service, purpose) => !user() || !!pick(secret(), service, purpose); // false = paid by the shared keys
export const key = (service, purpose) =>
  pick(secret(), service, purpose) || pick(shared(), service, purpose) || env(service);
export const keys = () => {
  const x = secret(),
    y = shared();
  return KEYS.map(k => {
    const v = x[k.name] || (!user() && k.env && process.env[k.env]) || '',
      s = !v && !!user() && !!(y[k.name] || (k.env && process.env[k.env]));
    return {
      name: k.name,
      label: k.label,
      help: k.help,
      group: k.group,
      set: !!v || s,
      shared: s,
      ends: v ? v.slice(-4) : '',
      from: x[k.name] ? 'settings' : v ? '.env' : '',
    };
  });
};
export const hide = t => {
  t = String(t);
  for (const v of [
    ...Object.values(secret()),
    ...Object.values(shared()),
    ...KEYS.map(k => k.env && process.env[k.env]),
  ])
    if (v && v.length > 7) t = t.split(v).join('[key]');
  return t;
};
// When a program was started. Numbers of programs are given again, in a container after every restart, so a number alone does not say which one it is.
export function born(pid = process.pid) {
  try {
    const s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return `${fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').slice(0, 8)}-${s.slice(s.lastIndexOf(')') + 2).split(' ')[19]}`;
  } catch {
    return '';
  }
}
export const me = () => ({ pid: process.pid, born: born() });
// Is this program of the studio still running? After a restart of the computer its number can belong to any other program.
export function alive(pid, since) {
  if (since && born(pid) !== since) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (!fs.existsSync('/proc/self/exe')) return true;
  try {
    return (
      fs.realpathSync(`/proc/${pid}/exe`) === fs.realpathSync('/proc/self/exe') &&
      /\.mjs/.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'))
    );
  } catch {
    return false;
  }
}
