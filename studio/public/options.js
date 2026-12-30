// The fields that describe one video: in New video, on its Project page and in scheduled orders. They come from engine/options.mjs.
import { el } from '/studio/ui.js';
const NAMES = { elevenlabs: 'ElevenLabs', openrouter: 'OpenRouter' };
// form = the options, styles = [{name,label,about}], values = what is chosen. prefix = for the ids. skip = names to leave out.
export function optionForm({
  api,
  form,
  styles,
  values = {},
  kind = 'script',
  prefix = 'o',
  skip = [],
  onchange = () => {},
}) {
  const v = {},
    root = el('div'),
    main = el('div', 'opts'),
    more = el('details'),
    rest = el('div', 'opts'),
    fields = new Map(),
    voices = {};
  for (const o of form) v[o.name] = values[o.name] ?? o.default;
  more.append(el('summary', '', 'More options'), rest);
  root.append(main, more);
  const set = (o, x) => {
    v[o.name] = o.number ? +x : o.type === 'number' ? +x : x;
    fit();
    onchange(o.name, v[o.name]);
  };
  for (const o of form) {
    if (skip.includes(o.name)) continue;
    const w = el(o.name === 'style' ? 'fieldset' : 'label', o.name === 'style' ? 'wide' : 'field'),
      id = prefix + o.name.replace(/\./g, '-');
    let i;
    if (o.name === 'style') {
      w.append(el('legend', '', o.label));
      i = el('div', 'styles');
      for (const s of styles) {
        const l = el('label'),
          r = el('input'),
          t = el('span'),
          im = el('img');
        r.type = 'radio';
        r.name = id;
        r.value = s.name;
        r.checked = v.style === s.name;
        // One that was chosen before stays chosen
        r.disabled = !!s.locked && !r.checked;
        r.onchange = () => set(o, s.name);
        im.alt = '';
        im.loading = 'lazy';
        im.src = `/api/styles/${s.name}/picture`;
        im.onerror = () => im.replaceWith(el('div', 'blank'));
        t.append(el('b', '', s.label), s.about || '');
        t.lastChild.className = 'dim';
        l.append(r, im, t);
        if (s.locked) {
          const a = el('a', '', s.needs === 'blender' ? 'Needs Blender. Set it up' : s.locked);
          a.href = '#mcp/' + s.needs;
          a.title = s.locked;
          l.append(a);
        }
        i.append(l);
      }
      w.append(i);
    } else {
      w.append(o.label);
      if (o.type === 'choice') {
        i = el('select');
        for (const [k, t] of Object.entries(o.options)) i.append(new Option(t, k));
        if (o.number) [...i.options].sort((a, b) => a.value - b.value).forEach(x => i.append(x));
        if (v[o.name] && !Object.hasOwn(o.options, v[o.name]))
          i.append(new Option(v[o.name] + ', not found', v[o.name]));
        i.value = v[o.name];
      } else if (o.type === 'number') {
        i = el('input');
        i.type = 'number';
        Object.assign(i, { min: o.min, max: o.max, step: o.step });
        i.value = v[o.name];
      } else {
        i = el('select');
        i.dataset.free = '1';
        i.append(new Option(v[o.name] || 'Usual one', v[o.name] || ''));
      }
      i.id = id;
      i.onchange = () => {
        if (i.type === 'number' && !i.checkValidity()) return i.reportValidity();
        set(o, i.value);
      };
      w.append(i);
    }
    if (o.help) w.append(el('small', 'dim', o.help));
    (o.more ? rest : main).append(w);
    fields.set(o.name, { o, w, i });
  }
  // Models and voices of the chosen service
  async function voice() {
    const p = v.voice;
    if (!NAMES[p] || !fields.has('voice.voice')) return;
    const m = fields.get('voice.model'),
      q = fields.get('voice.voice');
    let x;
    try {
      x = await (voices[p] ??= api('speech/' + p));
    } catch (e) {
      delete voices[p];
      let n = q.w.querySelector('.bad');
      if (!n) q.w.append((n = el('small', 'bad')));
      n.textContent = e.message;
      return;
    }
    q.w.querySelector('.bad')?.remove();
    if (v.voice !== p) return;
    if (m) fill(m.i, x.models, v['voice.model']);
    fill(q.i, x.models.find(k => k.id === (v['voice.model'] || x.models[0]?.id))?.voices ?? x.voices, v['voice.voice']);
  }
  const fill = (s, l, cur) => {
    s.replaceChildren(new Option('Usual one', ''), ...l.map(k => new Option(k.name + (k.own ? ' (yours)' : ''), k.id)));
    if (cur && !l.some(k => k.id === cur)) s.append(new Option(cur, cur));
    s.value = cur || '';
  };
  let shown = '';
  function fit() {
    for (const { o, w } of fields.values())
      w.hidden =
        (!!o.kind && o.kind !== kind) ||
        Object.entries(o.when || {}).some(([k, l]) => !l.includes(v[k])) ||
        (o.name === 'repo' && Object.keys(o.options).length < 2);
    more.hidden = ![...rest.children].some(c => !c.hidden);
    const s = v.voice + v['voice.model'];
    if (s !== shown) {
      shown = s;
      voice();
    }
  }
  fit();
  return {
    node: root, // empty=true also gives what was cleared, so a change can take a choice back
    values: ({ empty } = {}) =>
      Object.fromEntries(
        [...fields.values()]
          .filter(f => !f.w.hidden && (empty || v[f.o.name] !== '') && v[f.o.name] !== undefined)
          .map(f => [f.o.name, v[f.o.name]]),
      ),
    kind(k) {
      kind = k;
      fit();
    },
    field: n => fields.get(n),
  };
}
