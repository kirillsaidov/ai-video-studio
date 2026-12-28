// The chat in the page: who said what, formatted text, choices, files, and only the assistants that are set up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, firefox, hasFirefox, ready } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const chats = s.dir + '/data/chats',
  put = (n, m) => {
    fs.mkdirSync(chats, { recursive: true });
    fs.writeFileSync(`${chats}/${n}.json`, JSON.stringify({ messages: m, sessions: {} }));
  },
  get = n => JSON.parse(fs.readFileSync(`${chats}/${n}.json`)).messages,
  at = Date.now() - 60000;
const RICH = `## What I did\n\nI changed **two** scenes, see \`scenes.js\` and [the docs](https://dlang.org/spec).\n\n1. First\n2. Second\n   - inside\n\n| Scene | Seconds |\n|---|---|\n| One | 12 |\n\n\`\`\`d\nvoid main() { writeln("<b>hi</b>"); }\n\`\`\`\n\n<img src=x onerror="window.HACKED=1"> [bad](javascript:alert(1))\n\nShall I go on?`;
test('messages are told apart and formatted, and nothing in them runs', async () => {
  await s.api('projects', { name: 'c' });
  put('c', [
    {
      id: 'aq',
      role: 'user',
      text: 'Make it shorter\n<script>window.HACKED=2</script>',
      files: ['assets/plan.png'],
      at,
    },
    {
      id: 'a',
      role: 'assistant',
      tool: 'claude',
      state: 'asked',
      answer: RICH,
      text: '',
      steps: [
        { tool: 'Read', about: 'SCRIPT.md' },
        { tool: 'Bash', about: 'node video.mjs review c' },
      ],
      cost: 0.0123,
      at,
      ended: at + 42000,
    },
  ]);
  const { p, errors, close } = await browser(s.url + '/', { side: true });
  try {
    await p.route('**/api/projects/c', async r => {
      const x = await r.fetch();
      r.fulfill({
        response: x,
        json: { ...(await x.json()), assistants: [{ id: 'claude', label: 'Claude Code', ready: true, current: true }] },
      });
    });
    await p.goto(s.url + '/#/c');
    await ready(p);
    assert.equal((await p.textContent('#toggleterm')).trim(), 'AI');
    await p.waitForSelector('.msg.ai');
    assert.equal(await p.$$eval('.msg.user,.msg.ai', l => l.length), 2);
    const q = x => p.$$eval(x, l => l.length);
    assert.equal(await p.textContent('.msg.ai h3'), 'What I did');
    assert.equal(await p.textContent('.msg.ai .codebox pre'), 'void main() { writeln("<b>hi</b>"); }');
    assert.equal(await q('.msg.ai ol>li'), 2);
    assert.equal(await q('.msg.ai ol ul>li'), 1);
    assert.equal(await q('.msg.ai td'), 2);
    assert.equal(await p.$eval('.msg.ai .body a', a => a.href + a.rel), 'https://dlang.org/specnoopener noreferrer');
    assert.equal(await q('.msg.ai .body a'), 1);
    assert.equal(await q('.msg img,.msg script'), 0);
    assert.equal(await p.evaluate(() => window.HACKED), undefined);
    assert.match(await p.textContent('.msg.ai .foot'), /42 s, \$0\.012/);
    assert.match(await p.textContent('.msg.user .chip'), /plan\.png/);
    assert.deepEqual(await p.$$eval('.answers button', l => l.map(b => b.textContent)), ['Yes', 'No']);
    await p.click('.steps summary');
    assert.match(await p.textContent('.steps ul'), /Ran node video\.mjs review c/);
    await p.shot('chat-rich');
    // a file goes along with the message
    await p.setInputFiles('#say input[type=file]', {
      name: 'idea.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
    await p.waitForSelector('#say .chip');
    let sent;
    await p.route('**/api/do/assistant.ask', r => {
      sent = r.request().postDataJSON();
      r.fulfill({ json: { id: 'x', state: 'working' } });
    });
    await p.fill('#say textarea', 'Use this');
    await p.press('#say textarea', 'Enter');
    await p.waitForFunction(() => !document.querySelector('#say textarea').value);
    assert.equal(sent.text, 'Use this');
    assert.match(sent.files[0], /idea\.png$/);
    assert.ok(fs.existsSync(`${s.video('c')}/${sent.files[0]}`));
    await p.click('.answers >> text=Yes');
    await p.waitForTimeout(200);
    assert.equal(sent.text, 'Yes');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('tabs for what is set up, and a choice when there are two', async () => {
  await s.api('projects', { name: 't' });
  const { p, errors, close } = await browser(s.url + '/#/t', { side: true });
  try {
    const as = l =>
        p.route('**/api/projects/t', async r => {
          const x = await r.fetch();
          r.fulfill({ response: x, json: { ...(await x.json()), assistants: l } });
        }),
      C = { id: 'claude', label: 'Claude Code', ready: true, current: true },
      O = { id: 'opencode', label: 'OpenCode', ready: true },
      tabs = () => p.$$eval('.tabs [data-kind]:not([hidden])', l => l.map(b => b.textContent));
    await as([C, O]);
    await p.reload();
    await p.waitForSelector('.tabs [data-kind=opencode]');
    assert.deepEqual(await tabs(), ['Chat', 'Claude Code', 'OpenCode', 'Terminal']);
    assert.equal(await p.$eval('#say select', e => e.hidden), false);
    await p.unroute('**/api/projects/t');
    await as([{ ...C, ready: false, why: 'Not installed yet.' }, { ...O }]);
    await p.reload();
    await p.waitForSelector('.tabs [data-kind=opencode]');
    assert.deepEqual(await tabs(), ['Chat', 'OpenCode', 'Terminal']);
    assert.equal(await p.$eval('#say select', e => e.hidden), true);
    await p.unroute('**/api/projects/t');
    await as([
      { ...C, ready: false, why: 'Not installed yet.' },
      { ...O, ready: false },
    ]);
    await p.reload();
    await p.waitForFunction(() => /Not installed yet/.test(document.querySelector('#say').textContent));
    await p.waitForSelector('.hello');
    await p.waitForTimeout(300);
    assert.match(await p.textContent('#say'), /Not installed yet/, 'it stays');
    assert.ok(await p.isDisabled('#say textarea'));
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
test('asking checks the files and the assistant', async () => {
  await s.api('projects', { name: 'x' });
  assert.match(
    (await s.api('do/assistant.ask', { project: 'x', text: 'a', files: ['../../data/settings.json'] })).error || '',
    /./,
  );
  assert.match((await s.api('do/assistant.ask', { project: 'x', text: 'a', with: 'constructor' })).error || '', /./);
  assert.ok(!fs.existsSync(chats + '/x.json') || !get('x').length);
  assert.equal((await s.api('do/assistant.list', {})).assistants.length, 2);
});
// What a model writes may come from a website it read
const EVIL = [
  '<img src=x onerror="window.HACKED=1">',
  '<script>window.HACKED=1</script>',
  '[a](javascript:window.HACKED=1)',
  '[a](data:text/html,<script>window.HACKED=1</script>)',
  '<svg onload=window.HACKED=1>',
  '<iframe srcdoc="<script>parent.HACKED=1</script>">',
  '<style>body{display:none}</style>',
  '<form action=/api/x><button>go</button></form>',
  '<input autofocus onfocus=window.HACKED=1>',
  '![p](https://evil.example/p.png)',
  '[a](https://ok.example "x\\" onmouseover=\\"window.HACKED=1")',
  '```"><img src=x onerror=window.HACKED=1>\nx\n```',
  '| <img src=x onerror=window.HACKED=1> |\n|---|\n| <b id=stage>x</b> |',
];
for (const [name, open] of [
  ['Chromium', browser],
  ['Firefox', firefox],
])
  test(
    'Markdown: nothing hostile gets through, and nothing is lost: ' + name,
    { skip: name === 'Firefox' && !hasFirefox() && 'Firefox is not installed' },
    async () => {
      const { p, errors, close } = await open(s.url + '/');
      try {
        const outside = [];
        p.on('request', r => /^(data|blob):/.test(r.url()) || r.url().startsWith(s.url) || outside.push(r.url()));
        const x = await p.evaluate(async evil => {
          const { markdown } = await import('/studio/markdown.js'),
            show = t => {
              const d = document.createElement('div');
              document.body.append(d);
              markdown(d, t);
              return d;
            },
            bad = [];
          for (const t of evil)
            for (const e of show(t).querySelectorAll('*:not(button):not(button *)')) {
              if (/^(img|script|iframe|style|form|input|svg)$/i.test(e.tagName)) bad.push(e.outerHTML);
              for (const a of e.attributes)
                if (/^on|^id$/.test(a.name) || (a.name === 'href' && !/^https?:/.test(a.value))) bad.push(a.name);
            }
          await new Promise(r => setTimeout(r, 400));
          return {
            bad,
            hacked: window.HACKED,
            html: show(evil[0]).textContent.trim(),
            start: show('3. Three\n4. Four').querySelector('ol').start,
            file: show('See [the plan](PLAN.md).').textContent.trim(),
            type: show('An Array<int> with a < b').textContent.trim(),
            open: show('```js\nlet a = 1;').querySelector('.codebox pre').textContent,
          };
        }, EVIL);
        assert.deepEqual(x, {
          bad: [],
          hacked: undefined,
          html: EVIL[0],
          start: 3,
          file: 'See the plan (PLAN.md).',
          type: 'An Array<int> with a < b',
          open: 'let a = 1;',
        });
        assert.deepEqual([outside, errors], [[], []]);
      } finally {
        await close();
      }
    },
  );
