// Tracks: sound waves and small pictures, drawn only where the timeline is visible
import { peaks } from '/studio/media.js';
import { css } from '/studio/ui.js';
import { stripCount } from '/engine/layout.mjs';
export function drawWaves(tl) {
  const { A, file, url, root, scroll, tracks, span, fixed, el, media, base, q } = tl;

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
    if (!tl.L || !A.P || root.hidden || tl.name !== A.P.name) return;
    const a = scroll.scrollLeft - 300,
      z = scroll.scrollLeft + scroll.clientWidth + 300,
      ink = css('--ink'),
      dpr = devicePixelRatio || 1;
    for (const b of tracks.querySelectorAll('.block')) {
      const o = span(b);
      if (!o || fixed(o) || (o.type && !['picture', 'voice', 'sound', 'music', 'said'].includes(o.type))) continue;
      const music = o.type === 'music';
      const x0 = o.start * tl.zoom,
        w = (o.end - o.start) * tl.zoom - 1,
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
        start = o.type === 'said' ? o.start - tl.L.clips[o.index].start : o.in || 0,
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
              const s = start + ((x + tw / 2) / tl.zoom) * sp;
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
        const p = waveOf(o.type === 'said' ? 'scene:' + (o.index + 1) : o.file ? 'file:' + o.file : 'media:' + o.src);
        if (p?.length) {
          const top = pic ? h : H > 50 ? 20 : 0, // in a tall row the wave starts below the name
            hh = H - top,
            mid = top + hh / 2,
            gain = (o.type === 'said' ? base('voice').muted : o.type ? o.muted : base('video').muted) ? 0.25 : 0.8;
          g.fillStyle = ink;
          g.globalAlpha = gain;
          for (let x = 0; x < W; x++) {
            const s0 = (start + ((x + from) / tl.zoom) * sp) * 40,
              s1 = (start + ((x + from + 1) / tl.zoom) * sp) * 40;
            let v = 0;
            for (let k = Math.floor(s0), e = Math.max(k + 1, Math.floor(s1)); k < e; k++)
              v = Math.max(v, p[music && o.loop !== false ? k % p.length : k] || 0);
            const y = Math.max(0.5, (v / 255) * (hh / 2 - 2));
            g.fillRect(x, mid - y, 1, y * 2);
          }
        }
      }
    }
  }
  // The names follow the rows. A wheel over the names moves the rows, and so does the focus when it goes to a name out of sight.
  const names = q('.names');
  scroll.addEventListener('scroll', () => {
    names.firstElementChild.style.transform = `translateY(${-scroll.scrollTop}px)`;
    soon();
  });
  names.addEventListener('scroll', () => {
    if (!names.scrollTop) return;
    scroll.scrollTop += names.scrollTop;
    names.scrollTop = 0;
  });
  names.addEventListener(
    'wheel',
    e => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const k = e.deltaMode ? 24 : 1,
        side = e.shiftKey && !e.deltaX;
      scroll.scrollLeft += (side ? e.deltaY : e.deltaX) * k;
      if (!side) scroll.scrollTop += e.deltaY * k;
    },
    { passive: false },
  );
  addEventListener('look', () => soon());
  return { art, soon, strips, waves };
}
