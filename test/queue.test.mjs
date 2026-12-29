// Messages that wait for their turn: they start one after another, hold when the user is needed, and can be changed one by one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { browser, firefox, hasFirefox, sleep, ROOT } from './helpers.mjs';
import { make, kill } from './work.mjs';
const s = await make({ 'assistant.model': 'acme/think' }),
  add = (n, text, x) => s.act('assistant.ask', { project: n, text, queue: true, ...x }),
  line = async n => (await s.act('queue.list', { project: n })).queue,
  texts = async n => (await line(n)).map(q => q.text),
  held = async n => (await s.act('queue.list', { project: n })).held,
  said = n => s.asked(n).map(x => x.prompt.split('\n')[0]),
  runs = (n, k) => s.when(() => s.asked(n).length === k, `run ${k} of ${n}`),
  create = name => s.act('projects.create', { name }),
  card = async n => (await s.act('work.list', { brief: true })).cards.find(c => c.project === n);
// The first one works until go(n)
const busy = async (n, rest = [{}]) => {
  await create(n);
  s.does(n, [{ hold: true }, ...rest]);
  await add(n, 'One');
  await runs(n, 1);
};
test('they start one after another, in order', async () => {
  await busy('a', [{ wait: 100 }]);
  await assert.rejects(s.act('assistant.ask', { project: 'a', text: 'No' }), /still working/);
  assert.equal((await add('a', 'Two')).queued, 1);
  assert.equal((await add('a', 'Three')).queued, 2);
  assert.equal((await add('a', 'Four')).queued, 3);
  assert.deepEqual(await texts('a'), ['Two', 'Three', 'Four']);
  assert.equal(await held('a'), undefined);
  assert.match((await card('a')).status, /^AI is working.*\. 3 more waiting$/);
  s.go('a');
  await runs('a', 4);
  await s.until('a', 'done');
  assert.deepEqual(said('a'), ['One', 'Two', 'Three', 'Four']);
  assert.deepEqual(await texts('a'), []);
  // Told how many wait, but not the last one
  const p = s.asked('a').map(x => x.prompt);
  assert.match(p[1], /2 more messages of the user wait/);
  assert.match(p[2], /One more message of the user waits/);
  assert.doesNotMatch(p[3], /waits? for you/);
  assert.equal(s.asked('a')[3].session, 'session-a');
  // Only the end of the queue is news
  assert.equal((await s.act('work.list', {})).items.filter(x => x.project === 'a').length, 1);
  assert.equal((await add('a', 'Five')).queued, undefined, 'nothing goes on, so it starts');
  await s.until('a', 'done');
});
test('each can be changed, moved and removed; the others stay as they are', async () => {
  await busy('c');
  for (const t of ['A', 'B', 'C', 'D', 'E']) await add('c', t);
  const l = await line('c'),
    id = t => l.find(q => q.text === t).id;
  await s.act('queue.change', { project: 'c', id: id('C'), text: 'C, better' });
  assert.deepEqual(await texts('c'), ['A', 'B', 'C, better', 'D', 'E']);
  await s.act('queue.remove', { project: 'c', id: id('B') });
  assert.deepEqual(await texts('c'), ['A', 'C, better', 'D', 'E']);
  await s.act('queue.remove', { project: 'c', id: id('A') });
  await s.act('queue.change', { project: 'c', id: id('E'), place: 1 });
  assert.deepEqual(await texts('c'), ['E', 'C, better', 'D']);
  await s.act('queue.change', { project: 'c', id: id('E'), place: 99 });
  assert.deepEqual(await texts('c'), ['C, better', 'D', 'E']);
  await s.act('queue.remove', { project: 'c', id: id('E') });
  await assert.rejects(s.act('queue.remove', { project: 'c', id: id('E') }), /not waiting any more/);
  await assert.rejects(s.act('queue.change', { project: 'c', id: id('E'), text: 'x' }), /not waiting any more/);
  await assert.rejects(s.act('queue.change', { project: 'c', id: id('D'), text: ' ' }), /Write what/);
  await assert.rejects(s.act('queue.change', { project: 'c', id: id('D'), place: 0 }), /number from 1/);
  // Several at the same moment: none is lost
  await Promise.all([
    ...['F', 'G', 'H'].map(t => add('c', t)),
    s.act('queue.change', { project: 'c', id: id('D'), text: 'D2' }),
    s.act('queue.remove', { project: 'c', id: id('C') }),
  ]);
  assert.deepEqual((await texts('c')).sort(), ['D2', 'F', 'G', 'H']);
  s.go('c');
  await runs('c', 5);
  await s.until('c', 'done');
  assert.equal(said('c')[1], 'D2');
});
test('a question holds the queue; the answer goes first', async () => {
  await busy('q', [{ answer: 'Red or blue?' }, { answer: 'Good.' }]);
  await add('q', 'Two');
  await add('q', 'Three');
  s.go('q');
  await s.until('q', 'asked');
  await sleep(700);
  assert.deepEqual([await texts('q'), await held('q')], [['Three'], 'asked']);
  const c = await card('q');
  assert.match(c.status, /New reply\. 1 message waiting/);
  assert.deepEqual(c.next, { do: 'queue.next', with: { project: 'q' } });
  // Read, but still there: it needs the user
  await s.act('work.seen', { project: 'q' });
  assert.match((await card('q')).status, /^Waits for your answer\. 1 message waiting$/);
  await s.act('assistant.ask', { project: 'q', text: 'Blue' });
  await runs('q', 4);
  await s.until('q', 'done');
  assert.deepEqual(said('q'), ['One', 'Two', 'Blue', 'Three']);
});
test('Stop and a problem hold it too, with two ways on', async () => {
  await busy('st', [{}, {}, { error: 'It broke.' }, {}]);
  for (const t of ['Two', 'Three', 'Four', 'Five']) await add('st', t);
  await s.act('assistant.stop', { project: 'st' });
  await sleep(600);
  assert.deepEqual([await held('st'), s.asked('st').length], ['stopped', 1]);
  assert.match((await card('st')).status, /^Stopped\. 4 messages waiting$/);
  // The stopped one first
  await s.act('assistant.continue', { project: 'st' });
  await s.until('st', 'failed');
  assert.deepEqual(said('st').slice(2), ['Two', 'Three']);
  assert.deepEqual([await texts('st'), await held('st')], [['Four', 'Five'], 'failed']);
  // Or simply the next one
  await s.act('queue.next', { project: 'st' });
  await runs('st', 6);
  await s.until('st', 'done');
  assert.deepEqual(said('st').slice(4), ['Four', 'Five']);
  await assert.rejects(s.act('queue.next', { project: 'st' }), /No message is waiting/);
});
test('a lost connection: it waits, then all of them go on', async () => {
  await busy('p', [{ error: 'Connection error.' }, {}]);
  await add('p', 'Two');
  await add('p', 'Three');
  s.go('p');
  await runs('p', 4);
  await s.until('p', 'done');
  assert.equal((await line('p')).length, 0);
  assert.match(s.asked('p')[2].prompt, /You were interrupted[^]*Two/);
  assert.equal(said('p')[3], 'Three');
});
test('an earlier message is edited while others wait: it goes first', async () => {
  await busy('e', [{}]);
  await add('e', 'Two');
  await s.act('assistant.stop', { project: 'e' });
  await s.act('assistant.edit', { project: 'e', text: 'One, better' });
  await runs('e', 3);
  await s.until('e', 'done');
  assert.deepEqual(said('e'), ['One', 'One, better', 'Two']);
});
test('the assistant, the state of the video and the files count when it starts', async () => {
  await busy('w', [{}]);
  fs.mkdirSync(s.video('w') + '/assets', { recursive: true });
  for (const f of ['a', 'b']) fs.writeFileSync(`${s.video('w')}/assets/${f}.txt`, f);
  await add('w', 'Two', { files: ['assets/a.txt', 'assets/b.txt'] });
  await add('w', 'Three', { model: 'haiku' });
  await assert.rejects(add('w', 'x', { files: ['../../x'] }), /./);
  await assert.rejects(add('w', 'x', { with: 'nobody' }), /./);
  fs.rmSync(s.video('w') + '/assets/a.txt');
  await s.act('assistant.choose', { project: 'w', model: 'sonnet' });
  await s.act('text.write', { project: 'w', file: 'PLAN.md', text: 'Changed while it waits\n' });
  s.go('w');
  await runs('w', 3);
  await s.until('w', 'done');
  const [, two, three] = s.asked('w');
  assert.deepEqual([two.model, three.model], ['sonnet', 'haiku']);
  assert.match(two.prompt, /for this: assets\/b\.txt/);
  assert.ok(
    (await s.act('versions.list', { project: 'w' })).versions.some(v => v.name === 'Before "Two"'),
    'the state before it is kept',
  );
});
test('one that cannot start says why and holds the others', async () => {
  await busy('x', [{}]);
  await add('x', 'Two');
  await add('x', 'Three');
  // As if the assistant it was written for does not exist any more
  const f = s.dir + '/data/chats/x.json',
    j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.queue[0].with = 'gone';
  fs.writeFileSync(f, JSON.stringify(j));
  s.go('x');
  const r = await s.until('x', 'failed');
  assert.match(r.error, /no such assistant/);
  assert.deepEqual([await texts('x'), await held('x')], [['Three'], 'failed']);
  await s.act('queue.next', { project: 'x' });
  await s.until('x', 'done');
  assert.deepEqual(said('x'), ['One', 'Three']);
});
test('two projects, one place: both queues are worked on in turns', async () => {
  await s.act('settings.set', { name: 'studio.assistants', value: 1 });
  try {
    await busy('t1', [{ wait: 60 }]);
    await create('t2');
    s.does('t2', { wait: 60 });
    await add('t2', 'One');
    for (const n of ['t1', 't2']) for (const t of ['Two', 'Three']) await add(n, t);
    s.go('t1');
    await runs('t1', 3);
    await runs('t2', 3);
    for (const n of ['t1', 't2']) {
      await s.until(n, 'done');
      assert.deepEqual(said(n), ['One', 'Two', 'Three']);
    }
    const order = s
      .asked()
      .filter(x => /^t[12]$/.test(x.name))
      .map(x => x.name)
      .join(' ');
    assert.notEqual(order, 't1 t1 t1 t2 t2 t2', 'nobody waits for a whole queue');
  } finally {
    await s.act('settings.set', { name: 'studio.assistants', value: 3 });
  }
});
test('a new conversation empties it, and there is an end', async () => {
  await busy('n');
  for (let i = 1; i <= 50; i++) await add('n', 'M' + i);
  await assert.rejects(add('n', 'One too many'), /already 50/);
  assert.equal(await texts('n').then(l => l.at(-1)), 'M50');
  await s.act('assistant.stop', { project: 'n' });
  await s.act('assistant.clear', { project: 'n' });
  assert.deepEqual(await texts('n'), []);
  await sleep(500);
  assert.equal(s.asked('n').length, 1);
});
test('the assistant cannot give itself work', async () => {
  await busy('self');
  const cli = env => {
    try {
      return execFileSync(
        process.execPath,
        [ROOT + '/video.mjs', 'do', 'assistant.ask', '{"project":"self","text":"More","queue":true}'],
        { env: { ...s.env, ...env }, stdio: 'pipe' },
      ).toString();
    } catch (e) {
      return String(e.stderr) + e.stdout;
    }
  };
  assert.match(cli({ STUDIO_AI: '1' }), /Only the user can add/);
  assert.match(cli({}), /"queued": 1/);
  s.go('self');
  await runs('self', 2);
});
test('the computer stops: the queue goes on afterwards', async () => {
  await busy('r', [{ wait: 100 }]);
  await add('r', 'Two');
  await add('r', 'Three');
  kill(s);
  await sleep(300);
  s.go('r');
  await s.launch();
  await s.when(() => said('r').includes('Three'), 'the last one', 30000);
  await s.until('r', 'done');
  assert.deepEqual(said('r').slice(-2), ['Two', 'Three']);
});
for (const [name, start, on, how] of [
  ['Chromium', browser, true, { side: true }],
  ['Firefox', firefox, hasFirefox(), { side: true }],
  ['a phone', browser, true, { touch: true }],
])
  test('the queue in ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'pq-' + name.at(-1).toLowerCase(),
      phone = name === 'a phone';
    await create(n);
    await create(n + '2');
    s.does(n, [{ hold: true, steps: ['one'] }, { answer: 'Red or blue?' }, { wait: 300 }]);
    const { p, errors, close } = await start(`${s.url}/#/${n}`, how),
      row = i => p.locator('.queue li').nth(i),
      list = () => p.$$eval('.queue li p', l => l.map(e => e.textContent)),
      shows = async l =>
        s.when(async () => JSON.stringify(await list()) === JSON.stringify(l), 'the queue shows ' + l.join(', ')),
      send = async x => {
        await p.fill('#say textarea', x);
        await p.press('#say textarea', 'Enter');
        await p.waitForFunction(() => !document.querySelector('#say textarea').value);
      },
      t = p.getByLabel('Change the waiting message');
    try {
      if (phone) await p.click('#toggleterm');
      assert.ok(!(await p.locator('.queue').isVisible()));
      await send('One');
      await p.locator('.msg .working').waitFor();
      await runs(n, 1);
      for (const x of ['Two', 'Three', 'Four', 'Five']) await send(x);
      await shows(['Two', 'Three', 'Four', 'Five']);
      assert.match(await p.textContent('.queue [role=status]'), /^4 messages waiting$/);
      assert.ok(!(await p.getByRole('button', { name: 'Continue queue' }).isVisible()));
      // Stop and Send beside each other at the edge, on one line with the others
      await p.fill('#say textarea', 'x');
      const b = await p.$$eval('#say .row > button', l =>
        l
          .filter(e => e.checkVisibility())
          .map(e => (({ top, height, left, right }) => ({ top, height, left, right }))(e.getBoundingClientRect())),
      );
      const edge = await p.$eval('#say .row', e => e.getBoundingClientRect().right);
      assert.equal(b.length, 5);
      assert.ok(edge <= (await p.evaluate(() => innerWidth)), 'Send is on the screen');
      assert.ok(
        b.every(q => Math.abs(q.top - b[0].top) < 0.6 && Math.abs(q.height - b[0].height) < 0.6),
        JSON.stringify(b),
      );
      assert.ok(Math.abs(b[4].right - edge) < 1 && Math.abs(b[4].left - b[3].right - 6) < 1, JSON.stringify([b, edge]));
      assert.ok(b.slice(1).every((q, i) => q.left >= b[i].right));
      await p.fill('#say textarea', '');
      await p.shot?.('queue-' + n);
      // Change, move, delete
      assert.ok(await row(0).getByRole('button', { name: 'Move up' }).isDisabled());
      await row(2).getByRole('button', { name: 'Edit' }).click();
      assert.equal(await t.inputValue(), 'Four');
      await t.fill('Four, better');
      await sleep(1200); // the regular look for news
      assert.ok(await t.evaluate(e => e === document.activeElement));
      await p.shot?.('queue-edit-' + n);
      await t.press('Enter');
      await shows(['Two', 'Three', 'Four, better', 'Five']);
      await row(2).getByRole('button', { name: 'Move up' }).click();
      await shows(['Two', 'Four, better', 'Three', 'Five']);
      assert.ok(
        await row(1)
          .getByRole('button', { name: 'Move up' })
          .evaluate(e => e === document.activeElement),
        'pressed again it goes on up',
      );
      await row(2).getByRole('button', { name: 'Delete' }).click();
      await shows(['Two', 'Four, better', 'Five']);
      assert.deepEqual(await texts(n), ['Two', 'Four, better', 'Five']);
      await row(1).getByRole('button', { name: 'Edit' }).click();
      await t.fill('Never mind');
      await t.press('Escape');
      await shows(['Two', 'Four, better', 'Five']);
      // Another project has a queue of its own, and what is being typed stays
      await row(2).getByRole('button', { name: 'Edit' }).click();
      await t.fill('Five, half');
      await p.goto(`${s.url}/#/${n}2`);
      await p.waitForFunction(() => document.querySelector('.queue').hidden);
      await p.goto(`${s.url}/#/${n}`);
      await t.waitFor();
      assert.equal(await t.inputValue(), 'Five, half');
      await t.press('Escape');
      // One that starts while it is changed
      await row(0).getByRole('button', { name: 'Edit' }).click();
      await t.fill('Two, too late');
      s.go(n);
      await p.waitForFunction(() => /Two, too late/.test(document.querySelector('#say textarea').value));
      await p.getByText('Red or blue?').waitFor();
      assert.match(await p.textContent('.queue [role=status]'), /^2 messages waiting, until you answer$/);
      await p.shot?.('queue-held-' + n);
      await p.fill('#say textarea', '');
      // Continue without an answer
      await p.getByRole('button', { name: 'Continue queue' }).click();
      await runs(n, 4);
      await s.until(n, 'done');
      await p.waitForFunction(() => document.querySelector('.queue').hidden);
      assert.deepEqual(said(n), ['One', 'Two', 'Four, better', 'Five']);
      // Many and long ones: the conversation and the field stay in view
      fs.rmSync(`${s.dir}/fake/go-${n}`);
      s.does(n, { hold: true });
      await send('Long');
      for (let i = 0; i < 12; i++) await add(n, `${i} ` + 'a long message '.repeat(20) + 'x'.repeat(90));
      await p.waitForFunction(() => document.querySelectorAll('.queue li').length === 12);
      const m = await p.evaluate(() => {
        const q = x => document.querySelector(x).getBoundingClientRect();
        return {
          talk: q('#talk').height,
          queue: q('.queue'),
          field: q('#say textarea').bottom,
          tools: [...document.querySelectorAll('.queue .tools')].every(
            e => e.getBoundingClientRect().right <= q('.queue').right,
          ),
          wide: [...document.querySelectorAll('#chat *')].every(
            e => !e.checkVisibility() || e.getBoundingClientRect().right <= innerWidth,
          ),
          high: innerHeight,
        };
      });
      assert.ok(m.talk > 120 && m.field < m.high && m.tools && m.wide, JSON.stringify(m));
      await p.shot?.('queue-many-' + n);
      await s.act('assistant.stop', { project: n });
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
