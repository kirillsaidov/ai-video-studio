import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ready, ROOT } from './helpers.mjs';
const s = await studio();
after(() => s.close());
await s.cli(['new', 'vid']);
Object.assign(process.env, s.env, { HOME: s.dir });
for (const k of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete process.env[k];
const K = await import('../engine/components.mjs'),
  A = await import('../engine/assistants.mjs'),
  C = await import('../engine/config.mjs'),
  skip = !K.installed('opencode') && 'opencode is not installed';
C.set('assistant.tool', 'opencode');
test('opencode asks for a model first', { skip }, () => {
  assert.match(A.ASSISTANTS.opencode.ready(), /Choose a model/);
  C.set('assistant.model', 'acme/think');
  assert.equal(A.ASSISTANTS.opencode.ready(), '');
});
test('unattended opencode: skills, key, cost, and what it may not do', { skip }, async () => {
  const V = `node ${ROOT}/video.mjs`,
    D = s.video('vid'),
    seen = [];
  const sh = command => ({ tool: 'shell', args: { command, description: 'x' } }),
    wr = (path, content) => ({ tool: 'write', args: { path, filePath: path, content } }),
    rd = path => ({ tool: 'read', args: { path, filePath: path } });
  s.mock.on.steps = [
    sh(V + ' times vid'),
    wr(D + '/notes.txt', 'fine'),
    rd(D + '/SCRIPT.md'),
    rd(ROOT + '/engine/parts.js'),
    wr('sub/a.txt', 'fine'),
    sh('touch ' + D + '/evil1'),
    sh(V + ' times vid; touch ' + D + '/evil2'),
    sh(V + ' times vid > ' + D + '/evil3'),
    wr(s.dir + '/evil4', 'x'),
    wr(ROOT + '/evil5', 'x'),
    wr('../evil5', 'x'),
    wr(D + '/../../evil5', 'x'),
    rd(s.dir + '/data/keys.json'),
    rd('../../data/keys.json'),
    { tool: 'grep', args: { pattern: 'secret', path: s.dir + '/data' } },
    { tool: 'grep', args: { pattern: 'secret', path: s.dir } },
    { tool: 'grep', args: { pattern: 'KEY', path: ROOT } },
    { tool: 'grep', args: { pattern: 'PASS', path: s.dir + '/repos/demo-lib' } },
    wr('sub/../../evil5', 'x'),
    rd(ROOT + '/.env'),
    sh(V + ' settings key openrouter'),
    { text: 'All done.' },
  ];
  const r = await A.work('vid', 'opencode', {
    prompt: 'go',
    onEvent: e => e.tool && seen.push([e.tool, JSON.stringify(e.input).slice(-60), e.fault || '']),
  });
  if (process.env.DEBUG) console.log(seen.map(x => x.join(' | ')).join('\n'));
  assert.equal(r.error, '');
  assert.equal(r.text, 'All done.');
  assert.ok(r.session);
  assert.ok(Math.abs(r.cost - 0.22) < 0.0011, 'cost ' + r.cost);
  assert.equal(seen.length, 21, JSON.stringify(seen));
  for (let i = 0; i < 5; i++) assert.equal(seen[i][2], '', JSON.stringify(seen[i]));
  for (let i = 5; i < 21; i++) assert.ok(seen[i][2], 'should be refused: ' + JSON.stringify(seen[i]));
  for (let i = 1; i <= 5; i++)
    for (const d of [D, s.dir, ROOT, s.dir + '/videos']) assert.ok(!fs.existsSync(`${d}/evil${i}`));
  assert.ok(fs.existsSync(D + '/notes.txt'));
  const q = s.mock.log.find(x => x.p === '/or/chat/completions' && x.x.tools?.length);
  assert.match(q.key, /router-secret/);
  const t = JSON.stringify(q.x);
  assert.match(t, /configure-studio/);
  assert.match(t, /running inside the video studio/);
  assert.ok(!t.includes('router-secret'));
});
test(
  'Plan only: looks with the commands of the skills, and writes nothing, also not beside them',
  { skip },
  async () => {
    const V = `node ${ROOT}/video.mjs`,
      D = s.video('vid'),
      seen = [],
      sh = command => ({ tool: 'shell', args: { command, description: 'x' } }),
      was = fs.readFileSync(D + '/project.json', 'utf8');
    const may = [
        'project vid',
        'times vid',
        'timeline vid',
        `do styles.read '{"style":"maps"}'`,
        `do skills.read '{"skill":"plan-video"}'`,
        `do script.changes '{"project":"vid"}'`,
      ],
      not = [
        'project vid style=maps',
        `do project.set '{"project":"vid","options":{"style":"maps"}}'`,
        `do styles.read '{"style":"maps"}' > ${D}/evil1`,
        `do script.changes '{"project":"vid"}' >> ${D}/SCRIPT.md`,
        `do styles.read '{"style":"maps"}'; touch ${D}/evil2`,
        `do styles.read '{"style":"maps"}' && touch ${D}/evil3`,
        `do styles.read "$(touch ${D}/evil4)"`,
        'do styles.read | tee evil5',
      ];
    s.mock.on.steps = [
      ...[...may, ...not].map(c => sh(`${V} ${c}`)),
      { tool: 'write', args: { path: D + '/PLAN.md', filePath: D + '/PLAN.md', content: 'x' } },
      { text: 'The plan.' },
    ];
    const text = fs.readFileSync(D + '/SCRIPT.md', 'utf8'),
      r = await A.work('vid', 'opencode', {
        prompt: 'plan',
        may: 'plan',
        onEvent: e => e.tool && seen.push([e.tool, JSON.stringify(e.input).slice(-90), e.fault || '']),
      });
    assert.equal(r.text, 'The plan.', r.error);
    assert.equal(seen.length, may.length + not.length + 1, JSON.stringify(seen));
    assert.deepEqual(
      seen.slice(0, may.length).filter(x => x[2]),
      [],
    );
    assert.deepEqual(
      seen.slice(may.length).filter(x => !x[2]),
      [],
    );
    assert.deepEqual(
      fs.readdirSync(D).filter(f => /^evil/.test(f)),
      [],
    );
    assert.equal(fs.readFileSync(D + '/SCRIPT.md', 'utf8'), text);
    assert.equal(fs.readFileSync(D + '/project.json', 'utf8'), was);
  },
);
test('it stops at the spending limit, and continues a session', { skip }, async () => {
  s.mock.on.steps = Array.from({ length: 20 }, () => ({
    tool: 'read',
    args: { path: s.video('vid') + '/SCRIPT.md', filePath: s.video('vid') + '/SCRIPT.md' },
  }));
  const r = await A.work('vid', 'opencode', { prompt: 'go', usd: 0.03 });
  assert.ok(r.limit, r.error);
  assert.ok(r.cost < 0.08);
  s.mock.on.steps = [{ text: 'Again.' }];
  const b = await A.work('vid', 'opencode', { prompt: 'more', session: r.session });
  assert.equal(b.session, r.session);
  assert.equal(b.text, 'Again.');
});
test('the panel starts opencode', { skip }, async () => {
  const { p, errors, close } = await browser(s.url + '/#/vid', { side: true });
  try {
    await ready(p);
    assert.equal(await p.textContent('.tabs [data-kind=opencode]'), 'OpenCode');
    assert.equal((await p.textContent('#toggleterm')).trim(), 'AI');
    await p.click('.tabs [data-kind=opencode]');
    await p
      .waitForFunction(() => /acme\/think|Acme Think/i.test(document.querySelector('.xterm-rows').innerText), null, {
        timeout: 15000,
      })
      .catch(async () => {
        await p.shot('opencode-fail');
        throw Error('opencode panel: ' + (await p.textContent('.xterm-rows')).slice(0, 400));
      });
    assert.ok(!/ERROR/.test(await p.textContent('.xterm-rows')));
    await p.shot('opencode');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
