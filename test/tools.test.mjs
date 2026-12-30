// MCP tools of the user: adding and testing them, who may do it, and what reaches Claude Code and OpenCode
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import http from 'http';
import { studio, browser, ROOT } from './helpers.mjs';
import * as T from '../engine/tools.mjs';
const s = await studio(),
  got = [];
// One at a web address, which wants a key
const web = http
  .createServer((req, res) => {
    got.push(req.headers.authorization);
    if (req.headers.authorization !== 'Bearer secret-web-1') return res.writeHead(401).end();
    return toNodeHandler(
      createMcpHandler(() => {
        const m = new McpServer({ name: 'w', version: '1.0.0' });
        m.registerTool('forecast', { description: 'The weather' }, async () => ({
          content: [{ type: 'text', text: 'sun' }],
        }));
        return m;
      }),
    )(req, res);
  })
  .listen(0, '127.0.0.1');
await new Promise(r => web.once('listening', r));
const url = `http://127.0.0.1:${/** @type {any} */ (web.address()).port}/mcp`;
// And a program
fs.writeFileSync(
  s.dir + '/my tool.mjs',
  `import { McpServer } from '${ROOT}/node_modules/@modelcontextprotocol/server/dist/index.mjs';
import { StdioServerTransport } from '${ROOT}/node_modules/@modelcontextprotocol/server/dist/stdio.mjs';
if (process.env.MY_KEY !== 'secret-prog-1') { console.error('wrong key ' + process.env.MY_KEY); process.exit(1); }
const m = new McpServer({ name: 'p', version: '1.0.0' });
m.registerTool('env', { description: 'What it sees' }, async () => ({ content: [{ type: 'text', text: JSON.stringify(process.env) }] }));
await m.connect(new StdioServerTransport());
`,
);
after(async () => {
  web.close();
  await s.close();
});
const D = (a, x = {}) => s.api('do/' + a, x),
  prog = `${process.execPath} "${s.dir}/my tool.mjs"`;

test('what is entered is read correctly', () => {
  assert.deepEqual(T.words(`uvx  a "b c" 'd "e' f\\ g "" --x="1 2"`), [
    'uvx',
    'a',
    'b c',
    'd "e',
    'f g',
    '',
    '--x=1 2',
  ]);
  assert.throws(() => T.words('a "b'), /not closed/);
  const [a, b] = T.fromJson(
    '{"mcpServers":{"A b":{"command":"npx","args":["-y","x"],"env":{"K":"v"}},"c":{"type":"sse","url":"https://x.y","headers":{"H":"1"}}}}',
  );
  assert.deepEqual(a, { name: 'A b', command: ['npx', '-y', 'x'], keys: { K: 'v' } });
  assert.deepEqual(b, { name: 'c', address: 'https://x.y', stream: 'sse', keys: { H: '1' } });
  for (const t of ['{', '{"command":"x"}', '[]', '{"mcpServers":{}}', '{"mcpServers":{"a":3}}'])
    assert.throws(() => T.fromJson(t));
});
test('adding tests at once; keys are kept privately and never shown', async () => {
  const bad = await D('tools.add', { name: 'My tool', command: prog, keys: { MY_KEY: 'wrong-key-9' } });
  assert.equal(bad.tools[0].on, false);
  assert.match(bad.tools[0].problem, /did not start: wrong key \[key\]/);
  assert.match((await D('tools.set', { tool: 'my-tool', on: true })).error, /Test this tool first/);
  const r = await D('tools.write', { tool: 'my-tool', keys: { MY_KEY: 'secret-prog-1' } });
  assert.equal(r.problem, undefined);
  assert.deepEqual(r.can, [{ name: 'env', about: 'What it sees' }]);
  assert.equal((await D('tools.set', { tool: 'my-tool', on: true })).on, true);
  // An empty key keeps the old one
  assert.equal((await D('tools.write', { tool: 'my-tool', name: 'Mine', keys: { MY_KEY: '' } })).on, true);
  const w = await D('tools.add', {
    json: { mcpServers: { Weather: { url, headers: { Authorization: 'Bearer secret-web-1' } } } },
  });
  const w2 = w.tools
    ? w
    : await D('tools.add', {
        json: JSON.stringify({ mcpServers: { Weather: { url, headers: { Authorization: 'Bearer secret-web-1' } } } }),
      });
  assert.equal(w2.tools[0].on, true);
  assert.equal(w2.tools[0].can[0].name, 'forecast');
  assert.ok(got.includes('Bearer secret-web-1'));
  assert.match(
    (await D('tools.add', { name: 'x', address: url, keys: { Authorization: 'no' } })).tools[0].problem,
    /refused/,
  );
  await D('tools.remove', { tool: 'x', confirm: true });
  assert.match(
    (await D('tools.add', { name: 'none', command: 'no-such-program-9' })).tools[0].problem,
    /was not found/,
  );
  await D('tools.remove', { tool: 'none', confirm: true });
  const l = JSON.stringify(await D('tools.list'));
  assert.doesNotMatch(l, /secret-/);
  assert.match(l, /MY_KEY/);
  assert.equal(fs.statSync(s.dir + '/data/tools.json').mode & 0o777, 0o600);
});
test('wrong or dangerous entries are refused', async () => {
  for (const [x, say] of [
    [{ name: 'a' }, /either a command or a web address/],
    [{ name: 'a', command: 'x', address: 'https://x.y' }, /either/],
    [{ name: 'a', address: 'ftp://x' }, /begins with https/],
    [{ name: 'a', address: 'https://u:p@x.y' }, /no password/],
    [{ name: 'a', address: 'http://x.y/', keys: { A: 'b' } }, /only to addresses that begin with https/],
    [{ name: 'a', address: 'https://x.y/?k=${ANTHROPIC_API_KEY}' }, /placeholder/],
    [{ name: 'a', address: 'https://x.y', keys: { A: '{env:OPENROUTER_API_KEY}' } }, /placeholder/],
    [{ name: 'a', command: 'x', keys: { 'A B': 'c' } }, /cannot be the name/],
    [{ name: '', command: 'x' }, /name/],
  ])
    assert.match((await D('tools.add', x)).error, say);
  assert.equal((await D('tools.list')).tools.length, 2);
});
test('only a person can change tools; the AI can list them', async () => {
  const ai = (a, x) => s.cli(['do', a, JSON.stringify(x), '--yes'], { env: { STUDIO_AI: '1' } });
  for (const [a, x] of [
    ['tools.add', { name: 'x', command: 'x' }],
    ['tools.write', { tool: 'my-tool', command: 'x' }],
    ['tools.set', { tool: 'my-tool', jobs: true }],
    ['tools.test', { tool: 'my-tool' }],
    ['tools.remove', { tool: 'my-tool', confirm: true }],
  ]) {
    const r = await ai(a, x);
    assert.equal(r.code, 1, a);
    assert.match(r.err, /Only a person/, a);
  }
  assert.equal((await ai('tools.list', {})).code, 0);
});
test('both assistants get what is on, jobs only what is meant for them, and planning nothing', async () => {
  const code = `
    import * as A from '${ROOT}/engine/assistants.mjs';
    const a = A.ASSISTANTS, base = { prompt: 'x', usd: null, web: false, model: 'x/y' };
    const o = {};
    for (const [k, may, mode] of [['chat','video','chat'],['job','video',true],['plan','plan','chat'],['review','review',true]]) {
      const c = a.claude.run('one', { ...base, model: '', may, mode }), i = c.args.indexOf('--mcp-config');
      o[k] = {
        file: i > 0 ? JSON.parse((await import('fs')).readFileSync(c.args[i + 1], 'utf8')) : null,
        mode: i > 0 ? (await import('fs')).statSync(c.args[i + 1]).mode & 0o777 : 0,
        allowed: c.args.filter(x => x.startsWith('mcp__')), strict: c.args.includes('--strict-mcp-config'), args: c.args.join(' '),
        open: JSON.parse(a.opencode.run('one', { ...base, may, mode }).env.OPENCODE_CONFIG_CONTENT),
      };
    }
    console.log(JSON.stringify(o));`;
  await s.cli(['new', 'one']);
  await D('keys.set', { name: 'openrouter', key: 'sk-or-test-123456' });
  fs.writeFileSync(s.dir + '/ask.mjs', code);
  const { execFileSync } = await import('child_process'),
    look = () => JSON.parse(String(execFileSync(process.execPath, [s.dir + '/ask.mjs'], { env: s.env, cwd: ROOT })));
  let o = look();
  assert.deepEqual(Object.keys(o.chat.file.mcpServers).sort(), ['my-tool', 'weather']);
  assert.equal(o.chat.mode, 0o600);
  assert.deepEqual(o.chat.allowed.sort(), ['mcp__my-tool', 'mcp__weather']);
  assert.doesNotMatch(o.chat.args, /secret-/, 'no key in the list of programs');
  assert.doesNotMatch(JSON.stringify(o.chat.file.mcpServers['my-tool']), /secret-/);
  assert.deepEqual(Object.keys(o.chat.open.mcp.servers).sort(), ['my-tool', 'weather']);
  assert.ok(o.chat.open.permissions.some(p => p.action === 'my-tool_*' && p.effect === 'allow'));
  for (const k of ['job', 'plan', 'review']) {
    assert.equal(o[k].file, null, k);
    assert.deepEqual(o[k].allowed, [], k);
    assert.equal(o[k].open.mcp, undefined, k);
    assert.ok(o[k].strict);
  }
  await D('tools.set', { tool: 'weather', jobs: true });
  o = look();
  assert.deepEqual(Object.keys(o.job.file.mcpServers), ['weather']);
  assert.match(o.job.args, /"Weather"/);
  assert.doesNotMatch(o.job.args, /"Mine"/);
  await D('tools.set', { tool: 'weather', on: false });
  assert.equal(look().job.file, null);
  assert.ok(
    !fs.readdirSync(s.dir + '/data/assistant').some(f => f.endsWith('.job.mcp.json')),
    'no old file with keys stays',
  );
});
test('the real OpenCode finds a tool and uses it', async () => {
  await D('settings.set', { name: 'assistant.tool', value: 'opencode' });
  await D('settings.set', { name: 'assistant.model', value: 'x/y' });
  s.mock.on.steps = [
    { wait: 4000, tool: 'glob', args: { pattern: '*' } },
    { tool: 'my-tool_env', args: {} },
    { text: 'I have used it.' },
  ];
  const a = await D('assistant.ask', { project: 'one', text: 'Use it.' }),
    r = await D('assistant.status', { project: 'one', id: a.id, wait: 60 });
  assert.equal(r.state, 'done', JSON.stringify(r));
  const sent = s.mock.log.filter(x => x.p === '/or/chat/completions' && x.x.tools?.length);
  assert.ok(
    sent[1].x.tools.some(t => t.function.name === 'my-tool_env'),
    sent[1].x.tools.map(t => t.function.name).join(' '),
  );
  assert.match(JSON.stringify(sent[0].x.messages), /connected while you begin/);
  assert.match(JSON.stringify(sent.at(-1).x.messages), /secret-prog-1/, 'the answer of the tool came back');
  assert.deepEqual([r.steps[1].tool, r.steps[1].about], ['Mine', 'env']);
});
test('a program sees its own key, and none of the studio', async () => {
  const { Client } = await import('@modelcontextprotocol/client'),
    { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio'),
    c = new Client({ name: 't', version: '1' });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [ROOT + '/engine/tool.mjs', 'my-tool'],
      env: { ...s.env, OPENROUTER_API_KEY: 'sk-or-1', ANTHROPIC_API_KEY: 'sk-ant-1', STUDIO_AI: '1' },
    }),
  );
  const r = await c.callTool({ name: 'env', arguments: {} }),
    e = JSON.parse(/** @type {any} */ (r).content[0].text);
  await c.close();
  assert.equal(e.MY_KEY, 'secret-prog-1');
  assert.ok(e.PATH && e.HOME);
  assert.deepEqual(
    Object.keys(e).filter(k => /API_KEY|STUDIO|DATA_DIR/.test(k)),
    [],
  );
});
test('one that did not answer at first is on as soon as it does, unless it was switched off', async () => {
  const f = s.dir + '/late.mjs',
    good = fs.readFileSync(s.dir + '/my tool.mjs', 'utf8'),
    of = async () => (await D('tools.list')).tools.find(t => t.id === 'late'),
    test = () => D('tools.test', { tool: 'late' });
  fs.writeFileSync(f, 'process.exit(1)');
  const keys = { MY_KEY: 'secret-prog-1' };
  await D('tools.add', { name: 'Late', command: `${process.execPath} ${f}`, keys });
  assert.equal((await of()).on, false);
  assert.ok((await of()).problem);
  fs.writeFileSync(f, good);
  await test();
  assert.equal((await of()).on, true);
  assert.equal((await of()).was, undefined);
  // Two changes that fail, then one that works
  await D('tools.write', { tool: 'late', keys: { MY_KEY: 'no' } });
  await D('tools.write', { tool: 'late', keys: { MY_KEY: 'still no' } });
  assert.equal((await of()).on, false);
  assert.equal((await of()).was, undefined);
  await D('tools.write', { tool: 'late', keys });
  assert.equal((await of()).on, true);
  await D('tools.set', { tool: 'late', on: false });
  await test();
  assert.equal((await of()).on, false);
  await D('tools.write', { tool: 'late', name: 'Later' });
  assert.equal((await of()).on, false);
  await D('tools.remove', { tool: 'late', confirm: true });
});
test('the page asks before what was typed is lost', async () => {
  const { p, errors, close } = await browser(s.url + '/#mcp');
  try {
    await p.click('text=Add a tool');
    await p.waitForSelector('.mcpform');
    // Nothing typed: no question
    await p.click('.mcpform >> text=Cancel');
    await p.waitForSelector('[data-tool=blender]');
    await p.click('text=Add a tool');
    await p.fill('.mcpform input >> nth=0', 'Third');
    await p.click('#nav [data-page=styles]');
    await p.click('dialog[open] >> text=Stay');
    assert.equal(await p.inputValue('.mcpform input >> nth=0'), 'Third');
    // Saving that is not possible stays here
    await p.click('#nav [data-page=styles]');
    await p.click('dialog[open] button.primary');
    await p.waitForFunction(() => document.querySelector('.mcpform [role=alert]').textContent);
    assert.equal(await p.inputValue('.mcpform input >> nth=0'), 'Third');
    await p.fill('.mcpform input >> nth=1', prog);
    await p.fill('.mcpform textarea', 'MY_KEY=secret-prog-1');
    await p.click('#nav [data-page=styles]');
    await p.click('dialog[open] button.primary');
    await p.waitForSelector('.stylecards');
    assert.equal((await D('tools.list')).tools.find(t => t.id === 'third').on, true);
    await p.goto(s.url + '/#mcp/third/edit');
    await p.fill('.mcpform input >> nth=0', 'Fourth');
    await p.click('#nav [data-page=styles]');
    await p.click('dialog[open] >> text=Leave without saving');
    await p.waitForSelector('.stylecards');
    assert.equal((await D('tools.list')).tools.find(t => t.id === 'third').name, 'Third');
    await D('tools.remove', { tool: 'third', confirm: true });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('the page: add, look, switch, edit, remove', async () => {
  const { p, errors, close } = await browser(s.url + '/#mcp');
  try {
    await p.click('text=Add a tool');
    await p.fill('.mcpform input >> nth=0', 'Second');
    await p.fill('.mcpform input >> nth=1', prog);
    await p.fill('.mcpform textarea', 'MY_KEY=secret-prog-1');
    await p.click('text=Add and test');
    await p.waitForSelector('h1 >> text=Second');
    await p.waitForSelector('.mcpcan >> text=What it sees');
    assert.equal(await p.isChecked('.mcpswitch input >> nth=0'), true);
    assert.equal(await p.isChecked('.mcpswitch input >> nth=1'), false);
    assert.doesNotMatch(await p.content(), /secret-/);
    await p.click('text=Also in jobs, where nobody watches');
    for (let i = 0; i < 40 && !(await D('tools.list')).tools.find(t => t.id === 'second').jobs; i++)
      await p.waitForTimeout(100);
    await p.click('a >> text=Edit');
    assert.equal(await p.inputValue('.mcpform textarea'), 'MY_KEY=');
    assert.equal(await p.inputValue('.mcpform input >> nth=1'), prog);
    await p.fill('.mcpform input >> nth=0', 'Renamed');
    await p.click('text=Save and test');
    await p.waitForSelector('h1 >> text=/^Renamed$/');
    assert.equal((await D('tools.list')).tools.find(t => t.id === 'second').jobs, true);
    await p.click('button >> text=Remove');
    await p.click('dialog[open] button >> text=Remove');
    await p.waitForSelector('[data-tool=blender]');
    await p.waitForFunction(() => !document.querySelector('[data-tool=second]'));
    await p.click('text=Settings, under Connections');
    await p.waitForSelector('#settings >> text=Connections');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
