// Tracks: library, preview, timeline, transcript. For videos from footage, and for what lies over the scenes of a video with a script.
// A is what app.js shares. Every change goes through post('edit').
import { layout, at, clock, sizesOf } from '/engine/layout.mjs';
import { icon, iconButton, resizer } from '/studio/ui.js';

import { preview } from '/studio/timeline-preview.js';
import { drawWaves } from '/studio/timeline-waves.js';
import { commands } from '/studio/timeline-keys.js';
import { drags } from '/studio/timeline-drag.js';
import { menus } from '/studio/timeline-menus.js';
import { properties } from '/studio/timeline-props.js';
import { mediaList } from '/studio/timeline-library.js';
export function timeline(A) {
  const { $, el, api, post } = A,
    root = $('film'),
    url = x => `projects/${A.P.name}/${x}`,
    q = s => root.querySelector(s),
    scripted = () => A.P?.kind !== 'footage';
  // What the parts share: the state that several of them change, and what they need from each other
  const tl = {
    V: null,
    L: null,
    t: 0,
    sel: null,
    playing: false,
    zoom: +localStorage.zoom || 40,
    size: 'wide',
    tab: 'media',
    src: null,
    words: {},
    raf: 0,
    last: 0,
    rec: null,
    name: '',
    files: [],
    find: '',
    more: new Set(),
    clip: [],
    look: null,
    row: null, // the track that keys such as H and Alt+up work on
    solo: new Set(),
    several: false,
    snap: localStorage.snap !== '0',
    rows: localStorage.rows || 'normal',
  };

  let pieces = [],
    trail = [],
    back = [];
  // What can be placed over the video, with the words for people
  const KINDS = {
    title: 'Title',
    text: 'Text',
    lower: 'Name plate',
    callout: 'Callout',
    shape: 'Shape',
    highlight: 'Highlight',
    blur: 'Blurred area',
    background: 'Background',
    captions: 'Captions',
    picture: 'Picture',
    voice: 'Voice-over',
    sound: 'Sound',
    music: 'Music',
    said: 'Voice',
  };
  const SHAPES = { rect: 'Rectangle', circle: 'Circle', line: 'Line', arrow: 'Arrow' };
  root.innerHTML = `<aside class="lib"><div class="tabs"><button data-tab="media" aria-pressed="true">Media</button><button data-tab="text" aria-pressed="false">Transcript</button></div><div class="libfind" style="padding:0 10px 8px"><input type="search" placeholder="Search media" aria-label="Search media" style="width:100%"></div><div class="libbody"></div></aside>
   <div class="mid"><div class="screen"><div class="frame"></div><div class="edge"></div><p class="empty dim"></p></div><div class="source" hidden></div>
    <div class="row bar"><button class="play">Play</button><button class="undo">Undo</button><button class="redo">Redo</button><span class="time"></span><span class="grow"></span><label class="which">Preview <select><option value="wide">Wide</option><option value="tall">Vertical</option></select></label><label class="shape">Shape <select class="format"><option value="wide">Wide 16:9</option><option value="tall">Vertical 9:16</option><option value="both">Both</option></select></label></div><p class="note" role="status"></p></div>
   <aside class="props"></aside>
   <div class="strip"><div class="row tools"><button class="add">Add</button><button class="addtrack">Add track</button><button class="split">Split</button><button class="del">Delete</button><span class="moreat"></span><span class="grow"></span><button class="warn" hidden></button><span class="views"></span><label class="zoomer">Zoom <input class="zoom" type="range" min="1" max="200" step="any"></label></div><div class="board"><div class="names"><div></div></div><div class="scroll" tabindex="0" aria-label="Timeline"><div class="tracks"></div></div></div></div>`;
  const frame = q('.frame'),
    screen = q('.screen'),
    tracks = q('.tracks'),
    scroll = q('.scroll'),
    note = (m, bad) => {
      q('.note').textContent = m || '';
      q('.note').classList.toggle('bad', !!bad);
    };
  const file = (id, f) => `/videos/${A.P.name}/build/media/${id}/${f}`,
    media = id => tl.V.media[id] || {},
    item = id => tl.L.clips.find(c => c.id === id) || tl.L.over.find(o => o.id === id) || pieces.find(o => o.id === id),
    raw = id => tl.V.edit.clips.concat(tl.V.edit.over).find(o => o.id === id),
    trackOf = id => tl.V.edit.tracks.find(t => t.id === id),
    base = k => tl.V.edit.base[k] || {},
    isOver = o => o?.type && o.type !== 'said';
  const button = (text, f, cls) => {
    const b = el('button', cls, text);
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f();
      } catch (e) {
        note(e.message, true);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  // ---- state
  async function reload() {
    // What is being dragged must not be drawn anew under the pointer
    while (tl.dragging) await new Promise(r => setTimeout(r, 60));
    if (!A.P) return;
    const n = A.P.name,
      [x, f] = await Promise.all([
        api(`projects/${n}/${scripted() ? 'tracks' : 'film'}`),
        A.act('files.list', { project: n }).catch(() => ({ files: [] })),
      ]);
    if (A.P?.name !== n) return;
    tl.files = f.files;
    take(x);
  }
  function take(x) {
    if (x.project.name !== A.P?.name) return;
    tl.V = x;
    tl.L = layout(x.edit);
    A.took(x.project);
    pieces = scripted()
      ? tl.L.clips.flatMap((c, i) =>
          (A.P.scenes[i]?.lines || [])
            .map(
              (l, k) =>
                A.P.scenes[i].recorded[k] && {
                  id: `v:${i}:${k}`,
                  type: 'said',
                  index: i,
                  line: k,
                  text: l.text,
                  start: c.start + l.start,
                  end: c.start + l.end,
                  part: A.P.scenes[i].parts?.[k],
                  pause: A.P.scenes[i].pauses?.[k] || 0,
                },
            )
            .filter(Boolean),
        )
      : [];
    const s = sizesOf(x.edit);
    if (!s.includes(tl.size)) tl.size = s[0];
    for (const k of tl.more) if (!item(k)) tl.more.delete(k);
    if (tl.sel && !item(tl.sel)) tl.sel = [...tl.more][0] || null;
    tl.t = Math.min(tl.t, tl.L.duration);
    for (const [k, n] of nodes)
      if (!item(k) || n.sig !== sigOf(item(k))) {
        n.e.remove();
        n.a?.pause();
        n.e.pause?.();
        nodes.delete(k);
      }
    draw();
  }
  // One change after the other: quick changes, such as arrow keys on a slider, must not overtake each other
  let line = Promise.resolve();
  let waiting = 0;
  const edit = (...a) => {
    waiting++;
    line = line.catch(() => {}).then(() => change(...a));
    line.catch(() => {}).then(() => waiting--);
    return line;
  };
  async function change(ops, pickNew) {
    if (!A.P || !tl.V) return;
    if (tl.playing) stop();
    const n = A.P.name;
    try {
      const x = await post(url('edit'), { ops, version: tl.V.edit.version });
      if (A.P?.name !== n) return x;
      if (!['undo', 'redo'].includes(ops.op)) {
        trail.push('e');
        back = [];
      }
      if (pickNew) {
        const ids = x.ids.filter(Boolean);
        take(x);
        choose(ids.at(-1), pickNew === true);
        if (ids.length > 1) {
          tl.more = new Set(ids);
          marks();
        }
      } else take(x);
      note('');
      return x;
    } catch (e) {
      if (A.P?.name === n) {
        note(e.message, true);
        await reload();
      }
      throw e;
    }
  }
  const go = (...a) => edit(...a).catch(() => {});
  // The voice of a scene lives with its recording, so it has its own steps; `trail` keeps the order for Undo
  async function say(l, x) {
    l = [l].flat();
    const n = A.P.name,
      step = [];
    try {
      for (const o of l) {
        await A.act(x ? 'voice.edit' : 'voice.remove', { project: n, scene: o.index + 1, sentence: o.line + 1, ...x });
        step.push(o.index + 1);
      }
      note('');
      return true;
    } catch (e) {
      if (A.P?.name === n) note(e.message, true);
    } finally {
      if (A.P?.name === n) {
        if (step.length) {
          trail.push(step);
          back = [];
        }
        tl.sel = null;
        tl.more.clear();
        await reload();
      }
    }
  }
  async function undo(again) {
    if (tl.playing) stop();
    const last = again ? null : trail.pop();
    if (Array.isArray(last)) {
      try {
        for (const s of last.reverse()) await A.act('voice.undo', { project: A.P.name, scene: s });
      } catch (e) {
        note(e.message, true);
      }
      back = [];
      return reload();
    }
    if (!(await go({ op: again ? 'redo' : 'undo' }))) return;
    if (again) {
      back.pop();
      trail.push('e');
    } else back.push('e');
    draw();
  }
  const share = x => (Object.assign(tl, x), x || {});
  share({
    A,
    $,
    el,
    api,
    post,
    root,
    url,
    q,
    scripted,
    KINDS,
    SHAPES,
    frame,
    screen,
    tracks,
    scroll,
    note,
    file,
    media,
    item,
    raw,
    trackOf,
    base,
    isOver,
    button,
    reload,
    take,
    edit,
    go,
    say,
    undo,
    steps: () => trail,
    pieces: () => pieces,
    draw,
    ruler,
    choose,
  });

  const { fit, grips, head, nodes, paint, play, seek, sigOf, stop, theStage } = share(preview(tl));

  // ---- timeline
  function draw() {
    const S = scripted();
    q('.undo').disabled = !tl.V.undo && !trail.some(Array.isArray);
    q('.redo').disabled = !tl.V.redo;
    q('.format').value = tl.V.edit.format;
    q('.which').hidden = S || tl.V.edit.format !== 'both';
    q('.shape').hidden = S;
    q('.which select').value = tl.size;
    q('.zoom').value = tl.zoom;
    q('[data-tab=text]').hidden = S;
    if (S && tl.tab === 'text') tl.tab = 'media';
    for (const b of ['.add', '.addtrack']) q(b).disabled = !tl.L.clips.length;
    const empty = !tl.L.clips.length;
    frame.hidden = q('.edge').hidden = empty;
    q('.empty').textContent = empty
      ? S
        ? 'The script has no scenes yet.'
        : Object.keys(tl.V.media).length
          ? 'Choose footage on the left and add it to the video.'
          : 'Add footage on the left. Then arrange it here, or ask the assistant to make a first cut.'
      : '';
    root.dataset.version = tl.V.edit.version;
    tl.row = tl.row && tl.V.edit.tracks.some(t => t.id === tl.row) ? tl.row : null;
    for (const k of tl.solo) if (k !== 'voice' && !trackOf(k)) tl.solo.delete(k);
    q('.board').dataset.rows = tl.rows;
    const w = q('.warn');
    w.hidden = empty || !tl.V.problems.length;
    w.textContent = `${tl.V.problems.length} to look at`;
    w.onclick = () => note(tl.V.problems.join('\n'));
    tracks.replaceChildren(el('div', 'ruler'));
    const names = q('.names>div');
    names.replaceChildren();
    const lane = (id, items, label, { tall, fixed, track, flags = {}, toggles = [], more: open } = {}) => {
      const d = el(
          'div',
          `lane ${id}${tall ? ' tallrow' : ''}${fixed ? ' fixed' : ''}${flags.hidden || flags.muted ? ' offline' : ''}${flags.locked ? ' locked' : ''}`,
        ),
        n = el('div', `name${tall ? ' tallrow' : ''}${track && track.id === tl.row ? ' chosen' : ''}`),
        alone = tl.solo.has(track?.id || id);
      d.dataset.lane = id;
      if (track) {
        d.dataset.track = track.id;
        n.dataset.track = track.id;
        n.dataset.kind = track.kind;
        n.onpointerdown = e => tl.dragTrack(e, track, n);
      }
      if (alone) n.classList.add('solo');
      d.append(...items);
      tracks.append(d);
      const s = el('span', '', label);
      s.title = label;
      n.append(s);
      if (track && label && track.id !== 'main') s.ondblclick = () => rename(track);
      if (alone && label) n.append(el('b', 'solobadge', 'Solo'));
      for (const [k, on, off, yes, no] of toggles) {
        const b = iconButton(flags[k] ? off : on, `${flags[k] ? no : yes} ${label}`, () =>
          go({ op: 'track-set', id: track?.id || id, [k]: !flags[k] }),
        );
        b.setAttribute('aria-pressed', !!flags[k]);
        n.append(b);
      }
      if (open) n.append(iconButton('more', `Menu of ${label}`, e => open(e.currentTarget)));
      names.append(n);
    };
    const EYE = ['hidden', 'eye', 'noeye', 'Hide', 'Show'],
      SOUND = ['muted', 'sound', 'mute', 'Mute', 'Turn on'],
      LOCK = ['locked', 'unlock', 'lock', 'Lock', 'Unlock'],
      rows = tr => {
        const out = [];
        for (const o of tl.L.over.filter(o => o.track === tr.id)) {
          let r = out.find(r => r.at(-1).end <= o.start + 0.01);
          if (!r) out.push((r = []));
          r.push(o);
        }
        return out.length ? out : [[]];
      };
    const put = tr =>
      rows(tr).forEach((x, i) =>
        lane(
          tr.id,
          x.map(o => block(o)),
          i ? '' : tr.name,
          {
            track: tr,
            flags: tr,
            ...(i ? {} : { toggles: [tr.kind === 'visual' ? EYE : SOUND, LOCK], more: at => trackMenu(at, tr) }),
          },
        ),
      );
    const mainRow = tr =>
      lane(
        S ? 'clips' : 'video',
        tl.L.clips.map(c => block(c)),
        S ? 'Scenes' : 'Video',
        {
          track: tr,
          fixed: S,
          tall: !S,
          flags: base('video'),
          toggles: S ? [EYE] : [EYE, SOUND, LOCK],
          more: at => trackMenu(at, tr),
        },
      );
    for (const tr of tl.V.edit.tracks)
      if (tr.id === 'main') mainRow(tr);
      else if (tr.kind === 'visual' && !empty) put(tr);
    if (S)
      lane(
        'voice',
        pieces.map(p => block(p)),
        'Voice',
        { tall: true, flags: base('voice'), toggles: [SOUND], more: at => tl.voiceMenu(at) },
      );
    if (!empty) for (const tr of tl.V.edit.tracks) if (tr.kind === 'sound') put(tr);
    for (const m of tl.marks0()) {
      const f = el('div', 'mark');
      f.tabIndex = 0;
      f.setAttribute('role', 'button');
      f.dataset.mark = m.id;
      f.title = m.name || 'Marker';
      f.append(el('span', '', m.name));
      tl.markEvents(f, m);
      q('.ruler').after(f);
    }
    const guide = el('div', 'snapline');
    guide.hidden = true;
    tracks.append(guide, el('div', 'head'));
    size0();
    ruler();
    fit();
    theStage().catch(e => note(e.message, true));
    head();
    paint();
    lib();
    props();
    art();
    A.changed();
  }
  tl.marks0 = () =>
    (tl.V.edit.marks || [])
      .map(m => ({ ...m, at: (tl.L.clips.find(c => c.id === m.clip)?.start || 0) + (m.offset || 0) }))
      .toSorted((a, b) => a.at - b.at);
  const span = b => item(b.dataset.id),
    chosen = () => [...tl.more].map(item).filter(Boolean),
    fixed = o => o.src === 'scene',
    within = o => o && tl.t > o.start + 0.05 && tl.t < o.end - 0.05,
    dels = () => {
      const l = chosen();
      q('.del').disabled = !l.some(o => !fixed(o));
      q('.split').disabled = !splittable().length;
      dots.disabled = !l.length;
    };
  tl.span = span;
  tl.chosen = chosen;
  tl.fixed = fixed;
  tl.within = within;
  tl.dels = dels;
  // What Split works on: what is chosen under the cursor, otherwise the clip there
  const splittable = () => {
    const l = chosen().filter(o => within(o) && !fixed(o) && o.type !== 'said');
    if (l.length || scripted()) return l;
    const c = at(tl.L, tl.t)?.clip;
    return within(c) ? [c] : [];
  };
  tl.splittable = splittable;
  const marks = () => {
    for (const b of tracks.querySelectorAll('.block')) b.classList.toggle('on', tl.more.has(b.dataset.id));
    for (const n of root.querySelectorAll('.names .name')) n.classList.toggle('chosen', n.dataset.track === tl.row);
    dels();
    props();
    grips.show();
  };
  tl.marks = marks;
  const size0 = () => {
    tracks.style.width = Math.max(tl.L.duration * tl.zoom + 200, scroll.clientWidth) + 'px';
    for (const b of tracks.querySelectorAll('.block')) {
      const o = span(b);
      b.style.left = o.start * tl.zoom + 'px';
      b.style.width = Math.max(3, (o.end - o.start) * tl.zoom - 1) + 'px';
      fades(b, o);
    }
    for (const m of tl.marks0()) {
      const f = tracks.querySelector(`[data-mark="${m.id}"]`);
      if (f) f.style.left = m.at * tl.zoom + 'px';
    }
  };
  // How a sound comes and goes: the slanted corners, with a handle on what is chosen
  const heard = o => ['voice', 'sound', 'music'].includes(o.type) || (o.type === 'picture' && media(o.src).audio);
  tl.heard = heard;
  function fades(b, o) {
    if (!heard(o)) return;
    const w = (o.end - o.start) * tl.zoom - 1;
    for (const [k, c] of [
      ['fadeIn', 'in'],
      ['fadeOut', 'out'],
    ]) {
      const x = Math.min(w, (o[k] || 0) * tl.zoom),
        s = b.querySelector('.slope.' + c),
        h = b.querySelector('.fader.' + c);
      s.style.width = x + 'px';
      h.style[c === 'in' ? 'left' : 'right'] = Math.max(0, Math.min(w - 14, x - 7)) + 'px';
    }
  }
  tl.size0 = size0;
  function ruler() {
    const r = q('.ruler');
    if (!r || !tl.L) return;
    const s = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * tl.zoom >= 64) || 1800,
      out = [];
    for (let x = 0; x <= tl.L.duration + 200 / tl.zoom && out.length < 3000; x += s) {
      const m = el('span', '', clock(x).replace(/\.0$/, ''));
      m.style.left = x * tl.zoom + 'px';
      out.push(m);
    }
    r.replaceChildren(...out);
  }
  function block(o) {
    const b = el('button', `block ${o.type || (fixed(o) ? 'scene' : 'clip')}${tl.more.has(o.id) ? ' on' : ''}`);
    b.append(el('i', 'vf'));
    b.dataset.id = o.id;
    if (o.fade) b.append(el('i', 'fade'));
    b.append(
      el(
        'span',
        '',
        fixed(o)
          ? o.title
          : o.text ||
              (o.type === 'shape'
                ? SHAPES[o.shape]
                : o.type === 'music'
                  ? o.about || o.file.split('/').pop()
                  : o.type && !o.src
                    ? KINDS[o.type]
                    : o.src),
      ),
    );
    if (o.type === 'voice' && !o.file) b.classList.add('todo');
    if (heard(o))
      for (const c of ['in', 'out']) {
        const h = el('i', 'fader ' + c);
        h.title = c === 'in' ? 'Drag to fade in' : 'Drag to fade out';
        h.onpointerdown = e => tl.dragFade(e, o, b, c);
        b.append(el('i', 'slope ' + c), h);
      }
    if (o.part) b.classList.add('part');
    b.title = o.type === 'voice' && !o.file ? 'No voice yet' : o.part ? 'May be unfinished' : '';
    b.onpointerdown = e => tl.drag(e, o, b);
    b.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        choose(o.id);
        if (fixed(o)) seek(o.start + 0.01);
      } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        if (!tl.more.has(o.id)) choose(o.id);
        itemMenu(b);
      }
    };
    return b;
  }
  const { art, strips, waves } = share(drawWaves(tl));

  // Sticks to the cursor, markers and the edges of other things; hold Alt for the opposite of the Snap button
  function snap(edges, skip, v) {
    if (v.altKey === tl.snap) return 0;
    const l = [
      0,
      tl.t,
      tl.L.duration,
      ...tl.marks0().map(m => m.at),
      ...tl.L.clips
        .concat(tl.L.over, pieces)
        .filter(x => !skip.has(x.id))
        .flatMap(x => [x.start, x.end]),
    ];
    let best = null;
    for (const e of edges)
      for (const x of l) {
        const d = x - e;
        if (Math.abs(d) * tl.zoom < 8 && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d, x };
      }
    const g = q('.snapline');
    if (g) {
      g.hidden = !best;
      if (best) g.style.left = best.x * tl.zoom + 'px';
    }
    return best?.d || 0;
  }
  const show = (o, s) => {
    const n = nodes.get(o.id);
    if (!n?.v?.duration) return;
    for (const x of nodes.values()) if (!x.sound && x !== n) x.e.hidden = true;
    n.e.hidden = false;
    n.e.style.opacity = 1;
    n.v.currentTime = s;
  };
  function choose(id, jump, add) {
    if (add === true && id) {
      tl.more.has(id) ? tl.more.delete(id) : tl.more.add(id);
      tl.sel = tl.more.has(id) ? id : [...tl.more].at(-1) || null;
    } else {
      if (!id && add !== 'keep') tl.row = null;
      tl.sel = id || null;
      if (add !== 'keep') tl.more = new Set(tl.sel ? [tl.sel] : []);
    }
    const o = tl.sel && item(tl.sel);
    tl.row = o ? o.track || (o.type === 'said' ? 'voice' : 'main') : tl.row;
    if (jump && o) seek(o.start + 0.01);
    marks();
    if (tl.tab === 'text') lib();
    if (jump) q('.block.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  Object.assign(tl, { show, snapTo: snap, commands, icon, resizer });
  share(drags(tl));
  const { dots, itemMenu, place, rename, trackMenu } = share(menus(tl));

  const { props } = share(properties(tl));

  const { closeSource, lib } = share(mediaList(tl));

  function key(e) {
    if (!tl.V || !tl.L) return false;
    return tl.cmd.press(e);
  }
  return {
    root,
    place,
    async open() {
      if (tl.name !== A.P.name) {
        tl.name = A.P.name;
        tl.find = q('.libfind input').value = '';
        tl.more.clear();
        tl.solo.clear();
        tl.row = null;
        trail = [];
        waves.clear();
        strips.clear();
        for (const n of nodes.values()) {
          n.e.remove();
          n.e.pause?.();
        }
        nodes.clear();
        tracks.replaceChildren();
        q('.names>div').replaceChildren();
        tl.V = tl.L = null;
        tl.t = 0;
        tl.sel = null;
        tl.words = {};
        closeSource();
        note('');
      }
      await reload();
    },
    reload: () => {
      tl.words = {};
      return reload();
    },
    stop: () => {
      if (tl.playing && tl.L) stop();
    },
    // Where the cursor is, for what is added from other pages
    get time() {
      return tl.name === A.P?.name ? tl.t : 0;
    },
    get recording() {
      return !!tl.rec;
    },
    get waiting() {
      return waiting > 0;
    },
    // When all changes, and a voice-over that was just recorded, have arrived
    async settled() {
      await tl.saving;
      await line.catch(() => {});
    },
    key,
    get problems() {
      return tl.V?.problems || [];
    },
    get empty() {
      return !tl.L?.clips.length;
    },
    get busy() {
      return (
        tl.playing ||
        tl.dragging ||
        (!!document.activeElement?.closest('.props')?.contains(document.activeElement) &&
          /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) ||
        !!root.querySelector('.libbody textarea')
      );
    },
  };
}
