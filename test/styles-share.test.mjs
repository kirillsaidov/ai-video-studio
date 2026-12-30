// Styles as files: out and in again, harmful ones, over MCP, and the Styles page
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { studio, browser, ready, ROOT } from './helpers.mjs';
import * as Zip from '../engine/zip.mjs';
const s = await studio();
after(() => s.close());
const D = (a, x = {}) => s.api('do/' + a, x),
  send = async f => {
    const r = await fetch(s.url + '/api/styles/import', {
      method: 'POST',
      body: fs.readFileSync(f),
      headers: { origin: s.url, 'content-type': 'application/zip' },
    });
    return { status: r.status, ...(await r.json()) };
  },
  zip = async (name, files) => {
    const f = `${s.dir}/${name}.zip`,
      o = fs.createWriteStream(f),
      end = new Promise(r => o.on('close', r));
    await Zip.write(
      o,
      Object.entries(files).map(([name, t]) => ({ name, data: Buffer.from(t) })),
    );
    await end;
    return f;
  },
  INFO = JSON.stringify({ label: 'Neon', about: 'Bright', made: 'drawn' }),
  mine = () => (fs.existsSync(s.dir + '/data/styles') ? fs.readdirSync(s.dir + '/data/styles') : []);
const walk = d =>
  fs
    .readdirSync(d, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => path.relative(d, `${e.parentPath}/${e.name}`))
    .sort();

test('every style of the studio goes out and comes back complete, with a new name', async () => {
  for (const n of fs.readdirSync(ROOT + '/styles')) {
    const f = JSON.parse((await s.cli(['do', 'styles.export', JSON.stringify({ style: n })])).out).file,
      h = await send(f);
    assert.equal(h.status, 200, n + ' ' + h.error);
    assert.deepEqual(h.left, [], n);
    const r = await D('styles.import', { held: h.held, confirm: true });
    assert.equal(r.status, 200, n + ' ' + r.error);
    assert.match(r.label, / 2$/);
    const to = `${s.dir}/data/styles/${r.name}`;
    assert.deepEqual(walk(to), walk(`${ROOT}/styles/${n}`), n);
    for (const x of walk(to).filter(x => x !== 'style.json'))
      assert.ok(fs.readFileSync(`${to}/${x}`).equals(fs.readFileSync(`${ROOT}/styles/${n}/${x}`)), `${n}/${x}`);
    const a = JSON.parse(fs.readFileSync(to + '/style.json', 'utf8')),
      b = JSON.parse(fs.readFileSync(`${ROOT}/styles/${n}/style.json`, 'utf8'));
    for (const k of ['about', 'made', 'prompt', 'avoid', 'needs']) assert.equal(a[k], b[k], `${n} ${k}`);
    await D('styles.delete', { style: r.name, confirm: true });
  }
});
test('nothing is used before it was confirmed, and unknown files stay out', async () => {
  const f = await zip('neon', {
    'x/style.json': JSON.stringify({
      label: 'Neon',
      about: 'Bright',
      made: 'drawn',
      needs: 'root',
      order: 1,
      evil: 'x',
    }),
    'x/STYLE.md': '# Neon\nDo it brightly.',
    'x/parts.js': 'P.neon = 1',
    'x/run.sh': 'rm -rf /',
    'x/example/assets/page.html': '<script>',
    'x/example/assets/.hidden.png': 'x',
    'x/__MACOSX/a': '',
  });
  const c = await s.cli(['do', 'styles.import', JSON.stringify({ file: f })]);
  assert.notEqual(c.code, 0);
  assert.match(c.out + c.err, /Do it brightly/);
  assert.deepEqual(mine(), []);
  const h = await send(f);
  assert.deepEqual(h.left.sort(), ['x/example/assets/.hidden.png', 'x/example/assets/page.html', 'x/run.sh']);
  assert.equal(h.code['parts.js'], 'P.neon = 1');
  assert.equal((await D('styles.import', { held: h.held })).confirm, true);
  assert.deepEqual(mine(), []);
  assert.equal((await D('styles.import', { held: h.held, confirm: true })).name, 'neon');
  assert.equal((await D('styles.import', { held: h.held, confirm: true })).label, 'Neon 2');
  assert.deepEqual(walk(s.dir + '/data/styles/neon'), ['STYLE.md', 'parts.js', 'style.json']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(s.dir + '/data/styles/neon/style.json', 'utf8'))).sort(), [
    'about',
    'label',
    'made',
  ]);
  // An AI that works alone in a job may not
  const j = await s.cli(['do', 'styles.import', JSON.stringify({ file: f }), '--yes'], {
    env: { STUDIO_AI: '1', STUDIO_RUN: '1', STUDIO_PROJECT: 'x' },
  });
  assert.notEqual(j.code, 0);
  assert.equal(mine().length, 2);
});
test('harmful and broken files are refused, and leave nothing behind', async () => {
  const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`a/f${i}`, 'x']));
  for (const [n, files, say] of [
    ['none', { 'a.txt': 'x' }, /no style\.json/],
    ['deep', { 'a/b/style.json': INFO }, /no style\.json/],
    ['bad', { 'style.json': '{' }, /damaged/],
    ['kind', { 'style.json': '{"label":"x","made":"magic"}' }, /damaged/],
    ['long', { 'style.json': INFO, 'STYLE.md': 'x'.repeat(100001) }, /too large/],
    ['many', { 'a/style.json': INFO, ...many }, /too large/],
    ['up', { 'style.json': INFO, '../../evil.md': 'x' }, /unsafe|damaged/],
  ]) {
    const r = await send(await zip(n, files));
    assert.equal(r.status, 400, n);
    assert.match(r.error, say, n);
  }
  fs.writeFileSync(s.dir + '/no.zip', 'no zip');
  assert.match((await send(s.dir + '/no.zip')).error, /not a zip/);
  for (const held of ['../../settings', 'x', '00000000-0000-0000-0000-000000000000'])
    assert.match((await D('styles.import', { held, confirm: true })).error, /again/);
  const left = fs.readdirSync(s.dir + '/data/import').filter(f => !/^held-/.test(f));
  assert.deepEqual(left, []);
  assert.ok(!fs.existsSync(s.dir + '/evil.md') && !fs.existsSync(s.dir + '/data/evil.md'));
});
test('over MCP: a link to fetch a style, a link to send one', async () => {
  const token = (await D('connections.create', { name: 'app' })).token,
    { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client'),
    c = new Client({ name: 't', version: '1' });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(s.url + '/mcp'), {
      requestInit: { headers: { authorization: 'Bearer ' + token } },
    }),
  );
  const call = async (action, input) => {
    const r = /** @type {any} */ (await c.callTool({ name: 'run_action', arguments: { action, input } }));
    return JSON.parse(r.content[0].text);
  };
  const out = await call('styles.export', { style: 'maps' }),
    zipped = Buffer.from(await (await fetch(out.link)).arrayBuffer());
  // The link comes at once: nothing is brought in by it
  const to = await call('styles.import', {}),
    h = await (await fetch(to.link, { method: 'PUT', body: zipped })).json();
  assert.equal(h.label, 'Maps and charts');
  assert.equal((await call('styles.import', { held: h.held })).confirm, true);
  const r = await call('styles.import', { held: h.held, label: 'Sent maps', confirm: true });
  assert.equal(r.name, 'sent-maps');
  await c.close();
  await D('styles.delete', { style: 'sent-maps', confirm: true });
});
test('the page: make one, edit it, its picture, a warning before leaving, export, import, remove', async () => {
  await s.cli(['new', 'film']);
  fs.writeFileSync(s.video('film') + '/SCRIPT.md', '# A\n\n## 1. One\nHello there, all of you.\n');
  fs.writeFileSync(s.video('film') + '/scenes.js', "scene(c => P.title(c, { title: 'Hello' }));\n");
  const { p, errors, close } = await browser(s.url + '/#styles');
  try {
    await p.waitForSelector('[data-style=maps]');
    assert.equal(await p.locator('[data-style="3d"] >> text=Needs Blender').count(), 1);
    await p.click('[data-style=maps] a');
    await p.waitForSelector('h1 >> text=Maps and charts');
    await p.click('button >> text=Copy as new');
    await p.fill('.skillform input', 'My atlas');
    await p.click('button >> text=Create');
    await p.waitForSelector('h1 >> text=Edit "My atlas"');
    const before = fs.statSync(s.dir + '/data/styles/my-atlas/preview.jpg').size;
    await p.fill('.skillside input[type=number]', '1');
    await p.click('text=Use this moment');
    for (let i = 0; i < 150 && fs.statSync(s.dir + '/data/styles/my-atlas/preview.jpg').size === before; i++)
      await p.waitForTimeout(200);
    assert.notEqual(fs.statSync(s.dir + '/data/styles/my-atlas/preview.jpg').size, before);
    await p.fill('.skillform textarea.code >> nth=0', '# Atlas\nGreen land.');
    await p.click('#nav a[data-page=skills]');
    await p.click('dialog[open] button >> text=Stay');
    assert.equal(new URL(p.url()).hash, '#styles/my-atlas/edit');
    // The AI changed it meanwhile: asked before it is replaced
    await D('styles.write', { style: 'my-atlas', file: 'style.css', text: '.x{}' });
    await p.click('.skillform button >> text=Save');
    await p.click('dialog[open] button >> text=Replace it with mine');
    await p.waitForSelector('article >> text=Green land.');
    assert.equal(fs.readFileSync(s.dir + '/data/styles/my-atlas/STYLE.md', 'utf8'), '# Atlas\nGreen land.');
    assert.equal(
      fs.readFileSync(s.dir + '/data/styles/my-atlas/style.css', 'utf8'),
      '.x{}',
      'what was not typed here stays',
    );
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('button >> text=Export')]),
      f = s.dir + '/shared.zip';
    await d.saveAs(f);
    await p.click('text=All styles');
    await p.setInputFiles('#stylefile', f);
    await p.waitForSelector('dialog[open] >> text=Green land.');
    await p.click('dialog[open] button >> text=Import');
    await p.waitForSelector('h1 >> text=My atlas 2');
    await p.click('[aria-label="More for My atlas 2"]');
    await p.click('.pop >> text=Remove');
    await p.click('dialog[open] button >> text=Remove');
    await p.waitForSelector('[data-style=my-atlas]');
    assert.equal(await p.locator('[data-style=my-atlas-2]').count(), 0);
    // It can be chosen for a new video
    await p.click('#nav a[data-page=home]');
    await p.click('text=New video');
    await p.locator('.styles input[value=my-atlas]').waitFor({ state: 'attached' });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
