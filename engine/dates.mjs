// @ts-check
// Dates and times as people read them here: 29/12/2026 14:05, always 24 hours. Used by the page (in the zone of the browser) and by the commands.
// Files and what an AI gives stay in the exact form, 2026-12-29T14:05.
const made = new Map();
/** @param {string} [zone] */
function format(zone) {
  const k = zone || '';
  if (!made.has(k))
    made.set(
      k,
      new Intl.DateTimeFormat('en-GB', {
        timeZone: zone || undefined,
        hourCycle: 'h23',
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  return made.get(k);
}
// What a clock and a calendar show at this moment in a zone
export function parts(t, zone) {
  const x = Object.fromEntries(
    format(zone)
      .formatToParts(new Date(t))
      .map(p => [p.type, p.value]),
  );
  return { y: +x.year, m: +x.month, d: +x.day, h: +x.hour, mi: +x.minute, s: +x.second, week: x.weekday, x };
}
export const day = (t, zone) => {
  const { x } = parts(t, zone);
  return `${x.day}/${x.month}/${x.year}`;
};
export const time = (t, zone) => {
  const { x } = parts(t, zone);
  return `${x.hour}:${x.minute}`;
};
export const moment = (t, zone) => `${day(t, zone)} ${time(t, zone)}`;
export const long = (t, zone) => `${parts(t, zone).week} ${moment(t, zone)}`;
// Only the time if it was today
export const recent = (t, zone) => (day(t, zone) === day(Date.now(), zone) ? time(t, zone) : moment(t, zone));
export const isoDay = (t, zone) => {
  const { x } = parts(t, zone);
  return `${x.year}-${x.month}-${x.day}`;
};
export const isoTime = (t, zone) => `${isoDay(t, zone)}T${time(t, zone)}`;
export const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const isZone = z => {
  try {
    return typeof z === 'string' && !!z && !!format(z);
  } catch {
    return false;
  }
};
const offset = (t, zone) => {
  const p = parts(t, zone);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
};
// The moment when the clocks of a zone show this. Of two such moments the first one; a time that a clock change leaves out comes an hour later.
export function instant(y, m, d, h, mi, zone) {
  const u = Date.UTC(y, m - 1, d, h, mi),
    a = u - offset(u - 864e5, zone),
    b = u - offset(u + 864e5, zone);
  if (offset(a, zone) === u - a) return a;
  return offset(b, zone) === u - b ? b : a;
}
// A day that a calendar has: not 2027-02-30
const real = (d, t) => {
  const x = Date.parse(`${d}T${t}Z`);
  return Number.isFinite(x) && new Date(x).toISOString().startsWith(d);
};
// "2027-01-05T09:00" in a zone; with Z or +05:00 it is exact already
export function read(s, zone) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?)?$/.exec(String(s ?? '').trim());
  if (!m) {
    // Nothing else is guessed: 05/01/2027 is the fifth of January to one and the first of May to another
    const x = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d(?:\.\d+)?)?) ?(Z|[+-]\d\d:?\d\d)$/i.exec(
      String(s ?? '').trim(),
    );
    return x && real(x[1], x[2].slice(0, 5)) ? Date.parse(`${x[1]}T${x[2]}${x[3]}`) : NaN;
  }
  if (!real(`${m[1]}-${m[2]}-${m[3]}`, `${m[4] || '00'}:${m[5] || '00'}`)) return NaN;
  return instant(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), zone);
}
