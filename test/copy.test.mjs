// Files of one video used in another: real copies that keep their mark, never replace anything, and never reach outside.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { studio, browser, firefox, hasFirefox, ff, ROOT } from './helpers.mjs';
const s = await studio({});
after(() => s.close());
const D = (a, x = {}) => s.api('do/' + a, x),
  ok = async (a, x) => {
    const r = await D(a, x);
    assert.equal(r.status, 200, `${a}: ${JSON.stringify(r)}`);
    return r;
  },
  copy = (from, file, project = 'new', x) => ok('files.copy', { project, from, file, ...x }),
  files = async n => (await ok('files.list', { project: n })).files,
  has = async (n, f) => (await files(n)).find(x => x.file === f),
  bytes = (n, f) => fs.readFileSync(`${s.video(n)}/${f}`),
  J = f => JSON.parse(fs.readFileSync(f, 'utf8')),
  all = n =>
    Object.fromEntries(
      fs
        .readdirSync(s.video(n), { recursive: true })
        .map(String)
        .filter(f => !/^(build|\.)/.test(f) && fs.statSync(`${s.video(n)}/${f}`).isFile())
        .sort()
        .map(f => [f, bytes(n, f).toString('base64').slice(0, 4000)]),
    );
const O = s.video('old'),
  F = s.dir + '/footage';
await ok('projects.create', { name: 'old' });
await ok('projects.create', { name: 'new' });
await ok('projects.create', { name: 'trip', kind: 'footage' });
await ok('projects.create', { name: 'trip2', kind: 'footage' });
for (const d of ['assets', 'notes', 'audio/01', 'output']) fs.mkdirSync(`${O}/${d}`, { recursive: true });
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180', '-frames:v', '1', O + '/assets/lake.png');
ff('-f', 'lavfi', '-i', 'color=red:s=320x180', '-frames:v', '1', O + '/assets/logo.png');
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=1', '-pix_fmt', 'yuv420p', O + '/assets/intro.mp4');
ff('-f', 'lavfi', '-i', 'sine=d=1', O + '/assets/ding.wav');
ff('-f', 'lavfi', '-i', 'sine=300:d=1', O + '/audio/01/3.wav');
ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30:d=1', '-pix_fmt', 'yuv420p', O + '/output/final.mp4');
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=1', '-pix_fmt', 'yuv420p', F + '/walk.mp4');
fs.writeFileSync(O + '/notes/facts.md', 'Facts\n');
fs.writeFileSync(
  O + '/generated.json',
  JSON.stringify([{ file: 'assets/lake.png', kind: 'image', prompt: 'A lake', model: 'm/x', at: '2026-01-01' }]),
);
await ok('music.make', { project: 'old', style: 'calm', length: '8' }).catch(() => {});
await s.done().catch(() => {});
const before = all('old');
test('every kind of file, and the other video stays as it was', async () => {
  for (const [f, to] of [
    ['assets/lake.png', 'assets/lake.png'],
    ['assets/logo.png', 'assets/logo.png'],
    ['assets/intro.mp4', 'assets/intro.mp4'],
    ['assets/ding.wav', 'assets/ding.wav'],
    ['notes/facts.md', 'notes/facts.md'],
    ['audio/01/3.wav', 'assets/old-01-3.wav'],
    ['output/final.mp4', 'assets/old-final.mp4'],
  ]) {
    const r = await copy('old', f);
    assert.equal(r.file, to);
    assert.deepEqual(bytes('new', to), bytes('old', f));
  }
  assert.deepEqual(all('old'), before);
  // Made with AI stays known, for the note on YouTube
  const lake = await has('new', 'assets/lake.png');
  assert.deepEqual([lake.origin, lake.prompt, lake.model], ['generated', 'A lake', 'm/x']);
  assert.equal((await has('new', 'assets/logo.png')).origin, 'upload');
  assert.ok(!fs.readdirSync(s.video('new') + '/assets').some(f => /part/.test(f)));
});
test('music keeps how it was made', async () => {
  const m = (await files('old')).find(f => f.origin === 'music');
  assert.ok(m, 'a piece of music was made');
  const r = await copy('old', m.file),
    x = (await ok('music.list', { project: 'new' })).music?.[0] ?? J(s.video('new') + '/audio/music.json')[0];
  assert.equal(r.file, m.file);
  assert.equal((await has('new', r.file)).origin, 'music');
  assert.ok(x.style && x.seed);
  assert.equal(J(s.video('new') + '/audio/music.json')[0].file, r.file);
});
test('nothing is replaced and nothing is copied twice', async () => {
  const n = (await files('new')).length;
  assert.deepEqual(await copy('old', 'assets/lake.png'), {
    status: 200,
    file: 'assets/lake.png',
    kind: 'image',
    same: true,
  });
  assert.equal((await files('new')).length, n);
  fs.writeFileSync(s.video('new') + '/assets/ding.wav', 'mine');
  const r = await copy('old', 'assets/ding.wav');
  assert.equal(r.file, 'assets/ding-2.wav');
  assert.equal(bytes('new', 'assets/ding.wav').toString(), 'mine');
  await ok('files.delete', { project: 'new', file: 'assets/logo.png', confirm: true });
  assert.equal((await copy('old', 'assets/logo.png', 'new', { name: 'sign' })).file, 'assets/sign.png');
  // Two at once: each has a file of its own
  await ok('files.delete', { project: 'new', file: 'assets/sign.png', confirm: true });
  fs.mkdirSync(O + '/assets/b', { recursive: true });
  fs.copyFileSync(O + '/assets/lake.png', O + '/assets/b/logo.png');
  fs.appendFileSync(O + '/assets/b/logo.png', 'x');
  const l = await Promise.all([
    D('files.copy', { project: 'new', from: 'old', file: 'assets/logo.png' }),
    D('files.copy', { project: 'new', from: 'old', file: 'assets/b/logo.png' }),
  ]);
  const good = l.filter(r => r.status === 200);
  assert.ok(good.length >= 1);
  assert.equal(new Set(good.map(r => r.file)).size, good.length);
  fs.rmSync(O + '/assets/b', { recursive: true });
});
test('what is refused', async () => {
  const no = async (x, why) => {
    const r = await D('files.copy', { project: 'new', from: 'old', ...x });
    assert.equal(r.status, 400, JSON.stringify([x, r]));
    assert.match(r.error, why);
  };
  for (const f of ['SCRIPT.md', 'scenes.js', 'project.json', 'code/a.d'])
    await no({ file: f }, /Read them with text\.read/);
  for (const f of [
    '../trip/project.json',
    '/etc/passwd',
    '../../footage/walk.mp4',
    'assets/none.png',
    'footage:walk.mp4',
    '',
  ])
    await no({ file: f }, /There is no file|Give "file"/);
  await no({ from: 'new', file: 'assets/lake.png' }, /same video/);
  await no({ from: 'nobody', file: 'assets/lake.png' }, /./);
  await no({ from: '../videos/old', file: 'assets/lake.png' }, /./);
  // A link that leads outside is not a file of the video
  fs.symlinkSync('/etc/hostname', O + '/assets/out.txt');
  await no({ file: 'assets/out.txt' }, /There is no file/);
  fs.rmSync(O + '/assets/out.txt');
  // A name cannot lead outside or change the kind
  const r = await D('files.copy', { project: 'new', from: 'old', file: 'notes/facts.md', name: '../../x.html' });
  assert.ok(r.status !== 200 || r.same || /^notes\/[^/]+\.md$/.test(r.file), JSON.stringify(r));
  assert.ok(!fs.existsSync(s.dir + '/videos/x.html'));
});
test('into a video from footage it can be used at once', async () => {
  const r = await copy('old', 'assets/intro.mp4', 'trip');
  assert.ok(r.job, 'it is prepared');
  assert.equal((await s.done()).state, 'done');
  const x = await has('trip', r.file);
  assert.ok(x.id && x.ready, JSON.stringify(x));
  const p = await copy('old', 'assets/lake.png', 'trip');
  await s.done();
  const y = await has('trip', p.file);
  assert.deepEqual([y.origin, !!y.id], ['generated', true]);
  assert.equal((await copy('old', 'notes/facts.md', 'trip')).job, undefined);
});
test('a file of the footage folder is used from there', async () => {
  await ok('media.add', { project: 'trip', files: ['walk.mp4'] }).catch(() =>
    ok('media.add', { project: 'trip', file: 'walk.mp4' }),
  );
  await s.done();
  const f = (await files('trip')).find(x => x.external);
  const r = await copy('trip', f.file, 'trip2');
  assert.equal(r.original, true);
  assert.equal((await s.done()).state, 'done');
  const x = (await files('trip2')).find(x => x.external);
  assert.equal(x.file, f.file);
  assert.ok(!fs.readdirSync(s.video('trip2'), { recursive: true }).some(f => String(f).endsWith('footage/walk.mp4')));
});
test('as a command, by the name of the video', async () => {
  await ok('projects.rename', { project: 'old', name: 'My first video!' }).catch(() => {});
  const name = (await ok('projects.list', {})).projects.find(p => /first/.test(p.title || ''))?.title;
  assert.ok(name);
  await ok('files.delete', { project: 'new', file: 'assets/intro.mp4', confirm: true });
  const out = execFileSync(
    process.execPath,
    [ROOT + '/video.mjs', 'do', 'files.copy', JSON.stringify({ project: 'new', from: name, file: 'assets/intro.mp4' })],
    { env: s.env },
  ).toString();
  assert.match(out, /assets\/intro\.mp4/);
});
for (const [what, start, on, how] of [
  ['Chromium', browser, true, {}],
  ['Firefox', firefox, hasFirefox(), {}],
  ['a phone', browser, true, { touch: true }],
])
  test('the Media page in ' + what, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'page-' + what.at(-1),
      from = (await ok('projects.list', {})).projects.find(p => /first/.test(p.title || '')).name;
    await ok('projects.create', { name: n });
    const id = (await ok('projects.list', {})).projects.find(p => p.title === n || p.name === n).name;
    const { p, errors, close } = await start(`${s.url}/#/${id}`, how);
    try {
      const open = p.getByRole('button', { name: 'From another video' });
      await p.click('[data-view=media]');
      await open.click();
      const d = p.locator('dialog.borrow'),
        yes = d.getByRole('button', { name: /^Copy( \d+ files)?$/ });
      await d.getByText('Choose a video to see its files.').waitFor();
      assert.ok(await yes.isDisabled());
      // Names, never ids
      assert.ok((await d.locator('option').allTextContents()).includes('My first video!'));
      await d.getByLabel('Video', { exact: true }).selectOption(from);
      await d.getByLabel('Copy lake.png').waitFor();
      assert.equal(await d.getByLabel('Copy SCRIPT.md').count(), 0);
      await d.getByLabel('Search files of that video').fill('lake');
      await p.waitForFunction(() => document.querySelectorAll('.borrow figure').length === 1);
      await d.getByLabel('Copy lake.png').check();
      await d.getByLabel('Search files of that video').fill('');
      await d.getByLabel('Copy intro.mp4').check();
      assert.ok(await d.getByLabel('Copy lake.png').isChecked(), 'the choice stays while searching');
      assert.equal(await yes.textContent(), 'Copy 2 files');
      // Look at one, and come back
      await d.getByRole('button', { name: 'Look at lake.png' }).click();
      await p.waitForFunction(() => document.querySelector('#mshow img')?.naturalWidth === 320);
      assert.equal(await p.locator('#mmenu').getByRole('button', { name: 'Put on the timeline' }).count(), 0);
      await p.locator('#mmenu').getByRole('button', { name: 'Close' }).click();
      const m = await d.evaluate(e => {
        const b = e.getBoundingClientRect(),
          k = e.querySelector('menu').getBoundingClientRect();
        return {
          in: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && k.bottom <= b.bottom,
          wide: e.scrollWidth <= e.clientWidth,
        };
      });
      assert.deepEqual(m, { in: true, wide: true });
      await p.waitForTimeout(300);
      await p.shot?.('borrow-' + n);
      await yes.click();
      await p.getByText('2 files are copied.').waitFor();
      await p.locator('#media figure').nth(1).waitFor();
      assert.deepEqual(
        (await files(id))
          .filter(f => f.origin !== 'project')
          .map(f => f.file)
          .sort(),
        ['assets/intro.mp4', 'assets/lake.png'],
      );
      // Again: it is there already
      await open.click();
      await d.getByLabel('Video', { exact: true }).selectOption(from);
      await d.getByLabel('Copy lake.png').check();
      await yes.click();
      await p.getByText('This video already has it.').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('the old video can go; the copies stay', async () => {
  const from = (await ok('projects.list', {})).projects.find(p => /first/.test(p.title || '')).name;
  await ok('projects.trash', { project: from, confirm: true });
  for (const f of ['assets/lake.png', 'assets/intro.mp4']) assert.ok(bytes('new', f).length > 500);
  assert.equal((await has('new', 'assets/lake.png')).prompt, 'A lake');
});
