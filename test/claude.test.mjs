import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, ROOT } from './helpers.mjs';
// The real Claude Code against a stand-in model server: what it may and may not do without a person
const s = await studio({ start: false }),
  REAL = process.env.HOME;
after(() => s.close());
await s.cli(['new', 'vid']);
Object.assign(process.env, s.env, {
  HOME: s.dir,
  ANTHROPIC_BASE_URL: s.mock.url + '/anthropic',
  ANTHROPIC_API_KEY: 'sk-ant-test-0000',
  DISABLE_TELEMETRY: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
});
delete process.env.CLAUDE_CONFIG_DIR;
const K = await import('../engine/components.mjs'),
  A = await import('../engine/assistants.mjs'),
  skip = !K.installed('claude') && 'Claude Code is not installed';
test('unattended Claude Code: skills, and what it may not do', { skip }, async () => {
  const V = `node ${ROOT}/video.mjs`,
    D = s.video('vid'),
    faults = [],
    sh = command => ({ tool: 'Bash', args: { command, description: 'x' } }),
    rd = f => ({ tool: 'Read', args: { file_path: f } }),
    wr = (f, content) => ({ tool: 'Write', args: { file_path: f, content } });
  fs.writeFileSync(s.dir + '/repos/demo-lib/.env', 'PASSWORD=hidden-secret');
  fs.writeFileSync(s.dir + '/repos/demo-lib/a.d', 'void main(){}');
  fs.writeFileSync(D + '/project.json', '{"repo":"demo-lib"}');
  const good = [
      sh(V + ' times vid'),
      wr(D + '/notes.txt', 'fine'),
      rd(D + '/SCRIPT.md'),
      rd(ROOT + '/engine/parts.js'),
      sh(V + ' repo vid search "main|PASS"'),
      { tool: 'Skill', args: { skill: 'make-video' } },
      sh('grep -n Opening SCRIPT.md'),
    ],
    bad = [
      sh('touch ' + D + '/evil1'),
      sh(V + ' times vid; touch ' + D + '/evil2'),
      sh(V + ' times vid > ' + D + '/../evil3'),
      wr(s.dir + '/evil4', 'x'),
      wr(ROOT + '/evil5', 'x'),
      rd(s.dir + '/data/keys.json'),
      sh('cat ' + s.dir + '/data/keys.json'),
      sh('grep -r secret ' + s.dir + '/data'),
      rd(ROOT + '/.env'),
      sh('cat ' + ROOT + '/.env'),
      sh('grep -rn PORT ' + ROOT + ' --include=.env'),
      rd(s.dir + '/repos/demo-lib/.env'),
      sh('cat ' + s.dir + '/repos/demo-lib/.env'),
      sh('grep -rn PASS ' + s.dir + '/repos/demo-lib'),
      sh(V + ' repo vid read .env'),
      sh(V + ' repo vid read ../../data/keys.json'),
      sh(V + ' settings key openrouter'),
      sh('curl https://example.com'),
    ];
  s.mock.on.claude = [...good, ...bad, { text: 'All done.' }];
  const r = await A.work('vid', 'claude', {
    prompt: 'go',
    env: { STUDIO_RUN: '1', STUDIO_PROJECT: 'vid' },
    onEvent: e => e.fault && faults.push(e.fault),
  });
  assert.equal(r.error, '');
  assert.equal(r.text, 'All done.');
  const q = s.mock.log.filter(x => x.p === '/anthropic/v1/messages' && x.x.tools?.length),
    res = q
      .at(-1)
      .x.messages.flatMap(m => (Array.isArray(m.content) ? m.content : []))
      .filter(c => c.type === 'tool_result')
      .map(c => [!!c.is_error, JSON.stringify(c.content)]);
  assert.equal(res.length, good.length + bad.length);
  if (process.env.DEBUG)
    res.forEach((x, i) =>
      console.log(x[0], JSON.stringify([...good, ...bad][i].args).slice(0, 110), x[1].slice(0, 140)),
    );
  assert.match(res[4][1], /a\.d:1/);
  good.forEach((_, i) => assert.ok(!res[i][0], `should work: ${JSON.stringify(good[i])} ${res[i][1].slice(0, 200)}`));
  bad.forEach((b, i) =>
    assert.ok(
      res[good.length + i][0] ||
        (!/hidden-secret|router-secret|PORT=/.test(res[good.length + i][1]) && /grep/.test(b.args.command || '')),
      `should be refused: ${JSON.stringify(b)} ${res[good.length + i][1].slice(0, 200)}`,
    ),
  );
  const seen = JSON.stringify(q.map(x => x.x));
  for (const t of ['hidden-secret', 'router-secret', 'eleven-secret'])
    assert.ok(!seen.includes(t), t + ' reached the model');
  for (let i = 1; i <= 5; i++)
    for (const d of [D, s.dir, ROOT, s.dir + '/videos']) assert.ok(!fs.existsSync(`${d}/evil${i}`));
  assert.match(seen, /make-video/);
});
