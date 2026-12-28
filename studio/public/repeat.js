// Choose when videos are made again and again. The studio says what the rule means and when it comes next.
import { el, icon, iconButton } from '/studio/ui.js';
const DAYS = [1, 2, 3, 4, 5, 6, 0],
  day = (d, w = 'short') => new Date(2024, 0, d || 7).toLocaleDateString('en', { weekday: w }),
  month = (m, w = 'short') => new Date(2024, m - 1, 1).toLocaleDateString('en', { month: w });
const KINDS = [
  ['daily', 'Every day'],
  ['week', 'Days of the week'],
  ['month', 'Days of the month'],
  ['hours', 'Every few hours'],
  ['cron', 'Cron line'],
];
export function repeatForm({ act, when }) {
  const w = when || {},
    root = el('div', 'repeat'),
    kind = el('div', 'seg'),
    body = el('div', 'rule'),
    ends = el('div', 'row'),
    says = el('div', 'says');
  let mode =
      w.type === 'cron'
        ? 'cron'
        : w.type === 'hours'
          ? 'hours'
          : w.type === 'weekly' || w.weekdays?.length
            ? 'week'
            : w.days?.length
              ? 'month'
              : 'daily',
    timer = 0,
    turn = 0;
  const S = {
    times: w.times ? [...w.times] : [w.time || '09:00'],
    weekdays: new Set(w.type === 'weekly' ? [w.day] : w.weekdays || [1]),
    often: w.which ? 'n' + w.which.join() : String(w.weeks || 1),
    start: w.start,
    days: new Set(w.days || [1]),
    months: new Set(w.months || []),
    every: w.every || 6,
    from: w.from || '09:00',
    cron: w.cron || '0 9 * * 1-5',
    end: w.until ? 'until' : w.count ? 'count' : 'never',
    until: w.until || '',
    count: w.count || 10,
  };
  const toggles = (name, list, set, text, label, cls = '') => {
    const g = el('div', 'toggles ' + cls);
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', name);
    for (const v of list) {
      const b = el('button', '', text(v));
      b.type = 'button';
      b.setAttribute('aria-pressed', set.has(v));
      b.setAttribute('aria-label', label(v));
      b.onclick = () => {
        set.has(v) ? set.delete(v) : set.add(v);
        b.setAttribute('aria-pressed', set.has(v));
        look();
      };
      g.append(b);
    }
    return g;
  };
  const line = (text, ...c) => {
      const d = el('div', 'field2');
      d.append(el('span', 'dim', text), ...c);
      return d;
    },
    clock = (v, f, label) => {
      const i = el('input');
      i.type = 'time';
      i.setAttribute('aria-label', label);
      i.value = v;
      i.onchange = () => {
        f(i.value);
        look();
      };
      return i;
    };
  const times = () => {
    const d = el('div', 'row times');
    S.times.forEach((t, k) => {
      const c = el('span', 'timechip');
      c.append(clock(t, v => (S.times[k] = v), `Time ${k + 1}`));
      if (S.times.length > 1)
        c.append(
          iconButton('close', 'Remove ' + t, () => {
            S.times.splice(k, 1);
            draw();
          }),
        );
      d.append(c);
    });
    const a = el('button', '');
    a.type = 'button';
    a.append(icon('plus'), 'Add a time');
    a.onclick = () => {
      const m = Math.max(...S.times.map(t => +t.slice(0, 2)));
      S.times.push(`${String((m + 3) % 24).padStart(2, '0')}:00`);
      draw();
    };
    d.append(a);
    return line('At', d);
  };
  const some = () =>
    line(
      'Months, none chosen means all',
      toggles(
        'Months',
        [...Array(12)].map((_, i) => i + 1),
        S.months,
        m => month(m),
        m => month(m, 'long'),
      ),
    );
  function draw() {
    for (const b of kind.children) b.setAttribute('aria-pressed', b.dataset.k === mode);
    const c = [];
    if (mode === 'week') {
      const s = el('select'),
        o = [
          ['1', 'Every week'],
          ['2', 'Every second week'],
          ['3', 'Every third week'],
          ['4', 'Every fourth week'],
          ['n1', 'The first of the month'],
          ['n2', 'The second of the month'],
          ['n3', 'The third of the month'],
          ['n4', 'The fourth of the month'],
          ['nlast', 'The last of the month'],
        ];
      if (!o.some(x => x[0] === S.often))
        o.push([S.often, /^n/.test(S.often) ? `Of the month: ${S.often.slice(1)}` : `Every ${S.often} weeks`]);
      for (const [k, t] of o) s.append(new Option(t, k));
      s.value = S.often;
      s.setAttribute('aria-label', 'Which weeks');
      s.onchange = () => {
        S.often = s.value;
        S.start = undefined;
        look();
      };
      c.push(
        line(
          'On',
          toggles(
            'Days of the week',
            DAYS,
            S.weekdays,
            d => day(d),
            d => day(d, 'long'),
          ),
        ),
        line('Weeks', s),
      );
    }
    if (mode === 'month')
      c.push(
        line(
          'On day',
          toggles(
            'Days of the month',
            [...Array(31)].map((_, i) => i + 1).concat('last'),
            S.days,
            d => (d === 'last' ? 'Last day' : d),
            d => (d === 'last' ? 'Last day of the month' : 'Day ' + d),
            'grid',
          ),
        ),
      );
    if (mode === 'hours') {
      const s = el('select');
      for (const n of [1, 2, 3, 4, 6, 8, 12]) s.append(new Option(n === 1 ? 'Every hour' : `Every ${n} hours`, n));
      s.value = S.every;
      s.setAttribute('aria-label', 'How often');
      s.onchange = () => {
        S.every = +s.value;
        look();
      };
      c.push(
        line('How often', s),
        line(
          'Starting at',
          clock(S.from, v => (S.from = v), 'Starting at'),
        ),
      );
    }
    if (mode === 'cron') {
      const i = el('input');
      i.value = S.cron;
      i.spellcheck = false;
      i.className = 'mono';
      i.setAttribute('aria-label', 'Cron line');
      i.oninput = () => {
        S.cron = i.value;
        look();
      };
      const h = el('small', 'dim');
      h.append(
        'Minute, hour, day of the month, month, day of the week. For example ',
        el('code', '', '0 9 * * 1-5'),
        ' or ',
        el('code', '', '30 18 1,15 * *'),
        '.',
      );
      c.push(line('Cron line', i), h);
    }
    if (['daily', 'week', 'month'].includes(mode)) c.push(times());
    if (['daily', 'week', 'month'].includes(mode)) c.push(some());
    body.replaceChildren(...c);
    look();
  }
  function finish() {
    const s = el('select');
    for (const [k, t] of [
      ['never', 'Never'],
      ['until', 'After a date'],
      ['count', 'After a number of videos'],
    ])
      s.append(new Option(t, k));
    s.value = S.end;
    s.setAttribute('aria-label', 'Ends');
    const u = el('input'),
      n = el('input');
    u.type = 'date';
    u.value = S.until;
    u.setAttribute('aria-label', 'Last day');
    n.type = 'number';
    n.min = 1;
    n.max = 1000;
    n.value = S.count;
    n.setAttribute('aria-label', 'Number of videos');
    const fit = () => {
      S.end = s.value;
      u.hidden = S.end !== 'until';
      n.hidden = S.end !== 'count';
    };
    s.onchange = () => {
      fit();
      look();
    };
    u.onchange = () => {
      S.until = u.value;
      look();
    };
    n.onchange = n.oninput = () => {
      S.count = +n.value;
      look();
    };
    ends.append(line('Ends', s), u, n);
    fit();
  }
  const sort = s => [...s].sort((a, b) => (a === 'last' ? 1 : b === 'last' ? -1 : a - b));
  function value() {
    const e = S.end === 'until' ? { until: S.until } : S.end === 'count' ? { count: S.count } : {},
      m = S.months.size ? { months: sort(S.months) } : {};
    if (S.end === 'until' && !S.until) throw Error('Choose the last day.');
    if (mode === 'cron') return { type: 'cron', cron: S.cron, ...e };
    if (mode === 'hours') return { type: 'hours', every: S.every, from: S.from, ...e };
    if (mode === 'week') {
      if (!S.weekdays.size) throw Error('Choose at least one day of the week.');
      return {
        type: 'repeat',
        times: S.times,
        weekdays: sort(S.weekdays),
        ...(/^n/.test(S.often)
          ? {
              which: S.often
                .slice(1)
                .split(',')
                .map(x => (x === 'last' ? x : +x)),
            }
          : +S.often > 1
            ? { weeks: +S.often, ...(S.start ? { start: S.start } : {}) }
            : {}),
        ...m,
        ...e,
      };
    }
    if (mode === 'month') {
      if (!S.days.size) throw Error('Choose at least one day of the month.');
      return { type: 'repeat', times: S.times, days: sort(S.days), ...m, ...e };
    }
    return { type: 'repeat', times: S.times, ...m, ...e };
  }
  function look() {
    clearTimeout(timer);
    const t = ++turn;
    timer = setTimeout(async () => {
      try {
        const x = await act('schedule.preview', { when: value() });
        if (t !== turn) return;
        const l = el('ol', 'nexts');
        for (const d of x.next)
          l.append(
            el(
              'li',
              '',
              new Date(d).toLocaleString([], {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
            ),
          );
        const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
        says.replaceChildren(
          el('b', '', x.words),
          el('p', 'dim', x.next.length > 1 ? 'The next times' : 'Only once'),
          l,
          ...(new Date().getTimezoneOffset() !== off(x.zone)
            ? [
                el(
                  'p',
                  'note',
                  `The studio runs in the time zone ${x.zone}, this browser in ${mine}. The rule follows the studio, the list above shows your time. Set TZ in .env to change it.`,
                ),
              ]
            : []),
        );
        says.className = 'says';
      } catch (e) {
        if (t !== turn) return;
        says.className = 'says bad';
        says.replaceChildren(el('p', '', e.message));
      }
    }, 250);
  }
  const off = z => {
    const d = new Date();
    d.setMilliseconds(0);
    try {
      return Math.round((d - new Date(d.toLocaleString('en-US', { timeZone: z }))) / 6e4) + d.getTimezoneOffset();
    } catch {
      return d.getTimezoneOffset();
    }
  };
  for (const [k, t] of KINDS) {
    const b = el('button', '', t);
    b.type = 'button';
    b.dataset.k = k;
    b.onclick = () => {
      mode = k;
      draw();
    };
    kind.append(b);
  }
  says.setAttribute('aria-live', 'polite');
  finish();
  root.append(kind, body, ends, says);
  draw();
  return { node: root, value };
}
