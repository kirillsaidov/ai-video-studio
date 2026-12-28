// Tracks: the preview, placed exactly as in the finished video, and playing it
import {
  DRAWN,
  SIZES,
  blurBox,
  box,
  captionHtml,
  clock,
  drawHtml,
  inset,
  layout,
  moveAt,
  stacked,
} from '/engine/layout.mjs';
import { handles } from '/studio/handles.js';
export function preview(tl) {
  const {
    A,
    note,
    scripted,
    el,
    frame,
    post,
    url,
    media,
    file,
    base,
    screen,
    item,
    isOver,
    trackOf,
    choose,
    raw,
    go,
    reload,
    q,
    ruler,
    scroll,
  } = tl;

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
      if (tl.V && A.P) paint();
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
    v.muted = vol <= -60 || !!tl.rec || !!off;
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
    const S = SIZES[tl.size],
      live = new Set();
    if (!tl.L.clips.length) return;
    const now = Math.min(tl.t, tl.L.duration - 0.01),
      use = (o, z) => {
        const n = node(o);
        live.add(o.id);
        if (!n.sound) {
          n.e.hidden = false;
          n.e.style.zIndex = z;
        }
        return n;
      };
    tl.L.clips.forEach((c, i) => {
      if (now >= c.end || now < c.start - 1.5) return;
      const n = use(c, i + 1),
        on = now >= c.start;
      if (c.src === 'scene') {
        if (on) drawn(i, now - c.start);
        return sync(n.e, Math.max(0, now - c.start), 1, 0, tl.playing && on, base('voice').muted);
      }
      const m = media(c.src),
        s = c.in + Math.max(0, now - c.start) * (c.speed || 1),
        p = c.fade && now < c.start + c.fade ? (now - c.start) / c.fade : 1,
        nx = tl.L.clips[i + 1],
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
          tl.playing && on,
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
    for (const o of tl.L.over)
      if (['voice', 'sound'].includes(o.type) && !o.hidden && now >= o.start && now < o.end) {
        const n = use(o);
        if (o.type !== 'voice' || o.file) sync(n.e, (o.in || 0) + now - o.start, 1, o.volume || 0, tl.playing, o.muted);
      }
    stacked(tl.L.over).forEach((o, i) => {
      if (now < o.start || now >= o.end) return;
      const n = use(o, 100 + i),
        k = now - o.start,
        mv = tl.playing ? moveAt(o, k, S) : { opacity: 1, x: 0, y: 0 };
      if (o.type === 'blur') {
        const b = blurBox(o, S);
        put(n.e, b);
        n.e.style.backdropFilter = `blur(${b.blur}px)`;
        return;
      }
      n.e.style.opacity = mv.opacity;
      n.e.style.transform = mv.x || mv.y ? `translate(${mv.x}px,${mv.y}px)` : '';
      if (o.type !== 'picture') {
        const row = o.type === 'captions' && tl.V.captions?.find(r => now >= r.a && now < r.b),
          h = o.type === 'captions' ? (row ? captionHtml(o, row.t, tl.size) : '') : drawHtml(o, tl.size);
        if (n.h !== h) n.e.innerHTML = n.h = h;
        return;
      }
      const m = media(o.src),
        b = inset(o, m, S);
      put(n.v, b.cover ? box({}, m, S) : b);
      n.v.style.transform = o.rotate ? `rotate(${o.rotate}deg)` : '';
      n.v.style.opacity = o.opacity ?? 1;
      if (m.kind !== 'image') sync(n.v, (o.in || 0) + k, 1, o.volume ?? -60, tl.playing, o.muted);
    });
    if (A.P.music?.file) {
      let n = nodes.get('music');
      if (!n) {
        n = { sig: A.P.music.file, sound: true, e: new Audio(`/videos/${A.P.name}/${A.P.music.file}`) };
        nodes.set('music', n);
      }
      live.add('music');
      const d = n.e.duration;
      if (d > 0) sync(n.e, now % d, 1, (A.P.music.level ?? -14) - 4, tl.playing, base('music').muted);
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
    size: () => tl.size,
    item: () => {
      const o = tl.sel && tl.more.size < 2 && item(tl.sel);
      return o && isOver(o) && !o.hidden && tl.t >= o.start - 0.001 && tl.t < o.end && !trackOf(o.track)?.locked
        ? o
        : null;
    },
    nodeOf: o => nodes.get(o.id),
    media,
    playing: () => tl.playing || !tl.L?.clips.length,
    seen: () => stacked(tl.L.over).filter(o => tl.t >= o.start && tl.t < o.end && !trackOf(o.track)?.locked),
    choose: id => choose(id),
    live(o, v) {
      const x = raw(o.id);
      if (!x) return;
      Object.assign(x, v);
      tl.L = layout(tl.V.edit);
      paint();
    },
    save(o, v) {
      if (v) go({ op: 'set', id: o.id, ...v });
      else reload();
    },
  });
  function fit() {
    const [w, h] = SIZES[tl.size],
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
    tl.art();
  }).observe(screen);
  new ResizeObserver(() => {
    if (tl.V && A.P) {
      tl.size0();
      ruler();
      tl.art();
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
    if (!tl.playing) return;
    const d = Math.max(0, Math.min(0.25, (ts - tl.last) / 1000));
    tl.last = ts;
    if (!tl.rec && held < 1.5 && waiting()) {
      held += d;
      paint();
      tl.raf = requestAnimationFrame(step);
      return;
    }
    held = waiting() ? held : 0;
    tl.t += d;
    if (tl.t >= tl.L.duration) {
      tl.t = tl.L.duration;
      if (!tl.rec) return stop();
      note('Recording. The video has ended here, and you are still recorded. Press Stop when you have finished.');
    }
    head();
    paint();
    tl.raf = requestAnimationFrame(step);
  }
  function play() {
    if (tl.playing) return stop();
    if (!tl.L?.clips.length) return;
    tl.closeSource();
    if (tl.t >= tl.L.duration - 0.05) tl.t = 0;
    tl.playing = true;
    q('.play').textContent = 'Pause';
    held = 0;
    tl.last = performance.now();
    paint();
    tl.raf = requestAnimationFrame(step);
  }
  function stop() {
    tl.playing = false;
    cancelAnimationFrame(tl.raf);
    q('.play').textContent = 'Play';
    for (const n of nodes.values()) {
      n.v?.pause?.();
      n.e.pause?.();
    }
    if (tl.rec) tl.finish();
    if (tl.V) {
      head();
      paint();
    }
  }
  function seek(x, keep) {
    tl.t = Math.max(0, Math.min(tl.L.duration, x));
    if (!keep) tl.closeSource();
    head(true);
    paint();
  }
  function head(follow) {
    tl.dels();
    q('.time').textContent = `${clock(tl.t)} of ${clock(tl.L.duration)}`;
    const h = q('.head');
    if (!h) return;
    h.style.left = tl.t * tl.zoom + 'px';
    if (follow || tl.playing) {
      const x = tl.t * tl.zoom,
        a = scroll.scrollLeft,
        w = scroll.clientWidth;
      if (x < a || x > a + w - 30) scroll.scrollLeft = Math.max(0, x - w * 0.2);
    }
    if (tl.tab === 'text') tl.spoken();
  }
  return { fit, grips, head, nodes, paint, play, seek, sigOf, step, stop, theStage };
}
