// Every design as it appears on the page, light and dark: what is chosen can be told from the rest, and all of it can be read.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, browser, ready, sleep, ROOT } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const act = async (a, x) => {
  const r = await s.api('do/' + a, x);
  if (r.error) throw Error(r.error);
  return r;
};
await act('projects.create', { name: 'one' });
fs.writeFileSync(
  s.video('one') + '/SCRIPT.md',
  '## 1. One\n\nHi everyone. This is the second sentence.\n\n## 2. Two\n\nAnd this is the second scene.\n',
);
fs.writeFileSync(s.video('one') + '/scenes.js', 'scene(c=>{c.add("<b>One</b>")});\nscene(c=>{c.add("<b>Two</b>")});\n');
await act('settings.set', { name: 'schedule.on', value: true });
await act('timeline.edit', { project: 'one', operations: [{ op: 'title', text: 'T', time: 0 }] });
const DESIGNS = [
  ...new Set(
    [
      ...fs
        .readFileSync(ROOT + '/studio/public/themes.css', 'utf8')
        .matchAll(/\[data-design='(\w+)'\]\[data-mode='\w+'\] \{\s*color-scheme/g),
    ].map(m => m[1]),
  ),
];
// Runs in the page. The color behind an element is made of everything below it, also when it lets light through.
const look = wanted => {
  const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
      willReadFrequently: true,
    }),
    rgba = c => {
      x.clearRect(0, 0, 1, 1);
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    },
    over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])),
    // The colors of a gradient, from the first to the last
    stops = e =>
      [...getComputedStyle(e).backgroundImage.matchAll(/(?:rgba?|color|oklab|oklch)\([^()]*\)/g)].map(m => rgba(m[0])),
    back = (e, own) => {
      const l = [];
      for (let p = e; p; p = p.parentElement)
        l.unshift(rgba(getComputedStyle(p).backgroundColor), ...(p === e && own ? [] : stops(p).slice(-1)));
      return l.reduce((b, a) => over(a, b), [255, 255, 255]);
    },
    behind = e => (stops(e).length ? stops(e).map(a => over(a, back(e, true))) : [back(e)]),
    lum = c => {
      const v = c.map(q => q / 255).map(q => (q <= 0.03928 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    },
    ratio = (a, b) => {
      const [p, q] = [lum(a), lum(b)].sort((a, b) => b - a);
      return (p + 0.05) / (q + 0.05);
    },
    mark = e => {
      const c = getComputedStyle(e);
      return [back(e).map(Math.round), c.color, c.boxShadow, c.outlineStyle + c.outlineColor].join('|');
    };
  const bad = [];
  for (const [name, on, off] of wanted) {
    const e = [...document.querySelectorAll(on)].filter(e => e.checkVisibility());
    if (!e.length) {
      bad.push(name + ' is not there');
      continue;
    }
    for (const q of e.slice(0, 4)) {
      const c = Math.min(...behind(q).map(b => ratio(over(rgba(getComputedStyle(q).color), b), b)));
      if (c < 4.5) bad.push(`${name}: text ${c.toFixed(1)}`);
    }
    const o = off && [...document.querySelectorAll(off)].find(e => e.checkVisibility());
    if (o && mark(o) === mark(e[0])) bad.push(name + ' looks like one that is not chosen');
  }
  return bad;
};
const each = async (p, wanted, shot) => {
  const bad = [];
  for (const d of DESIGNS)
    for (const m of ['light', 'dark']) {
      await p.evaluate(([d, m]) => Object.assign(document.documentElement.dataset, { design: d, mode: m }), [d, m]);
      await sleep(250); // colors change softly
      bad.push(...(await p.evaluate(look, wanted)).map(b => `${d} ${m}: ${b}`));
      if (shot) await p.shot(`${shot}-${d}-${m}`);
    }
  assert.deepEqual(bad, []);
};
test('there are sixteen designs', () => assert.equal(DESIGNS.length, 16));
test('a sentence being edited, and the suggestion to let the AI check', async () => {
  await act('projects.create', { name: 'words' });
  fs.writeFileSync(s.video('words') + '/SCRIPT.md', '## 1. One\n\nHi everyone. This is the second sentence.\n');
  fs.writeFileSync(s.video('words') + '/scenes.js', "scene(c=>{c.add('<b>One</b>')});\n");
  await act('script.edit', { project: 'words', scene: 1, sentence: 1, op: 'change', text: 'Hi all.' });
  // Whether an assistant is set up on this computer does not matter here
  const ready = async r => {
    const x = await (await r.fetch()).json();
    await r.fulfill({
      json: { ...x, assistants: [{ id: 'claude', label: 'Claude Code', ready: true, current: true }] },
    });
  };
  const { p, close } = await browser(s.url, { side: true });
  try {
    await p.route('**/api/projects/words', ready);
    await p.goto(s.url + '/#/words');
    await p.waitForSelector('.news:not([hidden])');
    const news = [
      ['the suggestion', '.news span'],
      ['its button', '.news button.primary'],
      ['the pencil', '.lines .at .tools button'],
    ];
    await each(p, news, 'd-news');
    await p.locator('.lines > li > button').nth(1).dblclick();
    await p.waitForSelector('.lines textarea');
    await each(
      p,
      [
        ['the field', '.lines textarea'],
        ['its hint', '.lines .typing small'],
      ],
      'd-field',
    );
  } finally {
    await close();
  }
});
test('a project: tabs, scenes and tracks', async () => {
  const { p, close } = await browser(s.url + '/#/one', { side: true });
  try {
    await ready(p);
    await each(
      p,
      [
        ['the open tab', '#views [aria-selected=true]', '#views [aria-selected=false]'],
        ['the chosen scene', '.scene.on > button', '.scene:not(.on) > button'],
        ['the chosen sentence', '.lines .at > button', '.lines li:not(.at) > button'],
        ['a button', '#top button:not(.primary, .iconbtn, :disabled)'],
      ],
      'd-record',
    );
    await p.click('[data-view=tracks]');
    await p.locator('#film .block.title').click();
    await each(
      p,
      [
        ['the chosen track', '#film .names .name.chosen', '#film .names .name:not(.chosen)'],
        ['the chosen thing', '#film .block.on', '#film .block:not(.on)'],
        ['buttons of the tracks', '#film .tools button:not(:disabled)'],
      ],
      'd-tracks',
    );
  } finally {
    await close();
  }
});
test('a project: menus and dialogs', async () => {
  const { p, close } = await browser(s.url + '/#/one');
  try {
    await ready(p);
    await p.click('[data-view=tracks]');
    await p.locator('#film .block.title').click({ button: 'right' });
    await p.waitForSelector('.menu');
    await each(p, [['an entry of the menu', '.menu button:not(:disabled,[aria-disabled=true])']], 'd-menu');
    await p.keyboard.press('Escape');
    await p.click('#versionsbtn button');
    await p.waitForSelector('dialog[open]');
    await each(p, [['a dialog', 'dialog h2, dialog p, dialog button:not(:disabled)']], 'd-dialog');
  } finally {
    await close();
  }
});
test('settings and planned videos: samples of the designs, frames and labels', async () => {
  const at = '2037-01-05T09:00',
    { id } = await act('schedule.add', { order: { title: 'Leaves', brief: 'Leaves', when: { type: 'once', at } } }),
    { p, close } = await browser(s.url + '/#settings');
  try {
    await p.waitForSelector('.designs button');
    await each(p, [['the name of a design', '.designs button span']]);
    await p.evaluate(() => (document.documentElement.dataset.design = 'glass'));
    const [round, unnamed] = await p.evaluate(() => [
      Math.max(
        ...[...document.querySelectorAll('.designs button')].map(b => parseFloat(getComputedStyle(b).borderRadius)),
      ),
      [...document.querySelectorAll('#settings input, #settings select')]
        .filter(e => !e.labels?.length && !e.getAttribute('aria-label') && !e.title)
        .map(e => e.id || e.type),
    ]);
    assert.ok(round < 30, 'the samples are not ovals: ' + round);
    assert.deepEqual(unnamed, []);
    await p.goto(s.url + '/#jobs');
    await p.waitForSelector('.run');
    const tight = [];
    for (const d of DESIGNS) {
      const r = await p.evaluate(d => {
        document.documentElement.dataset.design = d;
        const e = document.querySelector('.run'),
          c = getComputedStyle(e);
        return { frame: parseFloat(c.borderLeftWidth) > 0 || c.boxShadow !== 'none', room: parseFloat(c.paddingLeft) };
      }, d);
      if (r.frame && r.room < 8) tight.push(d);
    }
    assert.deepEqual(tight, []);
  } finally {
    await close();
    await act('schedule.remove', { id });
  }
});
test('the Work page, its number, and the marks on the videos', async () => {
  const at = Date.now() - 60000,
    chats = s.dir + '/data/chats',
    one = (n, m) => {
      fs.mkdirSync(chats, { recursive: true });
      fs.writeFileSync(
        `${chats}/${n}.json`,
        JSON.stringify({
          messages: [
            { id: n + 'q', role: 'user', text: 'Improve the pictures', at },
            {
              id: n,
              role: 'assistant',
              tool: 'claude',
              text: '',
              steps: [{ tool: 'Bash', about: 'review' }],
              at,
              ...m,
            },
          ],
          sessions: {},
        }),
      );
    };
  for (const n of ['wa', 'wb', 'wc', 'wd']) await act('projects.create', { name: n });
  await act('work.list', {});
  one('wa', { state: 'asked', answer: 'Shall I go on?', ended: Date.now() + 1000 });
  one('wb', { state: 'paused', why: 'The connection was lost.', until: Date.now() + 36e5 });
  one('wc', { state: 'failed', error: 'Something went wrong.', ended: Date.now() + 1000 });
  one('wd', { state: 'done', answer: 'Done.', ended: Date.now() + 1000 });
  const { p, close } = await browser(s.url + '/');
  try {
    await p.waitForSelector('.nav .count:not([hidden])');
    await each(p, [['the number', '.nav .count.new']]);
    // Without anything unread it is quiet
    await act('work.seen', {});
    await p.waitForSelector('.nav .count:not(.new)');
    await each(p, [['the quiet number', '.nav .count:not(.new)']]);
    one('wa', { state: 'asked', answer: 'Shall I go on?', ended: Date.now() + 2000 });
    one('wc', { state: 'failed', error: 'Something went wrong.', ended: Date.now() + 2000 });
    await p.goto(s.url + '/#tasks');
    await p.waitForSelector('#worklist .unread');
    await each(
      p,
      [
        ['a name', '#worklist b'],
        ['a new reply', '#worklist .was-asked .about'],
        ['waiting', '#worklist .is-waiting .about'],
        ['a problem', '#worklist .was-failed .about'],
        ['the time', '#worklist .unread .len'],
        ['a button', '#worklist .do button:not(.iconbtn)'],
      ],
      'd-work',
    );
  } finally {
    await close();
    for (const n of ['wa', 'wb', 'wc', 'wd']) fs.rmSync(`${chats}/${n}.json`);
  }
});
test('an earlier message being changed, and the buttons below the chat in one line', async () => {
  await act('projects.create', { name: 'chat' });
  const { id: before } = await act('versions.save', { project: 'chat', name: 'As it was' });
  await act('text.write', { project: 'chat', file: 'PLAN.md', text: 'Something new\n' });
  const at = Date.now(),
    file = s.dir + '/data/chats/chat.json';
  fs.mkdirSync(s.dir + '/data/chats', { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      messages: [
        { id: 'aq', role: 'user', text: 'Write a story about tea', files: ['assets/tea.png'], before, at },
        { id: 'a', role: 'assistant', tool: 'claude', text: '', steps: [], state: 'stopped', at, ended: at },
      ],
      sessions: {},
    }),
  );
  const { p, close } = await browser(s.url + '/#/chat', { side: true });
  try {
    await p.locator('.msg.ai').getByRole('button', { name: 'Edit message' }).click();
    await p.getByRole('checkbox', { name: /Also take back/ }).waitFor();
    await each(
      p,
      [
        ['the field', '.editing textarea'],
        ['its file', '.editing .chip'],
        ['the choice', '.takeback span'],
        ['what it means', '.takeback small'],
        ['the note', '.editing p'],
        ['Cancel', '.editing .row button:not(.primary)'],
        ['Send', '.editing .primary'],
      ],
      'd-edit',
    );
    const crooked = [];
    for (const d of DESIGNS) {
      await p.evaluate(d => (document.documentElement.dataset.design = d), d);
      const l = await p.$$eval('#say .row > button', l =>
        l.filter(e => e.checkVisibility()).map(e => (({ top, height }) => [top, height])(e.getBoundingClientRect())),
      );
      if (l.length < 3 || l.some(b => Math.abs(b[0] - l[0][0]) > 0.6 || Math.abs(b[1] - l[0][1]) > 0.6))
        crooked.push(d + JSON.stringify(l));
    }
    assert.deepEqual(crooked, []);
  } finally {
    await close();
    fs.rmSync(file);
  }
});
test('what is chosen stands in a viewfinder, never beside a colored line', async () => {
  const css = ['style', 'themes'].map(f => fs.readFileSync(`${ROOT}/studio/public/${f}.css`, 'utf8')).join('\n');
  assert.doesNotMatch(css, /box-shadow:\s*inset [1-9][\d.]*px 0 0/);
  assert.doesNotMatch(css, /border-left: [2-9][\d.]*px solid/);
  await act('projects.create', { name: 'frame' });
  fs.writeFileSync(
    s.video('frame') + '/SCRIPT.md',
    '# F\n\n## One\n\nShort.\n\nThis is a sentence that needs more than one line in the list, and then one more.\n\nAnother one that is long.\n\n## Two with a name that is longer than the list\n\nEnd.\n',
  );
  const { p, close } = await browser(s.url + '/#/frame', { side: true });
  try {
    await p.locator('.lines li').nth(1).click();
    await p.waitForSelector('.lines li.at:nth-child(2)');
    const wrong = [];
    for (const d of DESIGNS)
      for (const m of ['light', 'dark']) {
        await p.evaluate(([d, m]) => Object.assign(document.documentElement.dataset, { design: d, mode: m }), [d, m]);
        await sleep(120);
        wrong.push(
          ...(
            await p.evaluate(() => {
              const r = e => e.getBoundingClientRect(),
                bad = [],
                S = r(document.querySelector('#scenes')),
                all = [...document.querySelectorAll('#scenes button:not(.iconbtn)')].map(r),
                li = document.querySelector('.lines .at'),
                b = r(li.querySelector('button'));
              all.forEach((x, i) => {
                if (x.left - S.left < 11 || S.right - x.right < 11) bad.push('a sentence is at the edge');
                if (i && x.top - all[i - 1].bottom < 5) bad.push('two touch');
              });
              for (const t of li.querySelectorAll('.iconbtn')) {
                const a = r(t);
                if (a.top < b.top || a.bottom > b.bottom || a.right > b.right - 4) bad.push('a button is outside');
              }
              const seen = e => {
                const c = getComputedStyle(e, '::after');
                return c.content !== 'none' && c.maskImage !== 'none' && parseFloat(c.borderTopWidth) >= 1;
              };
              for (const q of ['.scene.on > button', '.lines .at > button', '#views [aria-selected=true]'])
                if (!seen(document.querySelector(q))) bad.push(q + ' has no marks');
              for (const q of [
                '.scene:not(.on) > button',
                '.lines li:not(.at) > button',
                '#views [aria-selected=false]',
              ])
                if (seen(document.querySelector(q))) bad.push(q + ' has marks');
              return bad;
            })
          ).map(x => `${d} ${m}: ${x}`),
        );
      }
    assert.deepEqual(wrong, []);
    await each(p, [
      ['the scene', '.scene.on > button', '.scene:not(.on) > button'],
      ['its number', '.scene.on > button .n'],
      ['the sentence', '.lines .at > button', '.lines li:not(.at) > button'],
      ['a page', '#views [aria-selected=true]', '#views [aria-selected=false]'],
    ]);
    // Choosing another one moves nothing
    const at = () => p.$$eval('#scenes button:not(.iconbtn)', l => l.map(e => e.getBoundingClientRect().top));
    const before = await at();
    await p.locator('.lines li').nth(2).click();
    await p.waitForSelector('.lines li.at:nth-child(3)');
    assert.deepEqual(await at(), before);
  } finally {
    await close();
  }
});
test('messages that wait, and files of another video', async () => {
  for (const n of ['line', 'donor']) await act('projects.create', { name: n });
  fs.mkdirSync(s.video('donor') + '/assets', { recursive: true });
  for (const n of ['a', 'b']) fs.writeFileSync(`${s.video('donor')}/assets/${n}.txt`, n);
  const at = Date.now(),
    file = s.dir + '/data/chats/line.json';
  fs.mkdirSync(s.dir + '/data/chats', { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      messages: [
        { id: 'aq', role: 'user', text: 'Write a story about tea', at },
        { id: 'a', role: 'assistant', tool: 'claude', text: '', steps: [], state: 'stopped', at, ended: at },
      ],
      queue: [
        { id: 'b', text: 'Then draw the first scene', files: ['assets/tea.png'], at },
        { id: 'c', text: 'Then check it', at },
      ],
      sessions: {},
    }),
  );
  const { p, close } = await browser(s.url + '/#/line', { side: true });
  try {
    await p.locator('.queue li').nth(1).waitFor();
    await each(
      p,
      [
        ['how many', '.queue [role=status]'],
        ['Continue queue', '.queue > .row button'],
        ['the place', '.queue .nr'],
        ['a message', '.queue .text p'],
        ['its file', '.queue .chip'],
        ['a sign', '.queue .tools button:not(:disabled)'],
      ],
      'd-queue',
    );
    await p.click('[data-view=media]');
    await p.getByRole('button', { name: 'From another video' }).click();
    await p.locator('.borrow select').selectOption('donor');
    await p.getByLabel('Copy a.txt').check();
    await each(
      p,
      [
        ['a file', '.borrow figure.on b'],
        ['its size', '.borrow figure.on small'],
        ['a file without a picture', '.borrow .shot'],
        ['Close', '.borrow menu button:not(.primary)'],
        ['Copy', '.borrow menu .primary'],
      ],
      'd-borrow',
    );
  } finally {
    await close();
    fs.rmSync(file);
  }
});
test('an order for a video: chosen days, dates and rules, and lists to choose from', async () => {
  const { p, close } = await browser(s.url + '/#jobs');
  try {
    await p.click('text="New job"');
    await p.click('[data-kind=again]');
    await p.waitForSelector('.order');
    await p.evaluate(() => {
      // The parts of a rule as the page draws them, without going through every rule
      const b = (n, on) => {
        const e = document.createElement('button');
        e.textContent = n;
        e.type = 'button';
        e.setAttribute('aria-pressed', on);
        return e;
      };
      for (const c of ['toggles', 'days', 'seg']) {
        const d = document.createElement('div');
        d.className = c + ' tried';
        d.append(b('1', true), b('2', false));
        document.querySelector('.order').prepend(d);
      }
    });
    await each(
      p,
      ['toggles', 'days', 'seg'].map(c => [
        `chosen in ${c}`,
        `.${c}.tried [aria-pressed=true]`,
        `.${c}.tried [aria-pressed=false]`,
      ]),
      'd-order',
    );
    await p.locator('.order .pickbtn').first().click();
    await p.waitForSelector('.options li');
    await each(p, [
      ['the chosen entry of a list', '.options li[aria-selected=true]', '.options li:not([aria-selected=true])'],
      ['an entry of a list', '.options li:not([aria-disabled=true])'],
    ]);
  } finally {
    await close();
  }
});
