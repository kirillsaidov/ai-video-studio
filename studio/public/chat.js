// The assistant without a terminal: write what should happen, see what it does, answer its questions.
import { recent } from '/engine/dates.mjs';
import { el, ask, chooser, icon, iconButton, menu, toast } from '/studio/ui.js';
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
// "claude-opus-5-6-20260901" and "opus" and "maker/model" in short words
const modelName = m =>
  /^claude-/.test(m || '')
    ? m
        .replace(/^claude-|-\d{8}|\[1m\]$/g, '')
        .replace(/-(\d+)-(\d+)$/, ' $1.$2')
        .replace(/-(\d+)$/, ' $1')
        .replace(/^./, c => c.toUpperCase())
    : /\//.test(m || '')
      ? m.split('/').pop()
      : (m || '').replace(/^./, c => c.toUpperCase());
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
const span = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60
    ? `${s} s`
    : s < 3600
      ? `${Math.floor(s / 60)} min ${s % 60} s`
      : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};
// What a step was, in words
const stepText = x => `${TOOLS[x.tool] || x.tool}${x.about ? ' ' + x.about : ''}`;
// Buttons for an answer: the choices it lists, or yes and no for a question that can be answered so
function answers(m) {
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
export function chat({ $, act, api, get, reload, chosen, goBack }) {
  const box = $('chat'),
    talk = el('div'),
    form = el('form'),
    t = el('textarea'),
    r = el('div', 'row'),
    go = iconButton('up', 'Send', null, 'send'),
    stop = el('button', 'stop', 'Stop'),
    clip = iconButton('clip', 'Add files'),
    pick = el('input'),
    who = el('button', 'who'),
    perm = el('button', 'perm'),
    chips = el('div', 'attached');
  let name = '',
    timer = 0,
    tick = 0,
    seen = new Set(),
    nodes = new Map(),
    files = [],
    last = [],
    editing = null, // the earlier message that is being changed
    missing = null, // the assistant of this project, when it cannot work yet
    saving = Promise.resolve();
  const drafts = new Map();
  let half; // a message that was being changed when another project was opened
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
  who.type = perm.type = 'button';
  perm.setAttribute('aria-haspopup', 'menu');
  who.setAttribute('aria-haspopup', 'menu');
  const say = el('span', 'dim grow');
  r.append(clip, who, perm, say, stop, go, pick);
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
  // The assistant that is chosen cannot work: what is missing, and the way out
  const lack = el('div', 'news');
  lack.hidden = true;
  lack.setAttribute('role', 'status');
  box.append(talk, news, lack, form);
  const now = () => get()?.assistants?.find(a => a.current),
    ready = () => !!now()?.ready;
  let dot = false; // a reply was not read yet
  function changed() {
    const c = get()?.script;
    if (name === get()?.name && busy()) stale = c;
    const on = !!c?.count && ready() && c !== stale;
    news.hidden = !on;
    if (on) newsText.textContent = `You changed the script: ${c.text}.`;
    for (const b of [$('toggleterm'), document.querySelector('.tabs [data-kind=chat]')])
      b.classList.toggle('hasnews', on || dot);
    $('toggleterm').title = dot
      ? 'There is a new reply'
      : on
        ? 'The script was changed. The AI can check the pictures.'
        : 'Open or close the AI panel';
  }
  async function check() {
    if (open()) return;
    look.disabled = true;
    say.textContent = '';
    try {
      await saving;
      await act('script.check', { project: get().name });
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
    go.disabled = open() || !!missing || !t.value.trim();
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
    if (m.edit) {
      const e = iconButton('pen', 'Edit message', () => change(m), 'edit');
      head.append(e);
    }
    head.append(
      el('b', '', mine ? 'You' : [label(m.tool), modelName(m.ran || m.model)].filter(Boolean).join(' · ')),
      el('time', '', recent(m.at)),
    );
    b.append(head);
    d.append(face, b);
    const body = el('div', 'body');
    if (mine) {
      body.append(el('p', '', m.text));
      if (m.files?.length) {
        const f = el('div', 'attached');
        f.append(...chipsOf(m.files));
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
    // Something it was not allowed to do: the way to allow more
    const no = m.steps?.filter(x => x.tool === 'refused').length;
    if (final && no && !['working', 'waiting', 'paused'].includes(m.state) && m.mode !== 'full') {
      const w = el('div', 'answers'),
        q = el('button', '', 'Change permissions');
      q.onclick = () => perm.click();
      w.append(el('span', 'dim', `${no} step${no === 1 ? ' was' : 's were'} not allowed.`), q);
      b.append(w);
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
      const u = last.at(-2);
      if (u?.edit) {
        const e = el('button', '', 'Edit message');
        e.onclick = () => change(u);
        a.append(e);
      }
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
  // An earlier message becomes a field. Sending it removes everything below it.
  function change(m, was = {}) {
    if (editing) {
      if (editing.id === m.id) return editing.t.focus();
      close();
    }
    const n = nodes.get(m.id);
    if (!n) return;
    const f = el('form', 'editing'),
      t = el('textarea'),
      own = el('div', 'attached'),
      back = el('label', 'takeback'),
      box = el('input'),
      row = el('div', 'row'),
      no = el('button', '', 'Cancel'),
      yes = el('button', 'primary', 'Send'),
      note = el('p', 'dim', 'Everything below this message is removed.'),
      e = { id: m.id, t, box, files: [...(was.files || m.files || [])], sending: false };
    const size = () => {
      t.style.height = 'auto';
      t.style.height = Math.min(320, t.scrollHeight + 2) + 'px';
      yes.disabled = e.sending || open() || !!missing || !t.value.trim();
    };
    const show = () => own.replaceChildren(...chipsOf(e.files, show));
    // The video can change while this is open
    e.look = x => {
      back.hidden = !x?.changed;
      if (back.hidden) box.checked = false;
      size();
    };
    t.value = was.text ?? m.text;
    t.rows = 1;
    t.setAttribute('aria-label', 'Change the message');
    t.oninput = size;
    box.type = 'checkbox';
    box.checked = !!was.restore;
    const text = el('span', '', 'Also take back the changes to the video since then');
    text.append(el('small', 'dim', 'Your own changes since then too. What is there now is kept as a version.'));
    back.append(box, text);
    no.type = 'button';
    no.onclick = () => close(true);
    t.onkeydown = k => {
      if (k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
        k.preventDefault();
        f.requestSubmit();
      }
    };
    f.onkeydown = k => {
      if (k.key !== 'Escape' || k.isComposing) return;
      k.preventDefault();
      k.stopPropagation();
      if (!e.sending) close(true);
    };
    f.onsubmit = async k => {
      k.preventDefault();
      if (yes.disabled) return;
      e.sending = yes.disabled = no.disabled = t.readOnly = true;
      const P = get().name,
        sent = project =>
          act('assistant.edit', {
            project,
            id: m.id,
            text: t.value,
            files: e.files,
            ...(box.checked ? { restore: true } : {}),
          });
      try {
        await saving;
        await (box.checked ? goBack(sent) : sent(P));
        if (editing === e) editing = null;
        if (get()?.name !== P) return;
        await poll();
        down();
      } catch (x) {
        e.sending = no.disabled = t.readOnly = false;
        size();
        note.className = 'bad';
        note.textContent = x.message;
      }
    };
    row.append(no, yes);
    f.append(t, own, back, note, row);
    show();
    n.d.classList.add('changing');
    n.d.querySelector('.body').replaceChildren(f);
    n.d.querySelector('.edit')?.remove();
    n.sig = '';
    editing = e;
    e.look(m);
    t.focus();
    f.scrollIntoView({ block: 'nearest' });
  }
  function close(focus) {
    const { id } = editing;
    editing = null;
    draw(last);
    if (focus) nodes.get(id)?.d.querySelector('.edit')?.focus();
  }
  const chipsOf = (l, changed) =>
    l.map((f, i) => {
      const c = el('span', 'chip'),
        name = f.split('/').pop();
      c.append(icon('clip'), name);
      if (changed)
        c.append(
          iconButton('close', 'Remove ' + name, () => {
            l.splice(i, 1);
            changed();
          }),
        );
      return c;
    });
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
        go.disabled = open() || !!missing || !t.value.trim();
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
    if (editing && !ids.has(editing.id) && !editing.sending) editing = null;
    if (!ms.length) {
      if (!talk.querySelector('.hello')) talk.replaceChildren(empty());
    } else talk.querySelector('.hello')?.remove();
    ms.forEach((m, i) => {
      if (editing?.id === m.id && nodes.has(m.id)) return editing.look(m);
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
    go.disabled = b || !!missing || !t.value.trim();
    say.textContent = '';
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
    const a = now();
    who.replaceChildren(
      el('span', '', a ? [a.label, modelName(a.model)].filter(Boolean).join(' · ') : 'Assistant'),
      icon('down'),
    );
    who.title = `Assistant and model: ${a ? [a.label, a.model].filter(Boolean).join(', ') : ''}`;
    who.setAttribute('aria-label', who.title);
    const m = a?.modes?.find(m => m.id === a.mode);
    perm.hidden = !m;
    if (m) {
      perm.replaceChildren(icon('lock'), el('span', '', m.text));
      perm.classList.toggle('risky', a.mode === 'full');
      perm.title = `Permissions: ${m.text}. ${m.about}.`;
      perm.setAttribute('aria-label', perm.title);
    }
    missing = a && !a.ready ? a : null;
    lack.hidden = !missing;
    if (missing) {
      const b = el('button', 'primary', missing.pick ? 'Choose a model' : 'Open Settings'),
        others = get().assistants.filter(x => x.ready);
      b.onclick = () => (missing.pick ? models(missing) : (location.hash = '#settings'));
      lack.replaceChildren(
        el('span', 'grow', `${missing.label} cannot work yet. ${missing.why}`),
        b,
        ...others.map(x => {
          const o = el('button', '', `Use ${x.label}`);
          o.onclick = () => pickOne({ with: x.id });
          return o;
        }),
      );
    }
    t.disabled = clip.disabled = !!missing;
    go.disabled = open() || !!missing || !t.value.trim();
    changed();
  }
  // What it may do by itself
  perm.onclick = () => {
    const a = now(),
      take = async m => {
        if (
          a.warn?.[m.id] &&
          !(await ask(a.warn[m.id], { title: `${m.text} in this project?`, yes: 'Allow', danger: true }))
        )
          return;
        keep(P => act('assistant.permit', { project: P.name, mode: m.id }));
      };
    menu(perm, [
      { head: `What ${a.label} may do` },
      ...a.modes.map(m => ({
        text: m.text,
        about: m.off || m.about,
        off: !!m.off,
        on: m.id === a.mode,
        run: () => take(m),
      })),
      ...(a.ownMode
        ? [null, { text: 'As in Settings', run: () => keep(P => act('assistant.permit', { project: P.name })) }]
        : []),
    ]);
  };
  // Holds from the next message on
  const pickOne = x => keep(P => act('assistant.choose', { project: P.name, ...x }));
  function keep(does) {
    const P = get();
    saving = does(P).then(
      r => {
        P.assistants = r.assistants.map(a => ({ ...a, running: P.assistants.find(b => b.id === a.id)?.running }));
        if (get() !== P) return;
        choices();
        chosen();
        if (!missing) t.focus();
      },
      e => toast(e.message, true),
    );
  }
  async function models(a) {
    who.disabled = true;
    try {
      const { models: l } = await act('models.list', { kind: 'chat' });
      who.disabled = false;
      if (get() && !box.hidden)
        chooser(who, {
          label: 'Search the models',
          items: l,
          value: a.model,
          take: model => pickOne({ with: a.id, model }),
        });
    } catch (e) {
      toast(e.message, true);
    }
    who.disabled = false;
  }
  who.onclick = () => {
    const l = [];
    for (const a of get()?.assistants || []) {
      if (l.length) l.push(null);
      const off = !a.ready && !a.pick,
        take = model => () => pickOne({ with: a.id, model }),
        on = m => a.current && a.model === m;
      l.push({ head: a.label, note: off ? a.why : '' });
      if (off) {
        l.push({ text: 'Set up', run: () => (location.hash = '#settings') });
        continue;
      }
      if (a.models) {
        for (const [m, text] of Object.entries(a.models)) l.push({ text, on: on(m), run: take(m || 'default') });
        // A full name, chosen with a command
        if (a.model && !Object.hasOwn(a.models, a.model))
          l.push({ text: modelName(a.model), title: a.model, on: on(a.model), run: take(a.model) });
      } else {
        for (const m of [...new Set([a.usual, a.current && a.model, ...(a.recent || [])])].filter(Boolean))
          l.push({ text: modelName(m), title: m, on: on(m), run: take(m) });
        l.push({ text: 'All models …', run: () => models(a) });
      }
    }
    if (get()?.assistants?.some(a => a.own)) l.push(null, { text: 'As in Settings', run: () => pickOne({}) });
    menu(who, l);
  };
  const attached = () => chips.replaceChildren(...chipsOf(files, attached));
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
    // At once, so that nothing typed while the conversation loads is lost
    if (n !== name) {
      const e = editing;
      editing = null;
      if (name)
        drafts.set(name, [
          t.value,
          files,
          e && !e.sending && { id: e.id, text: e.t.value, files: e.files, restore: e.box.checked },
        ]);
      [t.value, files, half] = drafts.get(n) || (name ? ['', []] : [t.value, files]);
      name = n;
      last = [];
      nodes.clear();
      talk.replaceChildren();
      grow();
      attached();
      choices();
    }
    try {
      const { messages } = await act('assistant.history', { project: n });
      if (get()?.name !== n) return;
      draw(messages);
      const m = half && messages.find(m => m.id === half.id && m.edit);
      if (m) change(m, half);
      half = null;
      if (open()) wait = 900;
    } catch (e) {
      say.textContent = e.message;
    }
    timer = setTimeout(poll, wait);
  }
  async function send(text, f) {
    text = text.trim();
    if (!text || open() || missing) return false;
    go.disabled = true;
    say.textContent = '';
    try {
      await saving;
      await act('assistant.ask', {
        project: get().name,
        text,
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
    choices,
    // Whether this reply is on the screen; then it is read
    async shows(id) {
      const on = () => !box.hidden && box.offsetParent && !document.hidden,
        has = () => name === get()?.name && last.at(-1)?.id === id && !open();
      if (!on()) return false;
      if (!has()) await poll();
      return !!on() && has();
    },
    unread(on) {
      if (dot === on) return;
      dot = on;
      changed();
    },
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
          editing = null;
          nodes.clear();
          talk.replaceChildren();
          poll();
        } catch (e) {
          toast(e.message, true);
        }
    },
  };
}
