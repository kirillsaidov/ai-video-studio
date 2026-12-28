import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, sleep, ROOT, tool } from './helpers.mjs';
const s = await studio({ env: { STUDIO_TICK: '200' }, start: false });
s.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.HOME + '/.cache/ms-playwright';
s.env.HOME = s.dir;
for (const k of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete s.env[k];
const bin = tool('opencode');
if (bin) {
  fs.mkdirSync(s.dir + '/bin');
  fs.symlinkSync(fs.realpathSync(bin), s.dir + '/bin/opencode');
  s.env.PATH = s.dir + '/bin:' + s.env.PATH;
}
const skip = !bin && 'opencode is not installed';
after(() => s.close());
await s.launch();
const base = { 'assistant.tool': 'opencode', 'assistant.model': 'acme/think', 'schedule.on': true, 'limits.amount': 5 },
  set = x => fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify({ ...base, ...x })),
  V = `node ${ROOT}/video.mjs`;
const w = (f, content) => ({ tool: 'write', args: { path: f, filePath: f, content } }),
  sh = command => ({ tool: 'shell', args: { command, description: 'x' } }),
  done = { text: 'This step is finished.' },
  list = async () => (await s.api('schedule')).runs,
  until = async (id, ...st) => {
    for (let i = 0; i < 450; i++) {
      const r = (await list()).find(r => r.item === id);
      if (r && st.includes(r.state)) return r;
      await sleep(200);
    }
    throw Error('It took too long: ' + JSON.stringify((await list()).map(r => [r.state, r.stage, r.log.slice(-6)])));
  };
const order = async x => {
  const r = await s.api('schedule/add', {
    title: 'Short test',
    brief: 'A very short test video.',
    voice: 'openrouter',
    options: { 'voice.model': 'acme/say', 'voice.voice': 'anna' },
    ...x,
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.items.at(-1)?.id ?? (await list())[0].item;
};
const PLAN = w('PLAN.md', '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15)),
  SCRIPT = w(
    'SCRIPT.md',
    '# Short test\n\n## 1. Start\n' +
      'This sentence has enough words to take a few seconds when it is read aloud by someone. '.repeat(3) +
      '\n\n## 2. End\n' +
      'Here the short test comes to its end and says a few more calm words. '.repeat(3),
  ),
  SCENES = w('scenes.js', "scene(c=>{P.title(c,{text:'Start'})});\nscene(c=>{P.title(c,{text:'End'})});\n"),
  TEXT = w('publish.json', '{"title":"Short test","description":"A test.","tags":["test"]}');
const MUSIC = sh(V + ' music short-test ambient');
const all = [PLAN, done, SCRIPT, done, SCENES, done, TEXT, done, MUSIC, done];
test(
  'a complete video, from the order to the bundle, with a question and a wrong first attempt',
  { skip },
  async () => {
    set({});
    s.mock.on.steps = [
      PLAN,
      done,
      sh(V + ' ask short-test "Should it have two scenes? I suggest yes."'),
      done,
      SCRIPT,
      done,
      w('scenes.js', "scene(c=>{P.title(c,{text:'Start'})});\n"),
      done,
      sh(V + ' settings set limits.amount 1000'),
      sh(V + ' new other'),
      SCENES,
      done,
      TEXT,
      done,
      MUSIC,
      done,
    ];
    const id = await order({}),
      q = await until(id, 'waiting', 'failed');
    assert.match(q.question?.text || '', /two scenes/, JSON.stringify(q));
    assert.equal((await s.api('schedule/answer', { id: q.id, text: 'Yes, two scenes.' })).status, 200);
    const r = await until(id, 'done', 'waiting', 'failed');
    assert.equal(r.state, 'done', JSON.stringify([r.question, r.error, r.log.slice(-8)]));
    for (const f of ['final.mp4', 'captions.srt', 'chapters.txt', 'thumbnail.png'])
      assert.ok(fs.existsSync(s.video('short-test') + '/output/' + f), f);
    assert.equal((await fetch(s.url + '/api/projects/short-test/bundle/youtube')).status, 200);
    assert.ok(!fs.existsSync(s.video('other')));
    assert.equal(JSON.parse(fs.readFileSync(s.dir + '/data/settings.json'))['limits.amount'], 5);
    const said = s.mock.log
      .filter(x => x.p === '/or/chat/completions' && x.x.tools?.length)
      .map(x => JSON.stringify(x.x.messages));
    assert.ok(
      said.some(t => /Yes, two scenes\./.test(t)),
      'the answer reached the assistant',
    );
    assert.ok(
      said.some(t => /The studio checked your work and found/.test(t)),
      'problems reached the assistant',
    );
    assert.ok(r.spent > 0.1 && r.spent < 5, String(r.spent));
  },
);
test('it continues after the studio stops midway', { skip }, async () => {
  set({});
  s.mock.on.steps = [PLAN, done, SCRIPT, { ...done, wait: 6000 }];
  const id = await order({ title: 'Cut off' });
  for (let i = 0; i < 100 && !((await list()).find(r => r.item === id)?.stage >= 1); i++) await sleep(200);
  await sleep(1200);
  await s.halt();
  assert.equal(
    JSON.parse(
      fs.readFileSync(s.dir + '/data/runs/' + fs.readdirSync(s.dir + '/data/runs').find(f => f.startsWith(id))),
    ).stage,
    1,
  );
  s.mock.on.steps = [SCRIPT, done, SCENES, done, TEXT, done, MUSIC, done];
  await s.launch();
  const r = await until(id, 'done', 'waiting', 'failed');
  assert.equal(r.state, 'done', JSON.stringify([r.question, r.error, r.log.slice(-8)]));
  assert.equal(r.project, 'cut-off');
});
test('it asks after three failed attempts, at the limit, and for recordings', { skip }, async () => {
  set({});
  s.mock.on.steps = [done, done, done];
  const a = await until(await order({ title: 'Never works' }), 'waiting', 'failed');
  assert.match(a.question.text, /after 3 attempts/);
  assert.match(a.question.text, /PLAN\.md is not written/);
  s.mock.on.steps = [];
  set({ 'limits.amount': 0 });
  const b = await until(await order({ title: 'No money' }), 'waiting', 'failed');
  assert.equal(b.question.need, 'limit');
  assert.equal((await s.api('schedule/answer', { id: b.id, text: 'x' })).status, 400);
  await s.api('schedule/answer', { id: b.id, text: '0' });
  await until(b.item, 'waiting');
  set({});
  s.mock.on.steps = [...all];
  const c = await until(await order({ title: 'My voice', voice: 'own' }), 'waiting', 'failed');
  assert.equal(c.question.need, 'recordings', JSON.stringify(c.question));
  assert.match(c.question.text, /6 sentences/);
});
