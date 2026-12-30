// The studio's own controls. Pages create ordinary <select>, <input> and so on; enhance() dresses them, so values, events and labels work as usual.
import * as Dates from '/engine/dates.mjs';
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
export const make = (tag, cls, props = {}, ...kids) => {
  const e = Object.assign(el(tag, cls), props);
  e.append(...kids);
  return e;
};
let uid = 0;
// Small drawings instead of letters, so every design can color them
const PATHS = {
  video: 'M3 5h14v10H3zM8.500 7.800v4.400l3.800-2.200z',
  text: 'M5 3h7l3 3v11H5zM7.500 9h5M7.500 12h5',
  box: 'M10 2.500l6.500 3.700v7.600L10 17.500l-6.500-3.700V6.200zM3.500 6.200L10 10l6.500-3.800M10 10v7.500',
  plug: 'M7 3v4M13 3v4M5 7h10v3a5 5 0 0 1-10 0zM10 15v3',
  grid: 'M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM11 11h5v5h-5z',
  rows: 'M4 5.500h12M4 10h12M4 14.500h12',
  ai: 'M10 2.500l1.800 4.700 4.700 1.800-4.700 1.800L10 15.500l-1.800-4.700L3.500 9l4.700-1.800zM15.800 13.500l.8 1.900 1.900.8-1.900.8-.8 1.900-.8-1.900-1.900-.8 1.900-.8z',
  clip: 'M15.500 9.500l-5.800 5.800a3.400 3.400 0 01-4.800-4.800l6.300-6.300a2.300 2.300 0 013.200 3.200l-6.200 6.200a1.100 1.100 0 01-1.600-1.600L12 6.700',
  copy: 'M7 7h9v9H7zM4 13V4h9',
  down: 'M5 8l5 5 5-5',
  search: 'M9 3a6 6 0 104 10.5L17 17M9 3a6 6 0 014 10.5',
  pen: 'M4 16l1-3.500L13.500 4l2.500 2.500L7.500 15zM11.800 5.700l2.500 2.500',
  close: 'M5 5l10 10M15 5L5 15',
  more: 'M4.5 10h.01M10 10h.01M15.5 10h.01',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  folder: 'M3 6a1 1 0 011-1h4l2 2h6a1 1 0 011 1v7a1 1 0 01-1 1H4a1 1 0 01-1-1z',
  calendar: 'M4 5h12v11H4zM4 8.5h12M7 3v3M13 3v3',
  job: 'M4 7h12v9H4zM8 7V4.500h4V7M4 11h12',
  clock: 'M10 3a7 7 0 100 14 7 7 0 000-14M10 6v4l3 2',
  info: 'M10 2.5a7.5 7.5 0 100 15 7.5 7.5 0 000-15M10 9v5M10 6.2v.3',
  up: 'M10 16V5M5.5 9.5L10 5l4.5 4.5',
  menu: 'M3 6h14M3 10h14M3 14h14',
  chat: 'M4 4h12v9H9l-4 3v-3H4z',
  sun: 'M10 6.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7M10 2v1.5M10 16.5V18M2 10h1.5M16.5 10H18M4.3 4.3l1 1M14.7 14.7l1 1M4.3 15.7l1-1M14.7 5.3l1-1',
  moon: 'M15.5 12A6.5 6.5 0 018 4.5a6.5 6.5 0 107.5 7.5z',
  auto: 'M10 3a7 7 0 100 14zM10 3a7 7 0 010 14',
  check: 'M4 10.5l4 4 8-9',
  left: 'M12 5l-5 5 5 5',
  right: 'M8 5l5 5-5 5',
  mic: 'M10 3a2.300 2.300 0 00-2.300 2.300v4.400a2.300 2.300 0 004.600 0V5.300A2.300 2.300 0 0010 3M5 9.500a5 5 0 0010 0M10 14.500V17M7.500 17h5',
  sound: 'M4 8v4h3l4 3V5L7 8zM14 7.5a4 4 0 010 5',
  play: 'M6 4l10 6-10 6z',
  picture: 'M3 4h14v12H3zM3 13l4-4 3.500 3.500L13 10l4 4M13 7.500h.01',
  pause: 'M7 4v12M13 4v12',
  full: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4',
  eye: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM10 8a2 2 0 100 4 2 2 0 000-4',
  snap: 'M5 3v7a5 5 0 0010 0V3h-3v7a2 2 0 01-4 0V3zM5 6h3M12 6h3',
  fit: 'M3 4v12M17 4v12M6 10h8M8 8l-2 2 2 2M12 8l2 2-2 2',
  rows: 'M3 5h14M3 9h14M3 15h14',
  keys: 'M2 6h16v8H2zM5 9h.01M8 9h.01M11 9h.01M14 9h.01M6 12h8',
  noeye: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM4 16L16 4',
  lock: 'M5 9h10v8H5zM7 9V6.500a3 3 0 016 0V9',
  unlock: 'M5 9h10v8H5zM7 9V6.500a3 3 0 015.800-1',
  mute: 'M4 8v4h3l4 3V5L7 8zM14 8l4 4M18 8l-4 4',
  user: 'M10 10a3 3 0 100-6 3 3 0 000 6M4 17c.6-3.4 3-5 6-5s5.400 1.600 6 5',
};
export function icon(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('class', 'icon i-' + n);
  s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATHS[n]);
  s.append(p);
  return s;
}
// Load a page into a frame without a step in the browser's history, which Back would go to first
export function load(frame, url) {
  if (frame.contentWindow) frame.contentWindow.location.replace(new URL(url, location.href));
  else frame.src = url;
}
export const iconButton = (n, label, f, cls = '') => {
  const b = el('button', 'iconbtn ' + cls);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(icon(n));
  if (f) b.onclick = f;
  return b;
};
// A panel that opens at a control: in the top layer, so it also works inside dialogs
function pop(anchor, content, { cls = '', onclose, width } = {}) {
  document.querySelectorAll('.pop').forEach(p => p !== content.closest?.('.pop') && p.hidePopover?.());
  const p = make('div', 'pop ' + cls, { popover: 'auto' }, content);
  (anchor.closest('dialog') || document.body).append(p);
  const place = () => {
    const r = anchor.getBoundingClientRect(),
      phone = innerWidth < 600;
    p.classList.toggle('sheetpop', phone);
    if (phone) {
      p.style.cssText = '';
      return;
    }
    p.style.minWidth = (width || r.width) + 'px';
    p.style.maxHeight = '';
    const h = p.offsetHeight,
      below = innerHeight - r.bottom - 10,
      above = r.top - 10,
      up = h > below && above > below;
    p.style.maxHeight = Math.min(560, up ? above : below) + 'px';
    p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + 'px';
    // Above its control it keeps its lower edge when a search makes the list shorter
    p.style.top = up ? 'auto' : r.bottom + 4 + 'px';
    p.style.bottom = up ? innerHeight - r.top + 4 + 'px' : 'auto';
  };
  p.showPopover();
  place();
  addEventListener('resize', place);
  p.addEventListener('toggle', e => {
    if (e.newState === 'closed') {
      removeEventListener('resize', place);
      p.remove();
      onclose?.();
    }
  });
  return p;
}
// ---- dropdown
const proto = (o, k) => Object.getOwnPropertyDescriptor(o, k);
function select(s) {
  const w = el('span', 'pick'),
    b = el('button', 'pickbtn'),
    t = el('span'),
    id = 'list' + ++uid;
  b.type = 'button';
  b.setAttribute('role', 'combobox');
  b.setAttribute('aria-haspopup', 'listbox');
  b.setAttribute('aria-expanded', 'false');
  b.append(t, icon('down'));
  s.before(w);
  w.append(s, b);
  s.tabIndex = -1;
  s.setAttribute('aria-hidden', 'true');
  const name = () => {
    const l =
      s.getAttribute('aria-label') ||
      [...s.labels]
        .map(l =>
          [...l.childNodes]
            .filter(n => !n.contains(s))
            .map(n => n.textContent)
            .join(' '),
        )
        .join(' ')
        .trim();
    if (l) b.setAttribute('aria-label', `${l}: ${t.textContent}`);
  };
  const sync = () => {
    t.textContent = s.selectedOptions[0]?.textContent || '';
    b.disabled = s.disabled;
    w.hidden = s.hidden;
    name();
  };
  for (const k of ['value', 'selectedIndex']) {
    const d = proto(HTMLSelectElement.prototype, k);
    Object.defineProperty(s, k, {
      configurable: true,
      get() {
        return d.get.call(s);
      },
      set(v) {
        d.set.call(s, v);
        sync();
      },
    });
  }
  new MutationObserver(sync).observe(s, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'aria-label'],
  });
  s.addEventListener('change', sync);
  s.addEventListener('focus', () => b.focus());
  let p = null;
  const close = () => p?.hidePopover();
  function open() {
    if (p || s.disabled) return p && close();
    const all = [...s.options].filter(o => !o.hidden),
      ul = make('ul', 'options', { id });
    ul.setAttribute('role', 'listbox');
    let at = Math.max(0, all.indexOf(s.selectedOptions[0])),
      shown = all;
    const free = s.dataset.free, // also takes a value that is not in the list
      q =
        all.length > 9 || free
          ? make('input', 'find', { type: 'search', placeholder: free ? 'Search, or type a name' : 'Search' })
          : null;
    const mark = () => {
      [...ul.children].forEach((l, i) => l.classList.toggle('at', i === at));
      const l = ul.children[at];
      l?.scrollIntoView({ block: 'nearest' });
      (q || b).setAttribute('aria-activedescendant', l?.id || '');
    };
    const fill = () => {
      const w = (q?.value || '').toLowerCase().split(/\s+/).filter(Boolean);
      shown = all.filter(o => w.every(x => `${o.textContent} ${free ? o.value : ''}`.toLowerCase().includes(x)));
      const own = q?.value.trim();
      if (free && own && !all.some(o => o.value === own)) shown.push(new Option(`Use "${own}"`, own));
      ul.replaceChildren(
        ...shown.map((o, i) => {
          const l = el('li', '', o.textContent);
          l.id = `${id}-${i}`;
          l.setAttribute('role', 'option');
          l.setAttribute('aria-selected', o.selected);
          if (o.disabled) l.setAttribute('aria-disabled', 'true');
          l.onpointermove = () => {
            if (at !== i) {
              at = i;
              mark();
            }
          };
          l.onclick = () => take(i);
          return l;
        }),
      );
      if (!shown.length) ul.append(el('li', 'none', 'Nothing found'));
      at = w.length ? 0 : Math.max(0, shown.indexOf(s.selectedOptions[0]));
      mark();
    };
    const take = i => {
      const o = shown[i];
      if (!o || o.disabled) return;
      if (!o.parentNode) s.append(new Option(o.value, o.value));
      const other = s.value !== o.value;
      s.value = o.value;
      close();
      b.focus();
      if (other) {
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    keys = e => {
      const n = shown.length;
      if (
        ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(e.key) &&
        !(q && ['Home', 'End'].includes(e.key))
      ) {
        e.preventDefault();
        at =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : Math.max(0, Math.min(n - 1, at + { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key]));
        mark();
      } else if (e.key === 'Enter' || (e.key === ' ' && !q)) {
        e.preventDefault();
        e.stopPropagation();
        take(at);
      } else if (e.key === 'Tab') {
        close();
      } else if (!q && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        const c = e.key.toLowerCase(),
          k = [...shown.keys()].map(i => (at + 1 + i) % n).find(i => shown[i].textContent.toLowerCase().startsWith(c));
        if (k >= 0) {
          at = k;
          mark();
        }
      }
    };
    const box = el('div', 'pickbox');
    if (q) {
      q.oninput = fill;
      q.onkeydown = e => {
        keys(e);
        e.stopPropagation();
      };
      q.setAttribute('aria-label', 'Search');
      box.append(q);
    }
    box.append(ul);
    b.setAttribute('aria-expanded', 'true');
    b.setAttribute('aria-controls', id);
    p = pop(w, box, {
      onclose() {
        p = null;
        keys = null;
        b.setAttribute('aria-expanded', 'false');
        b.removeAttribute('aria-activedescendant');
      },
    });
    fill();
    q?.focus();
  }
  let keys = null,
    downOpen = false;
  b.onpointerdown = () => (downOpen = !!p);
  b.onclick = () => {
    if (downOpen) {
      downOpen = false;
      return;
    }
    open();
  };
  b.onkeydown = e => {
    if (p && keys) return keys(e);
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      open();
    }
  };
  sync();
}
// ---- number with - and +
function number(i) {
  const w = el('span', 'num');
  i.before(w);
  const go = k => () => {
    const st = +i.step || 1,
      v = i.value === '' ? +i.min || 0 : +i.value + k * st;
    i.value = +Math.max(i.min === '' ? -Infinity : +i.min, Math.min(i.max === '' ? Infinity : +i.max, v)).toFixed(4);
    i.dispatchEvent(new Event('input', { bubbles: true }));
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const a = iconButton('minus', 'Less', go(-1)),
    b = iconButton('plus', 'More', go(1));
  a.tabIndex = b.tabIndex = -1;
  w.append(a, i, b);
  i.inputMode = 'decimal';
  const sync = () => {
    w.hidden = i.hidden;
    a.disabled = b.disabled = i.disabled;
  };
  new MutationObserver(sync).observe(i, { attributes: true, attributeFilter: ['hidden', 'disabled'] });
  sync();
}
// ---- slider: the filled part is a CSS value
function range(i) {
  const f = () =>
      i.style.setProperty('--p', (((i.value - (+i.min || 0)) / ((+i.max || 100) - (+i.min || 0))) * 100 || 0) + '%'),
    d = proto(HTMLInputElement.prototype, 'value');
  Object.defineProperty(i, 'value', {
    configurable: true,
    get() {
      return d.get.call(i);
    },
    set(v) {
      d.set.call(i, v);
      f();
    },
  });
  i.addEventListener('input', f);
  new MutationObserver(f).observe(i, { attributes: true, attributeFilter: ['min', 'max'] });
  f();
}
function search(i) {
  const w = el('span', 'search'),
    typing = document.activeElement === i;
  i.before(w);
  const x = iconButton('close', 'Clear', () => {
      i.value = '';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.focus();
      f();
    }),
    f = () => (x.hidden = !i.value);
  w.append(icon('search'), i, x);
  // Moving a field takes the focus from it
  if (typing) i.focus();
  i.addEventListener('input', f);
  f();
}
// ---- date and time
const two = v => String(v).padStart(2, '0');
function wheel(values, cur, label, f) {
  const u = make('ul', 'wheel options');
  u.setAttribute('role', 'listbox');
  u.setAttribute('aria-label', label);
  u.tabIndex = 0;
  const put = (v, quiet) => {
    cur = v;
    [...u.children].forEach((l, i) => {
      l.setAttribute('aria-selected', values[i] === v);
      if (values[i] === v) l.scrollIntoView({ block: 'nearest' });
    });
    if (!quiet) f(v);
  };
  u.append(
    ...values.map(v => {
      const l = el('li', '', two(v));
      l.setAttribute('role', 'option');
      l.onclick = () => put(v);
      return l;
    }),
  );
  u.onkeydown = e => {
    const k = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (k) {
      e.preventDefault();
      const i = values.indexOf(cur);
      put(values[(i + k + values.length) % values.length]);
    }
  };
  setTimeout(() => put(cur, true));
  return u;
}
function moment(i) {
  const day = i.type === 'date',
    full = day || i.type === 'datetime-local',
    at = v => new Date(day ? v + 'T00:00' : v),
    d = proto(HTMLInputElement.prototype, 'value'),
    w = el('span', 'pick'),
    b = el('button', 'pickbtn'),
    t = el('span');
  b.type = 'button';
  b.append(t, icon(full ? 'calendar' : 'clock'));
  i.before(w);
  w.append(i, b);
  i.tabIndex = -1;
  i.setAttribute('aria-hidden', 'true');
  const show = () => {
    const v = d.get.call(i);
    t.textContent = !v ? 'Choose' : full ? (day ? Dates.day : Dates.moment)(at(v)) : v;
    w.hidden = i.hidden;
    b.setAttribute('aria-label', `${day ? 'Date' : full ? 'Date and time' : 'Time'}: ${t.textContent}`);
  };
  Object.defineProperty(i, 'value', {
    configurable: true,
    get() {
      return d.get.call(i);
    },
    set(v) {
      d.set.call(i, v);
      show();
    },
  });
  new MutationObserver(show).observe(i, { attributes: true, attributeFilter: ['hidden'] });
  i.addEventListener('input', show);
  show();
  b.onclick = () => {
    const now = new Date(Date.now() + 36e5),
      v = i.value;
    let D = full ? (v ? at(v) : now) : null,
      h = full ? D.getHours() : +(v || '09:00').slice(0, 2),
      m = full ? D.getMinutes() : +(v || '09:00').slice(3, 5),
      Y = D?.getFullYear(),
      M = D?.getMonth();
    if (full && !v) m = 0;
    const box = el('div', 'moment'),
      cal = el('div', 'cal');
    const put = () => {
      i.value = full
        ? `${D.getFullYear()}-${two(D.getMonth() + 1)}-${two(D.getDate())}${day ? '' : `T${two(h)}:${two(m)}`}`
        : `${two(h)}:${two(m)}`;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const month = () => {
      const f = new Date(Y, M, 1),
        n = new Date(Y, M + 1, 0).getDate(),
        lead = (f.getDay() + 6) % 7,
        head = el('div', 'calhead'),
        g = el('div', 'days'),
        step = k => () => {
          M += k;
          const x = new Date(Y, M, 1);
          Y = x.getFullYear();
          M = x.getMonth();
          month();
        };
      head.append(
        iconButton('left', 'Previous month', step(-1)),
        el('b', '', f.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })),
        iconButton('right', 'Next month', step(1)),
      );
      for (let k = 1; k <= 7; k++)
        g.append(el('span', 'dim', new Date(2024, 0, k).toLocaleDateString('en-GB', { weekday: 'narrow' })));
      for (let k = 0; k < lead; k++) g.append(el('span'));
      for (let k = 1; k <= n; k++) {
        const c = el('button', '', String(k)),
          x = new Date(Y, M, k);
        c.type = 'button';
        c.setAttribute('aria-label', x.toLocaleDateString('en-GB', { dateStyle: 'full' }));
        c.setAttribute('aria-pressed', x.toDateString() === D.toDateString());
        if (x < new Date(new Date().setHours(0, 0, 0, 0))) c.disabled = true;
        c.onclick = () => {
          D = x;
          put();
          month();
        };
        g.append(c);
      }
      cal.replaceChildren(head, g);
    };
    if (full) {
      month();
      box.append(cal);
    }
    const mins = [...Array(12).keys()].map(x => x * 5);
    if (!mins.includes(m)) {
      mins.push(m);
      mins.sort((a, b) => a - b);
    }
    const tm = el('div', 'clockpick');
    tm.append(
      wheel([...Array(24).keys()], h, 'Hour', v => {
        h = v;
        put();
      }),
      wheel(mins, m, 'Minute', v => {
        m = v;
        put();
      }),
    );
    if (!day) box.append(tm);
    if (!v) put();
    pop(w, box, { width: full ? 300 : 140, onclose: () => b.focus() });
  };
}
// ---- color
const SWATCHES = [
  '#ffffff',
  '#f4e7c5',
  '#ffcc33',
  '#ff9f43',
  '#ff6b6b',
  '#ff5fa2',
  '#b388ff',
  '#5b8cff',
  '#36c5f0',
  '#2ecc9a',
  '#8bd450',
  '#9aa4b8',
  '#4a5268',
  '#1b2130',
  '#000000',
];
function color(i) {
  const w = el('span', 'pick'),
    b = el('button', 'pickbtn'),
    dot = el('i', 'dot'),
    t = el('span'),
    d = proto(HTMLInputElement.prototype, 'value');
  b.type = 'button';
  b.append(dot, t, icon('down'));
  i.before(w);
  w.append(i, b);
  i.tabIndex = -1;
  i.setAttribute('aria-hidden', 'true');
  const show = () => {
    const v = d.get.call(i);
    dot.style.background = v;
    t.textContent = v;
    b.setAttribute('aria-label', 'Color: ' + v);
  };
  Object.defineProperty(i, 'value', {
    configurable: true,
    get() {
      return d.get.call(i);
    },
    set(v) {
      d.set.call(i, v);
      show();
    },
  });
  i.addEventListener('change', show);
  show();
  b.onclick = () => {
    const box = el('div', 'colors'),
      g = el('div', 'swatches'),
      hex = make('input', '', { value: i.value, maxLength: 7, spellcheck: false });
    hex.setAttribute('aria-label', 'Color as #rrggbb');
    const put = v => {
      i.value = v;
      hex.value = v;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    };
    for (const s of SWATCHES) {
      const c = make('button', 'swatch', { type: 'button' });
      c.style.background = s;
      c.setAttribute('aria-label', s);
      c.onclick = () => put(s);
      g.append(c);
    }
    hex.onchange = e => {
      e.stopPropagation();
      if (/^#[0-9a-f]{6}$/i.test(hex.value)) put(hex.value.toLowerCase());
    };
    box.append(g, hex);
    pop(w, box, { width: 220, onclose: () => b.focus() });
  };
}
// ---- file: choose or drop
function file(i) {
  const w = el('span', 'drop'),
    b = el('button', '', i.multiple ? 'Choose files' : 'Choose a file'),
    t = el('span', 'dim', i.multiple ? 'or drop them here' : 'or drop it here');
  b.type = 'button';
  i.before(w);
  w.append(i, b, t);
  i.tabIndex = -1;
  const show = () =>
    (t.textContent = i.files.length
      ? [...i.files]
          .map(f => f.name)
          .slice(0, 3)
          .join(', ') + (i.files.length > 3 ? ` and ${i.files.length - 3} more` : '')
      : i.multiple
        ? 'or drop them here'
        : 'or drop it here');
  b.onclick = () => i.click();
  i.addEventListener('change', show);
  i.addEventListener('reset', show);
  const d = proto(HTMLInputElement.prototype, 'value');
  Object.defineProperty(i, 'value', {
    configurable: true,
    get() {
      return d.get.call(i);
    },
    set(v) {
      d.set.call(i, v);
      show();
    },
  });
  w.ondragover = e => {
    e.preventDefault();
    w.classList.add('over');
  };
  w.ondragleave = () => w.classList.remove('over');
  w.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    w.classList.remove('over');
    const x = new DataTransfer();
    [...e.dataTransfer.files].slice(0, i.multiple ? 999 : 1).forEach(f => x.items.add(f));
    if (!x.files.length) return;
    i.files = x.files;
    i.dispatchEvent(new Event('change', { bubbles: true }));
    show();
  };
}
const DRESS = { range, number, search, time: moment, 'datetime-local': moment, date: moment, color, file };
const dress = e => {
  if (e.dataset.ui || e.dataset.plain !== undefined) return;
  const f = e.tagName === 'SELECT' ? select : DRESS[e.type];
  if (f && !(e.type === 'file' && e.hidden)) {
    e.dataset.ui = '1';
    f(e);
  }
};
// Sound and video get the studio's own buttons, below the picture
function player(m) {
  m.controls = false;
  const film = m.tagName === 'VIDEO',
    bar = el('div', 'playbar'),
    name = film ? 'video' : 'sound',
    time = el('span', 'num'),
    pos = make('input', '', { type: 'range', min: 0, max: 1, step: 0.01, value: 0 }),
    vol = make('input', 'vol', { type: 'range', min: 0, max: 1, step: 0.05, value: m.volume }),
    f = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
    toggle = () => (m.paused ? m.play().catch(() => {}) : m.pause()),
    b = iconButton('play', 'Play ' + name, toggle),
    mute = iconButton('sound', 'Mute', () => (m.muted = !m.muted));
  let held = false;
  pos.setAttribute('aria-label', 'Position in the ' + name);
  vol.setAttribute('aria-label', 'Volume');
  const swap = (b, i, t) => {
      b.replaceChildren(icon(i));
      b.title = t;
      b.setAttribute('aria-label', t);
    },
    show = () => {
      const d = Number.isFinite(m.duration) ? m.duration : 0;
      pos.max = d || 1;
      if (!held) pos.value = m.currentTime;
      time.textContent = `${f(m.currentTime)} of ${f(d)}`;
    };
  for (const e of ['timeupdate', 'durationchange', 'seeked', 'emptied', 'loadedmetadata']) m.addEventListener(e, show);
  for (const e of ['play', 'pause', 'ended', 'emptied'])
    m.addEventListener(e, () => swap(b, m.paused ? 'play' : 'pause', (m.paused ? 'Play ' : 'Pause ') + name));
  m.addEventListener('volumechange', () => {
    swap(mute, m.muted ? 'mute' : 'sound', m.muted ? 'Sound on' : 'Mute');
    vol.value = m.muted ? 0 : m.volume;
  });
  pos.oninput = () => {
    held = true;
    m.currentTime = +pos.value;
  };
  pos.onchange = () => (held = false);
  vol.oninput = () => {
    m.volume = +vol.value;
    m.muted = !m.volume;
  };
  if (film) m.addEventListener('click', toggle);
  bar.append(b, pos, time, mute, vol);
  if (film && m.requestFullscreen) {
    const w = iconButton('full', 'Full screen', () => m.requestFullscreen().catch(() => {}));
    m.addEventListener('fullscreenchange', () => (m.controls = document.fullscreenElement === m));
    bar.append(w);
  }
  m.after(bar);
  show();
}
// The buttons of a dialog: side by side with the main one at the right, or, where they do not fit, below each other with the main one on top
const sized = new ResizeObserver(l => {
  for (const { target: m } of l) {
    m.classList.remove('stack');
    const b = [...m.children].filter(b => b.offsetParent);
    m.classList.toggle('stack', b.length > 1 && b.some(x => x.offsetTop > b[0].offsetTop + b[0].offsetHeight / 2));
  }
});
const tidy = m => sized.observe(m);
export function enhance(root) {
  const all = r => {
    if (r.nodeType !== 1) return;
    if (r.matches('dialog menu')) tidy(r);
    r.querySelectorAll('dialog menu').forEach(tidy);
    if (r.matches('select,input')) dress(r);
    r.querySelectorAll('select,input').forEach(dress);
    if (r.matches('audio[controls],video[controls]')) player(r);
    r.querySelectorAll('audio[controls],video[controls]').forEach(player);
  };
  all(root);
  new MutationObserver(l => {
    for (const m of l) for (const n of m.addedNodes) if (n.isConnected) all(n);
  }).observe(root, { childList: true, subtree: true });
}
// ---- questions instead of confirm() and prompt()
// A question with several answers: [[value, text, class]]; Escape means the last one
export function choose(text, { title, answers }) {
  return new Promise(ok => {
    const d = el('dialog', 'question'),
      f = el('form'),
      m = el('menu');
    f.method = 'dialog';
    f.append(el('h2', '', title), el('p', '', text));
    let r = answers.at(-1)[0];
    for (const [v, t, c] of [...answers].reverse()) {
      const b = make('button', c || '', { type: 'button', textContent: t });
      b.onclick = () => {
        r = v;
        d.close();
      };
      m.append(b);
    }
    f.append(m);
    d.append(f);
    document.body.append(d);
    d.onclose = () => {
      d.remove();
      ok(r);
    };
    d.showModal();
    m.lastChild.focus();
  });
}
export function ask(
  text,
  { title, yes = 'Continue', no = 'Cancel', danger, input, value = '', most, more, note } = {},
) {
  return new Promise(ok => {
    const d = el('dialog', 'question'),
      f = el('form');
    f.method = 'dialog';
    let i;
    if (title) f.append(el('h2', '', title));
    if (text) f.append(el('p', '', text));
    if (input !== undefined) {
      const l = el('label', 'field', input);
      i = make('input', '', { value, required: true, autocomplete: 'off', ...(most ? { maxLength: most } : {}) });
      l.append(i);
      f.append(l);
    }
    if (more) f.append(more);
    if (note) f.append(el('p', 'dim', note));
    const m = el('menu'),
      a = make('button', '', { type: 'button', textContent: no }),
      b = make('button', danger ? 'danger' : 'primary', { textContent: yes });
    m.append(a, b);
    f.append(m);
    d.append(f);
    document.body.append(d);
    let r = false;
    a.onclick = () => d.close();
    f.onsubmit = e => {
      e.preventDefault();
      r = i ? i.value.trim() : true;
      d.close();
    };
    d.onclose = () => {
      d.remove();
      ok(r);
    };
    d.showModal();
    (i || (danger ? a : b)).focus();
    i?.select();
  });
}
// A menu at a button: [{text, icon, danger, run}] or null for a line
export function menu(anchor, items) {
  const u = el('ul', 'options menu');
  u.setAttribute('role', 'menu');
  let p;
  for (const x of items.filter(x => x !== undefined && x !== false)) {
    if (x === null) {
      u.append(el('li', 'line'));
      continue;
    }
    // A title for what follows, with a note when it cannot be used
    if (x.head) {
      const h = el('li', 'head');
      h.append(el('b', '', x.head));
      if (x.note) h.append(el('span', '', x.note));
      u.append(h);
      continue;
    }
    const l = el('li'),
      b = el('button', x.danger ? 'danger' : '', x.keys ? '' : x.text);
    if (x.keys) b.append(el('span', '', x.text), el('kbd', '', x.keys));
    b.type = 'button';
    b.setAttribute('role', x.on === undefined ? 'menuitem' : 'menuitemradio');
    if (x.on !== undefined) b.setAttribute('aria-checked', !!x.on);
    if (x.title) b.title = x.title;
    if (x.about) b.append(el('small', '', x.about));
    b.disabled = !!x.off;
    b.onclick = () => {
      p.hidePopover();
      x.run();
    };
    l.append(b);
    u.append(l);
  }
  u.onkeydown = e => {
    const l = [...u.querySelectorAll('button:not(:disabled)')],
      i = l.indexOf(document.activeElement),
      k = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (k) {
      e.preventDefault();
      e.stopPropagation();
      l[(i + k + l.length) % l.length].focus();
    }
  };
  p = pop(anchor, u, {
    width: 190,
    onclose() {
      const a = document.activeElement;
      if (!a || a === document.body || u.contains(a)) anchor.focus?.();
    },
  });
  (u.querySelector('[aria-checked=true]') || u.querySelector('button'))?.focus();
}
// A long list to choose from, with a search: [{id, name, note}]
// free: also takes a name that is not in the list
export function chooser(anchor, { label, items, value, take, free }) {
  const w = el('div', 'chooser'),
    q = el('input', 'find'),
    u = el('ul', 'options menu'),
    b = l => l.querySelector('button');
  q.type = 'search';
  q.placeholder = free ? 'Search, or type a name' : 'Search';
  q.setAttribute('aria-label', label);
  for (const x of items) {
    const l = el('li'),
      c = el('button');
    c.type = 'button';
    c.append(el('span', '', x.name), el('small', '', x.note || ''));
    c.title = x.id;
    if (x.id === value) c.setAttribute('aria-current', 'true');
    c.onclick = () => {
      p.hidePopover();
      take(x.id);
    };
    l.append(c);
    u.append(l);
  }
  const none = el('p', 'dim', 'Nothing found');
  none.hidden = true;
  w.append(q, u, none);
  const all = [...u.children],
    use = el('li'),
    shown = () => [...u.children].filter(l => !l.hidden);
  if (free) {
    const c = el('button');
    c.type = 'button';
    c.onclick = () => {
      p.hidePopover();
      take(q.value.trim());
    };
    use.append(c);
    use.hidden = true;
    u.append(use);
  }
  q.oninput = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    all.forEach((l, i) => {
      const t = `${items[i].name} ${items[i].id} ${items[i].note || ''}`.toLowerCase();
      l.hidden = !words.every(x => t.includes(x));
    });
    if (free) {
      const own = q.value.trim();
      use.hidden = !own || items.some(x => x.id === own);
      b(use).textContent = `Use "${own}"`;
    }
    none.hidden = all.some(l => !l.hidden);
  };
  w.onkeydown = e => {
    const l = shown(),
      i = l.findIndex(x => b(x) === document.activeElement),
      k = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (k && l.length) {
      e.preventDefault();
      if (i + k < 0) q.focus();
      else b(l[Math.min(l.length - 1, i + k)]).focus();
    } else if (e.key === 'Enter' && document.activeElement === q && l[0]) {
      e.preventDefault();
      b(l[0]).click();
    }
  };
  const p = pop(anchor, w, {
    width: 340,
    onclose() {
      const a = document.activeElement;
      if (!a || a === document.body || w.contains(a)) anchor.focus?.();
    },
  });
  q.focus();
}
// A bar between two parts of the page: drag it, or use the arrow keys; a double-click brings back the usual size. The size is remembered in this browser.
export function resizer(at, { name, label, side, min, max, size, changed }) {
  const flat = side === 'top',
    b = el('div', `sizer ${side}`),
    root = document.documentElement.style,
    key = 'size:' + name,
    set = (v, keep = true) => {
      if (v === null) {
        root.removeProperty('--' + name);
        localStorage.removeItem(key);
      } else {
        v = Math.round(Math.max(min, Math.min(max(), v)));
        root.setProperty('--' + name, v + 'px');
        if (keep) localStorage.setItem(key, v);
      }
      changed?.();
    };
  b.setAttribute('role', 'separator');
  b.setAttribute('aria-orientation', flat ? 'horizontal' : 'vertical');
  b.setAttribute('aria-label', label);
  b.title = `${label}. Drag; double-click for the usual size.`;
  b.tabIndex = 0;
  const sign = side === 'right' ? 1 : -1; // on which side of the bar the thing lies that gets larger
  b.onpointerdown = e => {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    const a = flat ? e.clientY : e.clientX,
      s = size();
    let moved = false;
    b.setPointerCapture(e.pointerId);
    b.classList.add('on');
    b.onpointermove = v => {
      const d = (flat ? v.clientY : v.clientX) - a;
      if (Math.abs(d) > 2) moved = true;
      if (moved) set(s + sign * d);
    };
    b.onpointerup = b.onpointercancel = () => {
      b.onpointermove = b.onpointerup = b.onpointercancel = null;
      b.classList.remove('on');
    };
  };
  b.ondblclick = () => set(null);
  b.onkeydown = e => {
    const k = (flat ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[e.key];
    if (!k && e.key !== 'Home') return;
    e.preventDefault();
    e.stopPropagation();
    set(k ? size() + sign * k * (e.shiftKey ? 60 : 15) : null);
  };
  const old = +localStorage.getItem(key);
  if (old) root.setProperty('--' + name, old + 'px');
  at.append(b);
  return b;
}
// A place on the page to open a menu at. On Linux the right-click arrives while the button is still down, and letting go would close the menu, so whenUp() waits for that.
export const point = (e, back) => ({
  closest: () => null,
  getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0 }),
  focus: () => back?.focus?.({ preventScroll: true }),
});
export const whenUp = (e, f) =>
  e.buttons ? addEventListener('pointerup', () => setTimeout(f), { once: true, capture: true }) : f();
// go = {text, run}: a button in the message, such as Undo
export function toast(text, bad, go) {
  let t = document.getElementById('toast');
  if (!t) {
    t = el('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.popover = 'manual';
    document.body.append(t);
  }
  t.textContent = text;
  if (go) {
    const b = el('button', '', go.text);
    b.onclick = () => {
      t.hidePopover?.();
      go.run();
    };
    t.append(b);
  }
  t.className = bad ? 'bad' : '';
  t.hidePopover?.();
  t.showPopover?.();
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.hidePopover?.(), go ? 9000 : bad ? 7000 : 3500);
}
// ---- design and light or dark
const dark = matchMedia('(prefers-color-scheme: dark)');
let look = { design: localStorage.design || 'default', mode: localStorage.mode || 'system' };
export const getLook = () => ({ ...look, dark: look.mode === 'dark' || (look.mode === 'system' && dark.matches) });
export function setLook(x) {
  look = { ...look, ...x };
  localStorage.design = look.design;
  localStorage.mode = look.mode;
  const r = document.documentElement;
  r.dataset.design = look.design;
  r.dataset.mode = getLook().dark ? 'dark' : 'light';
  dispatchEvent(new Event('look'));
}
dark.addEventListener('change', () => setLook({}));
setLook({});
export const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
