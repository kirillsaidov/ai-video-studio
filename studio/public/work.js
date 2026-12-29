// Work: what the assistants, the schedule and the studio are doing in all projects, also while other pages are open
import { recent } from '/engine/dates.mjs';
import { el, icon, iconButton, toast } from '/studio/ui.js';
export function workPage({ $, act, get, chat, shows, unread }) {
  const box = $('tasks'),
    nav = document.querySelector('#nav [data-page=tasks] .count'),
    top = $('towork'),
    nodes = new Map();
  let timer = 0,
    turn = 0,
    known = null; // what was unread the last time, to notice what is new
  const can = 'Notification' in window && isSecureContext,
    wants = () => can && Notification.permission === 'granted' && localStorage.notify === '1';
  const head = el('header', 'homehead'),
    bell = el('button', '', ''),
    clear = el('button', '', 'Mark all as read'),
    ul = el('ul');
  ul.id = 'worklist';
  head.append(el('h1', '', 'Work'), el('span', 'grow'), clear, bell);
  clear.onclick = async () => {
    await act('work.seen').catch(e => toast(e.message, true));
    look();
  };
  bell.onclick = async () => {
    if (wants()) localStorage.notify = '0';
    else if ((await Notification.requestPermission()) === 'granted') localStorage.notify = '1';
    else
      toast(
        'The browser does not allow notifications for this page. You can change this in its settings for this address.',
        true,
      );
    ring();
  };
  const ring = () => {
    bell.hidden = !can;
    bell.textContent = wants() ? 'Notifications are on' : 'Notify me';
    bell.setAttribute('aria-pressed', wants());
    bell.title = wants()
      ? 'Turn notifications of the browser off'
      : 'A notification of the browser when something is finished or needs you. The studio has to be open in a tab.';
  };
  const empty = el(
    'p',
    'dim',
    'Nothing is going on. Give the AI a task in a project: it goes on when you open another project, close this page or sign out, and it is shown here.',
  );
  box.append(head, empty, ul);
  const href = x => (['schedule', 'series'].includes(x.open) ? '#jobs' : x.open ? '#/' + x.project : '');
  function row(x) {
    const li = el('li', `is-${x.group} was-${x.state}${x.unread ? ' unread' : ''}`),
      a = el('a');
    let c;
    if (x.cover) {
      c = el('img', 'cover');
      c.src = `/videos/${x.project}/${x.cover}`;
      c.alt = '';
    } else {
      c = el('span', 'cover blank');
      c.append(icon(x.type === 'series' ? 'folder' : x.kind === 'script' || !x.project ? 'text' : 'video'));
    }
    a.append(
      c,
      Object.assign(el('b', '', x.name), { title: x.name }),
      el('span', 'about'),
      el('span', 'dim len', x.unread ? recent(x.at) : ''),
    );
    if (x.open) a.href = href(x);
    if (x.open === 'project') a.onclick = () => chat(x.project);
    li.append(a);
    const does = x.next ? [x.next] : x.stop,
      r = el('div', 'do');
    if (does) {
      const b = el('button', '', x.next ? 'Continue' : 'Stop');
      b.setAttribute('aria-label', `${b.textContent} ${x.name}`);
      b.onclick = async () => {
        b.disabled = true;
        // One may have ended in the meantime; the others are stopped all the same
        const bad = (
          await Promise.all(
            does.map(d =>
              act(d.do, d.with).then(
                () => '',
                e => e.message,
              ),
            ),
          )
        ).filter(Boolean);
        if (bad.length === does.length) toast(bad[0], true);
        b.disabled = false;
        look();
      };
      r.append(b);
    }
    if (x.seen)
      r.append(
        iconButton('check', `Mark ${x.name} as read`, async () => {
          await act(x.seen.do, x.seen.with).catch(e => toast(e.message, true));
          look();
        }),
      );
    if (r.childNodes.length) li.append(r);
    return li;
  }
  // Only a row that changed is made anew, so that the focus stays
  function draw(l) {
    const ids = new Set(l.map(x => x.id));
    for (const [id, n] of nodes)
      if (!ids.has(id)) {
        n.d.remove();
        nodes.delete(id);
      }
    let at = ul.firstChild;
    for (const x of l) {
      const { status, why = '', at: when, ...rest } = x,
        sig = JSON.stringify([rest, x.unread && when]),
        old = nodes.get(x.id);
      let d = old?.d;
      if (old?.sig !== sig) {
        d = row(x);
        if (old) {
          const f = old.d.contains(document.activeElement) && document.activeElement.tagName.toLowerCase();
          if (at === old.d) at = d;
          old.d.replaceWith(d);
          if (f) (d.querySelector(f) || d.querySelector('a')).focus();
        }
        nodes.set(x.id, { d, sig });
      }
      const s = d.querySelector('.about');
      if (s.textContent !== status) s.textContent = status;
      s.title = why;
      if (d !== at) ul.insertBefore(d, at);
      else at = at.nextSibling;
    }
    empty.hidden = !!l.length;
    clear.hidden = !l.some(x => x.unread);
  }
  // A message about what is new since the last look, wherever the user is
  function news(l) {
    const was = known,
      key = x => `${x.id} ${x.ended}`;
    known = new Set(l.map(key));
    if (!was) return;
    for (const x of l) {
      if (was.has(key(x))) continue;
      const name = x.name || x.title,
        plan =
          x.type === 'series' || (x.type === 'schedule' && (x.group === 'needs' || x.state === 'failed' || !x.project)),
        text =
          x.group === 'needs'
            ? x.state === 'review'
              ? `The plan of "${name}" is ready and waits for you.`
              : `"${name}" needs your answer.`
            : x.state === 'failed'
              ? `"${name}" stopped: ${x.error || 'there was a problem.'}`
              : x.type === 'series'
                ? `"${name}": ${x.say}.`
                : x.type === 'assistant'
                  ? `New reply in "${name}".`
                  : `"${name}" is ready.`,
        // The Work page shows it itself, and the bar on top of an open project the end of long work
        here = !box.hidden || (plan && !$('jobs').hidden) || (x.type === 'job' && x.project === get()),
        go = () => {
          if (!plan) chat(x.project);
          location.hash = plan ? '#jobs' : '#/' + x.project;
        };
      if (!here || document.hidden) toast(text, x.state === 'failed', { text: 'Open', run: go });
      if (wants() && (document.hidden || !document.hasFocus()))
        try {
          const n = new Notification('Video studio', { body: text, tag: key(x) });
          n.onclick = () => {
            focus();
            go();
            n.close();
          };
        } catch {}
    }
  }
  // How many rows the page has. Its color says whether something is unread, a turning ring that something is being done.
  function sign(at, l, before, where) {
    const n = f => l.filter(f).length,
      fresh = n(x => x.unread),
      going = n(x => x.working),
      rest = n(x => !x.unread && !x.working),
      text = [going && `${going} in progress`, rest && `${rest} waiting`, fresh && `${fresh} not read yet`].filter(
        Boolean,
      );
    at.hidden = !l.length;
    at.classList.toggle('new', !!fresh);
    at.classList.toggle('busy', !!going);
    if (at.textContent !== before + l.length)
      at.replaceChildren(...(before ? [el('span', '', before)] : []), String(l.length));
    at.title = text.join(', ') + where;
    at.setAttribute('aria-label', `${before}${text.join(', ')}${where}`);
  }
  const fetchAll = () => act('work.list', { brief: true });
  async function look() {
    clearTimeout(timer);
    const mine = ++turn;
    try {
      let X = await fetchAll();
      if (await read(X.items.filter(x => x.unread))) X = await fetchAll();
      if (mine !== turn) return;
      const l = X.items.filter(x => x.unread);
      news(l);
      sign(nav, X.cards, '', '');
      sign(
        top,
        X.cards.filter(x => x.project !== get()),
        'Work ',
        ' in other projects',
      );
      unread(!!get() && l.some(x => x.type === 'assistant' && x.project === get()));
      if (!box.hidden) draw(X.cards);
    } catch {}
    if (mine === turn) timer = setTimeout(look, box.hidden ? 4000 : 1500);
  }
  // What is on the screen is read: a reply in the chat, a video when its project is open, and all jobs on their page
  async function read(l) {
    if (document.hidden) return false;
    const p = get(),
      ids = [];
    for (const x of l)
      if (
        x.type === 'assistant'
          ? p && x.project === p && (await shows(x.id))
          : (p && x.project === p && x.group !== 'needs') ||
            (['schedule', 'series'].includes(x.type) && !$('jobs').hidden)
      )
        ids.push(x.id);
    for (const id of ids) await act('work.seen', { id });
    return ids.length > 0;
  }
  addEventListener('visibilitychange', () => document.hidden || look());
  return {
    look,
    async open() {
      ring();
      await look();
    },
  };
}
