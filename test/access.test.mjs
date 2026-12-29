// With the admin panel on: nobody reaches what is not theirs, over the page, the API, MCP or files.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser } from './helpers.mjs';
import { WebSocket } from 'ws';
const s = await studio({ env: { ADMIN_PANEL: 'on', ALLOWED_HOSTS: 'studio.example' }, start: false });
after(() => s.close());
await s.cli(['new', 'mine']);
await s.launch();
const call = async (
    u,
    { cookie = '', token, body, method = body === undefined ? 'GET' : 'POST', headers = {} } = {},
  ) => {
    const r = await fetch(s.url + u, {
        method,
        redirect: 'manual',
        headers: {
          origin: s.url,
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      }),
      t = await r.text();
    let x = {};
    try {
      x = JSON.parse(t);
    } catch {}
    return {
      status: r.status,
      x,
      t,
      cookie: (r.headers.get('set-cookie') || '').split(';')[0],
      set: r.headers.get('set-cookie') || '',
    };
  },
  doit = (who, a, x = {}) => call('/api/do/' + a, { cookie: who, body: x });
const P1 = 'correct horse battery',
  P2 = 'another long password';
let admin, anna;
test('the first admin needs the code from the server, and gets the existing videos', async () => {
  assert.equal((await call('/api/me')).x.setup, true);
  assert.equal((await call('/api/projects')).status, 401);
  assert.equal((await call('/api/setup', { body: { code: 'AAAA-AAAA', login: 'boss', password: P1 } })).status, 400);
  const code = /The code is: (\S+)/.exec(s.log())[1];
  assert.equal((await call('/api/setup', { body: { code, login: 'boss', password: 'short' } })).status, 400);
  const r = await call('/api/setup', { body: { code, login: 'boss', password: P1 } });
  assert.equal(r.status, 200, r.t);
  assert.match(r.set, /HttpOnly/);
  assert.match(r.set, /SameSite=Strict/);
  admin = r.cookie;
  assert.equal((await call('/api/setup', { body: { code, login: 'evil', password: P1 } })).status, 400);
  assert.deepEqual(
    (await call('/api/projects', { cookie: admin })).x.projects.map(p => p.name),
    ['mine'],
  );
  assert.ok(!fs.readFileSync(s.dir + '/data/users.json', 'utf8').includes(P1));
  assert.equal(fs.statSync(s.dir + '/data/users.json').mode & 0o777, 0o600);
});
test('a user has own videos and no others', async () => {
  const c = await doit(admin, 'users.create', { login: 'anna', password: P2 });
  assert.equal(c.status, 200, c.t);
  assert.ok(!c.t.includes('hash'));
  const w = await call('/api/signin', { body: { login: 'anna', password: P2 } });
  anna = w.cookie;
  assert.equal(w.status, 200);
  assert.deepEqual((await call('/api/projects', { cookie: anna })).x.projects, []);
  for (const u of [
    '/api/projects/mine',
    '/api/projects/@anna',
    '/api/projects/..%2Fmine',
    '/videos/mine/SCRIPT.md',
    '/videos/..%2Fmine/SCRIPT.md',
    '/videos/%2e%2e/mine/SCRIPT.md',
  ])
    assert.notEqual((await call(u, { cookie: anna })).status, 200, u);
  assert.equal((await doit(anna, 'projects.create', { name: 'hers' })).status, 200);
  assert.ok(fs.existsSync(s.dir + '/videos/@anna/hers/SCRIPT.md'));
  assert.equal((await call('/api/projects/hers', { cookie: admin })).status, 404);
  assert.deepEqual(
    (await call('/api/projects', { cookie: admin })).x.projects.map(p => p.name),
    ['mine'],
  );
  assert.equal((await call('/videos/hers/SCRIPT.md', { cookie: anna })).status, 200);
  assert.equal((await call('/videos/hers/SCRIPT.md')).status, 401);
});
test('nobody copies files from the videos of another user', async () => {
  fs.mkdirSync(s.dir + '/videos/mine/assets', { recursive: true });
  fs.writeFileSync(s.dir + '/videos/mine/assets/secret.txt', 'secret');
  fs.mkdirSync(s.dir + '/videos/@anna/hers/assets', { recursive: true });
  for (const from of ['mine', '../mine', '@anna/../mine'])
    assert.notEqual(
      (await doit(anna, 'files.copy', { project: 'hers', from, file: 'assets/secret.txt' })).status,
      200,
      from,
    );
  assert.notEqual((await doit(admin, 'files.copy', { project: 'mine', from: 'hers', file: 'SCRIPT.md' })).status, 200);
  assert.deepEqual(fs.readdirSync(s.dir + '/videos/@anna/hers/assets'), []);
  fs.rmSync(s.dir + '/videos/mine/assets/secret.txt');
});
test('someone who may not spend money has no paid microphone', async () => {
  const set = (name, value) => doit(anna, 'settings.set', { name, value });
  await set('listen.provider', 'openrouter');
  const hear = async () => (await call('/api/projects/hers', { cookie: anna })).x.hear;
  await doit(admin, 'users.change', { id: 'anna', rights: { generate: true } });
  assert.equal(await hear(), 'openrouter');
  await doit(admin, 'users.change', { id: 'anna', rights: { generate: false } });
  assert.equal(await hear(), 'off');
  assert.match((await call('/api/projects/hers/hear', { cookie: anna, body: 'x' })).t, /do not have the right/);
  await set('listen.provider', 'off');
  await doit(admin, 'users.change', { id: 'anna', rights: { generate: true } });
});
test('every action refuses who may not use it', async () => {
  const { actions } = (await call('/api/actions', { cookie: admin })).x;
  assert.ok(actions.length > 70);
  let n = 0;
  const some = { text: 'x', number: 1, yes: true, list: [], object: {}, any: 'x' };
  for (const a of actions) {
    const x = {};
    for (const f of a.in) if (f.required) x[f.name] = f.type === 'choice' ? f.options[0] : some[f.type];
    const none = await doit('', a.name, x);
    assert.equal(none.status, 401, a.name + ' without signing in');
    if (a.admin || ['schedule', 'code', 'folders'].includes(a.right)) {
      const r = await doit(anna, a.name, x);
      assert.equal(r.status, 403, `${a.name}: ${r.t}`);
      n++;
    } else if (a.in.some(f => f.name === 'project' && f.required)) {
      const r = await doit(anna, a.name, { ...x, project: 'mine', confirm: true });
      assert.equal(r.status, 400, `${a.name} reached another user's video: ${r.t}`);
      n++;
    }
  }
  assert.ok(n > 50, String(n));
  for (const v of [
    ['limits.amount', 5],
    ['studio.jobs', 4],
    ['schedule.on', true],
    ['d.active', 'ldc@system'],
  ])
    assert.equal((await doit(anna, 'settings.set', { name: v[0], value: v[1] })).status, 403, v[0]);
  assert.equal((await call('/api/footage?sub=', { cookie: anna })).status, 403, 'the shared footage folder');
});
test('every route needs a sign-in', async () => {
  for (const [u, b] of [
    ['/api/projects'],
    ['/api/settings'],
    ['/api/schedule'],
    ['/api/job'],
    ['/api/actions'],
    ['/api/import', ''],
    ['/api/projects/mine'],
    ['/api/projects/mine/render', { cmd: 'final' }],
    ['/api/projects/mine/bundle/project'],
    ['/api/projects/mine/files/get?file=SCRIPT.md'],
    ['/api/settings/key', { name: 'openrouter', key: '12345678' }],
    ['/api/styles/studio/picture'],
    ['/api/speech/openrouter'],
    ['/api/footage'],
    ['/videos/mine/SCRIPT.md'],
  ])
    assert.equal((await call(u, b === undefined ? {} : { body: b })).status, 401, u);
});
test('a terminal needs its right', async () => {
  const open = cookie =>
    new Promise(r => {
      const w = new WebSocket(s.url.replace('http', 'ws') + '/term?project=mine&kind=shell', {
        headers: { origin: s.url, cookie },
      });
      w.on('open', () => {
        w.close();
        r(true);
      });
      w.on('error', () => r(false));
    });
  assert.equal(await open(''), false);
  assert.equal(await open(anna), false);
  assert.equal(await open(admin), true);
});
test('keys are shared but never shown, and spending is counted for each user', async () => {
  const k = (await call('/api/settings', { cookie: anna })).x.keys.find(k => k.name === 'openrouter');
  assert.equal(k.set && k.shared, true);
  assert.equal(k.ends, '');
  assert.equal((await doit(admin, 'users.change', { id: 'anna', limit: { amount: 0, period: 'day' } })).status, 200);
  const r = await doit(anna, 'image.generate', { project: 'hers', prompt: 'a red house', confirm: true });
  assert.equal(r.status, 400, r.t);
  assert.match(r.t, /set by the admin/);
  await doit(admin, 'users.change', { id: 'anna', rights: { generate: false } });
  assert.equal((await doit(anna, 'image.generate', { project: 'hers', prompt: 'a red house' })).status, 403);
});
test('connections have the rights of their user', async () => {
  const t = (await doit(anna, 'connections.create', { name: 'app' })).x.token;
  assert.match(t, /^vs_/);
  const rpc = (token, method, params) =>
      call('/mcp', {
        token,
        headers: { accept: 'application/json, text/event-stream', origin: s.url },
        body: { jsonrpc: '2.0', id: 1, method, params },
      }),
    tool = (name, a) => rpc(t, 'tools/call', { name, arguments: a });
  assert.equal((await rpc('', 'tools/list', {})).status, 401);
  assert.equal((await rpc('vs_' + 'a'.repeat(40), 'tools/list', {})).status, 401);
  const l = await tool('run_action', { action: 'projects.list', input: {} });
  assert.match(l.t, /hers/);
  assert.ok(!l.t.includes('mine'));
  for (const [a, i] of [
    ['users.list', {}],
    ['users.create', { login: 'eve', password: P1 }],
    ['connections.create', { name: 'x' }],
    ['projects.get', { project: 'mine' }],
    ['schedule.add', { order: { title: 'x', brief: 'y' } }],
  ]) {
    const r = await tool('run_action', { action: a, input: i });
    assert.match(r.t, /"isError":\s*true/, `${a}: ${r.t}`);
  }
  assert.equal((await call('/api/projects', { token: t })).status, 401, 'a token works for MCP only');
});
test('wrong passwords get slow; disabling signs out', async () => {
  const c = [];
  for (let i = 0; i < 7; i++)
    c.push((await call('/api/signin', { body: { login: 'anna', password: 'wrong-password-' + i } })).status);
  assert.deepEqual([c[0], c.at(-1)], [401, 429]);
  await doit(admin, 'users.change', { id: 'anna', disabled: true });
  assert.equal((await call('/api/projects', { cookie: anna })).status, 401);
  assert.equal((await doit(admin, 'users.change', { id: '', role: 'user' })).status, 400, 'the last admin stays');
});
test('other addresses and other sites', async () => {
  const http = await import('http'),
    ask = (host, origin) =>
      new Promise(r => {
        const u = new URL(s.url),
          q = http.request(
            { host: u.hostname, port: u.port, path: '/api/me', headers: { host, ...(origin ? { origin } : {}) } },
            x => {
              x.resume();
              r(x.statusCode);
            },
          );
        q.end();
      });
  assert.equal(await ask('evil.example'), 403);
  assert.equal(await ask('studio.example'), 200);
  assert.equal(
    (
      await fetch(s.url + '/api/do/projects.list', {
        method: 'POST',
        headers: { origin: 'http://evil.example', cookie: admin },
        body: '{}',
      })
    ).status,
    403,
  );
});
test('deleting a user can hand the videos over', async () => {
  const ask = await doit(admin, 'users.delete', { id: 'anna', projects: 'give' });
  assert.equal(ask.x.confirm, true);
  assert.equal((await doit(admin, 'users.delete', { id: 'anna', projects: 'give', confirm: true })).status, 200);
  assert.ok(fs.existsSync(s.video('hers') + '/SCRIPT.md'));
  assert.ok((await doit(admin, 'users.activity')).x.activity.some(a => /Deleted a user/.test(a.what)));
});
test('the pages for signing in and for users', async () => {
  const { p, errors, close } = await browser(s.url + '/');
  try {
    await p.waitForSelector('#gate form');
    await p.shot('gate');
    await p.fill('#gate input >> nth=0', 'boss');
    await p.fill('#gate input >> nth=1', P1);
    await p.click('#gate button');
    await p.waitForSelector('#cards >> text=mine');
    await p.click('[data-page=users]');
    await p.click('text=New user');
    await p.fill('dialog[open] input >> nth=0', 'ben');
    await p.fill('dialog[open] input[type=password]', P2);
    await p.shot('user-form');
    await p.click('text="Create user"');
    await p.waitForSelector('[data-user=ben]');
    await p.shot('users');
    assert.deepEqual(errors, []);
    await p.click('[aria-label^="Signed in as"]');
    await p.click('text="Sign out"');
    await p.waitForSelector('#gate form');
    await p.fill('#gate input >> nth=0', 'ben');
    await p.fill('#gate input >> nth=1', P2);
    await p.click('#gate button');
    await p.waitForSelector('text=No videos yet');
    assert.equal(await p.isVisible('[data-page=users]'), false);
  } finally {
    await close();
  }
});
