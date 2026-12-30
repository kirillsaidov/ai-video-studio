// The assistant without a terminal: write what should happen, see what it does, answer its questions.
import { recent } from '/engine/dates.mjs';
import { css, el, ask, chooser, icon, iconButton, menu, toast } from '/studio/ui.js';
import { LONGEST, listenTo, speechFile } from '/studio/mic.js';
import { copyButton, markdown } from '/studio/markdown.js';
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
export const modelName = m =>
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
// Text that was not sent yet, by project. It is kept in this browser, so that it survives a reload.
function kept(user) {
  const key = () => 'drafts' + (user() ? ':' + user() : ''),
    all = () => {
      try {
        return JSON.parse(localStorage[key()] || '{}');
      } catch {
        return {};
      }
    };
  return {
    get: n => all()[n],
    set(n, x) {
      const l = all();
      delete l[n]; // the newest stands last, and only so many are kept
      if (x && (x[0].trim() || x[1].length || x[2])) l[n] = x;
      try {
        localStorage[key()] = JSON.stringify(Object.fromEntries(Object.entries(l).slice(-50)));
      } catch {}
    },
  };
}
export function chat({ $, act, api, get, reload, chosen, goBack, recording, user }) {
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
  const drafts = kept(user);
  let wrote = '';
  let half, // a message that was being changed when another project was opened
    queue = [],
    job = null, // of this video, when it is not finished
    held = '', // why the queue does not go on by itself
    lined = '';
  const waiting = el('section', 'queue'),
    count = el('span', 'grow'),
    onward = el('button', '', 'Continue queue'),
    ul = el('ol'),
    top = el('div', 'row');
  waiting.hidden = true;
  waiting.setAttribute('aria-label', 'Waiting messages');
  count.setAttribute('role', 'status');
  top.append(count, onward);
  waiting.append(top, ul);
  onward.onclick = async () => {
    onward.disabled = true;
    try {
      await act('queue.next', { project: get().name });
      await poll();
      down();
    } catch (e) {
      toast(e.message, true);
    }
    onward.disabled = false;
  };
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
  const field = el('div', 'speakfield'),
    mic = iconButton('mic', 'Speak', null, 'mic');
  field.append(t, mic);
  form.append(chips, field, r);
  // ---- speaking instead of typing: the strip lies over the field until the words are in it
  let ear = null;
  mic.onclick = async () => {
    if (ear) return;
    if (recording()) return toast('The microphone is recording the narration. Stop that first.', true);
    const strip = el('div', 'ear'),
      cv = el('canvas'),
      told = el('span', 'num', '0:00'),
      no = iconButton('close', 'Throw away'),
      yes = iconButton('check', 'Finish', null, 'primary'),
      me = (ear = { n: get().name, strip, parts: [], long: 0, over: false }),
      levels = [];
    told.setAttribute('role', 'timer');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'Speaking');
    strip.append(no, cv, told, yes);
    field.append(strip);
    field.classList.add('listens');
    sendable();
    yes.focus({ preventScroll: true });
    const shut = () => {
      me.mic?.close();
      me.mic = null;
    };
    me.end = () => {
      if (me.over) return;
      me.over = true;
      shut();
      const here = field.contains(document.activeElement) || document.activeElement === document.body;
      strip.remove();
      field.classList.remove('listens');
      ear = null;
      sendable();
      if (here) t.focus({ preventScroll: true });
    };
    const fail = e =>
      toast(
        e.message,
        true,
        /Settings|key/.test(e.message) && { text: 'Open Settings', run: () => (location.hash = '#settings') },
      );
    // What was said stays, also when something else needs the microphone or the page is left
    me.finish = async () => {
      if (me.over || me.sent) return;
      if (!me.mic || !me.parts.length) return me.end();
      me.sent = true;
      shut();
      cv.hidden = true;
      yes.hidden = true;
      told.textContent = 'Writing down…';
      told.setAttribute('role', 'status');
      strip.classList.add('writes');
      no.focus({ preventScroll: true });
      try {
        const { text } = await api(`projects/${encodeURIComponent(me.n)}/hear`, {
          method: 'POST',
          body: speechFile(me.parts),
        });
        if (me.over) return;
        me.end();
        put(me.n, text);
      } catch (e) {
        if (me.over) return;
        me.end();
        fail(e);
      }
    };
    no.onclick = me.end;
    yes.onclick = me.finish;
    strip.onkeydown = e => {
      e.stopPropagation(); // no shortcut of the page
      if (e.key !== 'Escape') return;
      e.preventDefault();
      me.end();
    };
    try {
      const m = await listenTo(
        localStorage.mic || '',
        (at, x) => {
          if (me.over || me.sent) return;
          me.parts.push(x);
          me.long += x.length;
          let top = 0;
          for (const v of x) top = Math.max(top, Math.abs(v));
          me.top = Math.max(me.top || 0, top);
          if (me.long - (me.drawn || 0) < 2400) return;
          me.drawn = me.long;
          levels.push(me.top);
          me.top = 0;
          bars(cv, levels);
          const s = Math.floor(me.long / 48000);
          told.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
          if (s >= LONGEST) me.finish();
        },
        'press the microphone again',
      );
      if (me.over) m.close();
      else me.mic = m;
    } catch (e) {
      if (me.over) return;
      me.end();
      fail(e);
    }
  };
  // How loud it was, the newest at the right
  function bars(cv, l) {
    const d = devicePixelRatio || 1,
      W = cv.clientWidth,
      H = cv.clientHeight,
      g = cv.getContext('2d');
    cv.width = W * d;
    cv.height = H * d;
    g.scale(d, d);
    g.fillStyle = css('--accent-ink');
    l.splice(0, l.length - Math.ceil(W / 4));
    l.forEach((v, i) => {
      const h = Math.max(2, Math.min(1, Math.sqrt(v) * 1.3) * H);
      g.fillRect(W - (l.length - i) * 4, (H - h) / 2, 2, h);
    });
  }
  // What is typed now, as it is kept
  const typed = () => {
    const e = editing;
    return [
      t.value,
      files,
      e && !e.sending
        ? { id: e.id, queued: e.queued, was: e.was, text: e.t.value, files: e.files, restore: e.box?.checked }
        : half || null,
    ];
  };
  function remember() {
    if (!name) return;
    const x = typed(),
      s = JSON.stringify(x);
    if (s === wrote) return;
    wrote = s;
    drafts.set(name, x);
  }
  box.addEventListener('input', remember);
  addEventListener('pagehide', remember);
  // The words go where the cursor was, in the project they were spoken in
  function put(n, text) {
    if (n !== name) {
      const [v, ...rest] = drafts.get(n) || ['', []];
      return drafts.set(n, [[v.trimEnd(), text].filter(Boolean).join(' '), ...rest]);
    }
    const a = t.value.slice(0, t.selectionStart),
      b = t.value.slice(t.selectionEnd),
      x = (a && !/\s$/.test(a) ? ' ' : '') + text + (b && !/^\s/.test(b) ? ' ' : '');
    t.value = a + x + b;
    t.selectionStart = t.selectionEnd = (a + x).length;
    grow();
    sendable();
  }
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
  // The job of this video: what it does, and the way to go on with it
  const jobBar = el('div', 'jobbar'),
    jobText = el('p', 'grow'),
    jobDo = el('div', 'row');
  let jobSig = '';
  jobBar.hidden = true;
  jobText.setAttribute('role', 'status');
  jobBar.append(jobText, jobDo);
  function takesJob(j) {
    job = j || null;
    jobBar.hidden = !job;
    locks();
    const sig = JSON.stringify([job?.id, job?.state, job?.need, job?.text]);
    if (sig === jobSig) return;
    jobSig = sig;
    if (!job) return;
    jobText.textContent = job.text;
    const does = (text, action, x) => {
        const b = el('button', 'primary', text);
        b.onclick = async () => {
          b.disabled = true;
          try {
            await act(action, x);
            await poll();
          } catch (e) {
            toast(e.message, true);
          }
          b.disabled = false;
        };
        return b;
      },
      all = el('a', 'button', 'Show in Jobs');
    all.href = '#jobs';
    jobDo.replaceChildren(
      ...(job.need === 'recordings' ? [does('It is recorded', 'schedule.answer', { id: job.id, text: '' })] : []),
      ...(['stopped', 'failed'].includes(job.state)
        ? [
            job.series
              ? does('Continue series', 'series.continue', { id: job.series })
              : does('Continue job', 'schedule.continue', { id: job.id }),
          ]
        : []),
      all,
    );
  }
  // The question of a job stands below its steps. The next message is the answer.
  function asks(j) {
    const d = el('article', 'msg ai job'),
      face = el('span', 'face'),
      b = el('div', 'bubble'),
      head = el('div', 'who'),
      body = el('div', 'body'),
      a = el('div', 'answers');
    face.append(icon('job'));
    head.append(el('b', '', 'Job'), el('span', 'dim', 'needs your answer'));
    markdown(body, j.asks.text);
    b.append(head, body);
    if (j.asks.need === 'limit') {
      const q = el('button', '', 'Try again');
      q.onclick = async () => {
        q.disabled = true;
        await act('schedule.answer', { id: j.id, text: '' }).catch(e => toast(e.message, true));
        poll();
      };
      a.append(q);
    } else
      for (const x of answers({ text: j.asks.text })) {
        const q = el('button', '', x);
        q.onclick = () => send(x);
        a.append(q);
      }
    if (a.childNodes.length) b.append(a);
    d.append(face, b);
    return d;
  }
  box.append(talk, jobBar, waiting, news, lack, form);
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
    if (open() || job?.asks) return;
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
    sendable();
  });
  // While it works, the message goes into the queue
  const sendable = () => {
    go.disabled = lacks() || !!ear || !t.value.trim();
    go.title = job?.asks ? 'Answer the job' : open() ? 'Send when its turn comes' : 'Send';
    t.placeholder = job?.asks
      ? job.asks.need === 'limit'
        ? 'New limit in US dollars'
        : 'Your answer for the job'
      : open()
        ? 'Write the next message'
        : 'What should the assistant do?';
  };
  const busy = () => last.at(-1)?.state === 'working',
    // Also in line or paused: it goes on by itself, so nothing else can be sent
    open = () => ['working', 'waiting', 'paused'].includes(last.at(-1)?.state) || (!!job?.holds && !job.asks),
    // A job has an assistant of its own
    lacks = () => !!missing && !job?.holds && job?.state !== 'queued',
    label = id =>
      get()?.assistants?.find(a => a.id === id)?.label ||
      { claude: 'Claude Code', opencode: 'OpenCode' }[id] ||
      'Assistant';
  // Without an assistant that can work there is nothing to write to
  function locks() {
    lack.hidden = !lacks();
    t.disabled = clip.disabled = mic.disabled = lacks();
  }
  // Everything the assistant was told, loaded when it is opened
  function whole(m) {
    const d = el('details', 'told'),
      p = el('pre');
    d.append(el('summary', '', 'What the AI was told'), p);
    d.ontoggle = async () => {
      if (d.open) seen.add(m.id);
      else return seen.delete(m.id);
      if (p.textContent) return;
      p.textContent = await act('assistant.told', { project: get().name, id: m.id }).then(
        r => r.text,
        e => e.message,
      );
    };
    d.open = seen.has(m.id);
    return d;
  }
  function message(m, final) {
    const mine = m.role === 'user',
      d = el('article', `msg ${mine ? 'user' : 'ai'}${m.job ? ' job' : ''}`),
      face = el('span', 'face'),
      b = el('div', 'bubble'),
      head = el('div', 'who');
    if (mine && m.job) face.append(icon('job'));
    else if (mine) face.textContent = 'You';
    else face.append(icon('ai'));
    if (m.edit) {
      const e = iconButton('pen', 'Edit message', () => change(m), 'edit');
      head.append(e);
    }
    const words = mine ? m.text : m.state === 'working' ? '' : m.answer || m.text;
    head.append(
      el(
        'b',
        '',
        mine
          ? m.job
            ? 'Job'
            : 'You'
          : [m.job?.apart && 'Reviewer', label(m.tool), modelName(m.ran || m.model)].filter(Boolean).join(' · '),
      ),
      el('time', '', recent(m.at)),
    );
    b.append(head);
    d.append(face, b);
    const body = el('div', 'body');
    if (words) head.append(copyButton('Copy message', words, body, 'copy'));
    if (mine) {
      body.append(el('p', '', m.text));
      if (m.files?.length) {
        const f = el('div', 'attached');
        f.append(...chipsOf(m.files));
        body.append(f);
      }
    } else markdown(body, m.state === 'working' ? m.text || '' : m.answer || m.text || '');
    if (body.childNodes.length) b.append(body);
    if (mine && m.job) b.append(whole(m));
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
      if (m.state === 'paused' && !m.job) {
        w.append(q);
        b.append(w);
      }
    }
    // Something it was not allowed to do: the way to allow more
    const no = m.steps?.filter(x => x.tool === 'refused').length;
    if (final && no && !m.job && !['working', 'waiting', 'paused'].includes(m.state) && m.mode !== 'full') {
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
    if (final && !m.job && ['failed', 'stopped'].includes(m.state)) {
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
  // A message as a field: its text, its files, and what else belongs to it
  function writer({ label, text, files, yes: word, says, more = [], off = () => false, sends, closes }) {
    const f = el('form', 'editing'),
      t = el('textarea'),
      own = el('div', 'attached'),
      row = el('div', 'row'),
      no = el('button', '', 'Cancel'),
      yes = el('button', 'primary', word),
      note = el('p', 'dim', says),
      e = { f, t, files: [...files], sending: false };
    e.size = () => {
      t.style.height = 'auto';
      t.style.height = Math.min(320, t.scrollHeight + 2) + 'px';
      yes.disabled = e.sending || off() || !t.value.trim();
    };
    const show = () => own.replaceChildren(...chipsOf(e.files, show));
    t.value = text;
    t.rows = 1;
    t.setAttribute('aria-label', label);
    t.oninput = e.size;
    no.type = 'button';
    no.onclick = () => closes();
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
      if (!e.sending) closes();
    };
    f.onsubmit = async k => {
      k.preventDefault();
      if (yes.disabled) return;
      e.sending = yes.disabled = no.disabled = t.readOnly = true;
      try {
        await sends(e);
      } catch (x) {
        e.sending = no.disabled = t.readOnly = false;
        e.size();
        note.hidden = false;
        note.className = 'bad';
        note.textContent = x.message;
      }
    };
    note.hidden = !says;
    row.append(no, yes);
    f.append(t, own, ...more, note, row);
    show();
    return e;
  }
  // Only one message is changed at a time
  function free(id) {
    if (editing?.id === id) editing.t.focus();
    else if (editing) close();
    return editing?.id !== id;
  }
  // An earlier message becomes a field. Sending it removes everything below it.
  function change(m, was = {}) {
    if (!free(m.id)) return;
    const n = nodes.get(m.id);
    if (!n) return;
    const back = el('label', 'takeback'),
      box = el('input'),
      text = el('span', '', 'Also take back the changes to the video since then');
    box.type = 'checkbox';
    box.checked = !!was.restore;
    text.append(el('small', 'dim', 'Your own changes since then too. What is there now is kept as a version.'));
    back.append(box, text);
    const e = writer({
      label: 'Change the message',
      text: was.text ?? m.text,
      files: was.files || m.files || [],
      yes: 'Send',
      says: 'Everything below this message is removed.',
      more: [back],
      off: () => open() || !!missing,
      closes: () => close(true),
      async sends(e) {
        const P = get().name,
          sent = project =>
            act('assistant.edit', {
              project,
              id: m.id,
              text: e.t.value,
              files: e.files,
              ...(box.checked ? { restore: true } : {}),
            });
        await saving;
        await (box.checked ? goBack(sent) : sent(P));
        if (editing === e) editing = null;
        if (get()?.name !== P) return;
        await poll();
        down();
      },
    });
    Object.assign(e, { id: m.id, box });
    // The video can change while this is open
    e.look = x => {
      back.hidden = !x?.changed;
      if (back.hidden) box.checked = false;
      e.size();
    };
    n.d.classList.add('changing');
    n.d.querySelector('.body').replaceChildren(e.f);
    n.d.querySelectorAll('.edit, .copy').forEach(b => b.remove());
    n.sig = '';
    editing = e;
    e.look(m);
    e.t.focus();
    e.f.scrollIntoView({ block: 'nearest' });
  }
  function close(focus) {
    const { id, queued } = editing;
    editing = null;
    if (queued) return line(focus && [id, 'Edit']);
    draw(last);
    remember();
    if (focus) nodes.get(id)?.d.querySelector('.edit')?.focus();
  }
  // ---- messages that wait above the field, in order
  function takes(r) {
    queue = r.queue || [];
    held = r.held || '';
    line();
  }
  // focus: [id, name of the button] that was used, because the rows are made anew
  function line(focus) {
    const e = editing?.queued && editing;
    if (e && !e.sending && !queue.some(q => q.id === e.id)) {
      // It has started, or was deleted elsewhere. What was typed is not lost.
      editing = null;
      if (e.t.value.trim() && e.t.value !== e.was) {
        t.value = [t.value.trim(), e.t.value].filter(Boolean).join('\n');
        files = [...new Set([...files, ...e.files])];
        attached();
        grow();
        toast('This message is not waiting any more. Your text is in the message field.');
      }
      t.focus();
    }
    waiting.hidden = !queue.length;
    const sig = JSON.stringify([queue, held, editing?.queued && editing.id]);
    if (sig === lined && !focus) return;
    lined = sig;
    const at = editing?.queued && editing.f.contains(document.activeElement) && document.activeElement;
    count.textContent =
      `${queue.length} message${queue.length === 1 ? '' : 's'} waiting` +
      ({ asked: ', until you answer', failed: ', because of the problem', stopped: ', because you stopped' }[held] ||
        '');
    onward.hidden = !held;
    ul.replaceChildren(
      ...queue.map((q, i) => {
        const l = el('li'),
          p = el('p', '', q.text),
          text = el('div', 'text'),
          tools = el('div', 'tools');
        l.dataset.id = q.id;
        if (editing?.queued && editing.id === q.id) {
          l.append(editing.f);
          return l;
        }
        p.title = q.text;
        text.append(p);
        if (q.files?.length) {
          const f = el('div', 'attached');
          f.append(...chipsOf(q.files));
          text.append(f);
        }
        const does = (name, f) => async () => {
          try {
            takes(await f());
            line([q.id, name]);
          } catch (x) {
            toast(x.message, true);
            poll();
          }
        };
        const P = get().name;
        tools.append(
          iconButton('pen', 'Edit', () => rewrite(q)),
          iconButton(
            'up',
            'Move up',
            does('Move up', () => act('queue.change', { project: P, id: q.id, place: i })),
          ),
          iconButton(
            'close',
            'Delete',
            does('Delete', () => act('queue.remove', { project: P, id: q.id })),
          ),
        );
        tools.children[1].disabled = !i;
        l.append(el('span', 'dim nr', String(i + 1)), text, tools);
        return l;
      }),
    );
    if (at) at.focus();
    else if (focus) {
      const l = [...ul.children].find(l => l.dataset.id === focus[0]) || ul.firstChild,
        b = l && [...l.querySelectorAll('button')].find(b => b.title === focus[1] && !b.disabled);
      (b || l?.querySelector('button') || t).focus();
    }
  }
  function rewrite(q, was = {}) {
    if (!free(q.id)) return;
    const P = get().name,
      e = writer({
        label: 'Change the waiting message',
        text: was.text ?? q.text,
        files: was.files || q.files || [],
        yes: 'Save',
        says: '',
        closes: () => close(true),
        async sends(e) {
          let r;
          try {
            r = await act('queue.change', { project: P, id: q.id, text: e.t.value, files: e.files });
          } catch (x) {
            // It may have started a moment ago
            e.sending = false;
            await poll();
            if (editing !== e) return;
            throw x;
          }
          if (editing === e) editing = null;
          if (get()?.name !== P) return;
          takes(r);
          line([q.id, 'Edit']);
        },
      });
    Object.assign(e, { id: q.id, queued: true, was: q.text });
    editing = e;
    line();
    e.size();
    e.t.focus();
    e.f.scrollIntoView({ block: 'nearest' });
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
        sendable();
      };
      l.append(b);
    }
    d.append(l);
    return d;
  }
  function draw(ms) {
    const end = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
    last = ms;
    const ids = new Set([...ms.map(m => m.id), 'asks']);
    for (const [id, n] of nodes)
      if (!ids.has(id)) {
        n.d.remove();
        nodes.delete(id);
      }
    if (editing && !editing.queued && !ids.has(editing.id) && !editing.sending) editing = null;
    if (!ms.length && !job?.holds) {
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
    const q = nodes.get('asks');
    if (q && q.sig !== JSON.stringify(job?.asks)) {
      q.d.remove();
      nodes.delete('asks');
    }
    if (job?.asks) {
      const d = nodes.get('asks')?.d || asks(job);
      if (d !== talk.lastElementChild) talk.append(d);
      nodes.set('asks', { sig: JSON.stringify(job.asks), d });
    }
    stop.hidden = !open();
    stop.textContent = job?.holds ? (job.series ? 'Stop series' : 'Stop job') : 'Stop';
    sendable();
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
    mic.hidden = !['vosk', 'openrouter'].includes(get()?.hear);
    field.classList.toggle('hasmic', !mic.hidden);
    locks();
    sendable();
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
          free: true,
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
      remember();
      editing = null;
      const old = drafts.get(n);
      if (name || old) [t.value, files, half] = old || ['', []];
      name = n;
      wrote = JSON.stringify(typed());
      last = [];
      takes({});
      takesJob(null);
      nodes.clear();
      talk.replaceChildren();
      grow();
      attached();
      choices();
    }
    try {
      const r = await act('assistant.history', { project: n }),
        { messages } = r;
      if (get()?.name !== n) return;
      takesJob(r.job);
      draw(messages);
      takes(r);
      const w = half?.queued && queue.find(q => q.id === half.id);
      if (w) rewrite(w, half);
      else if (half?.queued && half.text !== half.was) {
        // It started while another project was open
        t.value = [t.value.trim(), half.text].filter(Boolean).join('\n');
        files = [...new Set([...files, ...half.files])];
        attached();
        grow();
        sendable();
      }
      const m = half && messages.find(m => m.id === half.id && m.edit);
      if (m) change(m, half);
      half = null;
      remember();
      if (open()) wait = 900;
    } catch (e) {
      say.textContent = e.message;
    }
    timer = setTimeout(poll, wait);
  }
  async function send(text, f) {
    text = text.trim();
    if (!text || lacks()) return false;
    go.disabled = true;
    say.textContent = '';
    try {
      await saving;
      const r = await act('assistant.ask', {
        project: get().name,
        text,
        queue: true,
        ...(f?.length ? { files: f } : {}),
      });
      await poll();
      if (r.queued) ul.scrollTop = ul.scrollHeight;
      else down();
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
    if (!v.trim() || go.disabled) return;
    t.value = '';
    files = [];
    attached();
    grow();
    remember();
    if (!(await send(v, f))) {
      if (get()?.name !== n) return drafts.set(n, [v, f]);
      t.value = v + (t.value ? '\n' + t.value : '');
      files = [...f, ...files];
      attached();
      grow();
      remember();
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
    put,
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
    // Someone else needs the microphone, or the page is left: what was said is still written down
    hush: () => ear?.finish(),
    show(on) {
      if (!on) ear?.finish();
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
        await ask(
          'The assistant forgets this conversation. The video stays as it is.' +
            (queue.length
              ? ` ${queue.length === 1 ? 'The message' : `The ${queue.length} messages`} waiting in the queue will be deleted too.`
              : ''),
          {
            title: 'Start a new conversation?',
            yes: 'Start new',
          },
        )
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
