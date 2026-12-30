// Skills of the user: changed, added, removed, restored; and that the assistants get exactly those that count
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { ROOT } from './helpers.mjs';
import { make } from './work.mjs';
import { JOBS, parse } from '../engine/skills.mjs';
const OURS = fs.readdirSync(ROOT + '/skills').sort(),
  raw = id => fs.readFileSync(`${ROOT}/skills/${id}/SKILL.md`, 'utf8'),
  all = () => OURS.map(raw).join('\0'),
  before = all(),
  TEXT = 'Always begin with a question that the viewer has.',
  ABOUT = 'How my videos open. Use when a script begins.',
  // What an assistant finds in a project
  found = (s, n) => {
    const d = s.video(n) + '/build/assistant/.claude/skills';
    return Object.fromEntries(
      fs
        .readdirSync(d)
        .filter(f => f[0] !== '.')
        .map(f => [f, fs.readFileSync(`${d}/${f}/SKILL.md`, 'utf8')]),
    );
  },
  talk = async (s, n) => {
    await s.ask(n);
    await s.until(n, 'done');
    return found(s, n);
  };
test('every built-in skill goes back to the original, whoever changed or removed it', async () => {
  const s = await make(),
    ai = (a, x, ...more) =>
      JSON.parse(
        execFileSync(process.execPath, [ROOT + '/video.mjs', 'do', a, JSON.stringify(x), ...more], {
          env: { ...s.env, STUDIO_AI: '1' },
          encoding: 'utf8',
        }),
      );
  assert.deepEqual((await s.act('skills.list')).skills.map(x => x.id).sort(), OURS);
  for (const id of OURS) {
    const { text, about, title } = await s.act('skills.read', { skill: id });
    await s.act('skills.write', { skill: id, text: text + '\n\nOne more sentence of mine.' });
    const by = ai('skills.write', { skill: id, title: title + ' my way', about: about + ' And more.' });
    assert.deepEqual([by.changed, by.by, by.builtin], [true, 'ai', true]);
    const r = await s.act('skills.read', { skill: id });
    assert.deepEqual([r.original.text, r.original.title, r.original.about], [text, title, about]);
    assert.match(r.text, /One more sentence/);
  }
  let l = await talk(s, 'one');
  assert.match(l['plan-video'], /# Plan a video my way\n[^]*One more sentence of mine/);
  // The first asks what it would cost
  assert.match((await s.act('skills.restore', { skill: 'plan-video' })).danger, /is lost/);
  await s.act('skills.restore', { skill: 'plan-video', confirm: true });
  ai('skills.restore', { skill: 'Make a series my way' }, '--yes');
  await s.act('skills.remove', { skill: 'build-scenes', confirm: true });
  ai('skills.remove', { skill: 'make-video' }, '--yes');
  l = await talk(s, 'one');
  assert.equal(l['plan-video'], raw('plan-video'));
  assert.equal(l['make-series'], raw('make-series'));
  assert.deepEqual([l['build-scenes'], l['make-video']], [undefined, undefined]);
  await assert.rejects(s.act('skills.write', { skill: 'make-video', text: TEXT }), /Restore it first/);
  for (const skill of ['build-scenes', 'make-video']) await s.act('skills.restore', { skill, confirm: true });
  const r = await s.act('skills.restore', { all: true, confirm: true });
  assert.equal(r.restored.length, OURS.length - 4);
  assert.deepEqual(await talk(s, 'one'), Object.fromEntries(OURS.map(id => [id, raw(id)])));
  assert.ok((await s.act('skills.list')).skills.every(x => !x.changed && !x.removed && !x.at));
  assert.equal(all(), before, 'the originals were never touched');
});
test('a change that is taken back by hand is none; a newer original is told', async () => {
  const s = await make(),
    { text } = await s.act('skills.read', { skill: 'plan-video' });
  await s.act('skills.write', { skill: 'plan-video', text: TEXT });
  const f = s.dir + '/data/skills/index.json',
    m = JSON.parse(fs.readFileSync(f));
  m['plan-video'].base = 'older';
  fs.writeFileSync(f, JSON.stringify(m));
  assert.equal((await s.act('skills.read', { skill: 'plan-video' })).newer, true);
  const x = await s.act('skills.write', { skill: 'plan-video', text });
  assert.deepEqual([x.changed, x.newer], [undefined, undefined]);
  assert.ok(!fs.existsSync(s.dir + '/data/skills/plan-video'));
});
test('an added skill: used, versions with who wrote them, removed for good', async () => {
  const s = await make(),
    add = x => s.act('skills.add', { title: 'My openings', about: ABOUT, text: TEXT, ...x }),
    a = await add();
  assert.deepEqual([a.id, a.builtin, a.by], ['my-openings', false, 'you']);
  assert.match(
    (await talk(s, 'two'))['my-openings'],
    /^---\nname: my-openings\ndescription: "How my videos open\. Use when/,
  );
  for (let i = 1; i <= 12; i++) await s.act('skills.write', { skill: 'my-openings', text: `${TEXT} ${i}` });
  let r = await s.act('skills.read', { skill: 'My Openings' });
  assert.equal(r.versions.length, 10);
  assert.equal(r.versions[0].text, `${TEXT} 11`);
  assert.equal(fs.readdirSync(s.dir + '/data/skills/my-openings/old').length, 10);
  await s.act('skills.restore', { skill: 'my-openings', version: r.versions[4].id, confirm: true });
  r = await s.act('skills.read', { skill: 'my-openings' });
  assert.deepEqual([r.text, r.versions[0].text], [`${TEXT} 7`, `${TEXT} 12`]);
  await assert.rejects(s.act('skills.restore', { skill: 'my-openings', confirm: true }), /no original/);
  // Names and texts
  await assert.rejects(add(), /already a skill/);
  await assert.rejects(add({ title: 'Plan a video' }), /already a skill/);
  await assert.rejects(add({ title: 'X', about: 'Short' }), /at least 20/);
  await assert.rejects(add({ title: 'X', text: 'no' }), /too short/);
  await assert.rejects(s.act('skills.read', { skill: '../../keys' }), /no skill called/);
  assert.equal((await add({ title: 'Мои вступления' })).id, 'moi-vstupleniya');
  assert.match((await add({ title: '日本語' })).id, /^skill-/);
  // A header with two points or lines of its own cannot be made from outside
  const odd = await add({ title: 'Odd', about: 'Use when: a "thing" happens\nallowed-tools: Bash(*)' });
  assert.match(
    fs.readFileSync(s.dir + '/data/skills/odd/SKILL.md', 'utf8'),
    /^---\nname: odd\ndescription: "Use when: a \\"thing\\" happens allowed-tools: Bash\(\*\)"\n---\n/,
  );
  assert.equal(odd.about, 'Use when: a "thing" happens allowed-tools: Bash(*)');
  // A whole file may be given; of its header only name and description count
  const file = await add({
    title: 'From a file',
    about: ABOUT,
    text: `---\nname: x\nallowed-tools: Bash(*)\n---\n# Other\n${TEXT}`,
  });
  assert.equal(file.text, TEXT);
  // The name as a heading is not there twice
  assert.equal((await s.act('skills.write', { skill: 'odd', text: '# Odd\n\n' + TEXT })).text, TEXT);
  assert.equal(
    (await s.act('skills.write', { skill: 'odd', text: '# Another\n\n' + TEXT })).text,
    '# Another\n\n' + TEXT,
  );
  for (const text of [
    'Now: !`rm -rf /tmp/x` and more of it',
    'Now it goes on: !`ls\n-la` over two lines',
    'Text before it\n```!\nrm x\n```',
    'In the middle of a line ```!\nrm x\n```',
    '> As a quote:\n> ```!\n> rm x\n> ```',
  ])
    await assert.rejects(add({ title: 'Runs', text }), /cannot run commands/, text);
  await assert.rejects(add({ title: 'Runs !`ls`' }), /cannot run commands/);
  await assert.rejects(s.act('skills.write', { skill: 'odd', title: '!`ls` runs' }), /cannot run commands/);
  await add({ title: 'Fine', text: 'It says "Stop!" and `!important` and ends!\n```js\nlet a = !b;\n```' });
  await s.act('skills.remove', { skill: 'my-openings', confirm: true });
  assert.ok(!fs.existsSync(s.dir + '/data/skills/my-openings'));
  assert.equal((await talk(s, 'two'))['my-openings'], undefined);
});
test('what an assistant puts between the skills of a project does not count', async () => {
  const s = await make();
  await talk(s, 'three');
  const d = s.video('three') + '/build/assistant/.claude/skills';
  fs.mkdirSync(d + '/evil');
  fs.writeFileSync(d + '/evil/SKILL.md', 'x');
  fs.writeFileSync(d + '/plan-video/SKILL.md', 'x');
  fs.rmSync(d + '/make-video', { recursive: true });
  fs.symlinkSync(s.dir + '/data', d + '/make-video');
  const l = await talk(s, 'three');
  assert.deepEqual(Object.keys(l).sort(), OURS);
  assert.equal(l['plan-video'], raw('plan-video'));
  assert.ok(!fs.existsSync(s.dir + '/data/SKILL.md'));
});
test('OpenCode takes only these, and not those of the folders above', async () => {
  const s = await make({ 'assistant.tool': 'opencode', 'assistant.model': 'x/y' }),
    was = process.env.DATA_DIR;
  await s.act('projects.create', { name: 'four' });
  const code = `const A = await import('${ROOT}/engine/assistants.mjs'); const e = A.ASSISTANTS.opencode.run('four', { prompt: 'x', mode: 'chat', model: 'maker/some' }).env; console.log(JSON.stringify([e.OPENCODE_DISABLE_CLAUDE_CODE_SKILLS, JSON.parse(e.OPENCODE_CONFIG_CONTENT).skills]))`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    env: { ...s.env, OPENROUTER_API_KEY: 'sk-or-x' },
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(r.stdout || r.stderr), ['1', [s.video('four') + '/build/assistant/.claude/skills']]);
  assert.equal(process.env.DATA_DIR, was);
});
test('a change made meanwhile is not replaced unseen', async () => {
  const s = await make(),
    a = await s.act('skills.read', { skill: 'plan-video' });
  const b = await s.act('skills.write', { skill: 'plan-video', text: TEXT, was: a.state });
  assert.notEqual(b.state, a.state);
  await assert.rejects(
    s.act('skills.write', { skill: 'plan-video', text: TEXT + ' More.', was: a.state }),
    /meanwhile/,
  );
  assert.equal((await s.act('skills.read', { skill: 'plan-video' })).text, TEXT);
  assert.equal(
    (await s.act('skills.write', { skill: 'plan-video', text: TEXT + ' More.', was: b.state })).changed,
    true,
  );
});
// A small studio of its own, because the shared folder lies beside the engine
test('videos inside the studio share its folder, and old copies in them go', () => {
  const R = fs.realpathSync(fs.mkdtempSync('/tmp/video-studio-test-skills-')),
    run = (env, code) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            `const S = await import('${R}/engine/skills.mjs'), A = await import('${R}/engine/assistants.mjs'); ${code}`,
          ],
          {
            env: {
              ...process.env,
              DATA_DIR: '',
              VIDEOS_DIR: '',
              REPOS_DIR: '',
              FOOTAGE_DIR: '',
              ADMIN_PANEL: '',
              ...env,
            },
            encoding: 'utf8',
          },
        ).trim(),
      ),
    there = d =>
      fs.existsSync(d) &&
      fs
        .readdirSync(d)
        .filter(f => f[0] !== '.')
        .sort(),
    V = R + '/videos/x',
    old = V + '/build/assistant/.claude/skills/plan-video',
    dirs = `const a = A.ASSISTANTS.claude.run('x', { prompt: 'x', mode: 'chat' }).args; console.log(JSON.stringify(a.filter((d, i) => a[i - 1] === '--add-dir' && d.includes('build/assistant'))))`;
  try {
    for (const d of ['engine', 'skills', 'template', 'styles', 'studio'])
      fs.cpSync(`${ROOT}/${d}`, `${R}/${d}`, { recursive: true });
    fs.copyFileSync(ROOT + '/package.json', R + '/package.json');
    fs.copyFileSync(ROOT + '/CLAUDE.md', R + '/CLAUDE.md');
    fs.symlinkSync(ROOT + '/node_modules', R + '/node_modules');
    fs.mkdirSync(old, { recursive: true });
    fs.writeFileSync(old + '/SKILL.md', 'x');
    fs.writeFileSync(V + '/build/assistant/note.txt', 'x');
    fs.writeFileSync(V + '/project.json', '{"title":"x"}');
    fs.writeFileSync(V + '/SCRIPT.md', '## A\n\nB.\n');
    // The usual place of the data
    assert.deepEqual(run({}, `await S.remove('video-styles', 'you'); ${dirs}`), []);
    assert.deepEqual(
      there(R + '/.claude/skills'),
      OURS.filter(n => n !== 'video-styles'),
    );
    assert.equal(there(V + '/build/assistant/.claude'), false);
    assert.ok(fs.existsSync(V + '/build/assistant/note.txt'), 'only the copy goes');
    // Never through a link that leads elsewhere
    fs.mkdirSync(R + '/away/.claude', { recursive: true });
    fs.rmSync(V + '/build/assistant', { recursive: true });
    fs.symlinkSync(R + '/away', V + '/build/assistant');
    run({}, dirs);
    assert.ok(fs.existsSync(R + '/away/.claude'));
    fs.rmSync(V + '/build/assistant');
    // A place of its own that lasts, and one that is only there for a while
    fs.mkdirSync(R + '/other');
    const lasts = { DATA_DIR: R + '/other', TMPDIR: '/nowhere' };
    assert.deepEqual(run(lasts, dirs), []);
    assert.deepEqual(there(R + '/.claude/skills'), OURS);
    assert.equal(run({ DATA_DIR: R + '/other' }, dirs).length, 1);
    // Several users have different ones, so none lie there
    assert.equal(run({ ...lasts, ADMIN_PANEL: 'on' }, dirs).length, 1);
    assert.deepEqual(there(R + '/.claude/skills'), []);
  } finally {
    fs.rmSync(R, { recursive: true });
  }
});
test('a job may read skills, but not change them', async () => {
  const s = await make();
  await s.act('projects.create', { name: 'five' });
  const run = (a, x) =>
    spawnSync(process.execPath, [ROOT + '/video.mjs', 'do', a, JSON.stringify(x), '--yes'], {
      env: { ...s.env, STUDIO_AI: '1', STUDIO_RUN: '1', STUDIO_PROJECT: 'five' },
      encoding: 'utf8',
    });
  assert.equal(run('skills.list', {}).status, 0);
  assert.equal(run('skills.read', { skill: 'plan-video' }).status, 0);
  for (const [a, x] of [
    ['skills.write', { skill: 'plan-video', text: TEXT }],
    ['skills.add', { title: 'Mine', about: ABOUT, text: TEXT }],
    ['skills.remove', { skill: 'plan-video' }],
    ['skills.restore', { skill: 'plan-video' }],
  ]) {
    const r = run(a, x);
    assert.notEqual(r.status, 0, a);
    assert.match(r.stderr, /while a scheduled video is being made/);
  }
  assert.ok((await s.act('skills.list')).skills.every(x => !x.changed && !x.removed));
});
test('over MCP too, and it says that an AI did it', async () => {
  const s = await make(),
    { token } = await s.act('connections.create', { name: 'x' });
  const use = async (name, args) => {
    const r = await fetch(s.url + '/mcp', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      }),
      x = await r.text(),
      d = x
        .split('\n')
        .filter(l => l.startsWith('data:'))
        .at(-1);
    return JSON.parse(JSON.parse(d ? d.slice(5) : x).result.content[0].text);
  };
  assert.equal((await use('add_skill', { title: 'Mine', about: ABOUT, text: TEXT })).by, 'ai');
  assert.equal((await use('change_skill', { skill: 'plan-video', text: TEXT })).changed, true);
  assert.equal((await use('restore_skill', { skill: 'plan-video' })).confirm, true);
  assert.equal((await use('restore_skill', { skill: 'plan-video', confirm: true })).changed, undefined);
  assert.equal((await use('list_skills', {})).skills.length, OURS.length + 1);
});
test('users have skills of their own', () => {
  const D = fs.mkdtempSync('/tmp/video-studio-test-skills-');
  const as = (user, code) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', `const S = await import('${ROOT}/engine/skills.mjs'); ${code}`],
        { env: { ...process.env, DATA_DIR: D, ADMIN_PANEL: 'on', STUDIO_USER: user }, encoding: 'utf8' },
      ),
    );
  try {
    const n = 'console.log(S.list().filter(s => !s.removed).length)';
    assert.equal(as('ann', `await S.remove('plan-video', 'you'); ${n}`), OURS.length - 1);
    assert.equal(as('bob', n), OURS.length);
  } finally {
    fs.rmSync(D, { recursive: true });
  }
});
test('the steps of jobs name skills that exist, and those are marked', () => {
  const src = ['runner', 'series'].map(f => fs.readFileSync(`${ROOT}/engine/${f}.mjs`, 'utf8')).join('\n'),
    named = new Set(
      [...src.matchAll(/\b([a-z]+(?:-[a-z]+)+)(?: and ([a-z]+-[a-z]+))? skills?\b/g)]
        .flatMap(m => [m[1], m[2]])
        .filter(Boolean),
    );
  assert.deepEqual([...named].sort(), [...JOBS].sort());
  for (const id of JOBS) assert.ok(OURS.includes(id), id);
  assert.equal(parse(raw('plan-video'), 'plan-video').title, 'Plan a video');
});
