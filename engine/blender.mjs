// Blender: finding it, 3D scenes rendered without a window and locked in, and the Blender the user has open.
// The open one is reached over the add-on "MCP" from Blender Lab, which runs Python code sent to its port.
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as U from './users.mjs';
export const NEEDS = [5, 1];
const STATE = C.DATA + '/blender.json',
  SCENE = /^3d\/[\w-]+\.(py|blend)$/;
export const PORT = () => +process.env.BLENDER_PORT || 9876;
const state = () => C.readJson(STATE, {}),
  save = x => C.saveJson(STATE, { ...state(), ...x });
const real = f => {
  try {
    const r = fs.realpathSync(f);
    fs.accessSync(r, fs.constants.X_OK);
    return fs.statSync(r).isFile() ? r : '';
  } catch {
    return '';
  }
};
const inPath = b =>
  (process.env.PATH || '')
    .split(':')
    .map(d => d && real(path.join(d, b)))
    .find(Boolean) || '';
const stamp = f => String(fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || '');

// ---- where it is
// A Blender from blender.org is a folder with the program and its files side by side. That folder is what the lock lets in.
const folder = f => path.dirname(f),
  tooWide = f => {
    const d = folder(f) + '/';
    return !/^\/usr\//.test(d) && [os.homedir(), C.ROOT, C.DATA, L.videos()].some(x => (x + '/').startsWith(d));
  };
// The program behind a path that a person gave: the file itself or the folder it is in
const given = p => {
  const f = p.replace(/^~(?=\/|$)/, os.homedir());
  return real(fs.statSync(f, { throwIfNoEntry: false })?.isDirectory() ? f + '/blender' : f);
};
function running() {
  try {
    for (const p of fs.readdirSync('/proc'))
      if (/^\d+$/.test(p))
        try {
          const f = fs.readlinkSync(`/proc/${p}/exe`);
          if (path.basename(f) === 'blender') return real(f);
        } catch {}
  } catch {}
  return '';
}
function usual() {
  const near = [os.homedir(), '/opt', '/usr/local', os.homedir() + '/.local', os.homedir() + '/Applications'],
    found = [];
  for (const d of [...near, ...near.map(d => d + '/blender')])
    try {
      for (const n of fs.readdirSync(d)) if (/^blender/i.test(n)) found.push(real(`${d}/${n}/blender`));
    } catch {}
  found.push(real('/snap/blender/current/blender'));
  // The newest first: blender-5.10 comes after blender-5.9
  return found.filter(Boolean).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}
const version = f => {
  try {
    return (
      /Blender (\d+\.\d+(?:\.\d+)?)/.exec(
        execFileSync(f, ['--version'], { timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] }).toString(),
      )?.[1] || ''
    );
  } catch {
    return '';
  }
};
export const enough = v => {
  const [a, b] = String(v).split('.').map(Number);
  return a > NEEDS[0] || (a === NEEDS[0] && b >= NEEDS[1]);
};
const wanted = () => C.get('blender.path') || process.env.BLENDER || '';
// {path, version, how} or {problem}. What was found is remembered until the program changes
export function find({ again = false } = {}) {
  const s = state(),
    want = wanted();
  if (process.env.BLENDER === 'off') return { problem: 'Blender is switched off with BLENDER=off in .env.' };
  if (!again && s.path && s.want === want && stamp(s.path) === s.stamp && s.version && enough(s.version))
    return { path: s.path, version: s.version, how: s.how };
  const tries = want
    ? [['chosen', given(want)]]
    : [['system', inPath('blender')], ['open', running()], ...usual().map(f => ['folder', f])];
  let old = '';
  for (const [how, f] of tries) {
    if (!f) continue;
    if (tooWide(f)) {
      if (want) return { problem: 'Blender has to be in a folder of its own, not directly in your home folder.' };
      continue;
    }
    const v = version(f);
    if (v && enough(v)) {
      const same = s.path === f && s.stamp === stamp(f);
      save({ path: f, version: v, how, want, stamp: stamp(f), ...(same ? {} : { tested: null, speed: null }) });
      return { path: f, version: v, how };
    }
    if (v) old ||= `Blender ${v} is too old. It has to be ${NEEDS.join('.')} or newer.`;
  }
  return {
    problem:
      old || (want ? 'There is no Blender at this place.' : 'Blender was not found. Install it, or enter where it is.'),
  };
}
const lockMissing = () =>
  inPath('bwrap')
    ? ''
    : 'The program bubblewrap is missing, which locks Blender in. Install it: sudo apt install bubblewrap';
// Why a 3D scene cannot be made now, or ''. Quick, because lists ask it
export function problem() {
  if (!U.may('code')) return 'You need the right to run code for 3D. Ask the admin.';
  if (process.env.STUDIO_DOCKER) return '3D is not available in Docker yet. Start the studio without Docker for it.';
  const s = state();
  if (process.env.BLENDER === 'off' || !s.tested || s.want !== wanted() || stamp(s.path) !== s.stamp)
    return 'It needs Blender. Set it up on the MCP page, under Blender.';
  return lockMissing();
}

// ---- without a window: no network, no home folder, and only its own pictures to write
const scoped = (() => {
  let yes;
  return () => {
    if (yes === undefined)
      try {
        execFileSync('systemd-run', ['--user', '--scope', '-q', 'true'], { timeout: 5000, stdio: 'ignore' });
        yes = true;
      } catch {
        yes = false;
      }
    return yes;
  };
})();
export function locked(program, { video, job, out, cache }, args) {
  const ro = f => ['--ro-bind-try', f, f],
    d = folder(program);
  const a = [
    'bwrap',
    '--unshare-all',
    '--die-with-parent',
    '--new-session',
    '--clearenv',
    ...Object.entries({
      PATH: '/usr/bin:/bin',
      HOME: '/tmp',
      LANG: 'C.UTF-8',
      XDG_CACHE_HOME: '/cache',
      MESA_SHADER_CACHE_DIR: '/cache',
    }).flatMap(([k, v]) => ['--setenv', k, v]),
    ...ro('/usr'),
    ...['bin', 'lib', 'lib32', 'lib64', 'sbin'].flatMap(x => {
      const s = fs.lstatSync('/' + x, { throwIfNoEntry: false });
      return !s ? [] : s.isSymbolicLink() ? ['--symlink', fs.readlinkSync('/' + x), '/' + x] : ro('/' + x);
    }),
    ...['/etc/fonts', '/etc/ld.so.cache', '/etc/alternatives', '/etc/vulkan', '/etc/glvnd', '/etc/OpenCL'].flatMap(ro),
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    ...[
      '/dev/dri',
      '/dev/kfd',
      ...fs
        .readdirSync('/dev')
        .filter(x => x.startsWith('nvidia'))
        .map(x => '/dev/' + x),
    ].flatMap(x => ['--dev-bind-try', x, x]),
    ...ro('/sys'),
    '--tmpfs',
    '/tmp',
    ...(d.startsWith('/usr/') ? [] : ['--ro-bind', d, '/blender']),
    ...(video ? ['3d', 'assets'].flatMap(x => ['--ro-bind-try', `${video}/${x}`, `/video/${x}`]) : []),
    '--ro-bind',
    job,
    '/job',
    '--bind',
    out,
    '/out',
    '--bind',
    cache,
    '/cache',
    '--chdir',
    '/tmp',
    d.startsWith('/usr/') ? program : '/blender/' + path.basename(program),
    ...args,
  ];
  return scoped()
    ? ['systemd-run', ['--user', '--scope', '-q', '-p', 'MemoryMax=4G', '-p', 'MemorySwapMax=0', ...a]]
    : [a[0], a.slice(1)];
}
// One Blender at a time on this computer, whoever asked for it
async function turn(f, wait) {
  const at = C.DATA + '/blender.turn',
    me = JSON.stringify(C.me());
  for (let said = false; ;) {
    try {
      fs.writeFileSync(at, me, { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const x = C.readJson(at, null),
        s = fs.statSync(at, { throwIfNoEntry: false });
      if (s && (x ? !C.alive(x.pid, x.born) : Date.now() - s.mtimeMs > 5000)) {
        fs.rmSync(at, { force: true });
        continue;
      }
      if (!said) wait?.();
      said = true;
      await new Promise(r => setTimeout(r, 400));
    }
  }
  try {
    return await f();
  } finally {
    fs.rmSync(at, { force: true });
  }
}
// The whole of what Blender does goes through here. each(i, n, same) is told about every finished picture
async function work(list, { video, dir, each, wait }) {
  const b = find();
  if (b.problem) throw Error(b.problem);
  const no = lockMissing();
  if (no) throw Error(no);
  fs.mkdirSync(dir, { recursive: true });
  const at = fs.mkdtempSync(dir + '/run-'),
    [job, out, cache] = ['job', 'out', '../cache'].map(x => path.join(at, x));
  for (const d of [job, out, cache]) fs.mkdirSync(d, { recursive: true });
  try {
    fs.writeFileSync(job + '/job.json', JSON.stringify(list));
    fs.copyFileSync(C.ROOT + '/engine/stage.py', job + '/stage.py');
    return await turn(
      () =>
        new Promise((ok, no) => {
          const [cmd, args] = locked(b.path, { video, job, out, cache }, [
              ...['-b', '--factory-startup', '--offline-mode', '-Y', '--python-exit-code', '3', '-P', '/job/stage.py'],
            ]),
            c = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
          let rest = '',
            tail = '',
            fault = '',
            device = '',
            broken;
          const line = t => {
            const m = /^@@ (\d+) (\d+|saved)(?: = (\d+))?$/.exec(t);
            try {
              if (m) each(+m[1], m[2], m[3], out);
              else if (t.startsWith('@! ')) fault = JSON.parse(t.slice(3));
              else if (t.startsWith('DEVICE ')) device = t.slice(7);
              else tail = (tail + t + '\n').slice(-1500);
            } catch (e) {
              broken ||= e;
              c.kill();
            }
          };
          const stop = () => c.kill('SIGKILL');
          process.once('exit', stop);
          c.stdout.on('data', d => {
            const l = (rest + d).split('\n');
            rest = l.pop().slice(-10000);
            l.forEach(line);
          });
          c.stderr.on('data', d => (tail = (tail + d).slice(-1500)));
          c.on('error', no);
          c.on('close', (k, sig) => {
            process.removeListener('exit', stop);
            if (rest) line(rest);
            if (broken) no(broken);
            else if (fault) no(Error(fault));
            else if (k || sig)
              no(
                Error(
                  sig === 'SIGKILL' || k === 137
                    ? 'Blender was stopped. The scene may need more than 4 GB of memory: use fewer or simpler things.'
                    : `Blender stopped:\n${tail.trim().split('\n').slice(-6).join('\n')}`,
                ),
              );
            else ok({ device });
          });
        }),
      wait,
    );
  } finally {
    fs.rmSync(at, { recursive: true, force: true });
  }
}
// Blender's code could leave a link to another file in place of a picture
const take = (from, to) => {
  if (!fs.lstatSync(from).isFile()) throw Error('Blender did not write a picture.');
  fs.renameSync(from, to);
};

// ---- the shots of a video. x = {file, cues, dur, w, h, clear, still} as scenes.js gave it
const even = x => Math.max(2, Math.round(x / 2) * 2),
  RATE = fps => (fps > 30 ? fps / 2 : fps),
  DRAFT = { fps: 6, height: 270, samples: 4 };
// What a scene is made of: its file, and the files of the video it names
function made(V, file) {
  const own = fs.readFileSync(`${V}/${file}`),
    parts = [file, own];
  if (file.endsWith('.py')) {
    const t = own.toString();
    for (const d of ['3d', 'assets'])
      for (const f of fs.existsSync(`${V}/${d}`) ? fs.readdirSync(`${V}/${d}`, { recursive: true }).sort() : []) {
        const p = `${V}/${d}/${f}`,
          b = path.basename(f);
        if (
          `${d}/${f}` !== file &&
          fs.statSync(p).isFile() &&
          (t.includes(b) || (b.endsWith('.py') && t.includes(b.slice(0, -3))))
        )
          parts.push(`${d}/${f}`, fs.readFileSync(p));
      }
  }
  return parts;
}
export function shot(n, x, { size = 1080, fps = 30, look = 'fast', draft = false } = {}) {
  const V = L.dir(n);
  if (!SCENE.test(x.file || '')) throw Error('P.blender: file is 3d/<name>.py or 3d/<name>.blend.');
  if (!fs.statSync(`${V}/${x.file}`, { throwIfNoEntry: false })?.isFile())
    throw Error(`There is no ${x.file} in this video.`);
  const real = look === 'realistic' && !draft,
    // Fast pictures are never larger than 1080p; larger videos enlarge them
    k = draft ? DRAFT.height / 1080 : (real ? size : Math.min(size, 1080)) / 1080,
    rate = draft ? DRAFT.fps : RATE(fps),
    one = Number.isFinite(x.still),
    count = one ? 1 : Math.max(1, Math.ceil(x.dur * rate));
  const y = {
    file: x.file,
    cues: x.cues || {},
    dur: x.dur,
    w: even(x.w * k),
    h: even(x.h * k),
    fps: rate,
    clear: !!x.clear,
    engine: real ? 'real' : 'fast',
    samples: draft ? DRAFT.samples : real ? 64 : 8,
    ...(one ? { still: x.still } : {}),
  };
  const id = L.hash(
    '1',
    JSON.stringify(y),
    state().version || '',
    fs.readFileSync(C.ROOT + '/engine/stage.py'),
    ...made(V, x.file),
  );
  return { ...y, count, id, dir: `${V}/build/3d/${id}`, ext: y.clear ? 'png' : 'jpg', one };
}
const file = (s, i) => `${s.dir}/${String(i + 1).padStart(5, '0')}.${s.ext}`;
export const missing = (s, only) =>
  (only ? [...new Set(only)].filter(i => i < s.count) : Array.from({ length: s.count }, (_, i) => i))
    .sort((a, b) => a - b)
    .filter(i => !fs.existsSync(file(s, i)));
// The usual seconds for one picture on this computer, or null when nothing was rendered yet
export const speed = kind => state().speed?.[kind] ?? null;
export const minutes = s => (s < 90 ? 'about a minute' : `about ${Math.round(s / 60)} minutes`);
// Renders what is missing. list = [{shot, only}]. progress(part, text)
export async function render(n, list, progress = () => {}) {
  const no = problem();
  // The same shot in two scenes is one
  const one = new Map();
  for (const { shot, only } of list) {
    const x = one.get(shot.id) || { shot, only: [] };
    x.only = only && x.only ? [...x.only, ...only] : undefined;
    one.set(shot.id, x);
  }
  const todo = [...one.values()]
    .map(({ shot, only }) => ({ shot, need: missing(shot, only) }))
    .filter(x => x.need.length);
  if (!todo.length) return 0;
  if (no) throw Error(no);
  const all = todo.reduce((a, x) => a + x.need.length, 0),
    kind = todo[0].shot.engine,
    begun = Date.now();
  let done = 0,
    first = 0,
    drawn = 0;
  todo.forEach(x => fs.mkdirSync(x.shot.dir, { recursive: true }));
  const left = () => {
    const each =
      drawn > 2 ? (Date.now() - first) / 1000 / (drawn - 1) : speed(todo[0].shot.samples > 4 ? kind : 'draft');
    return each ? `, ${minutes(each * (all - done))} left` : '';
  };
  progress(0, `Rendering 3D${left()}`);
  await work(
    todo.map(({ shot: s, need }) => ({
      ...s,
      dir: undefined,
      frames: s.one ? [Math.max(0, Math.round(s.still * s.fps))] : need,
    })),
    {
      video: L.dir(n),
      dir: `${L.dir(n)}/build/3d`,
      wait: () => progress(0, 'Waiting for another 3D scene'),
      each(i, k, same, out) {
        const s = todo[i].shot,
          to = file(s, s.one ? 0 : +k);
        if (same === undefined) {
          take(`${out}/${i}-${k}`, to);
          drawn++;
          first ||= Date.now();
        } else (fs.linkSync(file(s, +same), to + '.new'), fs.renameSync(to + '.new', to));
        done++;
        progress((done / all) * 0.98, `Rendering 3D, picture ${done} of ${all}${left()}`);
      },
    },
  );
  if (drawn > 5) {
    const k = todo[0].shot.samples > 4 ? kind : 'draft';
    save({ speed: { ...state().speed, [k]: +((Date.now() - first) / 1000 / (drawn - 1)).toFixed(3) } });
  }
  const bad = todo.find(x => missing(x.shot, x.need).length);
  if (bad) throw Error(`${bad.shot.file}: Blender finished without all of its pictures.`);
  return (Date.now() - begun) / 1000;
}
// What the page plays while the video is made: a small film under the name the page gave the shot, and one for the time after a change
export async function draft(n, x, s) {
  const d = `${L.dir(n)}/build/3d`,
    to = `${d}/${x.name}.webm`,
    mark = `${d}/${x.name}.id`;
  if (fs.existsSync(to) && fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === s.id) return;
  execFileSync('ffmpeg', [
    ...['-y', '-loglevel', 'error', '-framerate', String(s.fps), '-i', `${s.dir}/%05d.${s.ext}`],
    ...['-c:v', 'libvpx', '-g', '1', '-b:v', '0', '-crf', '20', '-qmax', '40', '-auto-alt-ref', '0'],
    ...['-pix_fmt', s.clear ? 'yuva420p' : 'yuv420p', d + '/new.webm'],
  ]);
  fs.renameSync(d + '/new.webm', to);
  fs.writeFileSync(mark, s.id);
  fs.copyFileSync(to, `${d}/last-${path.basename(x.file).replace('.', '-')}.webm`);
}
// Pictures of scenes that look different by now are removed after a week without use
export function tidy(n, used) {
  const d = `${L.dir(n)}/build/3d`;
  for (const s of used) if (fs.existsSync(s.dir)) fs.utimesSync(s.dir, new Date(), new Date());
  for (const f of fs.existsSync(d) ? fs.readdirSync(d) : []) {
    const p = `${d}/${f}`,
      s = fs.statSync(p, { throwIfNoEntry: false });
    if (s && /^([0-9a-f]{16}|run-\w+)$/.test(f) && Date.now() - s.mtimeMs > (f.startsWith('run-') ? 1 : 7) * 864e5)
      fs.rmSync(p, { recursive: true, force: true });
  }
}
// One small picture. After it the 3D style can be chosen
export async function test() {
  const b = find({ again: true });
  if (b.problem) throw Error(b.problem);
  const dir = C.DATA + '/blender',
    scene = dir + '/scene',
    t = Date.now();
  fs.mkdirSync(scene + '/3d', { recursive: true });
  fs.writeFileSync(
    scene + '/3d/test.py',
    `def build(s):
    s.floor()
    for i, c in enumerate(['#e4572e', '#f0b429', '#2a9d8f']):
        s.box(size=1.5, at=((i - 1) * 2.4, 0, 0.75), color=c, round=0.15)
    s.camera(at=(0, -9, 4), look=(0, 0, 0.7))
`,
  );
  let ok = false;
  const r = await work(
    [
      {
        file: '3d/test.py',
        cues: {},
        dur: 1,
        w: 640,
        h: 360,
        fps: 30,
        clear: false,
        engine: 'fast',
        samples: 16,
        frames: [0],
      },
    ],
    {
      video: scene,
      dir: dir + '/build',
      each: (i, k, same, out) => (take(`${out}/${i}-${k}`, dir + '/test.jpg'), (ok = true)),
    },
  );
  if (!ok || fs.statSync(dir + '/test.jpg').size < 2000) throw Error('Blender made no picture.');
  save({ tested: Date.now() });
  return { ...b, seconds: +((Date.now() - t) / 1000).toFixed(1), picture: dir + '/test.jpg', ...r };
}
export const testPicture = () => C.DATA + '/blender/test.jpg';

// ---- the Blender that is open. Its add-on answers to everyone on this computer, so the switch is about what the AI is told and may do through the studio
export const linked = () => !!C.get('blender.window');
const send = (code, { strict = false, seconds = 60, host = 'localhost' } = {}) =>
  new Promise((ok, no) => {
    const s = net.connect({ port: PORT(), host });
    let b = [],
      size = 0,
      over = false;
    const end = (f, x) => {
      if (over) return;
      over = true;
      clearTimeout(t);
      s.destroy();
      f(x);
    };
    const t = setTimeout(
      () =>
        end(
          no,
          Error(`Blender did not answer within ${seconds} seconds. It may be busy, or a window in it waits for you.`),
        ),
      seconds * 1000,
    );
    s.on('error', () =>
      end(
        no,
        Object.assign(
          Error(
            'No open Blender answers. Open Blender, and look in its settings under Add-ons whether MCP is on and its server is started.',
          ),
          { closed: true },
        ),
      ),
    );
    s.on('connect', () => s.write(JSON.stringify({ type: 'execute', code, strict_json: strict }) + '\0'));
    s.on('close', () =>
      end(no, Error('Blender closed the connection without an answer. Another program may use its port.')),
    );
    s.on('data', d => {
      const i = d.indexOf(0);
      b.push(i < 0 ? d : d.subarray(0, i));
      size += d.length;
      if (size > 6e7) return end(no, Error('The answer of Blender is too long.'));
      if (i < 0) return;
      let x;
      try {
        x = JSON.parse(Buffer.concat(b).toString());
      } catch {
        return end(no, Error('What answers at this port is not the add-on "MCP" from Blender Lab.'));
      }
      if (x.status !== 'ok') {
        // The place in the sent code and the reason, without the inner parts of the add-on
        const l = String(x.message || 'unknown')
            .trim()
            .split('\n'),
          k = l.findIndex(q => q.includes('File "<string>"'));
        return end(no, Error('Blender reports:\n' + (k < 0 ? l.slice(-6) : l.slice(k)).join('\n').slice(0, 3000)));
      }
      end(ok, { result: x.result ?? {}, ...(x.stdout ? { printed: x.stdout.slice(0, 20000) } : {}) });
    });
  });
const ABOUT = `import bpy
result = {"version": bpy.app.version_string, "program": bpy.app.binary_path, "file": bpy.data.filepath, "window": not bpy.app.background}`;
export async function windowState() {
  try {
    const { result } = await send(ABOUT, { strict: true, seconds: 4 });
    return { open: true, ...result };
  } catch (e) {
    return { open: false, problem: e.message };
  }
}
export async function status() {
  const b = find(),
    s = state(),
    on = linked(),
    no = problem();
  return {
    program: b,
    ready: !no,
    ...(no ? { why: no } : {}),
    tested: s.tested || null,
    secondsForAPicture: s.speed || {},
    window: { allowed: on, port: PORT(), ...(process.env.STUDIO_DOCKER ? { open: false } : await windowState()) },
  };
}
export function mayUse() {
  if (process.env.STUDIO_RUN === '1')
    throw Error('A job does not use the open Blender window. Make the 3D scene as a file in 3d/.');
  if (!U.may('terminal'))
    throw Error('You need the right to use the terminal for the open Blender window. Ask the admin.');
  if (!linked())
    throw Error('The open Blender window is not connected. A person switches it on, on the MCP page under Blender.');
}
const LOOK = `import bpy
s = bpy.context.scene
def one(o):
    r = {"name": o.name, "type": o.type, "at": [round(x, 3) for x in o.matrix_world.translation], "size": [round(x, 3) for x in o.dimensions]}
    if o.parent: r["parent"] = o.parent.name
    if getattr(o.data, "materials", None): r["materials"] = [m.name for m in o.data.materials if m]
    if o.animation_data and o.animation_data.action: r["animated"] = True
    if o.hide_render: r["hidden"] = True
    return r
result = {"file": bpy.data.filepath, "unsaved": bpy.data.is_dirty, "scene": s.name, "engine": s.render.engine,
    "size": [s.render.resolution_x, s.render.resolution_y], "frames": [s.frame_start, s.frame_end], "fps": s.render.fps, "frame": s.frame_current,
    "camera": s.camera.name if s.camera else None, "selected": [o.name for o in bpy.context.view_layer.objects.selected],
    "objects": [one(o) for o in s.objects[:200]], "count": len(s.objects)}`;
const SHOOT = f => `import bpy
result = {}
w = next((w for w in bpy.context.window_manager.windows), None)
a = max((a for a in w.screen.areas if a.type == "VIEW_3D"), key=lambda a: a.width * a.height, default=None) if w else None
if a:
    with bpy.context.temp_override(window=w, area=a, region=next(r for r in a.regions if r.type == "WINDOW")):
        bpy.ops.screen.screenshot_area(filepath=${JSON.stringify(f)})
    result = {"picture": True}`;
const temp = async f => {
  const d = fs.mkdtempSync(os.tmpdir() + '/studio-blender-');
  try {
    return await f(d);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
};
// The scene as a list, and the 3D view as a picture in the project
export async function look(n) {
  mayUse();
  const { result } = await send(LOOK);
  const to = `${L.dir(n)}/build/blender-window.png`;
  const picture = await temp(async d => {
    const r = await send(SHOOT(d + '/view.png')).catch(() => null);
    if (!r?.result.picture || !fs.existsSync(d + '/view.png')) return '';
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(d + '/view.png', to);
    return to;
  });
  return { ...result, ...(picture ? { picture } : {}) };
}
export async function run(code, seconds = 120) {
  mayUse();
  if (!String(code || '').trim()) throw Error('Which code?');
  return await send(String(code), { seconds: Math.min(600, Math.max(5, seconds)) });
}
export const freeName = (n, name) => {
  const base =
    String(name || 'scene')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'scene';
  let f = base;
  for (let i = 2; ['py', 'blend'].some(e => fs.existsSync(`${L.dir(n)}/3d/${f}.${e}`)); i++) f = `${base}-${i}`;
  return f;
};
// What is open becomes a scene of this video. The open file itself stays as and where it is
export async function bring(n, name) {
  mayUse();
  return await temp(async d => {
    const { result } = await send(
      `import bpy
bpy.ops.wm.save_as_mainfile(filepath=${JSON.stringify(d + '/x.blend')}, copy=True, compress=True, relative_remap=True)
result = {"camera": bool(bpy.context.scene.camera), "seconds": (bpy.context.scene.frame_end - bpy.context.scene.frame_start + 1) / (bpy.context.scene.render.fps / bpy.context.scene.render.fps_base),
    "outside": sorted({i.filepath for i in bpy.data.images if i.source == "FILE" and i.filepath and not i.packed_file})[:20]}`,
      { seconds: 120 },
    );
    const to = `3d/${freeName(n, name)}.blend`;
    fs.mkdirSync(L.dir(n) + '/3d', { recursive: true });
    fs.copyFileSync(d + '/x.blend', `${L.dir(n)}/${to}`);
    return {
      file: to,
      seconds: +result.seconds.toFixed(2),
      ...(result.camera
        ? {}
        : { problem: 'It has no camera yet, so it cannot be rendered. Add one in Blender and take it again.' }),
      ...(result.outside.length
        ? {
            note: `These pictures are not in the file and will be missing: ${result.outside.join(', ')}. In Blender: File > External Data > Pack Resources, then take it again.`,
          }
        : {}),
    };
  });
}
// A 3D scene of the video as a Blender file, for the user to work on
export async function toBlend(n, x) {
  const no = problem();
  if (no) throw Error(no);
  const s = shot(n, x, {});
  const to = `3d/${freeName(n, path.basename(x.file).replace(/\.\w+$/, ''))}.blend`;
  let ok = false;
  await work([{ ...s, dir: undefined, frames: [], save: true }], {
    video: L.dir(n),
    dir: `${L.dir(n)}/build/3d`,
    each: (i, k, same, out) => k === 'saved' && (take(`${out}/${i}.blend`, `${L.dir(n)}/${to}`), (ok = true)),
  });
  if (!ok) throw Error('Blender did not save the scene.');
  return to;
}
export function openWindow(n, f) {
  if (!SCENE.test(f) || !f.endsWith('.blend') || !fs.existsSync(`${L.dir(n)}/${f}`))
    throw Error(`There is no ${f} in this video.`);
  const b = find();
  if (b.problem) throw Error(b.problem);
  // -Y: scripts inside the file do not start by themselves
  const c = spawn(b.path, ['-Y', `${L.dir(n)}/${f}`], { detached: true, stdio: 'ignore' });
  c.on('error', () => {});
  c.unref();
}
