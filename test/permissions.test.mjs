// What an assistant may do by itself: in Settings, for one project, in the chat and in the terminal, and who may change it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { browser, firefox, hasFirefox, ROOT, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const s = await make({ 'assistant.model': 'acme/think' }),
  set = (name, value) => s.act('settings.set', { name, value }),
  last = n => s.asked(n).at(-1),
  permit = (project, mode) => s.act('assistant.permit', { project, ...(mode ? { mode } : {}) }),
  mode = async n => (await s.act('assistant.list', { project: n })).assistants.find(a => a.current).mode,
  say = async (n, text = 'Go', x = {}) => {
    await s.act('assistant.ask', { project: n, text, ...x });
    await s.until(n, 'done');
    return last(n);
  },
  // The values of an option that takes several
  of = (args, k) => {
    const i = args.indexOf(k) + 1,
      j = args.findIndex((a, m) => m >= i && a.startsWith('--'));
    return args.slice(i, j < 0 ? undefined : j);
  };
test('Claude Code: the mode of each choice, new and continued, and what stays closed', async () => {
  await s.act('projects.create', { name: 'p' });
  assert.equal((await say('p')).mode, 'dontAsk');
  const usual = of(last('p').args, '--allowedTools');
  assert.ok(usual.some(x => /^Bash\(.*video\.mjs \*\)$/.test(x)) && usual.some(x => x.startsWith('Write(')));
  for (const [m, is] of [
    ['full', 'bypassPermissions'],
    ['auto', 'auto'],
    ['plan', 'plan'],
    ['video', 'dontAsk'],
  ]) {
    await permit('p', m);
    const x = await say('p'),
      closed = of(x.args, '--disallowedTools');
    assert.deepEqual([x.mode, x.session], [is, 'session-p'], m);
    for (const r of [/^Read\(.*\/data\/\*\*\)$/, /keys\.json/, /\.env\)/, /settings key/])
      assert.ok(
        closed.some(c => r.test(c)),
        `${m}: ${r}`,
      );
    assert.equal((await s.act('assistant.status', { project: 'p' })).mode, m);
    const told = x.args[x.args.indexOf('--append-system-prompt') + 1];
    assert.equal(/may only read and propose/.test(told), m === 'plan');
    assert.equal(/All programs and commands work/.test(told), ['auto', 'full'].includes(m));
    if (m === 'plan') {
      assert.ok(['Edit', 'Write'].every(t => closed.includes(t)));
      assert.ok(!of(x.args, '--allowedTools').some(a => /^(Edit|Write)|video\.mjs \*/.test(a)));
    } else assert.ok(!closed.includes('Write'));
  }
});
test('OpenCode: rules for each choice; Auto does not exist there', async () => {
  await s.act('projects.create', { name: 'o' });
  await s.act('assistant.choose', { project: 'o', with: 'opencode' });
  // The last rule that fits counts
  const may = (l, action, what) =>
    l
      .filter(
        r =>
          ['*', action].includes(r.action) &&
          RegExp('^' + r.resource.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*') + '$').test(what),
      )
      .at(-1)?.effect;
  const V = `node ${ROOT}/video.mjs`,
    look = async () => {
      const l = (await say('o')).rules;
      return [
        may(l, 'edit', s.video('o') + '/SCRIPT.md'),
        may(l, 'edit', '/etc/x'),
        may(l, 'shell', 'ls'),
        may(l, 'shell', V + ' edit o'),
        may(l, 'shell', V + ' review o'),
        may(l, 'read', 'x/keys.json'),
      ].join(' ');
    };
  assert.equal(await look(), 'allow deny deny allow allow deny');
  await permit('o', 'plan');
  assert.equal(await look(), 'deny deny deny deny allow deny');
  await permit('o', 'full');
  assert.equal(await look(), 'allow allow allow allow allow deny');
  s.does('o', { refused: ['ls'] });
  await say('o');
  assert.equal((await s.act('assistant.status', { project: 'o' })).steps.filter(x => x.tool === 'refused').length, 1);
  await assert.rejects(permit('o', 'auto'), /OpenCode has no such mode/);
  // Chosen for Claude, it does not hold for OpenCode, and comes back with Claude
  await s.act('assistant.choose', { project: 'o', with: 'claude' });
  await permit('o', 'auto');
  await s.act('assistant.choose', { project: 'o', with: 'opencode' });
  assert.equal(await mode('o'), 'video');
});
test('a project follows Settings; a task that goes on takes what is chosen now', async () => {
  await s.act('projects.create', { name: 'f' });
  await set('assistant.claude.mode', 'plan');
  assert.equal((await say('f')).mode, 'plan');
  await permit('f', 'video');
  assert.equal((await say('f')).mode, 'dontAsk');
  await permit('f');
  assert.equal(await mode('f'), 'plan');
  await set('assistant.claude.mode', 'video');
  s.does('f', [{}, {}, { error: 'It broke.' }, {}]);
  await s.act('assistant.ask', { project: 'f', text: 'More' });
  await s.until('f', 'failed');
  await permit('f', 'full');
  await s.act('assistant.continue', { project: 'f' });
  await s.until('f', 'done');
  assert.equal(last('f').mode, 'bypassPermissions');
  // Auto that the plan does not have: said, and nothing else instead
  await permit('f', 'auto');
  s.does('f', { mode: 'default', wait: 3000 });
  await s.act('assistant.ask', { project: 'f', text: 'Once more' });
  assert.match((await s.until('f', 'failed')).error, /Auto is not available/);
});
test('only a person can change it', async () => {
  await s.act('projects.create', { name: 'who' });
  const cli = (env, ...a) => {
    try {
      return execFileSync(process.execPath, [ROOT + '/video.mjs', ...a], {
        env: { ...s.env, ...env },
        stdio: 'pipe',
      }).toString();
    } catch (e) {
      return String(e.stderr) + e.stdout;
    }
  };
  const full = JSON.stringify({ project: 'who', mode: 'full' });
  assert.match(cli({ STUDIO_AI: '1' }, 'do', 'assistant.permit', full), /Only a person/);
  assert.match(cli({ STUDIO_AI: '1' }, 'settings', 'set', 'assistant.claude.mode', 'full'), /Only a person/);
  const { token } = await s.act('connections.create', { name: 'App' });
  assert.ok(token);
  const r = await fetch(s.url + '/mcp', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'run_action',
        arguments: { action: 'assistant.permit', input: { project: 'who', mode: 'full' } },
      },
    }),
  });
  assert.match(await r.text(), /Only a person/);
  assert.equal(await mode('who'), 'video');
  assert.match(cli({}, 'do', 'assistant.permit', full), /"mode": "full"/);
  assert.equal(await mode('who'), 'full');
  // The assistants themselves are marked, in the chat as well as in the terminal
  const code = `const A = await import('${ROOT}/engine/assistants.mjs'); const a = A.ASSISTANTS.claude; console.log(a.panel('who').env.STUDIO_AI + a.run('who', { prompt: 'x', usd: null }).env.STUDIO_AI)`;
  assert.equal(
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: s.env }).toString().trim(),
    '11',
  );
});
test('users without the right to the terminal, and scheduled videos', async () => {
  const s = await make({ 'schedule.on': true, 'assistant.claude.mode': 'full' }, { ADMIN_PANEL: 'on' }),
    bob = r => ({ id: 'bob', login: 'bob', role: 'user', rights: { generate: true, ...r } }),
    put = r =>
      fs.writeFileSync(
        s.dir + '/data/users.json',
        JSON.stringify({ users: [{ id: '', login: 'admin', role: 'admin' }, bob(r)] }),
      ),
    as = (...a) => {
      try {
        return execFileSync(process.execPath, [ROOT + '/video.mjs', ...a], {
          env: { ...s.env, STUDIO_USER: 'bob' },
          stdio: 'pipe',
        }).toString();
      } catch (e) {
        return String(e.stderr) + e.stdout;
      }
    },
    is = () => JSON.parse(as('do', 'assistant.list', '{"project":"b"}')).assistants.find(a => a.id === 'claude').mode;
  put({ terminal: true });
  as('do', 'projects.create', '{"name":"b"}');
  as('do', 'assistant.permit', '{"project":"b","mode":"full"}');
  assert.equal(is(), 'full');
  put({});
  assert.equal(is(), 'video', 'the right was taken away');
  assert.match(as('do', 'assistant.permit', '{"project":"b","mode":"full"}'), /right to use the terminal/);
  assert.match(as('settings', 'set', 'assistant.claude.mode', 'full'), /right|allowed|admin/i);
});
test('a scheduled video works with "This video", whatever is set', async () => {
  const s = await make({ 'schedule.on': true, 'assistant.claude.mode': 'full' });
  s.does('short', { hold: true });
  await s.act('schedule.add', {
    order: { title: 'Short', brief: 'A short one', kind: 'script', when: { type: 'now' } },
  });
  await s.when(() => s.asked('short').length, 'its start');
  assert.equal(s.asked('short')[0].mode, 'dontAsk');
});
for (const [name, start, on, how] of [
  ['Chromium', browser, true, { side: true }],
  ['Firefox', firefox, hasFirefox(), { side: true }],
  ['a phone', browser, true, { touch: true }],
])
  test('choosing permissions in ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const n = 'pp-' + name.at(-1).toLowerCase(),
      phone = name === 'a phone';
    await s.act('projects.create', { name: n });
    await set('assistant.claude.mode', 'video');
    const { p, errors, close } = await start(`${s.url}/#/${n}`, how),
      perm = p.locator('#say .perm'),
      item = x => p.locator('.menu button', { hasText: x }),
      text = t => perm.filter({ hasText: t }).waitFor(),
      send = async t => {
        await p.fill('#say textarea', t);
        await p.click('#say .send');
      };
    try {
      // Typed while the conversation is still loading
      await p.route('**/api/do/assistant.history', async r => (await sleep(700), r.continue().catch(() => {})));
      await p.reload();
      if (phone) await p.click('#toggleterm');
      await p.fill('#say textarea', 'Early');
      await sleep(1200);
      assert.equal(await p.inputValue('#say textarea'), 'Early');
      await p.unroute('**/api/do/assistant.history');
      await text(/^This video$/);
      // Something was refused: said in the reply, with the way out
      s.does(n, { refused: ['rm x', 'curl y'], answer: 'I could not do it.' });
      await send('Do it');
      await p.locator('.msg.ai').getByText('2 steps were not allowed.').waitFor();
      await p.getByRole('button', { name: 'Change permissions' }).click();
      assert.match(await p.textContent('.menu [aria-checked=true]'), /^This video/);
      await p.shot?.('perm-' + n);
      // Full access is explained first, and can be refused
      await item('Full access').click();
      const box = p.locator('dialog.question');
      await box.getByText(/including saved keys/).waitFor();
      await p.shot?.('perm-full-' + n);
      await box.getByRole('button', { name: 'Cancel' }).click();
      await sleep(200);
      assert.equal(await mode(n), 'video');
      await perm.click();
      await item('Full access').click();
      await box.getByRole('button', { name: 'Allow' }).click();
      await text(/^Full access$/);
      assert.ok(await perm.evaluate(e => e.classList.contains('risky')));
      s.does(n, { answer: 'Done.' });
      await send('Again');
      await p.locator('.msg.ai').getByText('Done.', { exact: true }).waitFor();
      assert.equal(last(n).mode, 'bypassPermissions');
      if (!phone) {
        await p.click('.tabs [data-kind=claude]');
        await p.locator('.xterm-rows', { hasText: 'bypassPermissions' }).waitFor();
        await p.click('.tabs [data-kind=chat]');
      }
      // Both buttons fit beside each other
      const [a, b, c] = await p.$$eval('#say .who, #say .perm, #say .send', l =>
        l.map(e => e.getBoundingClientRect()).map(r => ({ l: r.left, r: r.right, t: r.top })),
      );
      assert.ok(a.r <= b.l && b.r <= c.l && Math.abs(a.t - b.t) < 3, JSON.stringify([a, b, c]));
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      // OpenCode has no Auto
      await s.act('assistant.choose', { project: n, with: 'opencode' });
      await p.reload();
      if (phone) await p.click('#toggleterm');
      await perm.click();
      assert.ok(await item('OpenCode has no such mode').isDisabled());
      await item('As in Settings').click();
      await text(/^This video$/);
      // The default, in Settings
      await p.goto(s.url + '/#settings');
      const f = p.locator('.set', { hasText: 'Permissions' }).first();
      await f.getByRole('combobox').click();
      await p.locator('.options li', { hasText: 'Full access' }).click();
      await box.getByRole('button', { name: 'Cancel' }).click();
      await sleep(300);
      assert.match(await f.textContent(), /This video/);
      assert.equal(await f.getByRole('combobox').textContent(), 'This video');
      await f.getByRole('combobox').click();
      await p.locator('.options li', { hasText: 'Plan only' }).click();
      await f.getByText(/Reads and proposes, changes nothing/).waitFor();
      assert.equal(await mode(n), 'video', 'OpenCode has its own setting');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
