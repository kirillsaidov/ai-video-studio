// Everything that is going on in the projects of the current user, for the Work page, `node video.mjs do work.list` and MCP
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Lib from './library.mjs';
import * as Chat from './chat.mjs';
import * as R from './runner.mjs';
import * as Series from './series.mjs';
import * as D from './dates.mjs';
import * as Zone from './zone.mjs';
import * as A from './assistants.mjs';
const NAMES = {
  final: 'Making the video',
  guide: 'Making the guide video',
  clean: 'Making the video without subtitles',
  thumbnail: 'Making the thumbnail',
  speak: 'Generating the voice',
  music: 'Making music',
  compose: 'Composing music',
  image: 'Generating a picture',
  clip: 'Generating a clip',
  media: 'Adding footage',
  transcribe: 'Recognizing speech',
  components: 'Downloading',
};
const READY = {
  final: 'The video is ready',
  guide: 'The guide video is ready',
  clean: 'The video is ready',
  thumbnail: 'The thumbnail is ready',
  speak: 'The voice is ready',
  music: 'The music is ready',
  compose: 'The music is ready',
  image: 'The picture is ready',
  clip: 'The clip is ready',
  media: 'The footage is added',
  transcribe: 'The speech is recognized',
};
const DAYS = 14 * 864e5,
  file = () => C.home() + '/seen.json',
  // The first time, nothing that is already finished counts as new
  marks = () => {
    const x = C.readJson(file(), null);
    if (x) return x;
    const y = { at: Date.now(), ids: {} };
    C.saveJson(file(), y);
    return y;
  };
// What has an end the user should know of: a reply, a problem, a finished video, a question of a scheduled one. Not what they stopped themselves.
// A download, or work in a project that is gone, has nothing to open.
const news = x =>
  (x.group === 'needs' || (x.group === 'ended' && x.state !== 'stopped')) &&
  (!!x.project || ['schedule', 'series'].includes(x.type));
// Read is one end of one task: when it goes on and ends again, that is new
const unread = (x, { at = 0, projects = {}, ids = {} }) =>
  news(x) && x.ended > Math.max(at, projects[x.project] || 0, Date.now() - DAYS) && ids[x.id] !== x.ended;
export function seen(/** @type {{project?: string, id?: string, jobs?: any[]}} */ { project, id, jobs } = {}) {
  const x = marks(),
    all = gather({ brief: true, jobs }),
    ids = {};
  for (const y of all) {
    const now = (!project && !id) || (id ? y.id === id : y.project === project);
    // Marks of tasks that are no longer there go
    if (now && news(y)) ids[y.id] = y.ended;
    else if (x.ids?.[y.id]) ids[y.id] = x.ids[y.id];
  }
  C.saveJson(file(), { ...x, ids });
}
const GROUP = {
  asked: 'ended',
  working: 'working',
  waiting: 'waiting',
  paused: 'waiting',
  done: 'ended',
  failed: 'ended',
  stopped: 'ended',
};
const time = ms => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? 'under 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
// What comes first, on the page and within a project
const rank = x => ({ needs: 0, ended: 1, working: x.type === 'job' ? 3 : 2, waiting: 4 })[x.group];
const status = x => (x.type === 'series' ? x.say : told(x));
const told = x =>
  (x.queue && x.group === 'ended' && !x.unread
    ? { asked: 'Waits for your answer', failed: 'Stopped by a problem' }[x.state] || 'Stopped'
    : doing(x)) +
  (x.queue ? `. ${x.queue} ${x.group === 'ended' ? `message${x.queue === 1 ? '' : 's'}` : 'more'} waiting` : '');
const doing = x =>
  x.group === 'needs'
    ? 'Needs your answer'
    : x.group === 'working'
      ? x.type === 'job'
        ? `${x.title}, ${Math.round((x.part || 0) * 100)}%`
        : `AI is working, ${time(x.worked)}`
      : x.group === 'ended'
        ? x.state === 'failed'
          ? 'Stopped by a problem'
          : x.type === 'assistant'
            ? 'New reply'
            : (x.type === 'job' && READY[x.cmd]) || 'The video is ready'
        : x.state === 'paused'
          ? `Paused until ${D.recent(x.until, Zone.home())}`
          : 'Waiting in line';
// The actions that stop one, or let it go on
const stops = x =>
  x.type === 'assistant'
    ? { do: 'assistant.stop', with: { project: x.project } }
    : x.type === 'series'
      ? { do: 'series.stop', with: { id: x.id } }
      : { do: x.type === 'job' ? 'jobs.stop' : 'schedule.stop', with: { id: x.id } };
const goesOn = x =>
  x.type === 'assistant' && ['paused', 'failed', 'stopped'].includes(x.state)
    ? { do: 'assistant.continue', with: { project: x.project } }
    : x.queue && x.state === 'asked'
      ? { do: 'queue.next', with: { project: x.project } }
      : x.type === 'schedule' && ['failed', 'stopped'].includes(x.state)
        ? { do: 'schedule.continue', with: { id: x.id } }
        : x.type === 'series' && (x.group === 'ended' ? x.state === 'stopped' : x.state === 'failed')
          ? { do: 'series.continue', with: { id: x.id } }
          : null;
// One card for each project: the most important that is unread, and what is going on
function cards(l) {
  const by = new Map();
  for (const x of l) {
    const k = x.project || x.id;
    by.set(k, [...(by.get(k) || []), x]);
  }
  return [...by.values()]
    .map(all => {
      all.sort((a, b) => rank(a) - rank(b) || (b.ended || b.at) - (a.ended || a.at));
      const x = all[0],
        live = all.filter(y => ['working', 'waiting'].includes(y.group)),
        next = live.length && x !== live[0] ? null : goesOn(x),
        why = x.error || (x.type !== 'series' && x.group === 'waiting' && typeof x.say === 'string' ? x.say : '');
      return {
        id: x.project || x.id,
        project: x.project,
        name: (x.project && L.title(x.project)) || (x.type === 'job' ? 'Studio' : x.title),
        type: x.type,
        group: x.group,
        state: x.state,
        status: status(x) + (live.length && x !== live[0] ? `. ${status(live[0])}` : ''),
        at: x.ended || x.at,
        ...(why ? { why } : {}),
        // Where it is answered or read
        open:
          x.type === 'series'
            ? 'series'
            : x.type === 'schedule' && (x.group === 'needs' || x.state === 'failed' || !x.project)
              ? 'schedule'
              : x.project
                ? 'project'
                : '',
        ...(next ? { next } : {}),
        ...(live.some(y => y.group === 'working') ? { working: true } : {}),
        ...(!next && live.length ? { stop: live.map(stops) } : {}),
        ...(x.unread
          ? { unread: true, seen: { do: 'work.seen', with: x.project ? { project: x.project } : { id: x.id } } }
          : {}),
        ...(x.project ? { cover: Lib.cover(x.project), kind: L.kind(x.project) } : {}),
      };
    })
    .sort((a, b) => +!!b.unread - +!!a.unread || rank(a) - rank(b) || (a.unread ? b.at - a.at : a.at - b.at));
}
function gather({ brief, jobs }) {
  const l = [];
  for (const { project, text, m, queue } of Chat.latest()) {
    // A step of a job: the job has its own entry
    if (m.job) continue;
    const s = m.steps?.at(-1),
      // The next one is about to start
      more = queue && m.state === 'done';
    l.push({
      id: m.id,
      type: 'assistant',
      project,
      title: text,
      group: more ? 'waiting' : GROUP[m.state],
      state: more ? 'waiting' : m.state,
      ...(queue ? { queue } : {}),
      label: A.ASSISTANTS[m.tool]?.label,
      at: m.at,
      // Only the time it worked, not the time it waited
      worked:
        (m.worked || 0) + (m.state === 'working' && m.from ? Date.now() - m.from : 0) || (m.ended ? m.ended - m.at : 0),
      ended: more ? undefined : m.ended,
      ...(m.until ? { until: m.until } : {}),
      say: Chat.why(m) || (m.state === 'working' && s ? { tool: s.tool, about: s.about } : ''),
      ...(m.error ? { error: m.error } : {}),
      ...(m.cost ? { cost: m.cost } : {}),
      ...(brief ? {} : { answer: m.answer || (m.state === 'working' ? '' : m.text), steps: m.steps }),
    });
  }
  // A series is one entry, whatever is being made for it
  for (const s of Series.list({ log: 1 })) {
    const over = ['needs', 'ended'].includes(s.group);
    l.push({
      id: s.id,
      type: 'series',
      project: '',
      title: s.title,
      group: s.group,
      state: s.group === 'needs' && s.questions[0]?.state === 'failed' ? 'failed' : s.phase,
      label: 'Series',
      at: s.created,
      worked: s.now?.active || 0,
      ...(over ? { ended: s.at } : {}),
      say: `${s.status}${s.videos.length ? `. ${s.ready} of ${s.total} ready` : ''}`,
      ready: s.ready,
      total: s.total,
      ...(s.questions[0]?.state === 'failed' ? { error: s.questions[0].text } : {}),
      ...(brief ? {} : { answer: s.questions[0]?.text || s.report || '' }),
    });
  }
  for (const r of R.runs().filter(r => !r.series)) {
    const last = r.log.at(-1),
      group =
        r.state === 'waiting'
          ? 'needs'
          : r.state === 'queued' || r.paused
            ? 'waiting'
            : GROUP[{ running: 'working' }[r.state] || r.state];
    l.push({
      id: r.id,
      type: 'schedule',
      project: r.project && L.exists(r.project) ? r.project : '',
      title: r.title,
      group,
      state: r.paused ? 'paused' : r.state,
      label: 'Scheduled video',
      at: r.at || r.log[0]?.at || 0,
      worked: r.active || 0,
      ...(group === 'needs' || group === 'ended' ? { ended: last?.at } : {}),
      say: r.paused
        ? `${r.paused.why} It goes on by itself at ${D.recent(r.paused.until, Zone.home())}.`
        : r.state === 'queued'
          ? 'Next in line.'
          : r.state === 'running'
            ? last?.text || ''
            : '',
      ...(r.paused ? { until: r.paused.until } : {}),
      ...(r.error ? { error: r.error } : {}),
      ...(r.question ? { need: r.question.need || 'answer' } : {}),
      ...(brief ? {} : { answer: r.question?.text || '' }),
    });
  }
  jobs ??= C.readJson(C.DATA + '/jobs.json', [])
    .filter(j => (j.user || '') === C.user())
    .reverse();
  for (const j of jobs)
    l.push({
      id: j.id,
      type: 'job',
      project: j.project && L.exists(j.project) ? j.project : '',
      title: NAMES[j.cmd] || j.cmd,
      cmd: j.cmd,
      group: GROUP[{ running: 'working' }[j.state] || j.state],
      state: j.state,
      at: j.at,
      worked: j.began ? (j.ended || Date.now()) - j.began : 0,
      ended: j.ended,
      ...(j.state === 'running' ? { part: j.p } : {}),
      say: j.state === 'running' || j.state === 'waiting' ? j.text : '',
      ...(j.error ? { error: j.error } : {}),
    });
  return l;
}
export function list(/** @type {{brief?: boolean, jobs?: any[]}} */ { brief, jobs } = {}) {
  const l = gather({ brief, jobs }),
    m = marks(),
    by = (a, b) => b.ended - a.ended;
  for (const x of l) {
    x.unread = unread(x, m);
    if (x.project) x.name = L.title(x.project);
  }
  const live = l.filter(x => x.group !== 'ended').sort((a, b) => a.at - b.at),
    ended = l.filter(x => x.group === 'ended' && x.ended > Date.now() - DAYS).sort(by),
    show = cards([...live.filter(x => x.group !== 'needs' || x.unread), ...ended.filter(x => x.unread || x.queue)]);
  return {
    cards: show,
    items: [...live, ...ended.slice(0, 30)],
    count: show.filter(x => x.unread).length,
    active: show.filter(x => x.working).length,
    total: show.length,
  };
}
