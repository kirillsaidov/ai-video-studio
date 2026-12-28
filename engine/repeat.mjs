// @ts-check
// When a planned video is made: rules a person can choose in the page or say to an AI, and cron lines. Times are in the time zone of the studio.
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
export const TYPES = ['now', 'once', 'daily', 'weekly', 'hours', 'repeat', 'cron'],
  repeats = w => !['now', 'once'].includes(w?.type);
export const HELP = `{"type":"now"}, {"type":"once","at":"2027-01-05T09:00"}, or a rule that repeats:
    {"type":"repeat","times":["09:00","18:00"],"weekdays":[1,4]} on chosen days of the week (0 = Sunday), or without weekdays every day
    with weekdays also "weeks":2 for every second week ("start":"2027-01-04" is a day in the first one; left out, it is the next that comes), or "which":[2] for the second one of each month (1 to 4, or "last")
    {"type":"repeat","times":["09:00"],"days":[1,15,"last"],"months":[1,6]} on chosen days of the month, in chosen months or in all
    {"type":"hours","every":6,"from":"06:00"} every 1, 2, 3, 4, 6, 8 or 12 hours
    {"type":"cron","cron":"0 9 * * 1-5"} minute, hour, day of the month, month, day of the week; with both kinds of days given, either one is enough
    A repeating rule can end: "until":"2027-03-31" (that day included) and "count":10 (videos)`;
const EVERY = [1, 2, 3, 4, 6, 8, 12],
  TIME = /^([01]\d|2[0-3]):([0-5]\d)$/,
  DATE = /^(\d{4})-(\d\d)-(\d\d)$/,
  clock = m => `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
  sorted = a => [...new Set(a)].sort((x, y) => x - y);
const minutes = t => {
    const m = TIME.exec(t || '');
    if (!m) throw Error('Give the time like 09:00.');
    return +m[1] * 60 + +m[2];
  },
  whole = (v, a, b, what) => {
    if (!Number.isInteger(v) || v < a || v > b) throw Error(what);
    return v;
  };
function field(text, min, max, names, what) {
  const bad = () => {
      throw Error(`The cron line has a wrong ${what}: "${text}".`);
    },
    num = s => {
      const i = names?.indexOf(s.toLowerCase()) ?? -1,
        v = i >= 0 ? i + min : /^\d{1,2}$/.test(s) ? +s : NaN;
      if (!(v >= min && v <= max)) bad();
      return v;
    },
    out = [];
  for (const part of text.split(',')) {
    const m = /^(\*|\?|[a-z\d]+)(?:-([a-z\d]+))?(?:\/(\d{1,2}))?$/i.exec(part);
    if (!m) {
      if (/#|l$/i.test(part))
        throw Error(
          `"${part}" is not possible in a cron line here. For the second Monday of each month use {"type":"repeat","times":["09:30"],"weekdays":[1],"which":[2]}.`,
        );
      bad();
    }
    const any = /^[*?]$/.test(m[1]);
    if ((any && m[2]) || m[3] === '0' || m[3] === '00') bad();
    const a = any ? min : num(m[1]),
      b = any ? max : m[2] ? num(m[2]) : m[3] ? max : a;
    if (b < a) bad();
    for (let v = a; v <= b; v += +(m[3] || 1)) out.push(v);
  }
  return sorted(out);
}
const week = (y, m, k) => Math.floor((Date.UTC(y, m, k) / 864e5 + 3) / 7),
  dayOf = t => {
    const m = DATE.exec(t || ''),
      d = m && new Date(+m[1], +m[2] - 1, +m[3]);
    if (!d || d.getDate() !== +m[3]) throw Error('Give the day like 2027-03-31.');
    return d;
  },
  iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  NTH = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', last: 'last' };
const free = f => /^[*?]/.test(f),
  short = l => l.map(x => x.slice(0, 3).toLowerCase());
// Every rule as one form: minutes of the day, and which days. null = all
function plan(w) {
  if (w.type === 'daily') return { times: [minutes(w.time)], wd: null, md: null, mo: null };
  if (w.type === 'weekly') return { times: [minutes(w.time)], wd: [w.day], md: null, mo: null };
  if (w.type === 'hours') {
    const a = minutes(w.from || '00:00');
    return {
      times: sorted(Array.from({ length: 24 / w.every }, (_, i) => (a + i * w.every * 60) % 1440)),
      wd: null,
      md: null,
      mo: null,
    };
  }
  if (w.type === 'repeat')
    return {
      times: sorted(w.times.map(minutes)),
      wd: w.weekdays?.length ? w.weekdays : null,
      md: w.days?.length ? w.days : null,
      mo: w.months?.length ? w.months : null,
      weeks: w.weeks,
      start: w.start,
      which: w.which,
    };
  const f = w.cron.trim().split(/\s+/),
    mi = field(f[0], 0, 59, null, 'minute'),
    h = field(f[1], 0, 23, null, 'hour'),
    last = /^l$/i.test(f[2]);
  return {
    times: sorted(h.flatMap(h => mi.map(m => h * 60 + m))),
    md: last ? ['last'] : free(f[2]) && f[2].length < 2 ? null : field(f[2], 1, 31, null, 'day of the month'),
    mo: free(f[3]) && f[3].length < 2 ? null : field(f[3], 1, 12, short(MONTHS), 'month'),
    wd:
      free(f[4]) && f[4].length < 2
        ? null
        : sorted(field(f[4].replace(/\bsun\b/gi, '0'), 0, 7, short(DAYS), 'day of the week').map(d => d % 7)),
    either: !free(f[2]) && !free(f[4]),
  };
}
// Check a rule and keep only what belongs to it
export function clean(w) {
  if (!w || typeof w !== 'object' || !TYPES.includes(w.type))
    throw Error(`when.type must be one of: ${TYPES.join(', ')}.`);
  const o = { type: w.type },
    list = (v, f) =>
      [...new Set([v ?? []].flat().map(f))].sort((a, b) => (a === 'last' ? 1 : b === 'last' ? -1 : a - b));
  if (w.type === 'now') return o;
  if (w.type === 'once') {
    if (!Number.isFinite(Date.parse(w.at))) throw Error('Give the date and time, like 2027-01-05T09:00.');
    o.at = w.at;
    return o;
  }
  if (['daily', 'weekly'].includes(w.type)) {
    minutes(w.time);
    o.time = w.time;
  }
  if (w.type === 'weekly') o.day = whole(w.day, 0, 6, 'Give the day as a number, 0 is Sunday.');
  if (w.type === 'hours') {
    if (!EVERY.includes(w.every)) throw Error(`Every ${EVERY.slice(0, -1).join(', ')} or 12 hours is possible.`);
    o.every = w.every;
    o.from = clock(minutes(w.from || '00:00'));
  }
  if (w.type === 'repeat') {
    o.times = sorted([w.times ?? w.time ?? []].flat().map(minutes)).map(clock);
    if (!o.times.length) throw Error('Give at least one time.');
    const wd = list(w.weekdays, d => whole(d, 0, 6, 'Give the days of the week as numbers, 0 is Sunday.')),
      md = list(w.days, d =>
        d === 'last' ? d : whole(d, 1, 31, 'Give the days of the month as numbers from 1 to 31, or "last".'),
      ),
      mo = list(w.months, d => whole(d, 1, 12, 'Give the months as numbers from 1 to 12.'));
    if (wd.length && md.length) throw Error('Choose days of the week or days of the month, not both.');
    if (wd.length && wd.length < 7) o.weekdays = wd;
    if (md.length) o.days = md;
    if (mo.length && mo.length < 12) o.months = mo;
    const which = list(w.which, d =>
        d === 'last' ? d : whole(d, 1, 4, 'Say which one of the month: 1 to 4, or "last".'),
      ),
      weeks = whole(+(w.weeks || 1), 1, 12, 'Give the number of weeks, from 1 to 12.');
    if ((which.length || weeks > 1) && !wd.length)
      throw Error('"weeks" and "which" belong to days of the week: give "weekdays" too.');
    if (which.length && weeks > 1) throw Error('Choose every few weeks, or which one of the month, not both.');
    if (which.length) {
      o.weekdays = wd;
      o.which = which;
    }
    if (weeks > 1) {
      o.weekdays = wd;
      o.weeks = weeks;
      o.start = w.start ? iso(dayOf(w.start)) : iso(new Date(nextTime({ ...o, weeks: undefined })));
    }
  }
  if (w.type === 'cron') {
    o.cron = String(w.cron || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (o.cron.length > 200 || o.cron.split(' ').length !== 5)
      throw Error(
        'A cron line has five parts: minute, hour, day of the month, month, day of the week. For example 0 9 * * 1-5.',
      );
  }
  const t = plan(o).times;
  if (t.some((x, i) => (i ? x - t[i - 1] < 60 : t.length > 1 && x + 1440 - t.at(-1) < 60)))
    throw Error('Leave at least an hour between two videos.');
  if (w.until) {
    const m = DATE.exec(w.until),
      d = m && new Date(+m[1], +m[2] - 1, +m[3]);
    if (!d || d.getDate() !== +m[3]) throw Error('Give the last day like 2027-03-31.');
    o.until = w.until;
  }
  if (w.count !== undefined && w.count !== null && w.count !== '' && w.count !== 0)
    o.count = whole(+w.count, 1, 1000, 'Give the number of videos, from 1 to 1000.');
  return o;
}
// The next time after `from`, or null when the rule has ended. A time that a clock change leaves out comes an hour later.
export function nextTime(w, from = Date.now(), made = 0) {
  if (w.type === 'now') return from;
  if (w.type === 'once') return Date.parse(w.at);
  if (w.count && made >= w.count) return null;
  const p = plan(w),
    a = new Date(from),
    u = w.until && DATE.exec(w.until),
    end = u ? new Date(+u[1], +u[2] - 1, +u[3] + 1).getTime() : Infinity;
  for (let i = 0; i < 3000; i++) {
    const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i),
      y = d.getFullYear(),
      m = d.getMonth(),
      k = d.getDate();
    if (d.getTime() >= end) return null;
    if (p.mo && !p.mo.includes(m + 1)) continue;
    const wd = !p.wd || p.wd.includes(d.getDay()),
      md = !p.md || p.md.includes(k) || (p.md.includes('last') && k === new Date(y, m + 1, 0).getDate());
    if (p.weeks > 1) {
      const s = dayOf(p.start);
      if (
        (week(y, m, k) - week(s.getFullYear(), s.getMonth(), s.getDate())) % p.weeks ||
        (d < s && week(y, m, k) < week(s.getFullYear(), s.getMonth(), s.getDate()))
      )
        continue;
    }
    if (
      p.which &&
      !p.which.includes(Math.ceil(k / 7)) &&
      !(p.which.includes('last') && k + 7 > new Date(y, m + 1, 0).getDate())
    )
      continue;
    if (p.either ? !(p.wd.includes(d.getDay()) || md) : !(wd && md)) continue;
    const t = p.times.map(t => new Date(y, m, k, (t / 60) | 0, t % 60).getTime()).filter(t => t > from);
    if (t.length) {
      const x = Math.min(...t);
      return x < end ? x : null;
    }
  }
  return null;
}
export function following(w, n = 5, from = Date.now(), made = 0) {
  const l = [];
  let t = from;
  while (l.length < n && (t = nextTime(w, t, made + l.length)) !== null) {
    l.push(t);
    if (!repeats(w)) break;
  }
  return l;
}
const and = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1));
// The rule in words
export function words(w) {
  if (w.type === 'now') return 'As soon as possible';
  if (w.type === 'once') return 'Once';
  const p = plan(w),
    wd = p.wd && p.wd.length < 7 ? p.wd : null,
    names = p.wd && and([...p.wd].sort((a, b) => (a || 7) - (b || 7)).map(d => DAYS[d])),
    week = p.which
      ? `on the ${and(p.which.map(x => NTH[x]))} ${names} of the month`
      : p.weeks > 1
        ? `every ${p.weeks === 2 ? 'second' : p.weeks === 3 ? 'third' : p.weeks + 'th'} week on ${names}`
        : wd &&
          (wd.join() === '1,2,3,4,5'
            ? 'every weekday, Monday to Friday'
            : wd.join() === '0,6'
              ? 'every Saturday and Sunday'
              : 'every ' + and([...wd].sort((a, b) => (a || 7) - (b || 7)).map(d => DAYS[d]))),
    n = p.md?.filter(d => d !== 'last') || [],
    month =
      p.md &&
      and([...(n.length ? [`day ${and(n.map(String))}`] : []), ...(p.md.includes('last') ? ['the last day'] : [])]);
  const at =
      w.type === 'hours'
        ? `every ${w.every === 1 ? 'hour' : w.every + ' hours'}, starting at ${w.from}`
        : p.times.length > 6
          ? `${p.times.length} times a day, first at ${clock(p.times[0])}`
          : 'at ' + and(p.times.map(clock)),
    mo = p.mo ? and(p.mo.map(m => MONTHS[m - 1])) : '';
  let s = month
    ? `on ${month} of ${mo || 'every month'}${week ? (p.either ? ` and also ${week}` : `, if it is ${week.replace('every ', '')}`) : ''} ${at}`
    : `${w.type === 'hours' ? '' : (week || 'every day') + ' '}${at}${mo ? `, in ${mo}` : ''}`;
  s = s[0].toUpperCase() + s.slice(1);
  if (w.until) s += `, until ${+DATE.exec(w.until)[3]} ${MONTHS[+DATE.exec(w.until)[2] - 1]} ${DATE.exec(w.until)[1]}`;
  if (w.count) s += `, ${w.count} video${w.count === 1 ? '' : 's'} in all`;
  return s + (n.some(d => d > 28) && !p.mo ? `. Months without day ${Math.max(...n)} are left out` : '');
}
export const preview = w => {
  w = clean(w);
  const next = following(w);
  if (!next.length) throw Error('This time never comes. Check the days and the end.');
  return {
    when: w,
    words: words(w),
    times: next.map(t =>
      new Date(t).toLocaleString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    ),
    next: next.map(t => new Date(t).toISOString()),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
};
