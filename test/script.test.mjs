// Changing single sentences of a script, what stays recorded, and the check of the changes by the assistant (a small stand-in program)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { spawnSync } from 'child_process';
import { studio, browser, firefox, ready, sleep, ff } from './helpers.mjs';
import { parse, change, spoken, differences } from '../engine/script.mjs';
const s = await studio({ start: false }),
  F = s.dir + '/fake';
after(() => s.close());
fs.mkdirSync(F + '/bin', { recursive: true });
fs.writeFileSync(
  F + '/bin/claude',
  `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), get = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined),
  out = x => console.log(JSON.stringify(x));
if (!get('-p')) { console.log('2.1.300 (Claude Code)'); process.exit(); }
fs.appendFileSync('${F}/log', JSON.stringify(get('-p')) + '\\n');
const x = JSON.parse(fs.readFileSync('${F}/next')), session_id = 'session-1';
out({ type: 'system', subtype: 'init', session_id, apiKeySource: 'none' });
for (const [f, t] of Object.entries(x.files || {})) fs.writeFileSync(f, t);
setTimeout(() => {
  out({ type: 'result', subtype: x.error ? 'error_during_execution' : 'success', is_error: !!x.error, result: x.error || 'Everything still fits.', session_id });
  process.exit(x.error ? 1 : 0);
}, x.wait || 0);
`,
  { mode: 0o755 },
);
Object.assign(s.env, { PATH: F + '/bin:' + s.env.PATH, HOME: s.dir });
s.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.HOME + '/.cache/ms-playwright';
fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify({ 'assistant.tool': 'claude' }));
await s.launch();
const act = async (a, x) => {
    const r = await s.api('do/' + a, x);
    if (r.error) throw Error(r.error);
    return r;
  },
  next = x => fs.writeFileSync(F + '/next', JSON.stringify(x)),
  asked = () =>
    fs.existsSync(F + '/log')
      ? fs
          .readFileSync(F + '/log', 'utf8')
          .trim()
          .split('\n')
          .map(x => JSON.parse(x))
      : [],
  read = n => fs.readFileSync(s.video(n) + '/SCRIPT.md', 'utf8'),
  until = async (f, what, ms = 15000) => {
    for (const e = Date.now() + ms; Date.now() < e; await sleep(50)) if (await f()) return;
    assert.fail('never: ' + what);
  };
const TEXT = `# The title. Not a sentence!

A note before the first scene.

## 1. Opening

Hi everyone. This is a line
that goes on   in the next one. Is it?

A second paragraph, with "quotes." And more
## 2. Numbers

It takes 1.5 seconds. Yes. Yes. Mir is fast.
## 3. Last
\t
Only one here
`;
const DRAW =
  "scene(c=>{c.add('<b>One</b>');c.add('<i id=when>'+c.at('goes on')+'</i>')});\nscene(c=>{c.add('<b>Two</b>')});\nscene(c=>{c.add('<b>Three</b>')});\n";
const make = async (n, text = TEXT, draw = DRAW) => {
  await act('projects.create', { name: n });
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', text);
  fs.writeFileSync(s.video(n) + '/scenes.js', draw);
};
// Recordings as the studio keeps them: one file for each sentence
const voice = (n, scene, l) => {
  const d = `${s.video(n)}/audio/0${scene}`;
  fs.mkdirSync(d, { recursive: true });
  l.forEach((t, i) => ff('-f', 'lavfi', '-i', 'sine=300:d=2', '-ar', '48000', '-ac', '1', `${d}/take${i}.wav`));
  fs.writeFileSync(
    d + '/lines.json',
    JSON.stringify({
      lines: l.map((text, line) => ({ text, take: 'take' + line, at: 0, dur: 2 + line / 10, kind: 'upload', line })),
      undo: [],
    }),
  );
};
const lines = (t, i) =>
  parse(t)
    [i - 1].paras.flat()
    .map(l => l.text);

test('sentences are found where they stand', () => {
  const S = parse(TEXT);
  assert.deepEqual(
    S.map(x => x.title),
    ['1. Opening', '2. Numbers', '3. Last'],
  );
  assert.deepEqual(lines(TEXT, 1), [
    'Hi everyone.',
    'This is a line that goes on in the next one.',
    'Is it?',
    'A second paragraph, with "quotes." And more',
  ]);
  assert.deepEqual(lines(TEXT, 2), ['It takes 1.5 seconds.', 'Yes.', 'Yes.', 'Mir is fast.']);
  for (const l of S.flatMap(x => x.paras.flat())) assert.equal(TEXT.slice(l.from, l.to).replace(/\s+/g, ' '), l.text);
  assert.deepEqual(parse('# Only a title\n'), []);
  assert.deepEqual(
    parse('## Empty\n\n## Full\nWords').map(x => x.title),
    ['Full'],
  );
});
test('a change touches only its sentence', () => {
  const c = (scene, sentence, op, text, was) => change(TEXT, { scene, sentence, op, text, was }).text;
  assert.equal(c(1, 1, 'change', 'Hello all.'), TEXT.replace('Hi everyone.', 'Hello all.'));
  assert.equal(
    c(1, 1, 'change', '  Hello\n all '),
    TEXT.replace('Hi everyone.', 'Hello all.'),
    'a full stop is added, lines are joined',
  );
  assert.equal(c(1, 1, 'change', 'He said "hello."'), TEXT.replace('Hi everyone.', 'He said "hello".'));
  assert.equal(c(1, 1, 'change', 'Look:'), TEXT.replace('Hi everyone.', 'Look.'));
  assert.equal(
    c(3, 1, 'change', 'Just one'),
    TEXT.replace('Only one here', 'Just one'),
    'nothing follows, so nothing is added',
  );
  assert.equal(
    c(1, 1, 'change', 'It costs $& and $1.'),
    TEXT.replace('Hi everyone.', () => 'It costs $& and $1.'),
  );
  assert.deepEqual(lines(c(1, 1, 'change', 'Hello. My name is Kim.'), 1).slice(0, 3), [
    'Hello.',
    'My name is Kim.',
    'This is a line that goes on in the next one.',
  ]);
  assert.equal(c(1, 3, 'add', 'Yes it is'), TEXT.replace('Is it?', 'Is it? Yes it is'));
  assert.equal(c(1, 1, 'add', 'New'), TEXT.replace('Hi everyone.', 'Hi everyone. New.'));
  assert.equal(c(3, 1, 'add', 'And two.'), TEXT.replace('Only one here', 'Only one here. And two.'));
  assert.equal(c(1, 1, 'remove'), TEXT.replace('Hi everyone. ', ''));
  assert.equal(c(1, 3, 'remove'), TEXT.replace(' Is it?', ''));
  assert.equal(c(1, 4, 'remove'), TEXT.replace('\n\nA second paragraph, with "quotes." And more', ''));
  assert.equal(c(2, 1, 'join'), TEXT.replace('seconds. Yes.', 'seconds, yes.'));
  assert.equal(c(1, 1, 'join', 'All in one.'), TEXT.replace(/Hi everyone[^]*next one\./, 'All in one.'));
  const names = '## 1\n\nDogs bark. Cats meow. I use it. NASA too.\n\nWell. Bye.\n';
  const j = k => lines(change(names, { scene: 1, sentence: k, op: 'join' }).text, 1);
  assert.equal(j(1)[0], 'Dogs bark, cats meow.');
  assert.equal(
    lines(change('## 1\n\nWe use Mir often. Mir is fast.', { scene: 1, sentence: 1, op: 'join' }).text, 1)[0],
    'We use Mir often, Mir is fast.',
  );
  assert.equal(j(2)[1], 'Cats meow, I use it.');
  assert.equal(j(3)[2], 'I use it, NASA too.');
  assert.deepEqual(j(4).slice(-2), ['NASA too, well.', 'Bye.'], 'over the end of a paragraph');
});
test('what cannot be done is refused', () => {
  const no = (x, re) =>
    assert.throws(() => change(TEXT, { scene: 1, sentence: 1, op: 'change', text: 'A.', ...x }), re);
  no({ text: ' ' }, /Write the sentence/);
  no({ text: '...' }, /Write the sentence/);
  no({ text: '## New scene' }, /begin with/);
  no({ was: 'Hi somebody.' }, /in the meantime/);
  no({ scene: 9 }, /in the meantime/);
  no({ sentence: 0 }, /in the meantime/);
  no({ scene: 3, op: 'remove' }, /only sentence/);
  no({ scene: 3, op: 'join' }, /none to join/);
  no({ sentence: 4, op: 'join' }, /none to join/);
  no({ op: 'turn' }, /no such change/);
  assert.throws(
    () => change('## 1\n\nOne. ## Two is here.\n', { scene: 1, sentence: 1, op: 'remove' }),
    /change the scenes/,
  );
});
test('only what sounds different is recorded again', () => {
  const same = (a, b) => assert.equal(spoken(a), spoken(b), `${a} | ${b}`),
    other = (a, b) => assert.notEqual(spoken(a), spoken(b), `${a} | ${b}`);
  same('Well, this is D.', 'well this is d');
  same('A well-known “thing” — really...', "A well known 'thing', really.");
  same('It’s (almost) done:', "it's almost done.");
  same('He said "hi."', 'He said "hi".');
  other('Is it.', 'Is it?');
  other('Stop.', 'Stop!');
  other('It takes 1.5 s.', 'It takes 15 s.');
  other('It is -5 now.', 'It is 5 now.');
  other("We're here.", 'Were here.');
  other('One two.', 'Onetwo.');
});
test('recordings, length and undo follow', async () => {
  await make('rec');
  const L2 = ['It takes 1.5 seconds.', 'Yes.', 'Yes.', 'Mir is fast.'];
  voice('rec', 2, L2);
  const P = async () => (await s.api('projects/rec')).scenes[1],
    of = x => x.spans.map(r => r?.dur ?? null),
    e = x => act('script.edit', { project: 'rec', scene: 2, ...x });
  assert.deepEqual(of(await P()), [2, 2.1, 2.2, 2.3]);
  await e({ op: 'change', sentence: 1, text: 'it takes 1.5 seconds!' });
  assert.deepEqual(of(await P()), [null, 2.1, 2.2, 2.3], 'an exclamation mark sounds different');
  await act('script.undo', { project: 'rec' });
  assert.deepEqual(of(await P()), [2, 2.1, 2.2, 2.3]);
  await e({ op: 'change', sentence: 1, text: 'It takes "1.5" Seconds' });
  assert.deepEqual(of(await P()), [2, 2.1, 2.2, 2.3], 'quotes and capitals do not');
  await e({ op: 'add', sentence: 1, text: 'Really.' });
  assert.deepEqual(of(await P()), [2, null, 2.1, 2.2, 2.3], 'two equal sentences keep their own recordings');
  const long = await P();
  await e({ op: 'remove', sentence: 3, was: 'Yes.' });
  assert.deepEqual(of(await P()), [2, null, 2.2, 2.3]);
  assert.ok((await P()).duration < long.duration - 2);
  await act('script.undo', { project: 'rec' });
  assert.deepEqual(of(await P()), [2, null, 2.1, 2.2, 2.3]);
  await e({ op: 'join', sentence: 4 });
  assert.deepEqual(of(await P()), [2, null, 2.1, null]);
  await act('script.undo', { project: 'rec' });
  await act('script.undo', { project: 'rec' });
  await act('script.undo', { project: 'rec' });
  assert.equal(read('rec'), TEXT);
  assert.deepEqual(of(await P()), [2, 2.1, 2.2, 2.3]);
  await assert.rejects(act('script.undo', { project: 'rec' }), /no change/);
  await e({ op: 'change', sentence: 1, text: 'It takes a second.' });
  fs.appendFileSync(s.video('rec') + '/SCRIPT.md', 'More.\n');
  await assert.rejects(act('script.undo', { project: 'rec' }), /changed again/);
});
test('all changes are collected, and gone when the text is back', async () => {
  await make('all');
  const c = () => act('script.changes', { project: 'all' }),
    e = x => act('script.edit', { project: 'all', scene: 1, ...x });
  assert.equal((await c()).count, 0);
  await e({ op: 'change', sentence: 1, text: 'Hi all.' });
  assert.equal((await c()).text, '1 sentence changed');
  await e({ op: 'add', sentence: 1, text: 'Something new here.' });
  await e({ op: 'change', scene: 2, sentence: 1, text: 'It takes 2 seconds.' });
  await e({ op: 'remove', scene: 2, sentence: 4 });
  const x = await c();
  assert.equal(x.text, '2 sentences changed, 1 added, 1 removed');
  assert.deepEqual(x.scenes[0].changes, [
    { kind: 'changed', sentence: 1, was: 'Hi everyone.', text: 'Hi all.' },
    { kind: 'added', sentence: 2, text: 'Something new here.' },
  ]);
  assert.deepEqual(x.scenes[1].changes.at(-1), { kind: 'removed', after: 3, was: 'Mir is fast.' });
  assert.equal((await s.api('projects/all')).script.text, x.text);
  for (let i = 0; i < 4; i++) await act('script.undo', { project: 'all' });
  assert.equal((await c()).count, 0);
  await e({ op: 'change', sentence: 1, text: 'Hi all.' });
  await act('script.dismiss', { project: 'all' });
  assert.equal((await c()).count, 0);
  assert.equal((await c()).undo, true, 'it can still be taken back');
  // A version that is brought back has nothing open
  await act('versions.save', { project: 'all', name: 'one' });
  await e({ op: 'change', sentence: 1, text: 'Hi again.' });
  assert.equal((await c()).count, 1);
  const v = (await act('versions.list', { project: 'all' })).versions.find(v => v.name === 'one');
  await act('versions.restore', { project: 'all', version: v.id });
  assert.equal((await c()).count, 0);
  const gone = differences('## A\n\nOne.\n\n## B\n\nTwo.\n', '## B\n\nTwo now.\n');
  assert.deepEqual(
    gone.map(g => [g.scene, g.title, g.changes[0].kind]),
    [
      [1, 'B', 'changed'],
      [null, 'A', 'removed'],
    ],
  );
});
test('pictures that wait for old words keep their moment', async () => {
  const text = '## 1. One\n\nHi all. The red fox jumps over a lazy dog. It is late.\n\n## 2. Two\n\nBye now.\n',
    draw = l =>
      `scene(c=>{${l.map(w => `c.at(${JSON.stringify(w)});c.after(${JSON.stringify(w)});`).join('')}c.add('<b>One</b>','font-size:90px')});\nscene(c=>{c.at('Bye');c.add('<b>Two</b>','font-size:90px')});\n`,
    P = async () => (await s.api('projects/' + n)).scenes[0],
    e = x => act('script.edit', { project: n, scene: 1, sentence: 2, op: 'change', ...x }),
    // When old words are spoken now, from the newest wording that has them
    old = async w => {
      for (const l of (await P()).was || []) {
        const q = l.find(q => q.text.includes(w));
        if (q) return [q.start, q.end];
      }
    },
    line = async k => (({ start, end }) => [start, end])((await P()).lines[k]),
    review = async () => (await s.cli(['review', n])).out;
  let n = 'words';
  await make(n, text, draw(['The red fox', 'lazy dog']));
  assert.equal((await P()).was, undefined);
  await e({ text: 'A quick animal leaps across a sleepy one.' });
  assert.deepEqual(await old('red fox'), await line(1), 'the place of the new sentence');
  await act('script.dismiss', { project: n });
  await e({ text: 'Something runs.' });
  await act('script.dismiss', { project: n });
  assert.deepEqual(await old('red fox'), await line(1), 'also after a second change');
  assert.deepEqual(await old('quick'), await line(1));
  const r = await review();
  assert.match(r, /not a fault: scenes\.js waits for "The red fox"/);
  assert.match(r, /No problems found/);
  // Back as it was: nothing is needed from before
  await e({ text: 'The red fox jumps over a lazy dog.' });
  assert.doesNotMatch(await review(), /waits for/);
  // Now there twice: the place it had before
  await e({ text: 'The red fox and the lazy dog. The red fox jumps over a lazy dog.' });
  assert.match(await review(), /not a fault[^]*No problems found/);
  n = 'more';
  await make(n, text, draw(['red fox', 'It is late', 'jumps']));
  await e({ text: 'The red fox. Jumps over a lazy dog.' });
  assert.deepEqual(await old('red fox jumps'), [(await line(1))[0], (await line(2))[1]], 'split in two');
  await act('script.undo', { project: n });
  await e({ op: 'join' });
  const [a, b] = [await old('red fox jumps'), await old('It is late')],
    j = await line(1);
  assert.ok(a[0] === j[0] && a[1] < j[1] && b[0] >= a[1] && b[1] === j[1], 'joined: each its part of the sentence');
  await act('script.undo', { project: n });
  await e({ op: 'remove' });
  assert.equal((await old('red fox'))[0], (await line(1))[0], 'deleted: where it stood');
  assert.match(await review(), /No problems found/);
  // It goes with versions, copies and files
  const v = await act('versions.save', { project: n, name: 'reworded' });
  await e({ sentence: 1, text: 'Hello you.' });
  fs.rmSync(s.video(n) + '/wording.json');
  await act('versions.restore', { project: n, version: v.id });
  assert.match(await review(), /No problems found/);
  const f = await act('files.list', { project: n });
  assert.ok(!JSON.stringify(f).includes('wording.json'));
  // Rewritten elsewhere: the studio cannot know the place
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', text);
  fs.rmSync(s.video(n) + '/wording.json');
  await act('script.dismiss', { project: n });
  fs.rmSync(s.video(n) + '/script-changes.json', { force: true });
  fs.writeFileSync(s.video(n) + '/SCRIPT.md', text.replace('It is late', 'It is early'));
  assert.match(await review(), /waits for the words "It is late"/);
});
test('a project from before earlier wordings were kept, and one that is moved', async () => {
  await make('legacy');
  await act('script.edit', { project: 'legacy', scene: 1, sentence: 2, op: 'change', text: 'Another line.' });
  await act('script.dismiss', { project: 'legacy' });
  fs.rmSync(s.video('legacy') + '/wording.json');
  assert.match((await s.cli(['review', 'legacy'])).out, /not a fault: scenes\.js waits for "goes on"/);
  await act('script.edit', { project: 'legacy', scene: 1, sentence: 2, op: 'change', text: 'One more line.' });
  await act('projects.duplicate', { project: 'legacy', name: 'moved' });
  assert.equal(JSON.parse(fs.readFileSync(s.video('moved') + '/wording.json', 'utf8')).length, 2);
  assert.match((await s.cli(['review', 'moved'])).out, /not a fault/);
  const x = await act('projects.export', { project: 'moved' });
  fs.writeFileSync(s.dir + '/moved.zip', Buffer.from(await (await fetch(x.url)).arrayBuffer()));
  const { link } = await act('projects.import', { name: 'again' });
  assert.equal((await fetch(link, { method: 'PUT', body: fs.readFileSync(s.dir + '/moved.zip') })).status, 200);
  assert.equal(JSON.parse(fs.readFileSync(s.video('again') + '/wording.json', 'utf8')).length, 2);
  // Damaged: ignored, not fatal
  fs.writeFileSync(s.video('moved') + '/wording.json', '[{"scene":1},null,3]');
  assert.equal((await s.api('projects/moved')).scenes[0].was, undefined);
});
test('the finished video follows a changed sentence', async () => {
  await make(
    'film',
    '## 1. One\n\nFirst words. The box turns red.\n',
    "scene(c=>{const b=c.add('','left:0;top:0;width:1920px;height:1080px;background:#00f'),t=c.at('The box turns');c.on(q=>b.style.background=q<t?'#00f':'#f00')});\n",
  );
  await act('script.edit', { project: 'film', scene: 1, sentence: 2, op: 'change', text: 'Now it is another color.' });
  await act('script.dismiss', { project: 'film' });
  voice('film', 1, ['First words.', 'Now it is another color.']);
  await act('project.set', { project: 'film', options: { size: 720, fps: 24 } });
  const r = await s.cli(['final', 'film']);
  assert.equal(r.code, 0, r.err + r.out);
  const { start } = (await s.api('projects/film')).scenes[0].lines[1],
    at = t => {
      const [r, , b] = spawnSync('ffmpeg', [
        '-loglevel',
        'error',
        '-ss',
        String(t),
        '-i',
        s.video('film') + '/output/final.mp4',
        '-frames:v',
        '1',
        '-vf',
        'scale=1:1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-',
      ]).stdout;
      return r > b ? 'red' : 'blue';
    };
  assert.deepEqual([at(start - 0.3), at(start + 0.3)], ['blue', 'red']);
});
test('one check gets all changes; stopped or failed it stays open, later changes too', async () => {
  await make('ai');
  const e = x => act('script.edit', { project: 'ai', scene: 1, sentence: 1, op: 'change', ...x }),
    state = async () => (await s.api('do/assistant.status', { project: 'ai' })).state,
    count = async () => (await act('script.changes', { project: 'ai' })).count,
    done = () => until(async () => (await state()) !== 'working', 'the end');
  await assert.rejects(act('script.check', { project: 'ai' }), /Nothing was changed/);
  await e({ text: 'Hi all.' });
  await e({ scene: 2, text: 'It takes 2 seconds.' });
  next({ error: 'No service.' });
  await act('script.check', { project: 'ai' });
  await done();
  assert.equal(await state(), 'failed');
  assert.equal(await count(), 2);
  next({ wait: 20000 });
  await act('script.check', { project: 'ai' });
  await until(() => asked().length === 2, 'the request');
  await assert.rejects(e({ text: 'Hi you.' }), /AI is working/);
  await assert.rejects(act('script.undo', { project: 'ai' }), /AI is working/);
  await act('assistant.stop', { project: 'ai' });
  assert.equal(await count(), 2);
  next({ wait: 1500 });
  await act('script.check', { project: 'ai' });
  await until(() => asked().length === 3, 'the request');
  // Another editor can still write meanwhile
  fs.writeFileSync(s.video('ai') + '/SCRIPT.md', read('ai').replace('Only one here', 'Only one there'));
  await done();
  const t = asked()[2];
  for (const x of [
    'before: Hi everyone.',
    'now: Hi all.',
    'now: It takes 2 seconds.',
    'Scene 2, "2. Numbers"',
    'never change SCRIPT.md',
  ])
    assert.ok(t.includes(x), x);
  const l = await act('script.changes', { project: 'ai' });
  assert.deepEqual(
    l.scenes.map(x => x.scene),
    [3],
    'only what came after it is still open',
  );
  next({});
  await act('script.check', { project: 'ai' });
  await done();
  assert.equal(await count(), 0);
  const m = (await act('assistant.history', { project: 'ai' })).messages;
  assert.equal(m.at(-2).text, 'Check my changes of the script: 1 sentence changed.');
  assert.equal(m.at(-2).task, undefined);
  // The studio's own assistant looks after the pictures itself
  const r = await s.cli(
    ['do', 'script.edit', JSON.stringify({ project: 'ai', scene: 1, sentence: 1, op: 'change', text: 'Hi.' })],
    { env: { STUDIO_CHAT: '1' } },
  );
  assert.match(r.out, /sentences/);
  assert.equal(await count(), 0);
});
for (const [name, open] of [
  ['Chromium', u => browser(u, { side: true })],
  ['Firefox', firefox],
])
  test(`${name}: sentences are edited in their place`, async () => {
    const n = 'page-' + name.toLowerCase();
    await make(n);
    const { p, errors, close } = await open(`${s.url}/#/${n}`),
      at = k => p.locator('.lines > li > button').nth(k),
      field = p.locator('.lines textarea'),
      has = t => until(() => read(n).includes(t), t),
      gone = () => until(async () => !(await field.count()), 'the field closes');
    try {
      await ready(p);
      if (await p.$eval('#work', w => w.classList.contains('noside'))) await p.click('#toggleterm');
      assert.ok(await p.$eval('.news', e => e.hidden));
      const total = await p.textContent('#total');
      await at(1).dblclick();
      await field.waitFor();
      assert.equal(await field.inputValue(), 'This is a line that goes on in the next one.');
      // Letters and spaces belong to the text and do not start a recording
      await field.press('End');
      await p.keyboard.type(' R r play');
      assert.equal(await p.textContent('#rec span'), 'Record');
      await p.keyboard.press('Escape');
      await gone();
      assert.equal(read(n), TEXT);
      await p.keyboard.press('Enter');
      await field.fill(
        'Here the line goes on, and on, and on, for a much longer time than it did before, which one can see in the length of the video. Then it stops',
      );
      await sleep(1800); // the page looks for changes every 1.5 seconds and leaves the field alone
      await p.keyboard.press('Enter');
      await has('Then it stops. Is it?');
      await gone();
      await until(async () => (await at(3).textContent()).startsWith('Is it?'), 'two sentences in the list');
      assert.notEqual(await p.textContent('#total'), total);
      assert.ok(await p.evaluate(() => !!document.activeElement.closest('.at')), 'the sentence has the focus');
      await until(async () => !(await p.$eval('.news', e => e.hidden)), 'the suggestion');
      assert.match(await p.textContent('.news'), /1 sentence changed, 1 added/);
      await p.click('#toast button');
      await until(() => read(n) === TEXT, 'taken back');
      await until(() => p.$eval('.news', e => e.hidden), 'the suggestion goes away');
      // The pencil, and a click on another sentence saves
      await at(0).click();
      await p.click('.lines .at [aria-label="Edit text"]');
      await field.fill('Hi all.');
      await at(2).click();
      await has('Hi all. This is');
      await until(
        async () => (await p.textContent('.lines .at > button')) === 'Is it?',
        'the clicked sentence is chosen',
      );
      const pick = async (k, t) => {
        await at(k).click();
        await p.click('.lines .at [aria-label="More for this sentence"]');
        await p.click(`.menu >> text="${t}"`);
      };
      await pick(0, 'Add a sentence after it');
      await field.fill('One more');
      await p.keyboard.press('Enter');
      await has('Hi all. One more. This is');
      await until(async () => (await p.textContent('.lines .at > button')) === 'One more.', 'the new one is chosen');
      await pick(0, 'Join with the next one');
      await has('Hi all, one more. This is');
      await until(async () => (await at(0).textContent()) === 'Hi all, one more.', 'the list follows');
      await at(2).click({ button: 'right' });
      await p.click('.menu >> text="Delete"');
      await until(() => !read(n).includes('Is it?'), 'deleted');
      // The phrase the pictures wait for is gone: they keep their moment, and the check is only offered
      await at(1).dblclick();
      await field.fill('Another line.');
      await p.keyboard.press('Enter');
      await until(async () => (await at(1).textContent()) === 'Another line.', 'the list follows');
      const when = () => p.frameLocator('#stage').locator('#when').textContent(),
        fits = async () => {
          const { lines: l } = (await s.api('projects/' + n)).scenes[0];
          await until(
            async () => +(await when()) >= l[1].start && +(await when()) <= l[1].end,
            'the moment is in the new sentence',
          );
          assert.ok(await p.$eval('#problem', e => e.hidden));
        };
      await fits();
      assert.match(await p.textContent('.news'), /2 sentences changed, 1 removed/);
      // Changed elsewhere meanwhile: nothing is overwritten, and what was typed is still there
      await at(0).dblclick();
      await field.fill('Typed here.');
      await p.route('**/api/projects/' + n, async r => (await sleep(500), r.continue().catch(() => {}))); // as on a busy computer
      fs.writeFileSync(s.video(n) + '/SCRIPT.md', read(n).replace('Hi all, one more.', 'Hi from the editor.'));
      await p.keyboard.press('Enter');
      await until(async () => /in the meantime/.test(await p.textContent('#toast')), 'the message');
      await until(
        // The field that opens again, not the one that was locked while saving
        async () => (await field.count()) && (await field.isEditable()) && (await field.inputValue()) === 'Typed here.',
        'the text is kept',
      );
      await p.unroute('**/api/projects/' + n);
      assert.ok(read(n).includes('Hi from the editor.'));
      await p.keyboard.press('Enter');
      await has('Typed here.');
      await gone();
      // With the panel closed, a dot
      const dot = () => p.$eval('#toggleterm', b => getComputedStyle(b, '::after').borderRadius === '50%');
      assert.equal(await dot(), false);
      await p.click('#toggleterm');
      assert.equal(await dot(), true);
      await p.click('#toggleterm');
      // One press sends everything
      const before = asked().length;
      next({ wait: 1200, files: { 'scenes.js': DRAW.replace('goes on', 'Another') } });
      await p.click('.news button.primary');
      await until(() => asked().length > before, 'the request');
      for (const x of ['now: Typed here.', 'now: Another line.', 'before: Is it?'])
        assert.ok(asked().at(-1).includes(x), x);
      assert.ok(await p.$eval('.news', e => e.hidden));
      await at(0).dblclick();
      await until(async () => /AI is working/.test(await p.textContent('#toast')), 'no editing meanwhile');
      assert.equal(await field.count(), 0);
      await until(async () => /Everything still fits/.test(await p.textContent('#talk')), 'the answer');
      await until(() => p.$eval('#problem', e => e.hidden), 'the pictures fit again');
      await sleep(1800);
      assert.ok(await p.$eval('.news', e => e.hidden));
      // Closed without the AI: the pictures still work, also after loading the page again
      fs.writeFileSync(s.video(n) + '/scenes.js', DRAW);
      await at(1).dblclick();
      await field.fill('Yet another line.');
      await p.keyboard.press('Enter');
      await until(async () => !(await p.$eval('.news', e => e.hidden)), 'the suggestion again');
      await p.click('.news [aria-label="Not needed"]');
      await until(() => p.$eval('.news', e => e.hidden), 'closed');
      await fits();
      await p.reload();
      await ready(p);
      await fits();
      assert.ok(await p.$eval('.news', e => e.hidden));
      // Leaving while typing saves
      await at(0).dblclick();
      await field.fill('Saved on leaving.');
      await p.evaluate(() => (location.hash = '#/'));
      await p.waitForSelector('#home:not([hidden])');
      await has('Saved on leaving.');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
test('on a phone, by touch', async () => {
  await make('phone');
  const { p, errors, close } = await browser(s.url + '/#/phone', { touch: true });
  try {
    await p.setViewportSize({ width: 390, height: 844 });
    await ready(p);
    await p.tap('#edittext');
    const field = p.locator('.lines textarea');
    await until(() => p.evaluate(() => document.activeElement.matches('.lines textarea')), 'the field has the focus');
    await field.fill('Hi from here.');
    await p.keyboard.press('Enter');
    await until(() => read('phone').includes('Hi from here.'), 'saved');
    await p.tap('.lines .at [aria-label="More for this sentence"]');
    await p.tap('.menu >> text="Delete"');
    await until(() => !read('phone').includes('Hi from here.'), 'deleted');
    await p.shot('script-phone');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
