// Requests to OpenRouter and ElevenLabs, model lists and prices. Keys stay on this computer.
import * as C from './config.mjs';
export const EL = () => process.env.ELEVENLABS_URL || 'https://api.elevenlabs.io',
  OR = () => process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1';
export const NAME = { elevenlabs: 'ElevenLabs', openrouter: 'OpenRouter' };
function message(t) {
  try {
    const x = JSON.parse(t),
      d = x.detail ?? x.error ?? x,
      one = e => (typeof e === 'string' ? e : e?.msg || e?.message);
    if (typeof d?.message === 'string' && d.message.trim().startsWith('['))
      return message(JSON.stringify({ detail: JSON.parse(d.message) }));
    return Array.isArray(d) ? d.map(one).filter(Boolean).join('; ') : one(d);
  } catch {
    return '';
  }
}
// purpose picks the key: assistant, voice, listen, images or video
export async function call(service, url, { purpose, wait = 120000, retry = true, key, ...opt } = {}) {
  const k = key || C.key(service, purpose);
  if (!k) throw Error(`Add your ${NAME[service]} key in Settings first.`);
  const h = service === 'elevenlabs' ? { 'xi-api-key': k } : { authorization: 'Bearer ' + k };
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await fetch(url, {
        ...opt,
        headers: {
          ...h,
          ...(typeof opt.body === 'string' ? { 'content-type': 'application/json' } : {}),
          ...opt.headers,
        },
        signal: AbortSignal.timeout(wait),
      });
    } catch (e) {
      if (process.env.DEBUG) console.error(e.cause || e);
      // Without a connection nothing was sent, so trying again cannot cost twice
      if (
        ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'].includes(
          e.cause?.code || e.cause?.errors?.[0]?.code,
        ) &&
        i < 3 &&
        retry
      ) {
        await new Promise(r => setTimeout(r, 1000 * 2 ** i));
        continue;
      }
      throw Object.assign(
        Error(
          e.name === 'TimeoutError'
            ? `${NAME[service]} took too long to answer.`
            : `${NAME[service]} could not be reached. Check the internet connection.`,
        ),
        { charged: e.name === 'TimeoutError' },
      );
    } // it may have been charged
    if (r.ok) return r;
    if (retry && (r.status === 429 || r.status >= 500) && i < 3) {
      await r.arrayBuffer().catch(() => {});
      await new Promise(r => setTimeout(r, 1500 * 2 ** i));
      continue;
    }
    const m = message(await r.text());
    throw Object.assign(
      Error(
        C.hide(
          `${NAME[service]}: ${r.status === 401 ? 'the key was not accepted' : r.status === 402 ? 'there is not enough credit' : m || 'error ' + r.status}${m && [401, 402].includes(r.status) ? ` (${m})` : ''}`,
        ),
      ),
      { status: r.status },
    );
  }
}
const cache = new Map();
async function open(path) {
  const u = OR() + path,
    h = cache.get(u);
  if (h && Date.now() - h.at < 6e5) return h.x;
  let r;
  try {
    r = await fetch(u, { signal: AbortSignal.timeout(30000) });
  } catch {
    throw Error('OpenRouter could not be reached. Check the internet connection.');
  }
  if (!r.ok) throw Error('OpenRouter could not list its models. Try again later.');
  const x = (await r.json()).data;
  cache.set(u, { at: Date.now(), x });
  return x;
}
const uniq = x => [...new Set(x)],
  params = (m, type) =>
    [
      ...(m.endpoints && Array.isArray(m.endpoints) ? m.endpoints.flatMap(e => e.output_modalities || []) : []),
      ...(m.output_modalities || []),
    ]
      .filter(o => o?.type === type)
      .map(o => o.supported_parameters || {});
const byName = (a, b) => a.name.localeCompare(b.name),
  num = x => (x === undefined || x === null ? null : +x);
const priced = async kind =>
  new Map((await open('/models?output_modalities=' + kind).catch(() => [])).map(m => [m.id, m.pricing || {}]));
// A model by its name, also one that is in none of the lists: what OpenRouter says about it, null if it does not know it
export async function lookup(id) {
  if (!/^[\w.~-]+\/[\w.:~-]+$/.test(id)) return null;
  const u = `${OR()}/models/${id}/endpoints`,
    h = cache.get(u);
  if (h && Date.now() - h.at < 6e5) return h.x;
  const r = await fetch(u, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r || (!r.ok && r.status !== 404))
    throw Error('OpenRouter could not be asked about this model. Try again later.');
  const d = r.ok ? (await r.json()).data : null,
    p = d?.endpoints?.map(e => e.pricing).filter(Boolean) || [],
    x = d && { id, name: d.name || id, price: p.sort((a, b) => +b.prompt - +a.prompt)[0] || null };
  cache.set(u, { at: Date.now(), x });
  return x;
}
// Lists for the menus in Settings: [{id,name,note,...}]
export async function models(kind) {
  if (kind === 'chat')
    return (await open('/models'))
      .filter(m => !/:batch$/.test(m.id))
      .map(m => {
        const see = m.architecture?.input_modalities?.includes('image'),
          p = m.pricing || {};
        return {
          id: m.id,
          name: m.name,
          sees: !!see,
          note: `${see ? '' : 'Cannot see images. '}$${(+p.prompt * 1e6).toFixed(2)} in, $${(+p.completion * 1e6).toFixed(2)} out per million tokens`,
        };
      })
      .sort((a, b) => b.sees - a.sees || byName(a, b));
  if (kind === 'voice') {
    const p = await priced('speech');
    return (await open('/audio/speech/models'))
      .map(m => ({
        id: m.id,
        name: m.name || m.id,
        price: p.get(m.id) || null,
        voices: uniq(params(m, 'speech').flatMap(q => q.voice?.values || [])).map(v => ({ id: v, name: v })),
        formats: uniq(params(m, 'speech').flatMap(q => q.response_format?.values || [])),
      }))
      .sort(byName);
  }
  if (kind === 'listen') {
    const p = await priced('transcription');
    return (await open('/audio/transcriptions/models'))
      .map(m => ({
        id: m.id,
        name: m.name || m.id,
        price: p.get(m.id) || null,
        // Whether it says when each word was spoken, which cutting by words needs
        words: params(m, 'transcription').some(
          q =>
            q.response_format?.values?.includes('verbose_json') &&
            (q.timestamp_granularities?.items?.values || q.timestamp_granularities?.values || []).includes('word'),
        ),
      }))
      .sort((a, b) => +b.words - +a.words || byName(a, b));
  }
  if (kind === 'images') {
    const p = await priced('image');
    return (await open('/images/models'))
      .filter(m => !/vector|remove-background/.test(m.id))
      .map(m => ({
        id: m.id,
        name: m.name || m.id,
        price: p.get(m.id) || null,
        parameters: m.supported_parameters || {},
      }))
      .sort(byName);
  }
  if (kind === 'video')
    return (await open('/videos/models'))
      .filter(m => m.supported_durations?.length && !m.required_input_modalities?.some(x => x !== 'text'))
      .map(m => ({
        id: m.id,
        name: m.name || m.id,
        durations: m.supported_durations,
        resolutions: m.supported_resolutions || [],
        ratios: m.supported_aspect_ratios || [],
        frames: m.supported_frame_images || [],
        sound: !!m.generate_audio,
        skus: m.pricing_skus || {},
      }))
      .sort(byName);
  throw Error('There is no such list.');
}
export async function elevenVoices(key) {
  const voices = [];
  let next = '';
  do {
    const x = await (
      await call(
        'elevenlabs',
        `${EL()}/v2/voices?page_size=100${next ? '&next_page_token=' + encodeURIComponent(next) : ''}`,
        { key },
      )
    ).json();
    voices.push(
      ...x.voices.map(v => ({
        id: v.voice_id,
        name: v.name,
        own: ['cloned', 'professional', 'generated'].includes(v.category),
      })),
    );
    next = x.has_more ? x.next_page_token : '';
  } while (next && voices.length < 1000);
  return voices.sort((a, b) => b.own - a.own || byName(a, b));
}
export const elevenModels = [
  ['eleven_v4', 'Eleven v4, best quality'],
  ['eleven_multilingual_v2', 'Multilingual v2, steady for long texts'],
  ['eleven_flash_v2_5', 'Flash v2.5, cheaper'],
].map(([id, name]) => ({ id, name, voices: null }));
// ---- estimates in dollars, on the high side; null = not known
export async function price(kind, model, amount, opt = {}) {
  let m;
  try {
    m = (await models(kind)).find(m => m.id === model);
  } catch {
    return null;
  }
  if (!m && kind === 'listen') m = await lookup(model).catch(() => null);
  if (!m) return null;
  if (kind === 'voice') {
    const p = m.price;
    if (!p) return null;
    const a = num(p.prompt) || 0,
      b = num(p.completion) || 0;
    return a || b ? (b ? (a * amount) / 3 + ((b * amount) / 12) * 35 : a * amount) : null;
  } // by character, or by text and sound tokens
  if (kind === 'listen' && !m.price) return null;
  if (kind === 'listen') return Math.max((num(m.price?.prompt) || 0) * amount, amount * 0.0001);
  if (kind === 'images') {
    const p = m.price;
    if (!p) return null;
    const o = (num(p.image_output) || num(p.image_token) || 0) * 4300 + (num(p.image) || 0);
    return o ? o * amount : null;
  }
  if (kind === 'video') {
    const res = (opt.resolution || '').toLowerCase(),
      best = [];
    // Some models charge by token: width x height x 24 pictures a second / 1024. A fifth is added, because models differ.
    if (m.skus.video_tokens) {
      const h = res === '4k' ? 2160 : parseInt(res) || 1080;
      return (
        +(m.skus['video_tokens_' + res] ?? m.skus.video_tokens) * ((((h * h * 16) / 9) * 24) / 1024) * amount * 1.2
      );
    }
    for (const [k, v] of Object.entries(m.skus)) {
      if (/input|token|megapixel|minimum|image/.test(k) || !/second/.test(k)) continue;
      const r = /(?:_)(\d+p|\dk)(?:_|$)/.exec(k)?.[1];
      if (r && res && r !== res) continue;
      if ((/without_audio/.test(k) && opt.sound !== false) || (/with_audio/.test(k) && opt.sound === false)) continue;
      best.push({ r: !!r, usd: +v * (k.startsWith('cents') ? 0.01 : 1) });
    }
    const exact = best.filter(b => b.r),
      use = exact.length ? exact : best;
    if (!use.length) return null;
    return Math.max(...use.map(b => b.usd), 0) * amount + (+m.skus.minimum_cents_per_generation || 0) / 100;
  }
  return null;
}
// The cost of a request that returned only sound or a picture
// The list with the price of one picture, one second of video, 1000 characters of speech, or one minute of listening; cheapest first
export async function withPrices(kind) {
  const unit = {
      images: ['a picture', 1],
      video: ['a second', 1],
      voice: ['1000 characters', 1000],
      listen: ['a minute', 60],
    }[kind],
    all = await models(kind);
  if (!unit) return all;
  const l = await Promise.all(
    all.map(async m => ({
      ...m,
      usd: await price(
        kind,
        m.id,
        unit[1],
        kind === 'video'
          ? { resolution: m.resolutions.includes('720p') ? '720p' : m.resolutions[0], ratio: '16:9' }
          : {},
      ).catch(() => null),
      per: unit[0],
    })),
  );
  return l.sort((a, b) => (a.usd ?? 1e9) - (b.usd ?? 1e9));
}
// The list, or only one model of it, or one that is not in it (`other`)
export async function named(kind, id) {
  const l = await withPrices(kind);
  if (!id) return l;
  const m = l.find(m => m.id === id);
  if (m) return [m];
  const o = await lookup(id);
  return o ? [{ id, name: o.name, other: true }] : [];
}
export async function costOf(id, purpose) {
  if (!id) return null;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(`${OR()}/generation?id=${encodeURIComponent(id)}`, {
        headers: { authorization: 'Bearer ' + C.key('openrouter', purpose) },
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) {
        const c = (await r.json()).data?.total_cost;
        if (Number.isFinite(c)) return c;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 700 * (i + 1)));
  }
  return null;
}
export async function testKey(name) {
  const k = C.keys().find(k => k.name === name);
  if (!k) throw Error('There is no such key.');
  if (!k.set) throw Error('No key is saved here yet.');
  if (name === 'elevenlabs') {
    const v = await elevenVoices();
    return `Works. ${v.length} voices, ${v.filter(x => x.own).length} of them yours.`;
  }
  if (name === 'anthropic') {
    let r;
    try {
      r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/models?limit=1', {
        headers: { 'x-api-key': C.key('anthropic'), 'anthropic-version': '2023-06-01' },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw Error('Anthropic could not be reached. Check the internet connection.');
    }
    if (!r.ok) throw Error(r.status === 401 ? 'Anthropic: the key was not accepted' : 'Anthropic: error ' + r.status);
    return 'Works.';
  }
  const [, purpose] = name.split('.'),
    d = (await (await call('openrouter', OR() + '/key', { purpose, retry: false })).json()).data || {};
  return `Works. ${d.limit_remaining === null || d.limit_remaining === undefined ? 'This key has no spending limit of its own' : `$${(+d.limit_remaining).toFixed(2)} left on this key`}. $${(+d.usage || 0).toFixed(2)} used so far.`;
}
