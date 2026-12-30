import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser } from './helpers.mjs';
const s = await studio({ keys: false });
after(() => s.close());
test('a key is saved from standard input, readable only by its owner, and never shown', async () => {
  assert.match((await s.cli(['settings', 'key', 'openrouter'], { input: 'router-secret-5678\n' })).out, /ends in 5678/);
  assert.equal(fs.statSync(s.dir + '/data/keys.json').mode & 0o777, 0o600);
  assert.notEqual((await s.cli(['settings', 'key', 'openrouter', 'sk-on-the-command-line'])).code, 0);
  const all = JSON.stringify(await s.api('settings')) + (await s.cli(['settings'])).out + s.log();
  assert.ok(!all.includes('router-secret'));
  assert.match(all, /5678/);
  assert.match((await s.cli(['settings', 'test', 'openrouter'])).out, /\$7\.50 left/);
});
test('a separate key is used only for its purpose', async () => {
  await s.api('settings/key', { name: 'openrouter.voice', key: 'voice-only-key-9999' });
  await s.api('settings/test', { name: 'openrouter.voice' });
  assert.match(s.mock.log.at(-1).key, /voice-only/);
  await s.api('settings/test', { name: 'openrouter.images' }).then(r => assert.equal(r.status, 400));
  await s.api('settings/key', { name: 'openrouter.voice', key: '' });
  const bad = await s.api('settings/key', { name: 'elevenlabs', key: 'bad-key-123456' });
  assert.equal(bad.status, 200);
  const t = await s.api('settings/test', { name: 'elevenlabs' });
  assert.match(t.error, /not accepted/);
  assert.ok(!t.error.includes('bad-key'));
  await s.api('settings/key', { name: 'elevenlabs', key: '' });
});
test('settings are checked, and work without a restart', async () => {
  for (const [n, v] of [
    ['schedule.hours', 99],
    ['listen.provider', 'x'],
    ['schedule.attempts', 'abc'],
    ['pace', 150],
    ['nothing', 1],
  ])
    assert.equal((await s.api('settings', { name: n, value: v })).status, 400, n);
  await s.cli(['settings', 'set', 'schedule.hours', '6']);
  assert.equal((await s.api('settings')).settings.find(x => x.name === 'schedule.hours').value, 6);
  await s.api('projects', { name: 'fast', options: { pace: 160, size: 2160, fps: 60 } });
  const f = await s.api('projects/fast');
  assert.deepEqual([f.wpm, f.options.size, f.options.fps, f.options.style], [160, 2160, 60, 'studio']);
  assert.equal((await s.cli(['project', 'fast', 'fps=25'])).code, 0);
  assert.equal((await s.api('projects/fast')).options.fps, 25);
  assert.match((await s.cli(['project', 'fast', 'fps=31'])).err, /choose one of/);
  await s.cli(['settings', 'set', 'limits.amount', '2.5']);
  await s.cli(['settings', 'set', 'limits.amount', '']);
  assert.equal((await s.api('settings')).settings.find(x => x.name === 'limits.amount').value, null);
});
test('only speech models with word times are offered', async () => {
  assert.deepEqual(
    (await s.api('settings/models/listen')).models.map(m => m.id),
    ['acme/hear', 'acme/textonly'],
  );
});
test('a new video can be tied to a repository by command', async () => {
  assert.equal((await s.cli(['new', 'about-lib', '--repo', 'demo-lib'])).code, 0);
  assert.equal(JSON.parse(fs.readFileSync(s.video('about-lib') + '/project.json')).repo, 'demo-lib');
  for (const x of [['--repo', '../data'], ['--repo', 'missing'], ['demo-lib']])
    assert.notEqual((await s.cli(['new', 'wrong', ...x])).code, 0);
  assert.ok(!fs.existsSync(s.video('wrong')));
});
test('other websites cannot read or change settings', async () => {
  const r = await fetch(s.url + '/api/settings', {
    method: 'POST',
    headers: { origin: 'http://evil.example', 'content-type': 'application/json' },
    body: '{"name":"schedule.on","value":true}',
  });
  assert.equal(r.status, 403);
  assert.equal((await s.api('../data/keys.json')).status, 404);
  assert.equal((await fetch(s.url + '/videos/..%2fdata%2fkeys.json')).status, 404);
});
test('the Settings page', async () => {
  const { p, errors, close } = await browser(s.url + '/');
  try {
    await p.waitForSelector('#setup:not([hidden])');
    await p.click('#setup a');
    await p.waitForSelector('#set-schedule\\.on');
    await p.shot('settings');
    // A part whose settings stand on another page would be empty here
    const empty = await p.$$eval('#settings section[id^=g-]', l => l.filter(s => s.children.length < 2).map(s => s.id));
    assert.deepEqual(empty, []);
    assert.equal(await p.locator('#settings nav >> text=Blender').count(), 0);
    await p.fill('[id="key-elevenlabs"]', 'eleven-secret-1234');
    await p.click('[data-key=elevenlabs] button');
    await p.waitForFunction(() => /2 voices/.test(document.querySelector('[data-key=elevenlabs] .note').textContent));
    assert.equal(await p.locator('[id="set-listen.size"],[id="set-listen.model"],[data-comp^="vosk"]').count(), 0);
    await p.selectOption('[id="set-listen.provider"]', 'vosk');
    await p.waitForSelector('[id="set-listen.size"]', { state: 'attached' });
    await p.waitForSelector('[data-comp="vosk"]');
    assert.equal(await p.locator('[id="set-listen.model"]').count(), 0);
    await p.selectOption('[id="set-listen.provider"]', 'openrouter');
    await p.waitForSelector('[id="set-listen.model"]', { state: 'attached' });
    assert.equal(await p.locator('[data-comp="vosk"]').count(), 0);
    assert.equal(await p.$eval('[id="set-images.model"]', s => s.selectedOptions[0].textContent), 'Let the AI decide');
    await p.selectOption('[id="which-listen"]', 'own');
    await p.waitForSelector('[id="key-openrouter.listen"]:visible');
    for (const gone of ['style', 'size', 'pace', 'voice.voice', 'music.style'])
      assert.equal(await p.locator(`[id="set-${gone}"]`).count(), 0, gone);
    await p.selectOption('[id="set-assistant.tool"]', 'opencode');
    await p.waitForFunction(() => document.getElementById('set-assistant.model')?.options.length > 2);
    await p.selectOption('[id="set-assistant.model"]', 'acme/blind');
    await p.waitForFunction(() =>
      /Cannot see images/.test(document.getElementById('set-assistant.model').closest('.set').textContent),
    );
    await p.fill('[id="set-limits.amount"]', '5');
    await p.press('[id="set-limits.amount"]', 'Enter');
    await p.waitForFunction(() => /of \$5\.00 for this month/.test(document.querySelector('#g-limits').textContent));
    await p.selectOption('[id="set-limits.period"]', 'week');
    await p.waitForFunction(() => /for this week/.test(document.querySelector('#g-limits').textContent));
    await p.click('[data-design=terminal]');
    assert.equal(await p.$eval('html', e => e.dataset.design), 'terminal');
    await p.selectOption('[id="set-look.mode"]', 'dark');
    assert.equal(await p.$eval('html', e => e.dataset.mode), 'dark');
    await p.fill('#conname', 'My app');
    await p.click('text=Connect an app');
    await p.waitForSelector('code.token');
    assert.match(await p.textContent('code.token'), /claude mcp add .*\/mcp --header "Authorization: Bearer vs_/);
    await p.reload();
    await p.waitForSelector('text=Not used yet');
    assert.equal(await p.locator('code.token').count(), 0);
    assert.equal(await p.$eval('html', e => e.dataset.design + e.dataset.mode), 'terminaldark');
    await p.shot('settings2');
    assert.ok(!(await p.content()).includes('eleven-secret'));
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

test('an update from the earlier version keeps voice, pace and the monthly limit', async () => {
  const o = await studio({ start: false });
  try {
    await o.cli(['new', 'old']);
    fs.writeFileSync(o.video('old') + '/project.json', '{"repo":"demo-lib"}');
    fs.writeFileSync(
      o.dir + '/data/settings.json',
      JSON.stringify({
        pace: 150,
        'voice.source': 'openrouter',
        'voice.voice': 'anna',
        'voice.model': 'acme/say',
        'limits.month': 7,
        'limits.video': 3,
        'music.style': 'lofi',
        'listen.provider': 'off',
      }),
    );
    await o.cli(['list']);
    const p = JSON.parse(fs.readFileSync(o.video('old') + '/project.json')),
      x = JSON.parse(fs.readFileSync(o.dir + '/data/settings.json'));
    assert.deepEqual([p.wpm, p.voice.provider, p.voice.voice, p.repo], [150, 'openrouter', 'anna', 'demo-lib']);
    assert.deepEqual(x, { 'listen.provider': 'off', 'limits.amount': 7, 'limits.period': 'month' });
  } finally {
    await o.close();
  }
});
