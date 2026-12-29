// The first page: all videos, folders, archive, trash, import and export, and the New video form.
import { day } from '/engine/dates.mjs';
import { el, ask, menu, icon, iconButton, toast, point, whenUp } from '/studio/ui.js';
import { folderWindow, shelf } from '/studio/folders.js';
import { optionForm } from '/studio/options.js';
export function library({ $, api, post, act, mmss, openPath, sheets }) {
  let X = null,
    at = { state: 'active', folder: '' },
    opts = null,
    seq = 0,
    grid = localStorage.projects !== 'list',
    last = null;
  const chosen = new Set();
  // Folders, the archive and the trash have an address, so the browser's Back button works
  const goto = (state, folder = '') => {
      const h =
        state === 'trash'
          ? '#trash'
          : state === 'archived'
            ? '#archived'
            : folder
              ? '#in/' + encodeURIComponent(folder)
              : '#/';
      if (location.hash === h || (h === '#/' && !location.hash)) load();
      else location.hash = h;
    },
    place = () => {
      const h = location.hash;
      let f = '';
      try {
        f = decodeURIComponent(/^#in\/(.+)$/.exec(h)?.[1] || '');
      } catch {}
      at =
        h === '#trash'
          ? { state: 'trash' }
          : h === '#archived'
            ? { state: 'archived' }
            : { state: 'active', folder: f };
    };
  const safe =
      f =>
      async (...a) => {
        try {
          await f(...a);
        } catch (e) {
          toast(e.message, true);
        }
      },
    later = p => day(p),
    big = b => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
  async function load() {
    const mine = ++seq;
    $('back').href = location.hash.startsWith('#/') || !location.hash ? '#/' : location.hash;
    if (at.state === 'trash') {
      const t = (await act('trash.list')).items,
        x = await api('projects');
      if (mine !== seq) return;
      X = x;
      draw(t);
      return;
    }
    const find = $('find').value.trim(),
      q = new URLSearchParams({ state: at.state, sort: $('sort').value, search: find });
    if (at.state === 'active' && !find) q.set('folder', at.folder);
    const x = await api('projects?' + q);
    if (mine !== seq) return;
    X = x;
    if (at.folder && !X.folders.includes(at.folder)) return goto('active');
    draw();
  }
  // ---- dragging videos onto a folder, or onto "Videos" to take them out
  const target = (b, folder) => {
    b.ondragover = e => {
      if (e.dataTransfer.types.includes('text/x-project')) {
        e.preventDefault();
        e.stopPropagation();
        b.classList.add('over');
      }
    };
    b.ondragleave = e => {
      if (!b.contains(e.relatedTarget)) b.classList.remove('over');
    };
    b.ondrop = e => {
      const d = e.dataTransfer.getData('text/x-project');
      b.classList.remove('over');
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      off();
      const l = JSON.parse(d);
      typeof folder === 'function' ? folder(l) : moveTo(l, folder);
    };
    return b;
  };
  let off = () => {}; // closes the shelf
  // Names by id, also of videos that have just gone
  const names = new Map(),
    several = (l, t) => (l.length === 1 ? `"${names.get(l[0]) || l[0]}"` : `${l.length} videos${t ? ' ' + t : ''}`),
    each = async (l, f) => {
      let bad = '',
        n = 0;
      for (const p of l)
        try {
          await f(p);
          n++;
        } catch (e) {
          bad = e.message;
        }
      chosen.clear();
      await load();
      if (bad) throw Error(n ? `${n} of ${l.length} done. ${bad}` : bad);
    };
  const moveTo = safe(async (l, folder) => {
    const x = await act('projects.list', { state: 'all' });
    await each(l, p => act('projects.move', { project: p, folder }));
    moved(l, folder, x);
  });
  // before: the projects and folders as they were, to go back
  const moved = (l, folder, before, after = load) => {
    for (const p of before.projects) names.set(p.name, p.title);
    toast(folder ? `${several(l)} moved to "${folder}".` : `${several(l)} taken out of the folder.`, false, {
      text: 'Undo',
      run: safe(async () => {
        for (const p of before.projects)
          if (l.includes(p.name)) await act('projects.move', { project: p.name, folder: p.folder || '' });
        const now = await act('projects.list', { state: 'all' }),
          same = f => f.toLowerCase() === folder.toLowerCase();
        // A folder that was made for this goes too
        if (folder && !before.folders.some(same) && !now.projects.some(p => p.folder && same(p.folder)))
          for (const f of now.folders.filter(same)) await act('folders.remove', { folder: f });
        toast(`${several(l)} back where ${l.length === 1 ? 'it was' : 'they were'}.`);
        after();
      }),
    });
  };
  async function pickFolder(l) {
    const { projects, folders } = await act('projects.list', { state: 'all' });
    for (const p of projects) names.set(p.name, p.title);
    return folderWindow({ title: `Move ${several(l)}`, projects, folders, moving: l });
  }
  const trashAll = safe(async l => {
      if (
        await ask(
          `${l.length === 1 ? 'It goes' : 'They go'} to the trash, where you can restore ${l.length === 1 ? 'it' : 'them'}.`,
          { title: `Delete ${several(l)}?`, yes: 'Move to trash', danger: true },
        )
      ) {
        await each(l, p => act('projects.trash', { project: p }));
        toast(`${several(l)} moved to the trash.`);
      }
    }),
    archiveAll = safe(async (l, on) => {
      await each(l, p => act('projects.archive', { project: p, archived: on }));
      toast(on ? `${several(l)} archived.` : `${several(l)} back in the list.`);
    }),
    moveAll = safe(async l => {
      const f = await pickFolder(l);
      if (f !== null) await moveTo(l, f);
    });
  const newFolder = safe(async l => {
    const n = await ask('', { title: 'New folder', input: 'Name', yes: 'Create' });
    if (!n) return;
    if (l?.length) return moveTo(l, n);
    const f = await act('folders.create', { name: n });
    if (at.folder || at.state !== 'active') goto('active');
    else await load();
    toast(`Folder "${typeof f === 'string' ? f : n}" was made. Drag videos onto it.`);
  });
  const folderMenu = (b, f) =>
    menu(b, [
      { text: 'Open', run: () => goto('active', f) },
      {
        text: 'Rename',
        run: safe(async () => {
          const n = await ask('', { title: 'Rename folder', input: 'Name', value: f, yes: 'Rename' });
          if (n && n !== f) {
            await act('folders.rename', { folder: f, name: n });
            at.folder === f ? goto('active', n) : load();
          }
        }),
      },
      null,
      {
        text: 'Remove folder',
        danger: true,
        run: safe(async () => {
          if (
            await ask('The videos in it stay. They are then under Videos.', {
              title: `Remove the folder "${f}"?`,
              yes: 'Remove folder',
              danger: true,
            })
          ) {
            await act('folders.remove', { folder: f });
            at.folder === f ? goto('active') : load();
          }
        }),
      },
    ]);
  function selection() {
    const b = $('picked'),
      l = [...chosen];
    b.hidden = !l.length;
    document.body.classList.toggle('picking', !!l.length);
    for (const c of $('cards').querySelectorAll('li[data-name]')) {
      const on = chosen.has(c.dataset.name);
      c.classList.toggle('on', on);
      c.querySelector('.tick').checked = on;
    }
    if (!l.length) return;
    const x = (t, f, c) => {
      const e = el('button', c, t);
      e.onclick = f;
      return e;
    };
    b.replaceChildren(
      el('b', '', `${l.length} selected`),
      x('Move to folder', () => moveAll(l)),
      x(at.state === 'archived' ? 'Take out of the archive' : 'Archive', () => archiveAll(l, at.state !== 'archived')),
      x('Delete', () => trashAll(l), 'danger'),
      el('span', 'grow'),
      x('Select all', () => {
        for (const p of X.projects) chosen.add(p.name);
        selection();
      }),
      iconButton('close', 'Clear the selection', () => {
        chosen.clear();
        selection();
      }),
    );
  }
  const toggle = (n, range) => {
    const all = X.projects.map(p => p.name);
    if (range && last && all.includes(last)) {
      const [a, b] = [all.indexOf(last), all.indexOf(n)].sort((a, b) => a - b);
      for (const x of all.slice(a, b + 1)) chosen.add(x);
    } else chosen.has(n) ? chosen.delete(n) : chosen.add(n);
    last = n;
    selection();
  };
  function card(p) {
    names.set(p.name, p.title);
    const li = el('li'),
      a = el('a');
    a.href = '#/' + p.name;
    li.dataset.name = p.name;
    li.draggable = true;
    a.draggable = false;
    li.ondragstart = e => {
      const l = chosen.has(p.name) ? [...chosen] : [p.name];
      e.dataTransfer.setData('text/x-project', JSON.stringify(l));
      e.dataTransfer.effectAllowed = 'move';
      // Not at once: a change of the page now would end the drag in some browsers
      setTimeout(() => {
        off();
        off = shelf({ folders: X.folders, here: at.folder, target, fresh: l => newFolder(l) });
      });
    };
    a.onclick = e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        e.preventDefault();
        toggle(p.name, e.shiftKey);
      }
    };
    li.oncontextmenu = e => {
      e.preventDefault();
      e.stopPropagation();
      const at = point(e, a);
      whenUp(e, () => more(at, p));
    };
    let c;
    if (p.cover) {
      c = el('img', 'cover');
      c.src = `/videos/${p.name}/${p.cover}`;
      c.alt = '';
      c.loading = 'lazy';
    } else {
      c = el('span', 'cover blank');
      c.append(icon(p.kind ? 'video' : 'text'), el('span', '', p.youtube || (p.kind ? 'Footage' : 'Script')));
    }
    const made =
      p.error ||
      (p.kind
        ? `${p.final ? 'Video made. ' : ''}From footage, ${p.clips} clip${p.clips === 1 ? '' : 's'}`
        : (p.final ? 'Video made. ' : '') +
          (!p.lines
            ? 'No script yet'
            : p.recorded === p.lines
              ? 'All sentences recorded'
              : `${p.recorded} of ${p.lines} sentences recorded`));
    a.append(
      c,
      Object.assign(el('b', '', p.title), { title: p.title }),
      el('span', 'dim len', p.error ? '' : mmss(p.duration)),
      el(
        'span',
        p.error ? 'bad about' : 'dim about',
        (p.youtube && p.youtube !== p.title ? p.youtube + '. ' : '') + made,
      ),
      el('span', 'dim where', ($('find').value.trim() && p.folder) || p.repo || ''),
    );
    const t = el('input', 'tick');
    t.type = 'checkbox';
    t.setAttribute('aria-label', 'Select ' + p.title);
    t.onclick = e => toggle(p.name, e.shiftKey);
    li.append(
      t,
      a,
      iconButton('more', `More for ${p.title}`, e => more(e.currentTarget, p)),
    );
    return li;
  }
  function folderCard(f, n) {
    const li = el('li', 'folder'),
      a = el('a');
    a.href = '#in/' + encodeURIComponent(f);
    a.draggable = false;
    const c = el('span', 'cover');
    c.append(icon('folder'));
    a.append(c, el('b', '', f), el('span', 'dim', n === 1 ? '1 video' : `${n} videos`));
    target(li, f);
    li.oncontextmenu = e => {
      e.preventDefault();
      e.stopPropagation();
      const at = point(e, a);
      whenUp(e, () => folderMenu(at, f));
    };
    li.append(
      a,
      iconButton('more', `Folder ${f}`, e => folderMenu(e.currentTarget, f)),
    );
    return li;
  }
  function draw(trash) {
    const live = X.counts.filter(c => !c.archived),
      find = $('find').value.trim(),
      names = new Set(X.projects.map(p => p.name));
    for (const n of chosen) if (!names.has(n) || trash) chosen.delete(n);
    const path = $('folders');
    path.replaceChildren();
    const root = at.state === 'active' && !at.folder,
      link = (t, f) => {
        const b = el('button', 'crumb', t);
        b.onclick = f;
        return b;
      };
    if (root) path.append(el('span', 'here', find ? 'Search in all videos' : ''));
    else
      path.append(
        target(
          link('Videos', () => goto('active')),
          '',
        ),
        icon('right'),
        el('span', 'here', at.state === 'archived' ? 'Archived' : at.state === 'trash' ? 'Trash' : at.folder),
        ...(at.folder ? [iconButton('more', `Folder ${at.folder}`, e => folderMenu(e.currentTarget, at.folder))] : []),
      );
    const old = X.counts.length - live.length,
      side = (t, n, state) => {
        const b = el('button', 'crumb side');
        b.append(t, el('small', '', String(n)));
        b.onclick = () => goto(state);
        return b;
      };
    path.append(el('span', 'grow'));
    if (old && at.state !== 'archived') path.append(side('Archived', old, 'archived'));
    if (X.trash && at.state !== 'trash') path.append(side('Trash', X.trash, 'trash'));
    path.hidden = path.textContent === '' && root;
    document.querySelector('.finder').hidden = at.state === 'trash';
    const ul = $('cards');
    ul.className = grid && !trash ? 'grid' : '';
    for (const b of $('how').children) b.setAttribute('aria-pressed', (b.dataset.how === 'grid') === grid);
    ul.replaceChildren();
    if (trash) {
      $('dirs').hidden = true;
      selection();
      return bin(ul, trash);
    }
    const dirs = $('dirs');
    dirs.replaceChildren(
      ...(root && !find ? X.folders.map(f => folderCard(f, live.filter(c => c.folder === f).length)) : []),
    );
    dirs.hidden = !dirs.children.length;
    ul.append(...X.projects.map(card));
    if (!ul.children.length && (dirs.hidden || !live.length))
      ul.append(
        el(
          'li',
          'empty',
          find
            ? 'No video matches this search.'
            : at.state === 'archived'
              ? 'Nothing is archived.'
              : at.folder
                ? 'This folder is empty. Drag videos onto it, or choose "Move to folder" in the menu of a video.'
                : 'No videos yet. Create one, then ask the assistant to write its script with you.',
        ),
      );
    $('where').replaceChildren(el('span', '', 'Saved in '), pathLink(X.videos, X.open));
    selection();
  }
  const pathLink = (t, p) => {
    const b = el('button', 'path', t);
    b.title = 'Show in the file browser';
    b.onclick = () => openPath(p || t);
    return b;
  };
  function bin(ul, l) {
    for (const t of l) {
      const li = el('li'),
        d = el('div', 'row grow');
      d.append(el('b', '', t.title), el('span', 'dim', `deleted ${later(t.at)}, ${big(t.bytes)}`), el('span', 'grow'));
      const r = el('button', '', 'Restore'),
        x = el('button', 'danger', 'Delete for good');
      r.onclick = safe(async () => {
        const { title } = await act('trash.restore', { id: t.id });
        toast(`"${title}" is back.`);
        load();
      });
      x.onclick = safe(async () => {
        if (
          await ask(`"${t.title}" and all its files are deleted. This cannot be undone.`, {
            title: 'Delete for good?',
            yes: 'Delete for good',
            danger: true,
          })
        ) {
          await act('trash.delete', { id: t.id, confirm: true });
          load();
        }
      });
      d.append(r, x);
      li.append(d);
      ul.append(li);
    }
    if (!l.length) ul.append(el('li', 'empty', 'The trash is empty.'));
    const w = $('where');
    w.replaceChildren();
    if (l.length) {
      const b = el('button', 'danger', 'Empty the trash');
      b.onclick = safe(async () => {
        if (
          await ask(
            `${l.length} video${l.length === 1 ? '' : 's'} and all their files are deleted. This cannot be undone.`,
            { title: 'Empty the trash?', yes: 'Delete all for good', danger: true },
          )
        ) {
          await act('trash.empty', { confirm: true });
          load();
        }
      });
      w.append(b);
    }
  }
  // Everything that can be done with one video; also used on its Project page
  const project = (p, done = load) => ({
    rename: safe(async () => {
      const n = await ask('', {
        title: 'Rename video',
        input: 'Name',
        value: p.title,
        most: 100,
        yes: 'Rename',
      });
      if (n && n !== p.title) {
        const r = await act('projects.rename', { project: p.name, name: n });
        done(r.project);
      }
    }),
    duplicate: safe(async () => {
      const n = await ask('Everything is copied except finished videos.', {
        title: 'Duplicate video',
        input: 'Name of the copy',
        value: `${[...p.title].slice(0, 90).join('')} (copy)`,
        most: 100,
        yes: 'Duplicate',
      });
      if (n) {
        const r = await act('projects.duplicate', { project: p.name, name: n });
        toast(`"${r.title}" was made.`);
        done(p.name);
      }
    }),
    move: safe(async () => {
      const f = await pickFolder([p.name]);
      if (f === null) return;
      const before = await act('projects.list', { state: 'all' });
      await act('projects.move', { project: p.name, folder: f });
      moved([p.name], f, before, () => done(p.name));
      done(p.name);
    }),
    archive: safe(async () => {
      await act('projects.archive', { project: p.name, archived: !p.archived });
      toast(p.archived ? `"${p.title}" is back in the list.` : `"${p.title}" is archived.`);
      done(p.name);
    }),
    download: safe(async () => {
      const film = p.kind === 'footage';
      let q = '';
      if (film) {
        const c = el('label', 'row'),
          i = el('input');
        i.type = 'checkbox';
        i.checked = true;
        c.append(i, 'Include the original footage');
        if (
          !(await ask('One file with the whole project. It can be imported in any studio.', {
            title: 'Export project',
            yes: 'Export',
            more: c,
          }))
        )
          return;
        if (!i.checked) q = '?footage=0';
      }
      location.href = `/api/projects/${p.name}/bundle/project${q}`;
    }),
    trash: safe(async () => {
      if (
        !(await ask('It goes to the trash, where you can restore it.', {
          title: `Delete "${p.title}"?`,
          yes: 'Move to trash',
          danger: true,
        }))
      )
        return;
      await act('projects.trash', { project: p.name });
      toast(`"${p.title}" is in the trash.`);
      done(null);
    }),
  });
  const more = (b, p) => {
    if (chosen.size > 1 && chosen.has(p.name)) {
      const l = [...chosen];
      return menu(b, [
        { text: `Move ${l.length} videos`, run: () => moveAll(l) },
        { text: 'New folder with them', run: () => newFolder(l) },
        {
          text: at.state === 'archived' ? 'Take out of the archive' : 'Archive',
          run: () => archiveAll(l, at.state !== 'archived'),
        },
        null,
        { text: 'Delete', keys: 'Delete', danger: true, run: () => trashAll(l) },
      ]);
    }
    const d = project(p);
    menu(b, [
      { text: 'Open', run: () => (location.hash = '#/' + p.name) },
      { text: 'Select', run: () => toggle(p.name) },
      null,
      { text: 'Rename', run: d.rename },
      { text: 'Duplicate', run: d.duplicate },
      { text: 'Move to folder', run: d.move },
      { text: 'Export project', run: d.download },
      { text: p.archived ? 'Take out of the archive' : 'Archive', run: d.archive },
      null,
      { text: 'Delete', danger: true, run: d.trash },
    ]);
  };
  $('newfolder').onclick = () => newFolder();
  $('libmore').onclick = e =>
    menu(e.currentTarget, [
      { text: 'Import a project', run: importing },
      { text: 'Archive', run: () => goto('archived') },
      { text: 'Trash', run: () => goto('trash') },
    ]);
  $('home').oncontextmenu = e => {
    if (at.state !== 'active' || e.target.closest('a,button,input,select,.pick,.search,p')) return;
    e.preventDefault();
    const at2 = point(e);
    whenUp(e, () =>
      menu(at2, [
        { text: 'New video', run: () => $('new').click() },
        { text: 'New folder', run: () => newFolder() },
        { text: 'Import a project', run: importing },
      ]),
    );
  };
  for (const [k, t, i] of [
    ['grid', 'Grid', 'grid'],
    ['list', 'List', 'rows'],
  ]) {
    const b = iconButton(i, t, () => {
      grid = k === 'grid';
      localStorage.projects = k;
      draw();
    });
    b.dataset.how = k;
    $('how').append(b);
  }
  addEventListener('keydown', e => {
    if (
      $('home').hidden ||
      !chosen.size ||
      document.querySelector('dialog[open],.pop:popover-open') ||
      e.target.matches('input:not([type=checkbox]),textarea')
    )
      return;
    if (e.key === 'Escape') {
      chosen.clear();
      selection();
    } else if (e.key === 'Delete') trashAll([...chosen]);
  });
  async function importing(file) {
    const i = el('input');
    i.type = 'file';
    i.accept = '.zip,application/zip';
    const send = safe(async f => {
      toast('Importing. Large projects take a moment.');
      const r = await api('import', { method: 'POST', body: f });
      toast(
        `"${r.title}" was imported.${r.skipped?.length ? ` ${r.skipped.length} files that do not belong to a project were left out.` : ''}`,
      );
      load();
    });
    if (file instanceof File) return send(file);
    i.hidden = true;
    i.id = 'importfile';
    document.body.append(i);
    i.onchange = () => {
      i.remove();
      if (i.files[0]) send(i.files[0]);
    };
    i.oncancel = () => i.remove();
    i.click();
  }
  $('home').ondragover = e => {
    if ([...e.dataTransfer.items].some(i => i.kind === 'file')) {
      e.preventDefault();
    }
  };
  $('home').ondrop = e => {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    e.preventDefault();
    /\.zip$/i.test(f.name) ? importing(f) : toast('Drop an exported project here, a .zip file.', true);
  };
  let tm;
  $('find').oninput = () => {
    clearTimeout(tm);
    tm = setTimeout(load, 180);
  };
  $('sort').onchange = () => {
    localStorage.sort = $('sort').value;
    load();
  };
  if (localStorage.sort) $('sort').value = localStorage.sort;
  // ---- new video
  const film = () => document.querySelector('[name=nkind]:checked').value === 'film';
  document.querySelectorAll('[name=nkind]').forEach(
    r =>
      (r.onchange = () => {
        opts?.kind(film() ? 'footage' : 'script');
        $('nohint').hidden = film();
      }),
  );
  $('new').onclick = async () => {
    $('nerr').textContent = '';
    $('newbox').showModal();
    $('nname').focus();
    try {
      const o = await act('options.list');
      opts = optionForm({ api, form: o.options, styles: o.styles, kind: film() ? 'footage' : 'script', prefix: 'n' });
      const f = el('label', 'field', 'Folder'),
        s = el('select');
      s.id = 'nfolder';
      s.append(new Option('None', ''), ...X.folders.map(x => new Option(x, x)));
      s.value = at.folder || '';
      f.append(s);
      f.hidden = !X.folders.length;
      opts.folder = s;
      $('nopts').replaceChildren(opts.node, f);
    } catch (e) {
      $('nerr').textContent = e.message;
    }
    $('nohint').textContent = X.repos.length
      ? 'The assistant can read the repository when you plan the video. All of this can be changed later.'
      : 'All of this can be changed later. Set REPOS_DIR in .env to choose from your repositories here.';
  };
  $('ncancel').onclick = () => $('newbox').close();
  $('newbox').querySelector('form').onsubmit = async e => {
    e.preventDefault();
    $('ncreate').disabled = true;
    try {
      const o = opts?.values() || {},
        { name } = await post('projects', {
          name: $('nname').value.trim(),
          footage: film(),
          format: o.format,
          options: o,
          folder: opts?.folder.value || undefined,
        });
      $('newbox').close();
      $('nname').value = '';
      location.hash = '#/' + name;
    } catch (e) {
      $('nerr').textContent = e.message;
    } finally {
      $('ncreate').disabled = false;
    }
  };
  return {
    project,
    pathLink,
    async open() {
      sheets.settings.hint($('setup')).catch(() => {});
      place();
      chosen.clear();
      await load();
    },
  };
}
