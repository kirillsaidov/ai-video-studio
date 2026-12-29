// Tracks: the properties of what is chosen, and recording a voice-over
import { LINES, clock, fadesOf, layout } from '/engine/layout.mjs';
import { startTake } from '/studio/take.js';
export function properties(tl) {
  const {
    q,
    item,
    el,
    button,
    scripted,
    A,
    say,
    go,
    raw,
    SHAPES,
    KINDS,
    media,
    isOver,
    edit,
    take,
    api,
    url,
    note,
    reload,
  } = tl;

  // ---- properties
  const folds = new Set(['Place']),
    OVERTURN = new Set(['title', 'text', 'lower', 'callout', 'shape', 'highlight', 'picture']);
  function props() {
    const p = q('.props'),
      e = document.activeElement,
      k = p.contains(e) && p.dataset.of === (tl.sel || '') && fieldOf(e),
      old = k !== false &&
        k && [e.value, e.type !== 'range' && e.selectionStart, e.type !== 'range' && e.selectionEnd, e.dataset.was];
    fill(p);
    p.dataset.of = tl.sel || '';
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
    const o = tl.sel && item(tl.sel);
    p.replaceChildren();
    if (tl.more.size > 1) {
      const r = el('div', 'row');
      r.append(button('Duplicate', tl.copies), button('Delete', tl.remove, 'danger'));
      p.append(
        el('h3', '', `${tl.more.size} things chosen`),
        el('p', 'dim', 'Drag one of them to move all, also to other tracks.'),
        r,
      );
      return;
    }
    if (!o && tl.row === 'main' && scripted() && tl.L.clips.length) {
      const b = tl.base('video'),
        slide = (label, k, min, dflt) => {
          const l = el('label', 'prop', label),
            i = el('input'),
            n = el('output'),
            f = () => (n.textContent = Math.round(i.value * 100) + '%');
          i.type = 'range';
          Object.assign(i, { min, max: 1, step: 0.01 });
          i.value = b[k] ?? dflt;
          i.oninput = () => {
            f();
            (tl.V.edit.base.video ||= {})[k] = +i.value;
            tl.paint();
          };
          i.onchange = () => go({ op: 'track-set', id: 'main', [k]: +i.value });
          f();
          l.append(i, n);
          p.append(l);
        };
      p.append(
        el('h3', '', 'Scenes'),
        el(
          'p',
          'dim',
          'Size and place of all scenes. Tracks below the scenes are seen where the scenes leave room or are transparent.',
        ),
      );
      slide('Size', 'scale', 0.1, 1);
      slide('Left or right', 'atX', 0, 0.5);
      slide('Up or down', 'atY', 0, 0.5);
      slide('Visible', 'opacity', 0, 1);
      p.append(
        button('Usual place', () =>
          edit({ op: 'track-set', id: 'main', scale: null, atX: null, atY: null, opacity: null }),
        ),
      );
      return;
    }
    if (!o) {
      p.append(
        el(
          'p',
          'dim hintonly',
          tl.V && tl.L.clips.length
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
        button('Delete recording', tl.remove, 'danger'),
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
        if (x && !['speed', 'volume', 'fade', 'fadeIn', 'fadeOut', 'enterTime', 'leaveTime'].includes(k)) {
          x[k] = +i.value;
          tl.L = layout(tl.V.edit);
          tl.paint();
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
    const fold = (label, open) => {
      const d = el('details', 'fold'),
        s = el('summary', '', label);
      d.open = folds.has(label);
      d.ontoggle = () => (d.open ? folds.add(label) : folds.delete(label));
      d.append(s);
      p.append = (...x) => d.append(...x);
      open();
      delete p.append;
      p.append(d);
    };
    const fades = () => {
      const sec = v => (v ? v + ' s' : 'None');
      const most = Math.max(1, Math.min(60, Math.ceil(o.end - o.start))),
        { a, z } = fadesOf(o);
      range('Fades in', 'fadeIn', 0, most, 0.05, a, sec);
      range('Fades out', 'fadeOut', 0, most, 0.05, z, sec);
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
      fold('Size and place in the video', () => {
        const pct = v => Math.round(v * 100) + '%';
        range('Size', 'scale', 0.05, 1, 0.01, 1, pct);
        range('Place: left or right', 'atX', 0, 1, 0.01, 0.5, pct);
        range('Place: up or down', 'atY', 0, 1, 0.01, 0.5, pct);
        range('Visible', 'opacity', 0, 1, 0.05, 1, pct);
        p.append(el('p', 'dim', 'What lies on tracks below the main row is seen around it and through it.'));
      });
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
      if (has('picture')) {
        if (m.kind !== 'image') range('Speed', 'speed', 0.25, 8, 0.05, 1, v => v + '×');
        if (m.audio) {
          range('Volume', 'volume', -60, 20, 1, -60, db);
          if ((o.volume ?? -60) > -60) fades();
        }
        fold('Part of the picture', () => {
          range('Zoom', 'zoom', 1, 4, 0.05, 1, v => v + '×');
          range('Shows: left or right', 'cropX', 0, 1, 0.01, 0.5, pct);
          range('Shows: up or down', 'cropY', 0, 1, 0.01, 0.5, pct);
        });
      }
      if (!has('voice', 'sound', 'music')) {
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
    if (o.type === 'sound') {
      range('Volume', 'volume', -60, 20, 1, 0, db);
      fades();
    }
    if (o.type === 'music') {
      p.append(el('p', 'dim', `${o.about || o.file.split('/').pop()}. It gets quieter when somebody speaks.`));
      range('Volume', 'volume', -30, 20, 1, 0, v => (v ? db(v) : 'Usual'));
      fades();
      const again = el('input'),
        whole = el('input');
      for (const [i, label, on, f] of [
        [again, 'Repeat when it ends', o.loop !== false, () => set('loop', again.checked)],
        [
          whole,
          'Over the whole video',
          !!o.whole,
          () => (whole.checked ? set('whole', true) : set('dur', o.end - o.start)),
        ],
      ]) {
        i.type = 'checkbox';
        i.checked = on;
        i.onchange = f;
        const l = el('label', 'prop tick');
        l.append(i, label);
        p.append(l);
      }
      const r = el('div', 'row');
      r.append(button('Other music', () => A.view('music')));
      p.append(r);
    }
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
      if (o.file) {
        range('Volume', 'volume', -30, 20, 1, 0, db);
        fades();
      }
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
        button(tl.rec ? 'Stop' : 'Record', () => (tl.rec ? tl.stop() : record(o)), 'rec'),
        button('Upload', () => f.click()),
        button('Generate', () => A.generate(o)),
        f,
      );
      p.append(r);
    }
    if (!o.type || o.src) {
      const r = el('div', 'row');
      r.append(button('Show source', () => tl.openSource(o.src, o)));
      p.append(r);
    }
  }
  async function record(o) {
    const m = await A.mic();
    if (!m) return;
    tl.closeSource();
    tl.t = o.start;
    m.take = startTake({
      project: A.P.name,
      t0: m.ctx.currentTime,
      api,
      about: { over: o.id },
      onfail: e => note(`The sound is not reaching the studio: ${e} Keep this page open.`, true),
    });
    tl.rec = { o, take: m.take, m };
    tl.playing = true;
    q('.play').textContent = 'Stop';
    tl.last = performance.now();
    tl.raf = requestAnimationFrame(tl.step);
    props();
    note('Recording. Press Stop when you have finished.');
  }
  async function finish() {
    const { take: k, m } = tl.rec;
    tl.rec = null;
    m.take = null;
    props();
    note('Saving.');
    const n = A.P?.name;
    await (tl.saving = keep(k, n));
  }
  async function keep(k, n) {
    try {
      const r = await k.finish();
      A.unsaved(null);
      if (A.P?.name !== n) return;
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
      A.unsaved({ why: e.message, again: () => (tl.saving = keep(k, n)) });
      if (A.P?.name === n) note(e.message, true);
    }
  }
  return { finish, props };
}
