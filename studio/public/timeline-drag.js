// Tracks: everything that is dragged on the timeline: things, their edges and fades, a frame around several things, whole tracks and markers
import { ask, menu, point, whenUp } from '/studio/ui.js';
export function drags(tl) {
  const { q, tracks, scroll, media, trackOf, isOver, fixed, base, chosen, choose, go, say, item, el, draw } = tl,
    names = q('.names'),
    r3 = x => Math.round(x * 1000) / 1000,
    at = e => (e.clientX - tracks.getBoundingClientRect().left) / tl.zoom,
    laneAt = v =>
      document.elementsFromPoint(v.clientX, v.clientY).find(x => x.classList?.contains('lane') && tracks.contains(x)),
    unmark = () => tracks.querySelectorAll('.over').forEach(l => l.classList.remove('over')),
    noLine = () => {
      const g = q('.snapline');
      if (g) g.hidden = true;
    };
  // While something is held near an edge, the timeline moves along
  function follow(e, again) {
    let raf = 0,
      last = e;
    const tick = () => {
      raf = 0;
      const r = scroll.getBoundingClientRect(),
        push = (p, a, z) => (p < a + 28 ? (p - a - 28) / 3 : p > z - 28 ? (p - z + 28) / 3 : 0),
        x = push(last.clientX, r.left, r.right),
        y = push(last.clientY, r.top + 24, r.bottom),
        was = [scroll.scrollLeft, scroll.scrollTop];
      scroll.scrollLeft += Math.max(-24, Math.min(24, x));
      scroll.scrollTop += Math.max(-16, Math.min(16, y));
      if (scroll.scrollLeft !== was[0] || scroll.scrollTop !== was[1]) {
        again(last);
        raf = requestAnimationFrame(tick);
      }
    };
    return {
      to(v) {
        last = v;
        if (!raf) raf = requestAnimationFrame(tick);
      },
      stop: () => cancelAnimationFrame(raf),
    };
  }
  // From the first press until everything that listens to the release has run
  for (const x of [tracks, names]) x.addEventListener('pointerdown', () => (tl.dragging = true), true);
  for (const k of ['pointerup', 'pointercancel'])
    addEventListener(k, () => setTimeout(() => (tl.dragging = false)), true);
  function drag(e, o, b) {
    if (e.button) return;
    e.preventDefault();
    b.focus({ preventScroll: true });
    if (tl.playing) tl.stop();
    if (e.pointerType === 'touch' && tl.several) {
      // A finger that is held or scrolls does not mean this one
      const x = e.clientX,
        y = e.clientY;
      b.onpointerup = v => {
        b.onpointerup = b.onpointercancel = null;
        if (!tl.held && Math.hypot(v.clientX - x, v.clientY - y) < 10) choose(o.id, false, true);
      };
      b.onpointercancel = () => (b.onpointerup = b.onpointercancel = null);
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey || tl.several) return choose(o.id, false, true);
    const r = b.getBoundingClientRect(),
      x0 = at(e),
      y0 = e.clientY + scroll.scrollTop,
      m = media(o.src),
      said = o.type === 'said',
      voice = o.type === 'voice',
      music = o.type === 'music',
      clip = !o.type,
      shut = !!trackOf(o.track)?.locked || (clip && base('video').locked),
      still = fixed(o) || shut,
      grab = e.pointerType === 'mouse' ? 8 : 16,
      edge = still || r.width < grab * 3 ? 0 : e.clientX - r.left < grab ? -1 : r.right - e.clientX < grab ? 1 : 0,
      sp = o.speed || 1,
      timed = !!o.src && m.kind !== 'image',
      // Music that repeats has no end; what is repeated is as long as its file
      song = music ? tl.files.find(f => f.file === o.file)?.duration || 0 : 0,
      ends = timed ? m.duration : music && o.loop === false && song ? song : 1e5,
      len = o.end - o.start,
      low = o.type ? 0.3 : 0.1,
      group = !edge && tl.more.has(o.id) && tl.more.size > 1 ? chosen().filter(isOver) : [],
      all = group.length ? group : [o],
      skip = new Set([o.id, ...group.map(g => g.id)]),
      kindOf = x => (x.type ? trackOf(x.track)?.kind : 'visual');
    let moved = false,
      d = 0,
      to = null,
      shift = 0;
    b.setPointerCapture(e.pointerId);
    // The track under the pointer, if this can lie there. Over the ruler: a new track on top.
    const under = v => {
      if (said || fixed(o)) return null;
      const box = scroll.getBoundingClientRect();
      if (!group.length && v.clientY < box.top + 22 && v.clientY > box.top - 60 && kindOf(o) === 'visual')
        return { id: 'new' };
      const k = trackOf(laneAt(v)?.dataset.track);
      if (!k || k.locked || k.id === (clip ? 'main' : o.track) || k.kind !== kindOf(o)) return null;
      if (k.id === 'main')
        return o.type === 'picture' && !tl.scripted() && !group.length && !base('video').locked ? k : null;
      return clip && tl.L.clips.length < 2 ? null : k;
    };
    const move = v => {
      if (still) return;
      d = at(v) - x0;
      const dy = v.clientY + scroll.scrollTop - y0;
      if (!moved && Math.hypot(d * tl.zoom, dy) < 4) return;
      moved = true;
      b.classList.add('drag');
      if (edge < 0) {
        d += tl.snapTo([o.start + d], skip, v);
        d = o.type
          ? Math.max(
              said || voice ? 0 : timed || (music && !song) || (music && o.loop === false) ? -(o.in || 0) / sp : -1e5,
              -o.start,
              Math.min(len - low, d),
            )
          : Math.max(-o.in / sp, Math.min(len - 0.1, d));
        b.style.width = (len - d) * tl.zoom + 'px';
        b.style.left = (o.start + d) * tl.zoom + 'px';
        if (clip) tl.show(o, o.in + d * sp);
      } else if (edge > 0) {
        d += tl.snapTo([o.end + d], skip, v);
        d = o.type
          ? Math.max(low - len, Math.min(said || voice ? 0 : (ends - (o.in || 0)) / sp - len, d))
          : Math.max(0.1 - len, Math.min((ends - o.out) / sp, d));
        b.style.width = (len + d) * tl.zoom + 'px';
        if (clip) tl.show(o, o.out + d * sp);
      } else {
        to = under(v);
        if (said) d = Math.max(-o.pause, Math.min(5 - o.pause, d));
        else if (o.type || to) {
          d += tl.snapTo(
            all.flatMap(g => [g.start + d, g.end + d]),
            skip,
            v,
          );
          d = Math.max(d, -Math.min(...all.map(g => g.start)));
        }
        unmark();
        noLine2(!o.type && !to);
        if (to) tracks.querySelector(`[data-track="${to.id}"]`)?.classList.add('over');
        shift = to && to.id !== 'new' && group.length ? rank(to) - rank(trackOf(o.track)) : 0;
        for (const x of group.length ? tracks.querySelectorAll('.block.on') : [b])
          x.style.transform = `translate(${d * tl.zoom}px,${to ? dy : 0}px)`;
      }
    };
    const noLine2 = x => x && noLine(),
      // The order among the tracks something can be moved to
      rank = t => free(t.kind).indexOf(t.id),
      free = k => tl.V.edit.tracks.filter(t => t.kind === k && t.id !== 'main' && !t.locked).map(t => t.id),
      push = follow(e, move);
    b.onpointermove = v => {
      move(v);
      if (moved) push.to(v);
    };
    const end = () => {
      push.stop();
      b.onpointermove = b.onpointerup = b.onpointercancel = null;
      unmark();
      noLine();
    };
    b.onpointercancel = () => {
      end();
      draw();
    };
    b.onpointerup = v => {
      end();
      if (!moved) {
        if (tl.held) return; // the menu opens, for everything that is chosen
        choose(o.id);
        return tl.seek(Math.max(o.start, Math.min(o.end - 0.02, at(v))));
      }
      if (!d && !to) return draw();
      choose(o.id, false, tl.more.has(o.id) ? 'keep' : false);
      if (said)
        return say(
          o,
          edge < 0 ? { keep: [r3(d), r3(len)] } : edge > 0 ? { keep: [0, r3(len + d)] } : { pause: r3(o.pause + d) },
        );
      if (clip) {
        if (edge < 0) return go({ op: 'set', id: o.id, in: o.in + d * sp });
        if (edge > 0) return go({ op: 'set', id: o.id, out: o.out + d * sp });
        if (to) return go({ op: 'move', id: o.id, track: to.id, time: Math.max(0, r3(o.start + d)) }, true);
        const mid = (o.start + o.end) / 2 + d,
          k = tl.L.clips.filter(c => c.id !== o.id && (c.start + c.end) / 2 < mid).length;
        return k === o.index ? draw() : go({ op: 'move', id: o.id, index: k });
      }
      if (to?.id === 'main')
        return go(
          {
            op: 'move',
            id: o.id,
            track: 'main',
            index: tl.L.clips.filter(c => (c.start + c.end) / 2 < at(v)).length,
          },
          true,
        );
      if (edge && voice)
        return go({ op: 'trim', id: o.id, side: edge < 0 ? 'start' : 'end', time: edge < 0 ? o.start + d : o.end + d });
      if (edge < 0) {
        let from = (o.in || 0) + d * sp;
        if (music && song && o.loop !== false) from = ((from % song) + song) % song;
        return go({
          op: 'set',
          id: o.id,
          time: r3(o.start + d),
          dur: r3(len - d),
          ...(timed || music ? { in: r3(Math.max(0, from)) } : {}),
        });
      }
      if (edge > 0) return go({ op: 'set', id: o.id, dur: r3(len + d) });
      go(
        all.map(g => {
          const l = free(kindOf(g)),
            k =
              shift && kindOf(g) === kindOf(o)
                ? l[Math.max(0, Math.min(l.length - 1, l.indexOf(g.track) + shift))]
                : null;
          return {
            op: 'set',
            id: g.id,
            time: Math.max(0, Math.min(tl.L.duration - 0.05, r3(g.start + d))),
            ...(group.length ? (k && k !== g.track ? { track: k } : {}) : to ? { track: to.id } : {}),
          };
        }),
      );
    };
  }
  function dragFade(e, o, b, side) {
    if (e.button || trackOf(o.track)?.locked) return;
    e.preventDefault();
    e.stopPropagation();
    if (!tl.more.has(o.id)) choose(o.id);
    const h = e.currentTarget,
      k = side === 'in' ? 'fadeIn' : 'fadeOut',
      len = o.end - o.start,
      x0 = e.clientX,
      was = o[k] || 0;
    let v = was;
    h.setPointerCapture(e.pointerId);
    h.onpointermove = m => {
      v = Math.max(0, Math.min(60, len, was + ((side === 'in' ? 1 : -1) * (m.clientX - x0)) / tl.zoom));
      const w = v * tl.zoom;
      b.querySelector('.slope.' + side).style.width = w + 'px';
      h.style[side === 'in' ? 'left' : 'right'] = Math.max(0, Math.min(len * tl.zoom - 15, w - 7)) + 'px';
      tl.note(`${side === 'in' ? 'Fades in' : 'Fades out'} for ${v.toFixed(1)} s`);
    };
    h.onpointerup = h.onpointercancel = () => {
      h.onpointermove = h.onpointerup = h.onpointercancel = null;
      tl.note('');
      if (Math.abs(v - was) > 0.02) go({ op: 'set', id: o.id, [k]: Math.round(v * 100) / 100 });
    };
  }
  // On an empty place: a click moves the cursor there, dragging draws a frame that chooses what it touches
  scroll.onpointerdown = e => {
    scroll.onclick = null; // a finger that scrolled left it behind
    if (e.button || !tl.L?.clips.length || e.target.closest('.block,.mark') || !tracks.contains(e.target)) return;
    const ruler = e.target.closest('.ruler'),
      seek = v => tl.seek(at(v));
    if (e.pointerType === 'touch' && !ruler) {
      scroll.onclick = v => {
        scroll.onclick = null;
        if (!tl.several) choose(null);
        seek(v);
      };
      return;
    }
    scroll.focus({ preventScroll: true });
    scroll.setPointerCapture(e.pointerId);
    if (ruler) {
      seek(e);
      scroll.onpointermove = seek;
      scroll.onpointerup = scroll.onpointercancel = () => (scroll.onpointermove = scroll.onpointerup = null);
      return;
    }
    e.preventDefault();
    const box = tracks.getBoundingClientRect(),
      a = [e.clientX - box.left, e.clientY - box.top],
      had = e.shiftKey || e.ctrlKey || e.metaKey ? new Set(tl.more) : new Set();
    let frame = null;
    const move = v => {
      const t = tracks.getBoundingClientRect(),
        z = [v.clientX - t.left, v.clientY - t.top],
        [x, y] = [Math.min(a[0], z[0]), Math.min(a[1], z[1])],
        [w, h] = [Math.abs(a[0] - z[0]), Math.abs(a[1] - z[1])];
      if (!frame && w + h < 5) return;
      if (!frame) tracks.append((frame = el('div', 'marquee')));
      Object.assign(frame.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      tl.more = new Set(had);
      for (const b of tracks.querySelectorAll('.block')) {
        const o = item(b.dataset.id),
          l = b.offsetParent.offsetTop;
        if (!o || fixed(o) || trackOf(o.track)?.locked) continue;
        if (b.offsetLeft < x + w && b.offsetLeft + b.offsetWidth > x && l < y + h && l + b.offsetHeight > y)
          tl.more.add(o.id);
      }
      for (const b of tracks.querySelectorAll('.block')) b.classList.toggle('on', tl.more.has(b.dataset.id));
    };
    const push = follow(e, move);
    scroll.onpointermove = v => {
      move(v);
      if (frame) push.to(v);
    };
    scroll.onpointerup = scroll.onpointercancel = v => {
      push.stop();
      scroll.onpointermove = scroll.onpointerup = scroll.onpointercancel = null;
      if (!frame) {
        if (!had.size) choose(null);
        return seek(v);
      }
      frame.remove();
      tl.sel = [...tl.more].at(-1) || null;
      tl.marks();
    };
  };
  // ---- the order of the tracks: drag a name up or down. With a finger, hold it for a moment first.
  function dragTrack(e, tr, n) {
    if (e.button || e.target.closest('button')) return;
    const y0 = e.clientY,
      touch = e.pointerType === 'touch',
      list = tl.V.edit.tracks.filter(t => t.kind === tr.kind);
    const top0 = scroll.scrollTop;
    let on = !touch,
      moved = false,
      to = null,
      line = null;
    const hold = touch && setTimeout(() => ((on = true), n.classList.add('held')), 350),
      rows = [...names.querySelectorAll(`.name[data-kind="${tr.kind}"]`)],
      move = v => {
        if (!on) {
          // a finger that moves at once scrolls the tracks
          if (Math.abs(v.clientY - y0) > 8) clearTimeout(hold);
          scroll.scrollTop = top0 - (v.clientY - y0);
          return;
        }
        if (!moved && Math.abs(v.clientY - y0) < 5) return;
        moved = true;
        n.classList.add('held');
        const box = names.getBoundingClientRect();
        if (v.clientY < box.top + 40) scroll.scrollTop -= 8;
        if (v.clientY > box.bottom - 24) scroll.scrollTop += 8;
        // before which track it would land
        const before = rows.find(x => {
          const r = x.getBoundingClientRect();
          return v.clientY < (r.top + r.bottom) / 2;
        });
        to = before ? list.findIndex(t => t.id === before.dataset.track) : list.length;
        line ||= names.firstElementChild.appendChild(el('div', 'dropline'));
        const ref = before || rows.at(-1);
        line.style.top = (before ? ref.offsetTop - 3 : ref.offsetTop + ref.offsetHeight + 1) + 'px';
      },
      stop = () => {
        clearTimeout(hold);
        n.classList.remove('held');
        line?.remove();
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', stop);
      },
      up = () => {
        stop();
        if (!moved && (on || Math.abs(scroll.scrollTop - top0) < 8)) {
          tl.row = tr.id;
          tl.sel = null;
          tl.more.clear();
          tl.marks();
          return;
        }
        if (!moved) return;
        const from = list.indexOf(tr);
        if (to !== null && to !== from && to !== from + 1) moveTrack(tr, to > from ? to - 1 : to);
      };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', stop);
  }
  // k: the new place among the tracks of the same kind
  function moveTrack(tr, k) {
    const all = tl.V.edit.tracks,
      same = all.filter(t => t.kind === tr.kind);
    if (k < 0 || k >= same.length) return;
    tl.row = tr.id;
    return go({ op: 'track-set', id: tr.id, index: all.indexOf(same[k]) });
  }
  function markEvents(f, m) {
    const rename = async () => {
      const v = await ask('', { title: 'Name of the marker', input: 'Name', value: m.name, yes: 'Save' });
      if (v !== false && v !== null) go({ op: 'mark-set', id: m.id, name: v === true ? '' : String(v) });
    };
    f.ondblclick = rename;
    f.onkeydown = e => {
      if (e.key === 'Enter') tl.seek(m.at);
      if (!['Delete', 'Backspace'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      go({ op: 'mark-remove', id: m.id });
    };
    f.oncontextmenu = e => {
      e.preventDefault();
      e.stopPropagation();
      whenUp(e, () =>
        menu(point(e, f), [
          { text: 'Rename', run: rename },
          { text: 'Delete marker', keys: 'Delete', danger: true, run: () => go({ op: 'mark-remove', id: m.id }) },
        ]),
      );
    };
    f.onpointerdown = e => {
      if (e.button) return;
      e.stopPropagation();
      const x0 = e.clientX;
      let t = m.at,
        moved = false;
      f.setPointerCapture(e.pointerId);
      f.onpointermove = v => {
        if (!moved && Math.abs(v.clientX - x0) < 4) return;
        moved = true;
        t = Math.max(0, Math.min(tl.L.duration - 0.05, m.at + (v.clientX - x0) / tl.zoom));
        f.style.left = t * tl.zoom + 'px';
      };
      f.onpointerup = f.onpointercancel = () => {
        f.onpointermove = f.onpointerup = f.onpointercancel = null;
        if (moved) go({ op: 'mark-set', id: m.id, time: r3(t) });
        else tl.seek(m.at);
      };
    };
  }

  return { drag, dragFade, dragTrack, markEvents, moveTrack, unmark };
}
