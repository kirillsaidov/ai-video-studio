// Work: what the assistants, the schedule and the studio are doing in all projects, also while other pages are open
import { el, icon, toast } from '/studio/ui.js';
export function workPage({ $, act, get, marks, chat }) {
  const box = $('tasks'),
    nav = document.querySelector('#nav [data-page=tasks] .count'),
    top = $('towork'),
    nodes = new Map();
  let timer = 0,
    states = null; // what each task was the last time, to notice what has changed
  const can = 'Notification' in window && isSecureContext,
    wants = () => can && Notification.permission === 'granted' && localStorage.notify === '1';
  const head = el('header', 'homehead'),
    bell = el('button', '', ''),
    clear = el('button', '', 'Clear finished'),
    ul = el('ul', 'grid');
  ul.id = 'workcards';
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
  const href = x => (x.open === 'schedule' ? '#schedule' : x.open ? '#/' + x.project : '');
  function card(x) {
    const li = el('li', `is-${x.group} was-${x.state}`),
      a = el('a');
    let c;
    if (x.cover) {
      c = el('img', 'cover');
      c.src = `/videos/${x.project}/${x.cover}`;
      c.alt = '';
    } else {
      c = el('span', 'cover blank');
      c.append(icon(x.kind === 'script' || !x.project ? 'text' : 'video'));
    }
    a.append(c, el('b', '', x.name), el('span', 'about'));
    if (x.open) a.href = href(x);
    if (x.open === 'project') a.onclick = () => chat(x.project);
    li.append(a);
    const does = x.next ? [x.next] : x.stop;
    if (does) {
      const r = el('div', 'do'),
        b = el('button', '', x.next ? 'Continue' : 'Stop');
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
      li.append(r);
    }
    return li;
  }
  // Only a card that changed is made anew, so that the focus stays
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
        sig = JSON.stringify(rest),
        old = nodes.get(x.id);
      let d = old?.d;
      if (old?.sig !== sig) {
        d = card(x);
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
    clear.hidden = !l.some(x => x.group === 'ended');
  }
  // A message about what has ended or asks since the last look, wherever the user is
  function news(X) {
    const was = states;
    states = new Map(X.items.map(x => [x.id, x.group]));
    if (!was) return;
    const l = X.items.filter(
      x =>
        ['needs', 'ended'].includes(x.group) &&
        x.state !== 'stopped' &&
        was.get(x.id) !== x.group &&
        // One that began and ended between two looks is new here, and one that is just loaded late is not
        (was.has(x.id) || x.ended > Date.now() - 60000) &&
        (x.project || x.type === 'schedule'),
    );
    for (const x of l) {
      const name = x.project || x.title,
        text =
          x.group === 'needs'
            ? `"${name}" needs your answer.`
            : x.state === 'done'
              ? x.type === 'job'
                ? `"${name}": ${x.title.toLowerCase()} is finished.`
                : `"${name}" is finished.`
              : `"${name}" stopped: ${x.error || 'there was a problem.'}`,
        mine = x.project && x.project === get(),
        // The chat of the open project shows the end itself, and the bar on top the end of long work
        here =
          !box.hidden || (mine && (x.type === 'job' || !($('chat').hidden || $('work').classList.contains('noside')))),
        plan = x.type === 'schedule' && (x.group === 'needs' || !x.project),
        go = () => {
          if (!plan) chat(x.project);
          location.hash = plan ? '#schedule' : '#/' + x.project;
        };
      if (!here || document.hidden) toast(text, x.state === 'failed', { text: 'Open', run: go });
      if (wants() && (document.hidden || !document.hasFocus()))
        try {
          const n = new Notification('Video studio', { body: text, tag: `${x.id} ${x.group}` });
          n.onclick = () => {
            focus();
            go();
            n.close();
          };
        } catch {}
    }
  }
  async function look() {
    clearTimeout(timer);
    try {
      const X = await act('work.list', { brief: true });
      news(X);
      nav.hidden = !X.count;
      nav.textContent = X.count;
      nav.title = `${X.count} finished or waiting for you`;
      const others = X.cards.filter(
        x => x.project !== get() && (x.group === 'needs' || (x.group === 'ended' && x.state !== 'stopped')),
      ).length;
      top.hidden = !others;
      top.textContent = `Work ${others}`;
      top.title = `${others} finished or waiting for you in other projects`;
      marks(X.projects);
      if (!box.hidden) draw(X.cards);
      if (!document.hidden) await opened(X.items.filter(x => x.fresh));
    } catch {}
    clearTimeout(timer);
    timer = setTimeout(look, box.hidden ? 4000 : 1500);
  }
  // What has ended is seen when its project is open, or the schedule if it has no project
  async function opened(l) {
    const p = get();
    if (p && l.some(x => x.project === p)) await act('work.seen', { project: p });
    if (!$('schedule').hidden) for (const x of l) if (!x.project) await act('work.seen', { id: x.id });
  }
  return {
    look,
    async open() {
      ring();
      await look();
    },
  };
}
