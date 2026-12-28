import { panels } from '/studio/panels.js';
import { settingsPage } from '/studio/settings.js';
import { timeline } from '/studio/timeline.js';
import { schedulePage } from '/studio/schedule.js';
import { library } from '/studio/library.js';
import { mediaPage, wave, peaks } from '/studio/media.js';
import { chat } from '/studio/chat.js';
import { gate, usersPage } from '/studio/users.js';
import { optionForm } from '/studio/options.js';
import { startTake } from '/studio/take.js';
import { el, enhance, menu, ask, choose, icon, iconButton, toast, setLook, getLook, css } from '/studio/ui.js';
const $ = i => document.getElementById(i),
  COUNT = 3,
  PRE = 0.6; // countdown; seconds of sound kept from before the sentence
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
let P = null,
  scene = 0,
  line = 0,
  pos = 0,
  mode = 'idle',
  raf = 0,
  ready = false,
  job = null; // mode: idle | play | count | record | save
// Requests that change the project are counted, so the top bar can say whether everything is saved
const CHANGES =
  /^projects\/[^/]+\/(edit|settings|publish|scenes\/|takes|over\/|files\/upload|media\/|transcripts\/|text)|^do\/(timeline\.edit|voice\.(edit|remove|undo|upload)|text\.write|project\.set|music\.use|files\.(rename|delete)|media\.)/;
let writing = 0,
  unwritten = '';
async function api(url, opt = {}) {
  const w = opt.method && opt.method !== 'GET' && CHANGES.test(url);
  if (w) {
    writing++;
    savedNow();
  }
  try {
    const r = await fetch('/api/' + url, opt).catch(() => {
      throw Error('The studio does not answer. Is it still running?');
    });
    const x = await r.json().catch(() => ({ error: 'The studio did not answer.' }));
    if (r.status === 401 && me?.user) location.reload();
    if (!r.ok) throw Error(x.error);
    if (w) unwritten = '';
    return x;
  } catch (e) {
    if (w) unwritten = e.message;
    throw e;
  } finally {
    if (w) {
      writing--;
      setTimeout(async () => {
        savedNow();
        if (!writing && P)
          try {
            const n = P.name,
              v = await api(`projects/${n}/version`);
            if (P?.name === n) {
              P.saved = v.saved;
              savedNow();
            }
          } catch {}
      }, 50);
    }
  }
}
function savedNow() {
  if (!P) return;
  const s = $('saved'),
    bad = !writing && unwritten;
  s.className = bad ? 'bad' : 'dim';
  s.textContent = writing ? 'Saving' : bad ? 'Not saved' : 'Saved';
  s.title = bad ? unwritten : 'Changes are saved by themselves. Press Save to keep a version you can go back to.';
  $('save').disabled = !P.saved?.changed;
  $('save').title = P.saved?.changed ? 'Keep this version (Ctrl+S)' : 'Nothing changed since the last version';
}
async function keepVersion(name) {
  if (!P) return;
  try {
    await ui.flush();
    const n = P.name;
    await act('versions.save', { project: n, ...(name ? { name } : {}) });
    P.saved = (await api(`projects/${n}/version`)).saved;
    savedNow();
    toast('Version saved.');
  } catch (e) {
    toast(e.message, true);
  }
}
async function goBack(v) {
  const n = P.name;
  if (mode !== 'idle') stop();
  film.stop();
  await act('versions.restore', { project: n, version: v?.id });
  if (P?.name !== n) return;
  refresh(await api('projects/' + n));
  await film.open().catch(() => {});
  savedNow();
}
async function versions() {
  const { versions: l, changed } = await act('versions.list', { project: P.name }),
    d = el('dialog', 'versions'),
    ul = el('ul', 'versionlist'),
    when = v => new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  for (const v of l) {
    const li = el('li'),
      t = el('span', '', v.name || (v.auto ? 'Kept when leaving' : 'Version'));
    t.append(el('small', 'dim', when(v) + (v.current ? (changed ? ', changed since' : ', this is what you see') : '')));
    li.append(t);
    if (!v.current || changed) {
      const b = el('button', '', 'Go back to this');
      b.onclick = async () => {
        b.disabled = true;
        try {
          await goBack(v);
          d.close();
          toast('This is the version from ' + when(v) + '. What was there before is in the list too.');
        } catch (e) {
          b.disabled = false;
          toast(e.message, true);
        }
      };
      li.append(b);
    }
    ul.append(li);
  }
  const m = el('menu'),
    x = el('button', '', 'Close'),
    n = el('button', 'primary', 'Save with a name');
  n.onclick = async () => {
    const name = await ask('', { title: 'Name of this version', input: 'Name', yes: 'Save' });
    if (name) {
      await keepVersion(name);
      d.close();
      versions();
    }
  };
  x.onclick = () => d.close();
  m.append(x, n);
  d.append(
    el('h2', '', 'Versions'),
    el(
      'p',
      'dim',
      'Script, scenes, timeline and choices as they were. Recordings, pictures and videos are never deleted by going back.',
    ),
    ul,
    m,
  );
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}
const post = (u, x) =>
  api(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x || {}) });
const hint = (t, bad) => {
  $('hint').textContent = t;
  $('hint').className = bad ? 'bad' : '';
};
const act = (name, x) => post('do/' + name, x);
let me = null;
const may = r => !!me?.user?.rights[r],
  live = j => j?.state === 'running' || j?.state === 'waiting';
// A folder of the studio in the file browser; where that is impossible, its place is copied
const openPath = async (p, f) => {
  try {
    if (!p && f?.external) p = P?.path;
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
const S = () => P?.scenes[scene],
  lineAt = t => {
    let k = 0;
    S().lines.forEach((l, i) => {
      if (t >= l.start - 0.05) k = i;
    });
    return k;
  };

// ---------- pages
let keeping = Promise.resolve(),
  at = '';
// Leaving a project with changes since the last version: keep them, take them back, or stay
async function mayLeave() {
  const old = P,
    to = location.hash;
  if (!old || decodeURIComponent(to.replace(/^#\/?/, '')) === old.name) return true;
  if (mode !== 'idle') stop(true);
  await Promise.allSettled([keeping, ui.flush()]);
  if (P?.name !== old.name) return true;
  let v;
  try {
    v = (await api(`projects/${old.name}/version`)).saved;
  } catch {
    return true;
  }
  if (!v.changed) return true;
  history.replaceState(null, '', '#/' + old.name);
  const a = await choose(
    'Everything is saved, so you can simply keep it. Discard goes back to the last version' +
      (v.at ? ' from ' + new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '') +
      '; what you did stays in the list of versions.',
    {
      title: `Keep the changes to ${old.name}?`,
      answers: [
        ['keep', 'Keep changes', 'primary'],
        ['discard', 'Discard changes', 'danger'],
        ['stay', 'Stay here'],
      ],
    },
  );
  if (a === 'stay') return false;
  try {
    if (a === 'keep') await act('versions.save', { project: old.name });
    else await act('versions.restore', { project: old.name });
  } catch (e) {
    toast(e.message, true);
    return false;
  }
  P = null;
  history.replaceState(null, '', to || '#/');
  return true;
}
const silence = () => {
  for (const a of $('work').querySelectorAll('audio,video')) a.pause();
};
let leaving = false,
  turn = 0;
async function route() {
  const mine = ++turn;
  if (leaving) return;
  leaving = true;
  try {
    if (!(await mayLeave())) return;
  } finally {
    leaving = false;
  }
  if (mine !== turn) return route();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (mode !== 'idle') stop(true);
  film.stop();
  silence();
  keeping.finally(() => {
    if (mode === 'idle') closeMic();
  });
  closeTerm();
  talk.show(false);
  const page = /^#(settings|schedule|users)$/.exec(location.hash)?.[1];
  for (const k of ['settings', 'schedule', 'users']) $(k).hidden = k !== page;
  document.querySelectorAll('.pop').forEach(p => p.hidePopover());
  drawer('');
  const name =
    page || /^#(in\/.*|archived|trash)$/.test(location.hash)
      ? ''
      : decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  $('nav').hidden = !!name;
  scrollTo(0, 0);
  document
    .querySelectorAll('#nav [data-page]')
    .forEach(a =>
      a.dataset.page === (page || 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  if (page) {
    P = null;
    ready = false;
    $('home').hidden = $('work').hidden = true;
    document.title = { settings: 'Settings', schedule: 'Scheduled videos', users: 'Users' }[page] + ' · Video studio';
    return sheets[page].open();
  }
  P = null;
  ready = false;
  if (name)
    try {
      const x = await api('projects/' + encodeURIComponent(name));
      if (mine !== turn) return;
      P = x;
    } catch (e) {
      if (mine !== turn) return;
      toast(`"${name}" could not be opened. ${e.message}`, true);
      location.hash = '#/';
      return;
    }
  $('home').hidden = !!name;
  $('work').hidden = !name;
  document.title = name ? name + ' · Video studio' : 'Video studio';
  if (!name) return lib.open().catch(e => toast(e.message, true));
  unwritten = '';
  savedNow();
  $('work').classList.toggle('footage', isFilm());
  document.querySelector('[data-view=record]').textContent = isFilm() ? 'Edit' : 'Record';
  document.querySelector('[data-view=tracks]').hidden = isFilm();
  $('project').replaceChildren();
  view('record');
  if (isFilm()) {
    $('title').textContent = P.name;
    aiTabs();
    if (!$('work').classList.contains('noside')) openTerm(kind);
    try {
      await film.open();
    } catch (e) {
      $('job').textContent = e.message;
    }
    return pollJob();
  }
  const at = P.scenes.findIndex(s => s.recorded.includes(null));
  scene = Math.max(0, at);
  line = Math.max(0, S()?.recorded.indexOf(null) ?? 0);
  $('title').textContent = P.name;
  aiTabs();
  micList();
  show();
  loadStage();
  if (!$('work').classList.contains('noside')) openTerm(kind);
  hint(
    P.recovered
      ? 'A recording that was interrupted has been saved.'
      : 'Press Record, or the R key, to start at the selected sentence. Press it again to stop.',
  );
  pollJob();
}
// ---------- scenes and sentences
function show() {
  const nav = $('scenes'),
    keep = nav.scrollTop,
    had = nav.contains(document.activeElement);
  nav.replaceChildren();
  P.scenes.forEach((s, i) => {
    const n = s.recorded.filter(Boolean).length,
      d = el('div', 'scene' + (i === scene ? ' on' : '') + (n === s.lines.length ? ' full' : '')),
      b = el('button');
    b.append(el('span', '', s.title), el('span', 'n', `${n}/${s.lines.length}`));
    b.onclick = () => {
      pick(i, Math.max(0, s.recorded.indexOf(null)));
    };
    if (i === scene) b.setAttribute('aria-current', 'true');
    d.append(b);
    if (i === scene) {
      const ul = el('ul', 'lines');
      s.lines.forEach((l, k) => {
        const li = el('li', (s.recorded[k] ? 'done' : '') + (k === line ? ' at' : '')),
          x = el('button', '', l.text);
        const kinds = { mic: 'Recorded', upload: 'Uploaded', voice: 'Generated voice', edit: 'Edited' };
        if (s.parts?.[k]) x.append(el('small', '', 'May be unfinished'));
        x.title =
          (kinds[s.recorded[k]] || 'Not recorded') +
          (s.parts?.[k] ? ', may be unfinished' : '') +
          (s.pauses[k] ? `, ${s.pauses[k]} s pause before` : '');
        if (s.recorded[k] && s.recorded[k] !== 'mic') x.append(el('small', '', kinds[s.recorded[k]]));
        x.onclick = () => {
          pick(i, k);
          drawer('');
        };
        li.append(x);
        ul.append(li);
      });
      d.append(ul);
    }
    nav.append(d);
  });
  nav.scrollTop = keep;
  nav.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  if (had) nav.querySelector('.at button')?.focus({ preventScroll: true });
  const all = P.scenes.flatMap(s => s.recorded),
    left = all.filter(x => !x).length;
  $('total').textContent = mmss(P.duration);
  $('wpm').value = P.wpm;
  $('wpmout').textContent = P.wpm + ' wpm';
  $('watch').hidden = !P.output.some(f => f.startsWith('final'));
  $('make').disabled = !!left || busyHere();
  $('make').title = left ? `${left} sentence${left > 1 ? 's' : ''} still to record` : '';
  buttons();
}
const busyHere = () => live(job) && job.project === P?.name && job.cmd === 'final';
function buttons() {
  const idle = mode === 'idle',
    rec = mode === 'record' || mode === 'count';
  document.body.classList.toggle('recording', rec);
  $('rec').querySelector('span').textContent = rec ? 'Stop' : 'Record';
  $('rec').disabled = !ready || mode === 'save';
  $('play').textContent = mode === 'play' ? 'Pause' : 'Play';
  $('play').disabled = !ready || rec || mode === 'save';
  $('undo').disabled = !idle || !S()?.canUndo;
  $('wpm').disabled = !idle;
  $('mic').disabled = !idle;
  const have = S()?.recorded[line];
  $('edit').disabled = $('remove').disabled = !idle || !have;
  $('upload').disabled = $('speak').disabled = !idle || !S();
}
function mark(k) {
  if (k === line) return;
  line = k;
  const li = $('scenes').querySelectorAll('.lines li');
  li.forEach((e, i) => e.classList.toggle('at', i === k));
  li[k]?.scrollIntoView({ block: 'nearest' });
  buttons();
}
function pick(i, k) {
  if (mode === 'play') stop();
  if (mode !== 'idle') return;
  const other = i !== scene;
  scene = i;
  line = k;
  show();
  if (other) openScene();
  else {
    pos = S().lines[k].start;
    draw(pos);
  }
}

// ---------- the picture: the video page itself, played live
let frameReady = false,
  asked = 0;
const waits = new Map(),
  tell = m => $('stage').contentWindow?.postMessage(m, '*');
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
  ready = frameReady = false;
  buttons();
  const n = P.name;
  try {
    const { url } = await post(`projects/${n}/preview`);
    if (P?.name === n) $('stage').src = url + '&v=' + encodeURIComponent(P.look);
  } catch (e) {
    hint(e.message, true);
  }
}
let opening = Promise.resolve();
const openScene = () => (opening = showScene()),
  settled = async () => {
    if (!ready && mode === 'idle') await opening;
    return ready && mode === 'idle';
  };
async function showScene() {
  const p = $('problem');
  if (!P || !frameReady) return;
  ready = false;
  const mine = scene;
  try {
    if (!S()) throw Error('SCRIPT.md has no scenes yet. Each one starts with a line like "## 1. Opening".');
    pos = S().lines[line]?.start || 0;
    const r = await say({ do: 'scene', n: scene, timings: P.scenes, t: pos });
    if (!P || mine !== scene) return;
    if (!r.ok) throw Error(r.error);
    ready = true;
    p.hidden = true;
  } catch (e) {
    p.replaceChildren(
      el('div', '', e.message),
      ...(/^Scene \d+: /.test(e.message)
        ? [
            el(
              'div',
              'dim',
              'The script was changed and the pictures were not yet. Ask the AI to fit the pictures to the script.',
            ),
          ]
        : []),
    );
    p.hidden = false;
    ready = !!S();
  }
  clockAt(pos);
  buttons();
  barWave();
}
// The voice of this scene under the picture, with a line where each sentence begins
let waved = '';
async function barWave(again) {
  const s = S(),
    cv = $('barwave');
  if (!P || !s || $('center').hidden) return;
  const k = P.name + scene + P.version;
  if (k === waved && !again) return;
  waved = k;
  const b = await peaks(P.name, 'scene:' + (scene + 1)).catch(() => new Uint8Array());
  if (waved !== k || !P) return;
  wave(cv, b, css('--mute'));
  const g = cv.getContext('2d'),
    W = cv.clientWidth,
    H = cv.clientHeight;
  g.fillStyle = css('--edge');
  for (const l of s.lines.slice(1)) g.fillRect(Math.round((l.start / s.duration) * W), 0, 1, H);
}
addEventListener('look', () => {
  barWave(true);
  if (xt) xt.options.theme = termTheme();
});
new ResizeObserver(() => barWave(true)).observe($('bar'));
function filmButtons() {
  const no = film.empty ? 'Add clips first.' : film.problems.find(p => /no voice yet|missing/.test(p)) || '';
  $('total').textContent = mmss(P.duration);
  $('watch').hidden = !P.output.some(f => f.startsWith('final'));
  $('make').disabled = !!no || busyHere();
  $('make').title = no;
}
function refresh(x, k) {
  if (!P || x.name !== P.name) return;
  if (x.kind === 'footage') {
    P = x;
    filmButtons();
    film.reload();
    pages();
    return;
  }
  const old = P;
  P = x;
  scene = Math.min(scene, Math.max(0, P.scenes.length - 1));
  if (k !== undefined) line = k;
  line = Math.max(0, Math.min(line, (S()?.lines.length || 1) - 1));
  show();
  if (old.look !== P.look) loadStage();
  else openScene();
  if (!$('film').hidden) film.reload();
  pages();
}
function clockAt(t) {
  const b = P.scenes.slice(0, scene).reduce((a, s) => a + s.duration, 0);
  $('clock').textContent = mmss(b + Math.max(0, t));
  $('fill').style.width = Math.min(100, (Math.max(0, t) / (S()?.duration || 1)) * 100) + '%';
}
function draw(t) {
  if (!ready) return;
  tell({ do: 'draw', t: Math.max(0, t) });
  clockAt(t);
}
$('bar').onpointerdown = e => {
  if (!['idle', 'play'].includes(mode) || !ready || e.button) return;
  const r = $('bar').getBoundingClientRect(),
    to = v => {
      pos = Math.max(0, Math.min(1, (v.clientX - r.left) / r.width)) * S().duration;
      if (mode === 'play') audio.currentTime = pos;
      mark(lineAt(pos));
      draw(pos);
    };
  to(e);
  $('bar').setPointerCapture(e.pointerId);
  $('bar').onpointermove = to;
  $('bar').onpointerup = $('bar').onpointercancel = () => ($('bar').onpointermove = null);
};

// ---------- play with the recorded voice
const audio = new Audio();
audio.preload = 'auto';
const once = (e, ok, bad, ms = 6000) =>
  new Promise((yes, no) => {
    const t = setTimeout(() => end(no, Error('The sound did not load.')), ms),
      end = (f, x) => {
        clearTimeout(t);
        e.removeEventListener(ok, y);
        if (bad) e.removeEventListener(bad, n);
        f(x);
      },
      y = () => end(yes),
      n = () => end(no, Error('The recording could not be played.'));
    e.addEventListener(ok, y);
    if (bad) e.addEventListener(bad, n);
  });
let voiced = '';
async function play() {
  if (mode === 'play') return stop();
  if (!(await settled())) return;
  if (pos > S().duration - 0.3) pos = 0;
  mode = 'play';
  buttons();
  const src = `/api/projects/${P.name}/scenes/${scene + 1}/voice?${encodeURIComponent(P.version)}`,
    mine = (voiced = src + Math.random());
  try {
    if (!audio.src.endsWith(src)) {
      audio.src = src;
      await once(audio, 'loadedmetadata', 'error');
    }
    if (mode !== 'play' || voiced !== mine) return;
    if (Math.abs(audio.currentTime - pos) > 0.02) {
      const w = once(audio, 'seeked', 'error');
      audio.currentTime = pos;
      await w;
    }
    if (mode !== 'play' || voiced !== mine) return;
    await audio.play();
  } catch (e) {
    if (mode === 'play' && voiced === mine) {
      stop();
      audio.removeAttribute('src');
      hint(e.message, true);
    }
    return;
  }
  const step = () => {
    if (mode !== 'play' || voiced !== mine) return;
    if (!audio.seeking) {
      pos = audio.currentTime;
      draw(pos);
      mark(lineAt(pos));
    }
    if (audio.ended) {
      if (scene < P.scenes.length - 1) {
        mode = 'idle';
        scene++;
        line = 0;
        show();
        openScene().then(() => {
          pos = 0;
          if (ready && mode === 'idle') play();
        });
      } else stop();
      return;
    }
    raf = requestAnimationFrame(step);
  };
  step();
}
// ---------- record
let mic = null;
async function openMic() {
  if (mic && mic.want === (localStorage.mic || '') && mic.stream.active) return mic;
  closeMic();
  let id = localStorage.mic || '';
  if (!navigator.mediaDevices)
    throw Error('Recording needs the address http://localhost, not an IP address of another computer.');
  const want = id,
    ask1 = id =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: id ? { exact: id } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
  let stream;
  try {
    stream = await ask1(id).catch(e => {
      if (!id || e.name === 'NotAllowedError') throw e;
      id = '';
      toast('The microphone you chose is not connected. The default one is used.');
      return ask1('');
    });
  } catch (e) {
    throw Error(
      e.name === 'NotAllowedError'
        ? 'The browser blocked the microphone. Allow it in the address bar, then press Record again.'
        : 'No microphone was found. Connect one, then press Record again.',
    );
  }
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  await ctx.audioWorklet.addModule('/studio/recorder.js');
  await ctx.resume();
  const node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 }),
    source = ctx.createMediaStreamSource(stream);
  source.connect(node);
  mic = { id, want, stream, ctx, node, source, take: null }; // the source must stay referenced, or Firefox stops it after a while
  node.port.onmessage = ({ data: [at, x] }) => {
    let m = 0;
    for (const v of x) m = Math.max(m, Math.abs(v));
    level(m);
    mic?.take?.push(at, x);
  };
  await micList(id);
  return mic;
}
async function micList(id = localStorage.mic || '') {
  const list = ((await navigator.mediaDevices?.enumerateDevices().catch(() => [])) || []).filter(
    d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default',
  );
  $('mic').replaceChildren(
    new Option('Default microphone', ''),
    ...list.map(d => new Option(d.label || 'Microphone', d.deviceId)),
  );
  if (id && !list.some(d => d.deviceId === id)) $('mic').append(new Option('The one you chose last', id));
  $('mic').value = id;
}
function closeMic() {
  if (mic) {
    mic.stream.getTracks().forEach(t => t.stop());
    mic.ctx.close();
    mic = null;
    $('meter').firstChild.style.width = '0';
  }
}
let peak = 0;
function level(m) {
  peak = Math.max(m, peak * 0.96);
  const db = 20 * Math.log10(peak || 1e-6);
  $('meter').firstChild.style.width = Math.max(0, Math.min(100, ((db + 54) / 54) * 100)) + '%';
  $('meter').classList.toggle('loud', peak > 0.97);
}
$('mic').onchange = () => {
  localStorage.mic = $('mic').value;
  closeMic();
};
let run = null;
async function record() {
  if (mode === 'count' || mode === 'record') return finish();
  if (mode === 'play') stop();
  if (!(await settled())) return;
  mode = 'count';
  buttons();
  hint('Get ready.');
  let m;
  try {
    m = await openMic();
  } catch (e) {
    mode = 'idle';
    buttons();
    return hint(e.message, true);
  }
  if (mode !== 'count') return;
  const first = line,
    from = Math.max(0, S().lines[first].start - 0.35),
    t0 = m.ctx.currentTime + COUNT;
  let warned = false;
  // The kept sound begins a little before the sentence, so its scene second is from-PRE
  m.take = startTake({
    project: P.name,
    t0: t0 - PRE,
    api,
    about: {
      scene: scene + 1,
      first,
      from: from - PRE,
      lines: S().lines.map(l => ({ text: l.text, start: l.start, end: l.end })),
    },
    onfail: e => hint(`The sound is not reaching the studio: ${e} Keep this page open.`, true),
  });
  run = { first, from, t0, take: m.take };
  tell({ do: 'draw', t: from });
  clockAt(from);
  const step = () => {
    if (mode !== 'count' && mode !== 'record') return;
    const t = m.ctx.currentTime - t0,
      s = S();
    if (t < 0) tell({ do: 'countdown', left: -t, line: first });
    else {
      if (mode === 'count') {
        mode = 'record';
        hint('Recording. Press R to stop. Everything you say is kept.');
        buttons();
      }
      pos = from + t;
      draw(Math.min(pos, s.duration));
      mark(lineAt(pos));
      if (t > 2.5 && run.take.peak < 0.002 && !warned) {
        warned = true;
        hint('There is no sound from this microphone. Choose another one below, or check that it is not muted.', true);
      }
      // Whoever reads more slowly than the video may finish the last sentence
      const w = run.take.wave.slice(-32),
        talking = Math.max(0, ...w) > 60;
      if (pos >= s.duration && (!talking || pos > s.duration + 15)) return finish();
    }
    liveWave();
    raf = requestAnimationFrame(step);
  };
  step();
}
// The wave of what is being recorded, over the one of the scene
function liveWave() {
  const cv = $('barwave'),
    g = cv.getContext('2d'),
    W = cv.clientWidth,
    H = cv.clientHeight,
    s = S(),
    w = run?.take?.wave;
  if (!w || !s) return;
  const x0 = ((run.from - PRE) / s.duration) * W,
    k = W / (s.duration * 40),
    from = run.drawn || 0;
  g.fillStyle = css('--red');
  for (let i = from; i < w.length; i++) {
    const x = x0 + i * k,
      h = Math.max(1, (w[i] / 255) * (H - 8));
    if (!i || Math.floor(x) !== Math.floor(x - k)) g.clearRect(Math.floor(x), 0, Math.max(1, Math.ceil(k)), H);
    g.fillRect(Math.floor(x), (H - h) / 2, Math.max(1, k), h);
  }
  run.drawn = w.length;
}
let unsaved = null;
async function finish() {
  const m = mic,
    r = run,
    early = mode === 'count';
  cancelAnimationFrame(raf);
  const stopAt = r && m ? r.from + m.ctx.currentTime - r.t0 : 0,
    take = m?.take;
  if (m) m.take = null;
  if (early || !r || !take) {
    take?.cancel();
    mode = 'idle';
    line = r ? r.first : line;
    pos = S().lines[line].start;
    draw(pos);
    show();
    barWave(true);
    return hint('Stopped before the recording began.');
  }
  mode = 'save';
  buttons();
  hint('Saving.');
  await (keeping = keepTake({ take, stopAt, r }));
}
async function keepTake(u) {
  const { take, stopAt, r } = u,
    i = scene;
  const n0 = P?.name;
  try {
    const x = await take.finish(stopAt);
    unsaved = null;
    if (P?.name !== n0) return;
    P = x.project || P;
    mode = 'idle';
    if (x.scene) scene = x.scene - 1;
    const s = S(),
      n = s?.lines.length || 0,
      end = x.next >= n,
      top = take.peak;
    if (x.empty) hint('That was too short, so there is nothing to keep.');
    else if (x.silent)
      hint('There was no sound from the microphone. Choose another one below, or check that it is not muted.', true);
    else if (x.loose)
      hint(
        'Saved, but the script was changed meanwhile and no longer has these sentences. The recording is on the Media page.',
        true,
      );
    else if (x.kept)
      hint(
        'You stopped in the middle of a sentence that was already recorded completely, so that one stays. The new recording is on the Media page.',
      );
    else
      hint(
        `${end && !x.part ? 'Scene recorded. Press Space to hear it' + (scene < P.scenes.length - 1 ? ', or choose the next scene' : '') + '.' : x.part ? 'Saved. The last sentence may be unfinished: press R to read it again, or go on with the next one.' : 'Saved. Press R to continue from the selected sentence.'}${top < 0.03 ? ' The sound is very quiet, so check the microphone.' : top > 0.985 ? ' It was too loud in places, so move back or lower the microphone level.' : ''}`,
        top < 0.03 || top > 0.985,
      );
    line = x.next >= n ? 0 : x.next;
    pos = x.done && x.next >= n ? 0 : s?.lines[line]?.start || 0;
    show();
    waved = '';
    await openScene();
    draw(pos);
    pages();
  } catch (e) {
    mode = 'idle';
    unsaved = u;
    line = r.first;
    show();
    hint(e.message + ' ', true);
    const b = el('button', '', 'Try again');
    b.onclick = () => {
      mode = 'save';
      buttons();
      hint('Saving.');
      keepTake(u);
    };
    $('hint').append(b);
  }
}
// Leaving the page while recording: what was said is still kept
function stop(quiet) {
  cancelAnimationFrame(raf);
  audio.pause();
  if (mic?.take) {
    const t = mic.take,
      at = mode === 'record' && run ? run.from + mic.ctx.currentTime - run.t0 : null;
    mic.take = null;
    if (at !== null)
      keeping = t.finish(at).then(
        () => toast('The recording was saved.'),
        e => toast(e.message, true),
      );
    else t.cancel();
  }
  mode = 'idle';
  if (P && !quiet) {
    pos = Math.min(pos, S()?.duration || 0);
    buttons();
  }
}
$('rec').onclick = record;
$('play').onclick = play;
$('undo').onclick = async () => {
  try {
    refresh(await post(`projects/${P.name}/scenes/${scene + 1}/undo`));
    hint('The last change to the voice in this scene was undone.');
  } catch (e) {
    hint(e.message, true);
  }
};
$('remove').onclick = async () => {
  try {
    refresh(await post(`projects/${P.name}/scenes/${scene + 1}/remove`, { lines: [line] }));
    hint('Removed. Undo brings it back.');
  } catch (e) {
    hint(e.message, true);
  }
};
$('wpm').oninput = () => ($('wpmout').textContent = $('wpm').value + ' wpm');
$('wpm').onchange = async () => {
  try {
    const some = P.scenes.some(s => s.recorded.some(Boolean));
    refresh(await post(`projects/${P.name}/settings`, { wpm: +$('wpm').value }));
    if (some)
      hint(
        'Sentences you already recorded keep their timing. To read one at the new pace, remove its recording first.',
      );
  } catch (e) {
    hint(e.message, true);
  }
};
$('save').onclick = () => keepVersion();
$('versionsbtn').append(iconButton('clock', 'Versions', () => versions().catch(e => toast(e.message, true))));
// Space on a button that has the focus presses it; on the sentences and the timeline it plays
const presses = e =>
  e.code === 'Space' &&
  !!e.target.closest?.('button,summary,a,input') &&
  !e.target.closest('#rec,#play,.play,.block,#scenes');
addEventListener('keydown', e => {
  if (P && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyS' && !e.target.closest?.('#term')) {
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
    P &&
    !$('film').hidden &&
    !document.querySelector('dialog[open]') &&
    !e.target.closest('#term,#side,.pop,.pickbtn,select,textarea,input:not([type=range])')
  ) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) return film.chord(e);
    if (
      !presses(e) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !(e.target.matches('input') && e.code.startsWith('Arrow'))
    )
      film.key(e);
    return;
  }
  if (
    !P ||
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
  } else if (e.code === 'Space' && !presses(e)) {
    e.preventDefault();
    mode === 'count' || mode === 'record' ? finish() : play();
  } else if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && mode === 'idle' && S() && e.target.id !== 'wpm') {
    e.preventDefault();
    pick(scene, Math.max(0, Math.min(S().lines.length - 1, line + (e.code === 'ArrowDown' ? 1 : -1))));
  }
});
addEventListener('beforeunload', e => {
  if (mode === 'record' || mode === 'save' || unsaved || writing) e.preventDefault();
});

// ---------- reload when Claude or an editor changes the script or the scenes
setInterval(async () => {
  if (!P || mode !== 'idle') return;
  const n = P.name;
  try {
    const { version, extra, saved, job: now } = await api(`projects/${n}/version`);
    if (P?.name === n) {
      P.saved = saved;
      savedNow();
      if (now && now !== job?.id) {
        started = true;
        pollJob();
      }
    }
    if (P?.name !== n || mode !== 'idle' || (version === P.version && extra === P.extra)) return;
    const x = await api('projects/' + n);
    if (P?.name !== n || mode !== 'idle') return;
    if (document.querySelector('dialog[open],.pop') || ui.busy() || (!$('film').hidden && film.busy)) return;
    if (x.version === P.version && !isFilm()) {
      P = x;
      if (!$('film').hidden) film.reload();
      pages();
    } else refresh(x);
  } catch {}
}, 1500);

// ---------- make the video
let jobTimer = 0,
  started = false;
async function pollJob() {
  clearTimeout(jobTimer);
  try {
    const old = job;
    job = await api('job' + (P ? '?project=' + encodeURIComponent(P.name) : ''));
    const fresh = job && !live(job) && (old ? (old.id === job.id && live(old)) || old.id !== job.id : started);
    started = false;
    const j = $('job'),
      mine = job && job.project === P?.name;
    $('stopjob').hidden = !live(job);
    j.className = job?.state === 'failed' && mine ? 'bad' : '';
    j.textContent = !job
      ? ''
      : live(job)
        ? `${mine ? '' : (job.project || 'Studio') + ': '}${job.text}${job.state === 'running' ? ` ${Math.round(job.p * 100)}%` : ''}`
        : mine && job.state === 'failed'
          ? job.error
          : mine && job.state === 'stopped'
            ? 'Canceled.'
            : '';
    if (P && fresh) {
      if (mine && mode === 'idle') refresh(await api('projects/' + P.name));
      else isFilm() ? filmButtons() : show();
      if (mine) ui.done(job);
      if (mine && job.state === 'done' && job.cmd === 'final' && mode === 'idle') watch();
    }
    if (P && live(job)) {
      $('make').disabled = busyHere() || $('make').disabled;
      jobTimer = setTimeout(pollJob, 700);
    }
  } catch {
    jobTimer = setTimeout(pollJob, 2000);
  }
}
const isFilm = () => P?.kind === 'footage';
$('stopjob').onclick = async () => {
  await api('job' + (job?.id ? '?id=' + job.id : ''), { method: 'DELETE' });
  pollJob();
};
// Size and quality start with the values of the project; others are for this one file
let xopts = null;
const LOOKS = ['size', 'fps', 'quality', 'codec'];
$('make').onclick = async () => {
  if (mode === 'play') stop();
  film.stop();
  $('xerr').textContent = '';
  $('xabout').textContent = '';
  $('exportbox').showModal();
  try {
    const o = await act('options.list');
    xopts = optionForm({
      api,
      form: o.options.filter(x => LOOKS.includes(x.name)).map(x => ({ ...x, more: false, help: '' })),
      styles: [],
      values: P.options,
      prefix: 'x',
      onchange: about,
    });
    $('xform').replaceChildren(xopts.node);
    about();
  } catch (e) {
    $('xerr').textContent = e.message;
  }
};
let abouts = 0;
async function about() {
  const mine = ++abouts;
  try {
    const x = await act('video.estimate', { project: P.name, ...xopts.values() });
    if (mine !== abouts) return;
    const mb = x.bytes / 1e6;
    $('xabout').textContent =
      `${x.main ? 'These are the values of this project.' : `Made beside the project's own video, as ${x.file}.`} About ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : Math.max(1, Math.round(mb)) + ' MB'}.${x.smaller?.length ? ` Smaller than this size, so not sharper: ${x.smaller.slice(0, 4).join(', ')}.` : ''}`;
    $('xgo').disabled = false;
  } catch (e) {
    if (mine === abouts) $('xabout').textContent = e.message;
  }
}
$('xcancel').onclick = () => $('exportbox').close();
$('xgo').onclick = async () => {
  $('xgo').disabled = true;
  try {
    await act('video.make', { project: P.name, ...xopts?.values() });
    $('exportbox').close();
    started = true;
    pollJob();
  } catch (e) {
    $('xerr').textContent = e.message;
  } finally {
    $('xgo').disabled = false;
  }
};
function watch() {
  const v = $('player').querySelector('video'),
    films = P.output.filter(f => /\.mp4$/.test(f)),
    play = x => {
      v.src = `/videos/${P.name}/output/${x}?${P.finalAt}`;
    };
  const f = $('files'),
    ul = el('ul');
  play(films.includes('final.mp4') ? 'final.mp4' : films[0]);
  for (const x of P.output) {
    const li = el('li'),
      a = el('a', '', 'Download');
    a.href = `/videos/${P.name}/output/${x}`;
    a.download = x === 'final.mp4' ? P.name + '.mp4' : x.startsWith('final') ? P.name + x.slice(5) : x;
    li.append(el('span', 'grow', x));
    if (films.length > 1 && films.includes(x)) {
      const b = el('button', 'path', 'Play');
      b.onclick = () => {
        play(x);
        v.play().catch(() => {});
      };
      li.append(b);
    }
    li.append(a);
    ul.append(li);
  }
  f.replaceChildren(lib.pathLink(P.host + '/output', P.path + '/output'), ul);
  if (!$('player').open) $('player').showModal();
}
$('watch').onclick = () => {
  if (mode === 'play') stop();
  film.stop();
  watch();
};
$('closeplayer').onclick = () => $('player').close();
$('player').onclose = () => $('player').querySelector('video').pause();

// ---------- the assistant as a conversation, in its own terminal, and a plain terminal
let ws = null,
  xt = null,
  fitter = null,
  kind = localStorage.kind || 'chat';
// One tab for every assistant that is set up. When none is, the chosen one says what is missing.
function aiTabs() {
  const l = P.assistants || [],
    show = l.some(a => a.ready) ? l.filter(a => a.ready) : l.filter(a => a.current),
    bar = document.querySelector('#side .tabs');
  bar.querySelectorAll('[data-tool]').forEach(b => b.remove());
  for (const a of show) {
    const b = el('button', '', a.label);
    b.dataset.kind = a.id;
    b.dataset.tool = '1';
    b.title = a.why || `${a.label} in its own terminal`;
    b.onclick = () => tab(a.id);
    bar.querySelector('[data-kind=shell]').before(b);
  }
  if (kind === 'ai') kind = l.find(a => a.current)?.id || 'chat';
  if (!['chat', 'shell'].includes(kind) && !show.some(a => a.id === kind)) kind = 'chat';
}
const tab = k => {
  localStorage.kind = k;
  openTerm(k);
  xt?.focus();
};
const termTheme = () => ({
  background: css('--well'),
  foreground: css('--ink'),
  cursor: css('--accent-ink'),
  cursorAccent: css('--well'),
  selectionBackground: css('--hover'),
  ...(getLook().dark
    ? {}
    : {
        black: '#24292f',
        red: '#b3261e',
        green: '#1d6b3a',
        yellow: '#7a5200',
        blue: '#1f5fae',
        magenta: '#8a3ca8',
        cyan: '#0f6a78',
        white: '#4b5563',
        brightBlack: '#57606a',
        brightRed: '#a32a20',
        brightGreen: '#176033',
        brightYellow: '#6b4a00',
        brightBlue: '#174f94',
        brightMagenta: '#74308f',
        brightCyan: '#0b5a66',
        brightWhite: '#24292f',
      }),
});
function closeTerm() {
  if (ws) {
    ws.onclose = null;
    ws.close();
    ws = null;
  }
  xt?.dispose();
  xt = null;
}
function openTerm(k) {
  closeTerm();
  if (k !== 'chat' && !may('terminal')) k = 'chat';
  kind = k;
  document.querySelectorAll('.tabs [data-kind]').forEach(b => {
    b.setAttribute('aria-pressed', b.dataset.kind === k);
    b.hidden = b.dataset.kind !== 'chat' && !may('terminal');
  });
  $('restart').hidden = k !== 'chat';
  {
    const b = $('restart'),
      t = k === 'chat' ? 'New chat' : 'Start again';
    b.replaceChildren(k === 'chat' ? icon('plus') : t);
    b.className = k === 'chat' ? 'iconbtn' : '';
    b.title = t;
    b.setAttribute('aria-label', t);
  }
  $('term').hidden = k === 'chat';
  talk.show(k === 'chat');
  if (k === 'chat') return;
  xt = new Terminal({
    fontFamily: 'JB, monospace',
    fontSize: 13,
    cursorBlink: true,
    scrollback: 8000,
    minimumContrastRatio: 4.5,
    theme: termTheme(),
  });
  fitter = new FitAddon.FitAddon();
  xt.loadAddon(fitter);
  xt.open($('term'));
  fitter.fit();
  const s = (ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/term?${new URLSearchParams({ project: P.name, kind: k, cols: xt.cols, rows: xt.rows })}`,
    )),
    t = xt,
    tell = x => s.readyState === 1 && s.send(JSON.stringify(x));
  s.onmessage = e => t.write(e.data);
  s.onopen = () => tell({ cols: t.cols, rows: t.rows });
  t.onData(d => tell({ d }));
  t.onResize(({ cols, rows }) => tell({ cols, rows }));
  s.onclose = () => {
    if (ws === s) $('restart').hidden = false;
  };
}
new ResizeObserver(() => {
  if (xt && $('term').clientWidth > 40) fitter.fit();
}).observe($('term'));
document.querySelectorAll('.tabs [data-kind]').forEach(b => (b.onclick = () => tab(b.dataset.kind)));
$('toggleterm').replaceChildren(icon('ai'), el('span', '', 'AI'));
$('toggleterm').setAttribute('aria-label', 'AI');
$('restart').onclick = () => {
  if (kind === 'chat') return talk.clear();
  openTerm(kind);
  xt.focus();
};
const small = matchMedia('(max-width: 1100px)');
function side(on, keep) {
  $('work').classList.toggle('noside', !on);
  $('toggleterm').setAttribute('aria-pressed', on);
  if (!small.matches && !keep) localStorage.side = on ? '1' : '0';
  if (on && P && !xt) openTerm(kind);
  if (!on) {
    closeTerm();
    talk.show(false);
  }
  shade();
}
// On small screens the lists and the assistant lie over the page
function drawer(w) {
  $('work').classList.toggle('scenesopen', w === 'scenes');
  $('work').classList.toggle('libopen', w === 'lib');
  if (w && small.matches) side(false, true);
  shade();
}
const shade = () => {
  const w = $('work').classList;
  $('shade').hidden = !small.matches || !(w.contains('scenesopen') || w.contains('libopen') || !w.contains('noside'));
};
$('shade').onclick = () => {
  drawer('');
  side(false, true);
};
$('scenesbtn').append(iconButton('menu', 'Scenes', () => drawer('scenes')));
$('libbtn').append(iconButton('folder', 'Media library', () => drawer('lib')));
$('closeside').append(iconButton('close', 'Close the assistant', () => side(false, true)));
small.addEventListener('change', () => {
  drawer('');
  side(!small.matches && localStorage.side !== '0', true);
});
$('toggleterm').onclick = () => {
  const on = $('work').classList.contains('noside');
  if (on) drawer('');
  side(on);
};
const width = w => $('work').style.setProperty('--side', Math.max(280, Math.min(innerWidth - 620, w)) + 'px');
$('grip').onpointerdown = e => {
  e.target.setPointerCapture(e.pointerId);
  e.target.onpointermove = m => width(innerWidth - m.clientX);
  e.target.onpointerup = u => {
    e.target.onpointermove = null;
    localStorage.width = innerWidth - u.clientX;
  };
};
if (localStorage.width) width(+localStorage.width);
const talk = chat({ $, act, api, get: () => P });
if (small.matches || localStorage.side === '0') side(false, true);
const reloadP = async () => {
  const n = P?.name,
    x = n && (await api('projects/' + n));
  if (P?.name === n && x) refresh(x);
};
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
    pick(i, k ?? Math.max(0, P.scenes[i].recorded.indexOf(null)));
  },
  job: () => {
    started = true;
    return pollJob();
  },
  get P() {
    return P;
  },
  took(x) {
    if (x.name === P?.name) P = x;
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
const ui = panels({
  $,
  el,
  api,
  post,
  act,
  hint,
  mmss,
  refresh,
  keep(x) {
    if (x.name !== P?.name) return;
    P = { ...x, saved: P.saved };
    savedNow();
  },
  pollJob,
  watch,
  get P() {
    return P;
  },
  get scene() {
    return scene;
  },
  get line() {
    return line;
  },
  stop: () => {
    if (mode === 'play') stop();
  },
});
const sheets = {
    settings: settingsPage({ $, el, api, post, act }),
    schedule: schedulePage({ $, el, api, post }),
    users: usersPage({ $, act }),
  },
  lib = library({ $, api, post, act, mmss, openPath, sheets });
const media = mediaPage({
  $,
  api,
  post,
  act,
  openPath,
  reload: reloadP,
  job: () => {
    started = true;
    return pollJob();
  },
  get P() {
    return P;
  },
  async place(f) {
    view(isFilm() ? 'record' : 'tracks');
    await film.open();
    await film.place(f);
  },
});

// ---------- the pages of a video
function view(v) {
  if (mode === 'play') stop();
  if (mode !== 'idle') return;
  film.stop();
  silence();
  if (v !== 'record')
    keeping.finally(() => {
      if (mode === 'idle' && $('center').hidden && !film.recording) closeMic();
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
  if (!P) return;
  if (v === 'tracks') film.open().catch(e => toast(e.message, true));
  if (v === 'media') media.open();
  if (v === 'project') about2();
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
// What describes this video, and what can be done with it as a whole
// Styles made of generated pictures: one description of the look and the people, sent with every picture
async function lookOf(n, at) {
  const l = await act('look.get', { project: n }).catch(() => null);
  if (P?.name !== n) return;
  if (!l || l.note) return at.replaceChildren();
  const form = el('form', 'lookform'),
    w = el('textarea'),
    c = el('textarea'),
    note = el('span', 'note'),
    save = el('button', 'primary', 'Save look'),
    f = (t, i, h) => {
      const d = el('label', 'field');
      d.append(el('span', '', t), i, el('small', 'dim', h));
      return d;
    };
  w.rows = 2;
  c.rows = 3;
  w.value = l.words;
  c.value = l.characters.map(x => `${x.name}: ${x.words}`).join('\n');
  w.placeholder = 'A small harbor town in autumn, late afternoon';
  c.placeholder = 'Yuna: a woman of about 25 with short dark blue hair, a yellow raincoat and round glasses';
  const r = el('div', 'row');
  r.append(save, note);
  form.append(
    el('h3', '', 'Look of the generated pictures'),
    f('Place, time and light', w, 'Sent with every picture of this video, together with the style.'),
    f('Characters', c, 'One on each line: name, colon, how they look. Used when a description contains the name.'),
  );
  const pics = (await act('files.list', { project: n, kind: 'image' }).catch(() => ({ files: [] }))).files
    .filter(x => !x.external && /\.(png|jpe?g|webp)$/i.test(x.file) && x.origin !== 'result')
    .slice(0, 24);
  if (P?.name !== n) return;
  if (pics.length) {
    const d = el('div', 'row');
    for (const x of pics) {
      const b = el('label', 'check'),
        i = el('input');
      i.type = 'checkbox';
      i.value = x.file;
      i.checked = l.pictures.includes(x.file);
      b.append(i, ' ' + x.name);
      d.append(b);
    }
    form.append(el('span', '', 'Reference pictures, up to three'), d);
  }
  form.append(r);
  form.oninput = () => (form.dataset.typed = '1');
  form.onsubmit = async e => {
    e.preventDefault();
    note.className = 'note';
    try {
      const pictures = [...form.querySelectorAll('input:checked')].map(i => i.value);
      if (pictures.length > 3) throw Error('Choose up to three reference pictures.');
      await act('look.set', {
        project: n,
        words: w.value,
        characters: c.value
          .split('\n')
          .map(s => s.trim())
          .filter(Boolean)
          .map(s => {
            const i = s.indexOf(':');
            if (i < 1) throw Error(`Write a name and a colon first: "${s.slice(0, 40)}"`);
            return { name: s.slice(0, i).trim(), words: s.slice(i + 1).trim() };
          }),
        pictures,
      });
      note.textContent = 'Saved.';
      delete form.dataset.typed;
    } catch (x) {
      note.className = 'note bad';
      note.textContent = x.message;
    }
  };
  at.replaceChildren(form);
  enhance(at);
}
async function about2() {
  const looks = el('div');
  const n = P.name,
    box = $('project'),
    o = await act('options.list');
  if (P?.name !== n) return;
  const err = el('p', 'note'),
    f = optionForm({
      api,
      form: o.options,
      styles: o.styles,
      values: P.options,
      kind: isFilm() ? 'footage' : 'script',
      prefix: 'p',
      async onchange(k, v) {
        err.className = 'note';
        err.textContent = '';
        try {
          await act('project.set', { project: n, options: { [k]: v } });
          if (P?.name !== n) return;
          const x = await api('projects/' + n);
          if (P?.name === n) refresh(x);
          if (k === 'style') lookOf(n, looks);
          err.textContent = 'Saved.';
        } catch (e) {
          err.className = 'note bad';
          err.textContent = e.message;
        }
      },
    });
  const d = lib.project({ name: n, kind: P.kind, folder: P.folder, archived: P.archived }, to => {
      if (to === null) location.hash = '#/';
      else if (to && to !== n) location.hash = '#/' + to;
      else
        reloadP().then(() => {
          if (P?.name === n && !$('project').hidden) about2();
        });
    }),
    row = el('div', 'row'),
    b = (t, x, c) => {
      const e = el('button', c, t);
      e.onclick = x;
      row.append(e);
    };
  b('Rename', d.rename);
  b('Duplicate', d.duplicate);
  b('Move to folder', d.move);
  b(P.archived ? 'Take out of the archive' : 'Archive', d.archive);
  b('Export project', d.download);
  b('Delete', d.trash, 'danger');
  const p = el('p', '', 'Files: ');
  p.append(lib.pathLink(P.host, P.path));
  const w = el('div');
  w.style.maxWidth = '900px';
  w.append(
    el('h2', '', 'Project'),
    p,
    el(
      'p',
      'dim',
      'How this video looks and sounds. Changing the style changes the rules for the assistant; scenes that exist already have to be rebuilt to follow it.',
    ),
    f.node,
    err,
    looks,
    el('h3', '', 'Organize'),
    row,
  );
  box.replaceChildren(w);
  lookOf(n, looks);
}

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
}
enhance(document.body);
document.fonts.load('13px JB').finally(begin);
