// Tracks: library, preview, timeline, transcript. For videos from footage, and for what lies over the scenes of a video with a script.
// A is what app.js shares. Every change goes through post('edit').
import { layout, at, clock, sizesOf } from '/engine/layout.mjs';
import { iconButton } from '/studio/ui.js';

import { preview } from '/studio/timeline-preview.js';
import { drawWaves } from '/studio/timeline-waves.js';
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
    said: 'Voice',
  };
  const SHAPES = { rect: 'Rectangle', circle: 'Circle', line: 'Line', arrow: 'Arrow' };
  root.innerHTML = `<aside class="lib"><div class="tabs"><button data-tab="media" aria-pressed="true">Media</button><button data-tab="text" aria-pressed="false">Transcript</button></div><div class="libfind" style="padding:0 10px 8px"><input type="search" placeholder="Search media" aria-label="Search media" style="width:100%"></div><div class="libbody"></div></aside>
   <div class="mid"><div class="screen"><div class="frame"></div><div class="edge"></div><p class="empty dim"></p></div><div class="source" hidden></div>
    <div class="row bar"><button class="play">Play</button><button class="undo">Undo</button><button class="redo">Redo</button><span class="time"></span><span class="grow"></span><label class="which">Preview <select><option value="wide">Wide</option><option value="tall">Vertical</option></select></label><label class="shape">Shape <select class="format"><option value="wide">Wide 16:9</option><option value="tall">Vertical 9:16</option><option value="both">Both</option></select></label></div><p class="note" role="status"></p></div>
   <aside class="props"></aside>
   <div class="strip"><div class="row tools"><button class="add">Add</button><button class="addtrack">Add track</button><button class="split">Split</button><button class="del">Delete</button><span class="moreat"></span><span class="grow"></span><button class="warn" hidden></button><label>Zoom <input class="zoom" type="range" min="4" max="200" step="1"></label></div><div class="board"><div class="names"><div></div></div><div class="scroll" tabindex="0" aria-label="Timeline"><div class="tracks"></div></div></div></div>`;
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
      if ((k !== 'music' && (!item(k) || n.sig !== sigOf(item(k)))) || (k === 'music' && n.sig !== A.P.music?.file)) {
        n.e.remove();
        n.a?.pause();
        n.e.pause?.();
        nodes.delete(k);
      }
    draw();
  }
  // One change after the other: quick changes, such as arrow keys on a slider, must not overtake each other
  let line = Promise.resolve();
  const edit = (...a) => (line = line.catch(() => {}).then(() => change(...a)));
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
        n = el('div', 'name' + (tall ? ' tallrow' : ''));
      d.dataset.lane = id;
      if (track) {
        d.dataset.track = track.id;
        n.dataset.track = track.id;
      }
      d.append(...items);
      tracks.append(d);
      const s = el('span', '', label);
      s.title = label;
      n.append(s);
      if (track && label) s.ondblclick = () => rename(track);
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
    if (!empty) for (const tr of tl.V.edit.tracks) if (tr.kind === 'visual') put(tr);
    if (S) {
      lane(
        'clips',
        tl.L.clips.map(c => block(c)),
        'Scenes',
        { fixed: true },
      );
      lane(
        'voice',
        pieces.map(p => block(p)),
        'Voice',
        { tall: true, flags: base('voice'), toggles: [SOUND] },
      );
    } else
      lane(
        'video',
        tl.L.clips.map(c => block(c)),
        'Video',
        { tall: true, flags: base('video'), toggles: [SOUND, LOCK] },
      );
    if (!empty) for (const tr of tl.V.edit.tracks) if (tr.kind === 'sound') put(tr);
    if (A.P.music?.file && tl.L.clips.length) {
      const b = el('button', 'block music');
      b.dataset.music = '1';
      b.append(el('span', '', A.P.music.about || 'Music'));
      b.title = 'Background music. Change it on the Music page.';
      b.onclick = () => A.view('music');
      lane('music', [b], 'Music', { fixed: true, flags: base('music'), toggles: [SOUND] });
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
  const span = b => (b.dataset.music ? { start: 0, end: tl.L.duration } : item(b.dataset.id)),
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
    }
  };
  tl.size0 = size0;
  function ruler() {
    const r = q('.ruler');
    if (!r || !tl.L) return;
    const s = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * tl.zoom >= 64) || 600,
      out = [];
    for (let x = 0; x <= tl.L.duration + 200 / tl.zoom && out.length < 3000; x += s) {
      const m = el('span', '', clock(x).replace('.0', ''));
      m.style.left = x * tl.zoom + 'px';
      out.push(m);
    }
    r.replaceChildren(...out);
  }
  function block(o) {
    const b = el('button', `block ${o.type || (fixed(o) ? 'scene' : 'clip')}${tl.more.has(o.id) ? ' on' : ''}`);
    b.dataset.id = o.id;
    if (o.fade) b.append(el('i', 'fade'));
    b.append(
      el(
        'span',
        '',
        fixed(o)
          ? o.title
          : o.text || (o.type === 'shape' ? SHAPES[o.shape] : o.type && !o.src ? KINDS[o.type] : o.src),
      ),
    );
    if (o.type === 'voice' && !o.file) b.classList.add('todo');
    if (o.part) b.classList.add('part');
    b.title = o.type === 'voice' && !o.file ? 'No voice yet' : o.part ? 'May be unfinished' : '';
    b.onpointerdown = e => drag(e, o, b);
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

  // Sticks to the cursor and to the edges of other things; hold Alt to move freely
  function snap(edges, skip, v) {
    if (v.altKey) return 0;
    const l = [
      0,
      tl.t,
      tl.L.duration,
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
  function drag(e, o, b) {
    if (e.button) return;
    e.preventDefault();
    b.focus({ preventScroll: true });
    if (tl.playing) stop();
    if (e.shiftKey || e.ctrlKey || e.metaKey) return choose(o.id, false, true);
    const r = b.getBoundingClientRect(),
      x0 = e.clientX,
      y0 = e.clientY,
      m = media(o.src),
      said = o.type === 'said',
      voice = o.type === 'voice',
      still = fixed(o) || !!trackOf(o.track)?.locked || (!o.type && base('video').locked),
      grab = e.pointerType === 'mouse' ? 8 : 16,
      edge = still || r.width < grab * 3 ? 0 : e.clientX - r.left < grab ? -1 : r.right - e.clientX < grab ? 1 : 0,
      sp = o.speed || 1,
      timed = !!o.src && m.kind !== 'image',
      max = timed ? m.duration : 1e5,
      len = o.end - o.start,
      low = o.type ? 0.3 : 0.1,
      group = !edge && tl.more.has(o.id) && tl.more.size > 1 ? chosen().filter(isOver) : [],
      skip = new Set([o.id, ...group.map(g => g.id)]);
    let moved = false,
      d = 0,
      to = null;
    b.setPointerCapture(e.pointerId);
    const under = v => {
      const l = document.elementsFromPoint(v.clientX, v.clientY).find(x => x.classList?.contains('lane')),
        k = l && trackOf(l.dataset.track);
      return k && k.id !== o.track && !k.locked && k.kind === trackOf(o.track)?.kind ? k : null;
    };
    b.onpointermove = v => {
      if (still) return;
      d = (v.clientX - x0) / tl.zoom;
      if (!moved && Math.hypot(v.clientX - x0, v.clientY - y0) < 4) return;
      moved = true;
      b.classList.add('drag');
      if (edge < 0) {
        d += snap([o.start + d], skip, v);
        d = o.type
          ? Math.max(said || voice ? 0 : timed ? -(o.in || 0) : -1e5, -o.start, Math.min(len - low, d))
          : Math.max(-o.in / sp, Math.min(len - 0.1, d));
        b.style.width = (len - d) * tl.zoom + 'px';
        b.style.left = (o.start + d) * tl.zoom + 'px';
        if (!o.type) show(o, o.in + d * sp);
      } else if (edge > 0) {
        d += snap([o.end + d], skip, v);
        d = o.type
          ? Math.max(low - len, Math.min(said || voice ? 0 : max - (o.in || 0) - len, d))
          : Math.max(0.1 - len, Math.min((max - o.out) / sp, d));
        b.style.width = (len + d) * tl.zoom + 'px';
        if (!o.type) show(o, o.out + d * sp);
      } else {
        if (said) d = Math.max(-o.pause, Math.min(5 - o.pause, d));
        else if (o.type) {
          const all = group.length ? group : [o];
          d += snap(
            all.flatMap(g => [g.start + d, g.end + d]),
            skip,
            v,
          );
          d = Math.max(d, -Math.min(...all.map(g => g.start)));
        }
        to = isOver(o) && !group.length ? under(v) : null;
        unmark();
        if (to) tracks.querySelector(`[data-track="${to.id}"]`)?.classList.add('over');
        for (const x of group.length ? tracks.querySelectorAll('.block.on') : [b])
          x.style.transform = `translate(${said || o.type ? d * tl.zoom : v.clientX - x0}px,${to ? v.clientY - y0 : 0}px)`;
      }
    };
    const end = () => {
      b.onpointermove = b.onpointerup = b.onpointercancel = null;
      unmark();
      const g = q('.snapline');
      if (g) g.hidden = true;
    };
    b.onpointercancel = () => {
      end();
      draw();
    };
    b.onpointerup = v => {
      end();
      if (!moved) {
        choose(o.id);
        return seek(Math.min(o.end - 0.02, o.start + (v.clientX - r.left) / tl.zoom));
      }
      if (!d && !to) return draw();
      const r3 = x => Math.round(x * 1000) / 1000;
      choose(o.id, false, tl.more.has(o.id) ? 'keep' : false);
      if (said)
        return say(
          o,
          edge < 0 ? { keep: [r3(d), r3(len)] } : edge > 0 ? { keep: [0, r3(len + d)] } : { pause: r3(o.pause + d) },
        );
      if (!o.type) {
        if (edge < 0) return go({ op: 'set', id: o.id, in: o.in + d * sp });
        if (edge > 0) return go({ op: 'set', id: o.id, out: o.out + d * sp });
        const mid = (o.start + o.end) / 2 + d,
          k = tl.L.clips.filter(c => c.id !== o.id && (c.start + c.end) / 2 < mid).length;
        return k === o.index ? draw() : go({ op: 'move', id: o.id, index: k });
      }
      if (edge && voice)
        return go({ op: 'trim', id: o.id, side: edge < 0 ? 'start' : 'end', time: edge < 0 ? o.start + d : o.end + d });
      if (edge < 0)
        return go({
          op: 'set',
          id: o.id,
          time: r3(o.start + d),
          dur: r3(len - d),
          ...(timed ? { in: r3((o.in || 0) + d) } : {}),
        });
      if (edge > 0) return go({ op: 'set', id: o.id, dur: r3(len + d) });
      go(
        (group.length ? group : [o]).map(g => ({
          op: 'set',
          id: g.id,
          time: Math.max(0, Math.min(tl.L.duration - 0.05, r3(g.start + d))),
          ...(to ? { track: to.id } : {}),
        })),
      );
    };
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
      tl.sel = id || null;
      if (add !== 'keep') tl.more = new Set(tl.sel ? [tl.sel] : []);
    }
    const o = tl.sel && item(tl.sel);
    if (jump && o) seek(o.start + 0.01);
    marks();
    if (tl.tab === 'text') lib();
    if (jump) q('.block.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const { copies, copy, dots, itemMenu, paste, place, remove, rename, split, trackMenu, unmark } = share(menus(tl));

  const { props } = share(properties(tl));

  const { closeSource, lib } = share(mediaList(tl));

  const chord = e => {
    const f = {
      KeyZ: () => undo(e.shiftKey),
      KeyY: () => undo(true),
      KeyC: copy,
      KeyX: () => {
        copy();
        remove();
      },
      KeyV: () => paste(),
      KeyD: copies,
      KeyA: () => {
        tl.more = new Set(tl.L.over.map(o => o.id).concat(scripted() ? [] : tl.L.clips.map(c => c.id)));
        tl.sel = [...tl.more][0] || null;
        marks();
      },
    }[e.code];
    if (!f || !tl.V || !tl.L || (e.code === 'KeyC' && !getSelection().isCollapsed)) return;
    e.preventDefault();
    f();
  };
  function key(e) {
    if (!tl.V || !tl.L) return;
    if (e.code === 'Space') {
      e.preventDefault();
      play();
    } else if (e.code === 'KeyS') {
      split();
    } else if (e.code === 'Delete' || e.code === 'Backspace') {
      e.preventDefault();
      remove();
    } else if (e.code === 'Escape') choose(null);
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      seek(tl.t + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30));
    }
  }
  return {
    root,
    place,
    async open() {
      if (tl.name !== A.P.name) {
        tl.name = A.P.name;
        tl.find = q('.libfind input').value = '';
        tl.more.clear();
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
    get recording() {
      return !!tl.rec;
    },
    key,
    chord,
    get problems() {
      return tl.V?.problems || [];
    },
    get empty() {
      return !tl.L?.clips.length;
    },
    get busy() {
      return (
        tl.playing ||
        (!!document.activeElement?.closest('.props')?.contains(document.activeElement) &&
          /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) ||
        !!root.querySelector('.libbody textarea')
      );
    },
  };
}
