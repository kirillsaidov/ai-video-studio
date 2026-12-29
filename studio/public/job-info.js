// Who works on a job: the assistant, its model and what it may do. In the form of a new job, and to change it later.
import { ask, el, make } from '/studio/ui.js';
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
  return { node: root, value: () => ({ assistant: who.value, model: model.value, mode: mode.value }) };
}
