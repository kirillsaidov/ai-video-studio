// Videos with any name: the id made from it, commands and AI with both, and only the name on every page
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFile } from 'child_process';
import { browser, firefox, hasFirefox, ROOT, sleep } from './helpers.mjs';
import { make } from './work.mjs';
import * as L from '../engine/lib.mjs';
import * as A from '../engine/actions.mjs';
// Answers without the state of the request
const s = await make({ 'schedule.on': true }),
  plain = ({ status, ...x }) => x,
  J = f => JSON.parse(fs.readFileSync(f, 'utf8')),
  create = (name, x) => s.act('projects.create', { name, ...x }),
  of = async id => (await s.act('projects.list', { state: 'all' })).projects.find(p => p.name === id),
  cli = (...a) =>
    new Promise(ok =>
      execFile(process.execPath, [ROOT + '/video.mjs', ...a], { env: s.env }, (e, out, err) =>
        ok({ code: e ? e.code : 0, out, err }),
      ),
    );
test('an id from any name', () => {
  for (const [name, id] of [
    ['Learn D in 30 minutes', 'learn-d-in-30-minutes'],
    ['Изучаем D за 30 минут', 'izuchaem-d-za-30-minut'],
    ['Йога: щётка и объём', 'yoga-shchyotka-i-obyom'],
    ['Қазақ тілі', 'qazaq-tili'],
    ['Їжак і ґанок', 'yizhak-i-ganok'],
    ['Μαθαίνω ούτε', 'mathaino-oute'],
    ['Café Über Łódź', 'cafe-uber-lodz'],
    ["Don't panic", 'dont-panic'],
    ['../x', 'x'],
    ['2024', '2024'],
    ['日本 Docker 入門', 'docker'],
    ['学习 D', ''],
    ['第3集', ''],
    ['مرحبا', ''],
    ['🎬', ''],
    ['x'.repeat(100), 'x'.repeat(50)],
  ])
    assert.equal(L.slug(name), id, name);
  for (const bad of ['', '  ', 'a\u0000b', 'a\u202eb', '\u200b', 'x'.repeat(101), null])
    assert.throws(() => L.checkName(bad), undefined, JSON.stringify(bad));
  assert.equal(L.checkName('  A \n b '), 'A b');
  assert.equal(L.checkName('🎬'.repeat(100)), '🎬'.repeat(100));
});
test('created, taken, renamed', async () => {
  const x = await create('Изучаем D');
  assert.deepEqual([x.name, x.title], ['izuchaem-d', 'Изучаем D']);
  await assert.rejects(create('изучаем  d'), /"изучаем d" already exists/);
  assert.equal((await create('Izuchaem D')).name, 'izuchaem-d-2', 'another name, the same id');
  assert.match((await create('学习')).name, /^video-[0-9a-f]{6}$/);
  assert.match((await create('../../etc')).path, /videos\/etc$/);
  // An archived one still has its name
  await s.act('projects.archive', { project: 'Izuchaem D' });
  await assert.rejects(create('izuchaem d'), /already exists/);
  await assert.rejects(s.act('projects.rename', { project: 'izuchaem-d', name: 'IZUCHAEM D' }), /already exists/);
  await s.act('projects.rename', { project: 'izuchaem-d', name: 'ИЗУЧАЕМ D' });
  assert.equal((await of('izuchaem-d')).title, 'ИЗУЧАЕМ D', 'its own name can be written in another way');
  await s.act('projects.rename', { project: 'izuchaem-d', name: 'Язык D' });
  assert.ok(fs.existsSync(s.video('izuchaem-d') + '/SCRIPT.md'));
  // Two at the same moment, from two programs
  const two = await Promise.all([cli('new', 'Same time'), cli('new', 'Same time'), cli('new', 'Same-time')]);
  assert.equal(two.filter(r => r.code === 0).length, 2, JSON.stringify(two));
  assert.ok(two.some(r => /already exists/.test(r.err)));
  assert.ok(fs.existsSync(s.video('same-time')) && fs.existsSync(s.video('same-time-2')));
  // From before there were names
  await create('older');
  const f = s.video('older') + '/project.json',
    { title, ...rest } = J(f);
  fs.writeFileSync(f, JSON.stringify(rest));
  assert.equal((await of('older')).title, 'older');
  fs.writeFileSync(f, JSON.stringify({ ...rest, title: { a: 1 } }));
  assert.equal((await of('older')).title, 'older');
});
test('copies, trash, export and import, versions', async () => {
  const id = (await create('Поход: день 1/2')).name;
  assert.deepEqual(plain(await s.act('projects.duplicate', { project: id })), {
    project: 'pokhod-den-1-2-copy',
    title: 'Поход: день 1/2 (copy)',
  });
  assert.equal((await s.act('projects.duplicate', { project: id })).title, 'Поход: день 1/2 (copy) (2)');
  const long = (await create('ю'.repeat(100))).name;
  for (let i = 0; i < 2; i++)
    assert.ok([...(await s.act('projects.duplicate', { project: long })).title].length <= 100);
  // Its name was taken while it was in the trash
  const { id: gone } = await s.act('projects.trash', { project: id });
  assert.equal((await s.act('trash.list', {})).items[0].title, 'Поход: день 1/2');
  await create('Поход: день 1/2');
  assert.deepEqual(plain(await s.act('trash.restore', { id: gone })), {
    project: id + '-2',
    title: 'Поход: день 1/2 (2)',
  });
  const r = await fetch(`${s.url}/api/projects/${id}/bundle/project`),
    z = new Uint8Array(await r.arrayBuffer());
  assert.match(
    decodeURIComponent(r.headers.get('content-disposition')),
    /filename\*=UTF-8''Поход день 1 2-project\.zip/,
  );
  const back = await s.api('import', z);
  assert.equal(back.title, 'Поход: день 1/2 (3)');
  await s.act('projects.rename', { project: back.name, name: 'Another' });
  await s.act('projects.trash', { project: id });
  assert.equal((await s.api('import', z)).title, 'Поход: день 1/2');
  // An older version keeps the present name
  const v = await s.act('versions.save', { project: 'Another', name: 'First' });
  await s.act('project.set', { project: 'Another', options: { pace: 170 } });
  await s.act('projects.rename', { project: 'Another', name: 'Newest' });
  await s.act('versions.restore', { project: 'Newest', version: v.id, confirm: true });
  const saved = async () => (await s.api('projects/' + back.name)).saved.changed;
  assert.equal(await saved(), false);
  await s.act('projects.rename', { project: 'Newest', name: 'Newest one' });
  assert.equal(await saved(), false, 'a new name is nothing to save');
  const now = J(s.video(back.name) + '/project.json');
  assert.deepEqual([now.title, now.wpm], ['Newest one', 140]);
});
test('videos of a deleted user keep their names', async () => {
  const s = await make({}, { ADMIN_PANEL: 'on' }),
    run = (user, ...a) =>
      new Promise(ok =>
        execFile(
          process.execPath,
          [ROOT + '/video.mjs', ...a],
          { env: { ...s.env, STUDIO_USER: user } },
          (e, out, err) => ok(e ? err : out),
        ),
      );
  fs.writeFileSync(
    s.dir + '/data/users.json',
    JSON.stringify({
      users: [
        { id: '', login: 'admin', role: 'admin' },
        { id: 'bob', login: 'bob', role: 'user', rights: {} },
      ],
    }),
  );
  await run('', 'new', 'Горы');
  await run('bob', 'new', 'Горы');
  await run('bob', 'new', '🎬'.repeat(100));
  const r = JSON.parse(await run('', 'do', 'users.delete', '{"id":"bob","projects":"give"}', '--yes'));
  assert.deepEqual(r.moved.toSorted(), ['Горы (2)', '🎬'.repeat(100)].toSorted());
  assert.match(await run('', 'list'), /^gory-2 {2}Горы \(2\)$/m);
  // A long name is cut for the file, not in the middle of a letter
  const { file } = JSON.parse(await run('', 'do', 'projects.export', JSON.stringify({ project: '🎬'.repeat(100) })));
  assert.ok(fs.existsSync(file) && /\/(🎬)+\.zip$/u.test(file), file);
});
test('commands, AI and other apps use the name or the id', async () => {
  await create('Вулканы');
  await s.act('publish.set', { project: 'вулканы', title: 'Volcanoes explained' });
  const p = await of('vulkany');
  assert.deepEqual([p.title, p.youtube], ['Вулканы', 'Volcanoes explained']);
  assert.match((await cli('list')).out, /^vulkany {2}Вулканы$/m);
  assert.match((await cli('times', 'Вулканы')).out, /Opening/);
  assert.match((await cli('times', 'Nothing')).err, /No video called "Nothing"/);
  assert.equal(JSON.parse((await cli('do', 'projects.get', '{"project":"ВУЛКАНЫ"}')).out).name, 'vulkany');
  for (const search of ['вулкан', 'vulkany', 'volcanoes'])
    assert.deepEqual(
      (await s.act('projects.list', { search })).projects.map(p => p.name),
      ['vulkany'],
      search,
    );
  await assert.rejects(s.act('projects.get', { project: 'none' }), /vulkany \("Вулканы"\)/);
  const { token } = await s.act('connections.create', { name: 'App' }),
    mcp = async (name, args) =>
      (
        await fetch(s.url + '/mcp', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + token,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
        })
      ).text();
  assert.match(await mcp('get_project', { project: 'Вулканы' }), /vulkany/);
  assert.match(await mcp('upload_file', { project: 'Вулканы', name: 'a.txt', text: 'Hi' }), /a\.txt/);
  assert.ok(fs.readdirSync(s.video('vulkany'), { recursive: true }).some(f => String(f).endsWith('a.txt')));
  // The assistant is told both, and a new name does not end its conversation
  s.does('vulkany', { hold: true });
  await s.act('assistant.ask', { project: 'vulkany', text: 'Go' });
  await s.when(() => s.asked('vulkany').length, 'the start');
  assert.match(s.asked('vulkany')[0].args.join(' '), /the video "Вулканы" open\. Its id, for commands, is vulkany/);
  await s.act('projects.rename', { project: 'vulkany', name: 'Вулканы и лава' });
  assert.equal((await s.act('work.list', {})).cards.find(c => c.project === 'vulkany').name, 'Вулканы и лава');
  s.go('vulkany');
  await s.until('vulkany', 'done');
  s.does('vulkany', {});
  await s.act('assistant.ask', { project: 'vulkany', text: 'More' });
  await s.until('vulkany', 'done');
  assert.equal(s.asked('vulkany')[1].session, 'session-vulkany');
});
test('scheduled videos: named after the order, and only their own by its name', async () => {
  s.does('kofe', { hold: true });
  const order = { title: 'Кофе', brief: 'Short', kind: 'script', when: { type: 'now' } };
  await s.act('schedule.add', { order });
  await s.when(() => s.asked('kofe').length, 'its start');
  assert.equal((await of('kofe')).title, 'Кофе');
  assert.equal((await s.act('schedule.list', {})).runs[0].name, 'Кофе');
  s.does('kofe-2', { hold: true });
  await s.act('schedule.add', { order });
  await s.act('schedule.stop', { id: (await s.act('schedule.list', {})).runs.find(r => r.name === 'Кофе').id });
  await s.when(async () => (await of('kofe-2'))?.title === 'Кофе (2)', 'the second');
  const env = { ...s.env, STUDIO_RUN: '1', STUDIO_PROJECT: 'kofe' },
    go = (...a) =>
      new Promise(ok =>
        execFile(process.execPath, [ROOT + '/video.mjs', ...a], { env }, (e, out, err) => ok(e ? err : 'fine')),
      );
  assert.equal(await go('times', 'Кофе'), 'fine');
  assert.match(await go('times', 'Вулканы и лава'), /Only the video/);
  assert.equal(await go('do', 'project.set', '{"project":"Кофе","options":{"pace":150}}'), 'fine');
  assert.match(await go('do', 'project.set', '{"project":"Вулканы и лава","options":{"pace":150}}'), /not possible/);
  assert.ok(A.byName(A.ACTIONS['projects.get'], { project: 'zz' }).project === 'zz');
});
for (const [who, start, on, how] of [
  ['Chromium', browser, true, {}],
  ['Firefox', firefox, hasFirefox(), {}],
  ['a phone', browser, true, { touch: true }],
])
  test('only the name is seen in ' + who, { skip: !on && 'Firefox is not installed' }, async () => {
    const phone = who === 'a phone',
      word = { Chromium: 'Хром', Firefox: 'Лиса', 'a phone': 'Телефон' }[who],
      name = `${word}: D <b>за</b> 30 минут`,
      id = L.slug(name),
      { p, errors, close } = await start(s.url + '/', how),
      // The id is nowhere in what can be read, pointed at or heard
      hidden = async (where, text = name) => {
        const t = await p.evaluate(() =>
          [document.title, document.body.innerText]
            .concat([...document.querySelectorAll('[title],[aria-label]')].map(e => `${e.title} ${e.ariaLabel}`))
            .join('\n'),
        );
        assert.ok(t.includes(text), `${where}: the name is there`);
        assert.ok(!t.includes(id), `${where}: ${t.split('\n').find(l => l.includes(id))}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where + ' fits');
      },
      card = () => p.locator(`#cards li[data-name="${id}"]`),
      menu = async t => {
        await card().locator('.iconbtn').click();
        await p.locator('[role=menuitem]', { hasText: t }).click();
      },
      answer = t => p.locator('dialog.question button', { hasText: t }).click();
    try {
      await p.click('#new');
      await p.waitForSelector('#nopts .opts');
      await p.fill('#nname', name);
      await p.click('#ncreate');
      await p.waitForURL(u => u.hash === '#/' + id);
      await p.waitForSelector('#title:not(:empty)');
      assert.equal(await p.textContent('#title'), name);
      await hidden('an open video');
      assert.equal(await p.title(), name + ' · Video studio');
      for (const v of ['project', 'publish']) {
        if (await p.locator(`[data-view=${v}]`).isVisible()) await p.click(`[data-view=${v}]`);
        else await p.evaluate(v => document.querySelector(`[data-view=${v}]`).click(), v);
        await p.waitForSelector(`#${v} h2, #${v} input`);
        if (v === 'publish') assert.equal(await p.getAttribute('#publish input[placeholder]', 'placeholder'), name);
        else if (await p.getByRole('button', { name: 'Show files' }).count()) await hidden('its Project page');
      }
      await p.goto(s.url + '/#/');
      await card().waitFor();
      await hidden('Videos');
      await p.shot?.('names-' + who.replace(' ', '-'));
      // Renaming keeps the address
      await menu('Rename');
      assert.equal(await p.inputValue('dialog.question input'), name);
      const next = `${word} и очень длинное имя, которое не помещается ни в одну строку этой страницы`;
      await p.fill('dialog.question input', next);
      await answer('Rename');
      await card().locator('b', { hasText: next }).waitFor();
      await hidden('a long name', next);
      for (const how of phone ? [] : ['List', 'Grid']) {
        await p.click(`#how [aria-label=${how}]`);
        await card().waitFor();
        const [b, li] = await card().evaluate(e =>
          [e.querySelector('b'), e].map(x => x.getBoundingClientRect().toJSON()),
        );
        assert.ok(b.right <= li.right + 1 && b.width > 60 && b.height < 60, how + JSON.stringify([b, li]));
        await p.shot?.('names-long-' + how);
      }
      await p.fill('#find', word.toLowerCase() + ' длинное');
      await p.waitForFunction(() => document.querySelectorAll('#cards li[data-name]').length === 1);
      await p.fill('#find', '');
      // Work, its message, and the top of the page with a long name
      s.does(id, { answer: 'Done.', wait: 400 });
      await s.act('assistant.ask', { project: id, text: 'Go' });
      await p.locator('#toast', { hasText: `New reply in "${next}"` }).waitFor();
      await p.goto(s.url + '/#tasks');
      await p.locator('#worklist b', { hasText: next }).waitFor();
      await hidden('Work', next);
      await p.shot?.('names-work-' + who.replace(' ', '-'));
      await p.goto(s.url + '/#/' + id);
      await p.waitForSelector('#title:not(:empty)');
      await hidden('a long name on top', next);
      const over = await p.$$eval('#top > *', l =>
        l
          .map(e => e.getBoundingClientRect())
          .filter(r => r.width && (r.right > innerWidth + 1 || r.left < 0))
          .map(r => [r.left, r.right]),
      );
      assert.deepEqual(over, []);
      if (phone) {
        const l = await p.$$eval('#title, #make, #toggleterm', l => l.map(e => e.getBoundingClientRect().toJSON()));
        const y = l.map(r => r.top + r.height / 2);
        assert.ok(Math.max(...y) - Math.min(...y) < 5 && l[0].width > 40, JSON.stringify(l));
      }
      await p.shot?.('names-top-' + who.replace(' ', '-'));
      // Renamed by a command while it is open
      await s.act('projects.rename', { project: id, name: word + ' 2' });
      await p.waitForFunction(t => document.querySelector('#title').textContent === t, word + ' 2');
      assert.equal(await p.title(), word + ' 2 · Video studio');
      // Trash
      await p.goto(s.url + '/#/');
      await card().waitFor();
      await menu('Delete');
      await p.locator('dialog.question h2', { hasText: `Delete "${word} 2"?` }).waitFor();
      await answer('Move to trash');
      await p.locator('#toast', { hasText: `"${word} 2" is in the trash.` }).waitFor();
      await p.goto(s.url + '/#in/trash').catch(() => {});
      await s.act('trash.restore', { id: (await s.act('trash.list', {})).items.find(t => t.name === id).id });
      assert.equal((await of(id)).title, word + ' 2');
      await sleep(50);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
