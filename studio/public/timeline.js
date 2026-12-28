// Tracks: library, preview, timeline, transcript. For videos from footage, and for what lies over the scenes of a video with a script.
// A is what app.js shares. Every change goes through post('edit').
import {
  layout,
  at,
  box,
  inset,
  drawHtml,
  captionHtml,
  DRAWN,
  LINES,
  stacked,
  moveAt,
  blurBox,
  clock,
  SIZES,
  sizesOf,
  stripCount,
} from '/engine/layout.mjs';
import { ask, css, iconButton, icon, menu, point, whenUp, toast } from '/studio/ui.js';
import { handles } from '/studio/handles.js';
import { peaks } from '/studio/media.js';
import { startTake } from '/studio/take.js';
export function timeline(A) {
  const { $, el, api, post } = A,
    root = $('film'),
    url = x => `projects/${A.P.name}/${x}`,
    q = s => root.querySelector(s),
    scripted = () => A.P?.kind !== 'footage';
  let V = null,
    L = null,
    t = 0,
    sel = null,
    playing = false,
    zoom = +localStorage.zoom || 40,
    size = 'wide',
    tab = 'media',
    src = null,
    words = {},
    raf = 0,
    last = 0,
    rec = null,
    name = '',
    files = [],
    find = '';
  let more = new Set(),
    pieces = [],
    trail = [],
    back = [],
    clip = [];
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
    media = id => V.media[id] || {},
    item = id => L.clips.find(c => c.id === id) || L.over.find(o => o.id === id) || pieces.find(o => o.id === id),
    raw = id => V.edit.clips.concat(V.edit.over).find(o => o.id === id),
    trackOf = id => V.edit.tracks.find(t => t.id === id),
    base = k => V.edit.base[k] || {},
    isOver = o => o?.type && o.type !== 'said',
    short = s => (s.length > 60 ? s.slice(0, 58) + '…' : s);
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
    files = f.files;
    take(x);
  }
  function take(x) {
    if (x.project.name !== A.P?.name) return;
    V = x;
    L = layout(x.edit);
    A.took(x.project);
    pieces = scripted()
      ? L.clips.flatMap((c, i) =>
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
    if (!s.includes(size)) size = s[0];
    for (const k of more) if (!item(k)) more.delete(k);
    if (sel && !item(sel)) sel = [...more][0] || null;
    t = Math.min(t, L.duration);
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
    if (!A.P || !V) return;
    if (playing) stop();
    const n = A.P.name;
    try {
      const x = await post(url('edit'), { ops, version: V.edit.version });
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
          more = new Set(ids);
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
        sel = null;
        more.clear();
        await reload();
      }
    }
  }
  async function undo(again) {
    if (playing) stop();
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
  // ---- preview: the small copies, placed exactly as in the finished video. Scenes are drawn by their own page in a closed frame.
  const nodes = new Map(),
    sigOf = o => (o.src === 'scene' ? [o.id, A.P.version].join('|') : [o.src, o.type, o.file, o.text].join('|'));
  let stage = null,
    open = -1,
    busy = false,
    ready = false,
    wantT = null,
    stageLook = '';
  const waits = new Map();
  let asked = 0;
  addEventListener('message', e => {
    if (!stage || e.source !== stage.contentWindow || e.data?.studio !== 1) return;
    if (e.data.ready) {
      ready = true;
      open = -1;
      if (V && A.P) paint();
    } else {
      waits.get(e.data.id)?.(e.data);
      waits.delete(e.data.id);
    }
  });
  async function drawn(i, s) {
    if (!ready) return;
    wantT = [i, s];
    if (busy) return;
    if (open === i) {
      stage.contentWindow.postMessage({ do: 'draw', t: s }, '*');
      return;
    }
    busy = true;
    const id = ++asked;
    const r = await new Promise(ok => {
      waits.set(id, ok);
      stage.contentWindow.postMessage({ id, do: 'scene', n: i, timings: A.P.scenes, t: s }, '*');
    });
    busy = false;
    open = r.ok ? i : -1;
    if (!r.ok) {
      note(r.error, true);
      return;
    }
    if (wantT[0] !== i || wantT[1] !== s) drawn(...wantT);
  }
  async function theStage() {
    if (!scripted()) {
      stage?.remove();
      stage = null;
      stageLook = '';
      return;
    }
    const k = A.P.name + A.P.look + (A.P.options?.style || '');
    if (stage && stageLook === k) return;
    stage?.remove();
    ready = false;
    busy = false;
    open = -1;
    stageLook = k;
    stage = el('iframe');
    stage.title = 'Video preview';
    stage.setAttribute('sandbox', 'allow-scripts');
    frame.prepend(stage);
    const { url: u } = await post(url('preview'));
    if (stage) stage.src = u + '&guide=0&v=' + encodeURIComponent(k);
  }
  function node(o) {
    let n = nodes.get(o.id);
    if (n) return n;
    const m = media(o.src);
    n = { sig: sigOf(o) };
    if (o.src === 'scene') {
      n.e = new Audio(`/api/${url('scenes/' + (o.index + 1) + '/voice')}?${encodeURIComponent(A.P.version)}`);
      n.e.preload = 'auto';
      n.sound = true;
    } else if (DRAWN.includes(o.type) || o.type === 'captions' || o.type === 'blur') {
      n.e = el('div', 'layer');
    } else if (o.type === 'voice' || o.type === 'sound' || m.kind === 'audio') {
      n.e = new Audio(
        o.file ? `/videos/${A.P.name}/${o.file}` : file(o.src, m.kind === 'video' ? 'proxy.mp4' : 'proxy.m4a'),
      );
      n.sound = true;
    } else {
      n.e = el('div', 'layer');
      n.v = m.kind === 'image' ? el('img') : el('video');
      n.v.src = file(o.src, m.kind === 'image' ? 'proxy.jpg' : 'proxy.mp4');
      if (m.kind !== 'image') {
        n.v.preload = 'auto';
        n.v.playsInline = true;
      }
      if (!o.type) {
        n.b = el('canvas', 'blur');
        n.b.width = 64;
        n.b.height = 64;
        n.e.append(n.b);
      }
      n.e.append(n.v);
    }
    if (!n.sound) frame.append(n.e);
    nodes.set(o.id, n);
    return n;
  }
  const put = (e, b) =>
    Object.assign(e.style, { left: b.left + 'px', top: b.top + 'px', width: b.w + 'px', height: b.h + 'px' });
  const sync = (v, want, rate, vol, run, off) => {
    v.volume = Math.max(0, Math.min(1, 10 ** (vol / 20)));
    v.muted = vol <= -60 || !!rec || !!off;
    if (v.error) return;
    if (v.playbackRate !== rate) v.playbackRate = Math.max(0.25, Math.min(8, rate));
    if (run) {
      if (v.seeking) return;
      if (Math.abs(v.currentTime - want) > 0.25 && !v.ended) v.currentTime = want;
      if (v.paused && !v.ended) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.02) v.currentTime = want;
    }
  };
  function paint() {
    const S = SIZES[size],
      live = new Set();
    if (!L.clips.length) return;
    const now = Math.min(t, L.duration - 0.01),
      use = (o, z) => {
        const n = node(o);
        live.add(o.id);
        if (!n.sound) {
          n.e.hidden = false;
          n.e.style.zIndex = z;
        }
        return n;
      };
    L.clips.forEach((c, i) => {
      if (now >= c.end || now < c.start - 1.5) return;
      const n = use(c, i + 1),
        on = now >= c.start;
      if (c.src === 'scene') {
        if (on) drawn(i, now - c.start);
        return sync(n.e, Math.max(0, now - c.start), 1, 0, playing && on, base('voice').muted);
      }
      const m = media(c.src),
        s = c.in + Math.max(0, now - c.start) * (c.speed || 1),
        p = c.fade && now < c.start + c.fade ? (now - c.start) / c.fade : 1,
        nx = L.clips[i + 1],
        out = nx?.fade && now > nx.start ? 1 - (now - nx.start) / nx.fade : 1;
      n.e.style.opacity = on ? p : 0;
      put(n.v, box(c, m, S));
      n.v.style.transform =
        m.kind === 'image' && c.motion && c.motion !== 'none'
          ? `scale(${c.motion === 'in' ? 1 + (0.12 * (now - c.start)) / c.length : 1.12 - (0.12 * (now - c.start)) / c.length})`
          : '';
      if (m.kind !== 'image')
        sync(
          n.v,
          s,
          c.speed || 1,
          Math.max(-60, (c.volume ?? 0) + 20 * Math.log10(Math.max(0.001, on ? p * out : 0.001))),
          playing && on,
          base('video').muted,
        );
      n.b.hidden = c.fit !== 'blur';
      if (c.fit === 'blur')
        try {
          const w = n.v.videoWidth || n.v.naturalWidth,
            h = n.v.videoHeight || n.v.naturalHeight,
            k = Math.max(S[0] / w, S[1] / h),
            cw = S[0] / k,
            ch = S[1] / k;
          n.b.getContext('2d').drawImage(n.v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 64, 64);
        } catch {}
    });
    for (const o of L.over)
      if (['voice', 'sound'].includes(o.type) && !o.hidden && now >= o.start && now < o.end) {
        const n = use(o);
        if (o.type !== 'voice' || o.file) sync(n.e, (o.in || 0) + now - o.start, 1, o.volume || 0, playing, o.muted);
      }
    stacked(L.over).forEach((o, i) => {
      if (now < o.start || now >= o.end) return;
      const n = use(o, 100 + i),
        k = now - o.start,
        mv = playing ? moveAt(o, k, S) : { opacity: 1, x: 0, y: 0 };
      if (o.type === 'blur') {
        const b = blurBox(o, S);
        put(n.e, b);
        n.e.style.backdropFilter = `blur(${b.blur}px)`;
        return;
      }
      n.e.style.opacity = mv.opacity;
      n.e.style.transform = mv.x || mv.y ? `translate(${mv.x}px,${mv.y}px)` : '';
      if (o.type !== 'picture') {
        const row = o.type === 'captions' && V.captions?.find(r => now >= r.a && now < r.b),
          h = o.type === 'captions' ? (row ? captionHtml(o, row.t, size) : '') : drawHtml(o, size);
        if (n.h !== h) n.e.innerHTML = n.h = h;
        return;
      }
      const m = media(o.src),
        b = inset(o, m, S);
      put(n.v, b.cover ? box({}, m, S) : b);
      n.v.style.transform = o.rotate ? `rotate(${o.rotate}deg)` : '';
      n.v.style.opacity = o.opacity ?? 1;
      if (m.kind !== 'image') sync(n.v, (o.in || 0) + k, 1, o.volume ?? -60, playing, o.muted);
    });
    if (A.P.music?.file) {
      let n = nodes.get('music');
      if (!n) {
        n = { sig: A.P.music.file, sound: true, e: new Audio(`/videos/${A.P.name}/${A.P.music.file}`) };
        nodes.set('music', n);
      }
      live.add('music');
      const d = n.e.duration;
      if (d > 0) sync(n.e, now % d, 1, (A.P.music.level ?? -14) - 4, playing, base('music').muted);
    }
    for (const [id, n] of nodes)
      if (!live.has(id)) {
        if (n.sound) n.e.pause();
        else {
          n.e.hidden = true;
          n.v?.pause?.();
        }
      }
    grips.show();
  }
  let shown = { k: 1, x: 0, y: 0 };
  const grips = handles({
    screen,
    view: () => shown,
    size: () => size,
    item: () => {
      const o = sel && more.size < 2 && item(sel);
      return o && isOver(o) && !o.hidden && t >= o.start - 0.001 && t < o.end && !trackOf(o.track)?.locked ? o : null;
    },
    nodeOf: o => nodes.get(o.id),
    media,
    playing: () => playing || !L?.clips.length,
    seen: () => stacked(L.over).filter(o => t >= o.start && t < o.end && !trackOf(o.track)?.locked),
    choose: id => choose(id),
    live(o, v) {
      const x = raw(o.id);
      if (!x) return;
      Object.assign(x, v);
      L = layout(V.edit);
      paint();
    },
    save(o, v) {
      if (v) go({ op: 'set', id: o.id, ...v });
      else reload();
    },
  });
  function fit() {
    const [w, h] = SIZES[size],
      k = Math.min(screen.clientWidth / w, screen.clientHeight / h),
      x = (screen.clientWidth - w * k) / 2,
      y = (screen.clientHeight - h * k) / 2;
    Object.assign(frame.style, {
      width: w + 'px',
      height: h + 'px',
      transform: `scale(${k})`,
      left: x + 'px',
      top: y + 'px',
    });
    Object.assign(q('.edge').style, { left: x + 'px', top: y + 'px', width: w * k + 'px', height: h * k + 'px' });
    shown = { k, x, y };
    grips.show();
  }
  new ResizeObserver(() => {
    fit();
    ruler();
    art();
  }).observe(screen);
  new ResizeObserver(() => {
    if (V && A.P) {
      size0();
      ruler();
      art();
    }
  }).observe(scroll);
  // The clock stands still while a sound or video is still finding its place, but never for long
  let held = 0;
  const waiting = () =>
    [...nodes.values()].some(n => {
      const v = n.sound ? n.e : n.v;
      return v instanceof HTMLMediaElement && !v.error && !v.paused && (v.seeking || v.readyState < 3);
    });
  function step(ts) {
    if (!playing) return;
    const d = Math.max(0, Math.min(0.25, (ts - last) / 1000));
    last = ts;
    if (!rec && held < 1.5 && waiting()) {
      held += d;
      paint();
      raf = requestAnimationFrame(step);
      return;
    }
    held = waiting() ? held : 0;
    t += d;
    if (t >= L.duration) {
      t = L.duration;
      if (!rec) return stop();
      note('Recording. The video has ended here, and you are still recorded. Press Stop when you have finished.');
    }
    head();
    paint();
    raf = requestAnimationFrame(step);
  }
  function play() {
    if (playing) return stop();
    if (!L?.clips.length) return;
    closeSource();
    if (t >= L.duration - 0.05) t = 0;
    playing = true;
    q('.play').textContent = 'Pause';
    held = 0;
    last = performance.now();
    paint();
    raf = requestAnimationFrame(step);
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
    q('.play').textContent = 'Play';
    for (const n of nodes.values()) {
      n.v?.pause?.();
      n.e.pause?.();
    }
    if (rec) finish();
    if (V) {
      head();
      paint();
    }
  }
  function seek(x, keep) {
    t = Math.max(0, Math.min(L.duration, x));
    if (!keep) closeSource();
    head(true);
    paint();
  }
  function head(follow) {
    dels();
    q('.time').textContent = `${clock(t)} of ${clock(L.duration)}`;
    const h = q('.head');
    if (!h) return;
    h.style.left = t * zoom + 'px';
    if (follow || playing) {
      const x = t * zoom,
        a = scroll.scrollLeft,
        w = scroll.clientWidth;
      if (x < a || x > a + w - 30) scroll.scrollLeft = Math.max(0, x - w * 0.2);
    }
    if (tab === 'text') spoken();
  }
  // ---- timeline
  function draw() {
    const S = scripted();
    q('.undo').disabled = !V.undo && !trail.some(Array.isArray);
    q('.redo').disabled = !V.redo;
    q('.format').value = V.edit.format;
    q('.which').hidden = S || V.edit.format !== 'both';
    q('.shape').hidden = S;
    q('.which select').value = size;
    q('.zoom').value = zoom;
    q('[data-tab=text]').hidden = S;
    if (S && tab === 'text') tab = 'media';
    for (const b of ['.add', '.addtrack']) q(b).disabled = !L.clips.length;
    const empty = !L.clips.length;
    frame.hidden = q('.edge').hidden = empty;
    q('.empty').textContent = empty
      ? S
        ? 'The script has no scenes yet.'
        : Object.keys(V.media).length
          ? 'Choose footage on the left and add it to the video.'
          : 'Add footage on the left. Then arrange it here, or ask the assistant to make a first cut.'
      : '';
    const w = q('.warn');
    w.hidden = empty || !V.problems.length;
    w.textContent = `${V.problems.length} to look at`;
    w.onclick = () => note(V.problems.join('\n'));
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
        for (const o of L.over.filter(o => o.track === tr.id)) {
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
    if (!empty) for (const tr of V.edit.tracks) if (tr.kind === 'visual') put(tr);
    if (S) {
      lane(
        'clips',
        L.clips.map(c => block(c)),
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
        L.clips.map(c => block(c)),
        'Video',
        { tall: true, flags: base('video'), toggles: [SOUND, LOCK] },
      );
    if (!empty) for (const tr of V.edit.tracks) if (tr.kind === 'sound') put(tr);
    if (A.P.music?.file && L.clips.length) {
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
  const span = b => (b.dataset.music ? { start: 0, end: L.duration } : item(b.dataset.id)),
    chosen = () => [...more].map(item).filter(Boolean),
    fixed = o => o.src === 'scene',
    within = o => o && t > o.start + 0.05 && t < o.end - 0.05,
    dels = () => {
      const l = chosen();
      q('.del').disabled = !l.some(o => !fixed(o));
      q('.split').disabled = !splittable().length;
      dots.disabled = !l.length;
    };
  // What Split works on: what is chosen under the cursor, otherwise the clip there
  const splittable = () => {
    const l = chosen().filter(o => within(o) && !fixed(o) && o.type !== 'said');
    if (l.length || scripted()) return l;
    const c = at(L, t)?.clip;
    return within(c) ? [c] : [];
  };
  const marks = () => {
    for (const b of tracks.querySelectorAll('.block')) b.classList.toggle('on', more.has(b.dataset.id));
    dels();
    props();
    grips.show();
  };
  const size0 = () => {
    tracks.style.width = Math.max(L.duration * zoom + 200, scroll.clientWidth) + 'px';
    for (const b of tracks.querySelectorAll('.block')) {
      const o = span(b);
      b.style.left = o.start * zoom + 'px';
      b.style.width = Math.max(3, (o.end - o.start) * zoom - 1) + 'px';
    }
  };
  function ruler() {
    const r = q('.ruler');
    if (!r || !L) return;
    const s = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * zoom >= 64) || 600,
      out = [];
    for (let x = 0; x <= L.duration + 200 / zoom && out.length < 3000; x += s) {
      const m = el('span', '', clock(x).replace('.0', ''));
      m.style.left = x * zoom + 'px';
      out.push(m);
    }
    r.replaceChildren(...out);
  }
  function block(o) {
    const b = el('button', `block ${o.type || (fixed(o) ? 'scene' : 'clip')}${more.has(o.id) ? ' on' : ''}`),
      m = media(o.src);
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
        if (!more.has(o.id)) choose(o.id);
        itemMenu(b);
      }
    };
    return b;
  }
  // ---- sound waves and small pictures, drawn only where the timeline is visible
  const waves = new Map(),
    strips = new Map();
  let later = 0;
  const soon = () => {
    cancelAnimationFrame(later);
    later = requestAnimationFrame(art);
  };
  const waveOf = k => {
    const id = A.P.name + '|' + k + (k.startsWith('scene:') ? '|' + A.P.version : '');
    if (!waves.has(id)) {
      waves.set(id, null);
      peaks(A.P.name, k).then(
        b => {
          waves.set(id, b);
          soon();
        },
        () => {},
      );
      if (waves.size > 400) waves.delete(waves.keys().next().value);
    }
    return waves.get(id);
  };
  const stripOf = (id, m) => {
    const k = A.P.name + '|' + id;
    if (!strips.has(k)) {
      const i = new Image();
      i.onload = soon;
      strips.set(k, i);
      i.src = m.kind === 'image' ? file(id, 'thumb.jpg') : `/api/${url('strip')}?id=${encodeURIComponent(id)}`;
    }
    const i = strips.get(k);
    return i.complete && i.naturalWidth ? i : null;
  };
  function art() {
    if (!L || !A.P || root.hidden || name !== A.P.name) return;
    const a = scroll.scrollLeft - 300,
      z = scroll.scrollLeft + scroll.clientWidth + 300,
      ink = css('--ink'),
      dpr = devicePixelRatio || 1;
    for (const b of tracks.querySelectorAll('.block')) {
      const music = !!b.dataset.music,
        o = span(b);
      if (!o || (!music && (fixed(o) || (o.type && !['picture', 'voice', 'sound', 'said'].includes(o.type))))) continue;
      const x0 = o.start * zoom,
        w = (o.end - o.start) * zoom - 1,
        from = Math.max(0, a - x0),
        to = Math.min(w, z - x0);
      let cv = b.querySelector('canvas');
      if (to - from < 2) {
        cv?.remove();
        continue;
      }
      if (!cv) {
        cv = el('canvas');
        b.prepend(cv);
      }
      const W = to - from,
        H = b.clientHeight || 36;
      cv.style.left = from + 'px';
      cv.style.width = W + 'px';
      cv.width = W * dpr;
      cv.height = H * dpr;
      const g = cv.getContext('2d');
      g.scale(dpr, dpr);
      const m = media(o.src),
        sp = o.speed || 1,
        start = o.type === 'said' ? o.start - L.clips[o.index].start : o.in || 0,
        sounds =
          music ||
          o.type === 'said' ||
          o.type === 'voice' ||
          o.type === 'sound' ||
          m.kind === 'audio' ||
          (m.audio && !(o.type === 'picture' && (o.volume ?? -60) <= -60)),
        pic =
          !music &&
          !['voice', 'sound', 'said'].includes(o.type) &&
          m.ready &&
          (m.kind === 'video' || m.kind === 'image'),
        h = pic ? (sounds ? Math.round(H * 0.62) : H) : 0;
      if (pic) {
        const im = stripOf(o.src, m);
        if (im) {
          const tw = (h * 16) / 9,
            k = stripCount(m.duration || 1);
          for (let x = Math.floor(from / tw) * tw; x < to; x += tw) {
            if (m.kind === 'image') {
              const s = Math.min(im.naturalWidth / 16, im.naturalHeight / 9),
                iw = s * 16,
                ih = s * 9;
              g.drawImage(im, (im.naturalWidth - iw) / 2, (im.naturalHeight - ih) / 2, iw, ih, x - from, 0, tw - 1, h);
            } else {
              const s = start + ((x + tw / 2) / zoom) * sp;
              g.drawImage(
                im,
                Math.max(0, Math.min(k - 1, Math.floor((s / m.duration) * k))) * 128,
                0,
                128,
                72,
                x - from,
                0,
                tw - 1,
                h,
              );
            }
          }
        }
      }
      if (sounds && !(o.type === 'voice' && !o.file)) {
        const p = waveOf(
          music
            ? 'file:' + A.P.music.file
            : o.type === 'said'
              ? 'scene:' + (o.index + 1)
              : o.file
                ? 'file:' + o.file
                : 'media:' + o.src,
        );
        if (p?.length) {
          const hh = H - h,
            mid = h + hh / 2,
            gain = (
              music
                ? base('music').muted
                : o.type === 'said'
                  ? base('voice').muted
                  : o.type
                    ? o.muted
                    : base('video').muted
            )
              ? 0.25
              : 0.8;
          g.fillStyle = ink;
          g.globalAlpha = gain;
          for (let x = 0; x < W; x++) {
            const s0 = (start + ((x + from) / zoom) * sp) * 40,
              s1 = (start + ((x + from + 1) / zoom) * sp) * 40;
            let v = 0;
            for (let k = Math.floor(s0), e = Math.max(k + 1, Math.floor(s1)); k < e; k++)
              v = Math.max(v, p[music ? k % p.length : k] || 0);
            const y = Math.max(0.5, (v / 255) * (hh / 2 - 2));
            g.fillRect(x, mid - y, 1, y * 2);
          }
        }
      }
    }
  }
  scroll.onscroll = () => {
    q('.names>div').style.transform = `translateY(${-scroll.scrollTop}px)`;
    soon();
  };
  addEventListener('look', () => soon());
  // Sticks to the cursor and to the edges of other things; hold Alt to move freely
  function snap(edges, skip, v) {
    if (v.altKey) return 0;
    const l = [
      0,
      t,
      L.duration,
      ...L.clips
        .concat(L.over, pieces)
        .filter(x => !skip.has(x.id))
        .flatMap(x => [x.start, x.end]),
    ];
    let best = null;
    for (const e of edges)
      for (const x of l) {
        const d = x - e;
        if (Math.abs(d) * zoom < 8 && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d, x };
      }
    const g = q('.snapline');
    if (g) {
      g.hidden = !best;
      if (best) g.style.left = best.x * zoom + 'px';
    }
    return best?.d || 0;
  }
  function drag(e, o, b) {
    if (e.button) return;
    e.preventDefault();
    b.focus({ preventScroll: true });
    if (playing) stop();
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
      group = !edge && more.has(o.id) && more.size > 1 ? chosen().filter(isOver) : [],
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
      d = (v.clientX - x0) / zoom;
      if (!moved && Math.hypot(v.clientX - x0, v.clientY - y0) < 4) return;
      moved = true;
      b.classList.add('drag');
      if (edge < 0) {
        d += snap([o.start + d], skip, v);
        d = o.type
          ? Math.max(said || voice ? 0 : timed ? -(o.in || 0) : -1e5, -o.start, Math.min(len - low, d))
          : Math.max(-o.in / sp, Math.min(len - 0.1, d));
        b.style.width = (len - d) * zoom + 'px';
        b.style.left = (o.start + d) * zoom + 'px';
        if (!o.type) show(o, o.in + d * sp);
      } else if (edge > 0) {
        d += snap([o.end + d], skip, v);
        d = o.type
          ? Math.max(low - len, Math.min(said || voice ? 0 : max - (o.in || 0) - len, d))
          : Math.max(0.1 - len, Math.min((max - o.out) / sp, d));
        b.style.width = (len + d) * zoom + 'px';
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
          x.style.transform = `translate(${said || o.type ? d * zoom : v.clientX - x0}px,${to ? v.clientY - y0 : 0}px)`;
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
        return seek(Math.min(o.end - 0.02, o.start + (v.clientX - r.left) / zoom));
      }
      if (!d && !to) return draw();
      const r3 = x => Math.round(x * 1000) / 1000;
      choose(o.id, false, more.has(o.id) ? 'keep' : false);
      if (said)
        return say(
          o,
          edge < 0 ? { keep: [r3(d), r3(len)] } : edge > 0 ? { keep: [0, r3(len + d)] } : { pause: r3(o.pause + d) },
        );
      if (!o.type) {
        if (edge < 0) return go({ op: 'set', id: o.id, in: o.in + d * sp });
        if (edge > 0) return go({ op: 'set', id: o.id, out: o.out + d * sp });
        const mid = (o.start + o.end) / 2 + d,
          k = L.clips.filter(c => c.id !== o.id && (c.start + c.end) / 2 < mid).length;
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
          time: Math.max(0, Math.min(L.duration - 0.05, r3(g.start + d))),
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
      more.has(id) ? more.delete(id) : more.add(id);
      sel = more.has(id) ? id : [...more].at(-1) || null;
    } else {
      sel = id || null;
      if (add !== 'keep') more = new Set(sel ? [sel] : []);
    }
    const o = sel && item(sel);
    if (jump && o) seek(o.start + 0.01);
    marks();
    if (tab === 'text') lib();
    if (jump) q('.block.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  // ---- what can be done with the chosen things: buttons, keys and the menus all come here
  const timeAt = e =>
    Math.max(0, Math.min(L.duration - 0.05, (e.clientX - tracks.getBoundingClientRect().left) / zoom));
  async function remove() {
    const l = chosen(),
      said = l.filter(o => o.type === 'said'),
      rest = l.filter(o => o.type !== 'said' && !fixed(o));
    if (!said.length && !rest.length) return l.length && note('The scenes follow the script. Change them there.');
    if (
      rest.length &&
      !(await go(
        rest
          .sort((a, b) => !a.type - !b.type)
          .filter(o => !isOver(o) || !rest.some(c => c.id === o.clip))
          .map(o => ({ op: 'remove', id: o.id })),
      ))
    )
      return;
    if (said.length && !(await say(said))) return;
    toast(l.length > 1 ? `${l.length} things deleted. Undo brings them back.` : 'Deleted. Undo brings it back.');
  }
  const copy = () => {
    const l = chosen().filter(o => !fixed(o) && o.type !== 'said');
    if (!l.length) return;
    const from = Math.min(...l.map(o => o.start));
    clip = l.map(o => ({ item: structuredClone(raw(o.id)), at: o.start - from, clip: !o.type }));
    note(clip.length > 1 ? `${clip.length} things copied.` : 'Copied.');
  };
  const paste = (time = t, track) => {
    if (!clip.length) return;
    const c = at(L, time)?.clip;
    return go(
      clip.map(x =>
        x.clip
          ? { op: 'paste', item: x.item, ...(c ? { after: c.id } : {}) }
          : {
              op: 'paste',
              item: x.item,
              time: Math.min(L.duration - 0.05, time + x.at),
              ...(track && clip.length === 1 ? { track } : {}),
            },
      ),
      true,
    );
  };
  const copies = () => {
      const l = chosen().filter(o => !fixed(o) && o.type !== 'said' && !o.whole);
      if (l.length)
        return go(
          l.map(o => ({ op: 'duplicate', id: o.id })),
          true,
        );
    },
    split = () => {
      const l = splittable();
      if (l.length) return go(l.map(o => ({ op: 'split', id: o.id, time: t })));
    },
    trim = async side => {
      const l = chosen().filter(o => within(o) && !fixed(o)),
        v = l.filter(o => o.type === 'said'),
        x = l.filter(o => o.type !== 'said');
      if (x.length) await go(x.map(o => ({ op: 'trim', id: o.id, side, time: t })));
      for (const o of v) await say(o, { keep: side === 'start' ? [t - o.start, o.end - o.start] : [0, t - o.start] });
    };
  const elsewhere = (at, l) => {
    const kind = trackOf(l[0].track)?.kind;
    menu(at, [
      ...V.edit.tracks
        .filter(x => x.kind === kind && !l.every(o => o.track === x.id))
        .map(x => ({ text: x.name, off: x.locked, run: () => go(l.map(o => ({ op: 'set', id: o.id, track: x.id }))) })),
      null,
      { text: 'New track', run: () => go(l.map(o => ({ op: 'set', id: o.id, track: 'new' }))) },
    ]);
  };
  function itemMenu(at) {
    const l = chosen(),
      o = l[0];
    if (!o) return;
    const one = l.length === 1;
    if (one && fixed(o))
      return menu(at, [
        { text: 'Record this scene', run: () => A.scene(o.index) },
        { text: 'Paste here', off: !clip.length, run: () => paste() },
      ]);
    const said = l.every(o => o.type === 'said'),
      over = l.filter(isOver),
      same = over.length === l.length && new Set(over.map(o => trackOf(o.track)?.kind)).size === 1;
    menu(at, [
      ...(said
        ? []
        : [
            {
              text: 'Cut',
              run: () => {
                copy();
                remove();
              },
            },
            { text: 'Copy', run: copy },
            { text: 'Paste here', off: !clip.length, run: () => paste() },
            { text: 'Duplicate', run: copies },
            null,
            { text: 'Split at the cursor', off: !splittable().length, run: split },
          ]),
      { text: 'Cut off before the cursor', off: !l.some(within), run: () => trim('start') },
      { text: 'Cut off after the cursor', off: !l.some(within), run: () => trim('end') },
      same && { text: 'Move to track', run: () => elsewhere(at, over) },
      one && said && { text: 'Record again', run: () => A.scene(o.index, o.line) },
      one && {
        text: 'Properties',
        run: () => {
          const p = q('.props');
          p.scrollIntoView({ block: 'nearest' });
          p.querySelector('textarea,input,button')?.focus();
        },
      },
      null,
      { text: said ? 'Delete recording' : 'Delete', danger: true, run: remove },
    ]);
  }
  async function rename(tr) {
    const v = await ask('', { title: 'Name of the track', input: 'Name', value: tr.name, yes: 'Save' });
    if (v) go({ op: 'track-set', id: tr.id, name: String(v) });
  }
  function trackMenu(at, tr) {
    const l = V.edit.tracks,
      i = l.indexOf(tr),
      same = l.filter(x => x.kind === tr.kind),
      k = same.indexOf(tr),
      n = L.over.filter(o => o.track === tr.id).length,
      set = x => () => go({ op: 'track-set', id: tr.id, ...x });
    menu(at, [
      { text: 'Rename', run: () => rename(tr) },
      { text: 'Move up', off: !k, run: () => go({ op: 'track-set', id: tr.id, index: l.indexOf(same[k - 1]) }) },
      {
        text: 'Move down',
        off: k === same.length - 1,
        run: () => go({ op: 'track-set', id: tr.id, index: l.indexOf(same[k + 1]) }),
      },
      { text: 'Add a track above', run: () => go({ op: 'track-add', kind: tr.kind, index: i }) },
      null,
      { text: tr.hidden ? 'Show' : 'Hide', run: set({ hidden: !tr.hidden }) },
      { text: tr.muted ? 'Turn the sound on' : 'Mute', run: set({ muted: !tr.muted }) },
      { text: tr.locked ? 'Unlock' : 'Lock', run: set({ locked: !tr.locked }) },
      {
        text: 'Choose everything on it',
        off: !n,
        run: () => {
          more = new Set(L.over.filter(o => o.track === tr.id).map(o => o.id));
          sel = [...more][0];
          marks();
        },
      },
      null,
      {
        text: 'Delete track',
        danger: true,
        off: tr.locked,
        run: async () => {
          if (await go({ op: 'track-remove', id: tr.id }))
            toast(
              n
                ? `Track deleted with ${n} thing${n === 1 ? '' : 's'} on it. Undo brings it back.`
                : 'Track deleted. Undo brings it back.',
            );
        },
      },
    ]);
  }
  const NEW = () => [
    ['Title', { op: 'title', text: 'Title', dur: 3 }],
    ['Text', { op: 'text', text: 'Text' }],
    ['Name plate', { op: 'lower', text: 'Name', sub: 'What this person does' }],
    ['Callout', { op: 'callout', text: 'Look here' }],
    null,
    ['Rectangle', { op: 'shape', shape: 'rect' }],
    ['Circle', { op: 'shape', shape: 'circle' }],
    ['Line', { op: 'shape', shape: 'line' }],
    ['Arrow', { op: 'shape', shape: 'arrow' }],
    null,
    ['Highlight an area', { op: 'highlight' }],
    ['Blur an area', { op: 'blur' }],
    ['Background color', { op: 'background' }],
    ['Captions', { op: 'captions' }],
    ...(scripted() ? [] : [null, ['Voice-over', { op: 'voice', text: 'What you want to say here.' }]]),
  ];
  const adder = (at, time = t, track) =>
    menu(
      at,
      NEW().map(
        x =>
          x && {
            text: x[0],
            off: x[1].op === 'captions' && V.edit.over.some(o => o.whole),
            run: () =>
              go(
                {
                  ...x[1],
                  ...(x[1].op === 'captions' ? {} : { time: Math.min(time, L.duration - 0.05) }),
                  ...(track && (track.kind === 'sound') === (x[1].op === 'voice') ? { track: track.id } : {}),
                },
                x[1].op === 'captions' ? 'stay' : true,
              ),
          },
      ),
    );
  const newTrackMenu = at =>
    menu(at, [
      { text: 'For pictures and text', run: () => go({ op: 'track-add', kind: 'visual' }) },
      { text: 'For sound', run: () => go({ op: 'track-add', kind: 'sound' }) },
    ]);
  const dots = iconButton('more', 'More for what is chosen', () => itemMenu(dots));
  q('.moreat').append(dots);
  q('.add').onclick = e => adder(e.currentTarget);
  q('.addtrack').onclick = e => newTrackMenu(e.currentTarget);
  scroll.oncontextmenu = e => {
    if (!L?.clips.length) return;
    e.preventDefault();
    if (playing) stop();
    const b = e.target.closest('.block'),
      p = point(e, scroll);
    if (b?.dataset.music)
      return whenUp(e, () =>
        menu(p, [
          { text: 'Change the music', run: () => A.view('music') },
          {
            text: 'Remove the music',
            danger: true,
            run: async () => {
              await A.act('music.use', { project: A.P.name, file: '' });
              await A.reload();
            },
          },
        ]),
      );
    const time = timeAt(e);
    if (b) {
      if (!more.has(b.dataset.id)) choose(b.dataset.id);
      if (!within(item(b.dataset.id))) seek(time);
      return whenUp(e, () => itemMenu(p));
    }
    seek(time);
    const tr = trackOf(e.target.closest('.lane')?.dataset.track);
    whenUp(e, () =>
      menu(p, [
        { text: 'Paste here', off: !clip.length || tr?.locked, run: () => paste(time, tr?.id) },
        { text: 'Add here', off: tr?.locked, run: () => adder(p, time, tr) },
        null,
        ...(tr ? [{ text: `Track "${tr.name}"`, run: () => trackMenu(p, tr) }] : []),
        { text: 'Add track', run: () => newTrackMenu(p) },
      ]),
    );
  };
  q('.names').oncontextmenu = e => {
    const tr = trackOf(e.target.closest('.name')?.dataset.track);
    if (!tr) return;
    e.preventDefault();
    whenUp(e, () => trackMenu(point(e), tr));
  };
  scroll.onpointerdown = e => {
    if (
      e.button ||
      e.target.closest('.block') ||
      !L.clips.length ||
      (e.offsetY > scroll.clientHeight && e.target === scroll)
    )
      return;
    const f = v => seek((v.clientX - tracks.getBoundingClientRect().left) / zoom);
    if (e.pointerType === 'touch' && !e.target.closest('.ruler')) {
      scroll.onclick = v => {
        scroll.onclick = null;
        f(v);
      };
      return;
    }
    f(e);
    scroll.setPointerCapture(e.pointerId);
    scroll.onpointermove = f;
    scroll.onpointerup = () => (scroll.onpointermove = null);
  };
  q('.zoom').oninput = e => {
    const mid = t * zoom - scroll.scrollLeft;
    zoom = +e.target.value;
    localStorage.zoom = zoom;
    size0();
    ruler();
    head();
    scroll.scrollLeft = t * zoom - mid;
    soon();
  };
  scroll.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = q('.zoom');
      z.value = zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
      z.dispatchEvent(new Event('input'));
    },
    { passive: false },
  );
  q('.play').onclick = play;
  q('.undo').onclick = () => undo();
  q('.redo').onclick = () => undo(true);
  q('.split').onclick = split;
  q('.del').onclick = remove;
  q('.format').onchange = e => go({ op: 'format', value: e.target.value });
  q('.which select').onchange = e => {
    size = e.target.value;
    draw();
  };
  // ---- putting media on a track: from the library, the Media page or the computer
  async function prepared(f) {
    const known = () =>
      Object.entries(V.media).find(([k, m]) => (f.id ? k === f.id : m.file === f.file) && m.ready)?.[0];
    if (known()) return known();
    note(`Preparing ${f.name || f.file}.`);
    await A.act('media.add', { project: A.P.name, file: f.file });
    A.job();
    for (let i = 0; i < 2400; i++) {
      await new Promise(r => setTimeout(r, 500));
      const n = A.P?.name;
      if (n !== name) throw Error('');
      await reload();
      if (known()) {
        note('');
        return known();
      }
      const j = await api('job?project=' + encodeURIComponent(n));
      if (j?.state === 'failed') throw Error(j.error);
    }
    throw Error('This takes too long.');
  }
  async function place(f, { time = t, lane = '', index, track } = {}) {
    if (!V || (!L.clips.length && (scripted() || f.kind === 'audio')))
      throw Error(scripted() ? 'Write the script first.' : 'Add a clip first.');
    if (lane === 'music' && f.kind === 'audio') {
      await A.act('music.use', { project: A.P.name, file: f.file });
      return A.reload();
    }
    const id = await prepared(f),
      over = scripted() || (lane && lane !== 'video'),
      tr = trackOf(track),
      on = tr && !tr.locked && (tr.kind === 'sound') === (f.kind === 'audio') ? { track } : {};
    return edit(
      f.kind === 'audio'
        ? { op: 'sound', src: id, time, ...on }
        : over
          ? { op: 'picture', src: id, time, ...on }
          : { op: 'add', src: id, ...(index !== undefined ? { index } : {}) },
      true,
    );
  }
  const takes = e => [...e.dataTransfer.types].some(x => x === 'text/x-media' || x === 'Files'),
    unmark = () => tracks.querySelectorAll('.over').forEach(l => l.classList.remove('over'));
  scroll.ondragover = e => {
    if (!takes(e)) return;
    e.preventDefault();
    unmark();
    const l = e.target.closest('.lane');
    l?.classList.add('over');
  };
  scroll.ondragleave = e => {
    if (!scroll.contains(e.relatedTarget)) unmark();
  };
  scroll.ondrop = async e => {
    if (!takes(e)) return;
    e.preventDefault();
    unmark();
    const time = Math.max(
        0,
        Math.min(Math.max(0, L.duration - 0.05), (e.clientX - tracks.getBoundingClientRect().left) / zoom),
      ),
      lane = e.target.closest('.lane')?.dataset.lane || '',
      track = e.target.closest('.lane')?.dataset.track,
      index = L.clips.filter(c => (c.start + c.end) / 2 < time).length,
      raw = e.dataTransfer.getData('text/x-media'),
      drops = [...e.dataTransfer.files],
      home = A.P.name;
    try {
      if (raw) await place(JSON.parse(raw), { time, lane, index, track });
      else
        for (const f of drops) {
          note(`Uploading ${f.name}.`);
          const r = await api(`projects/${home}/files/upload?name=${encodeURIComponent(f.name)}`, {
            method: 'POST',
            body: f,
          });
          if (A.P?.name === home && r.kind !== 'document')
            await place({ file: r.file, kind: r.kind, name: f.name }, { time, lane, index, track });
        }
    } catch (x) {
      if (x.message) note(x.message, true);
    }
  };
  // ---- properties
  const folds = new Set(['Place']),
    OVERTURN = new Set(['title', 'text', 'lower', 'callout', 'shape', 'highlight', 'picture']);
  function props() {
    const p = q('.props'),
      e = document.activeElement,
      k = p.contains(e) && p.dataset.of === (sel || '') && fieldOf(e),
      old = k !== false &&
        k && [e.value, e.type !== 'range' && e.selectionStart, e.type !== 'range' && e.selectionEnd, e.dataset.was];
    fill(p);
    p.dataset.of = sel || '';
    if (!old) return;
    const n = [...p.querySelectorAll(FIELDS)].find(x => fieldOf(x) === k);
    if (!n) return;
    n.focus({ preventScroll: true });
    // What is being typed is kept; it is saved when the field is left
    if (n.matches('textarea,input:not([type])')) {
      const saved = n.value;
      if (old[3] !== undefined && old[0] !== old[3] && old[0] !== saved) {
        n.value = old[0];
        n.addEventListener(
          'blur',
          () => {
            if (n.isConnected && n.value === old[0]) n.dispatchEvent(new Event('change'));
          },
          { once: true },
        );
      }
      try {
        n.setSelectionRange(old[1], old[2]);
      } catch {}
    }
  }
  const FIELDS = 'input,textarea,select,button,summary',
    fieldOf = e =>
      e.matches?.(FIELDS) &&
      (e.closest('.prop,summary')?.firstChild?.textContent || e.textContent || e.getAttribute('aria-label') || '') +
        e.tagName;
  q('.props').addEventListener('focusin', e => {
    if (e.target.matches('textarea,input')) e.target.dataset.was = e.target.value;
  });
  function fill(p) {
    const o = sel && item(sel);
    p.replaceChildren();
    if (more.size > 1) {
      const r = el('div', 'row');
      r.append(button('Duplicate', copies), button('Delete', remove, 'danger'));
      p.append(el('h3', '', `${more.size} things chosen`), el('p', 'dim', 'Drag one of them to move all.'), r);
      return;
    }
    if (!o) {
      p.append(
        el(
          'p',
          'dim hintonly',
          V && L.clips.length
            ? scripted()
              ? 'Choose something to change it, or press Add. A right-click shows what is possible. The scenes themselves follow the script.'
              : 'Choose something to change it, or press Add. A right-click shows what is possible.'
            : '',
        ),
      );
      return;
    }
    if (o.src === 'scene') {
      p.append(
        el('h3', '', o.title),
        el(
          'p',
          'dim',
          `${o.length.toFixed(1)} s, from ${clock(o.start)}. The script and your recording decide its length.`,
        ),
      );
      const r = el('div', 'row');
      r.append(button('Record this scene', () => A.scene(o.index)));
      p.append(r);
      return;
    }
    if (o.type === 'said') {
      const r = el('div', 'row'),
        r2 = el('div', 'row'),
        slide = (label, min, max, step, value, show, f) => {
          const l = el('label', 'prop', label),
            i = el('input'),
            n = el('output');
          i.type = 'range';
          Object.assign(i, { min, max, step });
          i.value = value;
          n.textContent = show(value);
          i.oninput = () => (n.textContent = show(+i.value));
          i.onchange = () => f(+i.value);
          l.append(i, n);
          p.append(l);
        };
      p.append(
        el('h3', '', 'Voice'),
        el('p', '', o.text),
        el(
          'p',
          'dim',
          `Scene ${o.index + 1}, sentence ${o.line + 1}, ${(o.end - o.start).toFixed(1)} s.${o.part ? ' It may be unfinished.' : ''} What comes after it in the scene moves along.`,
        ),
      );
      slide(
        'Pause before it',
        0,
        5,
        0.1,
        o.pause,
        v => v + ' s',
        v => say(o, { pause: v }),
      );
      slide(
        'Louder or quieter',
        -20,
        20,
        1,
        0,
        v => `${v > 0 ? '+' : ''}${v} dB`,
        v => v && say(o, { volume: v }),
      );
      r.append(
        button('Record again', () => A.scene(o.index, o.line)),
        button('Delete recording', remove, 'danger'),
      );
      p.append(r, r2);
      return;
    }
    const set = (k, v) => go({ op: 'set', id: o.id, [k]: v }),
      field = (label, node, out) => {
        const l = el('label', 'prop', label);
        l.append(node);
        if (out) l.append(out);
        p.append(l);
        return node;
      };
    const range = (label, k, min, max, st, dflt, show = v => v) => {
      const i = el('input'),
        n = el('output');
      i.type = 'range';
      Object.assign(i, { min, max, step: st });
      i.value = o[k] ?? dflt;
      const f = () => (n.textContent = show(+i.value));
      i.oninput = () => {
        f();
        const x = raw(o.id);
        if (x && !['speed', 'volume', 'fade', 'enterTime', 'leaveTime'].includes(k)) {
          x[k] = +i.value;
          L = layout(V.edit);
          paint();
        }
      };
      f();
      i.onchange = () => set(k, +i.value);
      return field(label, i, n);
    };
    const pick = (label, k, list, dflt) => {
        const s = el('select');
        for (const [v, n] of list) s.append(new Option(n, v));
        s.value = o[k] ?? dflt;
        s.onchange = () => set(k, s.value);
        return field(label, s);
      },
      db = v => (v <= -60 ? 'Off' : `${v > 0 ? '+' : ''}${v} dB`);
    const area = (label, k, rows) => {
        const a = el('textarea');
        a.rows = rows;
        a.value = o[k] || '';
        a.onchange = () => set(k, a.value);
        return field(label, a);
      },
      tick = (label, k) => {
        const i = el('input');
        i.type = 'checkbox';
        i.checked = !!o[k];
        i.onchange = () => set(k, i.checked);
        const l = el('label', 'prop tick');
        l.append(i, label);
        p.append(l);
      };
    p.append(el('h3', '', o.type ? (o.type === 'shape' ? SHAPES[o.shape] : KINDS[o.type]) : o.src));
    const m = media(o.src);
    if (!o.type) {
      p.append(
        el(
          'p',
          'dim',
          `${o.length.toFixed(1)} s${m.kind === 'image' ? '' : `, from ${clock(o.in)} to ${clock(o.out)} of ${clock(m.duration)}`}`,
        ),
      );
      if (m.kind !== 'image') range('Speed', 'speed', 0.25, 8, 0.05, 1, v => v + '×');
      if (m.audio) range('Volume', 'volume', -60, 20, 1, 0, db);
      if (o.index) range('Crossfade', 'fade', 0, 3, 0.1, 0, v => (v ? v + ' s' : 'None'));
      pick(
        'Shape',
        'fit',
        [
          ['fill', 'Fill the picture'],
          ['fit', 'Show everything'],
          ['blur', 'Show everything, blurred sides'],
        ],
        'fill',
      );
      range('Zoom', 'zoom', 1, 4, 0.05, 1, v => v + '×');
      range('Left or right', 'x', 0, 1, 0.01, 0.5, v => Math.round(v * 100) + '%');
      range('Up or down', 'y', 0, 1, 0.01, 0.5, v => Math.round(v * 100) + '%');
      if (m.kind === 'image')
        pick(
          'Movement',
          'motion',
          [
            ['none', 'None'],
            ['in', 'Slowly closer'],
            ['out', 'Slowly away'],
          ],
          'none',
        );
      else {
        tick('Stabilize', 'stabilize');
        if (o.stabilize) p.append(el('p', 'dim', 'You will see this in the finished video, not in the preview.'));
      }
    }
    if (isOver(o)) {
      const pct = v => Math.round(v * 100) + '%',
        T = o.type,
        has = (...k) => k.includes(T),
        words = has('title', 'text', 'lower', 'callout'),
        color = (label, k, dflt) => {
          const c = el('input');
          c.type = 'color';
          c.value = o[k] || dflt;
          c.onchange = () => set(k, c.value);
          return field(label, c);
        },
        maybe = (label, k, dflt) => {
          const i = el('input'),
            l = el('label', 'prop tick');
          i.type = 'checkbox';
          i.checked = !!o[k];
          i.onchange = () => set(k, i.checked ? dflt : null);
          l.append(i, label);
          p.append(l);
          if (o[k]) color(label + ': color', k, dflt);
        };
      if (words) area('Text', 'text', 2);
      if (has('title', 'lower')) area('Second line', 'sub', 2);
      if (has('shape')) pick('Shape', 'shape', Object.entries(SHAPES), 'rect');
      if (has('highlight'))
        pick(
          'Shape',
          'shape',
          [
            ['rect', 'Rectangle'],
            ['circle', 'Circle'],
          ],
          'rect',
        );
      if (has('title') && o.x === undefined && o.y === undefined)
        pick(
          'Place',
          'pos',
          [
            ['center', 'Center'],
            ['lower', 'Lower left'],
            ['top', 'Top'],
          ],
          'center',
        );
      if (words || T === 'captions') {
        range('Size', 'size', T === 'title' ? 0.4 : 0.3, T === 'title' ? 2 : 5, 0.05, 1, pct);
        pick(
          'Font',
          'font',
          [
            ['sans', 'Plain'],
            ['hand', 'Handwriting'],
            ['mono', 'Typewriter'],
          ],
          'sans',
        );
        color('Color', 'color', T === 'callout' ? '#12161f' : '#ffffff');
      }
      if (words && T !== 'callout')
        pick(
          'Lines',
          'align',
          [
            ['left', 'Left'],
            ['center', 'Centered'],
            ['right', 'Right'],
          ],
          T === 'lower' || (T === 'title' && o.pos === 'lower') ? 'left' : 'center',
        );
      if (has('text')) {
        const i = el('input'),
          l = el('label', 'prop tick');
        i.type = 'checkbox';
        i.checked = o.bold !== false;
        i.onchange = () => set('bold', i.checked);
        l.append(i, 'Bold');
        p.append(l);
        maybe('Outline', 'outline', '#000000');
      }
      if (has('title', 'text')) maybe('Box behind the text', 'box', '#12161f');
      if (has('lower')) color('Stripe', 'accent', '#f0c36a');
      if (has('lower', 'callout')) color('Box', 'box', T === 'lower' ? '#12161f' : '#f0c36a');
      if (has('captions')) color('Box', 'box', '#000000');
      if (has('shape')) {
        color('Color', 'color', '#f0c36a');
        range('Line', 'stroke', 0, 40, 1, 8, v => v + ' px');
        if (!LINES(o)) {
          maybe('Filled', 'fill', '#f0c36a');
          if (o.shape === 'rect') range('Round corners', 'radius', 0, 200, 2, 12, v => v + ' px');
        }
      }
      if (has('background')) {
        color('Color', 'color', '#12161f');
        maybe('Second color', 'color2', '#3a4a7a');
      }
      if (has('highlight')) range('Darkness outside', 'dim', 0, 1, 0.05, 0.65, pct);
      if (has('blur')) range('Strength', 'amount', 4, 80, 1, 24);
      if (has('picture') && m.audio) range('Volume', 'volume', -60, 20, 1, -60, db);
      const fold = (label, open) => {
        const d = el('details', 'fold'),
          s = el('summary', '', label);
        d.open = folds.has(label);
        d.ontoggle = () => (d.open ? folds.add(label) : folds.delete(label));
        d.append(s);
        const was = p.append;
        p.append = (...x) => d.append(...x);
        open();
        delete p.append;
        p.append(d);
      };
      if (!has('voice', 'sound')) {
        if (!has('background'))
          fold('Place', () => {
            if (!LINES(o)) {
              const w =
                { picture: 1, callout: 0.3, title: 0.86, text: 0.8, lower: 0.4, captions: 0.9, highlight: 0.4 }[T] ??
                0.3;
              range('Width', 'width', 0.05, 1, 0.01, w, pct);
              if (has('shape', 'highlight', 'blur')) range('Height', 'height', 0.05, 1, 0.01, 0.3, pct);
            }
            range('Left or right', 'x', 0, 1, 0.01, LINES(o) ? 0.3 : T === 'lower' ? 0.26 : 0.5, pct);
            range('Up or down', 'y', 0, 1, 0.01, { lower: 0.84, captions: 0.9, callout: 0.35 }[T] ?? 0.5, pct);
            if (LINES(o) || T === 'callout') {
              range('Point: left or right', 'toX', 0, 1, 0.01, LINES(o) ? 0.7 : 0.5, pct);
              range('Point: up or down', 'toY', 0, 1, 0.01, LINES(o) ? 0.5 : 0.65, pct);
            }
            if (!LINES(o) && !has('blur', 'captions')) range('Turned', 'rotate', -180, 180, 1, 0, v => v + '°');
            if (!has('blur', 'highlight')) range('Visible', 'opacity', 0, 1, 0.05, 1, pct);
            if (o.x !== undefined || o.y !== undefined || o.width !== undefined || o.rotate) {
              const r = el('div', 'row');
              r.append(
                button('Usual place', () =>
                  edit({
                    op: 'set',
                    id: o.id,
                    x: null,
                    y: null,
                    ...(has('picture') ? {} : { width: null }),
                    ...(OVERTURN.has(T) ? { rotate: null } : {}),
                  }),
                ),
              );
              p.append(r);
            }
          });
        if (!has('blur', 'captions'))
          fold('Come and go', () => {
            const W = [
                ['none', 'At once'],
                ['fade', 'Fade'],
                ['left', 'From or to the left'],
                ['right', 'From or to the right'],
                ['up', 'From or to the top'],
                ['down', 'From or to the bottom'],
              ],
              d = T === 'picture' ? 'none' : 'fade';
            pick('Appears', 'enter', W, d);
            range('Seconds', 'enterTime', 0.05, 3, 0.05, 0.35, v => v + ' s');
            pick('Disappears', 'leave', W, d);
            range('Seconds', 'leaveTime', 0.05, 3, 0.05, 0.35, v => v + ' s');
          });
      }
      if (has('title'))
        fold('YouTube chapter', () => {
          const h = el('input');
          h.value = o.chapter || '';
          h.placeholder = 'None';
          h.onchange = () => set('chapter', h.value);
          field('Name of the chapter that starts here', h);
        });
      if (T === 'blur') p.append(el('p', 'dim', 'The blur is part of the finished video, so nobody can take it off.'));
    }
    if (o.type === 'sound') range('Volume', 'volume', -60, 20, 1, 0, db);
    if (o.type === 'voice') {
      area('Text', 'text', 5);
      p.append(
        el(
          'p',
          o.file ? 'dim' : 'note',
          o.file
            ? { mic: 'Recorded.', upload: 'Uploaded.', voice: 'Generated.' }[o.kind] + ` ${o.dur.toFixed(1)} s`
            : 'No voice yet. Record, upload or generate it.',
        ),
      );
      if (o.file) range('Volume', 'volume', -30, 20, 1, 0, db);
      const f = el('input');
      f.type = 'file';
      f.accept = 'audio/*';
      f.hidden = true;
      f.onchange = async () => {
        try {
          take(await api(url(`over/${o.id}/voice`), { method: 'POST', body: f.files[0] }));
          note('Uploaded.');
        } catch (e) {
          note(e.message, true);
        }
      };
      const r = el('div', 'row');
      r.append(
        button(rec ? 'Stop' : 'Record', () => (rec ? stop() : record(o)), 'rec'),
        button('Upload', () => f.click()),
        button('Generate', () => A.generate(o)),
        f,
      );
      p.append(r);
    }
    if (!o.type || o.src) {
      const r = el('div', 'row');
      r.append(button('Show source', () => openSource(o.src, o)));
      p.append(r);
    }
  }
  async function record(o) {
    const m = await A.mic();
    if (!m) return;
    closeSource();
    t = o.start;
    m.take = startTake({
      project: A.P.name,
      t0: m.ctx.currentTime,
      api,
      about: { over: o.id },
      onfail: e => note(`The sound is not reaching the studio: ${e} Keep this page open.`, true),
    });
    rec = { o, take: m.take, m };
    playing = true;
    q('.play').textContent = 'Stop';
    last = performance.now();
    raf = requestAnimationFrame(step);
    props();
    note('Recording. Press Stop when you have finished.');
  }
  async function finish() {
    const { take: k, m } = rec;
    rec = null;
    m.take = null;
    props();
    note('Saving.');
    try {
      const r = await k.finish();
      await reload();
      note(
        r.loose
          ? `${r.why} The recording is on the Media page.`
          : k.peak < 0.002
            ? 'There was no sound from the microphone.'
            : 'Recorded. Press Play to hear it.',
        r.loose || k.peak < 0.002,
      );
    } catch (e) {
      note(e.message, true);
    }
  }
  // ---- footage and transcript
  root.querySelectorAll('[data-tab]').forEach(
    b =>
      (b.onclick = () => {
        tab = b.dataset.tab;
        root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b));
        lib();
      }),
  );
  q('.libfind input').oninput = e => {
    find = e.target.value.toLowerCase();
    lib();
  };
  // Media that is ready for the timeline first, then other files of the project
  function lib() {
    q('.libfind').hidden = tab === 'text';
    if (tab === 'text') return text();
    const box = q('.libbody'),
      keep = box.scrollTop,
      r = el('div', 'row');
    r.append(button(scripted() ? 'Add media' : 'Add footage', browse, Object.keys(V.media).length ? '' : 'primary'));
    box.replaceChildren(r);
    const ul = el('ul', 'media'),
      hit = s => !find || s.toLowerCase().includes(find),
      card = (f, pic, label, about, open, add) => {
        const li = el('li'),
          b = el('button');
        if (pic) {
          const i = el('img');
          i.src = pic;
          i.alt = '';
          i.draggable = false;
          b.append(i);
        } else b.append(el('i', '', f.kind === 'audio' ? '♪' : ''));
        const d = el('span', '', label);
        d.append(el('small', 'dim', about));
        b.append(d);
        b.onclick = open;
        if (add) b.ondblclick = add;
        b.draggable = true;
        b.ondragstart = e => {
          e.dataTransfer.setData('text/x-media', JSON.stringify(f));
          e.dataTransfer.effectAllowed = 'copy';
        };
        li.append(b);
        ul.append(li);
        return b;
      };
    for (const [id, m] of Object.entries(V.media)) {
      if (!hit(id + ' ' + m.file)) continue;
      card(
        { id, file: m.file, kind: m.kind },
        m.kind !== 'audio' && m.ready ? file(id, 'thumb.jpg') : '',
        id,
        [
          m.kind === 'image' ? 'Photo' : clock(m.duration),
          m.hdr ? 'HDR' : '',
          m.generated ? 'Generated' : '',
          m.words ? 'Transcript' : '',
        ]
          .filter(Boolean)
          .join(', '),
        () => openSource(id),
        () => m.kind !== 'audio' && !scripted() && go({ op: 'add', src: id }, true),
      ).classList.toggle('on', src?.id === id);
    }
    const have = new Set(Object.values(V.media).map(m => m.file));
    for (const f of files) {
      if (
        have.has(f.file) ||
        f.external ||
        !['video', 'image', 'audio'].includes(f.kind) ||
        ['result', 'recording'].includes(f.origin) ||
        /\.svg$/i.test(f.file) ||
        !hit(f.name)
      )
        continue;
      card(
        { file: f.file, kind: f.kind, name: f.name },
        f.kind === 'image' ? `/videos/${A.P.name}/${f.file}` : '',
        f.name,
        f.origin === 'music' && f.used ? 'Background music' : 'Not on the timeline yet',
        () => place(f).catch(e => note(e.message, true)),
      );
    }
    box.append(ul);
    box.scrollTop = keep;
  }
  function openSource(id, clip) {
    if (playing) stop();
    const m = media(id),
      s = q('.source');
    src = { id, a: clip?.in ?? 0, b: clip?.out ?? (m.duration || 4) };
    s.hidden = false;
    screen.hidden = true;
    const v = m.kind === 'image' ? el('img') : el(m.kind === 'audio' ? 'audio' : 'video');
    v.src = file(id, { image: 'proxy.jpg', audio: 'proxy.m4a', video: 'proxy.mp4' }[m.kind]);
    if (m.kind !== 'image') {
      v.controls = true;
      v.currentTime = src.a;
    }
    const r = el('div', 'row'),
      span = el('span', 'dim'),
      say = () => (span.textContent = m.kind === 'image' ? '' : `${clock(src.a)} to ${clock(src.b)}`);
    say();
    if (m.kind !== 'image')
      r.append(
        button('Start here', () => {
          src.a = Math.min(v.currentTime, src.b - 0.1);
          if (src.a < 0) src.a = 0;
          say();
        }),
        button('End here', () => {
          src.b = Math.max(v.currentTime, src.a + 0.1);
          say();
        }),
        span,
      );
    const part = m.kind === 'image' ? {} : { in: src.a, out: src.b },
      now = () => (m.kind === 'image' ? {} : { in: src.a, out: src.b });
    if (m.kind !== 'audio' && !scripted())
      r.append(
        button(
          'Add to video',
          () => {
            const x = now();
            closeSource();
            return edit({ op: 'add', src: id, ...x }, true);
          },
          'primary',
        ),
      );
    if (L.clips.length)
      r.append(
        button(m.kind === 'audio' ? 'Add sound here' : 'Place over the video', () => {
          const x = now();
          closeSource();
          return edit(
            {
              op: m.kind === 'audio' ? 'sound' : 'picture',
              src: id,
              time: t,
              ...(x.out ? { in: x.in, dur: x.out - x.in } : {}),
            },
            true,
          );
        }),
      );
    r.append(
      el('span', 'grow'),
      button('Remove from project', async () => {
        const f = V.media[id].file,
          x = await A.act('files.delete', { project: A.P.name, file: f });
        if (!x.confirm || !(await ask(x.danger, { title: 'Remove from the project?', yes: 'Remove', danger: true })))
          return;
        await A.act('files.delete', { project: A.P.name, file: f, confirm: true });
        closeSource();
        await reload();
      }),
      button('Close', closeSource),
    );
    s.replaceChildren(v, r);
    if (tab === 'media') lib();
  }
  function closeSource() {
    if (!src) return;
    src = null;
    const s = q('.source');
    s.querySelector('video,audio')?.pause();
    s.replaceChildren();
    s.hidden = true;
    screen.hidden = false;
    fit();
    if (tab === 'media' && V) lib();
  }
  async function text() {
    const box = q('.libbody'),
      c = (sel && L.clips.find(c => c.id === sel)) || at(L, t)?.clip;
    if (!c) {
      box.replaceChildren(el('p', 'dim', 'Add a clip first.'));
      return;
    }
    const id = c.src,
      m = media(id);
    if (!m.audio) {
      box.replaceChildren(el('p', 'dim', 'This clip has no sound.'));
      return;
    }
    if (!m.words) {
      const r = el('div', 'row');
      if (V.listen === 'off') {
        const a = el('a', 'button', 'Set up speech recognition');
        a.href = '#settings';
        r.append(a);
      } else
        r.append(
          button('Find the words', () => listen(id)),
          button('In all footage', () => listen()),
        );
      box.replaceChildren(
        el(
          'p',
          'dim',
          V.listen === 'off'
            ? 'With speech recognition you can find what was said, cut by text, and get captions. It is off.'
            : `No transcript of ${id} yet.`,
        ),
        r,
      );
      return;
    }
    const T =
      words[id] && words[id].v === V.edit.version
        ? words[id]
        : (words[id] = { ...(await api(url('transcripts/' + id))), v: V.edit.version });
    if (tab !== 'text') return;
    const d = el('div', 'words');
    d.dataset.clip = c.id;
    T.words.forEach((w, i) => {
      const s = el('span', w.start >= c.in - 0.01 && w.end <= c.out + 0.01 ? '' : 'off', w.word);
      s.dataset.i = i;
      s.onclick = () => {
        if (getSelection().isCollapsed && !s.classList.contains('off'))
          seek(c.start + (w.start - c.in) / (c.speed || 1) + 0.01);
      };
      d.append(s, ' ');
    });
    const cut = button('Cut selected words', async () => {
        const x = range();
        if (!x) throw Error('Select words in the text first.');
        const a = T.words[x[0]],
          b = T.words[x[1]],
          p = T.words[x[0] - 1],
          n = T.words[x[1] + 1],
          mid = (u, v) => (u + v) / 2;
        getSelection().removeAllRanges();
        await edit({
          op: 'cut',
          id: c.id,
          from: Math.max(c.in, p ? Math.max(a.start - 0.15, mid(p.end, a.start)) : a.start - 0.1),
          to: Math.min(c.out, n ? Math.min(b.end + 0.15, mid(b.end, n.start)) : b.end + 0.1),
        });
      }),
      r = el('div', 'row');
    const range = () => {
      const s = getSelection();
      if (s.isCollapsed) return null;
      const x = [...d.children]
        .filter(e => s.containsNode(e, true) && !e.classList.contains('off'))
        .map(e => +e.dataset.i);
      return x.length ? [x[0], x.at(-1)] : null;
    };
    r.append(
      cut,
      button('Correct text', () => {
        const a = el('textarea');
        a.rows = 14;
        a.value = T.words.map(w => w.word).join(' ');
        const s = el('div', 'row');
        s.append(
          button(
            'Save',
            async () => {
              await post(url('transcripts/' + id), { text: a.value });
              delete words[id];
              await reload();
              lib();
            },
            'primary',
          ),
          button('Cancel', lib),
        );
        box.replaceChildren(a, s);
      }),
    );
    box.replaceChildren(el('p', 'dim', `${c.src}. Select words to cut them from the video.`), r, d);
    spoken();
  }
  function spoken() {
    const d = q('.words'),
      c = d && L.clips.find(c => c.id === d.dataset.clip),
      T = c && words[c.src];
    if (!T) return;
    const s = c.in + (t - c.start) * (c.speed || 1);
    [...d.children].forEach((e, i) =>
      e.classList.toggle('now', t >= c.start && t < c.end && s >= T.words[i].start && s < T.words[i].end),
    );
  }
  async function listen(id) {
    let text = '';
    if (V.listen === 'openrouter') {
      const x = await post(url('estimate'), { kind: 'transcribe', id });
      if (x.refusal) throw Error(x.refusal);
      text = `The sound is sent to OpenRouter. ${x.text} Continue?`;
    }
    if (text && !(await ask(text, { title: 'Find the words' }))) return;
    await post(url('render'), { cmd: 'transcribe', ...(id ? { arg: id } : {}) });
    A.job();
  }
  // ---- add footage
  let sub = '';
  async function browse() {
    $('fbox').showModal();
    $('ferr').textContent = '';
    await folder(sub);
  }
  async function folder(s) {
    sub = s;
    const x = A.rights().folders ? await api('footage?sub=' + encodeURIComponent(s)) : { items: [], own: true },
      ul = $('flist');
    $('fnote').textContent = x.folder
      ? `${x.folder}${s ? '/' + s : ''}`
      : x.own
        ? 'Upload your own files. The shared footage folder is open only to users with that right.'
        : 'Set FOOTAGE_DIR in .env to choose from your footage folder here. Until then, upload files.';
    ul.replaceChildren();
    if (s) {
      const b = el('button', '', 'Back');
      b.onclick = () => folder(s.split('/').slice(0, -1).join('/'));
      const li = el('li');
      li.append(b);
      ul.append(li);
    }
    for (const f of x.items) {
      const li = el('li'),
        b = el('button', '', f.name + (f.dir ? '/' : ''));
      if (f.dir) b.onclick = () => folder(f.path);
      else b.onclick = () => add(f.path);
      li.append(b);
      if (f.dir) {
        const a = el('button', '', 'Add all');
        a.onclick = () => add(f.path);
        li.append(a);
      }
      ul.append(li);
    }
    if (x.folder && !x.items.length) ul.append(el('li', 'dim', 'No videos, photos or sounds here.'));
  }
  async function add(f) {
    try {
      await post(url('render'), { cmd: 'media', arg: f });
      $('fbox').close();
      A.job();
    } catch (e) {
      $('ferr').textContent = e.message;
    }
  }
  $('fclose').onclick = () => $('fbox').close();
  $('fup').onchange = async () => {
    const files = [...$('fup').files],
      home = A.P.name,
      into = scripted() ? 'files' : 'media';
    $('ferr').textContent = '';
    try {
      const out = [];
      for (const [i, f] of files.entries()) {
        $('fnote').textContent = `Uploading ${i + 1} of ${files.length}: ${f.name}`;
        out.push(
          (await api(`projects/${home}/${into}/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }))
            .file,
        );
      }
      if (A.P?.name !== home) return;
      if (scripted()) {
        $('fbox').close();
        A.job();
      } else await add(out.length === 1 ? out[0] : 'footage');
    } catch (e) {
      $('ferr').textContent = e.message;
    } finally {
      $('fup').value = '';
    }
  };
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
        more = new Set(L.over.map(o => o.id).concat(scripted() ? [] : L.clips.map(c => c.id)));
        sel = [...more][0] || null;
        marks();
      },
    }[e.code];
    if (!f || !V || !L || (e.code === 'KeyC' && !getSelection().isCollapsed)) return;
    e.preventDefault();
    f();
  };
  function key(e) {
    if (!V || !L) return;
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
      seek(t + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30));
    }
  }
  return {
    root,
    place,
    async open() {
      if (name !== A.P.name) {
        name = A.P.name;
        find = q('.libfind input').value = '';
        more.clear();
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
        V = L = null;
        t = 0;
        sel = null;
        words = {};
        closeSource();
        note('');
      }
      await reload();
    },
    reload: () => {
      words = {};
      return reload();
    },
    stop: () => {
      if (playing && L) stop();
    },
    get recording() {
      return !!rec;
    },
    key,
    chord,
    get problems() {
      return V?.problems || [];
    },
    get empty() {
      return !L?.clips.length;
    },
    get busy() {
      return (
        playing ||
        (!!document.activeElement?.closest('.props')?.contains(document.activeElement) &&
          /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) ||
        !!root.querySelector('.libbody textarea')
      );
    },
  };
}
