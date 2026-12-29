// Attacks that a review of the studio found, each tried again: through imported projects, spending limits, open terminals and the server itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import net from 'net';
import http from 'http';
import { execFileSync } from 'child_process';
import { studio, browser, sleep, ff } from './helpers.mjs';
import { WebSocket } from 'ws';
const s = await studio({ env: { ADMIN_PANEL: 'on' } });
after(() => s.close());
Object.assign(process.env, { DATA_DIR: s.dir + '/data', STUDIO_RUN: '' }); // engine parts loaded below must never use the real data
const P = 'correct horse battery';
const call = async (
  u,
  { cookie = '', body, raw, method = body === undefined && !raw ? 'GET' : 'POST', headers = {} } = {},
) => {
  const r = await fetch(s.url + u, {
      method,
      headers: { origin: s.url, ...(raw ? {} : { 'content-type': 'application/json' }), cookie, ...headers },
      body: raw || (body === undefined ? undefined : JSON.stringify(body)),
    }),
    b = Buffer.from(await r.arrayBuffer());
  let x = {};
  try {
    x = JSON.parse(b);
  } catch {}
  return { status: r.status, x, b, t: b.toString(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
};
const act = async (who, a, x = {}) => call('/api/do/' + a, { cookie: who, body: x }),
  ok = async (who, a, x) => {
    const r = await act(who, a, x);
    assert.equal(r.status, 200, `${a}: ${r.t}`);
    return r.x;
  };
const zip = l => {
  execFileSync('python3', [
    '-I',
    '-c',
    "import zipfile,json,sys,base64\nz=zipfile.ZipFile(sys.argv[1],'w')\nfor n,d in json.loads(sys.argv[2]):\n z.writestr(n,d)\nz.close()",
    s.dir + '/x.zip',
    JSON.stringify(l.map(([n, d]) => ['x/' + n, typeof d === 'string' ? d : JSON.stringify(d)])),
  ]);
  return new Uint8Array(fs.readFileSync(s.dir + '/x.zip'));
};
const code = /The code is: (\S+)/.exec(s.log())[1],
  admin = (await call('/api/setup', { body: { code, login: 'boss', password: P } })).cookie;
const user = async (login, x = {}) => {
  await ok(admin, 'users.create', { login, password: P, ...x });
  return (await call('/api/signin', { body: { login, password: P } })).cookie;
};
const SCRIPT = ['SCRIPT.md', '# x\n\n## 1. A\nHello there.\n'],
  SCENES = ['scenes.js', "scene('A',(c)=>{c.at('Hello');P.title(c,'Hello')});\n"];
const ben = await user('ben', { rights: { generate: false } });

test('values in an imported timeline cannot become code in the page or read files of the server', async () => {
  const title = x => ({
      version: 1,
      over: [{ id: 'o1', type: 'title', text: 'Hi', clip: 's1', offset: 0, dur: 2, ...x }],
    }),
    bad =
      'left"><img src=x onerror="window.HACKED=1"><iframe src="file://' +
      s.dir +
      '/data/keys.json" style="position:fixed;inset:0;width:900px;height:900px">';
  const r = await call('/api/import', {
    cookie: admin,
    raw: zip([SCRIPT, SCENES, ['layers.json', title({ align: bad, color: bad, pos: bad, size: bad })]]),
  });
  assert.equal(r.status, 200, r.t);
  const n = r.x.name;
  const kept = JSON.parse(fs.readFileSync(`${s.dir}/videos/${n}/layers.json`));
  assert.deepEqual(Object.keys(kept.over[0]).sort(), ['clip', 'dur', 'id', 'offset', 'text', 'track', 'type']);
  // The same when the file is written later, for example by an assistant
  fs.writeFileSync(`${s.dir}/videos/${n}/layers.json`, JSON.stringify(title({ align: bad, color: bad, size: bad })));
  const { p, close } = await browser(s.url + '/');
  try {
    await p.context().addCookies([{ name: admin.split('=')[0], value: admin.split('=')[1], url: s.url }]);
    await p.goto(s.url + '/#/' + n);
    await p.reload();
    await p.waitForSelector('#rec');
    await p.click('text=Tracks');
    await p.waitForSelector('.block.title');
    await sleep(800);
    assert.equal(await p.evaluate(() => window.HACKED), undefined);
    assert.equal(
      await p.evaluate(() => [...document.querySelectorAll('iframe')].some(f => /^file/.test(f.src))),
      false,
    );
    // Even if something got through: the page runs only the studio's own files
    await p.evaluate(() => {
      const d = document.createElement('div');
      d.innerHTML = '<img src="/nothing.png" onerror="window.HACKED=2">';
      document.body.append(d);
    });
    await sleep(400);
    assert.equal(await p.evaluate(() => window.HACKED), undefined);
  } finally {
    await close();
  }
  const { titleHtml, drawHtml, captionHtml, DRAWN } = await import('../engine/layout.mjs');
  for (const type of DRAWN)
    for (const shape of ['rect', 'arrow', bad])
      for (const k of [
        'x',
        'y',
        'toX',
        'toY',
        'width',
        'height',
        'size',
        'color',
        'color2',
        'box',
        'fill',
        'accent',
        'outline',
        'font',
        'align',
        'rotate',
        'opacity',
        'stroke',
        'radius',
        'dim',
        'text',
        'sub',
      ])
        for (const h of [
          drawHtml({ type, shape, text: 'x', [k]: bad }, 'wide'),
          captionHtml({ [k]: bad }, bad, 'tall'),
        ])
          assert.ok(!/<(img|iframe)|style="[^"]*onerror/.test(h), type + ' ' + k);
  for (const k of ['align', 'color', 'pos', 'size', 'text', 'sub', 'shade'])
    assert.ok(!/<(img|iframe)/.test(titleHtml({ text: 'x', [k]: bad }, 'wide')), k);
});
test('recordings, music and voice-overs are read only from the project itself', async () => {
  fs.mkdirSync(s.dir + '/videos/secret/audio/01', { recursive: true });
  const wav = s.dir + '/videos/secret/audio/01/private.wav';
  ff('-f', 'lavfi', '-i', 'sine=f=440:d=1', '-ar', '48000', '-ac', '1', wav);
  for (const take of ['../../../../secret/audio/01/private', wav.slice(0, -4)]) {
    const r = await call('/api/import', {
      cookie: ben,
      raw: zip([
        SCRIPT,
        SCENES,
        ['audio/01/lines.json', { lines: [{ text: 'Hello there.', take, at: 0, dur: 1, kind: 'upload' }] }],
      ]),
    });
    assert.equal(r.status, 200, r.t);
    assert.notEqual((await call(`/api/projects/${r.x.name}/scenes/1/lines/0/audio`, { cookie: ben })).status, 200);
  }
  const E = await import('../engine/edit.mjs');
  const t = E.tidy({
    clips: [{ id: 'c1', src: 'a', in: 0, out: 2, volume: '0dB[p];amovie=/x.wav', x: '1:2', speed: '1,movie=/y' }],
    over: [
      { id: 'o1', type: 'voice', text: 'Hi', clip: 'c1', dur: 1, file: '../../mine/a.wav', volume: '3dB,amovie=z' },
      { id: 'o2', type: 'sound', src: '../a', clip: 'c1', dur: 1 },
    ],
  });
  assert.deepEqual(t.clips, [{ id: 'c1', src: 'a', in: 0, out: 2 }]);
  assert.deepEqual(t.over, [{ id: 'o1', type: 'voice', clip: 'c1', dur: 1, text: 'Hi', track: 't3' }]);
  const h = E.tidy({
    tracks: [
      { id: 't1', kind: 'visual', name: 'x'.repeat(99), hidden: 'yes' },
      { id: '../t2', kind: 'visual', name: 'a' },
      { id: 't9', kind: 'shell', name: 'a' },
      null,
    ],
    base: { video: { muted: 1, run: true }, shell: { muted: true } },
    clips: [{ id: 'c1', src: 'a', in: 0, out: 2 }],
    over: [
      { id: 'o1', type: 'blur', clip: 'c1', dur: 1, track: '../x', amount: '4;x', width: '1:2', x: '0,movie=/y' },
      { id: 'o2', type: 'shell', dur: 1 },
      { id: 'o3', type: 'constructor', dur: 1 },
    ],
  });
  assert.deepEqual(h, {
    version: 1,
    format: 'wide',
    clips: [{ id: 'c1', src: 'a', in: 0, out: 2 }],
    over: [{ id: 'o1', type: 'blur', clip: 'c1', dur: 1, track: 't1' }],
    tracks: [
      { id: 't1', kind: 'visual', name: 'Track' },
      { id: 'main', kind: 'visual', name: 'Video' },
    ],
    base: {},
  });
  const r = await call('/api/import', { cookie: ben, raw: zip([SCRIPT, SCENES]) }),
    f = `${s.dir}/videos/@ben/${r.x.name}/project.json`;
  fs.writeFileSync(f, JSON.stringify({ music: { file: '../../secret/audio/01/private.wav', level: '0dB,amovie=x' } }));
  const L = (await call('/api/projects/' + r.x.name, { cookie: ben })).x;
  assert.equal(L.music?.file, undefined);
  assert.ok([undefined, -14].includes(L.music?.level));
});
test('files of other users stay closed for the admin too', async () => {
  await ok(admin, 'projects.create', { name: 'mine' });
  await ok(ben, 'projects.create', { name: 'private' });
  for (const u of [
    '/videos/mine/..%2F@ben/private/SCRIPT.md',
    '/videos/mine/%2e%2e/@ben/private/SCRIPT.md',
    '/videos/@ben/private/SCRIPT.md',
  ])
    assert.notEqual((await call(u, { cookie: admin })).status, 200, u);
  assert.equal((await call('/videos/mine/SCRIPT.md', { cookie: admin })).status, 200);
});
test('the command line checks the same rights', async () => {
  const env = { STUDIO_USER: 'ben' };
  let r = await s.cli(['settings', 'set', 'limits.amount', '99999'], { env });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /admin/);
  r = await s.cli(['components', 'remove', 'vosk'], { env });
  assert.match(r.err, /admin/);
  r = await s.cli(['settings', 'set', 'look.mode', 'dark'], { env });
  assert.equal(r.code, 0, r.err);
  r = await s.cli(['settings', 'set', 'limits.amount', '5']);
  assert.equal(r.code, 0, r.err);
  await s.cli(['settings', 'set', 'limits.amount', '']);
  await ok(ben, 'projects.create', { name: 'say', options: { voice: 'openrouter' } });
  r = await s.cli(['speak', 'say', '--yes'], { env });
  assert.match(r.err, /right to use paid services/);
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:d=1', '-f', 'lavfi', '-i', 'sine=d=1', '-shortest', s.dir + '/a.mp4');
  await ok(ben, 'settings.set', { name: 'listen.provider', value: 'openrouter' });
  await ok(ben, 'projects.create', { name: 'film', kind: 'footage' });
  fs.copyFileSync(s.dir + '/a.mp4', s.dir + '/videos/@ben/film/assets/a.mp4');
  r = await s.cli(['media', 'film', 'add', 'assets/a.mp4'], { env });
  assert.equal(r.code, 0, r.err);
  assert.equal((await call('/api/projects/film/render', { cookie: ben, body: { cmd: 'transcribe' } })).status, 403);
  r = await s.cli(['transcribe', 'film', '--yes'], { env });
  assert.match(r.err, /right to use paid services/);
});
test('spending: unknown prices, own keys, and several assistants at once', async () => {
  const cara = await user('cara', { limit: { amount: 0, period: 'month' } });
  await ok(cara, 'projects.create', { name: 'tune' });
  let r = await act(cara, 'music.compose', { project: 'tune', prompt: 'calm piano', confirm: true });
  assert.notEqual(r.status, 200);
  assert.match(r.t, /already used/);
  await ok(admin, 'users.change', { id: 'cara', limit: { amount: 5, period: 'month' } });
  r = await act(cara, 'music.compose', { project: 'tune', prompt: 'calm piano', confirm: true });
  assert.match(r.t, /not known/);
  await ok(admin, 'users.change', { id: 'cara', limit: null });
  await ok(admin, 'settings.set', { name: 'limits.amount', value: 0 });
  r = await act(cara, 'image.generate', { project: 'tune', prompt: 'a small lake' });
  assert.match(r.t, /limit/);
  await ok(cara, 'keys.set', { name: 'openrouter', key: 'cara-own-key-123456' });
  r = await ok(cara, 'image.generate', { project: 'tune', prompt: 'a small lake', confirm: true });
  let j;
  for (
    let i = 0;
    i < 100 &&
    ((j = (await ok(cara, 'jobs.list')).jobs.find(j => j.cmd === 'image')),
    !j || ['waiting', 'running'].includes(j.state));
    i++
  )
    await sleep(200);
  assert.equal(j.state, 'done', j.error);
  await ok(admin, 'settings.set', { name: 'limits.amount', value: null });
  const Spend = await import('../engine/spend.mjs'),
    C = await import('../engine/config.mjs');
  C.set('limits.amount', 1);
  const b = await Promise.all([1, 2, 3].map(k => Spend.begin('p' + k)));
  assert.equal(b.filter(x => x.id).length, 1);
  assert.match(b.find(x => x.error).error, /Another assistant/);
  const one = b.find(x => x.id);
  assert.equal(Spend.over(one.id, 0.5), false);
  assert.equal(Spend.over(one.id, 1.1), true);
  await Spend.settle(one.id, 0.4, { hold: 0 });
  assert.ok(Math.abs((await Spend.begin('q')).usd - 0.6) < 1e-6);
  C.set('limits.amount', null);
});
test('disabling a user ends their terminal and work at once', async () => {
  await ok(admin, 'users.create', { login: 'dan', password: P, rights: { terminal: true } });
  const dan = (await call('/api/signin', { body: { login: 'dan', password: P } })).cookie;
  await ok(dan, 'projects.create', { name: 'v' });
  const w = new WebSocket(s.url.replace('http', 'ws') + '/term?project=v&kind=shell', {
    headers: { origin: s.url, cookie: dan },
  });
  const closed = new Promise(r => w.on('close', r));
  await new Promise((r, no) => {
    w.on('open', r);
    w.on('error', no);
  });
  w.send('null');
  w.send('[]');
  w.send(JSON.stringify({ d: 'echo still-here\r' }));
  await sleep(400);
  assert.equal((await call('/api/me')).status, 200);
  await ok(admin, 'users.change', { id: 'dan', disabled: true });
  assert.ok(await Promise.race([closed.then(() => true), sleep(3000).then(() => false)]));
});
test('strange requests do not stop the studio, and guessing passwords in parallel is slowed down', async () => {
  const u = new URL(s.url);
  await new Promise(r => {
    const c = net.connect(+u.port, '127.0.0.1', () =>
      c.write(`GET // HTTP/1.1\r\nHost: ${u.host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`),
    );
    c.on('close', r);
    c.on('error', r);
    setTimeout(() => {
      c.destroy();
      r();
    }, 1500);
  });
  assert.equal((await call('/api/me')).status, 200);
  const l = await Promise.all(
    Array.from({ length: 30 }, () =>
      call('/api/signin', {
        body: { login: 'boss', password: 'wrong wrong wrong' },
        headers: { 'x-forwarded-for': '10.1.1.1' },
      }),
    ),
  );
  assert.ok(l.filter(r => r.status === 429).length >= 24);
  assert.equal(
    (await call('/api/signin', { body: { login: 'ben', password: P }, headers: { 'x-forwarded-for': '10.1.1.2' } }))
      .status,
    200,
  );
});
test('scenes of a user reach nothing on the network, also not through windows or sockets', async () => {
  const hits = [],
    h = http.createServer((q, r) => {
      hits.push(q.url);
      r.end('x');
    });
  h.on('upgrade', (q, k) => {
    hits.push('ws');
    k.destroy();
  });
  await new Promise(r => h.listen(0, '127.0.0.1', r));
  const a = `127.0.0.1:${h.address().port}`;
  try {
    fs.writeFileSync(
      s.dir + '/videos/@ben/private/scenes.js',
      `for(const f of [()=>fetch('http://${a}/fetch'),()=>window.open('http://${a}/popup'),()=>new WebSocket('ws://${a}/ws'),()=>{new Image().src='http://${a}/img'}])try{f()?.catch?.(()=>{})}catch{}\n` +
        fs.readFileSync(s.dir + '/videos/@ben/private/scenes.js', 'utf8'),
    );
    const r = await s.cli(['review', 'private'], { env: { STUDIO_USER: 'ben' } });
    assert.match(r.out, /problems|look at/, r.err);
    assert.deepEqual(hits, []);
    // The same scene of the owner of this computer may load things, which shows that the check above can fail
    fs.copyFileSync(s.dir + '/videos/@ben/private/scenes.js', s.dir + '/videos/mine/scenes.js');
    await s.cli(['review', 'mine']);
    assert.ok(hits.includes('/img'), String(hits));
  } finally {
    h.close();
  }
});
test('the conversation goes with its project', async () => {
  await ok(admin, 'projects.create', { name: 'old' });
  const d = s.dir + '/data/chats';
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(
    d + '/old.json',
    JSON.stringify({
      messages: [
        { id: 'aq', role: 'user', text: 'remember me', at: 1 },
        { id: 'a', role: 'assistant', state: 'done', text: 'yes', steps: [], at: 1 },
      ],
      sessions: { claude: '1' },
    }),
  );
  const { id } = await ok(admin, 'projects.trash', { project: 'old' });
  await ok(admin, 'projects.create', { name: 'old' });
  assert.equal((await ok(admin, 'assistant.history', { project: 'old' })).messages.length, 0);
  await ok(admin, 'projects.rename', { project: 'old', name: 'other' });
  // Its folder has been taken since then, so it gets another one, where the assistant cannot go on with its session
  const back = await ok(admin, 'trash.restore', { id });
  assert.deepEqual([back.project, back.title], ['old-2', 'old']);
  await ok(admin, 'projects.rename', { project: 'old-2', name: 'newer' });
  assert.equal((await ok(admin, 'assistant.history', { project: 'newer' })).messages[0].text, 'remember me');
  assert.deepEqual(JSON.parse(fs.readFileSync(d + '/old-2.json')).sessions, {});
});
