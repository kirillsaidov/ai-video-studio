// Generated voice and composed music, both optional. Text is sent to the service you choose.
import * as L from './lib.mjs';
import * as C from './config.mjs';
import * as S from './services.mjs';
import { paid } from './spend.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
export const providers = () =>
  [C.key('elevenlabs') && 'elevenlabs', C.key('openrouter', 'voice') && 'openrouter'].filter(Boolean);
export async function options(p) {
  if (p === 'elevenlabs') return { models: S.elevenModels, voices: await S.elevenVoices() };
  if (p === 'openrouter') return { models: await S.models('voice'), voices: [] };
  throw Error('Unknown voice provider.');
}
// For videos made without a person: your own cloned voice, or the cheapest model with a known price
export async function choose(p) {
  if (p === 'elevenlabs') {
    const v = (await S.elevenVoices())[0];
    return v && { model: 'eleven_v4', voice: v.id, speed: 1, name: v.name };
  }
  const l = (
    await Promise.all(
      (await S.models('voice'))
        .filter(m => m.voices.length)
        .map(async m => ({ m, usd: await S.price('voice', m.id, 1000) })),
    )
  )
    .filter(x => x.usd !== null)
    .sort((a, b) => a.usd - b.usd)[0];
  return l && { model: l.m.id, voice: l.m.voices[0].id, speed: 1, name: `${l.m.name}, ${l.m.voices[0].name}` };
}
// A project that wants a generated voice but names none gets one now, and keeps it, so all sentences sound alike
export async function ensure(n) {
  const v = L.settings(n).voice;
  if (!v?.provider || v.voice || (v.provider === 'openrouter' && v.model)) return;
  const c = await choose(v.provider);
  if (!c) throw Error('No voice could be chosen. Name one on the Project page.');
  const p = C.readJson(L.dir(n) + '/project.json', {});
  C.saveJson(L.dir(n) + '/project.json', { ...p, voice: { ...p.voice, ...c } });
}
// For an AI: cheapest first, with a few voices of each; all voices of one model when it is named
export async function choices(p, model) {
  if (p === 'elevenlabs') return options(p);
  const l = (await S.withPrices('voice')).filter(m => !model || m.id === model);
  if (model && !l.length) throw Error(`OpenRouter does not offer ${model}.`);
  return {
    models: l.map(m => ({
      id: m.id,
      name: m.name,
      usdPer1000Characters: m.usd,
      voices:
        (model ? m.voices : m.voices.slice(0, 6)).map(v => v.id).join(', ') +
        (!model && m.voices.length > 6 ? `, and ${m.voices.length - 6} more` : ''),
    })),
    how: 'project.set with {"voice":"openrouter","voice.model":"...","voice.voice":"..."}. With only {"voice":"openrouter"} the cheapest is taken.',
  };
}
export async function estimate({ provider, model }, characters) {
  if (provider === 'elevenlabs') {
    const p = C.get('limits.elevenlabs');
    return p === null ? null : (p * characters) / 1000;
  }
  return S.price('voice', model, characters);
}
export async function say(project, text, { provider, model, voice, speed = 1 }, around = {}) {
  // -> samples, silence removed
  if (provider === 'elevenlabs') {
    if (!voice) throw Error('Choose a voice first.');
  } else if (provider === 'openrouter') {
    if (!model) throw Error('Choose a model first.');
  } else throw Error('Choose a voice provider first.');
  return paid(
    {
      project,
      what: `Voice, ${text.length} characters`,
      estimate: await estimate({ provider, model }, text.length),
      key: [provider, 'voice'],
    },
    async () => {
      let r,
        cost = null;
      if (provider === 'elevenlabs') {
        const body = { text, model_id: model || 'eleven_v4', voice_settings: { speed } },
          send = b =>
            S.call(
              'elevenlabs',
              `${S.EL()}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
              { method: 'POST', body: JSON.stringify(b) },
            );
        try {
          r = await send({ ...body, previous_text: around.before || undefined, next_text: around.after || undefined });
        } catch (e) {
          if (![400, 422].includes(e.status)) throw e;
          r = await send(body);
        }
      } // some models refuse the surrounding text
      else {
        const send = f =>
          S.call('openrouter', S.OR() + '/audio/speech', {
            purpose: 'voice',
            method: 'POST',
            body: JSON.stringify({
              model,
              input: text,
              ...(voice ? { voice } : {}),
              response_format: f,
              ...(speed !== 1 ? { speed } : {}),
            }),
          });
        const fs = (await S.models('voice').catch(() => [])).find(m => m.id === model)?.formats;
        try {
          r = await send(fs?.length && !fs.includes('mp3') && fs.includes('wav') ? 'wav' : 'mp3');
        } catch (e) {
          if (e.status !== 400) throw e;
          r = await send('wav');
        }
      } // not every model offers mp3
      const id = r.headers.get('x-generation-id'),
        f = path.join(os.tmpdir(), 'studio-' + crypto.randomUUID());
      let pcm;
      try {
        fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
        pcm = L.trimSilence(await L.decode(f));
      } catch (e) {
        throw Object.assign(e, { charged: true });
      } finally {
        fs.rmSync(f, { force: true });
      }
      if (provider === 'openrouter') cost = await S.costOf(id, 'voice');
      return { cost, value: pcm };
    },
  );
}
export async function compose(project, prompt, seconds, file) {
  // instrumental music with ElevenLabs, written as mp3
  return paid({ project, what: 'Composed music', estimate: null, key: ['elevenlabs'] }, async () => {
    const r = await S.call('elevenlabs', `${S.EL()}/v1/music?output_format=mp3_44100_128`, {
      method: 'POST',
      wait: 600000,
      body: JSON.stringify({
        prompt,
        model_id: 'music_v2_5',
        music_length_ms: Math.round(Math.max(3, Math.min(600, seconds)) * 1000),
        force_instrumental: true,
      }),
    });
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    return { cost: null, value: file };
  });
}
