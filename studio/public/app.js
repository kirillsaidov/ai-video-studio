import { here } from '/engine/dates.mjs';
import { panels } from '/studio/panels.js';
import { settingsPage } from '/studio/settings.js';
import { timeline } from '/studio/timeline.js';
import { jobsPage } from '/studio/jobs.js';
import { workPage } from '/studio/work.js';
import { library } from '/studio/library.js';
import { mediaPage, wave, peaks } from '/studio/media.js';
import { chat } from '/studio/chat.js';
import { gate, usersPage } from '/studio/users.js';
import { skillsPage } from '/studio/skills.js';
import { stylesPage } from '/studio/styles.js';
import { mcpPage } from '/studio/mcp.js';

import { el, enhance, menu, choose, icon, iconButton, load, toast, setLook, getLook, css } from '/studio/ui.js';
import { versionList } from '/studio/app-versions.js';
import { recording } from '/studio/app-record.js';
import { scriptEditor } from '/studio/app-script.js';
import { making } from '/studio/app-make.js';
import { sidePanel } from '/studio/app-side.js';
import { projectPage } from '/studio/app-project.js';
const $ = i => document.getElementById(i),
  COUNT = 3,
  PRE = 0.6; // countdown; seconds of sound kept from before the sentence
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
// What the parts share: the state that several of them change, and what they need from each other
const app = {
  P: null,
  scene: 0,
  line: 0,
  pos: 0,
  mode: 'idle',
  raf: 0,
  ready: false,
  job: null,
  writing: 0,
  unwritten: '',
  failed: [], // changes the studio did not take, to try again
  keeping: Promise.resolve(),
  waved: '',
  unsaved: null,
  started: false,
  xt: null,
  kind: localStorage.kind || 'chat',
};

// mode: idle | play | count | record | save
// Requests that change the project are counted, so the top bar can say whether everything is saved
const CHANGES =
  /^projects\/[^/]+\/(edit|settings|publish|scenes\/|takes|over\/|files\/upload|media\/|transcripts\/|text)|^do\/(timeline\.edit|voice\.(edit|remove|undo|upload)|text\.write|script\.(edit|undo)|project\.set|publish\.set|look\.set|music\.use|files\.(rename|delete)|media\.)/;

// The studio keeps times in UTC. It learns the zone of this browser for what it calculates or writes itself.
const ZONE = here();
// Which values a request changes, without what it writes into them
const about = o => {
    const names = (v, at) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.keys(v).map(k => names(v[k], at + '.' + k))
        : /\.(file|id|name|scene|sentence)$/.test(at)
          ? at + '=' + v
          : at;
    try {
      return String(names(JSON.parse(o.body), ''));
    } catch {
      return '';
    }
  },
  again = async () => {
    app.again = true;
    try {
      for (const [url, opt] of app.failed.splice(0))
        await api(url, opt).catch(e => e.refused && toast(e.message, true));
    } finally {
      app.again = false;
    }
  };
async function api(url, opt = {}) {
  const w = opt.method && opt.method !== 'GET' && CHANGES.test(url);
  if (w) {
    app.writing++;
    savedNow();
  }
  try {
    const r = await fetch('/api/' + url, { ...opt, headers: { ...opt.headers, 'x-zone': ZONE } }).catch(() => {
      throw Error('The studio does not answer. Is it still running?');
    });
    const x = await r.json().catch(() => ({ error: 'The studio did not answer.' }));
    if (r.status === 401 && me?.user) location.reload();
    // A change that was refused is not on the page either. One that could not be saved is.
    if (!r.ok) throw Object.assign(Error(x.error), { refused: r.status < 500, conflict: r.status === 409 });
    // Failed changes that this one replaces are done with; the others are sent once more, now that the studio answers
    if (w) {
      const same = about(opt);
      app.failed = app.failed.filter(([u, o]) => u !== url || about(o) !== same);
      if (!app.failed.length) app.unwritten = '';
      else if (!app.again) again();
    }
    return x;
  } catch (e) {
    if (w && !e.refused) {
      app.unwritten = e.message;
      if (!/\/takes\b|script\./.test(url)) app.failed.push([url, opt]); // recordings are tried again by themselves, a sentence stays in its field
    }
    throw e;
  } finally {
    if (w) {
      app.writing--;
      setTimeout(async () => {
        savedNow();
        if (!app.writing && app.P)
          try {
            const n = app.P.name,
              v = await api(`projects/${n}/version`);
            if (app.P?.name === n) {
              app.P.saved = v.saved;
              savedNow();
            }
          } catch {}
      }, 50);
    }
  }
}
const share = x => (Object.assign(app, x), x || {});
share({ $, COUNT, PRE, api, show, buttons, mark, barWave, filmButtons, refresh, clockAt, draw });

const { keepVersion, savedNow } = share(versionList(app));

const post = (u, x) =>
  api(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x || {}) });
app.post = post;
const hint = (t, bad) => {
  $('hint').textContent = t;
  $('hint').className = bad ? 'bad' : '';
};
app.hint = hint;
const act = (name, x) => post('do/' + name, x);
app.act = act;
let me = null;
const may = r => !!me?.user?.rights[r],
  live = j => j?.state === 'running' || j?.state === 'waiting';
app.may = may;
app.live = live;
// A folder of the studio in the file browser; where that is impossible, its place is copied
const openPath = async (p, f) => {
  try {
    if (!p && f?.external) p = app.P?.path;
    const r = await act('open.folder', { path: p });
    if (!r.opened) {
      const ok = await navigator.clipboard?.writeText(r.path).then(
        () => true,
        () => false,
      );
      toast(
        `${me?.docker ? 'The studio runs in Docker, so it cannot open folders.' : 'Folders cannot be opened from here.'} ${ok ? 'The path is copied' : 'It is here'}: ${r.path}`,
      );
    }
  } catch (e) {
    toast(e.message, true);
  }
};
app.openPath = openPath;
app.opens = () => !!me?.opens;
const S = () => app.P?.scenes[app.scene],
  lineAt = t => {
    let k = 0;
    S().lines.forEach((l, i) => {
      if (t >= l.start - 0.05) k = i;
    });
    return k;
  };
app.S = S;
app.lineAt = lineAt;

// ---------- pages
// Leaving a project is silent, because everything is saved: what changed becomes a version in passing.
// A question comes only while a recording runs, or if something could not be saved.
// What is still being typed or on its way is saved first. Answers what could not be saved.
async function finishAll() {
  const e = document.activeElement;
  const typed = app.script.settle().catch(e => e);
  if (e?.matches?.('input,textarea,select') && !e.closest('#term,#side')) e.blur();
  const wrong = [];
  for (const f of [
    async () => {
      const e = await typed;
      if (e) throw e;
    },
    () => app.keeping,
    film.settled,
    () => ui.flush(),
    () => app.saveLook(),
  ])
    await Promise.resolve()
      .then(f)
      .catch(e => wrong.push(e.message));
  for (let i = 0; i < 100 && app.writing; i++) await new Promise(r => setTimeout(r, 50));
  return wrong;
}
app.finishAll = finishAll;
// The address of a video and its page: #/<video>/<page>
const PAGES = ['record', 'tracks', 'media', 'music', 'publish', 'project'],
  place = (h = location.hash) => {
    if (!h.startsWith('#/')) return { name: '', page: '' };
    let s = h.slice(2);
    try {
      s = decodeURIComponent(s);
    } catch {}
    const [name, page] = s.split('/');
    return { name, page: PAGES.includes(page) ? page : '' };
  },
  address = () => `#/${app.P.name}/${app.page}`;
// The page a video was left on, in this browser
const lastPage = {
  all() {
    try {
      return JSON.parse(localStorage.pages || '{}');
    } catch {
      return {};
    }
  },
  get(n) {
    const v = this.all()[n];
    return PAGES.includes(v) ? v : 'record';
  },
  set(n, v) {
    const l = this.all();
    if (l[n] === v) return;
    delete l[n];
    l[n] = v;
    try {
      localStorage.pages = JSON.stringify(Object.fromEntries(Object.entries(l).slice(-200)));
    } catch {}
  },
};
async function mayLeave() {
  const old = app.P,
    to = location.hash,
    here = () => app.P?.name === old.name,
    stay = () => (history.replaceState(null, '', address()), false);
  if (!old || place(to).name === old.name) return true;
  if (app.mode === 'record' || film.recording) {
    stay();
    const go = await choose('What you said so far is kept if you leave.', {
      title: 'You are recording',
      answers: [
        ['go', 'Stop and leave', 'primary'],
        ['stay', 'Stay'],
      ],
    });
    if (go === 'stay') return stay(); // also if the address was changed behind the question
  }
  if (app.mode !== 'idle' && app.mode !== 'save') stop(true);
  film.stop();
  for (;;) {
    const wrong = await finishAll();
    if (!here()) return true;
    if (!app.unsaved && !app.failed.length && !wrong.length) break;
    stay();
    const a = await choose(
      app.unsaved
        ? `Your last recording could not be saved. ${app.unsaved.why || ''}`
        : !app.failed.length
          ? wrong.join(' ')
          : `Your last ${app.failed.length === 1 ? 'change was' : app.failed.length + ' changes were'} not saved. ${app.unwritten}`,
      {
        title: 'Not everything is saved',
        answers: [
          ['again', 'Try again', 'primary'],
          ['go', 'Leave without saving', 'danger'],
          ['stay', 'Stay'],
        ],
      },
    );
    if (a === 'stay') return stay();
    if (a === 'go') {
      app.unsaved = null;
      app.failed = [];
      app.unwritten = '';
      app.script.drop();
      ui.drop();
      $('project').querySelector('form[data-typed]')?.remove();
      break;
    }
    if (app.unsaved) await (app.unsaved.again ? app.unsaved.again() : keepTake(app.unsaved));
    await again();
  }
  if (old.saved?.changed) await act('versions.save', { project: old.name, auto: true }).catch(() => {});
  app.P = null;
  history.replaceState(null, '', to || '#/');
  return true;
}
const silence = () => {
  for (const a of $('work').querySelectorAll('audio,video')) a.pause();
};
let leaving = false,
  turn = 0;
// Opened from the Work page: the conversation is what one wants to see
function toChat() {
  if (app.wantChat === app.P.name) {
    app.kind = 'chat';
    side(true, true);
  }
  app.wantChat = '';
}
async function route() {
  const goal = place();
  // Another page of the video that is open: nothing is left or loaded
  if (!leaving && app.P && goal.name === app.P.name) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    document.querySelectorAll('.pop').forEach(p => p.hidePopover());
    if (goal.page && goal.page !== app.page) view(goal.page, true);
    if (location.hash !== address()) history.replaceState(null, '', address());
    if (app.wantChat) toChat();
    return;
  }
  const mine = ++turn;
  if (leaving) return;
  leaving = true;
  try {
    const to = location.hash,
      page = [sheets.skills, sheets.styles, sheets.mcp].find(s => s.typing()),
      was = page?.address();
    if (was && to !== was) {
      history.replaceState(null, '', was);
      if (!(await page.leave())) return;
      history.replaceState(null, '', to || '#/');
    }
    if (!(await mayLeave())) return;
  } finally {
    leaving = false;
  }
  if (mine !== turn) return route();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (app.mode !== 'idle') stop(true);
  film.stop();
  silence();
  app.keeping.finally(() => {
    if (app.mode === 'idle') closeMic();
  });
  closeTerm();
  talk.show(false);
  app.script.drop();
  // The name of the page before there were series
  if (location.hash === '#schedule') history.replaceState(null, '', '#jobs');
  const page = /^#(tasks|settings|jobs|users|(?:skills|styles|mcp)(?=\/|$))(?:\/.*)?$/.exec(location.hash)?.[1];
  for (const k of ['tasks', 'settings', 'jobs', 'users', 'skills', 'styles', 'mcp']) $(k).hidden = k !== page;
  document.querySelectorAll('.pop').forEach(p => p.hidePopover());
  drawer('');
  const name = page || /^#(in\/.*|archived|trash)$/.test(location.hash) ? '' : place().name;
  $('nav').hidden = !!name;
  if (!name) sheets.tasks.look();
  scrollTo(0, 0);
  document
    .querySelectorAll('#nav [data-page]')
    .forEach(a =>
      a.dataset.page === (page || 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  // On a narrow screen the row of pages can be longer than the screen
  const seen = () =>
    document.querySelector('#nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  seen();
  // The letters may come later, and are wider
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(seen);
  if (page) {
    app.P = null;
    app.ready = false;
    $('home').hidden = $('work').hidden = true;
    document.title =
      {
        tasks: 'Work',
        settings: 'Settings',
        jobs: 'Jobs',
        users: 'Users',
        skills: 'Skills',
        styles: 'Styles',
        mcp: 'MCP',
      }[page] + ' · Video studio';
    return sheets[page].open();
  }
  app.P = null;
  app.ready = false;
  if (name)
    try {
      const x = await api('projects/' + encodeURIComponent(name));
      if (mine !== turn) return;
      app.P = x;
    } catch (e) {
      if (mine !== turn) return;
      toast(`"${name}" could not be opened. ${e.message}`, true);
      location.hash = '#/';
      return;
    }
  $('home').hidden = !!name;
  $('work').hidden = !name;
  document.title = name ? app.P.title + ' · Video studio' : 'Video studio';
  if (!name) return lib.open().catch(e => toast(e.message, true));
  sheets.tasks.look();
  app.unwritten = '';
  app.failed = [];
  savedNow();
  $('work').classList.toggle('footage', isFilm());
  document.querySelector('[data-view=record]').textContent = isFilm() ? 'Edit' : 'Record';
  document.querySelector('[data-view=tracks]').hidden = isFilm();
  $('project').replaceChildren();
  view(place().page || lastPage.get(app.P.name), true);
  history.replaceState(null, '', address());
  if (isFilm()) {
    titled();
    aiTabs();
    toChat();
    if (!$('work').classList.contains('noside')) openTerm(app.kind);
    try {
      await film.open();
    } catch (e) {
      $('job').textContent = e.message;
    }
    return pollJob();
  }
  const at = app.P.scenes.findIndex(s => s.recorded.includes(null));
  app.scene = Math.max(0, at);
  app.line = Math.max(0, S()?.recorded.indexOf(null) ?? 0);
  titled();
  aiTabs();
  toChat();
  micList();
  show();
  loadStage();
  if (!$('work').classList.contains('noside')) openTerm(app.kind);
  hint(
    app.P.recovered
      ? 'A recording that was interrupted has been saved.'
      : 'Press Record, or the R key, to start at the selected sentence. Press it again to stop.',
  );
  pollJob();
}
// ---------- scenes and sentences
function show() {
  if (!app.script.typing()) list();
  const all = app.P.scenes.flatMap(s => s.recorded),
    left = all.filter(x => !x).length;
  $('total').textContent = mmss(app.P.duration);
  $('wpm').value = app.P.wpm;
  $('wpmout').textContent = app.P.wpm + ' wpm';
  $('watch').hidden = !app.P.output.some(f => f.startsWith('final'));
  $('make').disabled = !!left || busyHere();
  $('make').title = left ? `${left} sentence${left > 1 ? 's' : ''} still to record` : '';
  app.talk?.choices();
  aiTabs();
  buttons();
}
// A sentence of one line has no room for its two buttons above each other. Its height changes with the design, the letters and the width.
const low = li => li.classList.toggle('flat', li.offsetHeight < 54),
  lows = new ResizeObserver(l => l.forEach(x => low(x.target)));
function list() {
  const nav = $('scenes'),
    keep = nav.scrollTop,
    had = nav.contains(document.activeElement);
  nav.replaceChildren();
  app.P.scenes.forEach((s, i) => {
    const n = s.recorded.filter(Boolean).length,
      d = el('div', 'scene' + (i === app.scene ? ' on' : '') + (n === s.lines.length ? ' full' : '')),
      b = el('button');
    b.append(el('span', '', s.title), el('span', 'n', `${n}/${s.lines.length}`));
    b.onclick = () => {
      pick(i, Math.max(0, s.recorded.indexOf(null)));
    };
    if (i === app.scene) b.setAttribute('aria-current', 'true');
    d.append(b);
    if (i === app.scene) {
      const ul = el('ul', 'lines');
      s.lines.forEach((l, k) => {
        const li = el('li', (s.recorded[k] ? 'done' : '') + (k === app.line ? ' at' : '')),
          x = el('button', '', l.text);
        const kinds = { mic: 'Recorded', upload: 'Uploaded', voice: 'Generated voice', edit: 'Edited' };
        if (s.parts?.[k]) x.append(el('small', '', 'May be unfinished'));
        x.title =
          (kinds[s.recorded[k]] || 'Not recorded') +
          (s.parts?.[k] ? ', may be unfinished' : '') +
          (s.pauses[k] ? `, ${s.pauses[k]} s pause before` : '');
        if (s.recorded[k] && s.recorded[k] !== 'mic') x.append(el('small', '', kinds[s.recorded[k]]));
        x.onclick = e => {
          // The first click draws the list anew, so a double-click is told by its count
          if (e.detail === 2 && k === app.line) return app.script.type('change');
          pick(i, k);
          drawer('');
        };
        li.append(x);
        app.script.dress(li, x, i, k);
        ul.append(li);
      });
      d.append(ul);
    }
    nav.append(d);
  });
  lows.disconnect();
  for (const li of nav.querySelectorAll('.lines > li')) {
    low(li);
    lows.observe(li);
  }
  nav.scrollTop = keep;
  nav.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  if (had) nav.querySelector('.at button')?.focus({ preventScroll: true });
}
const busyHere = () => live(app.job) && app.job.project === app.P?.name && app.job.cmd === 'final';
app.busyHere = busyHere;
function buttons() {
  const idle = app.mode === 'idle',
    rec = app.mode === 'record' || app.mode === 'count';
  document.body.classList.toggle('recording', rec);
  $('rec').querySelector('span').textContent = rec ? 'Stop' : 'Record';
  $('rec').disabled = !app.ready || app.mode === 'save';
  $('play').textContent = app.mode === 'play' ? 'Pause' : 'Play';
  $('play').disabled = !app.ready || rec || app.mode === 'save';
  $('undo').disabled = !idle || !S()?.canUndo;
  $('wpm').disabled = !idle;
  $('mic').disabled = !idle;
  const have = S()?.recorded[app.line];
  $('edit').disabled = $('remove').disabled = !idle || !have;
  $('upload').disabled = $('speak').disabled = $('edittext').disabled = !idle || !S();
}
function mark(k) {
  if (k === app.line) return;
  app.line = k;
  const li = $('scenes').querySelectorAll('.lines li');
  li.forEach((e, i) => e.classList.toggle('at', i === k));
  li[k]?.scrollIntoView({ block: 'nearest' });
  buttons();
}
function pick(i, k) {
  if (app.mode === 'play') stop();
  if (app.mode !== 'idle') return;
  const other = i !== app.scene;
  app.scene = i;
  app.line = k;
  show();
  if (other) openScene();
  else {
    app.pos = S().lines[k].start;
    draw(app.pos);
  }
}

// ---------- the picture: the video page itself, played live
let frameReady = false,
  asked = 0;
const waits = new Map(),
  tell = m => $('stage').contentWindow?.postMessage(m, '*');
app.tell = tell;
addEventListener('message', e => {
  if (e.source !== $('stage').contentWindow || e.data?.studio !== 1) return;
  if (e.data.ready) {
    frameReady = true;
    openScene();
  } else waits.get(e.data.id)?.(e.data);
});
const say = m =>
  new Promise(ok => {
    const id = ++asked;
    waits.set(id, x => {
      waits.delete(id);
      ok(x);
    });
    tell({ ...m, id });
  });
function fit() {
  const v = $('view'),
    h = 1380,
    k = Math.min(v.clientWidth / 1920, v.clientHeight / h);
  const f = $('stage');
  f.style.height = h + 'px';
  f.style.transform = `scale(${k})`;
  f.style.left = (v.clientWidth - 1920 * k) / 2 + 'px';
  f.style.top = (v.clientHeight - h * k) / 2 + 'px';
  Object.assign($('edge').style, {
    left: (v.clientWidth - 1920 * k) / 2 + 'px',
    top: (v.clientHeight - h * k) / 2 + 'px',
    width: 1920 * k + 'px',
    height: 1080 * k + 'px',
  });
}
new ResizeObserver(fit).observe($('view'));
async function loadStage() {
  app.ready = frameReady = false;
  buttons();
  const n = app.P.name;
  try {
    const { url } = await post(`projects/${n}/preview`);
    if (app.P?.name === n) load($('stage'), url + '&v=' + encodeURIComponent(app.P.look));
  } catch (e) {
    hint(e.message, true);
  }
}
let opening = Promise.resolve();
const openScene = () => (opening = showScene()),
  settled = async () => {
    if (await app.script.settle().catch(() => true)) return false;
    if (!app.ready && app.mode === 'idle') await opening;
    return app.ready && app.mode === 'idle';
  };
app.openScene = openScene;
app.settled = settled;
const checkButton = () => {
  const b = el('button', 'primary', 'Let the AI check');
  b.onclick = () => {
    if (app.kind !== 'chat') app.kind = 'chat';
    drawer('');
    side(true, small.matches);
    openTerm('chat');
    talk.check();
  };
  return b;
};
async function showScene() {
  const p = $('problem');
  if (!app.P || !frameReady) return;
  app.ready = false;
  const mine = app.scene;
  try {
    if (!S()) throw Error('SCRIPT.md has no scenes yet. Each one starts with a line like "## 1. Opening".');
    app.pos = S().lines[app.line]?.start || 0;
    const r = await say({ do: 'scene', n: app.scene, timings: app.P.scenes, t: app.pos });
    if (!app.P || mine !== app.scene) return;
    if (!r.ok) throw Error(r.error);
    app.ready = true;
    p.hidden = true;
  } catch (e) {
    p.replaceChildren(
      el('div', '', e.message),
      ...(/^Scene \d+: /.test(e.message)
        ? [
            el(
              'div',
              'dim',
              'The script was changed and the pictures were not yet. Let the AI fit them to the script. You can record already.',
            ),
            ...(app.P.script?.count && talk.ready() ? [checkButton()] : []),
          ]
        : []),
    );
    p.hidden = false;
    app.ready = !!S();
  }
  clockAt(app.pos);
  buttons();
  barWave();
}
// The voice of this scene under the picture, with a line where each sentence begins

async function barWave(again) {
  const s = S(),
    cv = $('barwave');
  if (!app.P || !s || $('center').hidden) return;
  const k = app.P.name + app.scene + app.P.version;
  if (k === app.waved && !again) return;
  app.waved = k;
  const b = await peaks(app.P.name, 'scene:' + (app.scene + 1)).catch(() => new Uint8Array());
  if (app.waved !== k || !app.P) return;
  wave(cv, b, css('--mute'));
  const g = cv.getContext('2d'),
    W = cv.clientWidth,
    H = cv.clientHeight;
  g.fillStyle = css('--edge');
  for (const l of s.lines.slice(1)) g.fillRect(Math.round((l.start / s.duration) * W), 0, 1, H);
}
addEventListener('look', () => {
  barWave(true);
  if (app.xt) app.xt.options.theme = termTheme();
});
new ResizeObserver(() => barWave(true)).observe($('bar'));
function filmButtons() {
  const no = film.empty ? 'Add clips first.' : film.problems.find(p => /no voice yet|missing/.test(p)) || '';
  $('total').textContent = mmss(app.P.duration);
  $('watch').hidden = !app.P.output.some(f => f.startsWith('final'));
  $('make').disabled = !!no || busyHere();
  $('make').title = no;
}
// The name can change at any time, also by the AI
function titled(x = app.P) {
  if ($('title').textContent !== x.title) $('title').textContent = $('title').title = x.title;
  document.title = x.title + ' · Video studio';
}
function refresh(x, k) {
  if (!app.P || x.name !== app.P.name) return;
  titled(x);
  if (x.kind === 'footage') {
    app.P = x;
    filmButtons();
    film.reload();
    pages();
    return;
  }
  const old = app.P;
  app.P = x;
  app.scene = Math.min(app.scene, Math.max(0, app.P.scenes.length - 1));
  if (k !== undefined) app.line = k;
  app.line = Math.max(0, Math.min(app.line, (S()?.lines.length || 1) - 1));
  show();
  if (old.look !== app.P.look) loadStage();
  else openScene();
  if (!$('film').hidden) film.reload();
  pages();
}
function clockAt(t) {
  const b = app.P.scenes.slice(0, app.scene).reduce((a, s) => a + s.duration, 0);
  $('clock').textContent = mmss(b + Math.max(0, t));
  $('fill').style.width = Math.min(100, (Math.max(0, t) / (S()?.duration || 1)) * 100) + '%';
}
function draw(t) {
  if (!app.ready) return;
  tell({ do: 'draw', t: Math.max(0, t) });
  clockAt(t);
}
$('bar').onpointerdown = e => {
  if (!['idle', 'play'].includes(app.mode) || !app.ready || e.button) return;
  const r = $('bar').getBoundingClientRect(),
    to = v => {
      app.pos = Math.max(0, Math.min(1, (v.clientX - r.left) / r.width)) * S().duration;
      if (app.mode === 'play') audio.currentTime = app.pos;
      mark(lineAt(app.pos));
      draw(app.pos);
    };
  to(e);
  $('bar').setPointerCapture(e.pointerId);
  $('bar').onpointermove = to;
  $('bar').onpointerup = $('bar').onpointercancel = () => ($('bar').onpointermove = null);
};
const { audio, closeMic, finish, keepTake, micList, openMic, play, record, stop } = share(recording(app));

// Space on a button that has the focus presses it; on the sentences and the timeline it plays
const presses = e =>
  e.code === 'Space' &&
  !!e.target.closest?.('button,summary,a,input') &&
  !e.target.closest('#rec,#play,.play,.block,#scenes');
addEventListener('keydown', e => {
  if (
    app.P &&
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    e.code === 'KeyS' &&
    !e.target.closest?.('#term')
  ) {
    e.preventDefault();
    if (document.activeElement?.matches?.('input,textarea')) document.activeElement.blur();
    setTimeout(() => keepVersion(), 60);
    return;
  }
  if (
    e.key === 'Escape' &&
    !document.querySelector('dialog[open],.pop') &&
    /scenesopen|libopen/.test($('work').className)
  ) {
    const lib = $('work').classList.contains('libopen');
    drawer('');
    $(lib ? 'libbtn' : 'scenesbtn')
      .querySelector('button')
      ?.focus();
    return;
  }
  if (
    app.P &&
    !$('film').hidden &&
    !document.querySelector('dialog[open]') &&
    !e.target.closest('#term,#side,.pop,.pickbtn,select,textarea,input:not([type=range])')
  ) {
    if (!presses(e) && !(e.target.matches('input') && /^(Arrow|Home|End)/.test(e.code))) film.key(e);
    return;
  }
  if (
    !app.P ||
    $('center').hidden ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.repeat ||
    document.querySelector('dialog[open]') ||
    e.target.closest('#term,#side,.pop,.pickbtn,select,textarea,input:not([type=range])')
  )
    return;
  if (e.code === 'KeyR') {
    e.preventDefault();
    record();
  } else if (e.key === 'Enter' && !e.target.closest('button,summary,a,input,[tabindex]')) {
    e.preventDefault();
    app.script.type('change');
  } else if (e.code === 'Space' && !presses(e)) {
    e.preventDefault();
    app.mode === 'count' || app.mode === 'record' ? finish() : play();
  } else if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && app.mode === 'idle' && S() && e.target.id !== 'wpm') {
    e.preventDefault();
    pick(app.scene, Math.max(0, Math.min(S().lines.length - 1, app.line + (e.code === 'ArrowDown' ? 1 : -1))));
  }
});
addEventListener('beforeunload', e => {
  if (
    app.mode === 'record' ||
    app.mode === 'save' ||
    app.unsaved ||
    app.writing ||
    app.script.typing() ||
    app.failed.length ||
    film.recording ||
    film.waiting ||
    sheets.skills.typing() ||
    sheets.styles.typing() ||
    sheets.mcp.typing() ||
    ui.busy() ||
    $('project').querySelector('form[data-typed]')
  )
    e.preventDefault();
});

// ---------- reload when Claude or an editor changes the script or the scenes
setInterval(async () => {
  if (!app.P || app.mode !== 'idle' || app.script.typing()) return;
  const n = app.P.name;
  try {
    const { version, extra, saved, job: now, hear } = await api(`projects/${n}/version`);
    if (app.P?.name === n) {
      app.P.saved = saved;
      if (hear !== app.P.hear) {
        app.P.hear = hear;
        talk.choices();
      }
      savedNow();
      if (now && now !== app.job?.id) {
        app.started = true;
        pollJob();
      }
    }
    if (app.P?.name !== n || app.mode !== 'idle' || (version === app.P.version && extra === app.P.extra)) return;
    const x = await api('projects/' + n);
    if (app.P?.name !== n || app.mode !== 'idle' || app.script.typing()) return;
    if (document.querySelector('dialog[open],.pop') || ui.busy() || (!$('film').hidden && film.busy)) return;
    if (x.version === app.P.version && !isFilm()) {
      app.P = x;
      if (!$('film').hidden) film.reload();
      pages();
    } else refresh(x);
  } catch {}
}, 1500);
const { isFilm, pollJob, watch } = share(making(app));

const { aiTabs, closeTerm, drawer, openTerm, side, small, termTheme } = share(sidePanel(app));

const talk = chat({
  $,
  act,
  api,
  get: () => app.P,
  reload: () => reloadP(),
  chosen: () => aiTabs(),
  goBack: f => app.goBack(f),
  recording: () => (app.mode !== 'idle' && app.mode !== 'play' ? true : film.recording),
  user: () => me?.user?.id || '',
});
app.talk = talk;
Object.assign(app, { pick, small, drawer, stop });
share(scriptEditor(app));
if (small.matches || localStorage.side === '0') side(false, true);
const reloadP = async () => {
  const n = app.P?.name,
    x = n && (await api('projects/' + n));
  if (app.P?.name === n && x) refresh(x);
};
app.reloadP = reloadP;
const film = timeline({
  rights: () => me.user.rights,
  $,
  el,
  api,
  post,
  act,
  view,
  reload: reloadP,
  scene(i, k) {
    view('record');
    pick(i, k ?? Math.max(0, app.P.scenes[i].recorded.indexOf(null)));
  },
  job: () => {
    app.started = true;
    return pollJob();
  },
  get P() {
    return app.P;
  },
  // A voice-over that could not be saved, or null when it was
  unsaved(x) {
    if (x || app.unsaved?.again) app.unsaved = x;
  },
  took(x) {
    if (x.name === app.P?.name) app.P = x;
  },
  changed() {
    if (isFilm()) filmButtons();
  },
  generate(o) {
    ui.speakOver(o);
  },
  async mic() {
    return openMic();
  },
});
app.film = film;
const ui = panels({
  $,
  el,
  api,
  post,
  act,
  hint,
  mmss,
  refresh,
  view: v => view(v),
  cursor: () => film.time,
  keep(x) {
    if (x.name !== app.P?.name) return;
    app.P = { ...x, saved: app.P.saved };
    savedNow();
  },
  pollJob,
  watch,
  get P() {
    return app.P;
  },
  get scene() {
    return app.scene;
  },
  get line() {
    return app.line;
  },
  stop: () => {
    if (app.mode === 'play') stop();
  },
});
app.ui = ui;
const sheets = {
    settings: settingsPage({ $, el, api, post, act }),
    jobs: jobsPage({
      $,
      api,
      post,
      // What does not fit in a video goes into its chat, to be read and sent there
      correct: (n, text) => {
        talk.put(n, text);
        app.wantChat = n;
        location.hash = '#/' + n;
      },
      chat: n => (app.wantChat = n),
    }),
    skills: skillsPage({ $, act }),
    styles: stylesPage({ $, act }),
    mcp: mcpPage({ $, act }),
    users: usersPage({ $, act }),
    tasks: workPage({
      $,
      act,
      get: () => app.P?.name || '',
      chat: n => {
        if (n !== app.P?.name) app.wantChat = n;
        else {
          app.kind = 'chat';
          side(true, true);
        }
      },
      shows: id => talk.shows(id),
      unread: on => talk.unread(on),
    }),
  },
  lib = library({ $, api, post, act, mmss, openPath, sheets });
app.lib = lib;
const media = mediaPage({
  $,
  api,
  post,
  act,
  openPath,
  reload: reloadP,
  job: () => {
    app.started = true;
    return pollJob();
  },
  get P() {
    return app.P;
  },
  async place(f) {
    view(isFilm() ? 'record' : 'tracks');
    await film.open();
    await film.place(f);
  },
});

// ---------- the pages of a video
// here: the address says it already
function view(v, here) {
  if (app.mode === 'play') stop();
  if (app.mode !== 'idle') return;
  if (v === 'tracks' && isFilm()) v = 'record';
  const same = app.page === v;
  app.page = v;
  if (app.P) {
    lastPage.set(app.P.name, v);
    if (!here && !same) history.pushState(null, '', address());
  }
  film.stop();
  silence();
  if (v !== 'record')
    app.keeping.finally(() => {
      if (app.mode === 'idle' && $('center').hidden && !film.recording) closeMic();
    });
  const tracks = v === 'tracks' || (isFilm() && v === 'record');
  $('film').hidden = !tracks;
  $('center').hidden = isFilm() || v !== 'record';
  $('scenes').hidden = isFilm();
  $('work').classList.toggle('wideview', v !== 'record');
  $('libbtn').hidden = !tracks;
  for (const k of ['media', 'music', 'publish', 'project']) $(k).hidden = v !== k;
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-selected', b.dataset.view === v));
  drawer('');
  if (!app.P) return;
  if (v === 'tracks') film.open().catch(e => toast(e.message, true));
  if (v === 'media') media.open();
  if (v === 'project' && !$('project').querySelector('form[data-typed]')) about2();
  if (v === 'record') barWave();
  ui.show();
}
const pages = () => {
  ui.show();
  media.refresh();
  if (
    !$('project').hidden &&
    !$('project').querySelector('form[data-typed]') &&
    !($('project').contains(document.activeElement) && document.activeElement.matches('input,textarea,select'))
  )
    about2();
};
app.pages = pages;
document.querySelectorAll('[data-view]').forEach(b => {
  let hold = 0;
  b.onclick = () => view(b.dataset.view);
  const no = () => {
    clearTimeout(hold);
    hold = 0;
  };
  b.ondragover = e => {
    if (!['text/x-media', 'Files'].some(k => [...e.dataTransfer.types].includes(k))) return;
    e.preventDefault();
    hold ||= setTimeout(() => {
      hold = 0;
      if (b.getAttribute('aria-selected') !== 'true') view(b.dataset.view);
    }, 500);
  };
  b.ondragleave = b.ondrop = e => {
    e.preventDefault();
    no();
  };
});
const { about2, saveLook } = share(projectPage(app));

// ---------- light and dark, and who is signed in
const MODES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
  ['system', 'Like the system', 'auto'],
];
for (const at of document.querySelectorAll('.lookbtn')) {
  const b = iconButton('auto', 'Light or dark', () =>
    menu(
      b,
      MODES.map(([k, t]) => ({
        text: (getLook().mode === k ? '✓ ' : '') + t,
        run() {
          setLook({ mode: k });
          post('settings', { name: 'look.mode', value: k }).catch(() => {});
        },
      })),
    ),
  );
  const draw = () => b.replaceChildren(icon(MODES.find(m => m[0] === getLook().mode)[2]));
  draw();
  addEventListener('look', draw);
  at.append(b);
}
async function begin() {
  try {
    me = await api('me');
  } catch (e) {
    document.body.append(el('p', 'bad', e.message));
    return;
  }
  if (!me.user) return gate({ $, post }, me);
  if (me.look) setLook(me.look);
  if (me.panel) {
    document.querySelector('[data-page=users]').hidden = !me.user.admin;
    const b = iconButton('user', `Signed in as ${me.user.login}`, () =>
      menu(b, [
        { text: me.user.name || me.user.login, off: true, run() {} },
        {
          text: 'Your account',
          run() {
            location.hash = '#settings';
          },
        },
        {
          text: 'Sign out',
          run: async () => {
            await post('signout').catch(() => {});
            location.href = '/';
          },
        },
      ]),
    );
    $('who').append(b);
  }
  addEventListener('hashchange', route);
  route();
  sheets.tasks.look();
}
enhance(document.body);
document.fonts.load('13px JB').finally(begin);
