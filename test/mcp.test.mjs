// Another AI drives the studio over MCP, and the studio's own assistant (the real OpenCode against a stand-in model) does the work
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ff, ready, tool as find, ROOT } from './helpers.mjs';
const s = await studio({ start: false }),
  bin = find('opencode');
if (bin) {
  fs.mkdirSync(s.dir + '/bin');
  fs.symlinkSync(fs.realpathSync(bin), s.dir + '/bin/opencode');
  s.env.PATH = s.dir + '/bin:' + s.env.PATH;
}
s.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.HOME + '/.cache/ms-playwright';
s.env.HOME = s.dir;
for (const k of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete s.env[k];
fs.writeFileSync(
  s.dir + '/data/settings.json',
  JSON.stringify({ 'assistant.tool': 'opencode', 'assistant.model': 'acme/think' }),
);
await s.launch();
after(() => s.close());
const skip = !bin && 'opencode is not installed';
const token = (await s.api('do/connections.create', { name: 'test' })).token;
let id = 0;
const rpc = async (method, params = {}, t = token) => {
  const r = await fetch(s.url + '/mcp', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + t,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    }),
    x = await r.text(),
    d = x
      .split('\n')
      .filter(l => l.startsWith('data:'))
      .at(-1);
  return JSON.parse(d ? d.slice(5) : x);
};
const use = async (name, a = {}) => {
  const r = (await rpc('tools/call', { name, arguments: a })).result,
    t = r.content
      .filter(c => c.type === 'text')
      .map(c => c.text)
      .join('\n');
  let x;
  try {
    x = JSON.parse(t);
  } catch {
    x = { text: t };
  }
  return {
    ...(typeof x === 'object' && !Array.isArray(x) ? x : { value: x }),
    bad: !!r.isError,
    raw: t,
    pictures: r.content.filter(c => c.type === 'image'),
  };
};
const ok = async (...a) => {
  const r = await use(...a);
  assert.equal(r.bad, false, a[0] + ': ' + r.raw);
  return r;
};
test('it introduces itself and offers every action', async () => {
  const i = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 't', version: '1' },
  });
  assert.match(i.result.instructions, /video studio/);
  const l = (await rpc('tools/list')).result.tools;
  assert.ok(l.length >= 28, String(l.length));
  for (const t of l) assert.ok(t.description.length > 20, t.name);
  const web = (await s.api('actions')).actions.map(a => a.name),
    cli = (await s.cli(['do'])).out,
    mcp = (await ok('list_actions')).raw;
  for (const a of web) {
    assert.ok(cli.includes('\n' + a) || cli.startsWith(a), a + ' is missing in the command line');
    assert.ok(mcp.includes(a + ' {'), a + ' is missing in MCP');
  }
  assert.ok(web.length > 70);
});
test('create, add material, edit, make and fetch a video', async () => {
  assert.equal(
    (await ok('create_project', { name: 'trip', kind: 'footage', options: { size: 720, fps: 24 } })).bad,
    false,
  );
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', s.dir + '/w.mp4');
  const u = await ok('upload_file', { project: 'trip', name: 'walk.mp4' }),
    send = () => fetch(u.link, { method: 'PUT', body: fs.readFileSync(s.dir + '/w.mp4') }),
    r1 = await send();
  assert.equal(r1.status, 200);
  assert.equal((await ok('jobs', { id: (await r1.json()).job.id })).state, 'done');
  assert.notEqual((await send()).status, 200, 'the link works once');
  await ok('edit_timeline', {
    project: 'trip',
    operations: [
      { op: 'add', src: 'walk' },
      { op: 'title', text: 'Hello', time: 0 },
    ],
  });
  const pic = await ok('timeline_pictures', { project: 'trip', seconds: [0.5] });
  assert.equal(pic.pictures.length, 1);
  assert.equal(Buffer.from(pic.pictures[0].data, 'base64')[0], 0xff);
  const j = await ok('make_video', { project: 'trip' }),
    d = await ok('jobs', { id: j.job?.id || j.id || j.job });
  assert.equal(d.state, 'done', d.raw);
  const f = await ok('download_file', { project: 'trip', file: 'output/final.mp4' }),
    r = await fetch(f.link);
  assert.equal(r.status, 200);
  assert.ok((await r.arrayBuffer()).byteLength > 5000);
  assert.ok((await use('download_file', { project: 'trip', file: '../../data/keys.json' })).bad);
});
test('money and deleting need a yes', async () => {
  const a = await ok('generate_image', { project: 'trip', prompt: 'a red house' });
  assert.equal(a.confirm, true);
  assert.match(a.raw, /\$/);
  assert.ok(!s.mock.log.some(x => x.p === '/or/images' && x.x));
  assert.equal((await ok('run_action', { action: 'projects.trash', input: { project: 'trip' } })).bad, false);
  const t = (await ok('run_action', { action: 'trash.list' })).items;
  assert.equal((await ok('run_action', { action: 'trash.delete', input: { id: t[0].id } })).confirm, true);
  await ok('run_action', { action: 'trash.restore', input: { id: t[0].id } });
  const b = await ok('generate_image', { project: 'trip', prompt: 'a red house', confirm: true });
  assert.ok(b.file || b.job, b.raw);
});
test('a voice is chosen when none is named, with its price', async () => {
  await ok('create_project', { name: 'say', options: { voice: 'openrouter' } });
  const v = await ok('run_action', { action: 'voice.options', input: { service: 'openrouter' } });
  assert.ok(v.models[0].usdPer1000Characters > 0);
  assert.ok(v.raw.length < 20000);
  const r = await ok('run_action', { action: 'voice.generate', input: { project: 'say' } });
  assert.equal(r.confirm, true);
  assert.match(r.raw, /\$0\.\d|less than/);
  assert.ok((await ok('get_project', { project: 'say' })).options['voice.model']);
});
test('plan a video for later, and settings without keys', async () => {
  await ok('change_setting', { name: 'schedule.on', value: true });
  const r = await ok('schedule_video', {
    order: {
      title: 'Tips',
      brief: 'A tip about D',
      when: { type: 'weekly', day: 1, time: '09:00' },
      options: { style: 'stickman', size: 720 },
    },
  });
  assert.match(r.raw, /stickman/);
  assert.ok(!(await ok('get_settings')).raw.includes('router-secret'));
});
test('the assistant works, asks, and gets an answer', { skip }, async () => {
  await ok('create_project', { name: 'talk', options: { style: 'stickman' } });
  const V = `node ${ROOT}/video.mjs`;
  s.mock.on.steps = [
    { tool: 'shell', args: { command: V + ' times talk', description: 'x' } },
    { text: 'The script is ready. Should Sam be happy at the end?' },
  ];
  await ok('ask_assistant', { project: 'talk', text: 'Write a short script about Sam' });
  let r;
  for (let i = 0; i < 60; i++) {
    r = await ok('task_status', { project: 'talk' });
    if (r.finished) break;
    await new Promise(r => setTimeout(r, 500));
  }
  assert.equal(r.state, 'asked', r.raw);
  assert.match(r.raw, /happy at the end/);
  assert.ok(r.steps.length >= 1);
  const q = s.mock.log
    .filter(x => x.p === '/or/chat/completions')
    .map(x => JSON.stringify(x.x))
    .join();
  assert.match(q, /A stickman lives through the story/, 'the style rules reach the assistant');
  s.mock.on.steps = [{ text: 'Done. Sam is happy.' }];
  const { p, errors, close } = await browser(s.url + '/#/talk', { side: true });
  try {
    await ready(p);
    if (!(await p.isVisible('#say textarea'))) {
      if (!(await p.isVisible('[data-kind=chat]'))) await p.click('#toggleterm');
      await p.click('[data-kind=chat]');
    }
    await p.waitForSelector('#talk >> text=Should Sam be happy');
    await p.fill('#say textarea', 'Yes, please');
    await p.press('#say textarea', 'Enter');
    await p.waitForSelector('#talk >> text=Sam is happy.');
    await p.shot('chat');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
