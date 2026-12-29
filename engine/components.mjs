// Optional parts of the studio. Nothing here is downloaded until someone chooses it, in Settings or with `node video.mjs components add <name>`.
import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import * as C from './config.mjs';
const BASE = C.DATA + '/components',
  ARCH = process.arch === 'arm64' ? 'aarch64' : 'x86_64',
  VOSK = process.env.VOSK_URL || 'https://alphacephei.com/vosk/models';
const MB = 1e6,
  where = n => `${BASE}/${n}`;
const model = (lang, label, size, file, bytes) => ({
  name: `vosk-${lang}-${size}`,
  group: 'listen',
  label: `Vosk ${label}, ${size}`,
  bytes,
  help:
    size === 'small'
      ? 'Fast. Good for clear speech close to the microphone.'
      : 'More accurate. Uses several GB of memory while it listens.',
  lang,
  size,
  file,
});
export const LIST = [
  {
    name: 'claude',
    group: 'assistant',
    label: 'Claude Code',
    bytes: 240 * MB,
    about: true,
    help: 'Works with a Claude plan or an Anthropic key.',
    bin: 'claude',
    npm: '@anthropic-ai/claude-code',
  },
  {
    name: 'opencode',
    group: 'assistant',
    label: 'OpenCode',
    bytes: 160 * MB,
    about: true,
    help: 'Works with your OpenRouter key and any model there.',
    bin: 'opencode',
    npm: '@opencode/cli',
  },
  {
    name: 'vosk',
    group: 'listen',
    label: 'Vosk',
    bytes: 12 * MB,
    about: true,
    help: 'Free speech recognition on this computer. It also needs at least one language below.',
  },
  model('en', 'English', 'small', 'vosk-model-small-en-us-0.15', 41205931),
  model('en', 'English', 'large', 'vosk-model-en-us-0.22', 1913365522),
  model('ru', 'Russian', 'small', 'vosk-model-small-ru-0.22', 46236750),
  model('ru', 'Russian', 'large', 'vosk-model-ru-0.42', 1937602113),
  model('kz', 'Kazakh', 'small', 'vosk-model-small-kz-0.42', 59697294),
  model('kz', 'Kazakh', 'large', 'vosk-model-kz-0.42', 1402452122),
];
// ---- D compilers: ldc@1.43.0, dmd@2.114.0. Several can be there; one is in use (setting d.active)
const DS = {
  ldc: { label: 'LDC', bin: 'ldc2', about: 'Makes fast programs. The usual choice.' },
  dmd: { label: 'DMD', bin: 'dmd', about: 'The reference compiler. Compiles quickly.' },
};
const dName = n => /^(ldc|dmd)@(\d+\.\d+\.\d+)$/.exec(n || ''),
  dir = c => (c.d ? where(c.name.replace('@', '-')) : where(c.name));
const dParts = () =>
  (fs.existsSync(BASE) ? fs.readdirSync(BASE) : [])
    .map(d => /^(ldc|dmd)-(\d+\.\d+\.\d+)$/.exec(d))
    .filter(Boolean)
    .map(m => dPart(`${m[1]}@${m[2]}`));
function dPart(n) {
  const m = dName(n);
  return {
    name: n,
    group: 'd',
    d: m[1],
    version: m[2],
    label: `${DS[m[1]].label} ${m[2]}`,
    bytes: m[1] === 'ldc' ? 98 * MB : 26 * MB,
    about: true,
    help: DS[m[1]].about,
  };
}
const part = n => LIST.find(c => c.name === n) || (dName(n) ? dPart(n) : undefined);
// Compilers found on this computer: downloaded here, in the studio's toolchain folder, or installed in the system
export function dCompilers() {
  const l = dParts()
      .filter(ours)
      .map(c => ({ ...c, ours: true, path: dBin(c) })),
    tc = C.ROOT + '/toolchain';
  for (const d of fs.existsSync(tc) ? fs.readdirSync(tc) : []) {
    const v = /^ldc2-(\d+\.\d+\.\d+)/.exec(d)?.[1],
      n = 'ldc@' + v;
    if (v && !l.some(c => c.name === n)) l.push({ ...dPart(n), path: `${tc}/${d}/bin` });
  }
  for (const [k, x] of Object.entries(DS)) {
    const f = (process.env.PATH || '')
      .split(':')
      .map(p => path.join(p, x.bin))
      .find(f => fs.existsSync(f));
    if (f)
      l.push({
        name: k + '@system',
        group: 'd',
        d: k,
        version: '',
        label: `${x.label}, installed on this computer`,
        help: x.about,
        path: path.dirname(f),
      });
  }
  return l.sort((a, b) =>
    a.d === b.d ? b.version.localeCompare(a.version, undefined, { numeric: true }) : a.d === 'ldc' ? -1 : 1,
  );
}
const dBin = c =>
  c.d === 'ldc'
    ? dir(c) + '/bin'
    : [dir(c) + '/linux/bin64', dir(c) + '/linux/bin32'].find(d => fs.existsSync(d)) || dir(c) + '/linux/bin64';
export function dActive() {
  const l = dCompilers(),
    want = C.get('d.active');
  const c = l.find(c => c.name === want) || l[0];
  return c ? { ...c, bin: DS[c.d].bin } : null;
}
let dList;
export async function dVersions() {
  if (dList && Date.now() - dList.at < 36e5) return dList.x;
  const get = async (u, re) => {
    const r = await fetch(u, { headers: { 'user-agent': 'video-studio' }, signal: AbortSignal.timeout(20000) }).catch(
      () => null,
    );
    if (!r?.ok) throw Error('The list of versions could not be downloaded. Try again later.');
    return (await r.json()).map(x => re.exec(x.tag_name || x.name)?.[1]).filter(Boolean);
  };
  const [ldc, dmd] = await Promise.all([
    get('https://api.github.com/repos/ldc-developers/ldc/releases?per_page=60', /^v(\d+\.\d+\.\d+)$/),
    ARCH === 'x86_64' ? get('https://api.github.com/repos/dlang/dmd/tags?per_page=100', /^v(\d+\.\d+\.\d+)$/) : [],
  ]);
  dList = { at: Date.now(), x: { ldc: ldc.slice(0, 15), dmd: dmd.slice(0, 15) } };
  return dList.x;
}
// The Node of the studio comes before the folder of a compiler: /usr/bin can hold an older one, with which its commands fail.
// It is linked into a folder of its own, because beside it can lie other programs, such as another Claude Code than the user's.
function nodeOnly() {
  const d = `${C.DATA}/bin`,
    f = `${d}/node`,
    t = `${f}.${process.pid}`;
  try {
    if (fs.readlinkSync(f) === process.execPath) return d;
  } catch {}
  try {
    fs.mkdirSync(d, { recursive: true });
    fs.rmSync(t, { force: true });
    fs.symlinkSync(process.execPath, t);
    fs.renameSync(t, f);
    return d;
  } catch {
    return path.dirname(process.execPath);
  }
}
const bins = () =>
  [
    `${where('claude')}/node_modules/.bin`,
    `${where('opencode')}/node_modules/.bin`,
    nodeOnly(),
    dActive()?.path,
    ...dCompilers()
      .filter(c => c.ours || c.path.startsWith(C.ROOT))
      .map(c => c.path),
  ].filter(d => d && fs.existsSync(d));
export const PATH = () => [...bins(), process.env.PATH].join(':');
export const findBin = b =>
  PATH()
    .split(':')
    .map(d => path.join(d, b))
    .find(f => {
      try {
        fs.accessSync(f, fs.constants.X_OK);
        return fs.statSync(f).isFile();
      } catch {
        return false;
      }
    });
const ours = c => fs.existsSync(dir(c) + '/.done');
export const known = n => !!part(n);
export function checkSetting(name, v) {
  if (name === 'd.active' && v && !dCompilers().some(c => c.name === v))
    throw Error(
      `This compiler is not installed. Installed: ${
        dCompilers()
          .map(c => c.name)
          .join(', ') || 'none'
      }.`,
    );
}
export const installed = n => {
  if (n === 'd') return !!dActive();
  const c = part(n);
  return !!c && (ours(c) || !!(c.bin && findBin(c.bin)));
};
export const list = () => [
  ...LIST.map(({ file, npm, bin, ...c }) => ({
    ...c,
    installed: installed(c.name),
    ours: ours(c),
    image: !!process.env.STUDIO_DOCKER,
  })),
  ...dCompilers().map(c => ({ ...c, installed: true, ours: !!c.ours, active: dActive()?.name === c.name })),
];
export const voskModels = () =>
  LIST.filter(c => c.lang && ours(c)).map(c => ({ lang: c.lang, size: c.size, dir: where(c.name) }));
export const voskPython = () => (installed('vosk') ? where('vosk') + '/bin/python' : null);
const run = (cmd, args, opt = {}) =>
  new Promise((ok, no) => {
    let e = '';
    const c = spawn(cmd, args, { ...opt, stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', () => {});
    c.stderr.on('data', d => (e = (e + d).slice(-3000)));
    c.on('error', x => no(Error(x.code === 'ENOENT' ? `${cmd} is not installed.` : x.message)));
    c.on('close', k => (k ? no(Error(e.trim().split('\n').slice(-4).join('\n') || `${cmd} failed.`)) : ok()));
  });
// npm would download all four Linux builds of opencode. This is the one its own installer would use.
async function onlyBuild(name) {
  const v = (
    await new Promise((ok, no) =>
      execFile('npm', ['view', name, 'version'], (e, o) =>
        e ? no(Error('The download could not start. Check the internet connection.')) : ok(o),
      ),
    )
  ).trim();
  if (!/^\d+\.\d+\.\d+[\w.-]*$/.test(v)) throw Error('The newest version could not be read. Try again.');
  const musl = !process.report.getReport().header.glibcVersionRuntime,
    old = process.arch === 'x64' && !/\bavx2\b/.test(fs.readFileSync('/proc/cpuinfo', 'utf8'));
  return [`${name}@${v}`, `${name}-linux-${process.arch}${old ? '-baseline' : ''}${musl ? '-musl' : ''}@${v}`];
}
async function fetchFile(url, file, { bytes, sha, tick }) {
  let r;
  try {
    r = await fetch(url);
  } catch {
    throw Error('The download could not start. Check the internet connection.');
  }
  if (!r.ok) throw Error(`The download failed (${r.status}).`);
  const size = +r.headers.get('content-length') || bytes,
    h = crypto.createHash('sha256'),
    o = fs.createWriteStream(file);
  let n = 0;
  try {
    for await (const b of r.body) {
      h.update(b);
      n += b.length;
      if (!o.write(b)) await new Promise(r => o.once('drain', r));
      tick(n / size);
    }
  } catch {
    throw Error('The download was interrupted. Try again.');
  } finally {
    await new Promise(r => o.end(r));
  }
  if (bytes && n !== bytes) throw Error('The downloaded file has a different size than expected, so it was not used.');
  if (sha && h.digest('hex') !== sha)
    throw Error('The downloaded file does not match its checksum, so it was not used.');
}
export async function add(n, progress = () => {}) {
  if (n === 'ldc' || n === 'dmd') {
    const v = (await dVersions())[n][0];
    if (!v) throw Error('DMD is only available for x86-64 processors. Use LDC.');
    n += '@' + v;
  }
  const c = part(n);
  if (!c) throw Error('Components: ' + [...LIST.map(c => c.name), 'ldc@<version>', 'dmd@<version>'].join(', '));
  if (ours(c)) return n;
  fs.mkdirSync(BASE, { recursive: true });
  for (const d of fs.readdirSync(BASE)) {
    const p = +/^\.new-.*-(\d+)$/.exec(d)?.[1];
    if (!p) continue;
    let alive = p !== process.pid;
    try {
      process.kill(p, 0);
    } catch (e) {
      alive = e.code === 'EPERM';
    }
    if (!alive) fs.rmSync(`${BASE}/${d}`, { recursive: true, force: true });
  } // left by an interrupted download
  const st = fs.statfsSync(BASE),
    need = c.bytes * (c.lang ? 2.6 : c.d ? 8 : 3);
  if (st.bavail * st.bsize < need)
    throw Error(
      `There is not enough free space. ${c.label} needs about ${(need / 1e9).toFixed(1)} GB while it is being set up.`,
    );
  const tmp = `${BASE}/.new-${n.replace('@', '-')}-${process.pid}`,
    say = (p, t) => {
      const k = t + Math.round(p * 100);
      if (k !== last) {
        last = k;
        progress(p, `${t} ${c.label}`);
      }
    };
  let last;
  fs.mkdirSync(tmp);
  try {
    if (c.npm) {
      say(0.1, 'Downloading');
      fs.writeFileSync(tmp + '/package.json', '{"private":true}');
      const npm = (...a) =>
        run('npm', [...a, '--no-audit', '--no-fund', '--loglevel=error', '--cache', tmp + '/.npm'], { cwd: tmp });
      if (n === 'opencode' && process.platform === 'linux')
        await npm('install', '--omit=optional', ...(await onlyBuild(c.npm)));
      else await npm('install', c.npm);
      fs.rmSync(tmp + '/.npm', { recursive: true, force: true });
    } else if (c.d === 'ldc') {
      const f = `ldc2-${c.version}-linux-${ARCH}.tar.xz`,
        u = `https://github.com/ldc-developers/ldc/releases/download/v${c.version}`,
        s = await fetch(`${u}/ldc2-${c.version}.sha256sums.txt`).then(
          r => (r.ok ? r.text() : ''),
          () => '',
        ),
        sha = s
          .split('\n')
          .find(l => l.trim().endsWith(f))
          ?.split(/\s+/)[0];
      if (!sha) throw Error('This version could not be downloaded: its checksum list is missing.');
      await fetchFile(`${u}/${f}`, tmp + '/a.tar.xz', { sha, tick: p => say(p * 0.85, 'Downloading') });
      say(0.88, 'Unpacking');
      await run('tar', ['-xJf', tmp + '/a.tar.xz', '-C', tmp, '--strip-components=1']);
      fs.rmSync(tmp + '/a.tar.xz');
    } else if (c.d === 'dmd') {
      if (ARCH !== 'x86_64') throw Error('DMD is only available for x86-64 processors. Use LDC.');
      const f = `dmd.${c.version}.linux.tar.xz`,
        u = `https://downloads.dlang.org/releases/2.x/${c.version}/${f}`;
      await fetchFile(u, tmp + '/a.tar.xz', { tick: p => say(p * 0.8, 'Downloading') });
      await fetchFile(u + '.sig', tmp + '/a.sig', { tick() {} });
      await fetchFile('https://dlang.org/d-keyring.gpg', tmp + '/keys.gpg', { tick() {} }); // signed by the D developers; their public keys come from another server
      say(0.85, 'Checking');
      try {
        await run('gpgv', ['--keyring', tmp + '/keys.gpg', tmp + '/a.sig', tmp + '/a.tar.xz']);
      } catch (e) {
        throw Error(
          /not installed/.test(e.message)
            ? 'gpgv is needed to check the download. Install the package "gpgv".'
            : 'The signature of the download is not valid, so it was not used.',
        );
      }
      say(0.88, 'Unpacking');
      await run('tar', ['-xJf', tmp + '/a.tar.xz', '-C', tmp, '--strip-components=1']);
      for (const x of ['a.tar.xz', 'a.sig', 'keys.gpg']) fs.rmSync(`${tmp}/${x}`);
    } else if (n === 'vosk') {
      fs.rmdirSync(tmp);
      say(0.1, 'Setting up');
      const d = where(n);
      fs.rmSync(d, { recursive: true, force: true }); // a Python environment cannot be moved after it is made
      try {
        await run('python3', ['-m', 'venv', d]);
        say(0.4, 'Downloading');
        await run(d + '/bin/pip', [
          'install',
          '--disable-pip-version-check',
          '--no-input',
          '--no-deps',
          '--require-hashes',
          '-r',
          C.ROOT + '/engine/vosk-requirements.txt',
        ]);
        await run(d + '/bin/python', ['-I', '-c', 'import vosk']);
      } catch (e) {
        fs.rmSync(d, { recursive: true, force: true });
        throw e;
      }
      fs.writeFileSync(d + '/.done', new Date().toISOString());
      return progress(1, 'Done');
    } else {
      await fetchFile(`${VOSK}/${c.file}.zip`, tmp + '/a.zip', {
        bytes: process.env.VOSK_URL ? 0 : c.bytes,
        tick: p => say(p * 0.85, 'Downloading'),
      });
      say(0.88, 'Unpacking');
      await run('python3', ['-I', '-m', 'zipfile', '-e', tmp + '/a.zip', tmp + '/x']);
      fs.rmSync(tmp + '/a.zip');
      const d = fs.readdirSync(tmp + '/x');
      if (d.length !== 1 || (!fs.existsSync(`${tmp}/x/${d[0]}/am`) && !fs.existsSync(`${tmp}/x/${d[0]}/final.mdl`)))
        throw Error('The downloaded model is not complete.');
      for (const f of fs.readdirSync(`${tmp}/x/${d[0]}`)) fs.renameSync(`${tmp}/x/${d[0]}/${f}`, `${tmp}/${f}`);
      fs.rmSync(tmp + '/x', { recursive: true });
    }
    fs.writeFileSync(tmp + '/.done', new Date().toISOString());
    fs.rmSync(dir(c), { recursive: true, force: true });
    fs.renameSync(tmp, dir(c));
    progress(1, 'Done');
    return n;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}
export function remove(n) {
  const c = part(n);
  if (!c) throw Error(`There is no component called "${n}".`);
  if (!ours(c))
    throw Error(
      installed(n)
        ? `${c.label} was installed outside the studio, so the studio does not remove it.`
        : `${c.label} is not installed.`,
    );
  fs.rmSync(dir(c), { recursive: true, force: true });
}
export const size = b => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB');
