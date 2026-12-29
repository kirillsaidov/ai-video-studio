// Work: what the assistants, the schedule and the studio are doing in all projects, also while other pages are open
import { moment, recent } from '/engine/dates.mjs';
import { el, icon, toast } from '/studio/ui.js';
import { markdown } from '/studio/markdown.js';
import { answers, span, stepText } from '/studio/chat.js';
const PARTS = [
  ['needs', 'Needs you'],
  ['working', 'Working'],
  ['waiting', 'Waiting'],
  ['ended', 'Finished'],
];
const ENDS = { done: 'Finished', failed: 'Stopped by a problem', stopped: 'Stopped' };
export function workPage({ $, act, get, marks, chat }) {
  const box = $('tasks'),
    nav = document.querySelector('#nav [data-page=tasks] .count'),
    top = $('towork'),
    parts = {},
    nodes = new Map(),
    opened = new Set();
  let timer = 0,
    tick = 0,
    states = null, // what each task was the last time, to notice what has changed
    seenAt = '';
  const can = 'Notification' in window && isSecureContext,
    wants = () => can && Notification.permission === 'granted' && localStorage.notify === '1';
  const head = el('header', 'homehead'),
    bell = el('button', '', ''),
    body = el('div', 'sched');
  head.append(el('h1', '', 'Work'), el('span', 'grow'), bell);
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
  body.append(empty);
  for (const [k, t] of PARTS) {
    const s = el('section'),
      l = el('div');
    s.hidden = true;
    s.append(el('h2', '', t), l);
    parts[k] = { s, l };
    body.append(s);
  }
  const terms = el('section');
  terms.hidden = true;
  body.append(terms);
  box.append(head, body);
  const btn = (t, f, cls = '') => {
    const b = el('button', cls, t);
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f();
        await look();
      } catch (e) {
        toast(e.message, true);
      }
      b.disabled = false;
    };
    return b;
  };
  const link = x => {
    const a = el('a', 'button', 'Open');
    a.href = x.type === 'schedule' && !(x.project && x.state === 'done') ? '#schedule' : '#/' + x.project;
    if (x.type === 'assistant') a.onclick = () => chat(x.project);
    return a;
  };
  const say = x => (typeof x.say === 'object' ? stepText(x.say) : x.say);
  function item(x) {
    const s = el('section', `run task is-${x.group}${x.fresh ? ' fresh' : ''}`),
      h = el('div', 'row'),
      p = x.project;
    h.append(
      el('h3', '', p || x.title),
      el('span', 'state', x.group === 'ended' ? ENDS[x.state] : x.label || ''),
      el('span', 'grow'),
    );
    if (p || x.type === 'schedule') h.append(link(x));
    if (x.type === 'assistant') {
      if (x.state === 'paused') h.append(btn('Continue now', () => act('assistant.continue', { project: p })));
      if (['failed', 'stopped'].includes(x.state))
        h.append(btn(x.steps?.length ? 'Continue' : 'Try again', () => act('assistant.continue', { project: p })));
      if (['working', 'waiting'].includes(x.group)) h.append(btn('Stop', () => act('assistant.stop', { project: p })));
    } else if (x.type === 'schedule') {
      if (['working', 'waiting'].includes(x.group)) h.append(btn('Stop', () => act('schedule.stop', { id: x.id })));
      if (['failed', 'stopped'].includes(x.state))
        h.append(btn('Continue', () => act('schedule.continue', { id: x.id })));
    } else if (x.group !== 'ended') h.append(btn('Stop', () => act('jobs.stop', { id: x.id })));
    s.append(h);
    if (p || x.type !== 'schedule') s.append(el('p', 'what', x.title));
    if (x.group === 'working') {
      const w = el('p', 'dim now');
      w.append(el('span', 'since'), el('span', 'about'));
      s.append(w);
      if (x.type === 'job') {
        const m = el('div', 'meterbar');
        m.append(el('i'));
        s.append(m);
      }
    } else if (say(x)) s.append(el('p', x.state === 'paused' ? 'note' : 'dim', say(x)));
    if (x.group === 'needs') needs(s, x);
    if (x.error) s.append(el('p', 'bad', x.error));
    if (x.group === 'ended') {
      s.append(
        el(
          'p',
          'dim',
          [recent(x.ended), x.worked ? span(x.worked) : '', x.cost ? `$${x.cost.toFixed(x.cost < 0.1 ? 3 : 2)}` : '']
            .filter(Boolean)
            .join(', '),
        ),
      );
      if (x.answer) more(s, x, 'answer', 'Answer', d => markdown(d, x.answer));
    }
    if (x.steps?.length)
      more(s, x, 'steps', `${x.steps.length} step${x.steps.length === 1 ? '' : 's'}`, d => {
        const u = el('ol', 'log');
        for (const t of x.steps.slice().reverse()) u.append(el('li', t.bad ? 'bad' : '', stepText(t)));
        d.append(u);
      });
    return s;
  }
  function more(s, x, k, title, fill) {
    const d = el('details'),
      c = el('div', 'body'),
      id = `${x.id} ${k}`;
    fill(c);
    d.append(el('summary', '', title), c);
    d.open = opened.has(id);
    d.ontoggle = () => (d.open ? opened.add(id) : opened.delete(id));
    s.append(d);
  }
  function needs(s, x) {
    const d = el('div', 'body asked');
    if (x.type === 'assistant') markdown(d, x.answer || '');
    else d.append(el('p', 'ask', x.answer || ''));
    s.append(d);
    // A new limit or a recording is given where the schedule asks for it
    if (x.need && x.need !== 'answer') return;
    const send = text =>
        x.type === 'assistant'
          ? act('assistant.ask', { project: x.project, text })
          : act('schedule.answer', { id: x.id, text }),
      f = el('form', 'reply'),
      t = el('textarea'),
      go = el('button', 'primary', 'Answer'),
      r = el('div', 'row');
    t.rows = 2;
    t.setAttribute('aria-label', `Your answer for ${x.project || x.title}`);
    t.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        f.requestSubmit();
      }
    };
    f.onsubmit = async e => {
      e.preventDefault();
      if (!t.value.trim() || go.disabled) return t.focus();
      go.disabled = true;
      try {
        await send(t.value.trim());
        t.value = '';
        await look();
      } catch (e) {
        toast(e.message, true);
      }
      go.disabled = false;
    };
    r.append(go, ...(x.type === 'assistant' ? answers(x) : []).map(a => btn(a, () => send(a))));
    f.append(t, r);
    s.append(f);
  }
  // Only what changed is drawn anew, so that an answer being written and the focus stay
  function draw(X) {
    const ids = new Set(X.items.map(x => x.id));
    for (const [id, n] of nodes)
      if (!ids.has(id)) {
        n.d.remove();
        nodes.delete(id);
      }
    for (const [k] of PARTS) {
      let at = parts[k].l.firstChild;
      const l = X.items.filter(x => x.group === k);
      parts[k].s.hidden = !l.length;
      for (const x of l) {
        const sig = JSON.stringify({
            ...x,
            worked: x.group === 'working' ? 0 : x.worked,
            part: 0,
            say: x.group === 'working' ? 0 : x.say,
          }),
          old = nodes.get(x.id);
        let d = old?.d;
        if (old?.sig !== sig) {
          d = item(x);
          if (old) {
            if (at === old.d) at = d;
            old.d.replaceWith(d);
          }
          nodes.set(x.id, { d, sig });
        }
        if (d !== at) parts[k].l.insertBefore(d, at);
        else at = at.nextSibling;
        if (x.group === 'working') {
          d.dataset.from = Date.now() - x.worked;
          d.querySelector('.about').textContent = say(x) || 'Starting';
          const bar = d.querySelector('.meterbar i');
          if (bar) bar.style.width = `${Math.round((x.part || 0) * 100)}%`;
        }
      }
    }
    empty.hidden = !!X.items.length;
    terms.hidden = !X.terminals.length;
    const sig = JSON.stringify(X.terminals);
    if (terms.dataset.sig !== sig) {
      terms.dataset.sig = sig;
      terms.replaceChildren(
        el('h2', '', 'Open in a terminal'),
        el(
          'p',
          'dim',
          'The studio does not know whether these are working or waiting for you. They end when the studio is restarted.',
        ),
        ...X.terminals.map(t => {
          const s = el('section', 'run'),
            h = el('div', 'row'),
            a = el('a', 'button', 'Open');
          a.href = '#/' + t.project;
          h.append(el('h3', '', t.project), el('span', 'state', t.label), el('span', 'grow'), a);
          s.append(h);
          return s;
        }),
      );
    }
    clock();
  }
  function clock() {
    clearTimeout(tick);
    const l = parts.working.l.children;
    for (const d of l) d.querySelector('.since').textContent = span(Date.now() - +d.dataset.from);
    if (l.length && !box.hidden) tick = setTimeout(clock, 1000);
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
        (was.has(x.id) || x.ended > Date.now() - 60000),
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
        here = !box.hidden || (x.project && x.project === get()),
        go = () => {
          if (x.type === 'assistant') chat(x.project);
          location.hash = link(x).getAttribute('href');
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
      const X = await act('work.list', box.hidden ? { brief: true } : {});
      news(X);
      nav.hidden = !X.count;
      nav.textContent = X.count;
      nav.title = `${X.count} finished or waiting for you`;
      const others = X.items.filter(x => x.project !== get() && (x.group === 'needs' || x.fresh)).length;
      top.hidden = !others;
      top.textContent = `Work ${others}`;
      top.title = `${others} finished or waiting for you in other projects`;
      marks(X.projects);
      if (!box.hidden && X.items.every(x => x.group !== 'needs' || 'answer' in x)) {
        draw(X);
        // Looking at the page is seeing it; what is new keeps its mark until the page is opened again
        const fresh = X.items
          .filter(x => x.fresh)
          .map(x => x.id)
          .join();
        if (fresh && !document.hidden) {
          if (seenAt !== fresh) {
            seenAt = fresh;
            clearTimeout(look.seen);
            look.seen = setTimeout(() => act('work.seen').catch(() => {}), 2500);
          }
        }
      }
    } catch {}
    clearTimeout(timer);
    timer = setTimeout(look, box.hidden ? 4000 : 1500);
  }
  // The chat of a project shows the end itself
  let told = '';
  return {
    look,
    async seen(project) {
      const l = [...(states || [])].filter(([, g]) => g === 'ended').length,
        sig = `${project} ${l}`;
      if (told === sig || document.hidden) return;
      told = sig;
      await act('work.seen', { project }).catch(() => {});
    },
    async open() {
      ring();
      seenAt = '';
      await look();
    },
  };
}
