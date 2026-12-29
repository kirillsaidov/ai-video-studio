// Who works on a job: the assistant, its model and what it may do. In the form of a new job, and to change it later.
import { moment } from '/engine/dates.mjs';
import { copyButton } from '/studio/markdown.js';
import { ask, el, iconButton, make, toast } from '/studio/ui.js';
const FULL =
  'Nobody watches a job. With full access the AI can use every program and file of your account, and what it starts by itself is not held by your spending limit.';
// assistants: as the server lists them for jobs; values: what is chosen; act runs an action
export function workerFields({ assistants, values = {}, act }) {
  const root = el('div', 'opts worker'),
    field = (label, id) => {
      const l = el('label', 'field', label),
        s = make('select', '', { id }),
        n = el('small', 'dim');
      l.append(s, n);
      root.append(l);
      return [s, n];
    },
    [who, lack] = field('Assistant', 'jassistant'),
    [model, about] = field('Model', 'jmodel'),
    [mode, may] = field('Permissions', 'jmode'),
    usual = assistants.find(a => a.current),
    now = () => assistants.find(a => a.id === who.value) || usual;
  who.append(new Option(`As in Settings (${usual.label})`, ''), ...assistants.map(a => new Option(a.label, a.id)));
  who.value = values.assistant || '';
  let list = null, // models of OpenRouter
    touched = values.mode !== undefined,
    was = '';
  const name = (a, m) => a.models?.[m] ?? (m || 'none chosen yet');
  function models(cur) {
    const a = now(),
      l = [['', `As in Settings (${name(a, a.usual)})`]];
    if (a.models) for (const [m, t] of Object.entries(a.models)) l.push([m || 'default', t]);
    else
      for (const m of list || [a.usual, ...(a.recent || [])].filter(Boolean).map(id => ({ id, name: id })))
        if (!l.some(x => x[0] === m.id)) l.push([m.id, m.name]);
    if (cur && !l.some(x => x[0] === cur)) l.push([cur, cur]);
    if (a.models) delete model.dataset.free;
    else model.dataset.free = '1';
    model.replaceChildren(...l.map(([v, t]) => new Option(t, v)));
    model.value = cur || '';
    about.textContent = a.models ? '' : 'Search the list, or type the name of a model.';
    if (!a.models && !list)
      act('models.list', { kind: 'chat' }).then(
        x => {
          list = x.models;
          if (now() === a) models(model.value);
        },
        () => {},
      );
  }
  function modes(want) {
    const a = now(),
      ok = a.modes.some(m => m.id === want && !m.off);
    mode.replaceChildren(
      ...a.modes.map(m => {
        const o = new Option(m.text, m.id);
        o.disabled = !!m.off;
        o.title = m.off || '';
        return o;
      }),
    );
    mode.value = was = ok ? want : 'video';
    told();
  }
  const told = () => {
    const m = now().modes.find(m => m.id === mode.value);
    may.textContent = m.id === 'full' ? FULL : m.about + '.';
    may.className = m.id === 'full' ? 'note' : 'dim';
  };
  const ready = () => {
    const a = now();
    // The model may be chosen right here
    lack.textContent = a.ready || a.pick ? '' : `${a.label} cannot work yet. ${a.why}`;
  };
  who.onchange = () => {
    models('');
    modes(touched ? mode.value : now().mode);
    ready();
  };
  mode.onchange = async () => {
    const a = now(),
      m = a.modes.find(m => m.id === mode.value);
    if (a.warn?.[m.id] && !(await ask(a.warn[m.id], { title: `${m.text} for this job?`, yes: 'Allow', danger: true })))
      mode.value = was;
    was = mode.value;
    touched = true;
    told();
  };
  models(values.model);
  modes(values.mode ?? now().mode);
  ready();
  const review = make('input', '', { type: 'checkbox', id: 'jreview', checked: !!values.review }),
    check = el('label', 'takeback'),
    words = el('span', '', 'Review by a separate AI');
  words.append(
    el('small', 'dim', 'It has not seen how the video was made, so it finds more. One more step for each video.'),
  );
  check.append(review, words);
  if (values.review !== undefined) root.append(check);
  return {
    review: () => review.checked,
    node: root,
    value: () => ({ assistant: who.value, model: model.value, mode: mode.value }),
  };
}

// ---- everything a job was given. X: the data of the page; like(): a new job with the same; changed(): draws the page again
export function jobInfo({ x, kind, X, act, like, changed }) {
  const d = el('dialog', 'jobinfo'),
    h = el('h2', '', x.title),
    list = el('dl'),
    m = el('menu'),
    over = kind === 'series' ? x.phase === 'done' : x.state === 'done';
  h.id = 'infotitle';
  d.setAttribute('aria-labelledby', h.id);
  const line = (name, ...value) => {
    const v = el('dd');
    v.append(...value);
    list.append(el('dt', '', name), v);
    return v;
  };
  const written = (title, text) => {
    const w = el('section', 'written'),
      p = el('p', '', text),
      r = el('div', 'row');
    r.append(el('h3', '', title), el('span', 'grow'), copyButton('Copy ' + title.toLowerCase(), text, p));
    w.append(r, p);
    return w;
  };
  const one = el('div', 'scroll');
  one.append(written('Your instructions', x.brief));
  for (const w of x.wishes || []) {
    const n = w.more && `${w.more} more video${w.more === 1 ? '' : 's'}`;
    if (w.text) one.append(written(`${n || 'Another plan'}, ${moment(w.at)}`, w.text));
    else one.append(el('p', 'dim', `${n}, ${moment(w.at)}`));
  }
  // Who works on it, and how to change that
  const who = el('dd');
  const showWho = u => {
    const r = el('div', 'row');
    r.append(el('span', '', [u.label, u.modelText, u.modeText].filter(Boolean).join(' · ')));
    if (!over) {
      const b = el('button', '', 'Change');
      b.type = 'button';
      b.onclick = () => changeWho(u);
      r.append(b);
    }
    who.replaceChildren(r);
  };
  function changeWho(u) {
    const f = workerFields({
        assistants: X.assistants,
        act,
        values: { assistant: x.assistant, model: x.model, mode: u.mode },
      }),
      r = el('div', 'row'),
      no = make('button', '', { type: 'button', textContent: 'Cancel' }),
      yes = make('button', 'primary', { type: 'button', textContent: 'Save' });
    no.onclick = () => showWho(u);
    yes.onclick = async () => {
      yes.disabled = true;
      try {
        const v = f.value(),
          n = await act('schedule.choose', { id: x.id, ...v });
        Object.assign(x, { assistant: v.assistant, model: v.model });
        showWho(n);
        toast('Saved. It counts from the next step on.');
        changed();
      } catch (e) {
        yes.disabled = false;
        toast(e.message, true);
      }
    };
    r.append(no, yes);
    who.replaceChildren(f.node, r);
    f.node.querySelector('button')?.focus();
  }
  if (!over || x.assistant) {
    list.append(el('dt', '', 'Assistant, model, permissions'), who);
    showWho(x.uses);
  }
  if (kind === 'series') {
    line('Folder', x.folder);
    line('Videos', String(x.videos.length || x.count));
  }
  line('Made from', x.kind === 'footage' ? 'Footage' : 'A script, with drawn scenes');
  if (x.footage?.length) line('Files', x.footage.map(f => (/^upload:/.test(f) ? f.split('/').pop() : f)).join(', '));
  // Only what is not the usual choice
  const chosen = { ...x.options, voice: x.voice, repo: x.repo, ...(x.kind === 'footage' ? { format: x.format } : {}) };
  for (const o of X.options) {
    const v = chosen[o.name];
    if (v === undefined || v === '' || v === null || (String(v) === String(o.default) && o.name !== 'style')) continue;
    line(o.label, o.name === 'style' ? X.styles.find(s => s.name === v)?.label || v : String(o.options?.[v] ?? v));
  }
  line('Created', moment(x.created));
  if (kind === 'planned') {
    line('Next', moment(x.next));
    if (!['now', 'once'].includes(x.when.type)) line('Rule', x.words + (x.made ? `. ${x.made} made so far` : ''));
  }
  line('Review by a separate AI', x.review ? 'Yes' : 'No');
  if (x.rule) line('One video each time', x.rule);
  if (x.finished && over) line('Finished', moment(x.finished));
  one.append(list);
  if (x.answers?.length) {
    one.append(el('h3', '', 'Your answers'));
    for (const a of x.answers) {
      const s = el('div', 'answered');
      s.append(...(kind === 'series' ? [el('b', '', a.title)] : []), el('p', 'dim', a.question), el('p', '', a.answer));
      one.append(s);
    }
  }
  const again = make('button', '', { type: 'button', textContent: 'New job like this' }),
    close = make('button', 'primary', { type: 'button', textContent: 'Close' });
  again.onclick = () => {
    d.close();
    like();
  };
  close.onclick = () => d.close();
  if (X.on) m.append(again);
  m.append(close);
  d.append(h, one, m);
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  close.focus();
}
export const infoButton = (name, f) => iconButton('info', 'About this job: ' + name, f);
