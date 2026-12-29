const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = x => 1 - Math.pow(1 - clamp(x), 3);
const io = x => {
  x = clamp(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const prog = (t, t0, d = 0.6) => clamp((t - t0) / d);
const mix = (a, b, p) => a + (b - a) * p;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function hi(src) {
  const re = new RegExp(
    /(\/\/.*)|("(?:[^"\\]|\\.)*"?)|\b(import|module|void|auto|const|immutable|enum|struct|class|interface|alias|template|mixin|string|bool|char|int|uint|long|ulong|size_t|float|double|if|else|foreach|for|while|return|switch|case|break|new|null|this|writeln|true|false)\b|\b(TYPES)\b|\b(\d+(?:\.\d+)?)\b/.source.replace(
      'TYPES',
      (window.TYPES || ['TYPES']).join('|'),
    ),
    'g',
  );
  let o = '',
    i = 0,
    m;
  while ((m = re.exec(src))) {
    o += esc(src.slice(i, m.index));
    const c = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 't' : 'n';
    o += `<span class="${c}">${esc(m[0])}</span>`;
    i = re.lastIndex;
  }
  return o + esc(src.slice(i));
}
// Parts measure their text while a scene is built, so the letters have to be there first
const fontsReady = () => Promise.all([...document.fonts].map(f => f.load().catch(() => {})));
const SCENES = [];
function scene(build) {
  SCENES.push(build);
}
// thumbnail.js: one still picture, drawn with the same helpers. Every time is 0.
function thumbnail(build) {
  window.TIMINGS = [{ title: 'Thumbnail', lines: [{ text: ' ', start: 0, end: 0 }], duration: 1 }];
  SCENES.length = 0;
  scene(c => build(Object.assign(c, { at: () => -9, after: () => -9 })));
}
let ctx,
  MOVED = []; // words the open scene waits for that are only in an earlier wording
function load(n) {
  const T = TIMINGS[n],
    stage = document.getElementById('stage');
  stage.innerHTML = '';
  const fns = [];
  MOVED = [];
  const track = lines => {
      const full = lines.map(l => l.text).join(' '),
        starts = [];
      let o = 0;
      for (const l of lines) {
        starts.push(o);
        o += l.text.length + 1;
      }
      return {
        many: p => (full.indexOf(p) < 0 ? 0 : full.indexOf(p, full.indexOf(p) + 1) < 0 ? 1 : 2),
        time(p, more) {
          const i = full.indexOf(p) + more;
          let k = starts.length - 1;
          while (starts[k] > i) k--;
          const l = lines[k];
          return l.start + (l.end - l.start) * clamp((i - starts[k]) / l.text.length);
        },
      };
    },
    now = track(T.lines),
    was = (T.was || []).map(track);
  // The moment of these words. After a change of the script by hand they may only be in an earlier wording, which has its place in the new one.
  const find = (p, more) => {
    if (now.many(p) === 1) return now.time(p, more);
    const old = was.find(w => w.many(p) === 1);
    if (old) {
      if (!MOVED.includes(p)) MOVED.push(p);
      return old.time(p, more);
    }
    throw Error(
      now.many(p)
        ? `Scene ${n + 1}: the words "${p}" are in the script more than once, so scenes.js cannot tell which place is meant.`
        : `Scene ${n + 1}: scenes.js waits for the words "${p}", which are not in the script of this scene.`,
    );
  };
  const c = {
    T,
    dur: T.duration,
    at: p => find(p, 0),
    after: p => find(p, p.length - 1),
    on: f => fns.push(f),
    add(html, css = '', cls = '', parent = stage) {
      const e = document.createElement('div');
      e.className = 'a ' + cls;
      e.style.cssText = css;
      e.innerHTML = html;
      parent.append(e);
      return e;
    },
    show(e, t0, { out = 1e9, dy = 24, d = 0.55, max = 1 } = {}) {
      const base = e.style.transform;
      c.on(t => {
        const p = ease(prog(t, t0, d)),
          q = 1 - ease(prog(t, out, 0.4));
        e.style.opacity = (p * q * max).toFixed(3);
        e.style.visibility = p * q > 0 ? 'visible' : 'hidden';
        e.style.transform = `${base} translateY(${((1 - p) * dy).toFixed(1)}px)`;
      });
      return e;
    },
    // lines: [text, startTime] ; startTime undefined = already there
    editor(lines, css, tab = 'source/app.d', { cps = 30, parent } = {}) {
      const p = c.add(`<div class="tab">${tab}</div><pre class="code"></pre>`, css, 'panel', parent),
        pre = p.querySelector('pre');
      c.on(t => {
        let last = -1;
        lines.forEach((l, i) => {
          if (l[1] !== undefined && t >= l[1]) last = Math.max(last, l[1]);
        });
        let h = '';
        lines.forEach(l => {
          const s = l[1];
          if (s !== undefined && t < s) return;
          const nch = s === undefined ? 1e9 : Math.floor((t - s) * cps),
            done = nch >= l[0].length;
          const fresh = last < 0 || (s !== undefined && s >= last - (l[2] ?? 3.2));
          h += `<div style="min-height:50px;opacity:${fresh ? 1 : 0.5}">${hi(l[0].slice(0, nch))}${done ? '' : '<span class="cur"></span>'}</div>`;
        });
        if (pre._h !== h) {
          pre._h = h;
          pre.innerHTML = h;
        }
      });
      return p;
    },
    // colour marks inside pre text: elements with data-m, lit from t0 to t1
    mark(root, name, t0, t1 = 1e9, rgb = '240,195,106') {
      root.querySelectorAll(`[data-m~="${name}"]`).forEach(e => {
        e.classList.add('hl');
        c.on(t => {
          const a = ease(prog(t, t0, 0.4)) * (1 - ease(prog(t, t1, 0.4)));
          if (a > 0 || e._m === name) {
            e._m = name;
            e.style.background = `rgba(${rgb},${(0.32 * a).toFixed(3)})`;
            e.style.boxShadow = `0 0 0 6px rgba(${rgb},${(0.32 * a).toFixed(3)})`;
          }
        });
      });
    },
  };
  SCENES[n](c);
  ctx = { n, T, fns, c };
  return T.duration;
}
function countdown(left, line) {
  // shown in the strip before speaking starts
  const cd = document.getElementById('count'),
    { T, n } = ctx;
  cd.style.display = 'flex';
  document.getElementById('bar').style.width = '0';
  cd.innerHTML = `<i>${Math.ceil(left)}</i><span>${n + 1}. ${T.title.replace(/^\d+\.\s*/, '')}<br><span style="font-size:32px;color:#97a1b5;font-weight:400">Start with: ${esc(T.lines[line].text)}</span></span>`;
}
function strip(t) {
  // t<0 : countdown
  const { T, n } = ctx,
    $ = i => document.getElementById(i),
    cd = $('count');
  if (t < 0) {
    countdown(-t, 0);
    return;
  }
  cd.style.display = 'none';
  let k = 0;
  T.lines.forEach((l, i) => {
    if (t >= l.start - 0.35) k = i;
  });
  const l = T.lines[k],
    w = l.text.split(' '),
    p = clamp((t - l.start) / (l.end - l.start));
  const upto = p * l.text.length;
  let o = 0,
    h = '';
  for (const x of w) {
    h += (o < upto ? `<b>${esc(x)}</b>` : esc(x)) + ' ';
    o += x.length + 1;
  }
  $('now').innerHTML = h;
  $('next').textContent = T.lines[k + 1]?.text ?? '(end of scene)';
  $('bar').style.width = ((Math.round(p * 10 * (l.end - l.start)) / (10 * (l.end - l.start))) * 100).toFixed(1) + '%';
  $('meta').textContent = `Scene ${n + 1}/${TIMINGS.length} · ${Math.max(0, Math.ceil(T.duration - t))}s left`;
}
function draw(t, guide) {
  const s = Math.max(0, t);
  for (const f of ctx.fns) f(s);
  if (guide) strip(t);
}
function seek(t, guide) {
  draw(t, guide);
  return document.getElementById('stage').innerHTML + (guide ? document.getElementById('strip').innerHTML : '');
}
