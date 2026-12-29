// Users, sign-in, rights, connections for other apps, and the activity log. With ADMIN_PANEL=off (usual) there is one user without a password.
// users.json: {users:[{id,login,name,role,hash,rights,limit,disabled,created,seen}]}. The first admin has the id '': the studio's original files are theirs.
import fs from 'fs';
import crypto from 'crypto';
import { promisify } from 'util';
import * as C from './config.mjs';
import * as L from './lib.mjs';
export const PANEL = process.env.ADMIN_PANEL === 'on';
const FILE = C.DATA + '/users.json',
  SESS = C.DATA + '/sessions.json',
  CONN = C.DATA + '/connections.json',
  LOG = C.DATA + '/activity.jsonl',
  DAY = 864e5;
export const RIGHTS = {
  generate: ['Generate with paid services', 'Pictures, clips, voices and the assistant, within the spending limit.'],
  schedule: ['Jobs', 'An AI makes videos and series for them without being watched.'],
  code: ['Run code', 'Compile and run the D programs shown in videos.'],
  folders: ['Use the shared folders', 'See the footage folder and the repositories on this computer.'],
  terminal: [
    'Terminal',
    'Commands on this computer. This reaches everything the studio can reach, also the files of other users.',
  ],
};
export const NEW = { generate: true, schedule: false, code: false, folders: false, terminal: false };
const ALL = Object.fromEntries(Object.keys(RIGHTS).map(k => [k, true])),
  locked = f => C.locked(C.DATA + '/users.lock', f),
  read = () => C.readJson(FILE, { users: [] }),
  store = x => C.saveJson(FILE, x, 0o600),
  sha = t => crypto.createHash('sha256').update(t).digest('hex');
export const all = () => read().users;
export const find = id => all().find(u => u.id === id);
const admins = l => l.filter(u => u.role === 'admin' && !u.disabled);
export const isSetUp = () => all().some(u => u.role === 'admin' && u.hash);
// Who acts: {id, login, name, admin, rights}
export function actor(id) {
  if (!PANEL) return id ? null : { id: '', login: '', name: '', admin: true, rights: ALL };
  const u = find(id);
  return !u || u.disabled
    ? null
    : {
        id: u.id,
        login: u.login,
        name: u.name,
        admin: u.role === 'admin',
        rights: u.role === 'admin' ? ALL : { ...NEW, ...u.rights },
      };
}
export const current = () =>
  PANEL || C.user()
    ? actor(C.user()) ||
      (C.user()
        ? { id: C.user(), admin: false, rights: { ...NEW, ...find(C.user())?.rights } }
        : { id: '', admin: true, rights: ALL })
    : { id: '', admin: true, rights: ALL };
export const may = r => !!current().rights[r];
export function need(r) {
  if (!may(r))
    throw Object.assign(Error(`You do not have the right for this: ${RIGHTS[r][0].toLowerCase()}. Ask the admin.`), {
      right: true,
    });
}
export function needAdmin() {
  if (!current().admin) throw Object.assign(Error('Only an admin can do this.'), { right: true });
}
// ---- passwords
const scrypt = promisify(crypto.scrypt),
  N = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function hash(p) {
  const s = crypto.randomBytes(16);
  return `${s.toString('hex')}:${(await scrypt(p, s, 32, N)).toString('hex')}`;
}
async function matches(p, h) {
  const [s, k] = (h || '00:' + '00'.repeat(32)).split(':'),
    x = await scrypt(p, Buffer.from(s, 'hex'), 32, N);
  return crypto.timingSafeEqual(x, Buffer.from(k, 'hex')) && !!h;
}
const password = p => {
  p = String(p ?? '');
  if (p.length < 10) throw Error('Use a password with at least 10 characters.');
  if (p.length > 200) throw Error('This password is too long.');
  return p;
};
const loginName = v => {
  v = String(v || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(v))
    throw Error('Use 2 to 31 lowercase letters, digits and dashes for the user name, starting with a letter.');
  return v;
};
const limitOf = l => {
  if (!l || l.amount === null || l.amount === '' || l.amount === undefined) return null;
  const a = +l.amount;
  if (!(a >= 0 && a <= 100000)) throw Error('Give the limit as an amount in US dollars.');
  if (!['day', 'week', 'month'].includes(l.period || 'month')) throw Error('The period is day, week or month.');
  return { amount: a, period: l.period || 'month' };
};
const rightsOf = r =>
  Object.fromEntries(Object.keys(RIGHTS).map(k => [k, typeof r?.[k] === 'boolean' ? r[k] : NEW[k]]));
// ---- the first admin. The code is shown only in the studio's own output, so nobody else on the network can be faster.
let code = '';
export const setupCode = () =>
  (code ||= Array.from(crypto.randomBytes(8), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32])
    .join('')
    .replace(/(.{4})/, '$1-'));
export async function setup({ code: c, login, name, password: p }) {
  if (!PANEL || isSetUp()) throw Error('The studio already has an admin.');
  throttle('setup');
  if (
    !code ||
    String(c || '')
      .trim()
      .toUpperCase()
      .replace(/-/g, '') !== code.replace('-', '')
  ) {
    fail('setup');
    throw Error('This is not the code the studio printed when it started.');
  }
  const u = {
    id: '',
    login: loginName(login),
    name: String(name || login)
      .trim()
      .slice(0, 60),
    role: 'admin',
    hash: await hash(password(p)),
    created: Date.now(),
  };
  await locked(() => {
    const x = read();
    if (x.users.some(u => u.hash && u.role === 'admin')) throw Error('The studio already has an admin.');
    x.users = x.users.filter(o => o.id !== '');
    x.users.push(u);
    store(x);
  });
  code = '';
  log('Created the first admin', '', u.login);
  return u;
}
// ---- wrong attempts get slower
const tries = new Map();
function throttle(k) {
  const t = tries.get(k);
  if (t && t.until > Date.now())
    throw Object.assign(Error(`Too many attempts. Try again in ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`), {
      status: 429,
    });
}
function fail(k) {
  const t = tries.get(k) || { n: 0 };
  t.n++;
  const free = k[0] === 'i' ? 20 : 5;
  t.until = t.n >= free ? Date.now() + Math.min(900, 2 ** (t.n - free) * 5) * 1000 : 0; // one address can be a whole household
  tries.set(k, t);
  if (tries.size > 5000) tries.delete(tries.keys().next().value);
}
export async function signIn({ login, password: p }, { ip = '', agent = '' } = {}) {
  const name = String(login || '')
      .trim()
      .toLowerCase()
      .slice(0, 40),
    ks = ['u:' + name, 'i:' + ip];
  ks.forEach(throttle);
  ks.forEach(fail);
  const u = all().find(u => u.login === name);
  if (!(await matches(String(p || ''), u?.hash)) || u.disabled) {
    log('Failed sign-in', '-', name);
    throw Object.assign(Error('The user name or password is wrong.'), { status: 401 });
  }
  tries.delete(ks[0]);
  const t = tries.get(ks[1]);
  if (t) {
    t.n--;
    t.until = 0;
  }
  return open(u, agent);
}
export async function open(u, agent = '') {
  const t = crypto.randomBytes(32).toString('base64url');
  await locked(() => {
    const l = C.readJson(SESS, []).filter(s => s.seen > Date.now() - 30 * DAY);
    l.push({
      key: sha(t),
      id: crypto.randomUUID().slice(0, 8),
      user: u.id,
      at: Date.now(),
      seen: Date.now(),
      agent: String(agent).slice(0, 200),
    });
    C.saveJson(SESS, l, 0o600);
    const x = read(),
      me = x.users.find(o => o.id === u.id);
    if (me) {
      me.seen = Date.now();
      store(x);
    }
  });
  log('Signed in', u.id);
  return t;
}
export function session(t) {
  if (!t) return null;
  const k = sha(t),
    s = C.readJson(SESS, []).find(s => s.key === k);
  if (!s || s.seen < Date.now() - 30 * DAY) return null;
  if (Date.now() - s.seen > 36e5)
    locked(() => {
      const l = C.readJson(SESS, []),
        x = l.find(q => q.key === k);
      if (x) {
        x.seen = Date.now();
        C.saveJson(SESS, l, 0o600);
      }
    }).catch(() => {});
  return s;
}
export const signOut = t =>
  locked(() =>
    C.saveJson(
      SESS,
      C.readJson(SESS, []).filter(s => s.key !== sha(t || '')),
      0o600,
    ),
  );
export const sessions = id =>
  C.readJson(SESS, [])
    .filter(s => (id === undefined || s.user === id) && s.seen > Date.now() - 30 * DAY)
    .map(({ key, ...s }) => s);
export const endSessions = (user, { id, except } = {}) =>
  locked(() =>
    C.saveJson(
      SESS,
      C.readJson(SESS, []).filter(s => s.user !== user || (id && s.id !== id) || (except && s.key === sha(except))),
      0o600,
    ),
  );
// ---- managing users
const unique = (x, login, id) => {
  if (x.users.some(u => u.login === login && u.id !== id)) throw Error(`There is already a user called "${login}".`);
};
export async function create({ login, name, password: p, role = 'user', rights, limit }) {
  needAdmin();
  if (!PANEL) throw Error('Turn on the admin panel in .env first: ADMIN_PANEL=on');
  login = loginName(login);
  if (!['admin', 'user'].includes(role)) throw Error('The role is admin or user.');
  const h = await hash(password(p));
  const u = await locked(() => {
    const x = read();
    unique(x, login);
    let id = login,
      k = 2;
    while (
      x.users.some(u => u.id === id) ||
      fs.existsSync(`${L.VIDEOS}/@${id}`) ||
      fs.existsSync(`${C.DATA}/users/${id}`)
    )
      id = `${login.slice(0, 30)}-${k++}`;
    const u = {
      id,
      login,
      name: String(name || login)
        .trim()
        .slice(0, 60),
      role,
      hash: h,
      rights: rightsOf(rights),
      limit: limitOf(limit),
      created: Date.now(),
    };
    x.users.push(u);
    store(x);
    fs.mkdirSync(`${L.VIDEOS}/@${id}`, { recursive: true });
    fs.mkdirSync(`${C.DATA}/users/${id}`, { recursive: true, mode: 0o700 });
    return u;
  });
  log('Created a user', C.user(), login);
  return view(u);
}
export async function change(id, q) {
  needAdmin();
  const h = q.password ? await hash(password(q.password)) : null;
  const u = await locked(() => {
    const x = read(),
      u = x.users.find(u => u.id === id);
    if (!u) throw Error('There is no such user.');
    if (q.login !== undefined) {
      const l = loginName(q.login);
      unique(x, l, id);
      u.login = l;
    }
    if (q.name !== undefined) u.name = String(q.name).trim().slice(0, 60) || u.login;
    if (q.role !== undefined) {
      if (!['admin', 'user'].includes(q.role)) throw Error('The role is admin or user.');
      u.role = q.role;
    }
    if (q.disabled !== undefined) u.disabled = !!q.disabled;
    if (q.rights) u.rights = rightsOf({ ...u.rights, ...q.rights });
    if (q.limit !== undefined) u.limit = limitOf(q.limit);
    if (h) u.hash = h;
    if (!admins(x.users).length) throw Error('There has to be at least one active admin.');
    store(x);
    return u;
  });
  if (h || u.disabled) await endSessions(id);
  log(
    `Changed ${
      Object.keys(q)
        .filter(k => !['password', 'confirm', 'id'].includes(k))
        .join(', ') || 'the password'
    } of a user`,
    C.user(),
    u.login,
  );
  return view(u);
}
// projects: keep (they stay on disk), give (to the admin who deletes the user) or delete
export async function remove(id, projects) {
  needAdmin();
  const u = find(id);
  if (!u) throw Error('There is no such user.');
  if (id === '')
    throw Error(
      "This is the first admin, whose files are the studio's own. Make another admin and disable this one instead.",
    );
  if (id === C.user()) throw Error('You cannot delete yourself.');
  if (!['keep', 'give', 'delete'].includes(projects))
    throw Error('Choose what happens to the projects: keep, give or delete.');
  const from = `${L.VIDEOS}/@${id}`,
    moved = [];
  if (projects === 'give' && fs.existsSync(from)) {
    const Lib = await import('./library.mjs');
    for (const n of C.asUser(id, () => L.list())) {
      const to = L.place(
        C.asUser(id, () => L.title(n)),
        to => fs.renameSync(`${from}/${n}`, L.dir(to)),
        { other: true, id: n },
      );
      await Lib.move(to, 'From ' + u.login);
      moved.push(L.title(to));
    }
  }
  await endSessions(id);
  await locked(() => {
    const x = read();
    x.users = x.users.filter(o => o.id !== id);
    store(x);
    C.saveJson(
      CONN,
      C.readJson(CONN, []).filter(c => c.user !== id),
      0o600,
    );
  });
  if (projects === 'delete') {
    fs.rmSync(from, { recursive: true, force: true });
    fs.rmSync(`${C.DATA}/users/${id}`, { recursive: true, force: true });
  }
  log(`Deleted a user (projects: ${projects})`, C.user(), u.login);
  return { moved };
}
export async function changeOwn({ old, password: p, name }, token) {
  const id = C.user(),
    u = find(id);
  if (!u) throw Error('There is no password without the admin panel.');
  if (name !== undefined)
    await locked(() => {
      const x = read();
      x.users.find(o => o.id === id).name = String(name).trim().slice(0, 60) || u.login;
      store(x);
    });
  if (p) {
    throttle('p:' + id);
    fail('p:' + id);
    if (!(await matches(String(old || ''), u.hash))) throw Error('The current password is wrong.');
    tries.delete('p:' + id);
    const h = await hash(password(p));
    await locked(() => {
      const x = read();
      x.users.find(o => o.id === id).hash = h;
      store(x);
    });
    await endSessions(id, { except: token });
    log('Changed the own password', id);
  }
}
export const view = u => {
  const { hash, ...x } = u;
  return { ...x, rights: { ...NEW, ...u.rights } };
};
// ---- connections: personal tokens for other apps
export const connections = () =>
  C.readJson(CONN, [])
    .filter(c => c.user === C.user())
    .map(({ key, ...c }) => c);
export async function connect(name) {
  name = String(name || '')
    .trim()
    .slice(0, 60);
  if (!name) throw Error('Give the connection a name, for example the app that uses it.');
  const t = 'vs_' + crypto.randomBytes(30).toString('base64url');
  const c = {
    id: crypto.randomUUID().slice(0, 8),
    name,
    user: C.user(),
    key: sha(t),
    ends: t.slice(-4),
    created: Date.now(),
  };
  await locked(() => C.saveJson(CONN, [...C.readJson(CONN, []), c], 0o600));
  log('Created a connection: ' + name, C.user());
  return { id: c.id, name, token: t };
}
export const disconnect = id =>
  locked(() => {
    const l = C.readJson(CONN, []);
    if (!l.some(c => c.id === id && c.user === C.user())) throw Error('There is no such connection.');
    C.saveJson(
      CONN,
      l.filter(c => c.id !== id),
      0o600,
    );
    log('Removed a connection', C.user());
  });
export function byToken(t) {
  if (!/^vs_[\w-]{40}$/.test(t || '')) return null;
  const k = sha(t),
    c = C.readJson(CONN, []).find(c => c.key === k);
  if (!c) return null;
  if (Date.now() - (c.used || 0) > 6e4)
    locked(() => {
      const l = C.readJson(CONN, []),
        x = l.find(q => q.id === c.id);
      if (x) {
        x.used = Date.now();
        C.saveJson(CONN, l, 0o600);
      }
    }).catch(() => {});
  return actor(c.user);
}
export const hasKey = k => C.readJson(CONN, []).some(c => c.key === k);
// ---- activity
export function log(what, user = C.user(), about) {
  if (!PANEL) return;
  try {
    if ((fs.statSync(LOG, { throwIfNoEntry: false })?.size || 0) > 5e6) fs.renameSync(LOG, LOG + '.old');
    fs.appendFileSync(LOG, JSON.stringify({ at: Date.now(), user, what, about }) + '\n', { mode: 0o600 });
  } catch {}
}
export const activity = (max = 200) => {
  let t = '';
  try {
    t = fs.readFileSync(LOG, 'utf8');
  } catch {}
  return t
    .trim()
    .split('\n')
    .slice(-max)
    .reverse()
    .map(l => {
      try {
        return JSON.parse(l);
      } catch {}
    })
    .filter(Boolean);
};
