import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { spawn, execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { services } from './services.mjs';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Tools the studio downloaded, which a test's own data folder does not have
const BINS = ['claude', 'opencode']
  .map(n => `${process.env.DATA_DIR || ROOT + '/data'}/components/${n}/node_modules/.bin`)
  .filter(d => fs.existsSync(d));
export const tool = n =>
  [...BINS, os.homedir() + '/.opencode/bin', ...(process.env.PATH || '').split(':')]
    .map(d => `${d}/${n}`)
    .find(f => fs.existsSync(f));
const freePort = () =>
  new Promise(r => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
// A test that breaks off or runs out of time takes its studios with it
const running = new Set();
process.on('exit', () => running.forEach(c => c.kill()));
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, () => process.exit(1));
// A studio of its own: temporary videos, settings and repositories, and stand-in services
export async function studio({ keys = true, start = true, env: more = {} } = {}) {
  const dir = fs.mkdtempSync(os.tmpdir() + '/video-studio-test-'),
    mock = await services(),
    port = await freePort();
  for (const d of ['videos', 'data', 'repos/demo-lib', 'footage']) fs.mkdirSync(`${dir}/${d}`, { recursive: true });
  const env = {
    ...process.env,
    PATH: [...BINS, process.env.PATH].join(':'),
    VIDEOS_DIR: dir + '/videos',
    DATA_DIR: dir + '/data',
    REPOS_DIR: dir + '/repos',
    FOOTAGE_DIR: dir + '/footage',
    PORT: String(port),
    HOST: '127.0.0.1',
    ADMIN_PANEL: '',
    ALLOWED_HOSTS: '',
    HOST_VIDEOS_DIR: '',
    HOST_FOOTAGE_DIR: '',
    HOST_REPOS_DIR: '',
    ELEVENLABS_API_KEY: '',
    OPENROUTER_API_KEY: '',
    ANTHROPIC_API_KEY: '',
    BLENDER: 'off',
    BLENDER_PORT: '9',
    STUDIO: '',
    STUDIO_RUN: '',
    RENDER_JOBS: '2',
    ...mock.env,
    ...more,
  };
  if (keys)
    fs.writeFileSync(
      dir + '/data/keys.json',
      JSON.stringify({ elevenlabs: 'eleven-secret-1234', openrouter: 'router-secret-5678' }),
      { mode: 0o600 },
    );
  const cli = (args, opt = {}) =>
    new Promise(r => {
      const c = spawn(process.execPath, [ROOT + '/video.mjs', ...args], { env: { ...env, ...opt.env } });
      let out = '',
        err = '';
      c.stdout.on('data', d => (out += d));
      c.stderr.on('data', d => (err += d));
      c.stdin.on('error', () => {});
      c.stdin.end(opt.input || '');
      c.on('close', code => r({ code, out, err }));
    });
  let server,
    log = '';
  const launch = async () => {
    const c = (server = spawn(process.execPath, [ROOT + '/studio/server.mjs'], { env }));
    running.add(c);
    c.on('close', () => running.delete(c));
    server.stderr.on('data', d => (log += d));
    server.stdout.on('data', d => (log += d));
    for (let i = 0; i < 100; i++) {
      try {
        await fetch(url + '/api/job');
        return;
      } catch {
        await sleep(100);
      }
    }
    throw Error('The studio did not start: ' + log);
  };
  const halt = () =>
    new Promise(r => {
      if (!server || server.exitCode !== null) return r();
      server.on('close', r);
      server.kill();
    });
  const url = 'http://localhost:' + port,
    api = async (u, x, method) => {
      const r = await fetch(
          url + '/api/' + u,
          x === undefined && !method
            ? {}
            : {
                method: method || 'POST',
                headers: { origin: url, 'content-type': 'application/json' },
                body: x instanceof Uint8Array ? x : x === undefined ? undefined : JSON.stringify(x),
              },
        ),
        t = await r.text();
      let j;
      try {
        j = JSON.parse(t);
      } catch {
        j = { text: t };
      }
      return { status: r.status, ...j };
    };
  const done = async (ms = 100000) => {
    for (let i = 0; i < ms / 200; i++) {
      const j = await api('job');
      if (j.state && !['running', 'waiting'].includes(j.state)) return j;
      await sleep(200);
    }
    throw Error('The job took too long.');
  };
  if (start) await launch();
  return {
    dir,
    env,
    url,
    mock,
    cli,
    api,
    done,
    launch,
    halt,
    log: () => log,
    video: n => `${dir}/videos/${n}`,
    async close() {
      await halt();
      mock.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
const CACHE = process.env.PLAYWRIGHT_BROWSERS_PATH || os.homedir() + '/.cache/ms-playwright';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
export const probe = f =>
  JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', f]));
// The same page in Firefox, with a made-up microphone that hums
export async function firefox(url, { prefs = {}, side } = {}) {
  const { firefox: F } = await import('playwright-core');
  const b = await F.launch({
      firefoxUserPrefs: {
        'media.navigator.streams.fake': true,
        'media.navigator.permission.disabled': true,
        'media.autoplay.default': 0,
        ...prefs,
      },
    }),
    p = await b.newPage({ viewport: { width: 1600, height: 900 } }),
    errors = [];
  p.setDefaultTimeout(20000);
  p.on('pageerror', e => errors.push(e.message));
  if (!side)
    await p.addInitScript(() => {
      if (window === top) localStorage.side = '0';
    });
  await p.goto(url);
  return { p, errors, close: () => b.close() };
}
export const hasFirefox = () => fs.existsSync(CACHE) && fs.readdirSync(CACHE).some(d => d.startsWith('firefox-'));
export async function browser(url, { mic, side, touch, zone } = {}) {
  const { chromium } = await import('playwright-core'),
    base = CACHE,
    d = fs
      .readdirSync(base)
      .filter(d => d.startsWith('chromium_headless_shell-'))
      .sort()
      .pop();
  const exe = execFileSync('find', [`${base}/${d}`, '-type', 'f', '-executable', '-name', '*headless*shell'])
    .toString()
    .trim()
    .split('\n')[0];
  const b = await chromium.launch({
      executablePath: exe,
      args: [
        '--autoplay-policy=no-user-gesture-required',
        ...(mic
          ? [
              '--use-fake-ui-for-media-stream',
              '--use-fake-device-for-media-stream',
              '--use-file-for-fake-audio-capture=' + mic,
            ]
          : []),
      ],
    }),
    c = await b.newContext({
      ...(zone ? { timezoneId: zone, locale: 'en-US' } : {}),
      viewport: touch ? { width: 390, height: 844 } : { width: 1600, height: 900 },
      ...(touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
      acceptDownloads: true,
      permissions: mic ? ['microphone'] : [],
    }),
    p = await c.newPage(),
    errors = [];
  p.setDefaultTimeout(20000);
  p.on('pageerror', e => errors.push(e.message));
  if (!side)
    await p.addInitScript(() => {
      if (window === top) localStorage.side = '0';
    });
  p.shot = n => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }) : null);
  await p.goto(url);
  return { p, errors, close: () => b.close() };
}
// The buttons are off until the project is there
export const ready = p => p.waitForFunction(() => !document.querySelector('#rec').disabled);
// "Speech" for a list of sentences: bursts of noise as long as the text, with pauses between them
export function reading(texts, file, { pause = 0.6 } = {}) {
  const R = 48000,
    parts = [];
  const push = (s, g) => {
    const x = new Int16Array(s * R);
    if (g)
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * 9000 * (0.6 + 0.4 * Math.sin((i / R) * 22));
    parts.push(x);
  };
  push(0.4);
  for (const t of texts) {
    push(t.length / 15, true);
    push(pause);
  }
  const n = parts.reduce((a, x) => a + x.length, 0),
    b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(R, 24);
  b.writeUInt32LE(R * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  let o = 44;
  for (const x of parts)
    for (const v of x) {
      b.writeInt16LE(v, o);
      o += 2;
    }
  fs.writeFileSync(file, b);
}
export function unzip(file) {
  const b = fs.readFileSync(file),
    o = {};
  let p = 0;
  while (b.readUInt32LE(p) === 0x04034b50) {
    const n = b.readUInt16LE(p + 26),
      s = b.readUInt32LE(p + 18),
      name = b.toString('utf8', p + 30, p + 30 + n);
    o[name] = b.subarray(p + 30 + n, p + 30 + n + s);
    p += 30 + n + s;
  }
  return o;
}
