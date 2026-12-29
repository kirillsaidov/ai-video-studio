// One job on the Jobs page: a row like those of the Work page, which opens to show everything about it. What waits for the user is never hidden.
import { el, icon, iconButton } from '/studio/ui.js';
const KEY = 'jobsopen';
let open;
try {
  open = new Set(JSON.parse(sessionStorage[KEY] || '[]'));
} catch {
  open = new Set();
}
const keep = () => {
  sessionStorage[KEY] = JSON.stringify([...open].slice(-50));
};
// The picture of a video, or a sign where there is none yet
export function cover(x, sign) {
  if (!x?.cover) {
    const c = el('span', 'cover blank');
    c.append(icon(sign));
    return c;
  }
  const c = el('img', 'cover');
  c.src = `/videos/${x.project}/${x.cover}`;
  c.alt = '';
  return c;
}
// In a row, the last part of a model's name is enough
export const worker = u => [u.label, u.model && u.modelText.split('/').pop(), u.modeText].filter(Boolean).join(' · ');
// facts: short texts below the status; part: 0 to 1; main: the button that matters now; needs: what waits for the user;
// more: gives the rest when it is opened
export function jobRow({
  id,
  cls = '',
  picture,
  name,
  href,
  kind,
  status,
  say,
  part,
  facts,
  info,
  main,
  needs = [],
  more,
  chat, // links to the video open its chat as well
}) {
  const root = el('section', 'run job ' + cls),
    head = el('div', 'jobhead'),
    text = el('div', 'jobtext'),
    title = el('h3'),
    does = el('div', 'do'),
    rest = el('div', 'jobmore');
  root.dataset.id = id;
  if (chat) root.dataset.chat = '';
  rest.id = 'more-' + id;
  if (href) {
    const a = el('a', '', name);
    a.href = href;
    title.append(a);
  } else title.textContent = name;
  const top = el('div', 'jobname');
  top.append(title, el('span', 'dim kind', kind));
  text.append(top, el('p', 'status', status));
  if (part !== undefined) {
    const m = el('div', 'meterbar'),
      i = el('i');
    i.style.width = `${Math.round(100 * Math.max(0, Math.min(1, part)))}%`;
    m.append(i);
    text.append(m);
  }
  if (facts.some(Boolean)) text.append(el('p', 'dim facts', facts.filter(Boolean).join('  ·  ')));
  if (say) text.append(Object.assign(el('p', 'dim say', say), { title: say }));
  const arrow = iconButton('down', '', () => {
      if (open.has(id)) open.delete(id);
      else open.add(id);
      keep();
      draw();
    }),
    draw = () => {
      const on = open.has(id);
      arrow.setAttribute('aria-expanded', on);
      arrow.setAttribute('aria-label', `${on ? 'Less' : 'More'} about ${name}`);
      arrow.title = on ? 'Less' : 'More';
      root.classList.toggle('open', on);
      rest.hidden = !on;
      rest.replaceChildren(...(on ? more().filter(Boolean) : []));
    };
  arrow.classList.add('arrow');
  arrow.setAttribute('aria-controls', rest.id);
  does.append(...[info, main, arrow].filter(Boolean));
  head.append(picture, text, does);
  root.append(head);
  if (needs.length) {
    const n = el('div', 'needs');
    n.append(...needs);
    root.append(n);
  }
  root.append(rest);
  draw();
  return root;
}
