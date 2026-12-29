// Moving, resizing and turning things right in the preview. All numbers are pixels of the finished frame until they are saved as parts of it.
import { SIZES, LINES, inset, blurBox } from '/engine/layout.mjs';
import { el } from '/studio/ui.js';
// T: {screen, view() -> {k,x,y}, size(), item(), nodeOf(o), media(id), live(o,values), save(o,values), pickAt(list), playing()}
export function handles(T) {
  const box = el('div', 'grab');
  box.hidden = true;
  for (const h of ['nw', 'ne', 'sw', 'se', 'w', 'e', 'turn', 'from', 'to']) {
    const b = el('i', 'h ' + h);
    b.dataset.h = h;
    box.append(b);
  }
  const line = document.createElement('div');
  line.className = 'mid';
  T.screen.append(box);
  const W = () => SIZES[T.size()],
    r4 = v => Math.round(v * 1e4) / 1e4,
    lim = (v, a, b) => Math.max(a, Math.min(b, v));
  function area(o) {
    const [w, h] = W();
    if (['background'].includes(o.type) || !o.type || ['voice', 'sound', 'music', 'said'].includes(o.type)) return null;
    if (o.type === 'picture') {
      const b = inset(o, T.media(o.src), [w, h]);
      return { x: b.left + b.w / 2, y: b.top + b.h / 2, w: b.w, h: b.h, turn: o.rotate || 0, cover: b.cover };
    }
    if (o.type === 'blur') {
      const b = blurBox(o, [w, h]);
      return { x: b.left + b.w / 2, y: b.top + b.h / 2, w: b.w, h: b.h, turn: 0 };
    }
    if (LINES(o)) {
      const a = [w * (o.x ?? 0.3), h * (o.y ?? 0.5)],
        b = [w * (o.toX ?? 0.7), h * (o.toY ?? 0.5)];
      return {
        ends: [a, b],
        x: (a[0] + b[0]) / 2,
        y: (a[1] + b[1]) / 2,
        w: Math.max(30, Math.abs(a[0] - b[0])),
        h: Math.max(30, Math.abs(a[1] - b[1])),
        turn: 0,
      };
    }
    const e = T.nodeOf(o)?.e.querySelector('[data-box]');
    if (!e || !e.offsetWidth) return null;
    const r = e.getBoundingClientRect(),
      s = T.screen.getBoundingClientRect(),
      v = T.view();
    return {
      x: ((r.left + r.right) / 2 - s.left - v.x) / v.k,
      y: ((r.top + r.bottom) / 2 - s.top - v.y) / v.k,
      w: e.offsetWidth,
      h: e.offsetHeight,
      turn: o.rotate || 0,
      ...(o.type === 'callout' ? { to: [w * (o.toX ?? 0.5), h * (o.toY ?? 0.65)] } : {}),
    };
  }
  const at = e => {
      const s = T.screen.getBoundingClientRect(),
        v = T.view();
      return [(e.clientX - s.left - v.x) / v.k, (e.clientY - s.top - v.y) / v.k];
    },
    hit = (a, p) => {
      const g = (-a.turn * Math.PI) / 180,
        x = p[0] - a.x,
        y = p[1] - a.y,
        u = x * Math.cos(g) - y * Math.sin(g),
        v = x * Math.sin(g) + y * Math.cos(g),
        m = 10 / T.view().k;
      return Math.abs(u) <= a.w / 2 + m && Math.abs(v) <= a.h / 2 + m;
    };
  function show() {
    const o = T.playing() ? null : T.item(),
      a = o && area(o);
    box.hidden = !a;
    if (!a) return;
    const v = T.view();
    Object.assign(box.style, {
      left: v.x + (a.x - a.w / 2) * v.k + 'px',
      top: v.y + (a.y - a.h / 2) * v.k + 'px',
      width: a.w * v.k + 'px',
      height: a.h * v.k + 'px',
      transform: `rotate(${a.turn}deg)`,
    });
    const text = ['title', 'text', 'lower', 'callout', 'captions'].includes(o.type),
      tight = a.w * v.k < 64 || a.h * v.k < 30,
      on = {
        turn: !a.ends && !['blur', 'captions'].includes(o.type),
        w: text && !tight,
        e: text && !tight,
        nw: !a.ends && !tight,
        ne: !a.ends && !tight,
        sw: !a.ends && !tight,
        from: a.ends,
        to: a.ends || a.to,
      };
    for (const h of box.children) {
      const k = h.dataset.h;
      h.hidden = k in on ? !on[k] : !!a.ends;
    }
    const put = (k, p) => {
      const h = box.querySelector('.' + k);
      h.style.left = (p[0] - (a.x - a.w / 2)) * v.k + 'px';
      h.style.top = (p[1] - (a.y - a.h / 2)) * v.k + 'px';
    };
    if (a.ends) {
      put('from', a.ends[0]);
      put('to', a.ends[1]);
    } else if (a.to) put('to', a.to);
    box.classList.toggle('line', !!a.ends);
  }
  function start(e, o, h) {
    const a = area(o);
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    const [w0, h0] = W(),
      p0 = at(e),
      g = (a.turn * Math.PI) / 180;
    let out = null;
    T.screen.setPointerCapture(e.pointerId);
    const middle = (x, y) => {
      if (Math.abs(x - w0 / 2) < 14) x = w0 / 2;
      if (Math.abs(y - h0 / 2) < 14) y = h0 / 2;
      return o.type === 'picture'
        ? {
            x: r4(a.w >= w0 - 2 ? (o.x ?? 0.5) : lim((x - a.w / 2) / (w0 - a.w), 0, 1)),
            y: r4(a.h >= h0 - 2 ? (o.y ?? 0.5) : lim((y - a.h / 2) / (h0 - a.h), 0, 1)),
          }
        : { x: r4(lim(x / w0, -0.5, 1.5)), y: r4(lim(y / h0, -0.5, 1.5)) };
    };
    T.screen.onpointermove = v => {
      const p = at(v),
        dx = p[0] - p0[0],
        dy = p[1] - p0[1];
      if (!out && Math.hypot(dx, dy) * T.view().k < 3) return;
      const u = (p[0] - a.x) * Math.cos(-g) - (p[1] - a.y) * Math.sin(-g),
        q = (p[0] - a.x) * Math.sin(-g) + (p[1] - a.y) * Math.cos(-g);
      if (!h) {
        if (a.ends) {
          const m = (e, X, Y) => ({
            [X]: r4(lim((e[0] + dx) / w0, -0.5, 1.5)),
            [Y]: r4(lim((e[1] + dy) / h0, -0.5, 1.5)),
          });
          out = { ...m(a.ends[0], 'x', 'y'), ...m(a.ends[1], 'toX', 'toY') };
        } else if (!a.cover) out = middle(a.x + dx, a.y + dy);
      } else if (h === 'from' || h === 'to') {
        const x = r4(lim(p[0] / w0, -0.5, 1.5)),
          y = r4(lim(p[1] / h0, -0.5, 1.5));
        out = h === 'from' ? { x, y } : { toX: x, toY: y };
      } else if (h === 'turn') {
        let d = Math.round((Math.atan2(p[0] - a.x, a.y - p[1]) * 180) / Math.PI);
        if (v.shiftKey) d = Math.round(d / 15) * 15;
        else if (Math.abs(d) < 3) d = 0;
        out = { rotate: d };
      } else if (h === 'w' || h === 'e') out = { width: r4(lim((2 * Math.abs(u)) / w0, 0.05, 1)) };
      else {
        const k = Math.max(0.05, Math.hypot(u, q) / Math.max(1, Math.hypot(a.w, a.h) / 2));
        if (o.type === 'picture') {
          const f = lim((o.width ?? 1) * k, 0.05, 1),
            bw = w0 * f,
            bh = (a.h * f) / (a.w / w0);
          out = {
            width: r4(f),
            x: r4(bw >= w0 - 2 ? 0.5 : lim((a.x - bw / 2) / (w0 - bw), 0, 1)),
            y: r4(bh >= h0 - 2 ? 0.5 : lim((a.y - bh / 2) / (h0 - bh), 0, 1)),
          };
        } else if (['shape', 'highlight', 'blur'].includes(o.type))
          out = { width: r4(lim((2 * Math.abs(u)) / w0, 0.01, 1)), height: r4(lim((2 * Math.abs(q)) / h0, 0.01, 1)) };
        else
          out = {
            size: r4(lim((o.size ?? 1) * k, o.type === 'title' ? 0.4 : 0.3, o.type === 'title' ? 2 : 5)),
            ...(o.width !== undefined ? { width: r4(lim(o.width * k, 0.05, 1)) } : {}),
          };
      }
      if (out) T.live(o, out);
    };
    const end = ok => {
      T.screen.onpointermove = T.screen.onpointerup = T.screen.onpointercancel = null;
      if (out) T.save(o, ok ? out : null);
    };
    T.screen.onpointerup = () => end(true);
    T.screen.onpointercancel = () => end(false);
  }
  box.onpointerdown = e => {
    const o = T.item();
    if (o && !e.button) start(e, o, e.target.dataset.h);
  };
  // A click on something in the picture chooses it
  T.screen.addEventListener('pointerdown', e => {
    if (e.button || box.contains(e.target) || T.playing()) return;
    const p = at(e),
      o = T.seen().findLast(o => {
        const a = area(o);
        return a && !a.cover && hit(a, p);
      });
    T.choose(o?.id);
    if (o) start(e, T.item() || o);
  });
  return { show };
}
