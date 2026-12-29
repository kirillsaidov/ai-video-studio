// Generated pictures and video clips, through OpenRouter. Results go to assets/ and are listed in generated.json, so it stays known what is real.
import fs from 'fs';
import path from 'path';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as S from './services.mjs';
import * as Spend from './spend.mjs';
import { run } from './media.mjs';
import * as M from './media.mjs';
import * as Look from './look.mjs';
const list = n => L.dir(n) + '/generated.json',
  jobs = n => L.dir(n) + '/generating.json';
export const made = n => C.readJson(list(n), []).filter(x => fs.existsSync(`${L.dir(n)}/${x.file}`));
export const open = n => C.readJson(jobs(n), []);
// A generated file from another video stays marked as generated
export const note = (n, x) => C.saveJson(list(n), [...C.readJson(list(n), []).filter(y => y.file !== x.file), x]);
const wait = ms => new Promise(r => setTimeout(r, ms)),
  POLL = () => +process.env.STUDIO_POLL || 5000;
const ratioOf = n => {
  if (L.kind(n) !== 'footage') return '16:9';
  const f = C.readJson(L.dir(n) + '/edit.json', {}).format;
  return f === 'tall' ? '9:16' : '16:9';
};
// A model that OpenRouter has but does not list for this. What it can do is not known, so it is simply tried.
async function unlisted(kind, id, want) {
  const m = await S.lookup(id);
  return (
    m &&
    (kind === 'image'
      ? { id, name: m.name, price: null, parameters: want.from || want.refs ? { input_references: {} } : {} }
      : {
          id,
          name: m.name,
          durations: [5, 8],
          resolutions: [],
          ratios: [],
          frames: ['first_frame'],
          sound: true,
          skus: {},
        })
  );
}
// Which model: the one asked for, the one from Settings, the one this project used before, or the cheapest that can do it.
// Staying with one model keeps the pictures of a video alike.
async function model(kind, ask, want, cost) {
  const key = kind === 'image' ? 'images' : 'video',
    all = await S.models(key),
    by = id => all.find(m => m.id === id),
    chosen = ask || C.get(key + '.model');
  if (chosen) {
    const m = by(chosen) || (await unlisted(kind, chosen, want));
    if (!m) throw Error(`OpenRouter does not offer ${chosen}. See the list with: settings models ${key}`);
    return m;
  }
  const before = made(want.n)
      .filter(x => x.kind === (kind === 'image' ? 'image' : 'video'))
      .at(-1),
    m = before && by(before.model);
  if (m && !cannot(kind, m, want)) return m;
  const l = (
    await Promise.all(
      all
        .filter(m => !cannot(kind, m, want) && !/panorama|upscale|edit|preview|avatar/i.test(m.id))
        .map(async m => ({ m, usd: await cost(m) })),
    )
  )
    .filter(x => x.usd !== null)
    .sort((a, b) => a.usd - b.usd);
  if (!l.length)
    throw Error('No model at OpenRouter can make this. Change the shape or length, or choose a model in Settings.');
  return l[0].m;
}
// What this model cannot do of what is wanted, or ''
function cannot(kind, m, { ratio, resolution, from, refs }) {
  if (kind === 'image') {
    const v = m.parameters.aspect_ratio?.values,
      r = m.parameters.resolution?.values;
    if (v && !v.includes(ratio)) return `${m.name} offers these shapes: ${v.join(', ')}.`;
    if ((from || refs) && !m.parameters.input_references) return `${m.name} cannot start from a picture.`;
    if (resolution && r && !r.includes(resolution)) return `${m.name} offers these sizes: ${r.join(', ')}.`;
    return '';
  }
  if (m.ratios.length && !m.ratios.includes(ratio)) return `${m.name} offers these shapes: ${m.ratios.join(', ')}.`;
  if (resolution && m.resolutions.length && !m.resolutions.includes(resolution))
    return `${m.name} offers these sizes: ${m.resolutions.join(', ')}.`;
  if (from && !m.frames.includes('first_frame')) return `${m.name} cannot start from a picture.`;
  return '';
}
const nearest = (list, want) => list.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
const inside = (n, f) => {
  let real;
  try {
    real = fs.realpathSync(path.resolve(L.dir(n), f));
  } catch {
    throw Error(`"${f}" was not found in the project.`);
  }
  if (!real.startsWith(fs.realpathSync(L.dir(n)) + path.sep) || !M.TYPES.image.test(real))
    throw Error("Start from a picture in the project's own folder.");
  return real;
};
// What will be made and what it costs, before anything is sent
export async function plan(
  n,
  kind,
  { prompt, ratio, seconds, resolution, from, sound, name, model: ask, style = true } = {},
) {
  prompt = String(prompt || '').trim();
  if (prompt.length < 4) throw Error('Describe what you want to see.');
  if (prompt.length > 6000) throw Error('The description is too long.');
  const p = { kind, prompt, name, ratio: ratio || ratioOf(n) };
  if (!/^\d+:\d+$/.test(p.ratio)) throw Error('The shape looks like 16:9.');
  if (from) p.from = inside(n, from);
  // A style made of generated pictures has one description and reference pictures for the whole video
  const look = Look.load(n);
  if (style !== false && look) {
    p.full = Look.words(look, prompt);
    if (kind === 'image' && !p.from && look.pictures.length) p.refs = look.pictures.map(f => inside(n, f));
  }
  const want = { n, ratio: p.ratio, resolution, from: p.from },
    len = m =>
      nearest(
        m.durations.filter(x => x > 0),
        +seconds || 5,
      ),
    size = m =>
      resolution ||
      (kind === 'image'
        ? m.parameters.resolution?.values?.includes('2K')
          ? '2K'
          : undefined
        : m.resolutions.includes('1080p')
          ? '1080p'
          : m.resolutions.at(-1)),
    cost = m =>
      kind === 'image'
        ? S.price('images', m.id, 1)
        : S.price('video', m.id, len(m), { resolution: size(m), sound: !!sound && m.sound, ratio: p.ratio });
  const m = await model(kind, ask, { ...want, refs: p.refs }, cost).catch(e =>
      p.refs && !ask ? model(kind, ask, want, cost) : Promise.reject(e),
    ),
    no = cannot(kind, m, want);
  if (no) throw Error(no);
  p.model = m.id;
  p.resolution = size(m);
  if (p.refs && !m.parameters.input_references) delete p.refs;
  if (kind !== 'image') {
    p.seconds = len(m);
    p.sound = !!sound && m.sound;
  }
  p.usd = await cost(m);
  return p;
}
const picture = async (n, f) => {
  const d = L.dir(n) + '/build';
  fs.mkdirSync(d, { recursive: true });
  const t = `${d}/from-${L.hash(f)}.jpg`;
  await run('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    f,
    '-vf',
    "scale='min(1536,iw)':-2",
    '-frames:v',
    '1',
    '-q:v',
    '3',
    t,
  ]);
  return 'data:image/jpeg;base64,' + fs.readFileSync(t).toString('base64');
};
const free = (n, p, ext) => {
  fs.mkdirSync(L.dir(n) + '/assets', { recursive: true });
  const base =
    String(p.name || p.prompt)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .split('-')
      .slice(0, 6)
      .join('-')
      .slice(0, 40) || p.kind;
  let f = `assets/${base}.${ext}`,
    k = 2;
  while (fs.existsSync(`${L.dir(n)}/${f}`)) f = `assets/${base}-${k++}.${ext}`;
  return f;
};
async function keep(n, p, bytes, ext) {
  const f = free(n, p, ext),
    t = `${L.dir(n)}/${f}.part`;
  fs.writeFileSync(t, bytes);
  try {
    await run('ffprobe', ['-v', 'error', '-show_streams', t]);
  } catch {
    fs.rmSync(t);
    throw Error('OpenRouter did not return a usable file.');
  }
  fs.renameSync(t, `${L.dir(n)}/${f}`);
  C.saveJson(list(n), [
    ...C.readJson(list(n), []),
    { file: f, kind: p.kind, prompt: p.prompt, model: p.model, at: new Date().toISOString() },
  ]);
  const r = { file: f };
  if (L.kind(n) === 'footage') r.media = (await M.add(n, L.dir(n) + '/' + f, () => {}, { generated: true })).ids[0];
  return r;
}
// A file from an address OpenRouter gave us. The key is sent only to OpenRouter itself.
async function fetchFile(u, purpose) {
  const x = new URL(u),
    own = x.origin === new URL(S.OR()).origin;
  if (x.protocol !== 'https:' && !own) throw Error('OpenRouter gave an address that is not secure.');
  const r = await fetch(u, {
    headers: own ? { authorization: 'Bearer ' + C.key('openrouter', purpose) } : {},
    signal: AbortSignal.timeout(300000),
  });
  if (!r.ok) throw Error(`The result could not be downloaded (error ${r.status}).`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > 1e9) throw Error('The result is too large.');
  return b;
}
export async function image(n, p) {
  const body = {
    model: p.model,
    prompt: p.full || p.prompt,
    n: 1,
    aspect_ratio: p.ratio,
    ...(p.resolution ? { resolution: p.resolution } : {}),
    ...(p.from || p.refs
      ? {
          input_references: await Promise.all(
            [p.from, ...(p.refs || [])]
              .filter(Boolean)
              .map(async f => ({ type: 'image_url', image_url: { url: await picture(n, f) } })),
          ),
        }
      : {}),
  };
  const x = await Spend.paid(
    { project: n, what: 'Image', estimate: p.usd, key: ['openrouter', 'images'] },
    async () => {
      const r = await (
        await S.call('openrouter', S.OR() + '/images', {
          purpose: 'images',
          method: 'POST',
          wait: 300000,
          retry: false,
          body: JSON.stringify(body),
        })
      ).json();
      return { cost: r.usage?.cost ?? null, value: r.data?.[0] };
    },
  );
  if (!x) throw Error('OpenRouter returned no image.');
  const b = x.b64_json ? Buffer.from(x.b64_json, 'base64') : await fetchFile(x.url, 'images');
  return keep(
    n,
    p,
    b,
    { 'image/jpeg': 'jpg', 'image/webp': 'webp' }[x.media_type] ||
      (b[0] === 0xff ? 'jpg' : b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : 'png'),
  );
}
const setJobs = (n, f) => C.saveJson(jobs(n), f(open(n)));
export async function clip(n, p, progress = () => {}) {
  const body = {
    model: p.model,
    prompt: p.full || p.prompt,
    duration: p.seconds,
    aspect_ratio: p.ratio,
    ...(p.resolution ? { resolution: p.resolution } : {}),
    generate_audio: !!p.sound,
    ...(p.from
      ? {
          frame_images: [
            { type: 'image_url', image_url: { url: await picture(n, p.from) }, frame_type: 'first_frame' },
          ],
        }
      : {}),
  };
  const spend = await Spend.reserve(n, 'Video clip', p.usd, !!C.user() && C.ownKey('openrouter', 'video'));
  let j;
  try {
    j = await (
      await S.call('openrouter', S.OR() + '/videos', {
        purpose: 'video',
        method: 'POST',
        retry: false,
        body: JSON.stringify(body),
      })
    ).json();
  } catch (e) {
    if (!e.charged) await Spend.release(spend);
    throw e;
  }
  if (!j.id) throw Error('OpenRouter did not accept the clip.');
  const job = {
    id: j.id,
    spend,
    kind: 'video',
    prompt: p.prompt,
    name: p.name,
    model: p.model,
    seconds: p.seconds,
    at: Date.now(),
  };
  setJobs(n, x => [...x, job]);
  return follow(n, job, progress);
}
// Wait for a clip. It keeps being made at OpenRouter when the studio stops; `resume` collects it later.
export async function follow(n, job, progress = () => {}) {
  const end = Date.now() + 30 * 6e4;
  for (;;) {
    let j;
    try {
      j = await (
        await S.call('openrouter', `${S.OR()}/videos/${encodeURIComponent(job.id)}`, { purpose: 'video' })
      ).json();
    } catch (e) {
      if (e.status === 404) {
        setJobs(n, x => x.filter(q => q.id !== job.id));
        throw Error('OpenRouter no longer has this clip.');
      }
      throw e;
    }
    if (j.status === 'completed') {
      const u = j.unsigned_urls?.[0];
      if (!u) throw Error('OpenRouter returned no clip.');
      const b = await fetchFile(u, 'video');
      await Spend.settle(job.spend, j.usage?.cost ?? null);
      const r = await keep(n, job, b, 'mp4');
      setJobs(n, x => x.filter(q => q.id !== job.id));
      return r;
    }
    if (['failed', 'cancelled', 'expired'].includes(j.status)) {
      await Spend.release(job.spend);
      setJobs(n, x => x.filter(q => q.id !== job.id));
      throw Error(`The clip was not made: ${C.hide(j.error?.message || j.error || j.status)}`);
    }
    if (Date.now() > end) throw Error('The clip is still being made. Collect it later with "resume".');
    progress(Math.min(0.95, 0.05 + (Date.now() - job.at) / 24e4), 'Making the clip');
    await wait(POLL());
  }
}
export const resume = async (n, progress) => {
  const out = [];
  for (const j of open(n)) out.push(await follow(n, j, progress));
  return out;
};
// The part of the finished video that was generated, for the reminder on the Publish page
export function used(n) {
  const all = made(n);
  if (!all.length) return [];
  const D = L.dir(n),
    read = f => {
      try {
        return fs.readFileSync(D + '/' + f, 'utf8');
      } catch {
        return '';
      }
    };
  if (L.kind(n) === 'footage') {
    const e = C.readJson(D + '/edit.json', { clips: [], over: [] }),
      m = C.readJson(D + '/media.json', {}),
      src = new Set([...e.clips, ...e.over].map(x => m[x.src]?.file));
    return all.filter(x => src.has(x.file));
  }
  const s = read('scenes.js');
  return all.filter(x => s.includes(x.file));
}
