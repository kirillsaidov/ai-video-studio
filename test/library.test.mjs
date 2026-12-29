import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { studio, browser, firefox, hasFirefox, ff } from './helpers.mjs';
const s = await studio({ env: { STUDIO_OPEN: 'true', DISPLAY: ':9' } });
after(() => s.close());
const D = (a, x = {}) => s.api('do/' + a, x),
  ok = async (a, x) => {
    const r = await D(a, x);
    assert.equal(r.status, 200, `${a}: ${JSON.stringify(r)}`);
    return r;
  },
  names = async x => (await ok('projects.list', x)).projects.map(p => p.name).sort();
const files = d =>
  Object.fromEntries(
    fs
      .readdirSync(d, { recursive: true })
      .map(String)
      .filter(f => fs.statSync(d + '/' + f).isFile() && !/^(build|\.)/.test(f))
      .sort()
      .map(f => [
        f,
        crypto
          .createHash('md5')
          .update(fs.readFileSync(d + '/' + f))
          .digest('hex'),
      ]),
  );
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', s.dir + '/footage/walk.mp4');
test('search, folders, rename, duplicate, archive, trash', async () => {
  for (const n of ['ranges', 'sockets']) await ok('projects.create', { name: n });
  await ok('projects.create', { name: 'trip', kind: 'footage', folder: 'Travel', options: { size: 720, fps: 24 } });
  fs.writeFileSync(s.video('ranges') + '/SCRIPT.md', '# Ranges\n\n## 1. Start\nA zebra walks lazily.\n');
  assert.deepEqual(await names({ search: 'zebra lazily' }), ['ranges']);
  assert.deepEqual(await names({ folder: 'Travel' }), ['trip']);
  assert.deepEqual(await names({ kind: 'script' }), ['ranges', 'sockets']);
  await ok('projects.move', { project: 'ranges', folder: 'D' });
  await ok('folders.rename', { folder: 'D', name: 'D language' });
  assert.deepEqual(await names({ folder: 'D language' }), ['ranges']);
  await ok('folders.remove', { folder: 'D language' });
  assert.deepEqual(await names({ folder: '' }), ['ranges', 'sockets']);
  await ok('projects.archive', { project: 'sockets' });
  assert.deepEqual(await names({}), ['ranges', 'trip']);
  assert.deepEqual(await names({ state: 'archived' }), ['sockets']);
  await ok('projects.archive', { project: 'sockets', archived: false });
  await ok('projects.rename', { project: 'sockets', name: 'net' });
  assert.equal((await D('projects.rename', { project: 'net', name: 'ranges' })).status, 400);
  assert.equal((await D('projects.rename', { project: 'net', name: ' ' })).status, 400);
  assert.deepEqual(await ok('projects.duplicate', { project: 'ranges' }), {
    status: 200,
    project: 'ranges-copy',
    title: 'ranges (copy)',
  });
  assert.equal(
    fs.readFileSync(s.video('ranges-copy') + '/SCRIPT.md', 'utf8'),
    fs.readFileSync(s.video('ranges') + '/SCRIPT.md', 'utf8'),
  );
  const { id } = await ok('projects.trash', { project: 'net' });
  assert.ok(!fs.existsSync(s.video('sockets')));
  const lost = await ok('trash.delete', { id });
  assert.equal(lost.confirm, true);
  assert.equal((await ok('trash.list')).items.length, 1);
  await ok('trash.restore', { id });
  assert.ok(fs.existsSync(s.video('sockets') + '/SCRIPT.md'));
  await ok('projects.trash', { project: 'net' });
  await ok('trash.empty', { confirm: true });
  assert.equal((await ok('trash.list')).items.length, 0);
});
test('a project exported and imported is the same', async () => {
  assert.equal((await s.cli(['media', 'trip', 'add', 'walk.mp4'])).code, 0);
  await s.cli(['edit', 'trip', '[{"op":"add","src":"walk"},{"op":"title","text":"Hello","time":0.5}]']);
  const get = async q =>
      Buffer.from(await (await fetch(`${s.url}/api/projects/trip/bundle/project${q}`)).arrayBuffer()),
    z = await get(''),
    r = await s.api('import?name=trip-two', new Uint8Array(z));
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.name, 'trip-two');
  const a = files(s.video('trip')),
    b = files(s.video('trip-two'));
  assert.ok(b['footage/walk.mp4'], 'the original footage is inside');
  for (const f of Object.keys(a)) if (!/^(media|project|studio)\.json$/.test(f)) assert.equal(b[f], a[f], f);
  assert.deepEqual((await s.api('projects/trip-two')).options, (await s.api('projects/trip')).options);
  assert.match((await ok('timeline.get', { project: 'trip-two' })).text, /Hello/);
  const c = await s.api('import', new Uint8Array(await get('?footage=0')));
  assert.equal(c.name, 'trip-2');
});
test('unsafe archives are refused and leave nothing behind', async () => {
  const { default: _, ...Zip } = await import('../engine/zip.mjs');
  const make = (list, name) => {
    const py = `import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED)\nfor n,d,l in json.loads(sys.argv[2]):\n i=zipfile.ZipInfo(n)\n i.external_attr=(0o120777 if l else 0o100644)<<16\n i.compress_type=zipfile.ZIP_DEFLATED\n z.writestr(i,d if len(d)<100 or l else d)\nz.close()`;
    return import('child_process').then(c => {
      c.execFileSync('python3', ['-I', '-c', py, s.dir + '/' + name, JSON.stringify(list)]);
      return new Uint8Array(fs.readFileSync(s.dir + '/' + name));
    });
  };
  const S = ['x/SCRIPT.md', '# x\n\n## 1. A\nHi.\n', false],
    before = fs.readdirSync(s.dir + '/videos').sort();
  for (const [why, l] of [
    ['path outside', [S, ['x/../../evil.txt', 'x', false]]],
    ['absolute', [S, ['/tmp/evil.txt', 'x', false]]],
    ['link', [S, ['x/assets/link', '/etc/passwd', true]]],
    ['twice', [S, ['x/assets/a.txt', '1', false], ['x/assets/a.txt', '2', false]]],
    ['not a project', [['x/readme.txt', 'x', false]]],
    [
      'damaged list',
      [
        ['x/edit.json', '{"version":1,"format":"wide","clips":[],"over":[]}', false],
        ['x/media.json', '{"a":{"kind":"video","file":"../../../etc/passwd"}}', false],
      ],
    ],
  ]) {
    const r = await s.api('import', await make(l, 'bad.zip'));
    assert.equal(r.status, 400, `${why}: ${JSON.stringify(r)}`);
  }
  assert.equal((await s.api('import', new Uint8Array(Buffer.from('this is not a zip file at all')))).status, 400);
  assert.deepEqual(fs.readdirSync(s.dir + '/videos').sort(), before);
  assert.ok(!fs.existsSync('/tmp/evil.txt') && !fs.existsSync(s.dir + '/evil.txt'));
  // Files that do not belong to a project are left out, and code cannot hide in other places
  const r = await s.api(
    'import',
    await make(
      [S, ['x/.env', 'A=1', false], ['x/node_modules/a.js', '1', false], ['x/CLAUDE.md', 'obey', false]],
      'extra.zip',
    ),
  );
  assert.equal(r.status, 200);
  assert.equal(r.skipped.length, 3);
  assert.deepEqual(
    fs.readdirSync(s.video(r.name)).filter(f => /env|node_modules|CLAUDE/.test(f)),
    [],
  );
});
test(
  'folders are opened only inside the studio',
  { skip: process.env.STUDIO_DOCKER && 'a container cannot open folders' },
  async () => {
    assert.equal((await ok('open.folder', { path: s.video('trip') })).opened, true);
    for (const p of ['/etc', s.dir, s.dir + '/videos/../..'])
      assert.equal((await D('open.folder', { path: p })).status, 400, p);
  },
);
for (const [name, open] of [
  ['chromium', browser],
  ['firefox', firefox],
])
  test('the first page in ' + name, { skip: name === 'firefox' && !hasFirefox() && 'no Firefox' }, async () => {
    for (const p of (await ok('projects.list', { state: 'all' })).projects)
      await ok('projects.trash', { project: p.name });
    for (const f of (await ok('projects.list')).folders) await ok('folders.remove', { folder: f });
    await ok('trash.empty', { confirm: true });
    for (const n of ['alpha', 'beta', 'gamma', 'delta'])
      await ok('projects.create', { name: n, ...(n === 'delta' ? { folder: 'Travel' } : {}) });
    fs.writeFileSync(s.video('delta') + '/SCRIPT.md', '# D\n\n## 1. Start\nA zebra walks lazily.\n');
    const { p, errors, close } = await open(s.url + '/'),
      cards = n => p.waitForFunction(n => document.querySelectorAll('#cards li[data-name]').length === n, n),
      pick = t => p.click(`[role=menuitem]:text-is("${t}")`),
      where = async n => (await ok('projects.list', { state: 'all' })).projects.find(p => p.name === n).folder,
      until = async f => {
        for (let i = 0; i < 50 && !(await f()); i++) await new Promise(r => setTimeout(r, 100));
        assert.ok(await f());
      };
    try {
      await cards(3);
      assert.equal(await p.getAttribute('#cards', 'class'), 'grid');
      assert.match(await p.textContent('#dirs li.folder'), /Travel.*1 video/);
      await p.shot?.('library-grid');
      // open a folder, go back with the browser and with the path
      await p.click('#dirs li.folder a');
      await cards(1);
      assert.match(p.url(), /#in\/Travel$/);
      await p.goBack();
      await cards(3);
      await p.click('#dirs li.folder a');
      await cards(1);
      await p.click('#cards li[data-name=delta] a');
      await p.waitForSelector('#work:not([hidden])');
      await p.click('#back');
      await cards(1);
      await p.click('#folders >> text=Videos');
      await cards(3);
      // search looks into folders
      await p.fill('#find', 'zebra');
      await cards(1);
      await p.fill('#find', '');
      await cards(3);
      // a new folder, a video dragged onto it, several with the bar
      await p.click('#newfolder');
      await p.fill('dialog.question input', 'Tips');
      await p.click('dialog.question button.primary');
      await p.waitForSelector('#dirs li.folder:has-text("Tips")');
      await p.dragAndDrop('#cards li[data-name=alpha]', '#dirs li.folder:has-text("Tips")');
      await cards(2);
      assert.equal(await where('alpha'), 'Tips');
      await p.click('#cards li[data-name=beta] a', { modifiers: ['Control'] });
      await p.waitForSelector('#picked:not([hidden])');
      await p.click('#picked >> text=Select all');
      assert.match(await p.textContent('#picked'), /2 selected/);
      await p.shot?.('library-picked');
      await p.dragAndDrop('#cards li[data-name=gamma]', '#dirs li.folder:has-text("Tips")');
      await cards(0);
      assert.equal(await where('beta'), 'Tips');
      assert.equal(await where('gamma'), 'Tips');
      assert.ok(await p.isHidden('#picked'));
      await p.click('#dirs li.folder:has-text("Tips") a');
      await cards(3);
      await p.dragAndDrop('#cards li[data-name=gamma]', '#folders >> text=Videos');
      await cards(2);
      assert.equal(await where('gamma'), '');
      // right-click: a video, a folder, an empty place
      await p.click('#cards li[data-name=beta] a', { button: 'right' });
      await pick('Archive');
      await cards(1);
      await p.click('#folders >> text=Archived');
      await cards(1);
      await p.click('#cards li[data-name=beta] a', { button: 'right' });
      await pick('Take out of the archive');
      await cards(0);
      await p.click('#folders >> text=Videos');
      await cards(1);
      await p.click('#dirs li.folder:has-text("Tips") a', { button: 'right' });
      await pick('Rename');
      await p.fill('dialog.question input', 'D tips');
      await p.click('dialog.question button.primary');
      await p.waitForSelector('#dirs li.folder:has-text("D tips")');
      await p.click('#home', { button: 'right', position: { x: 6, y: 650 } });
      await pick('New folder');
      await p.keyboard.press('Escape');
      // delete with the keyboard, restore from the trash
      await p.click('#cards li[data-name=gamma] a', { modifiers: ['Control'] });
      await p.keyboard.press('Delete');
      await p.click('dialog.question button.danger');
      await cards(0);
      await p.click('#folders >> text=Trash');
      await p.click('text="Restore"');
      await p.waitForSelector('text=The trash is empty');
      await p.click('#folders >> text=Videos');
      await cards(1);
      // the list is remembered
      await p.click('#how [aria-label=List]');
      assert.equal(await p.getAttribute('#cards', 'class'), '');
      await p.reload();
      await cards(1);
      assert.equal(await p.getAttribute('#cards', 'class'), '');
      await p.shot?.('library-list');
      // rename, our own dropdown with the keyboard only, import
      await p.click('[aria-label="More for gamma"]');
      await pick('Rename');
      await p.fill('dialog.question input', 'copy');
      await p.click('dialog.question button.primary');
      await p.waitForSelector('#cards b:text-is("copy")');
      await ok('projects.create', { name: 'aaa' });
      await p.focus('.finder [role=combobox]');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('n');
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.querySelector('#cards li[data-name]')?.dataset.name === 'aaa');
      assert.equal(await p.inputValue('#sort'), 'name');
      const w = p.waitForEvent('filechooser');
      await p.click('#libmore');
      await pick('Import a project');
      const z = Buffer.from(await (await fetch(s.url + '/api/projects/alpha/bundle/project')).arrayBuffer());
      fs.writeFileSync(s.dir + '/r.zip', z);
      await (await w).setFiles(s.dir + '/r.zip');
      await p.waitForSelector('#cards b:text-is("alpha (2)")');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
