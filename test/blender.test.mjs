// 3D with Blender: finding it, the lock, what is rendered when, the locked style, and the open window
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import net from 'net';
import { studio, browser, ready, ROOT } from './helpers.mjs';
import { pretend, addon, canLock } from './blender.mjs';
const opt = { skip: !canLock && 'needs bubblewrap' };
let answer = () => ({ status: 'ok', result: {} });
const win = await addon(code => answer(code)),
  s = await studio({
    env: {
      BLENDER: '',
      BLENDER_PORT: String(win.port),
      PATH: '/usr/bin:/bin:' + process.execPath.replace(/\/node$/, ''),
    },
  });
after(async () => {
  win.close();
  await s.close();
});
const D = (a, x = {}) => s.api('do/' + a, x),
  B = s.dir + '/apps/blender-5.3/blender',
  shots = n =>
    fs.existsSync(s.video(n) + '/build/3d')
      ? fs.readdirSync(s.video(n) + '/build/3d').filter(f => /^[0-9a-f]{16}$/.test(f))
      : [],
  pics = (n, d) => fs.readdirSync(`${s.video(n)}/build/3d/${d}`).filter(f => /\.(jpg|png)$/.test(f)).length;
const video = async (n, scene, py = 'def build(s): pass', style = 'studio') => {
  assert.equal((await s.cli(['new', n, '--style', style, '--size', '720'])).code, 0);
  const V = s.video(n);
  fs.writeFileSync(
    V + '/SCRIPT.md',
    '# A\n\n## 1. One\nThe box falls down now.\n\n## 2. Two\nHere is nothing in three dimensions.\n',
  );
  fs.writeFileSync(V + '/scenes.js', `scene(c => {${scene}});\nscene(c => { P.title(c, { title: 'Two' }); });\n`);
  fs.mkdirSync(V + '/3d', { recursive: true });
  fs.writeFileSync(V + '/3d/a.py', py);
};
const SHOW = "P.blender(c, { file: '3d/a.py', cues: { falls: c.at('falls') } });";

test('without Blender the 3D style is shown, but nothing accepts it', opt, async () => {
  await s.api('settings', { name: 'blender.path', value: '/nowhere/blender' });
  const l = (await D('styles.list')).styles.find(x => x.name === '3d');
  assert.match(l.locked, /needs Blender/i);
  for (const r of [
    await D('projects.create', { name: 'x', options: { style: '3d' } }),
    await D('schedule.add', { order: { title: 'x', brief: 'y', options: { style: '3d' } } }),
  ])
    if (r.status === 200) assert.ok(!JSON.stringify(r).includes('"style":"3d"'));
    else assert.match(r.error, /cannot be used yet|Blender/);
  const c = await s.cli(['new', 'x', '--style', '3d']);
  assert.equal(c.code, 1);
  assert.match(c.err, /cannot be used yet.*MCP page/);
  const { p, close } = await browser(s.url);
  try {
    await p.click('text=New video');
    const r = p.locator('.styles input[value="3d"]');
    await r.waitFor({ state: 'attached' });
    assert.equal(await r.isDisabled(), true);
    await p.click('.styles a >> text=Needs Blender');
    await p.waitForSelector('#mcp h1 >> text=Blender');
    assert.equal(new URL(p.url()).hash, '#mcp/blender');
    assert.match(await p.textContent('#mcp'), /There is no Blender at this place/);
  } finally {
    await close();
  }
});

test('finding: a place, a folder, too old, too wide; the test opens the style', opt, async () => {
  pretend(s.dir + '/apps/blender-4.0', '4.0.2');
  await s.api('do/settings.set', { name: 'blender.path', value: s.dir + '/apps/blender-4.0' });
  assert.match((await D('blender.status')).program.problem, /4\.0\.2 is too old/);
  assert.equal((await D('blender.test')).status, 400);
  pretend(s.dir + '/apps/blender-5.3');
  await D('settings.set', { name: 'blender.path', value: s.dir + '/apps/blender-5.3' });
  let x = await D('blender.status');
  assert.equal(x.program.path, fs.realpathSync(B));
  assert.equal(x.ready, false);
  const t = await D('blender.test');
  assert.equal(t.status, 200, t.error);
  assert.equal((await fetch(s.url + '/api/blender/picture')).status, 200);
  x = await D('blender.status');
  assert.equal(x.ready, true);
  assert.equal((await D('styles.list')).styles.find(x => x.name === '3d').locked, '');
  // Another program at this place has to be tested again
  pretend(s.dir + '/apps/blender-5.3', '5.4.0');
  fs.utimesSync(B, new Date(), new Date(Date.now() + 5000));
  assert.equal((await D('blender.status')).ready, false);
  await D('blender.test');
  // A folder that holds everything else as well would be open to the lock
  pretend(s.dir, '5.3.1');
  const r = await s.cli(['do', 'settings.set', JSON.stringify({ name: 'blender.path', value: s.dir + '/blender' })]);
  assert.equal(r.code, 0, r.err);
  assert.match((await D('blender.status')).program.problem, /folder of its own/);
  await D('settings.set', { name: 'blender.path', value: B });
  assert.equal((await D('blender.test')).status, 200);
});

test('Blender is locked in, and gives back only pictures', opt, async () => {
  const srv = net.createServer(c => c.end()).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  await video('lock', SHOW, `# PROBE PORT=${/** @type {any} */ (srv.address()).port} \n`);
  const r = await s.cli(['stills', 'lock', '1:1']);
  srv.close();
  assert.equal(r.code, 1);
  assert.deepEqual(JSON.parse(r.err.trim().split('\n').pop()), {
    home: false,
    script: false,
    net: false,
    own: false,
    write: false,
    secret: [],
  });
  fs.writeFileSync(s.video('lock') + '/3d/a.py', '# LINK');
  const l = await s.cli(['stills', 'lock', '1:1']);
  assert.match(l.err, /did not write a picture/);
  assert.ok(shots('lock').every(d => !pics('lock', d)));
  assert.ok(!fs.readdirSync(s.video('lock') + '/build/3d').some(f => f.startsWith('run-')), 'nothing is left behind');
});

test('only what is missing or changed is rendered', opt, async () => {
  await video('again', SHOW);
  const V = s.video('again');
  assert.equal((await s.cli(['stills', 'again', '1:1,1:1.02,2:1'])).code, 0);
  assert.equal(shots('again').length, 1);
  assert.equal(pics('again', shots('again')[0]), 1, 'one picture for one moment');
  // Stopped in between: the pictures that are there stay
  fs.writeFileSync(V + '/3d/a.py', '# STOP');
  let r = await s.cli(['clean', 'again']);
  assert.equal(r.code, 1);
  assert.match(r.err, /Blender stopped/);
  const half = shots('again').find(d => pics('again', d) === 3);
  assert.ok(half);
  for (let i = 0; i < 2; i++) await s.cli(['clean', 'again']);
  assert.equal(pics('again', half), 9);
  fs.writeFileSync(V + '/3d/a.py', '# fine');
  r = await s.cli(['clean', 'again']);
  assert.equal(r.code, 0, r.err);
  const n = shots('again').length;
  r = await s.cli(['clean', 'again']);
  assert.match(r.out, /No scene has changed/);
  // A file that the scene names counts too, another one does not
  fs.writeFileSync(V + '/3d/other.py', 'x = 1');
  await s.cli(['stills', 'again', '1:1']);
  assert.equal(shots('again').length, n);
  fs.writeFileSync(V + '/3d/a.py', 'import other');
  await s.cli(['stills', 'again', '1:1']);
  fs.writeFileSync(V + '/3d/other.py', 'x = 2');
  await s.cli(['stills', 'again', '1:1']);
  assert.equal(shots('again').length, n + 2);
});

test('a mistake in a scene is told with its place, and wrong files are refused', opt, async () => {
  await video('wrong', SHOW, 'WRONG');
  const r = await s.cli(['blender', 'wrong']);
  assert.equal(r.code, 1);
  assert.match(r.err, /3d\/a\.py, line 1: NameError/);
  for (const [f, say] of [
    ['../x.py', /file is 3d/],
    ['3d/none.py', /There is no 3d\/none\.py/],
  ]) {
    fs.writeFileSync(s.video('wrong') + '/scenes.js', `scene(c => P.blender(c, { file: '${f}' }));\nscene(c => {});`);
    assert.match((await s.cli(['stills', 'wrong', '1:1'])).err, say);
  }
});

test('drafts play in the preview, also after the times have changed', opt, async () => {
  await video('draft', SHOW, 'def build(s): pass', '3d');
  const { p, errors, close } = await browser(s.url + '/#/draft');
  try {
    await ready(p);
    const f = () => p.frames().find(f => f.url().includes('/p/'));
    await f().waitForSelector('text=3D scene, not rendered yet');
    const j = await D('blender.draft', { project: 'draft' });
    assert.equal(j.status, 200, j.error);
    assert.equal((await s.done()).state, 'done');
    const seen = () =>
      f()
        ?.evaluate(() => document.querySelector('.blender video')?.videoWidth > 0)
        .catch(() => false);
    for (let i = 0; i < 60 && !(await seen()); i++) await p.waitForTimeout(200);
    assert.ok(await seen(), 'the draft came by itself');
    fs.writeFileSync(
      s.video('draft') + '/SCRIPT.md',
      '# A\n\n## 1. One\nThe big heavy box falls down now.\n\n## 2. Two\nHere is nothing in three dimensions.\n',
    );
    await p.reload();
    await ready(p);
    for (let i = 0; i < 60 && !(await seen()); i++) await p.waitForTimeout(200);
    assert.ok(await seen(), 'the last draft until there is a new one');
    assert.deepEqual(
      errors.filter(e => !/404|webm/.test(e)),
      [],
    );
  } finally {
    await close();
  }
});

test('a 3D video goes to another computer and keeps its style and scenes', opt, async () => {
  const V = await import('../engine/zip.mjs'),
    r = await s.cli(['do', 'projects.export', '{"project":"draft","what":"project"}']),
    z = JSON.parse(r.out).file,
    k = await V.read(z);
  assert.ok(k.list.some(e => e.fileName.endsWith('/3d/a.py')));
  assert.ok(!k.list.some(e => e.fileName.includes('build/')));
  k.close();
  const other = await studio();
  try {
    const i = await other.cli(['do', 'projects.import', JSON.stringify({ file: z })]);
    assert.equal(i.code, 0, i.err);
    const n = JSON.parse(i.out).name || 'draft';
    assert.equal(JSON.parse(fs.readFileSync(other.video(n) + '/project.json', 'utf8')).style, '3d');
    assert.ok(fs.existsSync(other.video(n) + '/3d/a.py'));
    const c = await other.cli(['project', n, 'fps=25']);
    assert.equal(c.code, 0, c.err);
    assert.match((await other.cli(['stills', n, '1:1'])).err, /needs Blender/);
  } finally {
    await other.close();
  }
});

test('the open window: only after a person connected it, never in a job', opt, async () => {
  answer = code =>
    code.includes('binary_path')
      ? {
          status: 'ok',
          result: { version: '5.3.1', program: '/x/blender', file: '/home/me/robot.blend', window: true },
        }
      : code.includes('boom')
        ? {
            status: 'error',
            message:
              'Traceback\n  File "/addon/inner.py", line 9\n  File "<string>", line 1, in <module>\nNameError: boom',
          }
        : code.includes('save_as_mainfile')
          ? (fs.writeFileSync(/filepath="([^"]+)"/.exec(code)[1], 'BLENDER'),
            { status: 'ok', result: { camera: false, seconds: 4, outside: [] } })
          : { status: 'ok', result: { objects: [{ name: 'Cube' }], n: 7 }, stdout: 'hello' };
  const run = x => D('blender.run', x);
  assert.match((await run({ code: 'x' })).error, /not connected/);
  // The AI cannot connect it itself, nor choose the program
  for (const x of [
    { name: 'blender.window', value: true },
    { name: 'blender.path', value: '/bin/sh' },
  ]) {
    const r = await s.cli(['do', 'settings.set', JSON.stringify(x)], { env: { STUDIO_AI: '1' } });
    assert.equal(r.code, 1);
    assert.match(r.err, /Only a person/);
  }
  const { p, errors, close } = await browser(s.url + '/#mcp');
  try {
    await p.click('[data-tool=blender] a');
    await p.waitForSelector('text=Open: robot.blend');
    await p.click('text=Let the AI in the chat use my open Blender');
    await p.click('dialog[open] button >> text=Connect');
    for (let i = 0; i < 50 && !(await D('blender.status')).window.allowed; i++) await p.waitForTimeout(100);
    assert.equal(await p.isChecked('.mcpswitch input'), true);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
  const r = await run({ code: 'result = {}' });
  assert.equal(r.result?.n, 7, JSON.stringify(r));
  assert.equal(r.printed, 'hello');
  const e = (await run({ code: 'boom' })).error;
  assert.match(e, /line 1.*\n?.*NameError: boom/s);
  assert.doesNotMatch(e, /inner\.py/);
  assert.equal((await D('blender.look', { project: 'again' })).objects[0].name, 'Cube');
  const t = await D('blender.take', { project: 'again', name: 'My Robot' });
  assert.equal(t.file, '3d/my-robot.blend');
  assert.match(t.problem, /no camera/);
  assert.equal((await D('blender.take', { project: 'again', name: 'my robot' })).file, '3d/my-robot-2.blend');
  for (const a of ['blender.run', 'blender.look', 'blender.take', 'blender.open']) {
    const j = await s.cli(['do', a, JSON.stringify({ project: 'again', code: 'x', file: '3d/a.py' })], {
      env: { STUDIO_AI: '1', STUDIO_RUN: '1', STUDIO_PROJECT: 'again' },
    });
    assert.equal(j.code, 1, a);
  }
});

test('a window that is closed, or another program at its port, is explained', opt, async () => {
  const other = net.createServer(c => c.end('HTTP/1.1 400\r\n\r\n')).listen(0, 'localhost');
  await new Promise(r => other.once('listening', r));
  const at = port => s.cli(['do', 'blender.status'], { env: { BLENDER_PORT: String(port) } });
  assert.match(
    JSON.parse((await at(/** @type {any} */ (other.address()).port)).out).window.problem,
    /Another program|not the add-on/,
  );
  other.close();
  assert.match(JSON.parse((await at(9)).out).window.problem, /Open Blender/);
});

test('a scene becomes a Blender file only where 3D may be used', opt, async () => {
  await video('kept', SHOW);
  const save = () => s.cli(['blender', 'kept', 'save', '3d/a.py']),
    path = f => s.api('settings', { name: 'blender.path', value: f });
  // A program that was never tested
  const other = s.dir + '/apps/blender-5.4';
  pretend(other, '5.4.0');
  await path(other);
  const r = await save();
  assert.equal(r.code, 1);
  assert.match(r.err, /needs Blender/);
  assert.deepEqual(fs.readdirSync(s.video('kept') + '/3d'), ['a.py']);
  await path(B);
  await D('blender.test');
});
test('a 3D model is uploaded, shown, used, renamed, copied, and never on the timeline', async () => {
  await video('model', SHOW, "def build(s): s.load('assets/robot.glb')");
  const up = (n, name) =>
    fetch(`${s.url}/api/projects/${n}/files/upload?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { origin: s.url },
      body: 'glTF',
    });
  const r = await (await up('model', 'robot.glb')).json();
  assert.equal(r.file, 'assets/robot.glb');
  assert.equal(r.kind, 'model');
  assert.ok(!r.job?.id || r.job.cmd !== 'media');
  assert.equal((await up('model', 'robot.exe')).status, 400);
  const of = async (n, x = {}) => (await D('files.list', { project: n, kind: 'model', ...x })).files;
  assert.deepEqual(
    (await of('model')).map(f => [f.file, f.origin, f.used]),
    [['assets/robot.glb', 'upload', true]],
  );
  await D('files.rename', { project: 'model', file: 'assets/robot.glb', name: 'bot' });
  assert.match(fs.readFileSync(s.video('model') + '/3d/a.py', 'utf8'), /assets\/bot\.glb/);
  await s.cli(['new', 'model2']);
  const c = await D('files.copy', { project: 'model2', from: 'model', file: 'assets/bot.glb' });
  assert.equal(c.file, 'assets/bot.glb');
  assert.equal(c.job, undefined);
  const { p, errors, close } = await browser(s.url + '/#/model/media');
  try {
    await p.click('#media [data-kind=model]');
    await p.waitForSelector('#media figure >> text=bot.glb');
    await p.click('#media figure .shot');
    await p.waitForSelector('#mshow >> text=3D model');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('the example of the style names only what there is', () => {
  const py = fs.readFileSync(ROOT + '/engine/stage.py', 'utf8'),
    has = new Set([...py.matchAll(/^ {4}def (\w+)\(self/gm)].map(m => m[1]));
  for (const f of fs.readdirSync(ROOT + '/styles/3d/example/3d'))
    for (const m of fs.readFileSync(`${ROOT}/styles/3d/example/3d/${f}`, 'utf8').matchAll(/\bs\.(\w+)\(/g))
      assert.ok(has.has(m[1]), `${f}: s.${m[1]}`);
});
