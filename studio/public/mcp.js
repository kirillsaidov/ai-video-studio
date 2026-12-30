// The MCP page: what the AI can use besides the studio itself. Blender has a part of its own.
import { moment } from '/engine/dates.mjs';
import { ask, choose, el, icon, make, toast } from '/studio/ui.js';
const GUIDE = 'https://www.blender.org/lab/mcp-server/',
  NEW = '+',
  href = (id, how) => '#mcp' + (id ? '/' + encodeURIComponent(id) : '') + (how ? '/edit' : ''),
  link = (text, to, cls = '') => make('a', cls, { href: to, textContent: text });
export function mcpPage({ $, act }) {
  const box = $('mcp');
  let turn = 0,
    form = null; // the open form: {changed(), save(), address}
  const btn = (text, f, cls = '') => {
    const b = make('button', cls, { type: 'button', textContent: text });
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f(b);
      } catch (e) {
        toast(e.message, true);
      }
      b.disabled = false;
    };
    return b;
  };
  const sign = (name, own) => {
    const w = el('span', 'sign' + (own ? ' own' : ''));
    w.append(icon(name));
    return w;
  };
  const tag = (text, cls = '') => el('span', 'tag ' + cls, text);
  // ---- all of them
  function card(id, name, about, tags, signs, own) {
    const li = el('li'),
      a = make('a', '', { href: href(id) }),
      foot = el('span', 'foot'),
      t = el('span', 'tags');
    li.dataset.tool = id;
    a.append(sign(signs, own), el('b', '', name), el('span', 'about', about));
    t.append(...tags);
    foot.append(t);
    li.append(a, foot);
    return li;
  }
  const state = x => tag(x.problem ? 'Does not answer' : x.on ? 'On' : 'Off', x.problem ? 'hot' : '');
  const doing = x =>
    x.can?.length
      ? `${x.can.length} ${x.can.length === 1 ? 'ability' : 'abilities'}: ${x.can.map(c => c.name).join(', ')}`
      : x.problem || 'Not tested yet.';
  function list(b, r) {
    const h = el('header', 'homehead'),
      u = el('ul', 'skillcards');
    h.append(el('h1', '', 'MCP'), el('span', 'grow'));
    if (r.may) h.append(link('Add a tool', href(NEW), 'button primary'));
    u.append(
      card(
        'blender',
        'Blender',
        'Videos in 3D, and work in the Blender window you have open.',
        [
          tag(b.ready ? '3D ready' : 'Not set up', b.ready ? '' : 'hot'),
          ...(b.window.allowed ? [tag(b.window.open ? 'Window connected' : 'Window not open')] : []),
        ],
        'box',
      ),
      ...r.tools.map(x =>
        card(x.id, x.name, doing(x), [state(x), ...(x.on && x.jobs ? [tag('Also in jobs')] : [])], 'plug', true),
      ),
    );
    box.replaceChildren(
      h,
      el(
        'p',
        'lead dim',
        'What the AI can use besides the studio itself. MCP is the common way in which programs offer their abilities to an AI.',
      ),
      u,
      make(
        'p',
        'dim',
        {},
        r.may ? '' : 'Adding tools needs the right to use the terminal. ',
        'To use the studio from another AI app, make a token in ',
        link('Settings, under Connections', '#settings/connections'),
        '.',
      ),
    );
  }
  // ---- one tool of the user
  function look(x, may) {
    const top = el('header', 'skillhead'),
      name = el('div', 'grow'),
      does = el('div', 'row'),
      parts = el('div', 'mcpparts');
    name.append(el('h1', '', x.name), el('span', 'dim', x.command ? x.command.join(' ') : x.address));
    top.append(sign('plug', true), name);
    if (may) {
      does.append(
        btn('Test again', async b => {
          b.textContent = 'Testing…';
          try {
            await act('tools.test', { tool: x.id });
            toast('It answers.');
          } finally {
            await open();
          }
        }),
        link('Edit', href(x.id, true), 'button'),
        btn(
          'Remove',
          async () => {
            if (
              !(await ask('The AI can no longer use it, and its keys are deleted here.', {
                title: `Remove "${x.name}"?`,
                yes: 'Remove',
                danger: true,
              }))
            )
              return;
            await act('tools.remove', { tool: x.id, confirm: true });
            location.hash = '#mcp';
          },
          'danger',
        ),
      );
      top.append(does);
    }
    const box2 = (key, text, off) => {
      const i = make('input', '', { type: 'checkbox', checked: !!x[key], disabled: !may || off }),
        l = el('label', 'mcpswitch');
      i.onchange = async () => {
        i.disabled = true;
        try {
          await act('tools.set', { tool: x.id, [key]: i.checked });
        } catch (e) {
          toast(e.message, true);
        }
        await open();
      };
      l.append(i, el('span', '', text));
      return l;
    };
    const can = el('ul', 'mcpcan');
    for (const c of x.can || []) can.append(make('li', '', {}, el('b', '', c.name), el('span', 'dim', c.about)));
    parts.append(
      step(
        'Use',
        state(x),
        ...(x.problem ? [el('p', 'bad', x.problem)] : []),
        box2('on', 'The AI in the chat can use it', !x.tested),
        box2('jobs', 'Also in jobs, where nobody watches', !x.on),
        el(
          'p',
          'dim',
          'It counts from the next message or job step on. With "Plan only", and for the reviewer of a job, no tool is available.',
        ),
        ...(x.keys.length ? [el('p', 'dim', `Saved keys: ${x.keys.join(', ')}. They are not shown again.`)] : []),
      ),
      step(
        'What it can do',
        x.tested ? tag(moment(x.tested)) : '',
        x.can?.length ? can : el('p', 'dim', x.tested ? 'It offers nothing.' : 'Known after the first test.'),
      ),
    );
    box.replaceChildren(back(), top, parts);
  }
  const area = (rows, value = '', holder = '') =>
    make('textarea', 'code', { rows, value, placeholder: holder, spellcheck: false, autocomplete: 'off' });
  function edit(x) {
    let kind = x ? (x.command ? 'command' : 'address') : 'command';
    const f = make('form', 'skillform mcpform', { noValidate: true }),
      tabs = el('div', 'chips'),
      fields = el('div'),
      err = el('p', 'bad'),
      yes = make('button', 'primary', { textContent: x ? 'Save and test' : 'Add and test' }),
      row = (label, i, help) => {
        const w = el('label', 'field', label);
        w.append(i, el('small', 'dim', help));
        return w;
      },
      name = make('input', '', { value: x?.name || '', maxLength: 60, autocomplete: 'off' }),
      // Words with spaces need marks again
      command = make('input', '', {
        value: (x?.command || [])
          .map(w => (/^[\w@%+=:,./-]+$/.test(w) ? w : `"${w.replace(/(["\\])/g, '\\$1')}"`))
          .join(' '),
        placeholder: 'uvx some-mcp-server',
        autocomplete: 'off',
        spellcheck: false,
      }),
      address = make('input', '', {
        type: 'url',
        value: x?.address || '',
        placeholder: 'https://example.com/mcp',
        autocomplete: 'off',
      }),
      keys = area(3, (x?.keys || []).map(k => k + '=').join('\n')),
      json = area(
        10,
        '',
        '{\n  "mcpServers": {\n    "name": {\n      "command": "uvx",\n      "args": ["some-mcp-server"]\n    }\n  }\n}',
      ),
      keep = x?.keys?.length ? ' What stays empty after = keeps its saved value; a line you delete is removed.' : '';
    err.setAttribute('role', 'alert');
    const show = () => {
      [...tabs.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind));
      fields.replaceChildren(
        ...(kind === 'json'
          ? [
              row(
                'Text from the instructions of the tool',
                json,
                'Most tools show such a piece for Claude or Cursor. Paste all of it.',
              ),
            ]
          : [
              row('Name', name, 'As you will find it here.'),
              kind === 'command'
                ? row(
                    'Command',
                    command,
                    'The line that starts the tool. It is started when the AI works, and ends with it.',
                  )
                : row('Address', address, 'The address of its MCP server.'),
              row(
                'Keys',
                keys,
                (kind === 'command'
                  ? 'If it needs some: one on each line, as NAME=value.'
                  : 'If it needs some: one header on each line, such as Authorization=Bearer abc.') + keep,
              ),
            ]),
      );
    };
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Kind of tool');
    tabs.append(
      ...[
        ['command', 'Program'],
        ['address', 'Web address'],
        ['json', 'Paste JSON'],
      ].map(([k, t]) => {
        const b = make('button', '', { type: 'button', textContent: t, onclick: () => ((kind = k), show()) });
        b.dataset.kind = k;
        return b;
      }),
    );
    const typed = () => [name, command, address, keys, json].map(i => i.value).join('\0'),
      first = typed();
    // Answers with the page that shows it, or nothing when it could not be saved
    const save = async () => {
      err.textContent = '';
      yes.disabled = true;
      yes.textContent = 'Testing. The first start can take a minute…';
      try {
        const k = {};
        for (const l of keys.value.split('\n').filter(l => l.trim())) {
          const m = /^\s*([^=:\s]+)\s*[=:]\s*(.*)$/.exec(l);
          if (!m) throw Error('Each line of the keys looks like NAME=value.');
          k[m[1]] = m[2].trim();
        }
        const what =
            kind === 'json'
              ? { json: json.value }
              : { name: name.value, [kind]: (kind === 'command' ? command : address).value.trim(), keys: k },
          r = x ? [await act('tools.write', { tool: x.id, ...what })] : (await act('tools.add', what)).tools;
        const bad = r.find(t => t.problem);
        toast(bad ? `Saved, but "${bad.name}" does not answer yet.` : 'It answers, and the AI can use it now.', !!bad);
        if (form === mine) form = null;
        return r.length === 1 ? href(r[0].id) : href();
      } catch (e) {
        err.textContent = e.message;
        yes.disabled = false;
        yes.textContent = x ? 'Save and test' : 'Add and test';
        return '';
      }
    };
    const mine = (form = { address: location.hash, changed: () => typed() !== first, save });
    f.onsubmit = async e => {
      e.preventDefault();
      const to = await save();
      // Whoever went on meanwhile stays there
      if (to && f.isConnected && !box.hidden) location.hash = to;
    };
    f.append(...(x ? [] : [tabs]), fields, err, make('div', 'row end', {}, link('Cancel', href(x?.id)), yes));
    const tips = el('aside', 'skillside'),
      h = el('header', 'skillhead'),
      m = el('div', 'skillmain');
    tips.append(
      el('h2', '', 'Before you add one'),
      make(
        'ul',
        '',
        {},
        el('li', '', 'A program runs with your rights and can reach your files. Add only what you trust.'),
        el(
          'li',
          '',
          'What a tool answers is read by the AI. One that brings in texts of strangers can also bring in their instructions.',
        ),
        el('li', '', 'Keys are kept in a private file on this computer. The AI does not get to see them in its texts.'),
      ),
    );
    h.append(sign('plug', true), make('div', 'grow', {}, el('h1', '', x ? `Edit "${x.name}"` : 'Add a tool')));
    m.append(f, tips);
    box.replaceChildren(back(x?.id), h, m);
    show();
    (x ? name : tabs.children[0]).focus({ preventScroll: true });
  }
  // ---- Blender
  const step = (title, state, ...n) => {
    const s = el('section', 'mcppart'),
      h = el('div', 'row');
    h.append(el('h2', 'grow', title), state);
    s.append(h, ...n);
    return s;
  };
  const back = id => {
    const a = make('a', 'crumb backto', { href: href(id) });
    a.append(icon('left'), id ? 'Back' : 'All of MCP');
    return a;
  };
  function blender(b) {
    const top = el('header', 'skillhead'),
      name = el('div', 'grow'),
      p = b.program;
    name.append(
      el('h1', '', 'Blender'),
      el('span', 'dim', 'A free 3D program. The studio uses it for videos in the style 3D.'),
    );
    top.append(sign('box'), name);
    // The program
    const where = make('input', '', {
        type: 'text',
        value: b.chosen || '',
        placeholder: 'Found by itself, or for example /opt/blender-5.3',
        autocomplete: 'off',
        spellcheck: false,
      }),
      w = el('label', 'field', 'Where Blender is'),
      shown = el('div', 'mcpseen'),
      said = el('p', p.problem ? 'bad' : '');
    said.textContent = p.problem || `Found: Blender ${p.version}, ${p.path}`;
    w.append(where, el('small', 'dim', 'The program or its folder. Leave it empty to let the studio look for it.'));
    const picture = () => {
      const i = make('img', '', {
        src: '/api/blender/picture?' + Date.now(),
        alt: 'Three colored blocks, rendered by Blender',
      });
      shown.replaceChildren(i);
    };
    if (b.ready) {
      picture();
      shown.append(el('p', 'dim', `Tested ${moment(b.tested)}.`));
    }
    const test = btn(
      b.ready ? 'Test again' : 'Test',
      async () => {
        test.textContent = 'Rendering a picture…';
        try {
          if (where.value.trim() !== (b.chosen || ''))
            await act('settings.set', { name: 'blender.path', value: where.value.trim() });
          await act('blender.test');
          toast('Blender works. The style 3D can be chosen now.');
        } finally {
          await open();
        }
      },
      'primary',
    );
    if (b.docker) test.disabled = where.disabled = true;
    const program = step(
      'Blender program',
      tag(b.ready ? 'Ready' : 'Not ready', b.ready ? '' : 'hot'),
      el(
        'p',
        'dim',
        'The studio starts it without a window. It is locked in: no internet, none of your files except this video.',
      ),
      said,
      ...(b.docker || (b.why && !p.problem && b.tested) ? [el('p', 'bad', b.why)] : []),
      ...(b.admin ? [w] : []),
      make('div', 'row', {}, test),
      shown,
    );
    if (p.problem)
      program.append(
        make(
          'p',
          'dim',
          {},
          'Get it from ',
          make('a', '', {
            href: 'https://www.blender.org/download/',
            target: '_blank',
            rel: 'noopener',
            textContent: 'blender.org',
          }),
          ', version 5.1 or newer, and unpack it anywhere. If your system offers an older one, use the one from blender.org.',
        ),
      );
    // The window
    const on = make('input', '', { type: 'checkbox', checked: b.window.allowed, disabled: b.docker }),
      l = el('label', 'mcpswitch');
    on.onchange = async () => {
      const yes = on.checked;
      try {
        if (
          yes &&
          !(await ask(
            'The AI in the chat then looks at your open Blender and changes it without asking each time. Its code runs inside your Blender and can reach all your files. Jobs never use the window.',
            { title: 'Connect your open Blender?', yes: 'Connect' },
          ))
        )
          return (on.checked = false);
        await act('settings.set', { name: 'blender.window', value: yes });
      } catch (e) {
        toast(e.message, true);
      }
      await open();
    };
    l.append(on, el('span', '', 'Let the AI in the chat use my open Blender'));
    const steps = make(
      'ol',
      '',
      {},
      make(
        'li',
        '',
        {},
        'Download the add-on "MCP" from ',
        make('a', '', { href: GUIDE, target: '_blank', rel: 'noopener', textContent: 'Blender Lab' }),
        '. The part for Blender is enough: the studio does not need the MCP server that is offered beside it.',
      ),
      el(
        'li',
        '',
        'In Blender, open Edit > Preferences > Add-ons, choose "Install from Disk" in the menu at the top right, and take the file.',
      ),
      el(
        'li',
        '',
        'Open "MCP" in the list of add-ons, start its server there, and switch on "Auto Start", so that it is there next time.',
      ),
    );
    const live = step(
      'Open window',
      tag(b.window.open ? 'Connected' : 'No answer', b.window.open ? '' : 'hot'),
      el(
        'p',
        'dim',
        'Optional. You can then say in the chat: "make the cube in my Blender red", or "use what I have open as scene 2".',
      ),
      el(
        'p',
        '',
        b.window.open
          ? `Blender ${b.window.version} answers. Open: ${b.window.file ? b.window.file.split('/').pop() : 'a file that is not saved yet'}.`
          : b.window.problem || 'Not available here.',
      ),
      l,
      el(
        'p',
        'dim',
        'It then works there without asking each time. Its code runs inside your Blender and can reach all your files. Jobs never use the window.',
      ),
      make('details', '', { open: !b.window.open && !b.docker }, el('summary', '', 'How to get the add-on'), steps),
      make('div', 'row', {}, btn('Check again', open)),
    );
    const parts = el('div', 'mcpparts');
    parts.append(program, live);
    box.replaceChildren(back(), top, parts);
  }
  async function open() {
    const mine = ++turn,
      [, part, how] = /^#mcp\/([^/]+)(\/edit)?$/.exec(location.hash) || [],
      id = part && decodeURIComponent(part);
    form = null;
    try {
      if (id === NEW) return edit();
      const [b, r] = await Promise.all([
        !id || id === 'blender' ? act('blender.status') : null,
        id === 'blender' ? null : act('tools.list'),
      ]);
      if (mine !== turn) return;
      if (id === 'blender') return blender(b);
      if (!id) return list(b, r);
      const x = r.tools.find(t => t.id === id);
      if (!x) location.hash = '#mcp';
      else if (how && r.may) edit(x);
      else look(x, r.may);
    } catch (e) {
      if (mine === turn) toast(e.message, true);
    }
  }
  return {
    open,
    typing: () => !box.hidden && !!form?.changed(),
    address: () => form.address,
    async leave() {
      if (box.hidden || !form?.changed()) return ((form = null), true);
      const a = await choose('What you entered for this tool is not saved.', {
        title: 'Not saved yet',
        answers: [
          ['save', 'Save and test', 'primary'],
          ['go', 'Leave without saving', 'danger'],
          ['stay', 'Stay'],
        ],
      });
      if (a === 'go') return ((form = null), true);
      return a === 'save' && !!(await form.save());
    },
  };
}
