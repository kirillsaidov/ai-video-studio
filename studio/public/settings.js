// The Settings page. Its fields come from engine/config.mjs: a field for one service is shown only while that service is chosen.
import { moment } from '/engine/dates.mjs';
import { el, ask, toast, getLook, setLook } from '/studio/ui.js';
const money = x => (x === 0 ? '$0' : x < 0.01 ? 'less than $0.01' : '$' + x.toFixed(2));
export function settingsPage({ $, api, post, act: run }) {
  let D,
    lists = {},
    timer = 0,
    versions = null,
    conns = null,
    stay = null,
    fresh = null,
    want = { d: 'ldc', v: '' };
  const box = $('settings');
  const note = (e, t, bad) => {
      e.textContent = t;
      e.className = 'note' + (bad ? ' bad' : '');
    },
    act = async (b, n, f) => {
      stay = place();
      b.disabled = true;
      note(n, '');
      try {
        await f();
      } catch (e) {
        note(n, e.message, true);
      } finally {
        b.disabled = false;
        stay = null;
      }
    };
  const find = n => D.settings.find(s => s.name === n),
    val = n => find(n)?.value,
    key = k => D.keys.find(x => x.name === k),
    set = k => !!key(k)?.set,
    button = (t, f, cls) => {
      const b = el('button', cls, t);
      b.type = 'button';
      b.onclick = f;
      return b;
    };
  const PURPOSE = {
    assistant: () => val('assistant.tool') === 'opencode',
    voice: () => true,
    listen: () => val('listen.provider') === 'openrouter',
    images: () => true,
    video: () => true,
  };
  async function fill(s, sel, n) {
    const cur = s.value,
      none = s.auto || 'Not chosen';
    sel.replaceChildren(new Option(cur || none, cur));
    try {
      const x = (lists[s.pick] ??= (await api('settings/models/' + s.pick)).models);
      sel.replaceChildren(
        new Option(none, ''),
        ...x.map(
          m =>
            new Option(
              m.name + (m.sees === false ? ', cannot see images' : m.words === false ? ', text only' : ''),
              m.id,
            ),
        ),
      );
      if (cur && !x.some(m => m.id === cur)) sel.append(new Option(cur, cur));
      sel.value = cur;
      if (cur && !x.some(m => m.id === cur)) {
        const [o] = (await api(`settings/models/${s.pick}?id=${encodeURIComponent(cur)}`)).models;
        if (sel.isConnected && sel.value === cur)
          note(
            n,
            o
              ? 'This model is not in the list for this. The studio will try it.'
              : 'OpenRouter does not know this model. Check its name.',
            !o,
          );
      }
      const m = x.find(m => m.id === cur);
      if (m?.note) note(n, m.note, m.sees === false);
      if (m?.words === false) note(n, 'This model gives no word times. In footage they are estimated from the pauses.');
    } catch (e) {
      note(n, e.message);
    }
  }
  function field(s) {
    const w = el('div', 'set'),
      l = el('label'),
      n = el('p', 'note'),
      t = el('b', '', s.label);
    let i;
    if (s.type === 'choice') {
      i = el('select');
      for (const [v, x] of Object.entries(s.options)) i.append(new Option(x, v));
      i.value = s.value;
    } else if (s.type === 'yes') {
      i = el('input');
      i.type = 'checkbox';
      i.checked = s.value;
    } else if (s.type === 'number') {
      i = el('input');
      i.type = 'number';
      i.min = s.min;
      i.max = s.max;
      i.step = s.step;
      i.value = s.value ?? '';
      if (s.empty) i.placeholder = 'empty';
    } else {
      i = el('select');
      i.dataset.free = '1';
      fill(s, i, n);
    }
    i.id = 'set-' + s.name;
    i.setAttribute('aria-label', s.label);
    if (s.studio && !D.admin) i.disabled = true;
    i.onchange = async () => {
      if (
        s.warn?.[i.value] &&
        !(await ask(s.warn[i.value], { title: `${s.options[i.value]}?`, yes: 'Allow', danger: true }))
      ) {
        i.value = s.value;
        return;
      }
      act(i, n, async () => {
        D = await post('settings', { name: s.name, value: s.type === 'yes' ? i.checked : i.value });
        if (['choice', 'yes'].includes(s.type) || s.pick || s.group === 'limits') draw();
        else note(n, 'Saved.');
      });
    };
    if (s.type === 'yes') {
      l.className = 'yes';
      l.append(i, t);
    } else l.append(t, i);
    w.append(
      l,
      el(
        'p',
        'dim',
        (s.about?.[s.value] ? s.about[s.value] + '. ' : '') +
          s.help +
          (s.empty ? ` Empty: ${s.empty[0].toLowerCase() + s.empty.slice(1)}` : ''),
      ),
      n,
    );
    return w;
  }
  function keyField(k) {
    const w = el('div', 'set'),
      i = el('input'),
      n = el('p', 'note'),
      r = el('div', 'row');
    i.type = 'password';
    i.id = 'key-' + k.name;
    i.autocomplete = 'off';
    i.spellcheck = false;
    i.placeholder = k.shared
      ? 'Shared by the admin. Paste your own to use it instead'
      : k.set
        ? `Set, ends in ${k.ends}`
        : 'Paste the key';
    i.setAttribute('aria-label', k.label + ' key');
    i.id = 'key-' + k.name;
    const save = button('Save', () =>
      act(save, n, async () => {
        if (!i.value.trim()) throw Error('Paste a key first.');
        D = await post('settings/key', { name: k.name, key: i.value });
        lists = {};
        draw();
        const m = box.querySelector(`[data-key="${k.name}"] .note`);
        note(m, 'Saved. Testing it.');
        try {
          note(m, (await post('settings/test', { name: k.name })).text);
        } catch (e) {
          note(m, e.message, true);
        }
      }),
    );
    r.append(i, save);
    if (k.set) {
      const t = button('Test', () =>
        act(t, n, async () => note(n, (await post('settings/test', { name: k.name })).text)),
      );
      r.append(t);
    }
    if (k.from === 'settings') {
      const d = button('Remove', () =>
        act(d, n, async () => {
          D = await post('settings/key', { name: k.name, key: '' });
          lists = {};
          draw();
        }),
      );
      r.append(d);
    }
    w.dataset.key = k.name;
    w.append(
      el('b', '', k.label),
      el('p', 'dim', k.help + (k.from === '.env' ? ' Read from .env. A key saved here is used instead.' : '')),
      r,
      n,
    );
    return w;
  }
  // One shared key, or a separate one for this purpose
  function whichKey(g) {
    const k = key('openrouter.' + g),
      w = el('div', 'set'),
      l = el('label'),
      s = el('select'),
      n = el('p', 'note');
    s.id = 'which-' + g;
    s.append(
      new Option(set('openrouter') ? 'The OpenRouter key from Keys' : 'The OpenRouter key from Keys, not set yet', ''),
      new Option('A separate key', 'own'),
    );
    s.value = k.from === 'settings' ? 'own' : '';
    l.append(el('b', '', 'Key'), s);
    const f = keyField(k);
    f.hidden = !s.value;
    f.style.border = '0';
    s.onchange = async () => {
      f.hidden = !s.value;
      if (!s.value && k.from === 'settings')
        act(s, n, async () => {
          D = await post('settings/key', { name: k.name, key: '' });
          lists = {};
          draw();
        });
    };
    w.append(l, el('p', 'dim', 'A separate key can have its own spending limit at OpenRouter.'), n);
    return [w, f];
  }
  const size = b => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB');
  function component(c) {
    const w = el('div', 'set comp'),
      t = el('div'),
      n = el('p', 'note');
    w.dataset.comp = c.name;
    t.append(el('b', '', c.label), el('p', 'dim', c.help), n);
    const b = c.installed
      ? c.ours
        ? button('Remove', async () => {
            if (
              await ask(`${c.label} is removed from this computer. You can download it again.`, {
                yes: 'Remove',
                danger: true,
              })
            )
              act(b, n, async () => {
                D = await post('settings/components', { name: c.name, action: 'remove' });
                draw();
              });
          })
        : el('span', 'dim', c.image ? 'Included in the image' : 'Installed on this computer')
      : button(`Download ${c.about ? 'about ' : ''}${size(c.bytes)}`, () =>
          act(b, n, async () => {
            await post('settings/components', { name: c.name, action: 'add' });
            watch(c.name);
          }),
        );
    if (!D.admin && b.tagName === 'BUTTON') b.disabled = true;
    w.append(t);
    if (c.installed && c.ours) w.append(el('span', 'ok', inUse(c) ? 'In use' : 'Installed'));
    w.append(b);
    return w;
  }
  // Of two downloaded sizes for one language, the setting decides; otherwise the one that is there
  const inUse = c => {
    if (c.active) return true;
    if (!c.lang) return false;
    const l = D.components.filter(x => x.lang === c.lang && x.installed),
      w = val('listen.size') === 'small' ? 'small' : 'large';
    return (l.find(x => x.size === w) || l[0])?.name === c.name;
  };
  async function watch(name) {
    clearTimeout(timer);
    if (box.hidden) return;
    const j = await api('job').catch(() => null),
      n = box.querySelector(`[data-comp="${name}"] .note`);
    if (!j || !n) return;
    if (['running', 'waiting'].includes(j.state)) {
      note(n, j.state === 'waiting' ? 'Waiting for other work to finish.' : `${j.text}, ${Math.round(j.p * 100)}%`);
      for (const b of box.querySelectorAll('.comp button')) b.disabled = true;
      timer = setTimeout(() => watch(name), 600);
    } else {
      D = await api('settings');
      draw();
      if (j.state === 'failed') note(box.querySelector(`[data-comp="${name}"] .note`), j.error, true);
    }
  }
  // ---- D compiler: which one works, and other versions
  function compiler(s) {
    const l = D.components.filter(c => c.group === 'd'),
      w = el('div', 'set'),
      la = el('label'),
      sel = el('select'),
      n = el('p', 'note');
    sel.id = 'set-d.active';
    for (const c of l.filter(c => c.installed)) sel.append(new Option(c.label, c.name));
    if (!sel.options.length) sel.append(new Option('None yet', ''));
    sel.value = l.find(c => c.active)?.name || '';
    sel.disabled = !D.admin;
    sel.onchange = () =>
      act(sel, n, async () => {
        D = await post('settings', { name: 'd.active', value: sel.value });
        draw();
      });
    la.append(el('b', '', 'Compiler in use'), sel);
    w.append(la, el('p', 'dim', 'Compiles and runs the D code shown in videos.'), n);
    s.append(w, ...l.filter(c => c.ours).map(component));
    const g = el('div', 'set comp'),
      t = el('div'),
      n2 = el('p', 'note'),
      row = el('div', 'row'),
      a = el('select'),
      b = el('select');
    a.id = 'dkind';
    b.id = 'dversion';
    a.append(new Option('LDC, fast programs', 'ldc'), new Option('DMD, the reference compiler', 'dmd'));
    a.value = want.d;
    a.setAttribute('aria-label', 'Compiler');
    b.setAttribute('aria-label', 'Version');
    const have = new Set(l.map(c => c.name));
    const show = () => {
      const v = versions?.[want.d] || [];
      b.replaceChildren(
        ...(v.length
          ? v.map(
              (x, i) => new Option(x + (i ? '' : ', newest') + (have.has(`${want.d}@${x}`) ? ', downloaded' : ''), x),
            )
          : [new Option(versions ? 'Not available for this processor' : 'Loading', '')]),
      );
      if (v.includes(want.v)) b.value = want.v;
      want.v = b.value;
      go.disabled = !D.admin || !b.value || have.has(`${want.d}@${b.value}`);
    };
    const go = button('Download', () =>
      act(go, n2, async () => {
        const name = `${want.d}@${want.v}`;
        g.dataset.comp = name;
        await post('settings/components', { name, action: 'add' });
        watch(name);
      }),
    );
    a.onchange = () => {
      want = { d: a.value, v: '' };
      show();
    };
    b.onchange = () => {
      want.v = b.value;
      show();
    };
    row.append(a, b, go);
    t.append(
      el('b', '', 'Download another version'),
      el('p', 'dim', 'From the official releases. LDC is checked with its checksum, DMD with its signature.'),
      row,
      n2,
    );
    g.append(t);
    s.append(g);
    show();
    if (!versions)
      api('do/downloads.versions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }).then(
        x => {
          versions = x;
          if (g.isConnected) show();
        },
        e => note(n2, e.message, true),
      );
  }
  // ---- how the studio looks
  function appearance(s) {
    const g = el('div', 'designs'),
      d = find('look.design'),
      m = find('look.mode'),
      now = getLook();
    for (const [k, t] of Object.entries(d.options)) {
      const b = el('button'),
        e = el('div', 'demo');
      b.type = 'button';
      b.dataset.design = k;
      b.dataset.mode = now.dark ? 'dark' : 'light';
      b.setAttribute('aria-pressed', now.design === k);
      e.append(el('i'), el('i'), el('i'));
      b.append(e, el('span', '', t));
      b.onclick = async () => {
        setLook({ design: k });
        post('settings', { name: 'look.design', value: k }).catch(() => {});
        draw();
      };
      g.append(b);
    }
    const f = field({ ...m, value: now.mode });
    const sel = f.querySelector('select');
    sel.onchange = () => {
      setLook({ mode: sel.value });
      post('settings', { name: 'look.mode', value: sel.value }).catch(() => {});
      draw();
    };
    s.append(el('p', 'dim', 'Changes the studio, never your videos.'), g, f);
  }
  // ---- what was spent
  function spending(s) {
    const x = D.spending,
      p = el('div', 'set');
    p.append(el('p', '', `Spent today ${money(x.day)}, this week ${money(x.week)}, this month ${money(x.month)}.`));
    for (const l of x.limits) {
      const b = el('div', 'meterbar' + (l.used >= l.amount ? ' full' : '')),
        i = el('i');
      i.style.width = Math.min(100, l.amount ? (l.used / l.amount) * 100 : 100) + '%';
      b.append(i);
      p.append(
        b,
        el(
          'p',
          'dim',
          `${money(l.used)} of ${money(l.amount)} for ${x.periods[l.period]}${l.whose === 'user' ? ', your own limit from the admin' : D.panel ? ', shared by everyone' : ''}`,
        ),
      );
    }
    s.append(p);
  }
  // ---- other apps
  async function connections(s) {
    const w = el('div');
    s.append(
      el(
        'p',
        'dim',
        'Another AI app can work with the studio in your name over MCP: make projects, add material, give tasks to the assistant here, and fetch the finished videos. It never sees your keys, and paid work needs a confirmation.',
      ),
      w,
    );
    if (!conns)
      try {
        conns = (await run('connections.list')).connections;
      } catch (e) {
        return w.append(el('p', 'bad', e.message));
      }
    for (const c of conns) {
      const r = el('div', 'set comp'),
        d = el('div'),
        n = el('p', 'note');
      d.append(
        el('b', '', c.name),
        el('p', 'dim', `Ends in ${c.ends}. ${c.used ? 'Last used ' + moment(c.used) : 'Not used yet'}.`),
        n,
      );
      const b = button('Remove', async () => {
        if (await ask(`"${c.name}" can no longer use the studio.`, { yes: 'Remove', danger: true }))
          act(b, n, async () => {
            await run('connections.remove', { id: c.id });
            conns = null;
            draw();
          });
      });
      r.append(d, b);
      w.append(r);
    }
    if (fresh) {
      const url = location.origin + '/mcp',
        cmd = `claude mcp add --transport http studio ${url} --header "Authorization: Bearer ${fresh.token}"`,
        q = el('div', 'panel'),
        copy = (t, x) =>
          button(t, async () => {
            await navigator.clipboard.writeText(x);
            toast('Copied.');
          });
      const r = el('div', 'row');
      r.append(
        copy('Copy command', cmd),
        copy('Copy only the token', fresh.token),
        button('I have saved it', () => {
          fresh = null;
          draw();
        }),
      );
      q.append(
        el('b', '', `"${fresh.name}" is ready`),
        el('p', 'dim', 'The token is shown only now. For Claude Code, run this in a terminal:'),
        el('code', 'token', cmd),
        el('p', 'dim', `Other apps need the address ${url} and the header "Authorization: Bearer ..." with the token.`),
        r,
      );
      w.append(q);
    }
    const f = el('div', 'set'),
      i = el('input'),
      r = el('div', 'row'),
      n = el('p', 'note'),
      b = button('Connect an app', () =>
        act(b, n, async () => {
          fresh = await run('connections.create', { name: i.value });
          conns = null;
          draw();
        }),
      );
    i.placeholder = 'Claude Code';
    i.id = 'conname';
    i.setAttribute('aria-label', 'Name of the app');
    r.append(i, b);
    f.append(r, n);
    w.append(f);
  }
  function account(s) {
    const me = D.me,
      f = el('div', 'set'),
      n = el('p', 'note'),
      name = el('input'),
      old = el('input'),
      p = el('input'),
      r = el('div', 'row'),
      r2 = el('div', 'row');
    name.value = me.name || '';
    name.setAttribute('aria-label', 'Your name');
    old.type = p.type = 'password';
    old.placeholder = 'Current password';
    p.placeholder = 'New password, at least 10 characters';
    old.autocomplete = 'current-password';
    p.autocomplete = 'new-password';
    old.setAttribute('aria-label', 'Current password');
    p.setAttribute('aria-label', 'New password');
    const a = button('Save name', () =>
        act(a, n, async () => {
          await run('account.change', { name: name.value });
          note(n, 'Saved.');
        }),
      ),
      b = button('Change password', () =>
        act(b, n, async () => {
          await run('account.change', { old: old.value, password: p.value });
          old.value = p.value = '';
          note(n, 'Changed. Everywhere else you are signed out.');
        }),
      );
    r.append(name, a);
    r2.append(old, p, b);
    f.append(el('p', 'dim', `User name: ${me.login}`), r, r2, n);
    s.append(f);
  }
  const steps = () => {
    const inst = n => D.components.find(c => c.name === n)?.installed,
      a = val('assistant.tool'),
      l = val('listen.provider');
    return [
      [
        'Choose an AI assistant',
        inst(a) &&
          (a === 'claude' || set('openrouter') || set('openrouter.assistant')) &&
          (a === 'claude' || !!val('assistant.model')),
        'assistant',
      ],
      [
        'For generated pictures, clips and voices: add an OpenRouter key',
        set('openrouter') || set('openrouter.images'),
        'keys',
      ],
      [
        'For footage: choose speech recognition',
        l === 'vosk'
          ? D.components.some(c => c.lang && c.installed) && inst('vosk')
          : l === 'openrouter' && (set('openrouter') || set('openrouter.listen')),
        'listen',
      ],
      ['Set a spending limit', D.spending.limits.length > 0, 'limits'],
    ];
  };
  // Drawing again keeps the keyboard where it was
  const place = () => {
    const a = document.activeElement;
    if (!a || !box.contains(a)) return null;
    const i = a.closest('.pick')?.querySelector('select,input') || a;
    return i.id ? `#${CSS.escape(i.id)}` : i.dataset.design ? `[data-design="${i.dataset.design}"]` : null;
  };
  function draw() {
    const typed = [...box.querySelectorAll('input[type=password][id],input#conname')]
      .filter(i => i.value)
      .map(i => [i.id, i.value]);
    redraw();
    for (const [id, v] of typed) {
      const i = document.getElementById(id);
      if (i && !i.value) i.value = v;
    }
  }
  function redraw() {
    const y = scrollY,
      at = place() || stay,
      body = el('div', 'setbody'),
      nav = el('nav', 'setnav'),
      jump = (id, t) => {
        const a = el('a', '', t);
        a.href = '#settings';
        a.onclick = e => {
          e.preventDefault();
          box
            .querySelector('#g-' + id)
            .scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        };
        return a;
      };
    const sec = (id, t) => {
        const s = el('section');
        s.id = 'g-' + id;
        s.append(el('h2', '', t));
        body.append(s);
        nav.append(jump(id, t));
        return s;
      },
      start = sec('start', 'Set up'),
      ol = el('ul', 'steps');
    for (const [t, done, g] of steps()) {
      const li = el('li', done ? 'done' : '');
      li.append(jump(g, t), el('span', 'dim', done ? 'Done' : 'Not yet'));
      ol.append(li);
    }
    start.append(
      ol,
      el(
        'p',
        'dim',
        'Everything here is optional, and nothing is downloaded until you press its button. You can also ask the assistant in any video: "configure the studio". How one video looks and sounds is chosen in that video, not here.',
      ),
    );
    appearance(sec('look', 'Appearance'));
    const ks = sec('keys', 'Keys');
    ks.append(
      el(
        'p',
        'dim',
        D.panel && !D.admin
          ? 'Stored on the server for you. They are never shown again in full.'
          : `Kept on this computer in ${D.data}. They are never shown again in full.`,
      ),
      ...D.keys.filter(k => !k.group).map(keyField),
    );
    for (const [g, t] of Object.entries(D.groups)) {
      if (['look'].includes(g) || (g === 'studio' && !D.admin)) continue;
      const s = sec(g, t);
      if (g === 'limits') spending(s);
      if (g === 'd') {
        compiler(s);
        continue;
      }
      s.append(...D.settings.filter(x => x.group === g && x.applies && !x.hidden).map(field));
      if (g === 'voice')
        s.append(
          el(
            'p',
            'dim',
            'The service and the voice are chosen in each video. Your own cloned voice works with ElevenLabs, whose key is under Keys.',
          ),
        );
      if (PURPOSE[g]?.()) s.append(...whichKey(g));
      const c = D.components.filter(
        c =>
          c.group === g &&
          (g !== 'listen' || val('listen.provider') === 'vosk') &&
          (g !== 'assistant' || c.name === val('assistant.tool') || (c.installed && c.ours)),
      );
      s.append(...c.map(component));
      // Its settings stand on another page
      if (s.children.length < 2) {
        s.remove();
        nav.lastChild.remove();
      }
    }
    connections(sec('connections', 'Connections'));
    if (D.panel && D.me) account(sec('account', 'Your account'));
    const head = el('header', 'homehead');
    head.append(el('h1', '', 'Settings'));
    const wrap = el('div', 'setwrap');
    wrap.append(nav, body);
    box.replaceChildren(head, wrap);
    scrollTo(0, y);
    if (at) setTimeout(() => box.querySelector(at)?.focus({ preventScroll: true }));
  }
  return {
    async open() {
      try {
        D = await api('settings');
        lists = {};
        conns = null;
        draw();
        const j = await api('job');
        if (['running', 'waiting'].includes(j?.state) && j.cmd === 'components')
          for (const c of D.components) if (j.text.endsWith(' ' + c.label)) watch(c.name);
      } catch (e) {
        box.replaceChildren(el('p', 'bad', e.message));
      }
    },
    async hint(e) {
      if (localStorage.setup === 'done') {
        e.hidden = true;
        return;
      }
      D = await api('settings');
      const left = steps().filter(s => !s[1]).length;
      e.hidden = !left;
      const a = el('a', 'button', 'Open Settings');
      a.href = '#settings';
      e.replaceChildren(
        el('p', '', `${left} set-up step${left === 1 ? '' : 's'} left. You can also do them later.`),
        a,
        button('Hide', () => {
          localStorage.setup = 'done';
          e.hidden = true;
        }),
      );
    },
  };
}
