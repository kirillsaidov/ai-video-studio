// Everything that is going on in the projects of the current user, for the Work page, `node video.mjs do work.list` and MCP
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Lib from './library.mjs';
import * as Chat from './chat.mjs';
import * as R from './runner.mjs';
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
const DAYS = 14 * 864e5,
  file = () => C.home() + '/seen.json',
  // The first time, nothing that is already finished counts as new
  marks = () => {
    const x = C.readJson(file(), null);
    if (x) return x;
    const y = { at: Date.now(), projects: {} };
    C.saveJson(file(), y);
    return y;
  };
// id: one that has no project, such as a scheduled video that has not begun
export function seen(project, id) {
  const x = marks();
  if (project) x.projects[project] = Date.now();
  else if (id) (x.ids ??= {})[id] = Date.now();
  else Object.assign(x, { at: Date.now(), projects: {} });
  C.saveJson(file(), x);
}
const GROUP = {
  asked: 'needs',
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
const ENDS = { done: 'Finished', failed: 'Stopped by a problem', stopped: 'Stopped' };
// What comes first, on the page and within a project
const rank = x => ({ needs: 0, working: x.type === 'job' ? 2 : 1, waiting: 3, ended: 4, terminal: 5 })[x.group];
const status = x =>
  x.group === 'needs'
    ? 'Needs your answer'
    : x.group === 'working'
      ? x.type === 'job'
        ? `${x.title}, ${Math.round((x.part || 0) * 100)}%`
        : `AI is working, ${time(x.worked)}`
      : x.group === 'ended'
        ? ENDS[x.state]
        : x.group === 'terminal'
          ? 'Open in a terminal'
          : x.state === 'paused'
            ? `Paused until ${D.recent(x.until, Zone.home())}`
            : 'Waiting in line';
// The actions that stop one, or let it go on
const stops = x =>
  x.type === 'assistant'
    ? { do: 'assistant.stop', with: { project: x.project } }
    : { do: x.type === 'job' ? 'jobs.stop' : 'schedule.stop', with: { id: x.id } };
const goesOn = x =>
  x.type === 'assistant' && ['paused', 'failed', 'stopped'].includes(x.state)
    ? { do: 'assistant.continue', with: { project: x.project } }
    : x.type === 'schedule' && ['failed', 'stopped'].includes(x.state)
      ? { do: 'schedule.continue', with: { id: x.id } }
      : null;
// One card for each project, with the most important of what is going on there
function cards(l) {
  const by = new Map();
  for (const x of l) {
    const k = x.project || x.id;
    by.set(k, [...(by.get(k) || []), x]);
  }
  return [...by.values()]
    .map(all => {
      const x = all.sort((a, b) => rank(a) - rank(b) || b.at - a.at)[0],
        next = goesOn(x),
        why = x.error || (x.group === 'waiting' && typeof x.say === 'string' ? x.say : '');
      return {
        id: x.project || x.id,
        project: x.project,
        name: x.project || (x.type === 'job' ? 'Studio' : x.title),
        type: x.type,
        group: x.group,
        state: x.state,
        status: status(x),
        at: x.ended || x.at,
        ...(why ? { why } : {}),
        // Where it is answered or seen
        open: x.type === 'schedule' && (x.group === 'needs' || !x.project) ? 'schedule' : x.project ? 'project' : '',
        ...(next ? { next } : {}),
        ...(!next && ['working', 'waiting'].includes(x.group)
          ? { stop: all.filter(y => ['working', 'waiting'].includes(y.group)).map(stops) }
          : {}),
        ...(x.project ? { cover: Lib.cover(x.project), kind: L.kind(x.project) } : {}),
      };
    })
    .sort((a, b) => rank(a) - rank(b) || (a.group === 'ended' ? b.at - a.at : a.at - b.at));
}
export function list(/** @type {{brief?: boolean, jobs?: any[], terms?: any[]}} */ { brief, jobs, terms = [] } = {}) {
  const l = [];
  for (const { project, text, m } of Chat.latest()) {
    const s = m.steps?.at(-1);
    l.push({
      id: m.id,
      type: 'assistant',
      project,
      title: text,
      group: GROUP[m.state],
      state: m.state,
      label: A.ASSISTANTS[m.tool]?.label,
      at: m.at,
      // Only the time it worked, not the time it waited
      worked:
        (m.worked || 0) + (m.state === 'working' && m.from ? Date.now() - m.from : 0) || (m.ended ? m.ended - m.at : 0),
      ended: m.ended,
      ...(m.until ? { until: m.until } : {}),
      say: Chat.why(m) || (m.state === 'working' && s ? { tool: s.tool, about: s.about } : ''),
      ...(m.error ? { error: m.error } : {}),
      ...(m.cost ? { cost: m.cost } : {}),
      ...(brief ? {} : { answer: m.answer || (m.state === 'working' ? '' : m.text), steps: m.steps }),
    });
  }
  for (const r of R.runs()) {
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
  const { at, projects, ids = {} } = marks(),
    old = Date.now() - DAYS;
  const ended = l
    .filter(x => x.group === 'ended' && x.ended > old)
    .sort((a, b) => b.ended - a.ended)
    .slice(0, 30);
  // New until its project was opened. A download, or work in a project that is gone, has nothing to open.
  for (const x of ended)
    x.fresh =
      (!!x.project || x.type === 'schedule') && x.ended > Math.max(at, projects[x.project] || 0, ids[x.id] || 0);
  const live = l.filter(x => x.group !== 'ended').sort((a, b) => a.at - b.at),
    state = {},
    open = terms.filter(t => L.exists(t.project));
  const show = cards([
    ...live,
    ...ended.filter(x => x.fresh),
    ...open.map(t => ({ type: 'terminal', group: 'terminal', state: 'open', project: t.project, at: 0 })),
  ]);
  for (const g of ['waiting', 'working', 'needs'])
    for (const x of live)
      if (x.group === g && x.project && (x.type !== 'job' || g === 'working'))
        state[x.project] = { group: g, type: x.type };
  return {
    cards: show,
    items: [...live, ...ended],
    projects: state,
    // What a person stopped is no news
    count: show.filter(x => x.group === 'needs' || (x.group === 'ended' && x.state !== 'stopped')).length,
    terminals: open,
  };
}
