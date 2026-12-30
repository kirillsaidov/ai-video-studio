// A series: several videos that build on each other, made one after another by the AI alone. A folder is a series.
// series/<id>.json holds the order, the plan, what the videos covered and what does not fit together. All work is done by ordinary runs of runner.mjs:
// one for the plan, one for each video, one for a correction in an earlier video, one for the last look at everything. Here is decided which comes next.
import fs from 'fs';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as Chat from './chat.mjs';
import * as D from './dates.mjs';
import * as E from './edit.mjs';
import * as L from './lib.mjs';
import * as Lib from './library.mjs';
import * as O from './options.mjs';
import * as R from './runner.mjs';
import * as Spend from './spend.mjs';
import * as V from './verify.mjs';
import * as Ver from './versions.mjs';
import * as When from './repeat.mjs';
import { home } from './zone.mjs';
const DIR = () => C.home() + '/series',
  file = id => {
    if (!/^[a-z0-9]{8}$/.test(id || '')) throw Error('There is no such series.');
    return `${DIR()}/${id}.json`;
  },
  locked = f => C.locked(C.home() + '/series.lock', f);
export const MOST = 50;
// Where the plan is made, before there is any video
const workspace = id => `.series-${id}`;
// What the user wrote after the first instructions, kept to be read again
const asked = (s, x) => (s.wishes = [...(s.wishes || []), { at: Date.now(), ...x }].slice(-50));
export const load = id => {
  const s = C.readJson(file(id), null);
  if (!s) throw Error('There is no such series.');
  return s;
};
export const all = () =>
  (fs.existsSync(DIR()) ? fs.readdirSync(DIR()) : [])
    .filter(f => f.endsWith('.json'))
    .map(f => C.readJson(`${DIR()}/${f}`, null))
    .filter(Boolean)
    .sort((a, b) => b.created - a.created);
const change = (id, f) =>
  locked(() => {
    const s = load(id);
    f(s);
    C.saveJson(file(id), s);
    return s;
  });
const runsOf = id => R.runs().filter(r => r.series === id);
const say = (s, text) => {
  s.log = [...(s.log || []), { at: Date.now(), text: C.hide(String(text)).slice(0, 600) }].slice(-200);
};
export const HELP = `{"title":"D for beginners","brief":"What the whole series is about, for whom, how long each video is, what has to be in it","count":8,"folder":"Learn D"}
  folder: an existing folder is continued, with what its videos cover; a new one is made
  count: how many videos to make now, 1 to ${MOST}
  start: {"type":"now"} or {"type":"once","at":"2027-01-05T09:00"}, when the work begins with the plan
  pace: without it one video after another; or a rule that repeats, such as {"type":"repeat","times":["09:00"],"weekdays":[1]}, for one video each time. It has no end of its own: count says how many
  kind, format, repo, footage, assistant, model, mode, review, voice and options are the same as in an order for one video (see schedule.add) and count for every video.
  When a folder is continued, options that are left out are those of its last video.`;
const text = (v, what, least, most) => {
  v = String(v ?? '')
    .replace(/\r/g, '')
    .trim();
  if (v.length < least) throw Error(least > 1 ? `${what} is too short.` : `${what} is missing.`);
  if (v.length > most) throw Error(`${what} is too long.`);
  return v;
};
const count = v => {
  v = +v;
  if (!Number.isInteger(v) || v < 1 || v > MOST) throw Error(`Say how many videos to make, 1 to ${MOST}.`);
  return v;
};
const folderNow = v => Lib.folders().find(f => f.toLowerCase() === String(v).trim().toLowerCase());
// The videos of a folder in the order they were made
const inFolder = f =>
  Lib.list({ folder: f, state: 'all', sort: 'created' })
    .reverse()
    .map(p => p.name);
// What a continued folder uses: the choices of its last video
export function defaults(folder) {
  const f = folderNow(folder),
    l = f ? inFolder(f) : [],
    n = l.at(-1);
  if (!n) return { videos: 0 };
  const { repo, format, voice, ...options } = O.values(n),
    known = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  return {
    videos: l.length,
    last: L.title(n),
    kind: L.kind(n),
    options: known,
    ...(voice ? { voice } : {}),
    ...(repo ? { repo } : {}),
    ...(format && L.kind(n) === 'footage' ? { format } : {}),
  };
}
export async function add(x) {
  const { folder, count: n, start, pace, ...order } = x || {},
    name = text(folder, 'The name of the folder', 1, 60),
    was = folderNow(name),
    old = was ? defaults(was) : { videos: 0 };
  if (order.when) throw Error('A series has "start" and "pace" instead of "when".');
  // A model and a voice belong to their service
  const says = order.voice || order.options?.voice;
  if (says && old.videos && says !== old.voice) for (const k of ['voice.model', 'voice.voice']) delete old.options[k];
  const o = R.clean(
    old.videos
      ? {
          ...order,
          kind: order.kind || old.kind,
          options: (order.kind || old.kind) === old.kind ? { ...old.options, ...order.options } : order.options,
          voice: order.voice || order.options?.voice || old.voice,
          repo: order.repo ?? order.options?.repo ?? old.repo,
          format: order.format || order.options?.format || old.format,
        }
      : order,
    home(),
  );
  delete o.when;
  const s = {
    id: crypto.randomUUID().slice(0, 8),
    ...o,
    count: count(n),
    folder: was || name,
    created: Date.now(),
    phase: 'plan',
    videos: [],
    log: [],
  };
  const begin = When.clean(start || { type: 'now' }, home());
  if (When.repeats(begin)) throw Error('A series starts once. Use "pace" for one video at each time.');
  s.next = R.starts(begin);
  if (pace) {
    s.pace = When.clean(pace, home());
    if (!When.repeats(s.pace)) throw Error('"pace" is a rule that repeats, or is left out.');
    // The number of videos is the end
    delete s.pace.until;
    delete s.pace.count;
  }
  return locked(() => {
    fs.mkdirSync(DIR(), { recursive: true });
    C.saveJson(file(s.id), s);
    return s;
  });
}
// ---- the plan
const entry = (v, i) => ({
  title: text(v?.title, `The title of video ${i + 1}`, 1, 90).replace(/\s+/g, ' '),
  covers: text(v?.covers, `What video ${i + 1} covers`, 1, 3000),
  needs: String(v?.needs ?? '')
    .trim()
    .slice(0, 1500),
  leaves: String(v?.leaves ?? '')
    .trim()
    .slice(0, 1500),
});
const once = l => {
  const seen = new Set();
  for (const v of l) {
    const k = v.title.toLowerCase();
    if (seen.has(k)) throw Error(`Two videos are called "${v.title}".`);
    seen.add(k);
  }
  return l;
};
const begun = v => !!v.run || v.skipped;
// Change the plan by hand: the whole list, in order. Videos that have begun stay first and as they are.
export const plan = (id, { thread, videos, wish }) =>
  change(id, s => {
    if (wish !== undefined && String(wish).trim()) {
      if (s.phase !== 'review') throw Error('The AI can be asked for another plan while the plan waits for you.');
      s.wish = text(wish, 'What should be different', 3, 4000);
      asked(s, { text: s.wish });
      s.count = Math.max(1, s.videos.filter(v => !begun(v)).length);
      s.phase = 'plan';
      s.next = Date.now();
      say(s, 'You asked for another plan.');
      return;
    }
    if (!s.videos.length) throw Error('There is no plan yet.');
    if (['done', 'final'].includes(s.phase)) throw Error('Every video is made. Add more videos to the series first.');
    if ((s.was || s.phase) === 'plan') throw Error('The AI is writing the plan. Wait until it is ready.');
    if (thread !== undefined) s.thread = text(thread, 'The thread', 1, 4000);
    if (videos === undefined) return;
    if (!Array.isArray(videos) || !videos.length || videos.length > 200) throw Error('Give the list of videos.');
    const old = new Map(s.videos.map(v => [v.id, v])),
      done = s.videos.filter(begun);
    done.forEach((v, i) => {
      if (videos[i]?.id !== v.id)
        throw Error(`"${v.title}" has begun, so it stays where it is in the list. Change only the videos after it.`);
    });
    const list = videos.map((v, i) => {
      const was = v.id && old.get(v.id);
      if (was && begun(was)) return was;
      const e = entry({ ...was, ...v }, i),
        same = was && ['title', 'covers', 'needs', 'leaves'].every(k => was[k] === e[k]);
      return same ? was : { ...(was || {}), id: was?.id || crypto.randomUUID().slice(0, 8), ...e, mine: true };
    });
    s.videos = once(list);
    if (s.phase === 'review') s.count = s.videos.length - done.length;
  });
// Another assistant, model or permissions, for everything that is still to be made
export async function choose(id, x) {
  const s = await change(id, s => R.apply(s, x));
  await R.chooseAll(id, x);
  return s;
}
export const start = id =>
  change(id, s => {
    if (s.phase !== 'review') throw Error('There is no plan that waits for you.');
    s.phase = 'work';
    s.rounds = 0;
    s.next = s.pace ? When.nextTime(s.pace, Date.now(), 0) : Date.now();
    say(s, 'You approved the plan.');
  });
// More videos for a series
export const extend = (id, { count: n, brief }) =>
  change(id, s => {
    if (!['review', 'work', 'final', 'done'].includes(s.phase)) throw Error('Continue this series first.');
    s.count = count(n);
    if (brief) s.wish = text(brief, 'What the new videos are about', 3, 4000);
    asked(s, { text: brief ? s.wish : '', more: s.count });
    s.more = true;
    delete s.before;
    s.phase = 'plan';
    s.next = Date.now();
    delete s.report;
    say(s, `${s.count} more video${s.count === 1 ? '' : 's'}.`);
  });
export async function stop(id) {
  // After the series is complete, a video whose recordings are there may still be finished
  const live = runsOf(id).filter(r => ['queued', 'running'].includes(r.state));
  await change(id, s => {
    if (['done', 'stopped'].includes(s.phase)) {
      if (!live.length) throw Error('This series is not being made.');
    } else {
      s.was = s.phase;
      s.phase = 'stopped';
    }
    say(s, 'Stopped.');
  });
  return live;
}
export async function resume(id) {
  const stuck = runsOf(id).filter(r => ['stopped', 'failed'].includes(r.state) && !left(load(id), r));
  const s = await change(id, s => {
    if (s.phase === 'stopped') s.phase = s.was || 'work';
    else if (!stuck.length) throw Error('This series is not stopped.');
    delete s.was;
    delete s.error;
  });
  for (const r of stuck) await R.resume(r.id);
  return s;
}
// Something that cannot be finished must not hold up the others for ever: a video, a correction, or the last check
export async function skip(id, run) {
  const r = runsOf(id).find(r => r.id === run);
  if (!r) throw Error('There is no such work in this series.');
  if (['running', 'queued', 'done'].includes(r.state))
    throw Error('Only work that is stopped or waits for you can be left out.');
  if (r.task === 'plan') throw Error('Without a plan there is no series. Answer, or remove the series.');
  await R.markStopped(run);
  return change(id, s => {
    if (r.video) s.videos.find(v => v.id === r.video).skipped = true;
    s.dropped = [...(s.dropped || []), run];
    if (r.task === 'fix') for (const f of r.findings) suggest(s, { project: r.project, ...f }, r.by0);
    if (r.task === 'final') s.rounds = 9;
    say(s, `"${r.title}" is left out.`);
  });
}
const left = (s, r) => !!s.dropped?.includes(r.id);
export const settle = (id, note) =>
  change(id, s => {
    if (!s.notes?.some(n => n.id === note)) throw Error('There is no such suggestion.');
    s.notes = s.notes.filter(n => n.id !== note);
  });
export async function forget(id) {
  const s = load(id),
    l = runsOf(id);
  if (l.some(r => r.state === 'running')) throw Error('Stop it first.');
  await change(id, s => (s.phase = 'stopped'));
  for (const r of l) await R.forget(r.id);
  fs.rmSync(L.dir(workspace(s.id)), { recursive: true, force: true });
  await locked(() => fs.rmSync(file(id), { force: true }));
}
// A folder has another name now, or is gone
export const renamed = async (from, to) => {
  for (const s of all()) if (s.folder === from) await change(s.id, s => (to ? (s.folder = to) : (s.gone = true)));
};
export const place = (id, folder) =>
  change(id, s => {
    s.folder = folderNow(folder) || text(folder, 'The name of the folder', 1, 60);
    delete s.gone;
  });

// ---- what the AI is told and what it leaves behind
const lines = l => l.filter(Boolean).join('\n');
const about = (v, i) =>
  lines([
    `${i}. ${v.title}`,
    `   Covers: ${v.covers}`,
    v.needs && `   Needs from earlier videos: ${v.needs}`,
    v.leaves && `   Leaves for later: ${v.leaves}`,
  ]);
// The videos before this one, numbered through the whole folder: those that were there and those made here
export function earlier(s, r) {
  const here = s.videos.findIndex(v => v.id === r?.video),
    mine = (here < 0 ? s.videos : s.videos.slice(0, here)).filter(v => v.project && !v.skipped),
    made = new Set(s.videos.map(v => v.project));
  return [
    ...(s.before || []).filter(n => !made.has(n)).map(n => ({ project: n })),
    ...mine.map(v => ({ project: v.project, video: v })),
  ]
    .filter(x => L.exists(x.project))
    .map((x, i) => ({ ...x, n: i + 1, title: L.title(x.project) }));
}
const TEXTS = ['SCRIPT.md', 'PLAN.md', 'scenes.js', 'publish.json'];
// The text of the earlier videos lies beside the work, so the AI can read it without a way into the other projects
function material(s, r) {
  const at = L.dir(r.project) + '/build/series',
    l = earlier(s, r);
  // Its numbers count for this run, also when a video is deleted meanwhile
  r.order = l.map(x => x.project);
  fs.rmSync(at, { recursive: true, force: true });
  fs.mkdirSync(at, { recursive: true });
  for (const x of l) {
    const d = `${at}/${x.n}`,
      from = L.dir(x.project);
    fs.mkdirSync(d);
    for (const f of TEXTS)
      if (fs.lstatSync(`${from}/${f}`, { throwIfNoEntry: false })?.isFile())
        fs.copyFileSync(`${from}/${f}`, `${d}/${f}`);
    if (L.kind(x.project) === 'footage')
      try {
        fs.writeFileSync(d + '/timeline.txt', E.describe(x.project));
      } catch {}
    let bytes = 0;
    for (const k of ['code', '3d'])
      if (fs.lstatSync(`${from}/${k}`, { throwIfNoEntry: false })?.isDirectory())
        for (const f of fs.readdirSync(`${from}/${k}`)) {
          const st = fs.lstatSync(`${from}/${k}/${f}`);
          if (!st.isFile() || f.endsWith('.blend') || st.size > 4e4 || (bytes += st.size) > 4e5) continue;
          fs.mkdirSync(`${d}/${k}`, { recursive: true });
          fs.copyFileSync(`${from}/${k}/${f}`, `${d}/${k}/${f}`);
        }
  }
  return l;
}
const noteText = v => {
  const c = v.covered;
  if (!c) return '';
  return lines([
    `   Really covered: ${c.covered.join('; ')}`,
    c.terms.length && `   Terms explained: ${c.terms.join(', ')}`,
    c.examples.length && `   Examples and code: ${c.examples.join('; ')}`,
    c.look && `   Look: ${c.look}`,
  ]);
};
const folderText = (l, long = 12) =>
  l.length
    ? l
        .map((x, i) =>
          lines([
            `${x.n}. ${x.title} (build/series/${x.n}/, project ${x.project})`,
            i >= l.length - long && x.video && noteText(x.video),
          ]),
        )
        .join('\n')
    : 'There are none yet.';
const head = s =>
  `THE SERIES\n${s.title}\n\nWHAT THE USER WANTS\n${s.brief}\n${s.thread ? `\nTHE THREAD THROUGH IT\n${s.thread}\n` : ''}`;
// The beginning of every run of a series, in place of the usual order
export function brief(r, lead) {
  const s = load(r.series),
    l = material(s, r),
    all = `\nVIDEOS BEFORE THIS\n${folderText(l)}\nTheir texts and code lie in build/series/<number>/. Read what you build on instead of guessing.\n`;
  if (r.task === 'plan')
    return `You are planning a series of videos without a person watching. Follow the make-series skill.\n\n${head(s)}${all}`;
  if (r.task === 'final')
    return `You are checking a finished series of videos. Follow the make-series skill.\n\n${head(s)}${all}`;
  if (r.task === 'fix')
    return `You are correcting one video of a series, without a person watching. Follow the make-series and make-video skills. Change only what is asked.\n\n${head(s)}`;
  const i = s.videos.findIndex(v => v.id === r.video),
    v = s.videos[i],
    later = s.videos.slice(i + 1).filter(v => !v.skipped);
  r.later = later.map(v => v.id);
  return `${lead || 'You are making one video of a series, without a person watching. Follow the make-series and make-video skills.'}\n\n${head(s)}${all}
${lead ? 'THE VIDEO TO REVIEW' : 'THIS VIDEO'}, NUMBER ${l.length + 1}
${about(v, l.length + 1)}

VIDEOS AFTER THIS
${later.map((v, k) => about(v, l.length + 2 + k)).join('\n') || 'This is the last one for now.'}
`;
}
const read = (r, f) => {
  let t;
  try {
    t = fs.readFileSync(`${L.dir(r.project)}/${f}`, 'utf8');
  } catch {
    throw Error(`${f} is not written yet.`);
  }
  try {
    return JSON.parse(t);
  } catch (e) {
    throw Error(`${f} is not valid JSON: ${e.message}`);
  }
};
export const checked = f => r => {
  try {
    f(r);
    return [];
  } catch (e) {
    return [e.message];
  }
};
const strings = (v, what, most = 40) => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw Error(`"${what}" is a list of texts.`);
  return v
    .map(x => x.trim().slice(0, 400))
    .filter(Boolean)
    .slice(0, most);
};
const planOf = r => {
  const s = load(r.series),
    x = read(r, 'plan.json');
  if (!Array.isArray(x.videos)) throw Error('plan.json needs "videos", a list.');
  if (x.videos.length !== s.count) throw Error(`The user wants ${s.count} videos; plan.json has ${x.videos.length}.`);
  const l = once(x.videos.map(entry));
  for (const [i, v] of l.entries())
    if (v.covers.length < 40) throw Error(`Say more exactly what video ${i + 1} covers.`);
  const kept = s.videos.filter(v => begun(v) || s.more);
  once([...kept, ...l]);
  return { thread: text(x.thread, '"thread" in plan.json', 40, 4000), videos: l };
};
// own = faults of this very video are possible too; they have no project
export const findingsOf = (r, f = 'notes/series-check.json', own = false) => {
  const x = read(r, f),
    l = (r.order || []).map((project, i) => ({ project, n: i + 1 }));
  if (!Array.isArray(x.findings)) throw Error(`${f} needs "findings", a list; empty when all fits.`);
  return x.findings.slice(0, 30).map((f, i) => {
    const mine = own && (!f?.video || +f.video === l.length + 1),
      e = l.find(y => y.n === +f?.video);
    if (!e && !mine)
      throw Error(
        `Finding ${i + 1}: "video" is the number of an earlier video${l.length ? `, 1 to ${l.length}` : ', and there are none'}. ${own ? 'Leave it out for faults of this video.' : 'What is wrong in this video, correct at once.'}`,
      );
    return {
      ...(mine ? {} : { project: e.project }),
      problem: text(f.problem, `"problem" of finding ${i + 1}`, 10, 1500),
      change: text(f.change, `"change" of finding ${i + 1}`, 10, 1500),
    };
  });
};
const notesOf = r => {
  const x = read(r, 'notes/series.json'),
    s = load(r.series),
    first = (r.order || []).length + 1,
    c = {
      covered: strings(x.covered, 'covered'),
      terms: strings(x.terms, 'terms', 80),
      examples: strings(x.examples, 'examples'),
      look: String(x.look ?? '')
        .trim()
        .slice(0, 800),
    };
  if (!c.covered.length) throw Error('notes/series.json needs "covered": what this video really explains.');
  const later = r.later || [];
  if (x.next !== undefined && !Array.isArray(x.next)) throw Error('"next" is a list of changes to later videos.');
  const next = (x.next || []).flatMap((n, k) => {
    const id = later[+n?.video - first - 1];
    if (!id)
      throw Error(
        later.length
          ? `Change ${k + 1} in "next": "video" is the number of a later video, ${first + 1} to ${first + later.length}.`
          : 'This is the last video, so "next" stays empty.',
      );
    // The user took it out of the plan meanwhile
    const v = s.videos.find(v => v.id === id);
    if (!v) return [];
    return {
      id,
      why: text(n.why, `"why" of change ${k + 1}`, 5, 600),
      ...entry(
        { ...v, ...Object.fromEntries(['title', 'covers', 'needs', 'leaves'].filter(k => n[k]).map(k => [k, n[k]])) },
        k,
      ),
    };
  });
  return { ...c, next };
};
// Whether the user has recorded anything in it: then it is only for them to change. A voice the studio made can be made again.
const theirs = n =>
  L.kind(n) === 'footage'
    ? E.load(n).over.some(o => o.type === 'voice' && o.file && o.kind !== 'voice')
    : L.timings(n)
        .flatMap((s, i) => L.recordedIn(n, i + 1, s))
        .some(r => r && r.kind !== 'voice');
const free = (s, n) => s.videos.some(v => v.project === n) && L.exists(n) && !theirs(n);
// A finding is corrected by the studio's own step, or stands on the card as a suggestion
const suggest = (s, x, by) => {
  s.notes = [
    ...(s.notes || []).filter(n => !(n.project === x.project && n.problem === x.problem)),
    {
      id: crypto.randomUUID().slice(0, 8),
      project: x.project,
      problem: x.problem,
      change: x.change,
      by,
      at: Date.now(),
    },
  ].slice(-60);
};
export const take = (r, list) =>
  change(r.series, s => {
    if (s.taken?.includes(r.id + r.stage)) return;
    s.taken = [...(s.taken || []), r.id + r.stage].slice(-300);
    const by = r.task === 'final' ? 'the final check' : r.title;
    for (const x of list)
      if (free(s, x.project)) s.fixes = [...(s.fixes || []), { ...x, by }];
      else suggest(s, x, by);
    if (list.length) say(s, `${list.length} thing${list.length === 1 ? '' : 's'} in earlier videos did not fit.`);
  });

// ---- the stages that a series adds. See STAGES in runner.mjs
const CHECK = `Write notes/series-check.json: {"findings":[{"video":<number of the earlier video>,"problem":"what does not fit, with the sentence","change":"what should be there instead"}]}. Only real faults in EARLIER videos belong there; with none, the list is empty. You cannot change them; the studio passes it on.`;
export const fitsStage = {
  name: 'Fits the series',
  work: () =>
    `Compare this video with the earlier ones and the plan, as the make-series skill says: nothing is explained twice, contradicted, or used before it was explained; references to other videos are right; the same words, examples and tone go on. Correct this video at once. ${CHECK}`,
  check: checked(findingsOf),
  after: r => take(r, findingsOf(r)),
};
export const notesStage = {
  name: 'Notes for the series',
  work: () =>
    'Write down what the next videos can build on, from the finished script and pictures, not from the plan: notes/series.json: {"covered":["..."],"terms":["..."],"examples":["name and content of examples and code"],"look":"colors, figures and layouts that should stay the same","next":[{"video":<number>,"why":"...","covers":"..."}]}. "next" is only for later videos whose plan has to change because of this one; "title", "covers", "needs" and "leaves" can be given.',
  check: checked(notesOf),
  after: r =>
    change(r.series, s => {
      const { next, ...covered } = notesOf(r),
        v = s.videos.find(v => v.id === r.video);
      if (!v) return;
      v.covered = covered;
      for (const { id, why, ...e } of next) {
        const x = s.videos.find(y => y.id === id);
        // What the user wrote stays; they see what the AI would change
        if (!x || begun(x)) continue;
        if (x.mine) {
          x.advice = why;
          continue;
        }
        Object.assign(x, e, { changed: why });
        say(s, `The plan of "${x.title}" was changed: ${why}`);
      }
    }),
};
const planStage = {
  name: 'Plan of the series',
  work: r => {
    const s = load(r.series),
      kept = s.videos.filter(v => begun(v) || s.more);
    return `${s.repo ? `Look into the repository with "node ${C.ROOT}/video.mjs repo ${r.project} files", search and read.\n` : ''}${s.footage ? `Every video is made from this footage: ${s.footage.map(f => f.split('/').pop()).join(', ')}\n` : ''}Plan the series with the make-series skill and write plan.json: {"thread":"how the videos lead from one to the next, and what the viewer can do at the end","videos":[{"title":"","covers":"","needs":"what it uses from earlier videos","leaves":"what it leaves for later ones"}]}, with exactly ${s.count} video${s.count === 1 ? '' : 's'}, in order.${kept.length ? `\nThese are planned already and stay before yours:\n${kept.map((v, i) => about(v, i + 1)).join('\n')}` : ''}${s.wish ? `\nWHAT THE USER WANTS DIFFERENT NOW\n${s.wish}${!s.more && s.videos.length ? `\nThe plan before was:\n${s.videos.map((v, i) => about(v, i + 1)).join('\n')}` : ''}` : ''}\nThe user reads and approves the plan before anything is made. Do not write scripts.`;
  },
  check: checked(planOf),
  after: r =>
    change(r.series, s => {
      if (s.phase !== 'plan') return;
      const p = planOf(r),
        kept = s.videos.filter(v => begun(v) || s.more);
      s.thread = p.thread;
      s.videos = [...kept, ...p.videos.map(v => ({ id: crypto.randomUUID().slice(0, 8), ...v }))];
      s.phase = 'review';
      s.reviewAt = Date.now();
      delete s.wish;
      delete s.more;
      say(s, 'The plan is ready and waits for you.');
    }),
};
const fixStage = {
  name: 'Correction',
  work: r =>
    `Another video of the series showed that something in this one does not fit:\n${r.findings.map((f, i) => `${i + 1}. ${f.problem}\n   Change: ${f.change}`).join('\n')}\nCorrect exactly this, in SCRIPT.md, scenes.js, publish.json and wherever else it appears, so that script and pictures still belong together. Leave everything else as it is.`,
  check: r => R.sound(r),
};
const lastStage = {
  name: 'Final check',
  work: () =>
    `Read all videos of the series in order, as a viewer who watches them one after another, with the make-series skill. ${CHECK} Then write notes/report.md: in a few plain sentences how the series holds together, and what the user should still look at.`,
  check: r => {
    const b = checked(findingsOf)(r),
      f = L.dir(r.project) + '/notes/report.md';
    if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8').trim().length < 40)
      b.push('notes/report.md is not written yet.');
    return b;
  },
  after: async r => {
    await take(r, findingsOf(r));
    const t = fs.readFileSync(L.dir(r.project) + '/notes/report.md', 'utf8').trim();
    await change(r.series, s => (s.report = t.slice(0, 5000)));
  },
};
// The stages of a run: for a video of a series the usual ones and two more
export function stages(r, usual) {
  if (r.task === 'plan') return [planStage];
  if (r.task === 'final') return [lastStage];
  // A video that has its voice is made again after a correction; one that waits for the user's voice goes on by itself later
  if (r.task === 'fix')
    return [
      fixStage,
      ...(!r.voice || r.voice === 'own'
        ? []
        : usual.filter(s =>
            ['Voice', 'Pictures with the voice', 'Edit with the voice', 'Final video'].includes(s.name),
          )),
    ];
  const l = [...usual],
    text = l.findIndex(s => ['Script', 'Edit'].includes(s.name)),
    title = l.findIndex(s => s.name === 'Title, text and thumbnail');
  l.splice(title + 1, 0, notesStage);
  // A separate reviewer compares it with the others too
  if (!r.review) l.splice(text + 1, 0, fitsStage);
  return l;
}
// Before a run does anything. A correction is given up when the user has begun with the video meanwhile.
export async function ready(r) {
  const s = load(r.series);
  if (r.task === 'plan' || r.task === 'final') {
    r.project = workspace(s.id);
    const d = L.dir(r.project);
    fs.mkdirSync(d + '/notes', { recursive: true });
    if (!r.stage && !r.session)
      for (const f of ['plan.json', 'notes/series-check.json', 'notes/report.md'])
        fs.rmSync(`${d}/${f}`, { force: true });
    C.saveJson(d + '/project.json', { title: s.title, ...(s.repo ? { repo: s.repo } : {}) });
    return true;
  }
  if (r.task === 'fix') {
    if (!free(s, r.project)) {
      await change(s.id, s => r.findings.forEach(f => suggest(s, { project: r.project, ...f }, r.by0)));
      return false;
    }
    if (!r.kept) await Ver.save(r.project, { name: `Before a correction for the series`, auto: true });
    r.kept = true;
    return true;
  }
  return true;
}
// A new video stands in the folder, and the plan knows it
export async function made(r) {
  const s = await change(r.series, s => {
    const v = s.videos.find(v => v.id === r.video);
    if (v) v.project = r.project;
  });
  if (!s.gone) await Lib.move(r.project, s.folder);
}

// ---- what comes next. Called again and again by the studio, for the current user.
const HELD = r => r.state === 'waiting' && r.question?.need === 'recordings';
const stuck = (s, r) => (['failed', 'stopped'].includes(r.state) || (r.state === 'waiting' && !HELD(r))) && !left(s, r);
async function step(s) {
  if (['review', 'done', 'stopped'].includes(s.phase) || s.gone) return;
  const l = runsOf(s.id);
  if (l.some(r => ['queued', 'running'].includes(r.state))) return;
  // The studio was cut off between starting a video and writing it down
  const lost = l.find(r => r.video && s.videos.some(v => v.id === r.video && !v.run));
  if (lost) return change(s.id, s => (s.videos.find(v => v.id === lost.video).run = lost.id));
  // Something needs the user first: a question, a problem, a limit
  if (l.some(r => stuck(s, r))) return;
  const later = s.next > Date.now();
  const order = Object.fromEntries(
    ['kind', 'format', 'assistant', 'model', 'mode', 'review', 'voice', 'options', 'repo', 'footage']
      .filter(k => s[k] !== undefined)
      .map(k => [k, s[k]]),
  );
  const run = x => R.begin({ ...order, series: s.id, ...x });
  if (s.phase === 'plan') {
    if (later) return;
    if (!s.before) await change(s.id, s => (s.before = folderNow(s.folder) ? inFolder(folderNow(s.folder)) : []));
    return run({ task: 'plan', title: s.title, brief: s.brief });
  }
  if (s.fixes?.length) {
    // One run for each video that has to change
    const p = s.fixes[0].project;
    // Not while the user or the assistant is at work there
    if (L.exists(p) && (L.inWork(p) || Chat.open(p))) return;
    const mine = s.fixes.filter(f => f.project === p);
    const r = await run({
      task: 'fix',
      title: `Correction of "${L.exists(p) ? L.title(p) : p}"`,
      brief: s.brief,
      project: p,
      findings: mine.map(({ problem, change }) => ({ problem, change })),
      by0: mine[0].by,
    });
    await change(s.id, s => (s.fixes = s.fixes.filter(f => f.project !== p)));
    return r;
  }
  if (s.phase === 'work') {
    const v = s.videos.find(v => !begun(v));
    if (v && later) return;
    if (v) {
      const r = await run({ video: v.id, title: v.title, brief: v.covers });
      return change(s.id, s => {
        s.videos.find(x => x.id === v.id).run = r.id;
        const left = s.videos.some(x => !begun(x));
        if (s.pace && left) s.next = When.nextTime(s.pace, Date.now(), 0) ?? Date.now();
        say(s, `"${v.title}" begins.`);
      });
    }
    return change(s.id, s => {
      s.phase = 'final';
      s.rounds = 0;
    });
  }
  // The last look at everything, once more if it led to corrections
  const last = l.find(r => r.task === 'final' && r.round === s.rounds && r.created > (s.reviewAt || 0));
  if (!last && s.rounds < 2) return run({ task: 'final', title: s.title, brief: s.brief, round: s.rounds });
  const fixed = l.some(r => r.task === 'fix' && r.created > last?.created);
  return change(s.id, s => {
    if (last && fixed && s.rounds < 1) s.rounds++;
    else {
      s.phase = 'done';
      s.finished = Date.now();
      say(s, 'The series is complete.');
    }
  });
}
export async function beat() {
  for (const s of all())
    try {
      await step(s);
    } catch (e) {
      await change(s.id, x => {
        if (x.error !== e.message) say(x, 'Problem: ' + e.message);
        x.error = C.hide(e.message);
        x.was = x.phase;
        x.phase = 'stopped';
      });
    }
}

// ---- for the page, commands and MCP
const STATE = { queued: 'waiting', running: 'working', failed: 'failed', stopped: 'stopped', done: 'ready' };
export function view(s, { log = 5, runs = runsOf(s.id) } = {}) {
  const now = runs.find(r => ['running', 'queued'].includes(r.state)) || null,
    stageOf = r => R.stagesOf(r)[r.stage] || '',
    ask = runs.filter(r => stuck(s, r) && r.state !== 'stopped'),
    record = runs.filter(r => HELD(r) && r.project && L.exists(r.project)).length;
  const videos = s.videos.map(v => {
    const r = runs.find(r => r.id === v.run),
      there = !!v.project && L.exists(v.project);
    return {
      ...v,
      ...(there ? { name: L.title(v.project), cover: Lib.cover(v.project) } : { project: undefined }),
      state: v.skipped
        ? 'left out'
        : !v.run
          ? 'planned'
          : !r
            ? 'ready'
            : v.project && !there
              ? 'removed'
              : HELD(r)
                ? 'to record'
                : r.state === 'waiting'
                  ? 'needs you'
                  : STATE[r.state],
      ...(r && !['done'].includes(r.state) && !HELD(r)
        ? {
            stage: stageOf(r),
            step: r.stage + 1,
            steps: R.stagesOf(r).length,
            ...(r.tries > 1 ? { attempt: r.tries } : {}),
          }
        : {}),
      ...(HELD(r || {}) ? { record: r.question.text } : {}),
    };
  });
  const ready = videos.filter(v => v.state === 'ready').length,
    total = videos.length ? videos.filter(v => !['left out', 'removed'].includes(v.state)).length : s.count,
    group =
      s.phase === 'stopped'
        ? 'ended'
        : s.gone || ask.length || s.phase === 'review'
          ? 'needs'
          : now?.state === 'running' && !now.paused
            ? 'working'
            : now || s.phase !== 'done'
              ? 'waiting'
              : 'ended',
    doing = () => {
      if (s.phase === 'stopped') return 'Stopped' + (s.error ? ': ' + s.error : '');
      if (s.gone) return `The folder "${s.folder}" was removed`;
      if (ask.length) return ask[0].state === 'failed' ? 'Stopped by a problem' : 'Needs your answer';
      if (s.phase === 'review') return 'The plan waits for you';
      if (now?.paused) return `${now.paused.why} It goes on by itself at ${D.recent(now.paused.until, home())}.`;
      if (now?.task === 'plan') return 'Planning the series';
      if (now?.task === 'final') return 'Checking the whole series';
      if (now?.task) return now.title;
      if (now) return `"${now.title}": ${stageOf(now)}${now.tries > 1 ? `, attempt ${now.tries}` : ''}`;
      if (s.phase === 'done') return record ? 'The AI has finished' : 'Complete';
      return s.next > Date.now() ? `Next at ${D.recent(s.next, home())}` : 'Next in line';
    },
    status = doing() + (record ? `. ${record} to record` : '');
  const { taken, fixes, dropped, was, ...rest } = s,
    made = new Set(s.videos.map(v => v.project)),
    projects = new Set([workspace(s.id), ...s.videos.map(v => v.project).filter(Boolean)]);
  return {
    ...rest,
    uses: R.uses(s),
    answers: [...runs]
      .sort((a, b) => a.created - b.created)
      .flatMap(r => (r.answers || []).map(a => ({ title: r.title, ...a }))),
    log: s.log.slice(-Math.min(200, log)),
    videos,
    group,
    status,
    // Since when it is so
    at: ask.length
      ? ask[0].log.at(-1)?.at
      : s.phase === 'review'
        ? s.reviewAt
        : s.phase === 'done'
          ? s.finished
          : s.log.at(-1)?.at || s.created,
    record,
    ready,
    total,
    ...(s.pace ? { rule: When.words(s.pace) } : {}),
    before: (s.before || []).filter(n => L.exists(n) && !made.has(n)).map(n => ({ project: n, name: L.title(n) })),
    notes: (s.notes || []).filter(n => L.exists(n.project)).map(n => ({ ...n, name: L.title(n.project) })),
    corrections: (fixes || []).length,
    spent: [...projects].reduce((a, p) => a + Spend.spentOn(p), 0),
    // What the user has to answer; the answer goes to schedule.answer with this id
    questions: (s.phase === 'stopped' ? [] : ask).map(r => ({
      id: r.id,
      video: r.video,
      project: r.project,
      title: r.title,
      state: r.state,
      text: r.question?.text || r.error || '',
      need: r.question?.need,
    })),
    ...(now
      ? {
          now: {
            id: now.id,
            title: now.title,
            task: now.task || 'video',
            stage: stageOf(now),
            say: now.log.at(-1)?.text || '',
            active: now.active,
          },
        }
      : {}),
  };
}
export const list = o => {
  const runs = R.runs();
  return all().map(s => view(s, { ...o, runs: runs.filter(r => r.series === s.id) }));
};
