// Ready-made scene parts, used in scenes.js as P.title(c,{...}). Positions are in a 1920x1080 picture.
// t = when it appears (default 0.2), out = when it leaves. See examples/videos/parts/scenes.js for every part in use.
// Colours: window.THEME={bg,panel,ink,mute,red,blue,gold} at the top of scenes.js.
const P = (() => {
  const box = ({ x = 70, y = 70, w = 850, h = 940 }) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  // "[[name:text]]" inside code or output marks a piece that c.mark(part,'name',from,to) can light up
  const marked = s => esc(s).replace(/\[\[([\w-]+):([\s\S]*?)\]\]/g, '<span data-m="$1">$2</span>');
  const parts = {
    title(c, { text, sub, y = 430, size = 130, t = 0.2, subT, out }) {
      const a = c.show(
        c.add(
          text,
          `left:110px;width:1700px;top:${y}px;text-align:center;font-size:${size}px;text-wrap:balance`,
          'big',
        ),
        t,
        { out },
      );
      if (sub)
        c.show(
          c.add(
            sub,
            `left:110px;width:1700px;top:${y + size * 1.1 * Math.max(1, Math.round(a.offsetHeight / (size * 1.1))) + 34}px;text-align:center;font-size:44px;text-wrap:balance`,
            'sub',
          ),
          subT ?? t + 0.4,
          { out },
        );
      return a;
    },
    text(c, { text, x = 1040, y = 640, w = 780, size = 36, sub = false, t = 0.2, out }) {
      return c.show(
        c.add(text, `left:${x}px;top:${y}px;width:${w}px;font-size:${size}px;line-height:1.4`, sub ? 'sub' : ''),
        t,
        { out },
      );
    },
    // lines: [text, time] typed as code; a line without a time is there from the start
    code(c, { lines, tab = 'source/app.d', t, out, cps = 30, ...b }) {
      const p = c.editor(lines, box({ w: 900, ...b }), tab, { cps });
      if (t !== undefined || out) c.show(p, t ?? 0, { out, dy: t === undefined ? 0 : 24 });
      return p;
    },
    // text printed by a program
    output(c, { text, tab = 'output', size = 26, t = 0.2, out, ...b }) {
      return c.show(
        c.add(
          `<div class="tab">${esc(tab)}</div><pre class="out" style="font-size:${size}px;line-height:${size * 1.9}px">${marked(text)}</pre>`,
          box({ x: 1000, ...b }),
          'panel',
        ),
        t,
        { out },
      );
    },
    // lines: ['$ command', time] typed, or ['output', time, 'out'] shown at once, or [.., 'err'] in red
    terminal(c, { lines, tab = 'terminal', size = 34, t = 0.2, out, ...b }) {
      const p = c.show(
          c.add(
            `<div class="tab">${esc(tab)}</div><pre style="font-size:${size}px;line-height:${size * 1.65}px"></pre>`,
            box({ x: 210, y: 150, w: 1500, h: 700, ...b }),
            'panel',
          ),
          t,
          { out },
        ),
        pre = p.querySelector('pre');
      pre.innerHTML = lines
        .map(
          ([s, , k]) =>
            `<div style="display:none" class="${k === 'out' ? 'c' : k === 'err' ? 'err' : ''}">${k ? marked(s) : ''}</div>`,
        )
        .join('');
      c.on(now =>
        lines.forEach(([s, t0, k], i) => {
          const e = pre.children[i],
            on = now >= (t0 ?? 0);
          e.style.display = on ? '' : 'none';
          if (!on || k) return;
          const n = t0 === undefined ? s.length : Math.floor((now - t0) * 26) + 2,
            h = esc(s.slice(0, n)) + (n < s.length ? '<span class="cur"></span>' : '');
          if (e._h !== h) {
            e._h = h;
            e.innerHTML = h;
          }
        }),
      );
      return p;
    },
    // rows of text or numbers; numbers align right. Each row is data-m="row1", row2, ...; each column col1, col2, ...
    table(c, { head, rows, x = 1000, y = 70, w = 850, size = 30, tab, t = 0.2, rowT, out }) {
      const num = head.map((_, i) => rows.every(r => /^[-+$€]?[\d.,]*%?$/.test(String(r[i])))),
        cell = (v, i, g) =>
          `<${g} data-m="col${i + 1}" style="text-align:${num[i] ? 'right' : 'left'};padding:${size * 0.42}px ${size * 0.7}px ${size * 0.42}px 0;font-weight:${g === 'th' ? 500 : 400}">${esc(String(v))}</${g}>`;
      const p = c.show(
        c.add(
          `${tab ? `<div class="tab">${esc(tab)}</div>` : ''}<table style="width:100%;border-collapse:collapse;font-size:${size}px;font-variant-numeric:tabular-nums"><thead class="sub"><tr>${head.map((v, i) => cell(v, i, 'th')).join('')}</tr></thead><tbody>${rows.map((r, k) => `<tr data-m="row${k + 1}" style="border-top:1px solid var(--faint)">${r.map((v, i) => cell(v, i, 'td')).join('')}</tr>`).join('')}</tbody></table>`,
          `left:${x}px;top:${y}px;width:${w}px;${tab ? '' : 'padding-top:26px'}`,
          'panel',
        ),
        t,
        { out },
      );
      if (rowT !== undefined)
        p.querySelectorAll('tbody tr').forEach((e, i) =>
          c.on(n => (e.style.opacity = ease(prog(n, rowT + i * 0.12, 0.35)).toFixed(3))),
        );
      return p;
    },
    // rows: [label, value, text shown, time, highlighted]. ref: {value,label} draws a line to compare with
    bars(c, { title, sub, rows, max, ref, source, x = 150, y = 90, w = 1620, labelW = 420, gap = 130, t = 0.2, out }) {
      const g = c.show(c.add('', `left:${x}px;top:${y}px;width:${w}px;height:${1080 - y}px`), t, { out, dy: 0 }),
        top = (title ? 90 : 0) + (sub ? 70 : 0) + 40,
        big = max || Math.max(...rows.map(r => r[1])),
        room = w - labelW - 330;
      if (title) c.add(title, 'left:0;top:0;font-size:60px', 'big', g);
      if (sub) c.add(sub, 'left:0;top:84px;font-size:34px', 'sub', g);
      rows.forEach(([label, v, text, t0 = t + 0.3, hot = true], i) => {
        const yy = top + i * gap;
        c.add(
          label,
          `left:0;top:${yy}px;width:${labelW - 20}px;font-size:38px;line-height:72px;white-space:nowrap`,
          '',
          g,
        );
        const b = c.add(
          '',
          `left:${labelW}px;top:${yy + 4}px;height:64px;border-radius:0 6px 6px 0;background:${hot ? 'var(--red)' : 'var(--blue)'}`,
          '',
          g,
        );
        c.on(n => (b.style.width = ((v / big) * room * ease(prog(n, t0, 1))).toFixed(1) + 'px'));
        c.show(
          c.add(
            text ?? String(v),
            `left:${labelW + (Math.max(v, ref?.value || 0) / big) * room + 24}px;top:${yy}px;font-size:38px;line-height:72px;font-weight:600;white-space:nowrap`,
            '',
            g,
          ),
          t0 + 0.6,
          { dy: 0 },
        );
      });
      if (ref) {
        const rx = labelW + (ref.value / big) * room,
          h = rows.length * gap - (gap - 72);
        c.add('', `left:${rx - 1}px;top:${top - 14}px;width:3px;height:${h + 28}px;background:var(--ink)`, '', g);
        c.add(
          ref.label,
          `left:${rx - 150}px;width:300px;top:${top + h + 22}px;text-align:center;font-size:28px`,
          '',
          g,
        );
      }
      if (source) c.add(source, `left:0;top:${985 - y}px;font-size:26px`, 'sub', g);
      return g;
    },
    // two versions of the same thing, one above the other
    compare(c, { a, b, x = 300, y = 290, size = 58, tA = 0.2, tB = 0.2, out }) {
      return [a, b].map(([label, code], i) =>
        c.show(
          c.add(
            `<div class="sub" style="font-size:36px;margin-bottom:14px">${esc(label)}</div><div class="mono" style="font-size:${size}px">${marked(code)}</div>`,
            `left:${x}px;top:${y + i * 270}px`,
          ),
          [tA, tB][i],
          { out },
        ),
      );
    },
    counter(c, { from = 0, to, label, at, seconds = 1.6, t = 0.2, out, size = 220 }) {
      const e = c.show(
        c.add(
          `<div class="big" style="font-size:${size}px;font-variant-numeric:tabular-nums"></div><div class="sub" style="font-size:50px">${label || ''}</div>`,
          'left:0;width:1920px;top:340px;text-align:center',
        ),
        t,
        { out },
      );
      c.on(n => {
        const p = io(prog(n, at ?? t, seconds)),
          v = from > 0 && to / from > 50 ? from * Math.pow(to / from, p) : mix(from, to, p);
        e.firstChild.textContent = Math.round(v).toLocaleString('en-US');
      });
      return e;
    },
    image(c, { src, x = 360, y = 110, w = 1200, caption, t = 0.2, out }) {
      const g = c.show(
        c.add(
          `<img src="${esc(src)}" style="width:100%;display:block;border-radius:12px">${caption ? `<div class="sub" style="font-size:34px;margin-top:20px">${caption}</div>` : ''}`,
          `left:${x}px;top:${y}px;width:${w}px`,
        ),
        t,
        { out },
      );
      return g;
    },
    // footage inside a scene, without its sound. src: a file in the video's folder, or 'footage:<path>' from the footage folder. from = second in the file
    clip(c, { src, from = 0, dur = 5, x = 0, y = 0, w = 1920, t = 0.2, out }) {
      const g = c.show(
          c.add(
            '<img style="width:100%;display:block"><video muted playsinline preload="auto" style="width:100%;display:none"></video>',
            `left:${x}px;top:${y}px;width:${w}px;overflow:hidden${w < 1900 ? ';border-radius:12px' : ''}`,
          ),
          t,
          { out, dy: 0 },
        ),
        [img, v] = g.children,
        key = [src, from, dur, w].join('|');
      (window.CLIPS ??= []).push({ key, src, in: from, dur, w });
      if (!src.startsWith('footage:') && !window.FRAMES) v.src = src;
      c.on(now => {
        const at = Math.max(0, Math.min(dur - 0.04, now - t)),
          f = window.FRAMES?.[key];
        if (f) {
          const s = `${f.d}/${String(Math.min(f.n, Math.floor(at * (window.CLIP_FPS || 30) + 1e-6) + 1)).padStart(5, '0')}.jpg`;
          if (img.getAttribute('src') !== s) {
            img.src = s;
            window._wait = img.decode().catch(() => {});
          }
        } else if (v.src) {
          img.style.display = 'none';
          v.style.display = 'block';
          if (Math.abs(v.currentTime - from - at) > 0.06) v.currentTime = from + at;
        }
      });
      return g;
    },
    // A 3D scene made with Blender. file: 3d/<name>.py or .blend in the video's folder. cues: {name: second of the scene}, for s.cue('name') there.
    // still = only the picture at this second. clear = without background, to stand over other things. t, out: from when to when it is seen
    blender(c, { file, cues = {}, dur, still, clear = false, x = 0, y = 0, w = 1920, h = 1080, t = 0, out }) {
      const r = v => Math.round(v * 1000) / 1000,
        s = {
          file,
          cues: Object.fromEntries(Object.entries(cues).map(([k, v]) => [k, r(v - t)])),
          dur: r(Math.max(0.1, dur ?? Math.min(out ?? c.dur, c.dur) - t)),
          w,
          h,
          clear,
          ...(still === undefined ? {} : { still }),
        };
      let a = 0x811c9dc5,
        b = 5381;
      for (const q of JSON.stringify(s)) {
        a = Math.imul(a ^ q.charCodeAt(0), 0x01000193) >>> 0;
        b = (Math.imul(b, 33) + q.charCodeAt(0)) >>> 0;
      }
      s.name = 's' + a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
      (window.SHOTS ??= []).push({ ...s, t });
      const g = c.add(
          '<video muted playsinline preload="auto" style="width:100%;height:100%;display:none"></video><div class="sub" style="position:absolute;inset:0;display:none;align-items:center;justify-content:center;font-size:40px">3D scene, not rendered yet</div>',
          `left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden${w < 1900 && !clear ? ';border-radius:12px' : ''}`,
          'blender',
        ),
        [v, none] = g.children;
      let img;
      if (t > 0 || out !== undefined) c.show(g, t, { out, dy: 0, d: t > 0 ? 0.4 : 0.01 });
      if (window.FRAMES) none.style.display = window.FRAMES[s.name] ? 'none' : 'flex';
      else {
        // While the video is made: the draft with these times, else the last one of this scene
        const from = [`build/3d/${s.name}.webm`, `build/3d/last-${file.split('/').pop().replace('.', '-')}.webm`],
          next = () => {
            if (from.length) v.src = from.shift();
            else none.style.display = 'flex';
          };
        v.onerror = next;
        v.onloadeddata = () => (v.style.display = 'block');
        next();
      }
      c.on(now => {
        const at = still === undefined ? Math.max(0, Math.min(s.dur - 0.01, now - t)) : 0,
          f = window.FRAMES?.[s.name];
        if (f) {
          const p = `${f.d}/${String(Math.min(f.n - 1, Math.floor(at * f.fps + 1e-6)) + 1).padStart(5, '0')}.${f.ext}`;
          if (img?.getAttribute('src') !== p) {
            if (!img) {
              img = document.createElement('img');
              img.style.cssText = 'width:100%;height:100%;display:block';
              g.prepend(img);
            }
            img.src = p;
            window._wait = Promise.all([window._wait, img.decode().catch(() => {})]);
          }
        } else if (v.readyState > 0) {
          const k = Math.min(at, Math.max(0, (v.duration || 0) - 0.01));
          if (Math.abs(v.currentTime - k) > 0.08) v.currentTime = k;
        }
      });
      return g;
    },
    // cards: [heading, html, time]
    cards(c, { cards, y = 250, h = 520, t = 0.2, out }) {
      const n = cards.length,
        w = (1920 - 240 - (n - 1) * 50) / n;
      return cards.map(([tab, html, t0], i) =>
        c.show(
          c.add(
            `<div class="tab">${tab}</div><div style="font-size:38px;line-height:1.45">${html}</div>`,
            `left:${120 + i * (w + 50)}px;top:${y}px;width:${w}px;height:${h}px`,
            'panel',
          ),
          t0 ?? t + i * 0.3,
          { out },
        ),
      );
    },
    end(c, { name, link, command, logo, t = 0.2, linkT, commandT }) {
      const y = logo ? 500 : 360;
      if (logo)
        c.show(
          c.add(`<img src="${esc(logo)}" style="width:100%;display:block">`, 'left:800px;top:130px;width:320px'),
          t,
          { dy: 0 },
        );
      c.show(c.add(name, `left:0;width:1920px;top:${y}px;text-align:center;font-size:130px`, 'big'), t);
      if (link)
        c.show(
          c.add(link, `left:0;width:1920px;top:${y + 185}px;text-align:center;font-size:50px`, 'mono'),
          linkT ?? t + 0.5,
        );
      if (command)
        c.show(
          c.add(command, `left:0;width:1920px;top:${y + 285}px;text-align:center;font-size:42px`, 'mono sub'),
          commandT ?? t + 0.9,
        );
    },
  };
  return parts;
})();
addEventListener('DOMContentLoaded', () => {
  for (const [k, v] of Object.entries(window.THEME || {})) document.documentElement.style.setProperty('--' + k, v);
});
// Used by "video.mjs review": problems visible in the picture right now
function problems() {
  const st = document.getElementById('stage'),
    out = [],
    seen = e => {
      for (let o = 1; e && e !== st; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === 'none' || s.visibility === 'hidden') return 0;
        o *= +s.opacity;
        if (o < 0.12) return 0;
      }
      return 1;
    };
  const items = [],
    w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const s = n.data.trim();
    if (!s || !seen(n.parentElement)) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    if (b.width > 1) items.push({ s: s.slice(0, 40), b, e: n.parentElement, a: n.parentElement.closest('.a') });
  }
  for (const { s, b, e } of items) {
    // data-moves: words that are on their way in, or a band that runs through the picture
    if (!e.closest('[data-moves]') && (b.left < -2 || b.top < -2 || b.right > 1922 || b.bottom > 1082))
      out.push(`text runs off the picture: "${s}"`);
    const p = e.closest('.panel');
    if (p) {
      const q = p.getBoundingClientRect();
      if (b.right > q.right + 2 || b.bottom > q.bottom + 2) out.push(`text is cut off by its panel: "${s}"`);
    }
    if (parseFloat(getComputedStyle(e).fontSize) < 22) out.push(`text is smaller than 22 px: "${s}"`);
  }
  for (let i = 0; i < items.length; i++)
    for (let k = i + 1; k < items.length; k++) {
      const x = items[i],
        y = items[k];
      if (x.a === y.a) continue;
      const iw = Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left),
        ih = Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top);
      if (iw > 6 && ih > Math.min(x.b.height, y.b.height) * 0.35) out.push(`texts overlap: "${x.s}" and "${y.s}"`);
    }
  for (const i of st.querySelectorAll('img'))
    if (!i.naturalWidth) out.push('image not found: ' + i.getAttribute('src'));
  const pics = [...st.querySelectorAll('img,svg')].some(seen);
  return { out, blank: !items.length && !pics };
}
