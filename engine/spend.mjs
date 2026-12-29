// Every paid request goes through paid(): it is compared with the limit first, and its cost is written down afterwards.
// The studio's limit counts everything paid with the shared keys. An admin can also give each user a limit of their own.
import fs from 'fs';
import crypto from 'crypto';
import * as C from './config.mjs';
const FILE = C.DATA + '/spending.jsonl',
  LOCK = C.DATA + '/spending.lock';
export const PERIODS = { day: 'today', week: 'this week', month: 'this month' };
export const about = x => (x !== null && x < 0.01 ? money(x) : 'about ' + money(x));
export const money = x =>
  x === null || x === undefined ? 'unknown' : x === 0 ? '$0' : x < 0.01 ? 'less than $0.01' : '$' + x.toFixed(2);
const locked = f => C.locked(LOCK, f);
const write = x => fs.appendFileSync(FILE, JSON.stringify({ at: new Date().toISOString(), ...x }) + '\n');
export function entries() {
  let t = '';
  try {
    t = fs.readFileSync(FILE, 'utf8');
  } catch {}
  const m = new Map();
  for (const l of t.split('\n'))
    try {
      const x = JSON.parse(l);
      m.set(x.id, { ...m.get(x.id), ...x, at: m.get(x.id)?.at || x.at });
    } catch {}
  return [...m.values()];
}
export function since(period, now = new Date()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === 'month') d.setDate(1);
  return d.getTime();
}
const sum = (l, f) => l.reduce((a, e) => (f(e) ? a + (e.usd || 0) : a), 0);
export const spentOn = project => {
  const u = C.user();
  return sum(entries(), e => e.project === project && (e.user || '') === u);
};
export const spentBy = (user, period) => {
  const t = since(period);
  return sum(entries(), e => (e.user || '') === user && Date.parse(e.at) >= t);
};
export const unattended = () => process.env.STUDIO_RUN === '1';
// The limits that apply to the current user: [{amount, period, used, whose}]
export function limits(own = false) {
  const u = C.user(),
    l = [],
    all = entries(),
    mine = (C.readJson(C.DATA + '/users.json', {}).users || []).find(x => x.id === u)?.limit;
  const add = (whose, amount, period, f) => {
    const t = since(period);
    l.push({ whose, amount, period, used: sum(all, e => f(e) && Date.parse(e.at) >= t) });
  };
  if (!own && C.get('limits.amount') !== null)
    add('studio', C.get('limits.amount'), C.get('limits.period'), e => !e.own);
  if (u && mine?.amount !== undefined && mine?.amount !== null)
    add('user', mine.amount, mine.period || 'month', e => (e.user || '') === u);
  return l;
}
export const left = own => {
  const l = limits(own);
  return l.length ? Math.min(...l.map(x => x.amount - x.used)) : unattended() ? 0 : Infinity;
};
export const status = () => ({
  limits: limits(),
  periods: PERIODS,
  day: spentBy(C.user(), 'day'),
  week: spentBy(C.user(), 'week'),
  month: spentBy(C.user(), 'month'),
});
// Whether the user's own key pays for this service, so the studio's limit does not apply
export const ownPays = key => !!C.user() && C.ownKey(...key);
// What stands in the way of spending this much, or ''
// A price nobody knows cannot be counted. The owner may still approve it while something is left; users of the shared keys may not.
const unknown = (l, own) => {
  const x = l.find(x => x.used >= x.amount - 1e-9);
  if (x)
    return `The ${money(x.amount)} limit for ${PERIODS[x.period]} is already used, and the price of this is not known.`;
  return l.length && C.user() && !own
    ? 'The price of this is not known, so it cannot be counted towards the limit. The admin can enter the ElevenLabs price in Settings, or you can add your own key.'
    : '';
};
export function refusal(project, usd, own = false) {
  if (usd === null)
    return unattended()
      ? 'The price of this is not known in advance, so a person has to approve it.'
      : unknown(limits(own), own);
  const l = limits(own);
  if (!l.length && unattended() && usd > 0)
    return 'No spending limit is set, so nothing can be spent without a person. Set one in Settings.';
  for (const x of l)
    if (x.used + usd > x.amount + 1e-9)
      return `This would cost about ${money(usd)}. ${money(x.used)} of the ${money(x.amount)} limit for ${PERIODS[x.period]} is already used${x.whose === 'user' ? ' (your limit, set by the admin)' : ''}.`;
  return '';
}
export const reserve = (project, what, usd, own = false) =>
  locked(() => {
    const no = refusal(project, usd, own);
    if (no) throw Object.assign(Error(no), { limit: true });
    const id = crypto.randomUUID();
    write({
      id,
      project,
      what,
      ...(C.user() ? { user: C.user() } : {}),
      ...(own && C.user() ? { own: true } : {}),
      usd: usd ?? 0,
      state: 'open',
    });
    return id;
  });
// An assistant learns its cost only while it works. It holds a part of what is left, so several at once cannot each spend all of it.
export const begin = (project, own = false) =>
  locked(() => {
    const l = left(own);
    if (l <= 0) return { error: 'The assistant costs money, and nothing is left of the spending limit.' };
    let usd = null;
    if (l !== Infinity) {
      const free =
        l -
        entries()
          .filter(e => e.hold && !!e.own === !!own && (!own || (e.user || '') === C.user()) && C.alive(e.pid, e.born))
          .reduce((a, e) => a + Math.max(0, e.hold - (e.usd || 0)), 0);
      if (free <= 0.005)
        return {
          error:
            'Another assistant is working and may use what is left of the spending limit. Wait until it is finished.',
          wait: true,
        };
      usd = Math.min(free, Math.max(1, free / 3));
    }
    const id = crypto.randomUUID();
    write({
      id,
      project,
      what: 'Assistant',
      ...(C.user() ? { user: C.user() } : {}),
      ...(own && C.user() ? { own: true } : {}),
      usd: 0,
      ...(usd ? { hold: usd, ...C.me() } : {}),
      state: 'open',
    });
    return { id, usd };
  });
// true when this work, now at usd, is over a limit together with everything else
export const over = (id, usd, own = false) => {
  const was = entries().find(e => e.id === id)?.usd || 0;
  return limits(own).some(x => x.used - was + (usd || 0) >= x.amount);
};
export const settle = async (id, usd, about) =>
  id &&
  locked(() =>
    write({
      id,
      ...(usd === null || usd === undefined ? {} : { usd }),
      state: usd === null || usd === undefined ? 'estimated' : 'known',
      ...(about || {}),
    }),
  );
export const release = id => locked(() => write({ id, usd: 0, state: 'failed' }));
// run() returns {cost, value}; cost null = the service did not say, so the estimate stays. key = [service, purpose] that pays.
export async function paid({ project, what, estimate, key = ['openrouter'] }, run) {
  const id = await reserve(project, what, estimate, !!C.user() && C.ownKey(...key));
  let r;
  try {
    r = await run();
  } catch (e) {
    if (!e.charged) await release(id);
    throw e;
  }
  await settle(id, r.cost);
  return r.value;
}
export const rename = (from, to) =>
  locked(() => {
    for (const e of entries()) if (e.project === from && (e.user || '') === C.user()) write({ id: e.id, project: to });
  });
