// Changing an earlier message and sending it again: what is below it goes, the assistant forgets it, and the video can go back too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, firefox, hasFirefox, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make({ 'assistant.model': 'acme/think' }),
  last = n => s.asked(n).at(-1),
  raw = n => JSON.parse(fs.readFileSync(`${s.dir}/data/chats/${n}.json`)),
  talk = async n => (await s.act('assistant.history', { project: n })).messages,
  mine = async n => (await talk(n)).filter(m => m.role === 'user'),
  texts = async n => (await mine(n)).map(m => m.text),
  point = x => x.args[x.args.indexOf('--resume-session-at') + 1],
  cut = x => x.args.includes('--resume-session-at'),
  file = (n, f) => s.video(n) + '/' + f,
  read = (n, f) => fs.readFileSync(file(n, f), 'utf8'),
  edit = async (n, x = {}, end = 'done') => {
    const r = await s.act('assistant.edit', { project: n, ...x });
    await s.until(n, end);
    return r;
  };
const say = async (n, text, x) => {
  await s.act('assistant.ask', { project: n, text, ...x });
  return s.until(n, 'done');
};
test('after Stop the message is changed, and nothing of the first attempt is left', async () => {
  await s.act('projects.create', { name: 'e' });
  s.does('e', [{ answer: 'First.' }, { hold: true, steps: ['one'] }, { answer: 'Better.' }, {}]);
  await say('e', 'Remember the lake');
  await s.act('assistant.ask', { project: 'e', text: 'Write aboot tea' });
  await s.when(() => s.asked('e').length === 2, 'the start');
  assert.ok((await talk('e')).every(m => !m.edit));
  await assert.rejects(s.act('assistant.edit', { project: 'e', text: 'No' }), /still working/);
  await s.act('assistant.stop', { project: 'e' });
  const [, u] = await mine('e');
  assert.equal(u.edit, true);
  assert.ok(!('before' in u) && !('spot' in u));
  const r = await edit('e', { id: u.id, text: 'Write about tea' });
  assert.equal(r.removed, 2);
  assert.deepEqual(await texts('e'), ['Remember the lake', 'Write about tea']);
  assert.equal((await talk('e')).at(-1).answer, 'Better.');
  // The same conversation, from the answer before it
  assert.deepEqual(
    [last('e').session, point(last('e')), last('e').prompt],
    ['session-e', 'point-0', 'Write about tea'],
  );
  // From then on simply its end
  await say('e', 'Next');
  assert.ok(!cut(last('e')));
  assert.equal(last('e').session, 'session-e');
});
test('any earlier message, the first one too, and the same text again', async () => {
  await s.act('projects.create', { name: 'm' });
  for (const t of ['One', 'Two', 'Three', 'Four']) await say('m', t);
  const l = await mine('m');
  assert.equal((await edit('m', { id: l[2].id, text: 'Three, but shorter' })).removed, 4);
  assert.deepEqual(await texts('m'), ['One', 'Two', 'Three, but shorter']);
  assert.equal(point(last('m')), 'point-1');
  // By the id of the reply, and without a text
  const reply = (await talk('m')).at(-1).id;
  await edit('m', { id: reply });
  assert.equal(last('m').prompt, 'Three, but shorter');
  await edit('m');
  assert.equal(last('m').prompt, 'Three, but shorter');
  await edit('m', { id: l[0].id, text: 'New' });
  assert.deepEqual([last('m').session, last('m').prompt, cut(last('m'))], [undefined, 'New', false]);
  assert.deepEqual(await texts('m'), ['New']);
  await assert.rejects(s.act('assistant.edit', { project: 'm', id: l[3].id, text: 'x' }), /no longer in/);
  await assert.rejects(s.act('assistant.edit', { project: 'm', text: '  ' }), /Write what/);
  await assert.rejects(s.act('assistant.edit', { project: 'nobody', text: 'x' }), /no project/i);
});
test('without a place to go back to, a new session is told what was said', async () => {
  await s.act('projects.create', { name: 'o' });
  await say('o', 'First question');
  await say('o', 'Second question');
  // As before this was possible: no place was noted
  const x = raw('o');
  for (const m of x.messages) delete m.spot;
  fs.writeFileSync(`${s.dir}/data/chats/o.json`, JSON.stringify(x));
  await edit('o', { text: 'Another question' });
  assert.equal(last('o').session, undefined);
  assert.match(last('o').prompt, /User: First question[^]*Another question$/);
  assert.doesNotMatch(last('o').prompt, /Second question/);
  // The place is gone, for example because Claude shortened the conversation
  await s.act('projects.create', { name: 'np' });
  s.does('np', { nopoint: true });
  await say('np', 'First question');
  await say('np', 'Second question');
  await edit('np', { text: 'Another question' });
  const l = s.asked('np').slice(-2);
  assert.ok(cut(l[0]) && !cut(l[1]));
  assert.equal(l[1].session, undefined);
  assert.match(l[1].prompt, /User: First question[^]*Another question$/);
  assert.doesNotMatch(l[1].prompt, /Second question/);
});
test('with two assistants, each forgets what it did after that message', async () => {
  await s.act('projects.create', { name: 'two' });
  await say('two', 'Claude one');
  await say('two', 'Open two', { with: 'opencode' });
  await say('two', 'Claude three');
  const l = await mine('two');
  // OpenCode took no part in what is removed, so it goes on as it was
  await edit('two', { id: l[2].id, text: 'Claude three again' });
  assert.equal(point(last('two')), 'point-0');
  assert.match(last('two').prompt, /Open two[^]*Claude three again$/);
  assert.equal(raw('two').sessions.opencode, 'o-two');
  await s.act('assistant.choose', { project: 'two', with: 'opencode' });
  await edit('two', { id: l[1].id, text: 'Open two again' });
  const x = last('two');
  assert.deepEqual([x.tool, x.session], ['opencode', undefined]);
  assert.match(x.prompt, /Claude one[^]*Open two again$/);
  assert.doesNotMatch(x.prompt, /Claude three/);
  assert.equal(raw('two').sessions.claude, 'session-two');
});
test('files stay, or are taken out', async () => {
  await s.act('projects.create', { name: 'f' });
  fs.mkdirSync(file('f', 'assets'), { recursive: true });
  for (const x of ['a', 'b']) fs.writeFileSync(file('f', `assets/${x}.txt`), 'x');
  await say('f', 'Look', { files: ['assets/a.txt', 'assets/b.txt'] });
  await edit('f', { text: 'Look again' });
  assert.match(last('f').prompt, /assets\/a\.txt, assets\/b\.txt/);
  await edit('f', { files: ['assets/b.txt'] });
  assert.match(last('f').prompt, /for this: assets\/b\.txt$/);
  await edit('f', { files: [] });
  assert.equal(last('f').prompt, 'Look again');
  await assert.rejects(s.act('assistant.edit', { project: 'f', files: ['../../x'] }), /./);
});
test('a program that does not end is ended, and writes nothing into the new conversation', async () => {
  await s.act('projects.create', { name: 'd' });
  s.does('d', [
    { deaf: true, late: true, wait: 7000 },
    { wait: 500, answer: 'New.' },
  ]);
  await s.act('assistant.ask', { project: 'd', text: 'Old' });
  await s.when(() => s.asked('d').length === 1, 'the start');
  await sleep(400);
  await s.act('assistant.stop', { project: 'd' });
  const pid = s.asked('d')[0].pid;
  await edit('d', { text: 'New' });
  assert.throws(() => process.kill(pid, 0), 'it is gone');
  await sleep(3500);
  assert.ok(!fs.existsSync(file('d', 'late.txt')));
  const l = await talk('d');
  assert.deepEqual([l.length, l[1].state, l[1].answer], [2, 'done', 'New.']);
  assert.equal(s.asked('d').length, 2, 'the old one did not start again');
});
test('two at once: one wins', async () => {
  await s.act('projects.create', { name: 'w' });
  s.does('w', { wait: 300 });
  await say('w', 'One');
  const r = await Promise.allSettled(['A', 'B', 'C'].map(text => s.act('assistant.edit', { project: 'w', text })));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  await s.until('w', 'done');
  assert.equal((await talk('w')).length, 2);
});
test('the video goes back only when it is wanted, and nothing is lost', async () => {
  await s.act('projects.create', { name: 'v' });
  const write = t => s.act('text.write', { project: 'v', file: 'PLAN.md', text: t }),
    saved = async () => (await s.act('versions.list', { project: 'v' })).changed,
    names = async () => (await s.act('versions.list', { project: 'v' })).versions.map(v => v.name);
  await write('Mine\n');
  await s.act('versions.save', { project: 'v', name: 'Good' });
  assert.equal(await saved(), false);
  await say('v', 'Do nothing');
  assert.ok(!(await mine('v'))[0].changed);
  assert.equal(await saved(), false);
  assert.deepEqual(
    (await names()).filter(n => /^Before/.test(n)),
    [],
    'the same state is not kept twice',
  );
  await write('Mine, longer\n');
  await say('v', 'Write a plan');
  assert.equal(await saved(), true, 'Save is still possible');
  assert.ok((await names()).includes('Before "Write a plan"'));
  await write('What the assistant wrote\n');
  await write('And what I changed\n');
  let u = (await mine('v')).at(-1);
  assert.equal(u.changed, true);
  // Not wanted: it stays, and the assistant knows that something may be there
  await edit('v', { id: u.id, text: 'Write a short plan' });
  assert.equal(read('v', 'PLAN.md'), 'And what I changed\n');
  assert.match(last('v').prompt, /^Write a short plan\n\n\(An earlier attempt/);
  await write('A second attempt\n');
  u = (await mine('v')).at(-1);
  await edit('v', { id: u.id, text: 'Write a tiny plan', restore: true });
  assert.equal(read('v', 'PLAN.md'), 'And what I changed\n');
  assert.equal(last('v').prompt, 'Write a tiny plan');
  const { versions } = await s.act('versions.list', { project: 'v' }),
    b = versions.find(v => v.name === 'Before going back');
  await s.act('versions.restore', { project: 'v', version: b.id });
  assert.equal(read('v', 'PLAN.md'), 'A second attempt\n');
  // Its state is no longer kept
  const x = raw('v');
  x.messages.at(-2).before = 'gone';
  fs.writeFileSync(`${s.dir}/data/chats/v.json`, JSON.stringify(x));
  assert.ok(!(await mine('v')).at(-1).changed);
  await assert.rejects(s.act('assistant.edit', { project: 'v', restore: true }), /no such version/i);
  assert.equal((await mine('v')).at(-1).text, 'Write a tiny plan', 'nothing was removed');
});
test('what the studio wrote is not edited', async () => {
  await s.act('projects.create', { name: 'c' });
  await s.act('script.edit', { project: 'c', op: 'change', scene: 1, sentence: 1, text: 'Quite another sentence.' });
  await s.act('script.check', { project: 'c' });
  await s.until('c', 'done');
  assert.ok(!(await mine('c'))[0].edit);
  await assert.rejects(s.act('assistant.edit', { project: 'c', text: 'x' }), /studio wrote/);
});
for (const [name, start, on, how] of [
  ['Chromium', browser, true, { side: true }],
  ['Firefox', firefox, hasFirefox(), { side: true }],
  ['a phone', browser, true, { touch: true }],
])
  test('editing in ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'pe-' + name.at(-1).toLowerCase(),
      phone = name === 'a phone';
    await s.act('projects.create', { name: n });
    await s.act('projects.create', { name: n + '2' });
    const { p, errors, close } = await start(`${s.url}/#/${n}`, how),
      t = p.getByLabel('Change the message'),
      pen = i => p.locator('.msg.user').nth(i).getByRole('button', { name: 'Edit message' }),
      opens = () => phone && p.click('#toggleterm'),
      send = async x => {
        await p.fill('#say textarea', x);
        await p.click('#say .send');
      },
      // The buttons below the field: one height, one middle line, even gaps, the same distance to the field
      line = async what => {
        const m = await p.evaluate(() => {
          const q = e => e.getBoundingClientRect(),
            f = q(document.querySelector('#say textarea')),
            row = document.querySelector('#say .row');
          return {
            f: f.bottom,
            right: q(row).right,
            b: [...row.querySelectorAll('button')]
              .filter(e => e.offsetParent)
              .map(e => (({ top, height, left, right }) => ({ top, height, left, right }))(q(e))),
          };
        });
        const near = (a, b, d = 0.6) => Math.abs(a - b) <= d;
        assert.ok(m.b.length >= 4, what);
        for (const b of m.b) {
          assert.ok(near(b.height, m.b[0].height) && near(b.top, m.b[0].top), what + JSON.stringify(m));
          assert.ok(b.top - m.f > 5 && b.top - m.f < 12, what + JSON.stringify(m));
        }
        const gaps = m.b.slice(1).map((b, i) => b.left - m.b[i].right);
        // One wide gap, between the choices and the buttons at the edge
        assert.ok(
          gaps.filter(g => !near(g, gaps[0], 1)).length <= 1 && Math.min(...gaps) >= gaps[0] - 1,
          what + JSON.stringify(gaps),
        );
        assert.ok(near(m.b.at(-1).right, m.right, 1), what + ' ends at the edge ' + JSON.stringify(m));
      };
    try {
      await opens();
      s.does(n, [{ answer: 'First.' }, { hold: true, steps: ['one'] }, { wait: 900, answer: 'Better.' }, {}]);
      await p.locator('#say .perm').waitFor();
      await line('idle');
      await send('Remember the lake');
      await p.getByText('First.', { exact: true }).waitFor();
      await send('Write aboot tea');
      await p.locator('.msg .working').waitFor();
      await s.when(() => s.asked(n).length === 2, 'the start');
      await line('at work');
      await p.shot?.('row-' + n);
      assert.equal(await p.locator('.msg .edit').count(), 0);
      await p.locator('#say').getByRole('button', { name: 'Stop' }).click();
      const beside = p.locator('.msg.ai .answers').getByRole('button', { name: 'Edit message' });
      await beside.waitFor();
      // With the mouse it shows up over the message; with a finger it is always there
      const seen = () => pen(0).evaluate(e => +getComputedStyle(e).opacity);
      if (!phone) {
        await p.mouse.move(2, 2);
        assert.equal(await seen(), 0);
        await p.locator('.msg.user').first().hover();
      }
      assert.equal(await seen(), 1);
      await p.shot?.('pen-' + n);
      await beside.click();
      assert.equal(await t.inputValue(), 'Write aboot tea');
      assert.ok(await t.evaluate(e => e === document.activeElement));
      assert.equal(await p.getByText('Also take back the changes').isVisible(), false);
      // Escape puts it back as it was
      await t.fill('Something else');
      await t.press('Escape');
      await p.getByText('Write aboot tea', { exact: true }).waitFor();
      assert.equal(await t.count(), 0);
      assert.ok(await pen(1).evaluate(e => e === document.activeElement), 'the keyboard stays where it was');
      // What is typed survives the regular look for news, another project, and a change of the video
      await p.keyboard.press('Enter');
      await t.fill('Write about tea');
      await s.act('text.write', { project: n, file: 'PLAN.md', text: 'By the assistant\n' });
      const box = p.getByRole('checkbox', { name: /Also take back/ });
      await box.waitFor({ timeout: 9000 });
      assert.equal(await box.isChecked(), false);
      assert.equal(await t.inputValue(), 'Write about tea');
      await p.shot?.('edit-' + n);
      const fits = await p.evaluate(() => {
        const q = e => e.getBoundingClientRect(),
          b = q(document.querySelector('#talk'));
        return [...document.querySelectorAll('.editing, .editing *')]
          .filter(e => e.offsetParent)
          .every(e => q(e).left >= b.left - 1 && q(e).right <= b.right + 1);
      });
      assert.ok(fits);
      await p.goto(`${s.url}/#/${n}2`);
      await p.waitForFunction(() => !document.querySelector('.editing'));
      await p.goto(`${s.url}/#/${n}`);
      await t.waitFor();
      assert.equal(await t.inputValue(), 'Write about tea');
      await box.check();
      await t.press('Enter');
      await p.locator('.msg .working').waitFor();
      assert.equal(await p.getByText('aboot').count(), 0);
      await p.getByText('Better.', { exact: true }).waitFor();
      assert.equal(await p.locator('.msg').count(), 4);
      assert.ok(!fs.existsSync(file(n, 'PLAN.md')) || !/By the assistant/.test(read(n, 'PLAN.md')));
      assert.equal(point(last(n)), 'point-0');
      // The first one, with much text, and a problem while sending
      await p.locator('.msg.user').first().hover();
      await pen(0).click();
      await t.fill('Long text. '.repeat(200) + 'averyveryverylongwordwithoutanyspace'.repeat(8));
      const h = await t.evaluate(e => [e.offsetHeight, e.scrollWidth <= e.clientWidth + 1]);
      assert.ok(h[0] <= 322 && h[1], String(h));
      await p.route('**/api/do/assistant.edit', r => r.abort());
      await t.press('Enter');
      await p.locator('.editing .bad').waitFor();
      assert.match(await t.inputValue(), /^Long text/);
      await p.unroute('**/api/do/assistant.edit');
      await t.fill('Short');
      await p.locator('.editing').getByRole('button', { name: 'Send' }).click();
      await p.waitForFunction(() => document.querySelectorAll('.msg').length === 2);
      assert.deepEqual(await texts(n), ['Short']);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      // A narrow and a wide panel
      if (!phone)
        for (const w of [300, 760]) {
          await p.evaluate(w => document.querySelector('#work').style.setProperty('--side', w + 'px'), w);
          await line('width ' + w);
        }
      assert.deepEqual(
        errors.filter(e => !/assistant\.edit|Failed to (load|fetch)|NetworkError|ERR_FAILED/.test(e)),
        [],
      );
    } finally {
      await close();
    }
  });
