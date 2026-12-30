// The studio: a local web app to record narration and make videos. Start it with `npm start`.
import * as Ver from '../engine/versions.mjs';
import * as Takes from '../engine/takes.mjs';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { WebSocketServer } from 'ws';
import crypto from 'crypto';
import * as L from '../engine/lib.mjs';
import * as Script from '../engine/script.mjs';
import * as Speech from '../engine/speech.mjs';
import * as C from '../engine/config.mjs';
import * as K from '../engine/components.mjs';
import * as A from '../engine/assistants.mjs';
import * as Spend from '../engine/spend.mjs';
import * as S from '../engine/services.mjs';
import * as E from '../engine/edit.mjs';
import * as Tunes from '../engine/tunes.mjs';
import * as Zone from '../engine/zone.mjs';
import * as Dates from '../engine/dates.mjs';
import * as Chat from '../engine/chat.mjs';
import * as M from '../engine/media.mjs';
import * as F from '../engine/film.mjs';
import * as H from '../engine/listen.mjs';
import { layout } from '../engine/layout.mjs';
import * as G from '../engine/generate.mjs';
import * as R from '../engine/runner.mjs';
import * as Series from '../engine/series.mjs';
import * as Inbox from '../engine/inbox.mjs';
import * as U from '../engine/users.mjs';
import * as Act from '../engine/actions.mjs';
import * as O from '../engine/options.mjs';
import * as Out from '../engine/output.mjs';
import * as Lib from '../engine/library.mjs';
import * as Bundle from '../engine/bundle.mjs';
import * as Zip from '../engine/zip.mjs';
import * as Files from '../engine/files.mjs';
import * as Skills from '../engine/skills.mjs';
import * as Styles from '../engine/styles.mjs';
import * as B3 from '../engine/blender.mjs';
import * as Peaks from '../engine/peaks.mjs';
import * as Mcp from '../engine/mcp.mjs';
import * as J from './jobs.mjs';
const PORT = +process.env.PORT || 4600,
  HOST = process.env.HOST || '127.0.0.1',
  ROOT = L.ROOT;
const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  woff2: 'font/woff2',
  mp4: 'video/mp4',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  opus: 'audio/ogg',
  zip: 'application/zip',
  srt: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
};
// Only pages served from this computer may use the app: it can run commands, so other websites must not reach it.
// With the admin panel, more addresses can be allowed in .env (ALLOWED_HOSTS), for use from other devices.
const LOCAL = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  ...(U.PANEL
    ? (process.env.ALLOWED_HOSTS || '')
        .split(',')
        .map(h => h.trim().toLowerCase())
        .filter(Boolean)
    : []),
]);
const hostOk = r => {
  try {
    return LOCAL.has(new URL('http://' + r.headers.host).hostname);
  } catch {
    return false;
  }
};
const originOk = r => {
  const o = r.headers.origin;
  if (!o) return false;
  try {
    return new URL(o).host === r.headers.host;
  } catch {
    return false;
  }
};
const send = (res, code, x) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(x));
};
const body = (req, max) =>
  new Promise((ok, no) => {
    const b = [];
    let n = 0;
    req.on('data', d => {
      n += d.length;
      if (n > max) {
        no(Error('Too large.'));
        req.destroy();
      } else b.push(d);
    });
    req.on('end', () => ok(Buffer.concat(b)));
    req.on('error', no);
  });
const SHARED = {
  '/engine/': ROOT + '/engine',
  '/node_modules/@fontsource/': ROOT + '/node_modules/@fontsource',
  '/node_modules/@fontsource-variable/': ROOT + '/node_modules/@fontsource-variable',
  '/node_modules/@xterm/': ROOT + '/node_modules/@xterm',
  '/node_modules/marked/lib/': ROOT + '/node_modules/marked/lib',
  '/node_modules/dompurify/dist/': ROOT + '/node_modules/dompurify/dist',
  '/studio/': ROOT + '/studio/public',
  '/styles/': ROOT + '/styles',
};
// A file below a folder, never outside of it
const below = (root, rel) => {
  try {
    const real = fs.realpathSync(path.join(root, rel));
    return real.startsWith(fs.realpathSync(root) + path.sep) && fs.statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
};
// Sound made on the fly. Without ranges a browser cannot start in the middle of it.
function sendSound(req, res, w) {
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0,
    b = w.length - 1;
  if (r && (r[1] || r[2])) {
    if (r[1]) {
      a = +r[1];
      if (r[2]) b = Math.min(b, +r[2]);
    } else a = Math.max(0, w.length - r[2]);
  }
  if (a > b) {
    res.writeHead(416, { 'content-range': `bytes */${w.length}` });
    return res.end();
  }
  const part = !!req.headers.range;
  res.writeHead(part ? 206 : 200, {
    'content-type': 'audio/wav',
    'accept-ranges': 'bytes',
    'content-length': b - a + 1,
    'cache-control': 'no-store',
    ...(part ? { 'content-range': `bytes ${a}-${b}/${w.length}` } : {}),
  });
  res.end(w.subarray(a, b + 1));
}
const voices = new Map();
function voiceOf(n, s, scene) {
  const k = `${L.dir(n)}|${s}|${version(n)}`;
  if (!voices.has(k)) {
    voices.set(k, L.writeWav(L.voice(n, s, scene)));
    while (voices.size > 6) voices.delete(voices.keys().next().value);
  }
  return voices.get(k);
}
function sendFile(req, res, real, more = {}) {
  const st = fs.statSync(real);
  const h = {
    'content-type': TYPES[path.extname(real).slice(1).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-cache',
    'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    ...more,
  };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0,
    b = st.size - 1;
  if (r && (r[1] || r[2])) {
    if (r[1]) {
      a = +r[1];
      if (r[2]) b = Math.min(b, +r[2]);
    } else a = Math.max(0, st.size - r[2]);
    if (a > b) {
      res.writeHead(416, { 'content-range': `bytes */${st.size}` });
      return res.end();
    }
    h['content-range'] = `bytes ${a}-${b}/${st.size}`;
  }
  h['content-length'] = Math.max(0, b - a + 1);
  res.writeHead(h['content-range'] ? 206 : 200, h);
  if (req.method === 'HEAD' || !st.size) return res.end();
  fs.createReadStream(real, { start: a, end: b })
    .on('error', () => res.destroy())
    .pipe(res);
}
function file(req, res, url, me) {
  if (url === '/')
    return sendFile(req, res, ROOT + '/studio/public/index.html', {
      'content-security-policy':
        "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss: data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
  // Files of a video can contain code. Opened directly, they get no access to the studio. Scenes are shown only through /p/.
  if (url.startsWith('/videos/')) {
    if (!me) return send(res, 401, { error: 'Sign in first.' });
    const [n, ...rest] = url.slice(8).split('/'),
      f = L.validName(n) && L.exists(n) && below(L.dir(n), rest.join('/'));
    return f
      ? sendFile(req, res, f, { 'content-security-policy': 'sandbox' })
      : send(res, 404, { error: 'Not found.' });
  }
  const m = url !== '/engine/page.html' && Object.keys(SHARED).find(m => url.startsWith(m)),
    f = m && below(SHARED[m], url.slice(m.length));
  return f ? sendFile(req, res, f) : send(res, 404, { error: 'Not found.' });
}

// ---- the preview of scenes: code of a video, in a frame without any access to the studio. Its address is a secret that works for one project.
const views = new Map(),
  DAY = 864e5;
function viewFor(n) {
  const u = C.user();
  for (const [t, v] of views)
    if (Date.now() - v.at > DAY) views.delete(t);
    else if (v.user === u && v.name === n) {
      v.at = Date.now();
      return t;
    }
  const t = crypto.randomBytes(24).toString('base64url');
  views.set(t, { user: u, name: n, at: Date.now() });
  return t;
}
const preview = n => {
  const t = viewFor(n),
    s = Styles.load(L.settings(n).style || 'studio'),
    w = Styles.files(s.name)
      .map(f => f.split('.').pop())
      .join(',');
  return `/p/${t}/engine/page.html?${new URLSearchParams({ video: n, base: `/p/${t}/video/`, bridge: '1', ...(w ? { style: `/p/${t}/style/`, with: w } : {}) })}`;
};
function isolated(req, res, url) {
  const [, , t, area, ...rest] = url.split('/'),
    v = views.get(t),
    rel = rest.join('/');
  if (!v || (!U.actor(v.user) && U.PANEL)) return send(res, 404, { error: 'Not found.' });
  v.at = Date.now();
  return C.asUser(v.user, () => {
    const root = {
        engine: ROOT + '/engine',
        video: L.dir(v.name),
        style: Styles.dir(L.settings(v.name).style || 'studio'),
        styles: ROOT + '/styles',
        node_modules: /^@fontsource(-variable)?\//.test(rel) ? ROOT + '/node_modules' : '',
      }[area],
      f = root && L.exists(v.name) && below(root, rel),
      own = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}/p/${t}/`;
    if (!f) return send(res, 404, { error: 'Not found.' });
    return sendFile(req, res, f, {
      'access-control-allow-origin': '*',
      'referrer-policy': 'no-referrer',
      'content-security-policy': `sandbox allow-scripts; default-src ${own} data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'`,
    });
  });
}

// ---- links that work once or for a short time, so another app can send and fetch large files without knowing a password
const links = new Map(),
  HOUR = 36e5,
  sha = t => crypto.createHash('sha256').update(t).digest('hex'),
  bearerOf = req => /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1] || '';
const link = (req, x) => {
  for (const [k, v] of links) if (v.end < Date.now()) links.delete(k);
  const k = crypto.randomBytes(24).toString('base64url');
  links.set(k, { ...x, user: C.user(), ...(bearerOf(req) ? { app: sha(bearerOf(req)) } : {}), end: Date.now() + HOUR });
  return `${base(req)}/t/${k}`;
};
const base = req => `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
async function linked(req, res, url) {
  const k = url.slice(3),
    x = links.get(k);
  if (!x || x.end < Date.now() || (U.PANEL && !U.actor(x.user)) || (x.app && !U.hasKey(x.app)))
    return send(res, 404, { error: 'This link has expired.' });
  return C.asUser(x.user, async () => {
    if (x.kind === 'download' && x.style && ['GET', 'HEAD'].includes(req.method))
      return Zip.write(zipHead(res, x.name), Styles.packed(x.style));
    if (['PUT', 'POST'].includes(req.method) && x.kind === 'style') {
      links.delete(k);
      return send(res, 200, await styleIn(req));
    }
    if (x.kind === 'download' && ['GET', 'HEAD'].includes(req.method))
      return x.zip
        ? Zip.write(zipHead(res, x.name), Bundle.files(x.project, x.what || 'project', x.footage !== false))
        : sendFile(req, res, Files.where(x.project, x.file), {
            'content-disposition': disposition(path.basename(x.file)),
          });
    if (['PUT', 'POST'].includes(req.method) && x.kind === 'upload') {
      links.delete(k);
      return send(res, 200, await upload(req, x.project, x.name));
    }
    if (['PUT', 'POST'].includes(req.method) && x.kind === 'order') {
      links.delete(k);
      const f = Inbox.place(x.name);
      await save(req, f.path);
      return send(res, 200, { file: f.file });
    }
    if (['PUT', 'POST'].includes(req.method) && x.kind === 'import') {
      links.delete(k);
      return send(res, 200, await importing(req, x.name));
    }
    send(res, 405, { error: 'Use this link to ' + x.kind + '.' });
  });
}
const disposition = n =>
  `attachment; filename="${n.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(n)}`;
const zipHead = (res, name) => {
  res.writeHead(200, {
    'content-type': 'application/zip',
    'content-disposition': disposition(name),
    'cache-control': 'no-store',
  });
  return res;
};
// A file for a project: stored, and prepared for the timeline
async function upload(req, n, name) {
  const { file, kind } = Files.place(n, name);
  await save(req, `${L.dir(n)}/${file}`);
  const job = kind !== 'document' && !/\.svg$/i.test(file) ? J.start(C.user(), n, 'media', ['add', file]) : null;
  return { file, kind, job: job || J.current(C.user(), n) };
}
async function importing(req, name) {
  const d = C.home() + '/import';
  fs.mkdirSync(d, { recursive: true });
  const f = `${d}/${crypto.randomUUID()}.zip`;
  try {
    await save(req, f);
    return await Lib.unpack(f, { name: name || undefined });
  } finally {
    fs.rmSync(f, { force: true });
    fs.rmSync(f + '.part', { force: true });
  }
}
// A style somebody shared: kept aside and shown, until a person or an AI confirms it with styles.import
async function styleIn(req) {
  const h = Styles.hold();
  try {
    await save(req, h.file);
    return { held: h.id, ...(await Styles.look(h.file)) };
  } catch (e) {
    fs.rmSync(h.file, { force: true });
    throw e;
  } finally {
    fs.rmSync(h.file + '.part', { force: true });
  }
}
// Show something in the file browser of this computer. Only for a person sitting at it.
const inDocker = !!process.env.STUDIO_DOCKER,
  here = req =>
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'];
const canOpen = req =>
  !inDocker &&
  here(req) &&
  !C.user() &&
  (['darwin', 'win32'].includes(process.platform) || !!process.env.DISPLAY || !!process.env.WAYLAND_DISPLAY);
function openPath(req, p) {
  const roots = [L.videos(), C.home(), L.footage(), L.reposDir()]
    .filter(d => d && fs.existsSync(d))
    .map(d => fs.realpathSync(d));
  let real;
  try {
    real = fs.realpathSync(p);
  } catch {
    throw Error('This does not exist.');
  }
  if (!roots.some(r => real === r || real.startsWith(r + path.sep)))
    throw Error('Only folders of the studio can be opened.');
  if (C.user() && real.startsWith(fs.realpathSync(C.DATA) + path.sep) && !real.startsWith(roots[1]))
    throw Error('Only folders of the studio can be opened.');
  const dir = fs.statSync(real).isDirectory() ? real : path.dirname(real),
    host = Act.hostPath(dir),
    mac = process.platform === 'darwin',
    win = process.platform === 'win32';
  if (!canOpen(req)) return { opened: false, path: host };
  const cmd = process.env.STUDIO_OPEN || (mac ? 'open' : win ? 'explorer' : 'xdg-open');
  return new Promise(ok => {
    const c = spawn(cmd, [dir], { detached: true, stdio: 'ignore' });
    c.on('error', () => ok({ opened: false, path: host }));
    c.on('spawn', () => {
      c.unref();
      ok({ opened: true, path: host });
    });
  });
}

const start = (project, cmd, args = []) => J.start(C.user(), project, cmd, args.map(String));
const context = (req, via) => ({
  via,
  url: base(req),
  token: cookie(req),
  job: start,
  jobs: all =>
    all
      ? J.all()
          .reverse()
          .map(j => ({ ...j, who: U.find(j.user)?.login || '' }))
      : J.list(C.user()),
  stopJob: id => {
    if (id !== 'all' && !J.list(C.user()).some(j => j.id === id)) throw Error('There is no such job.');
    J.stop(C.user(), id === 'all' ? undefined : id);
  },
  open: p => openPath(req, p),
  halt,
  link: x => link(req, x),
  // Nothing may be using a project that is moved or renamed
  free(n) {
    if (n === undefined ? J.any() : J.busy(C.user(), n))
      throw Error('Wait for the current work to finish, or cancel it.');
    if (n !== undefined) for (const [id, t] of terms) if (id.startsWith(`${C.user()}/${n}/`)) t.pty.kill();
  },
  // The first admin's id is empty, so their terminals start with "/"
  async endUser(id, { work = false } = {}) {
    for (const [k, t] of terms) if (k.startsWith(id + '/')) t.pty.kill();
    if (work) {
      J.stop(id);
      halt(undefined, id);
      await C.asUser(id, () => Chat.stopAll());
    }
  },
});

const mtime = f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0;
const look = n =>
  [
    `${L.dir(n)}/scenes.js`,
    `${L.dir(n)}/build/3d/drafts`,
    ...['engine.js', 'parts.js', 'style.css', 'page.html'].map(f => `${ROOT}/engine/${f}`),
  ]
    .map(mtime)
    .join('-');
const film = n => L.kind(n) === 'footage',
  { outputs, publish, chapters } = Bundle;
// Pictures and clips in assets/, with a note on what was generated
const assets = n => {
  const g = new Map(G.made(n).map(x => [x.file, x])),
    d = L.dir(n) + '/assets';
  return {
    assets: (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String) : [])
      .filter(f => M.TYPES.image.test(f) || M.TYPES.video.test(f) || /\.svg$/i.test(f))
      .sort()
      .map(f => ({
        file: 'assets/' + f,
        at: mtime(`${d}/${f}`),
        clip: M.TYPES.video.test(f),
        generated: g.get('assets/' + f)?.prompt,
      })),
    generated: G.used(n).length,
    waiting: G.open(n).length,
  };
};
// layers are left out: they can change while someone records
const extra = n =>
  ['layers.json', 'media.json', 'look.json', 'publish.json', 'output'].map(f => mtime(`${L.dir(n)}/${f}`)).join('-');
const version = n =>
  film(n)
    ? ['edit.json', 'media.json', 'project.json', 'thumbnail.js'].map(f => mtime(`${L.dir(n)}/${f}`)).join('-')
    : [
        look(n),
        mtime(L.dir(n) + '/SCRIPT.md'),
        Script.stamp(n),
        mtime(L.dir(n) + '/project.json'),
        L.audioStamp(n),
      ].join('-');
// Who writes down what is said in the chat; off also for someone who may not spend money
const hears = () => {
  const p = C.get('listen.provider');
  return p === 'openrouter' && !U.may('generate') ? 'off' : p;
};
const common = n => ({
  music: E.musicOf(n),
  saved: Ver.status(n),
  options: O.values(n),
  extra: extra(n),
  host: Act.hostPath(L.dir(n)),
  hear: hears(),
  ...(p => ({ folder: p?.folder || '', archived: !!p?.archived }))(Lib.list({ state: 'all' }).find(p => p.name === n)),
});
function project(n) {
  if (film(n)) {
    const e = E.load(n);
    return {
      name: n,
      kind: 'footage',
      ...L.settings(n),
      title: L.title(n),
      file: L.fileName(n),
      version: version(n),
      look: '',
      path: L.dir(n),
      duration: layout(e).duration,
      clips: e.clips.length,
      scenes: [],
      output: outputs(n),
      finalAt: mtime(L.dir(n) + '/output/final.mp4'),
      thumbAt: mtime(L.dir(n) + '/output/thumbnail.png'),
      hasThumb: fs.existsSync(L.dir(n) + '/thumbnail.js'),
      publish: publish(n),
      chapters: F.chapters(e).trim(),
      ...common(n),
      ...assets(n),
      speech: Speech.providers(),
      assistants: helpers(n),
    };
  }
  const T = L.timings(n),
    out = outputs(n);
  const scenes = T.map((s, i) => {
    const r = L.recordedIn(n, i + 1, s);
    return {
      ...s,
      recorded: r.map(r => (r ? r.kind : null)),
      parts: r.map(r => !!r?.part),
      spans: r.map(r => r && { dur: r.dur }),
      pauses: r.map(r => r?.pause || 0),
      canUndo: L.canUndo(n, i + 1),
    };
  });
  return {
    name: n,
    ...L.settings(n),
    title: L.title(n),
    file: L.fileName(n),
    version: version(n),
    look: look(n),
    path: L.dir(n),
    duration: T.reduce((a, s) => a + s.duration, 0),
    scenes,
    output: out,
    finalAt: mtime(L.dir(n) + '/output/final.mp4'),
    thumbAt: mtime(L.dir(n) + '/output/thumbnail.png'),
    hasThumb: fs.existsSync(L.dir(n) + '/thumbnail.js'),
    publish: publish(n),
    chapters: chapters(T, O.value(n, 'fps')),
    ...common(n),
    layers: E.load(n).over.length,
    script: (({ count, text, undo }) => ({ count, text, undo }))(Script.changes(n)),
    ...assets(n),
    speech: Speech.providers(),
    assistants: helpers(n),
  };
}
// ---- downloads
// The assistants for a project, and which of them has a terminal that is still running
const helpers = n => Chat.assistants(n).map(a => ({ ...a, running: terms.has(`${C.user()}/${n}/${a.id}`) }));
// Everything the timeline page shows
// The tracks of a video with a script: its scenes, voice and music, and what lies over them
const tracks = n => {
  const e = E.load(n),
    m = E.media(n);
  return {
    edit: e,
    media: Object.fromEntries(
      Object.entries(m).map(([k, x]) => [k, { ...x, ready: fs.existsSync(M.home(n, k) + '/ready.json') }]),
    ),
    ...E.canUndo(n),
    problems: [],
    captions: e.over.some(o => o.type === 'captions') ? F.spoken(n, e) : [],
    project: project(n),
  };
};
const filmView = n => {
  const e = E.load(n),
    m = E.media(n);
  return {
    edit: e,
    media: Object.fromEntries(
      Object.entries(m).map(([k, x]) => [
        k,
        { ...x, ready: fs.existsSync(M.home(n, k) + '/ready.json'), words: !!M.transcript(n, k) },
      ]),
    ),
    ...E.canUndo(n),
    problems: F.problems(n),
    footage: !!L.footage() && fs.existsSync(L.footage()),
    listen: C.get('listen.provider'),
    project: project(n),
  };
};
// Large files go straight to disk
const save = (req, f) =>
  new Promise((ok, no) => {
    const w = fs.createWriteStream(f + '.part'),
      bad = e => {
        w.destroy();
        fs.rmSync(f + '.part', { force: true });
        no(e);
      };
    req.on('aborted', () => bad(Error('The upload was interrupted.')));
    req.on('error', bad);
    w.on('error', bad);
    w.on('finish', () => {
      fs.renameSync(f + '.part', f);
      ok();
    });
    req.pipe(w);
  });
async function received(req, n) {
  // an uploaded audio file, as samples
  const d = L.dir(n) + '/build/upload',
    f = `${d}/in-${crypto.randomUUID()}`;
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(f, await body(req, 1e9));
  try {
    const x = await L.decode(f);
    if (x.length < L.RATE * 0.1) throw Error('There is no sound in this file.');
    return x;
  } finally {
    fs.rmSync(f, { force: true });
  }
}
const partsOf = (T, scene) =>
  T.flatMap((s, i) =>
    scene && scene !== i + 1 ? [] : s.lines.map((l, k) => ({ scene: i + 1, line: k, text: l.text })),
  );

const SPACE = req => new URL(req.url, 'http://x').searchParams;
async function api(req, res, url, me) {
  Zone.saw(req.headers['x-zone']);
  const p = url.slice(5).split('/').map(decodeURIComponent),
    q = async () => JSON.parse((await body(req, 1e5)).toString() || '{}'),
    GET = req.method === 'GET',
    POST = req.method === 'POST';
  const jobView = () => J.current(C.user(), SPACE(req).get('project') || undefined);
  if (p[0] === 'job') {
    if (GET) return send(res, 200, jobView());
    if (req.method === 'DELETE') {
      J.stop(C.user(), SPACE(req).get('id') || undefined);
      return send(res, 200, jobView());
    }
  }
  if (p[0] === 'do' && POST) {
    const r = await Act.run(p[1], JSON.parse((await body(req, 8e6)).toString() || '{}'), context(req, 'page'));
    if (/^schedule\./.test(p[1])) beat();
    return send(res, 200, r);
  }
  if (p[0] === 'actions' && GET) return send(res, 200, { actions: Act.list() });
  if (p[0] === 'import' && POST) return send(res, 200, await importing(req, SPACE(req).get('name')));
  if (p[0] === 'blender' && p[1] === 'picture' && GET)
    return fs.existsSync(B3.testPicture())
      ? sendFile(req, res, B3.testPicture())
      : send(res, 404, { error: 'Not found.' });
  if (p[0] === 'styles' && p[1] === 'import' && !p[2] && POST) return send(res, 200, await styleIn(req));
  if (p[0] === 'styles' && p[2] === 'zip' && GET)
    return Zip.write(zipHead(res, `style-${p[1]}.zip`), Styles.packed(p[1]));
  if (p[0] === 'styles' && p[2] === 'picture' && GET) {
    const s = Styles.load(p[1]),
      f = !s.missing && ['preview.jpg', 'preview.png'].map(f => below(s.dir, f)).find(Boolean);
    return f ? sendFile(req, res, f) : send(res, 404, { error: 'Not found.' });
  }
  if (p[0] === 'settings') {
    const view = () => ({
      groups: C.GROUPS,
      settings: C.all(),
      keys: C.keys(),
      components: K.list(),
      spending: Spend.status(),
      data: Act.hostPath(C.home()),
      docker: inDocker,
      admin: me.admin,
      rights: me.rights,
      panel: U.PANEL,
      me: { login: me.login, name: me.name },
    });
    if (!p[1] && GET) return send(res, 200, view());
    if (!p[1] && POST) {
      await Act.run('settings.set', await q(), context(req, 'page'));
      return send(res, 200, view());
    }
    if (p[1] === 'key' && POST) {
      const { name, key } = await q();
      C.setKey(name, key);
      return send(res, 200, view());
    }
    if (p[1] === 'test' && POST) return send(res, 200, { text: await S.testKey((await q()).name) });
    if (p[1] === 'models' && GET) return send(res, 200, { models: await S.named(p[2], SPACE(req).get('id')) });
    if (p[1] === 'components' && POST) {
      const { name, action } = await q();
      await Act.run(action === 'remove' ? 'downloads.remove' : 'downloads.add', { name }, context(req, 'page'));
      return send(res, 200, view());
    }
  }
  if (p[0] === 'schedule') {
    const view = () => ({
      on: C.get('schedule.on'),
      docker: inDocker,
      zone: Dates.here(), // for orders from before zones were kept
      may: !!me.rights.schedule,
      items: R.items()
        .filter(i => i.next)
        .map(i => ({ ...i, words: R.words(i.when), uses: R.uses(i) })),
      series: Series.list({ log: 60 }),
      folders: Lib.folders(),
      runs: R.runs()
        .filter(r => !r.series)
        .map(r => ({
          ...r,
          log: r.log.slice(-60),
          stages: R.stagesOf(r),
          uses: R.uses(r),
          session: undefined,
          apart: undefined,
          spent: r.project ? Spend.spentOn(r.project) : 0,
          exists: !!r.project && L.exists(r.project),
          ...(r.project && L.exists(r.project) ? { name: L.title(r.project), cover: Lib.cover(r.project) } : {}),
        })),
      days: R.DAYS,
      repos: L.repos(),
      footage: !!L.footage() && fs.existsSync(L.footage()),
      options: O.form(),
      styles: Styles.list().map(({ dir, prompt, avoid, ...s }) => s),
      limit: Spend.limits(),
      assistants: Chat.forJobs(),
      ready: A.ASSISTANTS[C.get('assistant.tool')].ready(),
    });
    if (GET && !p[1]) return send(res, 200, view());
    if (p[1] === 'files' && POST) {
      U.need('schedule');
      const x = Inbox.place(SPACE(req).get('name'));
      await save(req, x.path);
      return send(res, 200, { file: x.file });
    }
    if (POST) {
      const x = await q(),
        a = {
          add: 'add',
          edit: 'edit',
          run: 'run',
          remove: 'remove',
          answer: 'answer',
          continue: 'continue',
          forget: 'forget',
          stop: 'stop',
        }[p[1]];
      if (!a) return send(res, 404, { error: 'Not found.' });
      await Act.run('schedule.' + a, a === 'add' ? { order: x } : x, context(req, 'page'));
      beat();
      return send(res, 200, view());
    }
  }
  if (p[0] === 'footage' && GET) U.need('folders');
  if (p[0] === 'footage' && GET)
    return send(res, 200, M.browse(new URL(req.url, 'http://x').searchParams.get('sub') || ''));
  if (p[0] === 'speech' && p[1] && GET) return send(res, 200, await Speech.options(p[1]));
  if (p[0] === 'projects' && !p[1]) {
    if (GET) {
      const z = SPACE(req),
        list = Lib.list({
          search: z.get('search') || '',
          folder: z.has('folder') ? z.get('folder') : undefined,
          state: z.get('state') || 'active',
          sort: z.get('sort') || 'changed',
        }).map(b => {
          const n = b.name;
          try {
            const f = film(n),
              e = f ? E.load(n) : null,
              T = f ? [] : L.timings(n),
              rec = T.flatMap((s, i) => L.recordedIn(n, i + 1, s));
            return {
              ...b,
              duration: f ? layout(e).duration : T.reduce((a, s) => a + s.duration, 0),
              ...(f
                ? { clips: e.clips.length }
                : { scenes: T.length, lines: rec.length, recorded: rec.filter(Boolean).length }),
              kind: f ? 'footage' : undefined,
            };
          } catch (e) {
            return { ...b, error: e.message };
          }
        });
      return send(res, 200, {
        projects: list,
        folders: Lib.folders(),
        counts: Lib.list({ state: 'all' }).map(p => ({ folder: p.folder, archived: p.archived })),
        trash: Lib.trashed().length,
        repos: L.repos(),
        reposDir: L.reposDir(),
        videos: Act.hostPath(L.videos()),
        open: L.videos(),
      });
    }
    if (POST) {
      const { name, repo, footage, format, options = {}, folder } = await q();
      const n = L.create(name, repo || options.repo || undefined, {
        footage: !!footage,
        format: format || options.format || 'wide',
        options,
      });
      if (folder) await Lib.move(n, folder);
      return send(res, 200, { name: n });
    }
  }
  if (p[0] === 'projects' && L.exists(p[1])) {
    const n = p[1];
    if (!p[2] && GET) {
      const back = await Takes.recover(n);
      await Ver.begin(n);
      return send(res, 200, { ...project(n), ...(back.length ? { recovered: back.length } : {}) });
    }
    if (p[2] === 'takes' && POST) {
      if (!p[3]) return send(res, 200, Takes.begin(n, await q()));
      if (p[4] === 'finish') {
        const r = await Takes.finish(n, p[3], (await q()).stop);
        return send(res, 200, { ...r, project: project(n) });
      }
      return send(res, 200, Takes.add(n, p[3], +SPACE(req).get('at'), await body(req, 3e7)));
    }
    if (p[2] === 'version' && GET)
      return send(res, 200, {
        version: version(n),
        extra: extra(n),
        saved: Ver.status(n),
        job: J.current(C.user(), n)?.id || '',
        hear: hears(),
      });
    if (p[2] === 'preview' && POST) return send(res, 200, { url: preview(n) });
    if (p[2] === 'files' && p[3] === 'upload' && POST)
      return send(res, 200, await upload(req, n, SPACE(req).get('name')));
    if (p[2] === 'files' && p[3] === 'get' && GET) {
      const f = SPACE(req).get('file'),
        real = Files.where(n, f);
      return sendFile(req, res, real, {
        'content-security-policy': 'sandbox',
        ...(SPACE(req).has('download') ? { 'content-disposition': disposition(path.basename(real)) } : {}),
      });
    }
    if (p[2] === 'hear' && POST) {
      if (C.get('listen.provider') !== 'vosk') U.need('generate');
      const d = L.dir(n) + '/build/upload',
        f = `${d}/said-${crypto.randomUUID()}`;
      fs.mkdirSync(d, { recursive: true });
      try {
        fs.writeFileSync(f, await body(req, 2e7));
        return send(res, 200, await H.hear(n, f));
      } finally {
        fs.rmSync(f, { force: true });
      }
    }
    if (p[2] === 'tracks' && GET) return send(res, 200, tracks(n));
    if (p[2] === 'peaks' && GET) {
      const b = await Peaks.peaks(n, SPACE(req).get('of'));
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': b.length,
        'cache-control': 'no-store',
      });
      return res.end(b);
    }
    if (p[2] === 'strip' && GET) return sendFile(req, res, await Peaks.strip(n, SPACE(req).get('id')));
    if (p[2] === 'edit' && POST && !film(n)) {
      const { ops, version: v } = JSON.parse((await body(req, 2e6)).toString());
      let r;
      try {
        r = await E.apply(n, ops, { version: v });
      } catch (e) {
        if (e.conflict) return send(res, 409, { error: e.message });
        throw e;
      }
      return send(res, 200, { ids: r.ids, ...tracks(n) });
    }
    if (p[2] === 'settings' && POST) {
      const x = await q(),
        set = {};
      if ('wpm' in x) {
        if (!(x.wpm >= 90 && x.wpm <= 220)) throw Error('Pace must be between 90 and 220 words per minute.');
        set.wpm = Math.round(x.wpm);
      }
      if ('voice' in x) {
        const { provider, model, voice, speed } = x.voice || {};
        if (!['elevenlabs', 'openrouter'].includes(provider)) throw Error('Choose a voice provider.');
        set.voice = {
          ...L.settings(n).voice,
          provider,
          model: String(model || ''),
          voice: String(voice || ''),
          speed: Math.max(0.5, Math.min(2, +speed || 1)),
        };
      }
      if ('level' in x) set.music = { ...L.settings(n).music, level: Math.max(-40, Math.min(0, +x.level || 0)) };
      if (x.music === null) await E.useMusic(n, '');
      L.setSettings(n, set);
      return send(res, 200, project(n));
    }
    if (film(n)) {
      const u = new URL(req.url, 'http://x').searchParams;
      if (p[2] === 'film' && GET) return send(res, 200, filmView(n));
      if (p[2] === 'edit' && POST) {
        const { ops, version } = JSON.parse((await body(req, 2e6)).toString());
        let r;
        try {
          r = await E.apply(n, ops, { version });
        } catch (e) {
          if (e.conflict) return send(res, 409, { error: e.message });
          throw e;
        }
        return send(res, 200, { ids: r.ids, ...filmView(n) });
      }
      if (p[2] === 'media' && p[3] === 'upload' && POST) {
        const name = path.basename(u.get('name') || '').replace(/[^\p{L}\p{N}. _()-]/gu, '_'),
          ext = path.extname(name);
        if (!Object.values(M.TYPES).some(t => t.test(name))) throw Error('This kind of file cannot be used.');
        const d = L.dir(n) + '/footage';
        fs.mkdirSync(d, { recursive: true });
        let f = name,
          k = 2;
        while (fs.existsSync(`${d}/${f}`)) f = `${path.basename(name, ext)}-${k++}${ext}`;
        await save(req, `${d}/${f}`);
        return send(res, 200, { file: 'footage/' + f });
      }
      if (p[2] === 'media' && p[4] === 'remove' && POST) {
        await M.forget(n, p[3]);
        return send(res, 200, filmView(n));
      }
      if (p[2] === 'transcripts' && p[3]) {
        if (!Object.hasOwn(E.media(n), p[3])) throw Error('There is no such media.');
        if (GET) return send(res, 200, M.transcript(n, p[3]) || { words: [] });
        if (POST) return send(res, 200, H.correct(n, p[3], JSON.parse((await body(req, 2e6)).toString()).text));
      }
      if (p[2] === 'over' && p[4] === 'voice' && POST) {
        await E.setVoice(n, p[3], L.trimSilence(await received(req, n)), u.get('kind') === 'mic' ? 'mic' : 'upload');
        return send(res, 200, filmView(n));
      }
    }
    if (p[2] === 'publish' && POST) {
      const x = await q();
      fs.writeFileSync(
        L.dir(n) + '/publish.json',
        JSON.stringify(
          {
            title: String(x.title || ''),
            description: String(x.description || ''),
            tags: (x.tags || []).map(t => String(t).trim()).filter(Boolean),
          },
          null,
          1,
        ) + '\n',
      );
      return send(res, 200, project(n));
    }
    if (p[2] === 'estimate' && POST) {
      const x = await q(),
        made = ['image', 'clip'].includes(x.kind) ? await G.plan(n, x.kind, { ...x, model: x.use }) : null,
        what =
          made && x.kind === 'clip'
            ? `A clip of ${made.seconds} s${made.resolution ? ' in ' + made.resolution : ''}. `
            : '',
        usd = made
          ? made.usd
          : x.kind === 'transcribe'
            ? await H.estimate(H.plan(n, x.id ? [String(x.id)] : null))
            : x.kind === 'voice'
              ? await Speech.estimate(x, +x.amount || 0)
              : x.kind === 'compose'
                ? null
                : await S.price(String(x.kind), String(x.model || ''), +x.amount || 1, x);
      return send(res, 200, {
        usd,
        text: what + (usd === null ? 'Price not known in advance.' : `About ${Spend.money(usd)}.`),
        refusal: Spend.refusal(
          n,
          usd,
          Spend.ownPays(
            x.kind === 'voice'
              ? [x.provider || 'openrouter', 'voice']
              : x.kind === 'compose'
                ? ['elevenlabs']
                : ['openrouter', { image: 'images', clip: 'video', transcribe: 'listen' }[x.kind]],
          ),
        ),
        spent: Spend.spentOn(n),
      });
    }
    if (p[2] === 'bundle' && GET) {
      const l = Bundle.files(n, p[3], SPACE(req).get('footage') !== '0');
      return Zip.write(zipHead(res, Bundle.name(n, p[3])), l);
    }
    if (p[2] === 'music' && POST) {
      const x = new URL(req.url, 'http://x').searchParams.get('name') || '',
        ext = (path
          .extname(x)
          .slice(1)
          .toLowerCase()
          .match(/^(mp3|wav|m4a|ogg|opus|flac)$/) || [])[0];
      const b = await body(req, 3e8);
      if (!ext) throw Error('Use an mp3, wav, m4a, ogg, opus or flac file.');
      let f = `audio/music-uploaded.${ext}`;
      for (let k = 2; fs.existsSync(`${L.dir(n)}/${f}`); k++) f = `audio/music-uploaded-${k}.${ext}`;
      const tmp = `${L.dir(n)}/build/music.${ext}`;
      fs.mkdirSync(L.dir(n) + '/audio', { recursive: true });
      fs.mkdirSync(L.dir(n) + '/build', { recursive: true });
      fs.writeFileSync(tmp, b);
      try {
        await L.decode(tmp);
      } catch (e) {
        fs.rmSync(tmp);
        throw e;
      }
      fs.renameSync(tmp, `${L.dir(n)}/${f}`);
      Tunes.record(n, { file: f, about: path.basename(x), seconds: Tunes.secondsOf(`${L.dir(n)}/${f}`) });
      await Tunes.use(n, { file: f, about: path.basename(x) });
      return send(res, 200, project(n));
    }
    if (p[2] === 'upload' && POST) {
      const T = L.timings(n);
      if (p[3] === 'apply') {
        const { id, cuts, scene } = await q(),
          parts = partsOf(T, scene);
        if (
          !/^[\w-]+$/.test(id) ||
          !Array.isArray(cuts) ||
          cuts.length !== parts.length + 1 ||
          cuts.some((c, i) => !(c >= 0) || (i && c <= cuts[i - 1]))
        )
          throw Error('The script changed. Upload the file again.');
        const f = `${L.dir(n)}/build/upload/${id}.wav`,
          x = L.readWav(fs.readFileSync(f)),
          by = {};
        parts.forEach((q, i) =>
          (by[q.scene] ??= []).push({
            line: q.line,
            pcm: L.trimSilence(L.slice(x, cuts[i], cuts[i + 1])),
            kind: 'upload',
          }),
        );
        for (const s in by) L.addClips(n, +s, T[s - 1], by[s]);
        fs.rmSync(f);
        return send(res, 200, project(n));
      }
      const scene = +new URL(req.url, 'http://x').searchParams.get('scene') || 0,
        parts = partsOf(T, scene),
        x = await received(req, n);
      if (!parts.length) throw Error('No such scene.');
      const id = crypto.randomUUID(),
        r = L.splitSpeech(
          x,
          parts.map(q => q.text),
        );
      fs.writeFileSync(`${L.dir(n)}/build/upload/${id}.wav`, L.writeWav(x));
      return send(res, 200, { id, scene, seconds: x.length / L.RATE, parts, ...r });
    }
    if (p[2] === 'render' && POST) {
      const { cmd, arg } = await q();
      if (
        ['speak', 'image', 'clip', 'compose'].includes(cmd) ||
        (cmd === 'transcribe' && C.get('listen.provider') !== 'vosk')
      )
        U.need('generate');
      if (cmd === 'final' && arg && typeof arg === 'object')
        return send(res, 200, (await Act.run('video.make', { project: n, ...arg }, context(req, 'page'))).job);
      if (
        ![
          'final',
          'thumbnail',
          'speak',
          'music',
          'compose',
          'image',
          'clip',
          'media',
          ...(film(n) ? ['transcribe'] : []),
        ].includes(cmd)
      )
        throw Error('Unknown command.');
      if (cmd === 'image' || cmd === 'clip') {
        if (arg === 'resume' && cmd === 'clip') {
          start(n, cmd, ['resume']);
          return send(res, 200, jobView());
        }
        const x = arg || {};
        await G.plan(n, cmd, x);
        start(n, cmd, [
          String(x.prompt).replace(/^-+/, ''),
          ...[
            ['ratio', x.ratio],
            ['size', x.resolution],
            ['seconds', x.seconds],
            ['from', x.from],
            ['name', x.name],
            ['model', x.use],
          ].flatMap(([k, v]) => (v ? ['--' + k, String(v)] : [])),
          ...(x.sound ? ['--sound'] : []),
        ]);
        return send(res, 200, jobView());
      }
      if (cmd === 'media') {
        if (typeof arg !== 'string' || !arg) throw Error('Choose a file.');
        start(n, 'media', ['add', arg]);
        return send(res, 200, jobView());
      }
      if (cmd === 'transcribe') {
        const pl = H.plan(n, arg ? [String(arg)] : null);
        if (!pl.ids.length) throw Error('Everything with sound already has a transcript.');
      }
      if (film(n) && cmd === 'speak' && arg && arg !== 'all') {
        if (!E.load(n).over.some(o => o.type === 'voice' && o.id === arg)) throw Error('Unknown voice-over.');
        start(n, cmd, [arg]);
        return send(res, 200, jobView());
      }
      const a = arg === undefined ? [] : [String(arg)];
      if (cmd === 'speak' && a[0] && !/^(all|\d+(:\d+)?)$/.test(a[0])) throw Error('Unknown sentence.');
      if (cmd === 'music') {
        return send(
          res,
          200,
          (
            await Act.run(
              'music.make',
              { project: n, ...(arg && typeof arg === 'object' ? arg : { style: a[0] }) },
              context(req, 'page'),
            )
          ).job,
        );
      }
      if (cmd === 'compose' && !(a[0]?.trim().length > 3)) throw Error('Describe the music.');
      start(n, cmd, a);
      return send(res, 200, jobView());
    }
    if (p[2] === 'scenes') {
      const s = +p[3],
        scene = L.timings(n)[s - 1];
      if (!Number.isInteger(s) || !scene) return send(res, 404, { error: 'No such scene.' });
      if (p[4] === 'voice' && GET) return sendSound(req, res, voiceOf(n, s, scene));
      if (p[4] === 'remove' && POST) {
        const { lines } = await q();
        L.removeLines(n, s, scene, lines || []);
        return send(res, 200, project(n));
      }
      if (p[4] === 'lines') {
        const k = +p[5];
        if (!scene.lines[k]) return send(res, 404, { error: 'No such sentence.' });
        if (p[6] === 'audio' && GET) return sendSound(req, res, L.writeWav(L.sentence(n, s, scene, k)));
        if (p[6] === 'upload' && POST) {
          const x = await received(req, n);
          L.addClips(n, s, scene, [{ line: k, pcm: L.trimSilence(x), kind: 'upload' }]);
          return send(res, 200, project(n));
        }
        if (p[6] === 'edit' && POST) {
          L.editLine(n, s, scene, k, await q());
          return send(res, 200, project(n));
        }
      }
      if (p[4] === 'undo' && POST) {
        L.undoRecording(n, s);
        return send(res, 200, project(n));
      }
    }
  }
  send(res, 404, { error: 'Not found.' });
}

// ---- who is asking
const COOKIE = (process.env.PUBLIC_PORT || PORT) == 4600 ? 'studio' : 'studio' + (process.env.PUBLIC_PORT || PORT);
const cookie = req =>
  (req.headers.cookie || '')
    .split(/;\s*/)
    .map(c => c.split('='))
    .find(c => c[0] === COOKIE)?.[1] || '';
const setCookie = (req, res, t) =>
  res.setHeader(
    'set-cookie',
    `${COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${t ? 2592000 : 0}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`,
  );
const actor = req => {
  if (!U.PANEL) return U.actor('');
  const s = U.session(cookie(req));
  return s && U.actor(s.user);
};
const bearer = req => U.byToken(/^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1]);
async function account(req, res, p) {
  const from = req.socket.remoteAddress,
    who = {
      ip:
        ((inDocker || /^(::1|(::ffff:)?127\.0\.0\.1)$/.test(from)) &&
          String(req.headers['x-forwarded-for'] || '')
            .split(',')
            .pop()
            .trim()) ||
        from,
      agent: req.headers['user-agent'],
    },
    x = async () => JSON.parse((await body(req, 1e4)).toString() || '{}');
  if (p === 'me') {
    const a = actor(req);
    return send(res, 200, {
      panel: U.PANEL,
      setup: U.PANEL && !U.isSetUp(),
      docker: inDocker,
      opens: C.asUser(a?.id || '', () => canOpen(req)),
      ...(a
        ? C.asUser(a.id, () => ({ user: a, look: { design: C.get('look.design'), mode: C.get('look.mode') } }))
        : {}),
    });
  }
  if (!U.PANEL || req.method !== 'POST') return send(res, 404, { error: 'Not found.' });
  if (p === 'setup') {
    setCookie(req, res, await U.open(await U.setup(await x()), who.agent));
    return send(res, 200, { ok: true });
  }
  if (p === 'signin') {
    setCookie(req, res, await U.signIn(await x(), who));
    return send(res, 200, { ok: true });
  }
  if (p === 'signout') {
    await U.signOut(cookie(req));
    setCookie(req, res, '');
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Not found.' });
}
const server = http.createServer(async (req, res) => {
  if (!hostOk(req))
    return send(res, 403, {
      error: U.PANEL
        ? 'This address is not allowed. Add it to ALLOWED_HOSTS in .env.'
        : 'Open the studio at http://localhost:' + PORT,
    });
  let url;
  try {
    url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    return send(res, 400, { error: 'Bad address.' });
  }
  try {
    if (url.startsWith('/p/')) {
      if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: 'Not allowed.' });
      return isolated(req, res, url);
    }
    if (url.startsWith('/t/')) return await linked(req, res, url);
    if (url === '/mcp') {
      if (req.headers.origin && !originOk(req)) return send(res, 403, { error: 'Not allowed from another site.' });
      const a = bearer(req);
      if (!a) {
        res.setHeader('www-authenticate', 'Bearer');
        return send(res, 401, {
          error: 'Give the token of a connection. Make one in the studio, under Settings, Connections.',
        });
      }
      return await C.asUser(a.id, () => Mcp.handle(req, res, context(req, 'mcp')));
    }
    if (!['GET', 'HEAD'].includes(req.method) && !originOk(req))
      return send(res, 403, { error: 'Not allowed from another site.' });
    const raw = new URL(req.url, 'http://x').pathname;
    if (/^\/api\/(me|setup|signin|signout)$/.test(raw)) return await account(req, res, raw.slice(5));
    const me = actor(req);
    if (url.startsWith('/api/')) {
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      return await C.asUser(me.id, () => api(req, res, raw, me));
    }
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: 'Not allowed.' });
    return me ? C.asUser(me.id, () => file(req, res, url, me)) : file(req, res, url, null);
  } catch (e) {
    if (!res.headersSent)
      // 507: nothing was wrong with the request, but it could not be saved
      send(
        res,
        e.status >= 400 && e.status < 500 && e.status !== 404
          ? e.status
          : e.right
            ? 403
            : /^(ENOSPC|EDQUOT|EROFS|EACCES|EPERM|EIO|EMFILE)$/.test(e.code)
              ? 507
              : 400,
        { error: C.hide(e.message) },
      );
    else res.destroy();
  }
});

// ---- terminals: they keep running when the page is reloaded
const pty = await import('node-pty').then(
  m => m.default || m,
  e => (console.error('Terminal unavailable:', e.message), null),
);
const terms = new Map(),
  wss = new WebSocketServer({ noServer: true, maxPayload: 1e6 });
function term(n, kind, cols, rows) {
  const id = `${C.user()}/${n}/${kind}`;
  if (terms.has(id)) return terms.get(id);
  let cmd = process.env.SHELL || 'bash',
    args = [],
    env = { ...process.env, PATH: K.PATH(), STUDIO_USER: C.user() };
  if (Object.hasOwn(A.ASSISTANTS, kind)) {
    const { model, why, mode } = Chat.assistants(n).find(a => a.id === kind);
    if (why) throw Error(why);
    const a = A.ASSISTANTS[kind];
    ({ args, env } = a.panel(n, model, mode));
    cmd = K.findBin(a.bin);
  }
  Object.assign(env, { TERM: 'xterm-256color', COLORTERM: 'truecolor' });
  const t = { log: '', clients: new Set() };
  t.pty = pty.spawn(cmd, args, { name: 'xterm-256color', cols, rows, cwd: L.dir(n), env });
  t.pty.onData(d => {
    t.log = (t.log + d).slice(-200000);
    for (const c of t.clients) c.send(d);
  });
  t.pty.onExit(() => {
    terms.delete(id);
    for (const c of t.clients) c.close(4000);
  });
  terms.set(id, t);
  return t;
}
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {});
  let u;
  try {
    u = new URL(req.url, 'http://x');
  } catch {
    return sock.destroy();
  }
  const n = u.searchParams.get('project'),
    kind = u.searchParams.get('kind');
  const me = actor(req);
  if (
    !hostOk(req) ||
    !originOk(req) ||
    u.pathname !== '/term' ||
    !me?.rights.terminal ||
    !C.asUser(me.id, () => L.exists(n)) ||
    !['shell', ...Object.keys(A.ASSISTANTS)].includes(kind)
  )
    return sock.destroy();
  wss.handleUpgrade(req, sock, head, ws =>
    C.asUser(me.id, () => {
      if (!pty) {
        ws.send('The terminal could not be loaded. Run "npm install" again.\r\n');
        return ws.close(4001);
      }
      const size = (k, d) => Math.max(2, Math.min(500, +u.searchParams.get(k) || d));
      let t;
      try {
        t = term(n, kind, size('cols', 90), size('rows', 30));
      } catch (e) {
        ws.send(e.message + '\r\n');
        return ws.close(4001);
      }
      if (t.log) ws.send(t.log);
      t.clients.add(ws);
      ws.on('close', () => t.clients.delete(ws));
      ws.on('error', () => {});
      ws.on('message', m => {
        let x;
        try {
          x = JSON.parse(m);
        } catch {
          return;
        }
        if (!x || typeof x !== 'object') return;
        if (typeof x.d === 'string') t.pty.write(x.d);
        else if (x.cols > 1 && x.rows > 1)
          try {
            t.pty.resize(Math.min(500, x.cols | 0), Math.min(500, x.rows | 0));
          } catch {}
      });
    }),
  );
});
// ---- scheduled videos: one at a time, each in a process of its own
const makers = new Map(),
  halt = (id, user = C.user()) => {
    const m = makers.get(user);
    if (m && (!id || m.id === id))
      try {
        process.kill(-m.child.pid, 'SIGTERM');
      } catch {}
  };
let turn = [];
async function beat() {
  const users = U.PANEL
    ? U.all()
        .filter(u => U.actor(u.id)?.rights.schedule)
        .map(u => u.id)
    : [''];
  for (const u of users.sort((a, b) => turn.indexOf(a) - turn.indexOf(b)))
    await C.asUser(u, async () => {
      try {
        if (!C.get('schedule.on') || makers.has(u)) return;
        await R.due();
        await R.settled();
        await Series.beat();
        if (makers.has(u) || makers.size >= C.get('studio.jobs')) return;
        const live = R.runs();
        if (live.some(r => r.state === 'running')) return R.recover();
        const r = live.filter(r => r.state === 'queued').at(-1);
        if (!r) return;
        const c = spawn(process.execPath, [ROOT + '/video.mjs', 'work', r.id], {
          cwd: ROOT,
          env: { ...process.env, STUDIO: '', STUDIO_USER: u },
          detached: true,
          stdio: ['ignore', 'ignore', 'pipe'],
        });
        makers.set(u, { id: r.id, child: c });
        turn = [...turn.filter(x => x !== u), u];
        c.stderr.on('data', d => console.error(String(d).trim()));
        c.on('error', () => makers.delete(u));
        c.on('close', () => {
          makers.delete(u);
          setTimeout(beat, 300);
        });
      } catch (e) {
        console.error(e.message);
      }
    });
}
setInterval(beat, +process.env.STUDIO_TICK || 5000);
// Tasks of the assistants: what waits in line, was paused, or was cut off when the computer stopped
let tending = false;
async function tend() {
  if (tending) return;
  tending = true;
  await Chat.beat(true).catch(e => console.error(e.message));
  tending = false;
}
setInterval(tend, +process.env.STUDIO_TICK || 5000);
const bye = () => {
  for (const u of makers.keys()) halt(undefined, u);
  J.leave();
  for (const t of terms.values())
    try {
      t.pty.kill();
    } catch {}
  process.exit();
};
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Set PORT in .env.` : e.message);
  process.exit(1);
});
fs.mkdirSync(L.VIDEOS, { recursive: true });
L.upgrade();
Skills.share();
server.listen(PORT, HOST, () => {
  tend();
  J.restore(u => (U.PANEL ? !!U.actor(u) : !u));
  console.log(
    `Studio: http://localhost:${process.env.PUBLIC_PORT || PORT}\nVideos: ${L.VIDEOS}${L.REPOS ? `\nRepositories: ${L.REPOS}` : ''}${U.PANEL && !U.isSetUp() ? `\n\nCreate the admin in the page. The code is: ${U.setupCode()}` : ''}`,
  );
});
