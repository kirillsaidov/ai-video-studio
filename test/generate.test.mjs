import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ff, unzip } from './helpers.mjs';
const s = await studio({ env: { STUDIO_POLL: '100' } });
after(() => s.close());
const set = x =>
    fs.writeFileSync(
      s.dir + '/data/settings.json',
      JSON.stringify({ 'images.model': 'acme/draw', 'video.model': 'acme/film', ...x }),
    ),
  J = f => JSON.parse(fs.readFileSync(f)),
  spent = async () => (await s.api('projects/walk/estimate', { kind: 'compose' })).spent;
test('pictures: price first, then the file, marked as generated', async () => {
  set({});
  await s.cli(['new', 'walk', '--footage']);
  const a = await s.cli(['image', 'walk', 'A lake at dawn', '--name', 'lake']);
  assert.equal(a.code, 2, a.err);
  assert.match(a.err, /costs/);
  const r = await s.cli(['image', 'walk', 'A lake at dawn', '--name', 'lake', '--yes']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /assets\/lake\.png/);
  const m = J(s.video('walk') + '/media.json').lake;
  assert.equal(m.generated, true);
  assert.equal(J(s.video('walk') + '/generated.json')[0].prompt, 'A lake at dawn');
  assert.ok(Math.abs((await spent()) - 0.03) < 1e-9);
  assert.match(
    (await s.cli(['image', 'walk', 'x y z', '--from', '../../data/keys.json', '--yes'])).err,
    /project's own folder|not found/,
  );
  assert.match((await s.cli(['image', 'walk', 'A lake', '--ratio', '7:3', '--yes'])).err, /offers these shapes/);
});
test('a clip is paid once and collected after a stop', async () => {
  const posts = () => s.mock.log.filter(l => l.p === '/or/videos').length;
  s.mock.on['/or/videos/job1'] = () => ({ code: 200, body: { id: 'job1', status: 'in_progress' } });
  const { spawn } = await import('child_process'),
    { ROOT, sleep } = await import('./helpers.mjs');
  const c = spawn(
    process.execPath,
    [ROOT + '/video.mjs', 'clip', 'walk', 'Slow flight over a lake', '--seconds', '4', '--yes'],
    { env: s.env },
  );
  for (let i = 0; i < 60 && !fs.existsSync(s.video('walk') + '/generating.json'); i++) await sleep(50);
  c.kill('SIGKILL');
  assert.equal(J(s.video('walk') + '/generating.json').length, 1);
  assert.ok((await spent()) > 0.4, 'the estimate counts while it is open');
  delete s.mock.on['/or/videos/job1'];
  const r = await s.cli(['clip', 'walk', 'resume']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /slow-flight-over-a-lake\.mp4/);
  assert.equal(posts(), 1);
  assert.equal(J(s.video('walk') + '/generating.json').length, 0);
  assert.ok(Math.abs((await spent()) - 0.43) < 1e-9, String(await spent()));
});
test('limits stop it before anything is sent', async () => {
  set({ 'limits.amount': 0.5 });
  const n = s.mock.log.length,
    r = await s.cli(['clip', 'walk', 'Another clip of the lake', '--yes']);
  assert.equal(r.code, 1);
  assert.match(r.err, /limit for this month is already used/);
  assert.ok(!s.mock.log.slice(n).some(l => l.p === '/or/videos'));
});
test('generating on the media page, and the reminder', async () => {
  set({});
  await s.cli(['edit', 'walk', '{"op":"add","src":"lake","out":2}']);
  const { p, errors, close } = await browser(s.url + '/#/walk');
  try {
    await p.click('[data-view=media]');
    await p.waitForSelector('.assets img');
    await p.click('.mediabar button:text("Generate")');
    await p.fill('#generate textarea', 'Pine trees in fog');
    await p.waitForFunction(() => /\$0\.|About|not known/.test(document.querySelector('#generate').textContent));
    await p.shot('pictures');
    await p.click('#generate button.primary');
    await p.waitForFunction(() => /pine-trees-in-fog/.test(document.querySelector('.assets')?.textContent), null, {
      timeout: 15000,
    });
    await p.click('[data-view=publish]');
    await p.waitForSelector('text=Altered content');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('footage inside a drawn scene', async () => {
  await s.cli(['new', 'drawn']);
  const V = s.video('drawn');
  ff(
    '-f',
    'lavfi',
    '-i',
    'color=red:s=640x360:r=30:d=2',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=640x360:r=30:d=2',
    '-filter_complex',
    'concat',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    V + '/assets/two.mp4',
  );
  fs.writeFileSync(
    V + '/SCRIPT.md',
    '# x\n\n## 1. One\nThis is one sentence that is long enough to show the clip for a few seconds here.\n',
  );
  fs.writeFileSync(V + '/scenes.js', "scene(c=>{P.clip(c,{src:'assets/two.mp4',from:1,dur:2.5,x:0,y:0,w:1920,t:0})})");
  const r = await s.cli(['stills', 'drawn', '1:0.8,1:1.6']);
  assert.equal(r.code, 0, r.err);
  const out = fs
    .readdirSync(V + '/build', { recursive: true })
    .map(String)
    .filter(f => /stills.*\.(png|jpg)$/.test(f));
  const px = f => {
    const b = V + '/build/px.rgb';
    ff(
      '-i',
      V + '/build/' + f,
      '-vf',
      'crop=20:20:900:500,scale=1:1',
      '-pix_fmt',
      'rgb24',
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      b,
    );
    return [...fs.readFileSync(b)];
  };
  const c = out.filter(f => /0[._]?8|1[._]?6/.test(f)).map(px);
  assert.ok(c.some(x => x[0] > 200) && c.some(x => x[2] > 200), JSON.stringify([out, c]));
});
