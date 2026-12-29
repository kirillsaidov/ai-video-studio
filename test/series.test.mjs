// Series: the plan waits for the user, videos follow each other, notes and corrections pass between them. The assistant is a stand-in; the studio's checks are real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { sleep } from './helpers.mjs';
import { make } from './work.mjs';
const PLAN = '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15),
  SCRIPT = '# X\n\n## 1. Start\n' + 'This calm sentence has enough words to take a few seconds. '.repeat(3) + '\n',
  SCENES = "scene(c=>{P.title(c,{text:'Start'})});\n",
  TEXT = { title: 'Short test', description: 'A test.', tags: ['test'] };
const entry = (t, more = {}) => ({
    title: t,
    covers: `Everything about ${t}, with an example that can be tried at home.`,
    needs: '',
    leaves: '',
    ...more,
  }),
  plan = (...t) => ({
    write: {
      'plan.json': {
        thread: 'From the first step to the whole thing, one after another, in small steps.',
        videos: t.map(x => entry(x)),
      },
    },
  }),
  fits = (...findings) => ({ write: { 'notes/series-check.json': { findings } } }),
  notes = (what, next = []) => ({
    write: { 'notes/series.json': { covered: [what], terms: ['kettle'], examples: [], look: '', next } },
  }),
  final = (...findings) => ({
    write: {
      'notes/series-check.json': { findings },
      'notes/report.md': 'The videos hold together. Look once more at the second one, please.',
    },
  }),
  ON = {
    'Plan of the series': plan('Alpha', 'Beta'),
    Plan: { write: { 'PLAN.md': PLAN } },
    Script: { write: { 'SCRIPT.md': SCRIPT } },
    'Fits the series': fits(),
    Pictures: { write: { 'scenes.js': SCENES } },
    'Title, text and thumbnail': { write: { 'publish.json': TEXT } },
    'Notes for the series': notes('Boiling water'),
    Correction: { write: { 'SCRIPT.md': SCRIPT.replace('calm', 'corrected') } },
    'Final check': final(),
  };
const studio = async (on = {}, set = {}) => {
  const s = await make({ 'schedule.on': true, ...set });
  s.does('any', { on: { ...ON, ...on } });
  s.add = async x =>
    (
      await s.act('series.add', {
        order: { title: 'Tea', brief: 'All about tea for beginners', count: 2, folder: 'Tea', ...x },
      })
    ).id;
  s.get = id => s.act('series.get', { id });
  s.at = async (id, f, what) => {
    let x;
    for (const e = Date.now() + 60000; Date.now() < e; await sleep(100)) if (f((x = await s.get(id)))) return x;
    assert.fail(
      `never: ${what}. ${JSON.stringify([x.phase, x.status, x.questions, x.log.slice(-5), x.videos.map(v => v.state)])}`,
    );
  };
  s.steps = t => s.asked().filter(x => x.prompt.includes('THIS STEP: ' + t));
  return s;
};
const review = x => x.phase === 'review',
  done = x => x.phase === 'done';
test('a new series: plan, approval, two videos, notes, corrections and the last check', async () => {
  const s = await studio({
    'Plan of the series': [{ write: { 'plan.json': { videos: [] } } }, plan('Alpha', 'Beta')],
    // The second video finds a fault in the first, once with a wrong number
    'Fits the series': [
      fits(),
      fits({ video: 9, problem: 'Says that water boils at 90', change: 'It boils at 100 degrees' }),
      fits({ video: 1, problem: 'Says that water boils at 90', change: 'It boils at 100 degrees' }),
    ],
    'Notes for the series': [
      notes('Boiling water', [
        {
          video: 2,
          why: 'The cup was shown already',
          covers: 'Only the pot now, because the cup was shown in the first one.',
        },
      ]),
      notes('The pot'),
    ],
  });
  await s.act('work.list'); // from here on, news counts as unread
  const id = await s.add();
  let x = await s.at(id, review, 'the plan');
  assert.equal(x.status, 'The plan waits for you');
  assert.deepEqual(
    x.videos.map(v => [v.title, v.state]),
    [
      ['Alpha', 'planned'],
      ['Beta', 'planned'],
    ],
  );
  assert.equal(s.steps('Plan of the series').length, 2, 'the wrong plan went back');
  assert.match(s.steps('Plan of the series')[1].prompt, /needs? 2 videos|wants 2 videos/);
  await sleep(700);
  assert.equal(s.steps('Script').length, 0, 'nothing is made before the user agrees');
  const w = (await s.act('work.list', { brief: true })).cards.find(c => c.type === 'series');
  assert.deepEqual([w.group, w.unread, w.open], ['needs', true, 'series']);
  await s.act('series.start', { id });
  x = await s.at(id, done, 'the end');
  assert.deepEqual(
    x.videos.map(v => v.state),
    ['to record', 'to record'],
  );
  assert.match(x.report, /hold together/);
  assert.equal(x.spent, 0);
  // Both stand in the folder, and the plan of the second was changed by the first
  const l =
    (await s.act('projects.list', { folder: 'Tea' })).projects ?? (await s.act('projects.list', { folder: 'Tea' }));
  assert.equal(JSON.stringify(l).match(/"folder":"Tea"/g).length, 2);
  assert.match(x.videos[1].covers, /Only the pot now/);
  assert.equal(x.videos[1].changed, 'The cup was shown already');
  const p = s.steps('Plan').find(q => q.name === x.videos[1].project).prompt;
  assert.match(p, /Really covered: Boiling water/);
  assert.match(p, /Only the pot now/);
  assert.match(fs.readFileSync(s.video(x.videos[1].project) + '/build/series/1/SCRIPT.md', 'utf8'), /calm|corrected/);
  // The fault in the first was corrected in a step of its own, with a version to go back to
  assert.equal(s.steps('Correction').length, 1);
  assert.equal(s.steps('Correction')[0].name, x.videos[0].project);
  assert.match(s.steps('Correction')[0].prompt, /boils at 100 degrees/);
  assert.match(fs.readFileSync(s.video(x.videos[0].project) + '/SCRIPT.md', 'utf8'), /corrected/);
  assert.match(
    JSON.stringify(await s.act('versions.list', { project: x.videos[0].project })),
    /Before a correction for the series/,
  );
  assert.equal(s.steps('Final check').length, 1);
  assert.deepEqual(x.notes, []);
  // More videos: planned after those that are there, and approved again
  s.does('any', { on: { ...ON, 'Plan of the series': plan('Gamma') } });
  await s.act('series.extend', { id, count: 1, brief: 'Something about cups' });
  x = await s.at(id, review, 'the plan of more');
  assert.deepEqual(
    x.videos.map(v => v.title),
    ['Alpha', 'Beta', 'Gamma'],
  );
  assert.match(s.steps('Plan of the series').at(-1).prompt, /Something about cups[\s\S]*/);
  assert.match(s.steps('Plan of the series').at(-1).prompt, /stay before yours:\n1\. Alpha/);
  // Removing it leaves the videos
  await s.act('series.forget', { id });
  assert.equal((await s.act('series.list')).series.length, 0);
  assert.ok(fs.existsSync(s.video(x.videos[0].project)));
  assert.ok(!fs.existsSync(s.video('.series-' + id)));
  assert.equal((await s.act('schedule.list')).runs.length, 0);
});
test('a folder is continued; what the user recorded or made is only suggested', async () => {
  const s = await studio({
    'Plan of the series': plan('Gamma'),
    'Fits the series': fits({ video: 1, problem: 'The old one calls it a pot', change: 'Call it a kettle, please' }),
  });
  const old =
    (await s.act('projects.create', { name: 'Old one', options: { size: 720, style: 'whiteboard' } })).name ??
    'old-one';
  await s.act('projects.move', { project: 'old-one', folder: 'Tea' });
  fs.writeFileSync(s.video('old-one') + '/SCRIPT.md', SCRIPT.replace('calm', 'ancient'));
  const d = await s.act('series.defaults', { folder: 'tea' });
  assert.deepEqual([d.videos, d.last, d.options.size, d.options.style], [1, 'Old one', 720, 'whiteboard']);
  const id = await s.add({ count: 1, folder: 'tea' });
  let x = await s.at(id, review, 'the plan');
  assert.deepEqual([x.folder, x.options.size, x.options.style], ['Tea', 720, 'whiteboard']);
  assert.match(s.steps('Plan of the series')[0].prompt, /1\. Old one \(build\/series\/1\//);
  assert.match(fs.readFileSync(s.video('.series-' + id) + '/build/series/1/SCRIPT.md', 'utf8'), /ancient/);
  // The plan is changed by hand, and by a wish
  await assert.rejects(s.act('series.plan', { id, videos: [] }));
  x = await s.act('series.plan', { id, videos: [{ ...x.videos[0], title: 'My own title' }, entry('Delta')] });
  assert.deepEqual(
    x.videos.map(v => v.title),
    ['My own title', 'Delta'],
  );
  await assert.rejects(s.act('series.plan', { id, videos: [entry('Same'), entry('same')] }), /Two videos/);
  s.does('any', {
    on: {
      ...ON,
      'Plan of the series': plan('One', 'Two'),
      'Fits the series': fits({ video: 1, problem: 'The old one calls it a pot', change: 'Call it a kettle, please' }),
    },
  });
  await s.act('series.plan', { id, wish: 'Make it more playful' });
  x = await s.at(id, x => review(x) && x.videos[0].title === 'One', 'another plan');
  assert.match(s.steps('Plan of the series').at(-1).prompt, /more playful[\s\S]*My own title/);
  x = await s.act('series.plan', { id, videos: x.videos.slice(0, 1) });
  // The folder gets another name meanwhile
  await s.act('folders.rename', { folder: 'Tea', name: 'All tea' });
  await s.act('series.start', { id });
  x = await s.at(id, done, 'the end');
  assert.equal(x.folder, 'All tea');
  assert.equal(x.notes.length, 1);
  assert.deepEqual([x.notes[0].name, x.notes[0].change], ['Old one', 'Call it a kettle, please']);
  assert.equal(s.steps('Correction').length, 0);
  assert.match(fs.readFileSync(s.video('old-one') + '/SCRIPT.md', 'utf8'), /ancient/);
  const q = JSON.parse(fs.readFileSync(s.video(x.videos[0].project) + '/project.json'));
  assert.deepEqual([q.size, q.style], [720, 'whiteboard']);
  await s.act('series.settle', { id, note: x.notes[0].id });
  assert.equal((await s.get(id)).notes.length, 0);
});
test('it stops, survives a restart, asks, and goes on without what does not work', async () => {
  const s = await studio({
    'Plan of the series': plan('Alpha', 'Beta', 'Gamma'),
    Script: [
      { write: { 'SCRIPT.md': SCRIPT }, wait: 3000 },
      { write: { 'SCRIPT.md': SCRIPT } },
      {
        run: [
          ['ask', 'beta', 'Shall it be green or black tea?'],
          ['text', 'x'],
          ['do', 'series.list'],
          ['do', 'series.add', '{"order":{}}'],
          ['do', 'text.write', '{"project":"alpha","file":"SCRIPT.md","text":"x"}'],
        ],
      },
      { write: { 'SCRIPT.md': SCRIPT } },
    ],
  });
  const id = await s.add({ count: 3 });
  await s.at(id, review, 'the plan');
  await s.act('series.start', { id });
  // Stopped in the middle of a step
  await s.at(id, x => x.now?.stage === 'Script' && x.now.active >= 0, 'the script');
  await s.when(() => s.steps('Script').length === 1, 'the assistant works');
  await s.act('series.stop', { id });
  let x = await s.get(id);
  assert.deepEqual([x.phase, x.group, x.videos[0].state], ['stopped', 'ended', 'stopped']);
  await sleep(800);
  assert.equal(s.steps('Script').length, 1);
  await s.halt();
  await s.launch();
  await s.act('series.continue', { id });
  // Beta asks; Alpha waits for the voice and holds nothing up
  x = await s.at(id, x => x.questions.length, 'the question');
  assert.deepEqual([x.videos[0].state, x.videos[1].state, x.videos[2].state], ['to record', 'needs you', 'planned']);
  assert.match(x.questions[0].text, /green or black/);
  const ran = fs
    .readFileSync(s.dir + '/fake/ran', 'utf8')
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
  for (const r of ran.slice(2)) assert.ok(r.code !== 0 && /not possible/.test(r.out), JSON.stringify(r));
  await sleep(700);
  assert.equal((await s.get(id)).videos[2].state, 'planned', 'the next waits, because it builds on this one');
  await assert.rejects(s.act('schedule.stop', { id: x.questions[0].id }), /series/);
  // A question of a stopped series starts nothing
  await s.act('series.stop', { id });
  assert.equal((await s.get(id)).questions.length, 0);
  await assert.rejects(s.act('schedule.answer', { id: x.questions[0].id, text: 'Green' }), /Continue the series first/);
  assert.equal((await s.act('series.continue', { id })).questions.length, 1);
  // Videos that have begun stay as they are
  await assert.rejects(s.act('series.plan', { id, videos: [x.videos[2]] }), /has begun/);
  await s.act('series.plan', {
    id,
    videos: [x.videos[0], x.videos[1], { ...x.videos[2], covers: 'Only what I want myself, written by hand.' }],
  });
  await s.act('series.skip', { id, run: x.questions[0].id });
  x = await s.at(id, x => x.phase === 'done' || x.questions.length, 'the end');
  assert.equal(x.phase, 'done', JSON.stringify(x.questions));
  assert.deepEqual(
    x.videos.map(v => v.state),
    ['to record', 'left out', 'to record'],
  );
  assert.match(s.steps('Plan').at(-1).prompt, /written by hand/);
  assert.match(x.status, /has finished\. 2 to record/);
  // Finishing one with its recordings can be stopped, and goes on; without recordings it waits again
  const v = x.videos[0];
  await s.act('schedule.answer', { id: v.run, text: '' });
  await s.act('series.stop', { id });
  assert.deepEqual([(await s.get(id)).phase, (await s.get(id)).videos[0].state], ['done', 'stopped']);
  await assert.rejects(s.act('series.stop', { id }), /not being made/);
  await s.act('series.continue', { id });
  await s.at(id, x => x.videos[0].state === 'to record', 'waits for the voice again');
});
test('wrong orders, a folder that is removed, one video at each time', async () => {
  const s = await studio(),
    bad = (x, m) => assert.rejects(s.add(x), m);
  await bad({ count: 0 }, /1 to 50/);
  await bad({ count: 51 }, /1 to 50/);
  await bad({ folder: '' }, /folder/);
  await bad({ when: { type: 'now' } }, /start/);
  await bad({ start: { type: 'daily', time: '09:00' } }, /starts once/);
  await bad({ colour: 'red' }, /no "colour"/);
  assert.equal((await s.act('series.list')).series.length, 0);
  await s.act('folders.create', { folder: 'Tea' }).catch(() => s.act('folders.create', { name: 'Tea' }));
  const id = await s.add({ pace: { type: 'repeat', times: ['09:00'], count: 1, until: '2090-01-01' } });
  await s.at(id, review, 'the plan');
  await s.act('series.start', { id });
  let x = await s.get(id);
  assert.ok(x.next > Date.now(), 'waits for its time');
  assert.match(x.status, /^Next at/);
  assert.deepEqual([x.pace.count, x.pace.until], [undefined, undefined]);
  await s.act('folders.remove', { folder: 'Tea' });
  x = await s.get(id);
  assert.deepEqual([x.group, x.gone], ['needs', true]);
  x = await s.act('series.folder', { id, folder: 'Coffee' });
  assert.equal(x.gone, undefined);
});
const fault = { video: 1, problem: 'Says that water boils at 90', change: 'It boils at 100 degrees' };
test('a finished video with a generated voice is corrected and made again', async () => {
  const s = await studio({ 'Fits the series': [fits(), fits(fault)] }, { 'limits.amount': 5 });
  const id = await s.add({
    voice: 'openrouter',
    options: { 'voice.model': 'acme/say', 'voice.voice': 'anna', size: 720 },
  });
  await s.at(id, review, 'the plan');
  await s.act('series.start', { id });
  let x = await s.at(id, x => x.videos[0].state === 'ready', 'the first video');
  const f = s.video(x.videos[0].project) + '/output/final.mp4',
    was = fs.statSync(f).mtimeMs;
  x = await s.at(id, x => done(x) || x.questions.length, 'the end');
  assert.equal(x.phase, 'done', JSON.stringify(x.questions));
  assert.deepEqual([x.ready, x.total, x.status, x.notes.length], [2, 2, 'Complete', 0]);
  assert.match(fs.readFileSync(s.video(x.videos[0].project) + '/SCRIPT.md', 'utf8'), /corrected/);
  assert.ok(fs.statSync(f).mtimeMs > was, 'the finished video was made again');
  assert.ok(x.spent > 0);
});
test('a video of the job stays as it is once the user has recorded in it', async () => {
  const s = await studio({
    'Fits the series': [fits(), fits(fault)],
    Script: [{ write: { 'SCRIPT.md': SCRIPT } }, { wait: 4000, write: { 'SCRIPT.md': SCRIPT } }],
  });
  const id = await s.add();
  await s.at(id, review, 'the plan');
  await s.act('series.start', { id });
  let x = await s.at(id, x => x.videos[0].state === 'to record' && x.now?.stage === 'Script', 'the second begins');
  const n = x.videos[0].project;
  fs.mkdirSync(s.video(n) + '/assets', { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=2', s.video(n) + '/assets/me.wav']);
  await s.act('voice.upload', { project: n, file: 'assets/me.wav', scene: 1, sentence: 1 });
  x = await s.at(id, done, 'the end');
  assert.equal(s.steps('Correction').length, 0);
  assert.deepEqual(
    x.notes.map(n => [n.project, n.change]),
    [[n, 'It boils at 100 degrees']],
  );
  assert.match(fs.readFileSync(s.video(n) + '/SCRIPT.md', 'utf8'), /calm/);
});

test('what the user wrote later is kept, and their answers', async () => {
  const s = await studio({ 'Plan of the series': [plan('Alpha', 'Beta'), plan('Alpha', 'Beta'), plan('Gamma')] });
  const id = await s.add({});
  await s.at(id, review, 'the plan');
  await s.act('series.plan', { id, wish: 'Start slower, please' });
  await s.at(id, review, 'the second plan');
  await s.act('series.extend', { id, count: 1 });
  const x = await s.at(id, review, 'one more');
  assert.equal(x.wish, undefined, 'it is done');
  assert.deepEqual(
    x.wishes.map(w => [w.text, w.more]),
    [
      ['Start slower, please', undefined],
      ['', 1],
    ],
  );
  const f = s.dir + '/data/runs/',
    r = JSON.parse(fs.readFileSync(f + fs.readdirSync(f)[0]));
  fs.writeFileSync(
    f + r.id + '.json',
    JSON.stringify({ ...r, answers: [{ question: 'Which tea?', answer: 'Green' }] }),
  );
  assert.deepEqual((await s.get(id)).answers, [{ title: 'Tea', question: 'Which tea?', answer: 'Green' }]);
});
test('what is emptied stays empty, and a model is not taken to another voice service', async () => {
  const s = await studio();
  await s.act('projects.create', {
    name: 'Old one',
    options: { voice: 'openrouter', 'voice.model': 'acme/say', 'voice.voice': 'anna' },
  });
  await s.act('projects.move', { project: 'old-one', folder: 'Tea' });
  const of = async x => (await s.get(await s.add(x))).options;
  assert.equal((await of({}))['voice.model'], 'acme/say');
  assert.equal((await of({ options: { voice: 'openrouter', 'voice.model': '' } }))['voice.model'], undefined);
  assert.equal((await of({ voice: 'own' }))['voice.model'], undefined);
});
test('a video is deleted while the next is made: the numbers stay those the AI was given', async () => {
  const s = await studio({
    'Plan of the series': plan('Alpha', 'Beta', 'Gamma'),
    'Fits the series': [fits(), fits(), { ...fits({ ...fault, video: 2 }), wait: 5000 }],
  });
  const id = await s.add({ count: 3 });
  await s.at(id, review, 'the plan');
  await s.act('series.start', { id });
  let x = await s.at(id, x => x.now?.stage === 'Fits the series' && x.videos[2].run, 'the third is compared');
  await s.when(() => s.steps('Fits the series').length === 3, 'the assistant has its numbers');
  const [a, b] = x.videos.map(v => v.project);
  await s.act('projects.trash', { project: a, confirm: true });
  x = await s.at(id, x => done(x) || x.questions.length, 'the end');
  assert.equal(x.phase, 'done', JSON.stringify(x.questions));
  assert.deepEqual(
    s.steps('Correction').map(q => q.name),
    [b],
  );
  assert.deepEqual([x.videos[0].state, x.total], ['removed', 2]);
});
