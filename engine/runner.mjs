// Videos made without a person. The assistant does the creative work; after every stage the studio itself checks the result.
// schedule.json: what to make and when. runs/<id>.json: one video being made, so it continues where it stopped.
import * as When from './repeat.mjs';
import * as D from './dates.mjs';
import { home } from './zone.mjs';
import * as Inbox from './inbox.mjs';
import * as U from './users.mjs';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as A from './assistants.mjs';
import * as Chat from './chat.mjs';
import * as Spend from './spend.mjs';
import * as O from './options.mjs';
import * as Speech from './speech.mjs';
import { OPTIONS } from './options.mjs';
import * as E from './edit.mjs';
import * as F from './film.mjs';
import * as V from './verify.mjs';
import * as Series from './series.mjs';
const FILE = () => C.home() + '/schedule.json',
  RUNS = () => C.home() + '/runs',
  file = id => {
    if (!/^[a-z0-9-]{4,60}$/.test(id || '')) throw Error('There is no such scheduled video.');
    return `${RUNS()}/${id}.json`;
  },
  HOUR = 36e5;
const locked = f => C.locked(C.home() + '/schedule.lock', f);
export const items = () => C.readJson(FILE(), []);
export const load = id => {
  const r = C.readJson(file(id), null);
  if (!r) throw Error('There is no such scheduled video.');
  return r;
};
export const runs = () =>
  (fs.existsSync(RUNS()) ? fs.readdirSync(RUNS()) : [])
    .filter(f => f.endsWith('.json'))
    .map(f => C.readJson(`${RUNS()}/${f}`, null))
    .filter(Boolean)
    .sort((a, b) => b.created - a.created);
const change = (id, f) =>
  locked(() => {
    const r = load(id);
    f(r);
    C.saveJson(file(id), r);
    return r;
  });
export { DAYS } from './repeat.mjs';
export { nextTime, words } from './repeat.mjs';
// The same moment for an AI: exact, and in the zone of the studio
export const exact = t => (t ? { starts: D.isoTime(t, home()), zone: home() } : {});
export const preview = w => When.preview(w, home());
export const HELP = `{"title":"D ranges in five minutes","brief":"What it should be about, for whom, how long, what to include","kind":"script"}
  kind: script (drawn scenes and narration) or footage; format: wide, tall, both (footage)
  repo: a repository it is about; footage: ["folder or file in the footage folder"], or files sent for this order, as "upload:..."
  when: ${When.HELP}
  assistant: claude or opencode; model: as in assistant.choose; without them, those in Settings
  mode: what the assistant may do by itself: video (only this video, with the commands of the studio; without a choice), auto or full. Only a person can choose auto and full
  review: true = another AI that has not seen how the video was made looks for faults after the script or the edit, and the first one corrects them. One more step for each video
  voice: own, elevenlabs, openrouter, none (footage only)
  Everything else that describes a video goes in "options": ${OPTIONS.filter(
    o => !['voice', 'format', 'repo'].includes(o.name),
  )
    .map(o => o.name)
    .join(', ')}, for example {"style":"stickman","size":1080}
  Music and other wishes belong in the brief.`;
const KNOWN = [
  'title',
  'brief',
  'kind',
  'format',
  'repo',
  'footage',
  'when',
  'assistant',
  'model',
  'mode',
  'review',
  'voice',
  'options',
  'id',
  'created',
  'next',
  'extra',
  'made',
];
// ---- the assistant of a job, its model and what it may do
const usualTool = () => C.get('assistant.tool');
export function who({ assistant, model, mode }) {
  const tool = assistant || usualTool(),
    o = {};
  if (assistant && !Object.hasOwn(A.ASSISTANTS, assistant))
    throw Error(`assistant must be one of: ${Object.keys(A.ASSISTANTS).join(', ')}.`);
  if (assistant) o.assistant = assistant;
  // A model belongs to its assistant, also when another one is chosen in Settings later
  if (model && !(model === 'default' && tool !== 'claude'))
    Object.assign(o, { assistant: tool, model: A.modelFor(tool, model) || 'default' });
  if (mode && mode !== 'video') {
    if (mode === 'plan') throw Error('A job that may only read and propose could not make a video.');
    const m = A.modesOf(tool).find(m => m.id === mode);
    if (!m) throw Error('mode must be one of: video, auto, full.');
    if (m.off) throw Error(`"${m.text}" is not possible. ${m.off}.`);
    o.mode = mode;
  }
  return o;
}
// Only what is given changes; an empty value takes a choice back. A model of another assistant does not stay.
export function rechosen(old, x) {
  const assistant = x.assistant ?? old.assistant,
    tool = assistant || usualTool(),
    other = tool !== (old.assistant || usualTool());
  return { assistant, model: x.model ?? (other ? '' : old.model), mode: x.mode ?? A.jobMode(tool, old.mode) };
}
// What works on it now, for the page and for commands
export function uses(x) {
  const id = x.assistant || usualTool(),
    model = A.modelFor(id, x.model),
    mode = A.jobMode(id, x.mode);
  return {
    assistant: id,
    label: A.ASSISTANTS[id].label,
    model,
    modelText: A.modelText(id, model),
    mode,
    modeText: C.MODES[mode][0],
  };
}
export function clean(x, zone) {
  // what describes the video may stand beside the rest; anything unknown is an error instead of being lost
  const own = OPTIONS.map(o => o.name),
    odd = Object.keys(x).filter(k => !KNOWN.includes(k) && !own.includes(k));
  if (odd.length)
    throw Error(
      `An order has no "${odd[0]}". ${odd[0] === 'music' ? 'Wishes about music belong in the brief.' : `Possible: ${KNOWN.slice(0, 13).join(', ')}, and in options: ${own.join(', ')}.`}`,
    );
  const beside = Object.fromEntries(own.filter(k => !KNOWN.includes(k) && x[k] !== undefined).map(k => [k, x[k]]));
  if (Object.keys(beside).length) x = { ...x, options: { ...beside, ...x.options } };
  const s = (v, n, max) => {
      v = String(v ?? '').trim();
      if (!v) throw Error(`Give it a ${n}.`);
      if (v.length > max) throw Error(`The ${n} is too long.`);
      return v;
    },
    one = (v, list, n) => {
      if (v === undefined || v === null || v === '') return undefined;
      if (!list.includes(v)) throw Error(`${n} must be one of: ${list.join(', ')}.`);
      return v;
    };
  const o = {
    title: s(x.title, 'title', 100),
    brief: s(x.brief, 'description', 8000),
    kind: one(x.kind, ['script', 'footage'], 'kind') || 'script',
    format: one(x.format, ['wide', 'tall', 'both'], 'format') || 'wide',
    ...who(x),
    ...([true, 'true', 'yes'].includes(x.review) ? { review: true } : {}),
    voice: one(x.voice ?? x.options?.voice, ['own', 'elevenlabs', 'openrouter', 'none'], 'voice'),
  };
  const { voice: _, format: f2, repo: r2, ...more } = x.options || {};
  if (f2 && !x.format) o.format = one(f2, ['wide', 'tall', 'both'], 'format');
  if (r2 && !x.repo) x = { ...x, repo: r2 };
  if (![undefined, null, '', true, false, 'true', 'false', 'yes', 'no'].includes(x.review))
    throw Error('review must be true or false.');
  o.options = O.checkAll(more, o.kind);
  if (o.voice === 'none' && o.kind === 'script') throw Error('A video with a script needs a voice.');
  if (x.repo) {
    if (!L.repos().includes(x.repo)) throw Error('There is no such repository.');
    o.repo = x.repo;
  }
  if (o.kind === 'footage') {
    o.footage = [x.footage || []]
      .flat()
      .map(f => String(f).trim())
      .filter(Boolean);
    if (!o.footage.length) throw Error('Say which footage to use.');
    const base = L.footage() && fs.existsSync(L.footage()) && fs.realpathSync(L.footage());
    for (const f of o.footage) {
      if (Inbox.isUpload(f)) {
        Inbox.find(f);
        continue;
      }
      if (!base) throw Error('There is no footage folder: set FOOTAGE_DIR in .env, or upload the files.');
      let r;
      try {
        r = fs.realpathSync(path.resolve(base, f));
      } catch {
        throw Error(`"${f}" was not found in the footage folder.`);
      }
      if (r !== base && !r.startsWith(base + path.sep)) throw Error(`"${f}" is outside the footage folder.`);
    }
  }
  o.when = When.clean(x.when || { type: 'now' }, zone);
  const tool = o.assistant || usualTool();
  if (C.user() && tool === 'claude' && !C.key('anthropic')) throw Error(A.blocked(tool, ''));
  if (o.voice === 'elevenlabs' && C.get('limits.elevenlabs') === null)
    throw Error(
      'ElevenLabs does not say what a voice costs, so a scheduled video cannot use it yet. Enter your price for 1,000 characters in Settings, under Spending (limits.elevenlabs), or choose another voice.',
    );
  return o;
}
export const starts = (w, made) => {
  if (w.type === 'once' && Date.parse(w.at) < Date.now() - 3e5)
    throw Error(
      `This time has passed: ${D.isoTime(w.at, home())}. It is now ${D.isoTime(Date.now(), home())}. Use {"type":"now"} to start at once.`,
    );
  const t = When.nextTime(w, Date.now(), made);
  if (t === null)
    throw Error(
      made && w.count && made >= w.count
        ? `This order has already made ${made} videos.`
        : 'This time never comes. Check the days and the end.',
    );
  return t;
};
export const add = x => {
  const o = clean(x, home());
  return locked(() => {
    const all = items();
    Inbox.tidy([...all, ...runs(), ...Series.all()].flatMap(i => i.footage || []).concat(o.footage || []));
    const it = { id: crypto.randomUUID().slice(0, 8), ...o, created: Date.now(), next: starts(o.when) };
    C.saveJson(FILE(), [...all, it]);
    return it;
  });
};
// Change an order that is planned. What is not given stays.
export const edit = (id, x) => {
  const old = items().find(i => i.id === id);
  if (!old) throw Error('There is no such entry.');
  const y = { ...old, ...x, ...rechosen(old, x) },
    more = { ...old.options, ...x.options };
  // Voice, shape and repository stand beside the other options in an order. An empty value takes a choice back.
  for (const k of ['voice', 'format', 'repo']) {
    if (x.options && k in x.options && x[k] === undefined) y[k] = x.options[k];
    delete more[k];
  }
  if (y.voice !== old.voice) for (const k of ['voice.model', 'voice.voice']) if (!x.options?.[k]) delete more[k];
  y.options = Object.fromEntries(Object.entries(more).filter(([, v]) => v !== '' && v !== null));
  const o = clean(y, x.when && home());
  return locked(() => {
    const all = items(),
      i = all.findIndex(i => i.id === id);
    if (i < 0) throw Error('There is no such entry.');
    if (!old.next && !x.when) throw Error('This order is finished. Give "when" to plan it again.');
    all[i] = {
      id,
      ...o,
      created: old.created,
      ...(old.made ? { made: old.made } : {}),
      next: x.when || !old.next ? starts(o.when, old.made) : old.next,
    };
    C.saveJson(FILE(), all);
    return all[i];
  });
};
export const remove = id =>
  locked(() => {
    const all = items();
    if (!all.some(i => i.id === id)) throw Error('There is no such entry.');
    C.saveJson(
      FILE(),
      all.filter(i => i.id !== id),
    );
  });
export const runNow = id =>
  locked(() => {
    const all = items(),
      i = all.find(i => i.id === id);
    if (!i) throw Error('There is no such entry.');
    i.next = Date.now();
    if (i.when.type !== 'now') i.extra = true;
    C.saveJson(FILE(), all);
  });
// Entries whose time has come become runs. One that was missed while the studio was closed starts once.
export const due = () => {
  if (!items().some(i => i.next && i.next <= Date.now())) return;
  return locked(() => {
    const all = items();
    fs.mkdirSync(RUNS(), { recursive: true });
    for (const i of all)
      if (i.next && i.next <= Date.now()) {
        const id = `${i.id}-${Date.now().toString(36)}`;
        C.saveJson(file(id), {
          id,
          item: i.id,
          ...Object.fromEntries(
            [
              'title',
              'brief',
              'kind',
              'format',
              'assistant',
              'model',
              'mode',
              'review',
              'voice',
              'options',
              'repo',
              'footage',
            ]
              .filter(k => i[k] !== undefined)
              .map(k => [k, i[k]]),
          ),
          repeats: When.repeats(i.when),
          state: 'queued',
          created: Date.now(),
          stage: 0,
          tries: 0,
          active: 0,
          log: [],
        });
        if (!i.extra) i.made = (i.made || 0) + 1;
        i.next = When.repeats(i.when) ? When.nextTime(i.when, Date.now(), i.made) : null;
        delete i.extra;
      }
    C.saveJson(
      FILE(),
      all.filter(i => i.next),
    );
  });
};
// A step of a series becomes a run like any other
export const begin = x =>
  locked(() => {
    fs.mkdirSync(RUNS(), { recursive: true });
    const r = {
      id: `${x.series}-${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`,
      ...x,
      state: 'queued',
      created: Date.now(),
      stage: 0,
      tries: 0,
      active: 0,
      log: [],
    };
    C.saveJson(file(r.id), r);
    return r;
  });
export const answer = (id, text) =>
  change(id, r => {
    if (r.state !== 'waiting') throw Error('This video is not waiting for an answer.');
    text = String(text || '').trim();
    if (r.question?.need === 'limit') {
      const x = +text.replace(/^\$/, '').replace(',', '.');
      if (text) {
        if (!(x >= 0 && x <= 10000)) throw Error('Give the new limit as an amount in US dollars.');
        if (C.user()) throw Error('Only an admin can change the limit. Leave this empty to try again.');
        C.set('limits.amount', x);
      }
    } else if (!['recordings', 'chat'].includes(r.question?.need) && !text) throw Error('Write an answer.');
    if (text || r.question?.need !== 'chat')
      r.answers = [...(r.answers || []), { question: r.question.text, answer: text || 'Done.' }];
    delete r.question;
    r.tries = 0;
    r.state = 'queued';
    if (r.active >= C.get('schedule.hours') * HOUR) r.active = 0;
  });
const CHOICE = ['assistant', 'model', 'mode'];
// In place, so a run that is going on takes it over in keep()
export function apply(o, x) {
  const y = who(rechosen(o, x));
  for (const k of CHOICE)
    if (y[k] === undefined) delete o[k];
    else o[k] = y[k];
}
// Another assistant, model or permissions, for a planned job, one that is being made, or a series: from its next step on
export async function choose(id, x) {
  const planned = items().find(i => i.id === id),
    run = !planned && runs().find(r => r.id === id),
    series = run ? run.series : !planned && Series.all().find(s => s.id === id)?.id,
    old = planned || (series ? Series.load(series) : run);
  if (!old) throw Error('There is no such job.');
  if (run && !series && run.state === 'done') throw Error('This video is finished.');
  if (x.assistant || x.model) {
    const y = who(rechosen(old, x)),
      no = A.blocked(y.assistant || usualTool(), A.modelFor(y.assistant || usualTool(), y.model));
    if (no) throw Error(no);
  }
  if (series) return uses(await Series.choose(series, x));
  if (run) return uses(await change(id, r => apply(r, x)));
  return locked(() => {
    const all = items(),
      i = all.find(i => i.id === id);
    if (!i) throw Error('There is no such job.');
    apply(i, x);
    C.saveJson(FILE(), all);
    return uses(i);
  });
}
// All runs of a series that are not finished
export const chooseAll = (series, x) =>
  locked(() => {
    for (const r of runs())
      if (r.series === series && r.state !== 'done') {
        apply(r, x);
        C.saveJson(file(r.id), r);
      }
  });
export const resume = id =>
  change(id, r => {
    if (!['stopped', 'failed'].includes(r.state)) throw Error('This video is not stopped.');
    r.state = 'queued';
    r.tries = 0;
    delete r.error;
  });
export const forget = id =>
  locked(() => {
    const r = load(id);
    if (r.state === 'running') throw Error('Stop it first.');
    fs.rmSync(file(id));
  });
export const markStopped = id =>
  change(id, r => {
    if (['queued', 'running', 'waiting'].includes(r.state)) {
      r.state = 'stopped';
      delete r.question;
    }
  });
// It ended, so nothing of it stays at work in the conversation
export const halted = r =>
  r.project && L.exists(r.project) ? Chat.closed(r.project, r.id, { state: 'stopped', over: true }) : null;
// A job that waited for a message in the chat goes on when that is settled
export async function settled() {
  for (const r of runs())
    if (r.state === 'waiting' && r.question?.need === 'chat' && L.exists(r.project)) {
      if (r.series && Series.all().find(s => s.id === r.series)?.phase === 'stopped') continue;
      const m = Chat.load(r.project).messages.at(-1);
      if (m?.state !== 'done' || Chat.open(r.project)) continue;
      await change(r.id, r => {
        if (r.state !== 'waiting' || r.question?.need !== 'chat') return;
        delete r.question;
        r.state = 'queued';
      });
    }
}
// What the chat of a video says about its job
export function inChat(n) {
  const j = Chat.jobOf(n);
  if (!j) return null;
  const { run: r } = j,
    S = stagesOf(r),
    need = r.state === 'waiting' ? r.question?.need || 'answer' : '',
    where = S[r.stage] ? `${S[r.stage]}, step ${r.stage + 1} of ${S.length}` : 'nearly finished',
    s = r.series ? Series.all().find(s => s.id === r.series) : null,
    state = s?.phase === 'stopped' ? 'stopped' : r.state;
  return {
    id: r.id,
    ...(s ? { series: s.id, seriesTitle: s.title } : {}),
    state,
    holds: j.holds,
    ...(j.asks ? { asks: { text: r.question.text, need } } : {}),
    ...(need && state === 'waiting' ? { need } : {}),
    text:
      state === 'stopped'
        ? 'The job is stopped.'
        : state === 'failed'
          ? `The job was stopped by a problem: ${r.error || ''}`
          : need === 'recordings'
            ? 'The job waits for your recordings.'
            : need === 'chat'
              ? 'The job goes on after your answer here.'
              : need
                ? 'The job needs your answer.'
                : r.paused
                  ? `The job is paused. It goes on by itself at ${D.recent(r.paused.until, home())}.`
                  : r.talks
                    ? 'The job goes on after this answer.'
                    : r.state === 'queued'
                      ? 'The job of this video is next in line.'
                      : `A job is ${r.task === 'fix' ? 'correcting' : 'making'} this video: ${where}`,
  };
}
// Runs that were cut off when the studio or the computer stopped go on
export function recover() {
  for (const r of runs())
    if (r.state === 'running' && !(r.pid && C.alive(r.pid, r.born)))
      locked(() => {
        const x = load(r.id);
        x.state = 'queued';
        C.saveJson(file(r.id), x);
      });
}
// The assistant asks its question with `ask`; the run stops after the current step and waits for the user
export const ask = (id, text) =>
  change(id, r => {
    text = String(text || '').trim();
    if (text.length < 5) throw Error('Write the question.');
    r.question = { text: text.slice(0, 3000), at: Date.now() };
  });

// ---- stages. work: what the assistant is told. check: problems found by the studio. do: work of the studio alone.
const template = f => {
    try {
      return fs.readFileSync(`${C.ROOT}/template/${f}`, 'utf8').trim();
    } catch {
      return '';
    }
  },
  text = (n, f) => {
    try {
      return fs.readFileSync(`${L.dir(n)}/${f}`, 'utf8').trim();
    } catch {
      return '';
    }
  };
const own = (n, f, min) => {
  const t = text(n, f);
  return !t || t === template(f)
    ? [`${f} is not written yet.`]
    : t.length < min
      ? [`${f} is too short to be complete: ${t.length} characters.`]
      : [];
};
const command = (r, ...a) =>
  new Promise(done => {
    let o = '';
    const c = spawn(process.execPath, [C.ROOT + '/video.mjs', ...a], {
      env: { ...process.env, STUDIO_USER: C.user(), ...runEnv(r), STUDIO: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    c.stdout.on('data', d => (o = (o + d).slice(-6000)));
    c.stderr.on('data', d => (o = (o + d).slice(-6000)));
    c.on('close', k => done({ ok: !k, out: o.trim() }));
  });
const ran = async (r, ...a) => {
  const x = await command(r, ...a);
  return x.ok ? [] : [`"${a[0]}" reports:\n${x.out}`];
};
const quiet = n =>
    L.timings(n)
      .flatMap((s, i) => L.recordedIn(n, i + 1, s))
      .filter(x => !x).length,
  unspoken = n => E.load(n).over.filter(o => o.type === 'voice' && !o.file).length;
const pictures = async r => {
  const n = r.project,
    bad = await ran(r, 'review', n);
  if (U.may('code') && fs.existsSync(L.dir(n) + '/code/check.json')) bad.push(...(await ran(r, 'check', n)));
  // Mistakes in 3D scenes show up here, and the preview gets its drafts
  if (!bad.length && fs.existsSync(L.dir(n) + '/3d') && /P\.blender\(/.test(text(n, 'scenes.js')))
    bad.push(...(await ran(r, 'blender', n)));
  return bad;
};
const script = r => {
  const b = own(r.project, 'SCRIPT.md', 40);
  if (b.length) return b;
  const T = L.timings(r.project),
    t = T.reduce((a, s) => a + s.duration, 0);
  if (!T.length) b.push('SCRIPT.md has no scenes. Every scene starts with a line like "## 1. Opening".');
  if (T.some(s => !s.lines.length)) b.push('A scene in SCRIPT.md has no sentences.');
  if (t < 5) b.push(`The script is only ${Math.round(t)} seconds long.`);
  return b;
};
const film = r => {
  const l = F.problems(r.project).filter(p => !/no voice yet/.test(p));
  if (voiceOf(r) === 'none' && E.load(r.project).over.some(o => o.type === 'voice'))
    l.push('This video has no voice-over, so remove the voice-overs.');
  return l;
};
const voiceOf = r => r.voice || 'own';
const voiceStage = {
  name: 'Voice',
  async do(r) {
    const n = r.project,
      footage = r.kind === 'footage',
      left = () => (footage ? unspoken(n) : quiet(n));
    if (!left()) return;
    if (voiceOf(r) === 'own')
      return {
        question: {
          need: 'recordings',
          text: `Everything is ready for your voice: ${left()} ${footage ? 'voice-over' : 'sentence'}${left() === 1 ? '' : 's'} to record. Open the video, record or upload them, then continue.`,
        },
      };
    const p = voiceOf(r);
    if (p === 'none') return;
    if (!L.settings(n).voice?.voice && !(p === 'openrouter' && L.settings(n).voice?.model)) {
      const v = await Speech.choose(p).catch(e => null);
      if (!v)
        return {
          question: {
            text: `No voice could be chosen for ${p === 'openrouter' ? 'OpenRouter' : 'ElevenLabs'}. Add its key in Settings, or choose a voice in the project's settings, then continue.`,
          },
        };
      L.setSettings(n, { voice: { ...L.settings(n).voice, provider: p, ...v } });
      note(r, `Voice: ${v.name}`);
    }
    const x = await command(r, 'speak', n);
    if (!x.ok) return { question: { text: `The voice could not be generated. ${x.out}` } };
  },
};
const publishStage = {
  name: 'Title, text and thumbnail',
  work: r =>
    `Prepare the video for YouTube with the publish-video skill: publish.json and thumbnail.js. ${r.kind === 'footage' ? 'For the thumbnail, use a good frame from the timeline: save it with "frames <video> <second> keep" and draw it large in thumbnail.js.' : ''} Make the thumbnail and look at it.`,
  check: async r => [...(await ran(r, 'thumbnail', r.project)), ...V.publishProblems(r.project)],
};
const musicStage = {
  name: 'Music',
  skip: r => !!E.musicOf(r.project)?.file,
  work: r =>
    `Decide about background music. Follow what the user asked for; if they said nothing, choose what fits the video, or none if it would disturb. "music ${r.project} <style>" makes a free piece (styles: \"help\" lists them); "compose" costs money, so use it only when the user asked for special music. Set its level under the voice with "project ${r.project} music.level=-16" if needed. If you decide against music, say why in one sentence.`,
  check: () => [],
  // Without music is fine if it was decided, not if the work broke off
  open: r => !E.musicOf(r.project)?.file,
};
const finalStage = {
  name: 'Final video',
  work: r => `The studio made the video, but its check found problems. Correct their cause, without starting over.`,
  first: true,
  check: async r => {
    const n = r.project,
      x = await command(r, 'final', n);
    if (!x.ok) return [`The video could not be made:\n${x.out}`];
    return [...(await V.verify(n)), ...V.publishProblems(n)];
  },
};
const STAGES = {
  script: [
    {
      name: 'Plan',
      work: () =>
        'Research the subject and write PLAN.md with the plan-video skill: the idea, who it is for, the scenes, and every fact with where you checked it. Do not write the script yet.',
      check: r => own(r.project, 'PLAN.md', 400),
    },
    {
      name: 'Script',
      work: () =>
        'Write SCRIPT.md with the plan-video skill, from PLAN.md. Then read it once more as a critical viewer and improve it. Set project.json "wpm" only if the pace has to differ.',
      check: script,
    },
    {
      name: 'Pictures',
      work: () =>
        'Build the pictures for every scene in scenes.js with the build-scenes skill, and 3D scenes with the blender-scenes skill. Then use the review-video skill: run review, look at stills of every scene, and fix what you find.',
      check: pictures,
    },
    publishStage,
    voiceStage,
    {
      name: 'Pictures with the voice',
      work: () => 'With the finished voice the timing changed and the check found problems. Correct them in scenes.js.',
      first: true,
      check: pictures,
    },
    musicStage,
    finalStage,
  ],
  footage: [
    {
      name: 'Footage',
      async do(r) {
        for (const f of r.footage) {
          let at = f;
          if (Inbox.isUpload(f)) {
            const from = Inbox.find(f);
            at = 'footage/' + path.basename(from);
            {
              const k = r.footage
                  .slice(0, r.footage.indexOf(f))
                  .filter(g => Inbox.isUpload(g) && path.basename(Inbox.find(g)) === path.basename(from)).length,
                e = path.extname(from);
              if (k) at = `footage/${path.basename(from, e)}-${k + 1}${e}`;
            }
            fs.mkdirSync(L.dir(r.project) + '/footage', { recursive: true });
            if (!fs.existsSync(`${L.dir(r.project)}/${at}`)) fs.copyFileSync(from, `${L.dir(r.project)}/${at}`);
            at = `${L.dir(r.project)}/${at}`;
          } else at = path.resolve(L.footage(), f);
          const x = await command(r, 'media', r.project, 'add', at);
          if (!x.ok) throw Error(x.out);
        }
        if (C.get('listen.provider') !== 'off') {
          const x = await command(r, 'transcribe', r.project);
          if (!x.ok && !/already has/.test(x.out)) note(r, 'No transcript: ' + x.out);
        }
      },
    },
    {
      name: 'Plan',
      work: () =>
        'Look at all the footage with the edit-footage skill, and write PLAN.md: the story, the best moments with their media names and times, and what to leave out. Do not edit yet.',
      check: r => own(r.project, 'PLAN.md', 400),
    },
    {
      name: 'Edit',
      work: r =>
        `Make the video on the timeline with the edit-footage skill, from PLAN.md. ${{ none: 'It has no voice-over: titles, pictures and the original sound tell the story.', own: 'Voice-over is recorded by the user later. Use it only where it helps, and leave it without a voice.' }[voiceOf(r)] || 'Add voice-over where it helps the story. The studio generates the voice later.'} Look at frames from the whole timeline and improve it until you would publish it.`,
      check: film,
    },
    publishStage,
    voiceStage,
    {
      name: 'Edit with the voice',
      work: () => 'With the finished voice the check found problems on the timeline. Correct them.',
      first: true,
      check: film,
    },
    musicStage,
    finalStage,
  ],
};
// Whether script and pictures, or the timeline, hold together
export const sound = async r => {
  if (r.kind === 'footage') return film(r);
  const b = script(r);
  return b.length ? b : pictures(r);
};
// ---- a reviewer with fresh eyes: a conversation of its own, which cannot change the video. The author corrects what it found, once.
const faults = r => Series.findingsOf(r, A.REVIEW, true);
const reviewStage = {
  name: 'Review',
  apart: true,
  work: r =>
    `Review ${r.kind === 'footage' ? 'the edit (PLAN.md and the timeline)' : 'the script (PLAN.md and SCRIPT.md)'} as the review-script skill says. Pictures, voice, title and music come later, so do not miss them. Write ${A.REVIEW}: {"findings":[{"problem":"what is wrong, with the sentence or time","change":"what should be there instead"}]}. Only real faults; with none, the list is empty.${r.series ? ' Compare it with the earlier videos too: nothing is explained twice, contradicted, or used before it was explained. When the fault is in an EARLIER video, add "video":<its number>.' : ''}`,
  check: r => Series.checked(faults)(r),
  async after(r) {
    const l = faults(r);
    if (r.series)
      await Series.take(
        r,
        l.filter(f => f.project),
      );
    r.found = l.filter(f => !f.project);
    delete r.apart;
    note(
      r,
      r.found.length
        ? `The review found ${r.found.length} thing${r.found.length === 1 ? '' : 's'}.`
        : 'The review found nothing.',
    );
  },
};
const correctStage = {
  name: 'Corrections',
  skip: r => !r.found?.length,
  shows: r => `The review found:\n${foundText(r)}`,
  work: r =>
    `Another AI that did not see how you made this video has reviewed it and found:\n${foundText(r)}\nCheck each point yourself. Correct what is right, in ${r.kind === 'footage' ? 'the timeline' : 'SCRIPT.md'} and in PLAN.md where it belongs. Where the reviewer is wrong, leave it as it is and say why in one sentence.`,
  check: r => (r.kind === 'footage' ? film(r) : script(r)),
};
const foundText = r => r.found.map((f, i) => `${i + 1}. ${f.problem}\n   Change: ${f.change}`).join('\n');
const usualStages = r => {
  const l = [...STAGES[r.kind]];
  if (r.review) l.splice(l.findIndex(s => ['Script', 'Edit'].includes(s.name)) + 1, 0, reviewStage, correctStage);
  return l;
};
const stages = r => (r.series ? Series.stages(r, usualStages(r)) : usualStages(r));
export const stagesOf = r => stages(r).map(s => s.name);
// The plan and the last check of a series have no video, so no conversation either
const talks = r => !['plan', 'final'].includes(r.task);
const runEnv = r => ({ STUDIO_RUN: '1', STUDIO_RUN_ID: r.id, STUDIO_PROJECT: r.project });
const note = (r, t) => {
  r.log.push({ at: Date.now(), text: C.hide(String(t)).slice(0, 600) });
  r.log = r.log.slice(-300);
};
// The name of the order. One that is made again and again has the date as well.
const nameFor = r => {
  const day = r.repeats ? ` ${D.isoDay(Date.now(), home())}` : '';
  return (
    [...String(r.title).replace(/[\p{Cc}\s]+/gu, ' ')]
      .slice(0, 90 - day.length)
      .join('')
      .trim() + day
  );
};
const voiceText = r =>
  `VOICE\n${{ own: 'The user records it later, in the studio.', none: 'No voice.' }[voiceOf(r)] || 'The studio generates it after the script and the pictures are ready. You do not have to do anything for it.'}\n`;
const REVIEWER =
  'You are reviewing a video that another AI is making. You see it for the first time and do not know how it was made. Follow the review-script skill.';
function brief(r, lead) {
  if (r.series) return Series.brief(r, lead) + (r.task ? '' : '\n' + voiceText(r));
  const before = r.repeats
    ? runs()
        .filter(x => x.item === r.item && x.id !== r.id && x.project)
        .map(x => {
          const t = C.readJson(L.dir(x.project) + '/publish.json', {}).title;
          return `- ${t || L.title(x.project)}`;
        })
        .slice(0, 60)
    : [];
  return `${lead || 'You are making a finished video without a person watching. Follow the make-video skill.'}\n\nTITLE OF THE ORDER\n${r.title}\n\nWHAT THE USER WANTS\n${r.brief}\n\n${voiceText(r)}${before.length ? `\nAlready made from this order, so choose something new:\n${before.join('\n')}\n` : ''}`;
}
// Makes one video, stage after stage. Runs in a process of its own: node video.mjs work <run>
export async function make(id) {
  if (!C.get('schedule.on')) throw Error('Jobs are not allowed in Settings.');
  let r = await change(id, r => {
    if (r.state === 'running' && r.pid !== process.pid && r.pid && C.alive(r.pid, r.born))
      throw Error('This video is already being made.');
    r.state = 'running';
    Object.assign(r, C.me());
    delete r.paused;
  });
  const stop = new AbortController();
  let ending = false;
  process.on('SIGTERM', () => {
    ending = true;
    stop.abort();
    setTimeout(() => process.exit(143), 3000);
  });
  // `ask` writes into the same file from another process, so its question is taken over before saving
  const keep = () =>
    locked(() => {
      if (ending) return;
      const now = C.readJson(file(id), {});
      if (now.state === 'stopped') {
        r.state = 'stopped';
        return;
      }
      if (now.question && !r.question) r.question = now.question;
      for (const k of CHOICE)
        if (now[k] === undefined) delete r[k];
        else r[k] = now[k];
      C.saveJson(file(id), r);
    });
  // Waiting for a limit or a connection is not counted as work
  let still = 0;
  const t0 = Date.now(),
    was = r.active,
    spent = () => was + Date.now() - t0 - still,
    tick = setInterval(() => {
      r.active = spent();
      keep();
    }, 5000),
    end = async (state, more = {}) => {
      clearInterval(tick);
      r.active = spent();
      Object.assign(r, more, { state });
      for (const k of ['pid', 'born', 'paused', 'talks']) delete r[k];
      note(r, { done: 'Finished.', waiting: 'Waiting for you.', failed: 'Stopped: ' + (more.error || '') }[state]);
      if (r.project && talks(r) && L.exists(r.project))
        await Chat.closed(r.project, id, { state: 'stopped', over: true });
      await keep();
    };
  // Messages of the user in the chat are answered between two steps. true = something was said; null = it needs the user first
  const talk = async () => {
    let said = false;
    for (;;) {
      if (!talks(r) || r.state === 'stopped' || stop.signal.aborted) return said;
      const m = await Chat.between(r.project, { tool: r.assistant || usualTool(), model: r.model });
      if (!m) break;
      if (!r.talks) note(r, 'Your message in the chat is answered.');
      r.talks = said = true;
      await keep();
      let is;
      for (let t = Date.now(); !stop.signal.aborted && r.state !== 'stopped'; t = Date.now()) {
        is = Chat.load(r.project).messages.find(x => x.id === m)?.state;
        if (!['waiting', 'working', 'paused'].includes(is)) break;
        await new Promise(ok => setTimeout(ok, Math.min(1000, +process.env.STUDIO_POLL || 1000)));
        still += Date.now() - t;
      }
      if (is !== 'done') {
        said = null;
        break;
      }
    }
    delete r.talks;
    await keep();
    return said;
  };
  const UNSETTLED =
    'Your message in the chat needs you: there is a question or a problem. The job goes on when that is settled.';
  const passed = async s => {
    await s.after?.(r);
    r.stage++;
    r.tries = 0;
    await keep();
  };
  const late = s =>
      `The time limit of ${C.get('schedule.hours')} hours was reached during "${s.name}". Answer to continue with the same time again.`,
    timeUp = () => spent() > C.get('schedule.hours') * HOUR,
    needs = (text, need) => end('waiting', { question: { text, at: Date.now(), ...(need ? { need } : {}) } });
  try {
    if (r.task && !(await Series.ready(r))) {
      note(r, 'This video was changed by you meanwhile, so it stays as it is. What was found is a suggestion now.');
      return await end('done', { finished: Date.now() });
    }
    if (!r.task && r.project && !L.exists(r.project)) {
      const gone = r.project;
      delete r.project;
      delete r.session;
      r.stage = 0;
      throw Error(
        `The video "${r.called || gone}" is no longer there: it was moved to the trash or deleted. Continue starts this video from the beginning.`,
      );
    }
    if (!r.project) {
      const n = L.create(nameFor(r), r.repo, { footage: r.kind === 'footage', format: r.format, other: true });
      r.project = n;
      r.called = L.title(n);
      O.write(r.project, { ...r.options, ...(r.voice && r.voice !== 'none' ? { voice: r.voice } : {}) });
      note(r, `Created the video "${L.title(n)}"`);
      await keep();
      if (r.series) await Series.made(r);
    }
    if (talks(r)) {
      if (r.session) await Chat.bring(r.project, r.by || usualTool(), r.session);
      delete r.session;
      await Chat.closed(r.project, id);
    }
    process.env.STUDIO_RUN = '1';
    process.env.STUDIO_PROJECT = r.project;
    const S = stages(r),
      n = r.project,
      max = C.get('schedule.attempts');
    while (r.stage < S.length) {
      const s = S[r.stage];
      if ((await talk()) === null) return await needs(UNSETTLED, 'chat');
      if (stop.signal.aborted) return;
      if (r.state === 'stopped') return clearInterval(tick);
      if (timeUp()) return await needs(late(s));
      if (s.skip?.(r)) {
        r.stage++;
        await keep();
        continue;
      }
      if (s.do) {
        note(r, s.name);
        await keep();
        const x = await s.do(r);
        if (stop.signal.aborted) return;
        if (x?.question) return await needs(x.question.text, x.question.need);
      } else {
        let bad = s.first ? await s.check(r) : null;
        if (stop.signal.aborted) return;
        let waited = false,
          vain = 0,
          since = 0;
        while (bad === null || bad.length) {
          if (timeUp()) return await needs(late(s));
          if (r.tries >= max) {
            r.tries = 0;
            return await needs(
              `"${s.name}" still has problems after ${max} attempts:\n${bad ? bad.join('\n').slice(0, 1500) : 'The work was not finished.'}\nHow should it continue?`,
            );
          }
          r.tries++;
          note(r, `${s.name}${r.tries > 1 ? `, attempt ${r.tries}` : ''}`);
          await keep();
          // It may have been changed meanwhile
          const tool = r.assistant || usualTool();
          // Another assistant does not know the conversation of the one before
          if ((r.by || tool) !== tool) for (const k of ['session', 'apart']) delete r[k];
          r.by = tool;
          const all = r.answers || [],
            found = bad?.length ? bad.join('\n').slice(0, 5000) : '';
          // known = the assistant has the order already
          const prompt = known => {
            const said = all
              .slice(known ? (r.heard ?? all.length - 1) : 0)
              .map(a => `\nYou asked: ${a.question}\nThe user answered: ${a.answer}\n`)
              .join('');
            return `${known ? '' : brief(r, s.apart && REVIEWER) + '\n'}THIS STEP: ${s.name}\n${s.work(r)}\n${said}${found ? `\nThe studio checked your work and found:\n${found}\n` : ''}\nDo only this step, completely.${s.apart ? '' : ` If you cannot go on without the user, run: node ${C.ROOT}/video.mjs ask ${n} "<one clear question>" and stop.`}`;
          };
          const text = [
            `Step ${r.stage + 1} of ${S.length}: ${s.name}${r.tries > 1 ? `, attempt ${r.tries}` : ''}`,
            ...all.slice(r.heard ?? 0).map(a => `Asked: ${a.question}\nYour answer: ${a.answer}`),
            s.shows?.(r),
            found && `The check found:\n${found}`,
          ]
            .filter(Boolean)
            .join('\n\n');
          const x = await assist(
            r,
            tool,
            { prompt, text, step: r.stage + 1, apart: !!s.apart },
            stop.signal,
            C.get('schedule.hours') * 60 - spent() / 6e4,
          );
          if (stop.signal.aborted) return;
          if (!x.again && !x.pause) await x.end?.(x.error ? { state: 'failed', error: x.error } : { state: 'done' });
          await keep();
          if (r.state === 'stopped') return clearInterval(tick);
          if (r.question) {
            r.heard = all.length;
            return await needs(r.question.text);
          }
          if (x.again) {
            r.tries--;
            await x.end?.({ state: 'paused', why: 'It used its share of the spending limit.', until: Date.now() });
            note(r, 'It used its share of the spending limit and goes on with a new one.');
            continue;
          }
          if (x.wait) {
            r.tries--;
            if (!waited) note(r, x.error);
            waited = true;
            await new Promise(ok => setTimeout(ok, +process.env.STUDIO_POLL || 15000));
            continue;
          }
          // Nobody's fault and over by itself: it waits, and this was no attempt
          if (x.pause) {
            r.tries--;
            if (x.moved) vain = since = 0;
            since ||= Date.now();
            const until = A.again(x.pause, vain++);
            if (Math.max(Date.now(), x.pause.until || 0) - since > A.DAY)
              return await needs(`${x.pause.why} This does not pass within a day. Answer to try again.`);
            r.paused = { why: x.pause.why, until };
            await x.end?.({ state: 'paused', why: x.pause.why, until });
            note(r, `${x.pause.why} It goes on by itself at ${D.recent(until, home())}.`);
            await keep();
            // With another assistant or model there is nothing to wait for
            const with0 = `${r.assistant} ${r.model}`,
              other = () => `${r.assistant} ${r.model}` !== with0;
            for (let t; (t = Date.now()) < until && r.state !== 'stopped' && !stop.signal.aborted && !other();) {
              await new Promise(ok => setTimeout(ok, Math.min(2000, until - t)));
              still += Date.now() - t;
            }
            if (other()) vain = since = 0;
            delete r.paused;
            if (stop.signal.aborted) return;
            if (r.state === 'stopped') return clearInterval(tick);
            continue;
          }
          if (!x.limit) r.heard = all.length;
          if (x.limit) return await needs(`${x.error} Give a new limit in US dollars to continue.`, 'limit');
          if (x.error && x.login) return await needs(x.error);
          if (x.error) {
            note(r, x.error);
            if (/took too long/.test(x.error)) continue;
          }
          bad = await s.check(r);
          if (stop.signal.aborted) return;
          if (x.error && s.open?.(r)) bad.push('It is not finished.');
          if (x.error && bad.length) bad.unshift('The last attempt stopped early: ' + x.error);
          if (bad.length) note(r, 'Found: ' + bad.join(' '));
          const said = await talk();
          if (stop.signal.aborted) return;
          if (said === null) {
            if (!bad.length) await passed(s);
            return await needs(UNSETTLED, 'chat');
          }
          // What the user asked for may have changed the result
          if (said) bad = await s.check(r);
          if (stop.signal.aborted) return;
        }
      }
      await passed(s);
    }
    await end('done', { finished: Date.now() });
  } catch (e) {
    if (!stop.signal.aborted) await end('failed', { error: C.hide(e.message) });
  }
}
async function assist(r, tool, { prompt, text, step, apart }, signal, minutes) {
  const n = r.project,
    paid = tool !== 'claude' || !!C.key('anthropic'),
    own = !!C.user() && C.ownKey(tool === 'claude' ? 'anthropic' : 'openrouter', 'assistant'),
    b = paid ? await Spend.begin(n, own) : { usd: null },
    id = b.id;
  if (b.error) return { error: b.error, ...(b.wait ? { wait: true } : { limit: true }) };
  let moved = false;
  const mode = apart ? 'review' : A.jobMode(tool, r.mode),
    model = A.modelFor(tool, r.model),
    inChat = talks(r)
      ? await Chat.step(n, {
          tool,
          model,
          mode,
          text,
          prompt,
          job: { run: r.id, step, ...(apart ? { apart } : {}) },
          session: r.apart,
        })
      : null;
  const x = await A.work(n, tool, {
    prompt: inChat ? inChat.prompt : prompt(!!r.session),
    session: inChat ? inChat.session : r.session,
    point: inChat?.point,
    onStart: inChat?.onStart,
    onSession: inChat?.onSession,
    model: r.model,
    may: mode,
    usd: b.usd,
    web: C.get('schedule.web'),
    env: runEnv(r),
    signal,
    minutes: Math.max(1, minutes),
    onEvent: e => {
      moved = true;
      inChat?.onEvent(e);
      if (e.text) note(r, e.text);
      else if (e.tool)
        note(
          r,
          `${e.tool === 'refused' ? 'Refused:' : e.tool} ${A.stepAbout(e.tool, e.input, e.fault)}${e.fault && e.tool !== 'refused' ? ' (refused)' : ''}`,
        );
    },
    onCost: c => {
      if (!id) return false;
      Spend.settle(id, c);
      return Spend.over(id, c, own);
    },
  });
  if (id) await Spend.settle(id, x.cost || 0, { hold: 0, ...(x.guess ? { state: 'estimated' } : {}) });
  x.moved = moved;
  // A conversation that cannot be continued would fail in every attempt
  const lost = !!x.error && /conversation|session/i.test(x.error);
  if (apart) {
    r.apart = x.session || r.apart;
    if (lost) delete r.apart;
  }
  if (inChat)
    x.end = o =>
      inChat.end(
        { ...o, ...(x.text?.trim() && !x.pause ? { answer: x.text.trim() } : {}), cost: x.cost || 0 },
        { point: x.point, session: x.session, lost },
      );
  else {
    r.session = x.session || r.session;
    if (lost) delete r.session;
  }
  if (x.limit && Spend.left(own) > 0.05) {
    x.limit = false;
    x.again = true;
    x.error = '';
  }
  if (/log ?in|authenticat|api key/i.test(x.error || '')) x.login = true;
  return x;
}
