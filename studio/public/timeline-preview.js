// Tracks: the preview, placed exactly as in the finished video, and playing it
import {
  DRAWN,
  SIZES,
  blurBox,
  box,
  captionHtml,
  clock,
  closer,
  drawHtml,
  fadeAt,
  HEARD,
  inset,
  layout,
  moveAt,
  stacked,
  windowOf,
} from '/engine/layout.mjs';
import { handles } from '/studio/handles.js';
import { load } from '/studio/ui.js';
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
    if (stage) load(stage, u + '&guide=0&v=' + encodeURIComponent(k));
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
    } else if (HEARD.includes(o.type) || m.kind === 'audio') {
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
      const over = v.ended && want >= v.currentTime - 0.25; // it has nothing more to play
      if (Math.abs(v.currentTime - want) > 0.25 && !over) v.currentTime = want;
      if (v.paused && !over) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.02) v.currentTime = want;
    }
  };
  // While a track is heard alone, the others are quiet
  const quiet = id => tl.solo.size > 0 && !tl.solo.has(id);
  // Volume in dB with what fades in and out
  const loud = (o, k, usual = 0) => {
    const f = fadeAt(o, k);
    return f > 0.001 ? Math.max(-60, (o.volume ?? usual) + 20 * Math.log10(f)) : -60;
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
    // The main row lies between the tracks above and below it, smaller or transparent if it was made so
    const floor = tl.L.main * 1000,
      row = base('video'),
      within = (e, c, m, more = 1) => {
        const w = windowOf(c, row, m, S);
        e.style.zIndex = floor;
        e.style.opacity = w.opacity * more;
        e.style.transformOrigin = '0 0';
        e.style.transform = w.plain ? '' : `translate(${w.left}px,${w.top}px) scale(${w.w / S[0]})`;
        e.style.visibility = row.hidden ? 'hidden' : '';
      };
    tl.L.clips.forEach((c, i) => {
      if (now >= c.end || now < c.start - 1.5) return;
      const n = use(c, floor + i),
        on = now >= c.start;
      if (c.src === 'scene') {
        if (on) drawn(i, now - c.start);
        if (on && stage) {
          within(stage, c);
          stage.style.clipPath = `inset(0 0 ${1380 - S[1]}px 0)`;
        }
        return sync(n.e, Math.max(0, now - c.start), 1, 0, tl.playing && on, base('voice').muted || quiet('voice'));
      }
      const m = media(c.src),
        s = c.in + Math.max(0, now - c.start) * (c.speed || 1),
        p = c.fade && now < c.start + c.fade ? (now - c.start) / c.fade : 1,
        nx = tl.L.clips[i + 1],
        out = nx?.fade && now > nx.start ? 1 - (now - nx.start) / nx.fade : 1;
      within(n.e, c, m, on ? p : 0);
      n.e.style.zIndex = floor + i;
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
          base('video').muted || quiet('main'),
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
      if (HEARD.includes(o.type) && !o.hidden && now >= o.start && now < o.end) {
        const n = use(o),
          k = now - o.start;
        if (o.type === 'voice' && !o.file) continue;
        let s = (o.in || 0) + k;
        if (o.type === 'music' && o.loop !== false && n.e.duration > 0) s %= n.e.duration;
        sync(
          n.e,
          s,
          1,
          loud(o, k) + (o.type === 'music' ? (A.P?.music?.level ?? -14) - 4 : 0),
          tl.playing,
          o.muted || quiet(o.track),
        );
      }
    stacked(tl.L.over).forEach((o, i) => {
      if (now < o.start || now >= o.end) return;
      const n = use(o, o.z * 1000 + i),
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
      const near = closer(o, b);
      const all = b.cover
          ? box({ zoom: o.zoom, x: o.cropX, y: o.cropY }, m, S)
          : { left: b.left - near.x, top: b.top - near.y, w: near.w, h: near.h },
        cx = b.left - all.left,
        cy = b.top - all.top;
      put(n.v, all);
      // Only the part inside its frame is seen, and it turns around the middle of that
      n.v.style.clipPath =
        b.cover || o.zoom > 1 ? `inset(${cy}px ${all.w - b.w - cx}px ${all.h - b.h - cy}px ${cx}px)` : '';
      n.v.style.transformOrigin = `${cx + b.w / 2}px ${cy + b.h / 2}px`;
      n.v.style.transform = o.rotate ? `rotate(${o.rotate}deg)` : '';
      n.v.style.opacity = o.opacity ?? 1;
      if (m.kind !== 'image')
        sync(
          n.v,
          (o.in || 0) + k * (o.speed || 1),
          o.speed || 1,
          loud(o, k, -60),
          tl.playing,
          o.muted || quiet(o.track),
        );
    });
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
      k = Math.min((screen.clientWidth - 2) / w, (screen.clientHeight - 2) / h),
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
