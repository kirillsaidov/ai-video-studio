// The assistant without a terminal: write what should happen, see what it does, answer its questions.
import { recent } from '/engine/dates.mjs';
import { el, ask, icon, iconButton, toast } from '/studio/ui.js';
import { markdown } from '/studio/markdown.js';
const TOOLS = {
  Bash: 'Ran',
  shell: 'Ran',
  bash: 'Ran',
  Read: 'Read',
  read: 'Read',
  Write: 'Wrote',
  write: 'Wrote',
  Edit: 'Changed',
  edit: 'Changed',
  Grep: 'Searched',
  grep: 'Searched',
  Glob: 'Looked for',
  glob: 'Looked for',
  Skill: 'Used the skill',
  skill: 'Used the skill',
  WebFetch: 'Opened',
  webfetch: 'Opened',
  WebSearch: 'Searched the web for',
  websearch: 'Searched the web for',
  Agent: 'Asked a helper:',
  Task: 'Asked a helper:',
  ToolSearch: 'Looked for a tool:',
  refused: 'Not allowed',
};
const IDEAS = {
  script: [
    'Write a script about ',
    'Check the whole video and fix what is wrong',
    'Add a title at the start and captions',
    'Make a thumbnail and the text for YouTube',
  ],
  footage: [
    'Make a first cut from the best moments',
    'Add titles and captions',
    'Make it shorter, about 60 seconds',
    'Make a vertical version',
  ],
};
export const span = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60
    ? `${s} s`
    : s < 3600
      ? `${Math.floor(s / 60)} min ${s % 60} s`
      : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};
// What a step was, in words
export const stepText = x => `${TOOLS[x.tool] || x.tool}${x.about ? ' ' + x.about : ''}`;
// Buttons for an answer: the choices it lists, or yes and no for a question that can be answered so
export function answers(m) {
  const text = (m.answer || m.text || '').trim(),
    q = /(?:^|[.!?:\n]\s*)([^.!?\n]*\?)["')*_\s]*$/.exec(text)?.[1]?.trim() || '',
    items = text
      .split('\n')
      .map(l => /^\s*(?:[-*]|\d+[.)])\s+(.{1,70})$/.exec(l)?.[1])
      .filter(Boolean);
  if (items.length >= 2 && items.length <= 5 && /\b(which|what|choose|prefer|or)\b/i.test(q))
    return items.map(x => x.replace(/\*\*|`/g, ''));
  return !/\bor\b/i.test(q) &&
    /^(\W*)(shall|should|do|does|is|are|may|can|could|would|want|okay|ok|ready|did|has|have)\b/i.test(q)
    ? ['Yes', 'No']
    : [];
}
export function chat({ $, act, api, get, reload, seen: looked }) {
  const box = $('chat'),
    talk = el('div'),
    form = el('form'),
    t = el('textarea'),
    r = el('div', 'row'),
    go = iconButton('up', 'Send', null, 'send'),
    stop = el('button', '', 'Stop'),
    clip = iconButton('clip', 'Add files'),
    pick = el('input'),
    who = el('select'),
    chips = el('div', 'attached');
  let name = '',
    timer = 0,
    tick = 0,
    seen = new Set(),
    nodes = new Map(),
    files = [],
    last = [],
    missing = '';
  const drafts = new Map();
  talk.id = 'talk';
  talk.setAttribute('aria-live', 'polite');
  form.id = 'say';
  t.rows = 1;
  t.placeholder = 'What should the assistant do?';
  t.setAttribute('aria-label', 'Message to the assistant');
  stop.type = 'button';
  go.type = 'submit';
  pick.type = 'file';
  pick.multiple = true;
  pick.hidden = true;
  who.setAttribute('aria-label', 'Assistant');
  const say = el('span', 'dim grow');
  r.append(clip, who, say, stop, go, pick);
  form.append(chips, t, r);
  // The script was changed by hand: one suggestion for all changes together
  const news = el('div', 'news'),
    newsText = el('span', 'grow'),
    look = el('button', 'primary', 'Let the AI check');
  let stale = null; // the changes a check has looked at, until the page has the new state
  look.onclick = () => check();
  news.hidden = true;
  news.setAttribute('role', 'status');
  news.append(
    newsText,
    look,
    iconButton('close', 'Not needed', async () => {
      try {
        await act('script.dismiss', { project: get().name });
        await reload();
      } catch (e) {
        toast(e.message, true);
      }
    }),
  );
  box.append(talk, news, form);
  const ready = () => !!get()?.assistants?.some(a => a.ready);
  function changed() {
    const c = get()?.script;
    if (name === get()?.name && busy()) stale = c;
    const on = !!c?.count && ready() && c !== stale;
    news.hidden = !on;
    if (on) newsText.textContent = `You changed the script: ${c.text}.`;
    for (const b of [$('toggleterm'), document.querySelector('.tabs [data-kind=chat]')])
      b.classList.toggle('hasnews', on);
    $('toggleterm').title = on
      ? 'The script was changed. The AI can check the pictures.'
      : 'Open or close the AI panel';
  }
  async function check() {
    if (open()) return;
    look.disabled = true;
    say.textContent = '';
    try {
      await act('script.check', { project: get().name, ...(who.value ? { with: who.value } : {}) });
      await poll();
      down();
    } catch (x) {
      say.textContent = x.message;
    }
    look.disabled = false;
  }
  const grow = () => {
      t.style.height = 'auto';
      t.style.height = Math.min(220, t.scrollHeight + 2) + 'px';
    },
    down = () => (talk.scrollTop = talk.scrollHeight);
  t.addEventListener('input', () => {
    grow();
    go.disabled = open() || !t.value.trim();
  });
  const busy = () => last.at(-1)?.state === 'working',
    // Also in line or paused: it goes on by itself, so nothing else can be sent
    open = () => ['working', 'waiting', 'paused'].includes(last.at(-1)?.state),
    label = id =>
      get()?.assistants?.find(a => a.id === id)?.label ||
      { claude: 'Claude Code', opencode: 'OpenCode' }[id] ||
      'Assistant';
  function message(m, final) {
    const mine = m.role === 'user',
      d = el('article', 'msg ' + (mine ? 'user' : 'ai')),
      face = el('span', 'face'),
      b = el('div', 'bubble'),
      head = el('div', 'who');
    if (mine) face.textContent = 'You';
    else face.append(icon('ai'));
    head.append(el('b', '', mine ? 'You' : label(m.tool)), el('time', '', recent(m.at)));
    b.append(head);
    d.append(face, b);
    const body = el('div', 'body');
    if (mine) {
      body.append(el('p', '', m.text));
      if (m.files?.length) {
        const f = el('div', 'attached');
        for (const x of m.files) {
          const c = el('span', 'chip');
          c.append(icon('clip'), x.split('/').pop());
          f.append(c);
        }
        body.append(f);
      }
    } else markdown(body, m.state === 'working' ? m.text || '' : m.answer || m.text || '');
    if (body.childNodes.length) b.append(body);
    if (mine) return d;
    if (m.steps?.length) {
      const s = el('details', 'steps'),
        l = m.steps.at(-1),
        line = stepText;
      s.open = seen.has(m.id);
      s.ontoggle = () => (s.open ? seen.add(m.id) : seen.delete(m.id));
      s.append(
        el('summary', '', m.state === 'working' ? line(l) : `${m.steps.length} step${m.steps.length === 1 ? '' : 's'}`),
      );
      const u = el('ul');
      for (const x of m.steps) u.append(el('li', x.bad ? 'bad' : '', line(x)));
      s.append(u);
      b.append(s);
    }
    if (m.state === 'working') {
      const w = el('p', 'working'),
        dots = el('span', 'dots');
      dots.append(el('i'), el('i'), el('i'));
      w.append(dots, el('span', 'since'));
      w.dataset.at = (m.from || m.at) - (m.worked || 0);
      b.append(w);
    }
    if (['waiting', 'paused'].includes(m.state)) {
      const w = el('div', 'answers'),
        q = el('button', '', 'Continue now');
      b.append(el('p', 'note', m.why || 'Waiting.'));
      q.onclick = () => go2(q);
      if (m.state === 'paused') {
        w.append(q);
        b.append(w);
      }
    }
    if (m.error) b.append(el('p', 'bad', m.error));
    if (m.state === 'stopped') b.append(el('p', 'dim', 'Stopped.'));
    if (final && m.state === 'asked') {
      const l = answers(m);
      if (l.length) {
        const a = el('div', 'answers');
        for (const x of l) {
          const q = el('button', '', x);
          q.onclick = () => send(x);
          a.append(q);
        }
        b.append(a);
      }
    }
    if (final && ['failed', 'stopped'].includes(m.state)) {
      const a = el('div', 'answers'),
        q = el('button', '', m.steps?.length || m.text ? 'Continue' : 'Try again');
      q.onclick = () => go2(q);
      a.append(q);
      b.append(a);
    }
    if ((m.ended || m.cost) && !['working', 'waiting', 'paused'].includes(m.state)) {
      b.append(
        el(
          'div',
          'foot',
          [m.ended ? span(m.worked || m.ended - m.at) : '', m.cost ? `$${m.cost.toFixed(m.cost < 0.1 ? 3 : 2)}` : '']
            .filter(Boolean)
            .join(', '),
        ),
      );
    }
    return d;
  }
  // The same request goes on where it was
  async function go2(b) {
    b.disabled = true;
    try {
      await act('assistant.continue', { project: get().name });
      await poll();
      down();
    } catch (e) {
      say.textContent = e.message;
      b.disabled = false;
    }
  }
  function empty() {
    const d = el('div', 'hello'),
      f = el('span', 'face');
    f.append(icon('ai'));
    d.append(
      f,
      el('h3', '', 'What should happen with this video?'),
      el(
        'p',
        'dim',
        'The assistant writes, builds and checks by itself, and asks when something is yours to decide. You can close the page meanwhile.',
      ),
    );
    const l = el('div', 'ideas');
    for (const x of IDEAS[get()?.kind === 'footage' ? 'footage' : 'script']) {
      const b = el('button', '', x.trim() + (x.endsWith(' ') ? ' …' : ''));
      b.onclick = () => {
        t.value = x;
        grow();
        t.focus();
        go.disabled = open() || !t.value.trim();
      };
      l.append(b);
    }
    d.append(l);
    return d;
  }
  function draw(ms) {
    const end = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
    last = ms;
    const ids = new Set(ms.map(m => m.id));
    for (const [id, n] of nodes)
      if (!ids.has(id)) {
        n.d.remove();
        nodes.delete(id);
      }
    if (!ms.length) {
      if (!talk.querySelector('.hello')) talk.replaceChildren(empty());
    } else talk.querySelector('.hello')?.remove();
    ms.forEach((m, i) => {
      const final = i === ms.length - 1,
        sig = JSON.stringify([m, final]),
        old = nodes.get(m.id);
      if (old?.sig === sig) return;
      const d = message(m, final);
      if (old) old.d.replaceWith(d);
      else talk.append(d);
      nodes.set(m.id, { sig, d });
    });
    const b = open();
    stop.hidden = !b;
    go.hidden = b;
    go.disabled = b || !t.value.trim();
    say.textContent = missing || (ms.at(-1)?.state === 'asked' ? 'It needs your answer.' : '');
    changed();
    if (end) down();
    clock();
  }
  function clock() {
    clearTimeout(tick);
    const w = talk.querySelector('.working');
    if (!w) return;
    w.querySelector('.since').textContent = span(Date.now() - +w.dataset.at);
    tick = setTimeout(clock, 1000);
  }
  function choices() {
    const l = (get()?.assistants || []).filter(a => a.ready),
      keep = localStorage.chatWith;
    who.replaceChildren(...l.map(a => new Option(a.label, a.id)));
    who.value = l.some(a => a.id === keep) ? keep : l.find(a => a.current)?.id || l[0]?.id || '';
    who.hidden = l.length < 2;
    missing = (!l.length && get()?.assistants?.find(a => a.current)?.why) || '';
    if (missing) say.textContent = missing;
    t.disabled = clip.disabled = !!missing;
  }
  who.onchange = () => (localStorage.chatWith = who.value);
  function attached() {
    chips.replaceChildren(
      ...files.map((f, i) => {
        const c = el('span', 'chip');
        c.append(
          icon('clip'),
          f.split('/').pop(),
          iconButton('close', 'Remove ' + f.split('/').pop(), () => {
            files.splice(i, 1);
            attached();
          }),
        );
        return c;
      }),
    );
  }
  async function upload(l) {
    const n = get().name;
    for (const f of l) {
      say.textContent = `Uploading ${f.name}.`;
      try {
        const x = await api(`projects/${n}/files/upload?name=${encodeURIComponent(f.name)}`, {
          method: 'POST',
          body: f,
        });
        if (get()?.name === n) files.push(x.file);
      } catch (e) {
        toast(e.message, true);
      }
    }
    say.textContent = '';
    attached();
    t.focus();
  }
  clip.onclick = () => pick.click();
  pick.onchange = () => {
    const l = [...pick.files];
    pick.value = '';
    upload(l);
  };
  form.ondragover = talk.ondragover = e => {
    if ([...e.dataTransfer.types].includes('Files')) {
      e.preventDefault();
      box.classList.add('over');
    }
  };
  box.ondragleave = e => {
    if (!box.contains(e.relatedTarget)) box.classList.remove('over');
  };
  box.ondrop = e => {
    box.classList.remove('over');
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      upload([...e.dataTransfer.files]);
    }
  };
  t.onpaste = e => {
    const l = [...e.clipboardData.files];
    if (l.length) {
      e.preventDefault();
      upload(l);
    }
  };
  async function poll() {
    clearTimeout(timer);
    const n = get()?.name;
    if (!n || box.hidden) return;
    let wait = 4000;
    try {
      const { messages } = await act('assistant.history', { project: n });
      if (get()?.name !== n) return;
      if (n !== name) {
        if (name) drafts.set(name, [t.value, files]);
        [t.value, files] = drafts.get(n) || ['', []];
        grow();
        name = n;
        nodes.clear();
        talk.replaceChildren();
        attached();
        choices();
        draw(messages);
        down();
      } else draw(messages);
      if (open()) wait = 900;
      else if (messages.length) looked(n);
    } catch (e) {
      say.textContent = e.message;
    }
    timer = setTimeout(poll, wait);
  }
  async function send(text, f) {
    text = text.trim();
    if (!text || open()) return false;
    go.disabled = true;
    say.textContent = '';
    try {
      await act('assistant.ask', {
        project: get().name,
        text,
        ...(who.value ? { with: who.value } : {}),
        ...(f?.length ? { files: f } : {}),
      });
      await poll();
      down();
      return true;
    } catch (x) {
      say.textContent = x.message;
      go.disabled = false;
      return false;
    }
  }
  form.onsubmit = async e => {
    e.preventDefault();
    const f = files,
      v = t.value,
      n = get().name;
    if (!v.trim() || open() || go.disabled) return;
    t.value = '';
    files = [];
    attached();
    grow();
    if (!(await send(v, f))) {
      if (get()?.name !== n) return drafts.set(n, [v, f]);
      t.value = v + (t.value ? '\n' + t.value : '');
      files = [...f, ...files];
      attached();
      grow();
      go.disabled = false;
    }
  };
  t.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  stop.onclick = async () => {
    stop.disabled = true;
    try {
      await act('assistant.stop', { project: get().name });
    } catch (e) {
      toast(e.message, true);
    }
    stop.disabled = false;
    poll();
  };
  return {
    changed,
    check,
    ready,
    busy: () => name === get()?.name && busy(),
    show(on) {
      box.hidden = !on;
      if (on) {
        choices();
        poll();
      } else {
        clearTimeout(timer);
        clearTimeout(tick);
      }
    },
    async clear() {
      if (
        await ask('The assistant forgets this conversation. The video stays as it is.', {
          title: 'Start a new conversation?',
          yes: 'Start new',
        })
      )
        try {
          await act('assistant.clear', { project: get().name });
          nodes.clear();
          talk.replaceChildren();
          poll();
        } catch (e) {
          toast(e.message, true);
        }
    },
  };
}
