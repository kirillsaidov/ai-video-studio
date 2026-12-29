// Folders to choose from: a window with tiles, and the shelf that appears while videos are dragged
import { el, icon, make } from '/studio/ui.js';
const videos = n => (!n ? 'Empty' : n === 1 ? '1 video' : `${n} videos`);
// What lies in a folder, as up to four small pictures
function mosaic(l) {
  const c = el('span', 'mosaic'),
    with4 = l.filter(p => p.cover).slice(0, 4);
  c.dataset.n = String(with4.length);
  for (const p of with4) {
    const i = el('img');
    i.src = `/videos/${p.name}/${p.cover}`;
    i.alt = '';
    i.loading = 'lazy';
    i.draggable = false;
    c.append(i);
  }
  if (!with4.length) c.append(icon('folder'));
  return c;
}
// Where the videos go: the name of a folder (also a new one), '' for none, or null
export function folderWindow({ title, projects, folders, moving }) {
  return new Promise(done => {
    const d = el('dialog', 'folderbox'),
      f = el('form'),
      q = el('input', 'find'),
      box = el('div', 'foldertiles'),
      none = el('p', 'dim', 'No folder has this name yet. Enter makes it.'),
      m = el('menu'),
      no = make('button', '', { type: 'button', textContent: 'Cancel' }),
      yes = make('button', 'primary', { textContent: 'Move' }),
      where = new Set(projects.filter(p => moving.includes(p.name)).map(p => p.folder || '')),
      few = folders.length < 7, // no search is needed
      now = where.size === 1 ? [...where][0] : null; // where all of them are already
    let at = null, // the tile that is chosen
      result = null;
    const head = el('h2', '', title);
    head.id = 'foldertitle';
    d.setAttribute('aria-labelledby', head.id);
    q.type = 'search';
    q.placeholder = 'Search folders';
    q.setAttribute('aria-label', 'Search folders');
    box.setAttribute('role', 'listbox');
    box.setAttribute('aria-label', 'Folders');
    none.hidden = true;
    const tiles = () => [...box.children].filter(b => !b.hidden),
      choose = (b, focus) => {
        at = b;
        for (const x of box.children) {
          x.setAttribute('aria-selected', String(x === b));
          if (x.matches('button')) x.tabIndex = x === (b || tiles()[0]) ? 0 : -1;
        }
        yes.disabled = !b || b.dataset.now === '1';
        yes.textContent = b === fresh ? 'Create and move' : 'Move';
        if (focus) b?.focus();
      };
    const tile = (folder, name, about, pic) => {
      const b = el('button', 'foldertile');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.dataset.folder = folder;
      if (folder === now) b.dataset.now = '1';
      b.append(pic, el('b', '', name), el('small', '', folder === now ? `${about}. Here now` : about));
      b.title = name;
      b.onclick = () => choose(b);
      b.ondblclick = () => f.requestSubmit(yes);
      return b;
    };
    const loose = projects.filter(p => !p.folder).length,
      out = el('span', 'mosaic');
    out.append(icon('video'));
    if (projects.some(p => moving.includes(p.name) && p.folder))
      box.append(tile('', 'No folder', `${loose ? videos(loose) + ' u' : 'U'}nder Videos`, out));
    for (const x of folders) {
      const l = projects.filter(p => p.folder === x);
      box.append(tile(x, x, videos(l.length), mosaic(l)));
    }
    // The name of a new one is written in its place
    const fresh = el('div', 'foldertile fresh'),
      name = make('input', '', { maxLength: 60, placeholder: 'New folder', autocomplete: 'off' }),
      plus = el('span', 'mosaic');
    plus.append(icon('plus'));
    name.setAttribute('aria-label', 'Name of a new folder');
    fresh.append(plus, name);
    fresh.onclick = () => name.focus();
    name.onfocus = () => choose(fresh);
    box.append(fresh);
    q.oninput = () => {
      const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      for (const b of box.children)
        if (b !== fresh) b.hidden = !w.every(x => b.querySelector('b').textContent.toLowerCase().includes(x));
      const l = tiles().filter(b => b !== fresh);
      none.hidden = !!l.length;
      // Nothing found: it can be made with this name
      if (!l.length) name.value = q.value.trim();
      choose(l.length ? (w.length && l[0]) || null : fresh);
    };
    q.onkeydown = e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        choose(tiles()[0], true);
      }
    };
    box.onkeydown = e => {
      if (e.target === name) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          choose(tiles().at(-2) || null, true);
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        choose(e.target.closest('.foldertile'));
        return f.requestSubmit(yes);
      }
      const l = tiles(),
        i = l.indexOf(e.target.closest('.foldertile')),
        row = l.filter(b => b.offsetTop === l[0].offsetTop).length,
        k = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row }[e.key],
        to = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : i + k;
      if (i < 0 || Number.isNaN(to)) return;
      e.preventDefault();
      if (to < 0 && !few) return q.focus();
      const b = l[Math.max(0, Math.min(l.length - 1, to))];
      if (b === fresh) name.focus();
      else choose(b, true);
    };
    f.onsubmit = e => {
      e.preventDefault();
      if (yes.disabled) return;
      if (at === fresh) {
        if (!name.value.trim()) return name.focus();
        result = name.value.trim();
      } else result = at.dataset.folder;
      d.close();
    };
    no.onclick = () => d.close();
    d.onclose = () => {
      d.remove();
      done(result);
    };
    m.append(no, yes);
    f.append(head, ...(few ? [] : [q]), none, box, m);
    d.append(f);
    document.body.append(d);
    d.showModal();
    choose(null);
    const first = tiles()[0];
    if (!few) q.focus();
    else if (first === fresh) name.focus();
    else first.focus();
  });
}
// While videos are dragged: all folders at the lower edge, wherever the page is scrolled to
export function shelf({ folders, here, target, fresh }) {
  const s = el('div', 'shelf'),
    row = el('div', 'shelfrow'),
    item = (n, t) => {
      const b = el('div', 'shelfitem');
      b.append(icon(n), el('span', '', t));
      b.title = t;
      return b;
    };
  if (here) row.append(target(item('video', 'No folder'), ''));
  for (const f of folders) if (f !== here) row.append(target(item('folder', f), f));
  row.append(target(item('plus', 'New folder'), fresh));
  s.append(el('b', '', 'Drop on a folder'), row);
  document.getElementById('toast')?.hidePopover?.(); // it would lie over the folders
  document.body.append(s);
  const close = () => {
    s.remove();
    removeEventListener('dragend', close, true);
    removeEventListener('drop', late, true);
    removeEventListener('pointermove', close, true);
  };
  const late = () => setTimeout(close);
  addEventListener('dragend', close, true);
  addEventListener('drop', late, true);
  // No pointer moves during a drag, so when one does it is over
  setTimeout(() => s.isConnected && addEventListener('pointermove', close, true), 300);
  return close;
}
