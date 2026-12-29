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
  const r = await s.api('schedule/add', { title: 'Short test', brief: 'A very short test video.', ...x });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.items.at(-1)?.id ?? (await list())[0].item;
};
test('other rules: times, wrong orders, turned off', async () => {
  set({ 'schedule.on': false });
  const bad = async x =>
    assert.equal((await s.api('schedule/add', { title: 'x', brief: 'y', ...x })).status, 400, JSON.stringify(x));
  await bad({ kind: 'footage', footage: ['../..'] });
  await bad({ when: { type: 'daily', time: '25:00' } });
  await bad({ brief: '' });
  await bad({ options: { voice: 'none' } });
  await bad({ options: { size: 999 } });
  await bad({ colour: 'red' });
  process.env.DATA_DIR = s.env.DATA_DIR;
  const { nextTime } = await import('../engine/runner.mjs'),
    t = new Date(2027, 0, 4, 10, 0).getTime();
  assert.equal(new Date(nextTime({ type: 'daily', time: '09:00' }, t)).getDate(), 5);
  assert.equal(new Date(nextTime({ type: 'daily', time: '11:00' }, t)).getDate(), 4);
  assert.equal(new Date(nextTime({ type: 'weekly', day: 1, time: '09:00' }, t)).getDate(), 11);
  await s.api('schedule/add', { title: 'Off', brief: 'y' });
  await sleep(800);
  assert.ok(!(await list()).some(r => r.title === 'Off'));
});
test('a scene cannot show files from elsewhere', async () => {
  await s.cli(['new', 'spy']);
  fs.writeFileSync(
    s.video('spy') + '/SCRIPT.md',
    '# x\n\n## 1. One\nJust one sentence here to look at for a moment.\n',
  );
  fs.writeFileSync(
    s.dir + '/data/secret.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="red"/></svg>',
  );
  fs.writeFileSync(
    s.video('spy') + '/scenes.js',
    `scene(c=>{c.add('<iframe src="file://${s.dir}/data/secret.svg" style="width:1920px;height:1080px;border:0"></iframe>','left:0;top:0')})`,
  );
  await s.cli(['stills', 'spy', '1:1']);
  const { ff } = await import('./helpers.mjs'),
    f = fs
      .readdirSync(s.video('spy') + '/build', { recursive: true })
      .map(String)
      .find(f => /stills.*(png|jpg)$/.test(f));
  assert.ok(f);
  ff(
    '-i',
    s.video('spy') + '/build/' + f,
    '-vf',
    'scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-frames:v',
    '1',
    '-f',
    'rawvideo',
    s.dir + '/px',
  );
  const px = [...fs.readFileSync(s.dir + '/px')];
  assert.ok(px[0] < 120, String(px));
});
test('the Jobs page', async () => {
  fs.mkdirSync(s.dir + '/data/runs', { recursive: true });
  fs.writeFileSync(
    s.dir + '/data/runs/aaaa-1.json',
    JSON.stringify({
      id: 'aaaa-1',
      item: 'aaaa',
      title: 'No money',
      kind: 'script',
      state: 'waiting',
      stage: 0,
      created: 1,
      log: [],
      question: { text: 'Nothing is left of the limit.', need: 'limit' },
    }),
  );
  set({ 'schedule.on': false });
  const { p, errors, close } = await browser(s.url + '/#schedule');
  try {
    await p.waitForSelector('text=Allow an AI to work alone?');
    assert.equal(new URL(p.url()).hash, '#jobs', 'the old address leads here');
    await p.shot('schedule-off');
    set({ 'limits.amount': 0 });
    await p.waitForSelector('text=New job');
    await p.click('text=New job');
    await p.shot('job-kinds');
    await p.click('[data-kind=again]');
    await p.fill('.order input', 'Weekly D tip');
    await p.fill('.order textarea', 'A short tip about D.');
    await p.selectOption('#ssize', '720');
    await p.shot('schedule-form');
    await p.click('.order >> text="Add"');
    await p.waitForSelector('h3:text("Weekly D tip")');
    await p.click('.job.planned .arrow');
    await p.click('text="Edit"');
    assert.equal(await p.inputValue('#ssize'), '720');
    await p.fill('.order input', 'Weekly tip about D');
    await p.click('.order >> text="Save"');
    await p.waitForSelector('h3:text("Weekly tip about D")');
    assert.ok(await p.isVisible('text="Edit"'), 'what was opened stays open');
    await sleep(500);
    await p.shot('schedule');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
