// Signing in, and the admin panel: users, rights, limits, work in progress and what happened.
import { el, ask, menu, iconButton, toast } from '/studio/ui.js';
const PERIOD = { day: 'a day', week: 'a week', month: 'a month' },
  when = t => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'),
  money = x => '$' + (x || 0).toFixed(2),
  big = b => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB');
export function gate({ $, post }, me) {
  const box = $('gate'),
    f = el('form'),
    err = el('p', 'bad'),
    field = (t, type, ac) => {
      const l = el('label', 'field', t),
        i = el('input');
      i.type = type;
      i.autocomplete = ac;
      i.required = true;
      l.append(i);
      f.append(l);
      return i;
    };
  box.hidden = false;
  err.setAttribute('role', 'alert');
  f.append(
    el('h1', '', 'Video studio'),
    el(
      'p',
      'dim',
      me.setup
        ? 'Create the admin. The code is in the output of the studio, where it was started (with Docker: docker compose logs).'
        : 'Sign in to continue.',
    ),
  );
  const code = me.setup && field('Code', 'text', 'one-time-code'),
    login = field('User name', 'text', 'username'),
    pass = field(
      me.setup ? 'Password, at least 10 characters' : 'Password',
      'password',
      me.setup ? 'new-password' : 'current-password',
    ),
    b = el('button', 'primary', me.setup ? 'Create admin' : 'Sign in');
  login.autocapitalize = 'none';
  f.append(err, b);
  f.onsubmit = async e => {
    e.preventDefault();
    b.disabled = true;
    err.textContent = '';
    try {
      await post(me.setup ? 'setup' : 'signin', { code: code?.value, login: login.value, password: pass.value });
      location.reload();
    } catch (x) {
      err.textContent = x.message;
      b.disabled = false;
    }
  };
  box.replaceChildren(f);
  (code || login).focus();
}
export function usersPage({ $, act }) {
  const box = $('users');
  let X,
    timer = 0;
  const safe = f => async () => {
      try {
        await f();
      } catch (e) {
        toast(e.message, true);
      }
    },
    btn = (t, f, c) => {
      const b = el('button', c, t);
      b.type = 'button';
      b.onclick = safe(f);
      return b;
    };
  function form(u) {
    const d = el('dialog'),
      f = el('form'),
      err = el('p', 'bad'),
      field = (t, i, help) => {
        const l = el('label', 'field', t);
        l.append(i);
        if (help) l.append(el('small', 'dim', help));
        f.append(l);
        return i;
      },
      inp = (type, v = '') => {
        const i = el('input');
        i.type = type;
        i.value = v;
        return i;
      };
    d.style.width = '520px';
    err.setAttribute('role', 'alert');
    f.append(el('h2', '', u ? `Change ${u.login}` : 'New user'));
    const login = field('User name', inp('text', u?.login)),
      name = field('Name', inp('text', u?.name)),
      pass = field(
        u ? 'New password' : 'Password',
        inp('password'),
        u
          ? 'Empty: it stays the same. A new one signs the user out everywhere.'
          : 'At least 10 characters. Tell it to them in person; they can change it in Settings.',
      ),
      role = el('select');
    login.required = true;
    login.autocapitalize = 'none';
    pass.autocomplete = 'new-password';
    pass.required = !u;
    role.append(new Option('User', 'user'), new Option('Admin: may also manage users and studio settings', 'admin'));
    role.value = u?.role || 'user';
    field('Role', role);
    const box2 = el('fieldset'),
      ticks = {};
    box2.append(el('legend', '', 'May'));
    for (const [k, [t, help]] of Object.entries(X.rights)) {
      const l = el('label', 'row'),
        i = el('input'),
        s = el('span', '', t);
      i.type = 'checkbox';
      i.checked = u ? !!u.rights[k] : k === 'generate';
      ticks[k] = i;
      s.append(el('small', 'dim', ' ' + help));
      l.append(i, s);
      l.style.flexWrap = 'nowrap';
      l.style.alignItems = 'start';
      box2.append(l);
    }
    f.append(box2);
    const amount = inp('number', u?.limit?.amount ?? ''),
      period = el('select');
    amount.min = 0;
    amount.step = 1;
    amount.placeholder = 'No own limit';
    amount.setAttribute('aria-label', 'Limit in US dollars');
    period.append(...Object.entries(PERIOD).map(([k, t]) => new Option(t, k)));
    period.value = u?.limit?.period || 'month';
    period.setAttribute('aria-label', 'Period');
    const r = el('div', 'row');
    r.append(amount, period);
    f.append(
      el('p', '', 'Spending limit in US dollars'),
      r,
      el(
        'p',
        'dim',
        'Counts what is paid with the shared keys and with their own. The limit of the studio applies as well.',
      ),
    );
    role.onchange = () => (box2.hidden = role.value === 'admin');
    role.onchange();
    const m = el('menu'),
      no = el('button', '', 'Cancel'),
      yes = el('button', 'primary', u ? 'Save' : 'Create user');
    no.type = 'button';
    no.onclick = () => d.close();
    m.append(no, yes);
    f.append(err, m);
    f.onsubmit = async e => {
      e.preventDefault();
      yes.disabled = true;
      try {
        const x = {
          login: login.value,
          name: name.value,
          role: role.value,
          rights: Object.fromEntries(Object.entries(ticks).map(([k, i]) => [k, i.checked])),
          limit: { amount: amount.value === '' ? null : +amount.value, period: period.value },
          ...(pass.value ? { password: pass.value } : {}),
        };
        await (u ? act('users.change', { id: u.id, ...x }) : act('users.create', x));
        d.close();
        load();
      } catch (x) {
        err.textContent = x.message;
        yes.disabled = false;
      }
    };
    d.append(f);
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
    login.focus();
  }
  async function remove(u) {
    const s = el('select');
    s.setAttribute('aria-label', 'Their videos');
    s.append(
      new Option('Give their videos to me', 'give'),
      new Option('Leave the files on the disk', 'keep'),
      new Option('Delete their videos for good', 'delete'),
    );
    if (
      !(await ask(`${u.login} can no longer sign in, and their connections stop working.`, {
        title: `Delete ${u.login}?`,
        yes: 'Delete user',
        danger: true,
        more: s,
      }))
    )
      return;
    if (
      s.value === 'delete' &&
      !(await ask(
        `${u.projects} video${u.projects === 1 ? '' : 's'} of ${u.login} (${big(u.bytes)}) are deleted. This cannot be undone.`,
        { title: 'Also delete the videos?', yes: 'Delete for good', danger: true },
      ))
    )
      return;
    await act('users.delete', { id: u.id, projects: s.value, confirm: true });
    load();
  }
  async function sessions(u) {
    const l = (await act('users.sessions', { id: u.id })).sessions,
      d = el('div');
    for (const s of l)
      d.append(
        el(
          'p',
          'dim',
          `${when(s.seen)}, ${/Mobile|Android|iPhone/.test(s.agent) ? 'phone or tablet' : 'computer'}, ${/Firefox/.test(s.agent) ? 'Firefox' : /Edg/.test(s.agent) ? 'Edge' : /Chrome/.test(s.agent) ? 'Chrome' : /Safari/.test(s.agent) ? 'Safari' : 'another browser'}`,
        ),
      );
    if (!l.length) return toast(`${u.login} is not signed in anywhere.`);
    if (
      await ask('', {
        title: `Where ${u.login} is signed in`,
        yes: 'Sign out everywhere',
        no: 'Close',
        danger: true,
        more: d,
      })
    ) {
      await act('users.signout', { id: u.id });
      toast('Signed out.');
      load();
    }
  }
  function draw(log, jobs) {
    const h = el('header', 'homehead');
    h.append(
      el('h1', '', 'Users'),
      el('span', 'grow'),
      btn('New user', async () => form(), 'primary'),
    );
    const t = el('table'),
      head = el('tr');
    for (const [x, c] of [
      ['User'],
      ['May'],
      ['Spent', 'num'],
      ['Limit', 'num'],
      ['Videos', 'num'],
      ['Storage', 'num'],
      ['Last seen'],
      [''],
    ])
      head.append(el('th', c, x));
    const th = el('thead');
    th.append(head);
    t.append(th);
    const tb = el('tbody');
    for (const u of X.users) {
      const r = el('tr'),
        a = el('td'),
        mayList =
          u.role === 'admin'
            ? 'Everything, admin'
            : Object.entries(X.rights)
                .filter(([k]) => u.rights[k])
                .map(([, v]) => v[0].toLowerCase())
                .join(', ') || 'Only own files';
      r.dataset.user = u.login;
      a.append(
        el('b', '', u.name || u.login),
        ' ',
        el('span', 'dim', [u.name && u.name !== u.login ? u.login : '', u.me ? 'you' : ''].filter(Boolean).join(', ')),
      );
      if (u.disabled) a.append(' ', el('span', 'tag', 'Disabled'));
      const end = el('td');
      end.append(
        iconButton('more', `More for ${u.login}`, e =>
          menu(e.currentTarget, [
            { text: 'Change', run: () => form(u) },
            { text: `Signed in: ${u.sessions}`, run: safe(() => sessions(u)) },
            !u.me && {
              text: u.disabled ? 'Enable' : 'Disable',
              run: safe(async () => {
                await act('users.change', { id: u.id, disabled: !u.disabled });
                load();
              }),
            },
            !u.me && u.id !== '' && null,
            !u.me && u.id !== '' && { text: 'Delete', danger: true, run: safe(() => remove(u)) },
          ]),
        ),
      );
      r.append(
        a,
        el('td', 'dim', mayList),
        el('td', 'num', money(u.spent)),
        el('td', 'num', u.limit ? `${money(u.limit.amount)} ${PERIOD[u.limit.period]}` : 'None'),
        el('td', 'num', String(u.projects)),
        el('td', 'num', big(u.bytes)),
        el('td', 'dim', when(u.seen)),
        end,
      );
      tb.append(r);
    }
    t.append(tb);
    const sc = el('div', 'scrollx');
    sc.append(t);
    const all = el('section');
    all.append(el('h2', '', 'Work in progress'));
    const live = jobs.filter(j => ['running', 'waiting'].includes(j.state));
    for (const j of live) {
      const r = el('div', 'row');
      r.append(
        el('span', '', `${j.who || ''} ${j.project || 'Studio'}: ${j.text || j.cmd}`),
        el('span', 'dim', j.state === 'waiting' ? 'Waiting' : Math.round((j.p || 0) * 100) + '%'),
      );
      all.append(r);
    }
    if (!live.length) all.append(el('p', 'dim', 'Nothing is running.'));
    const w = el('section'),
      ol = el('ol', 'log');
    w.append(el('h2', '', 'What happened'));
    for (const a of log)
      ol.append(el('li', '', `${when(a.at)}  ${a.login || ''}  ${a.what}${a.about ? ': ' + a.about : ''}`));
    w.append(ol);
    for (const s of [all, w]) s.style.marginTop = '36px';
    box.replaceChildren(
      h,
      sc,
      el(
        'p',
        'dim',
        'A user with the right "Terminal" can reach everything the studio can reach, also the files of others. The Claude plan of this computer belongs to its owner: other users need OpenCode, or Claude Code with an Anthropic key.',
      ),
      all,
      w,
    );
  }
  async function load() {
    try {
      const [x, a, j] = await Promise.all([
        act('users.list'),
        act('users.activity'),
        act('jobs.list', { everyone: true }),
      ]);
      X = x;
      draw(a.activity, j.jobs);
    } catch (e) {
      box.replaceChildren(el('p', 'bad', e.message));
    }
  }
  return { open: load };
}
