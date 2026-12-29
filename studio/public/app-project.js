// The Project page: what describes this video, and what can be done with it as a whole
import { el, enhance } from '/studio/ui.js';
import { optionForm } from '/studio/options.js';
export function projectPage(app) {
  const { act, $, api, refresh, lib, reloadP } = app;

  // What describes this video, and what can be done with it as a whole
  // Styles made of generated pictures: one description of the look and the people, sent with every picture
  async function lookOf(n, at) {
    const l = await act('look.get', { project: n }).catch(() => null);
    if (app.P?.name !== n) return;
    if (!l || l.note) return at.replaceChildren();
    const form = el('form', 'lookform'),
      w = el('textarea'),
      c = el('textarea'),
      note = el('span', 'note'),
      save = el('button', 'primary', 'Save look'),
      f = (t, i, h) => {
        const d = el('label', 'field');
        d.append(el('span', '', t), i, el('small', 'dim', h));
        return d;
      };
    w.rows = 2;
    c.rows = 3;
    w.value = l.words;
    c.value = l.characters.map(x => `${x.name}: ${x.words}`).join('\n');
    w.placeholder = 'A small harbor town in autumn, late afternoon';
    c.placeholder = 'Yuna: a woman of about 25 with short dark blue hair, a yellow raincoat and round glasses';
    const r = el('div', 'row');
    r.append(save, note);
    form.append(
      el('h3', '', 'Look of the generated pictures'),
      f('Place, time and light', w, 'Sent with every picture of this video, together with the style.'),
      f('Characters', c, 'One on each line: name, colon, how they look. Used when a description contains the name.'),
    );
    const pics = (await act('files.list', { project: n, kind: 'image' }).catch(() => ({ files: [] }))).files
      .filter(x => !x.external && /\.(png|jpe?g|webp)$/i.test(x.file) && x.origin !== 'result')
      .slice(0, 24);
    if (app.P?.name !== n) return;
    if (pics.length) {
      const d = el('div', 'row');
      for (const x of pics) {
        const b = el('label', 'check'),
          i = el('input');
        i.type = 'checkbox';
        i.value = x.file;
        i.checked = l.pictures.includes(x.file);
        b.append(i, ' ' + x.name);
        d.append(b);
      }
      form.append(el('span', '', 'Reference pictures, up to three'), d);
    }
    form.append(r);
    form.oninput = () => (form.dataset.typed = '1');
    // Like everything else it is saved by itself, as soon as a field is left
    form.onchange = () => save2().catch(() => {});
    form.onsubmit = e => {
      e.preventDefault();
      save2().catch(() => {});
    };
    const save2 = (form.save = async () => {
      note.className = 'note';
      try {
        const pictures = [...form.querySelectorAll('input:checked')].map(i => i.value);
        if (pictures.length > 3) throw Error('Choose up to three reference pictures.');
        await act('look.set', {
          project: n,
          words: w.value,
          characters: c.value
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean)
            .map(s => {
              const i = s.indexOf(':');
              if (i < 1) throw Error(`Write a name and a colon first: "${s.slice(0, 40)}"`);
              return { name: s.slice(0, i).trim(), words: s.slice(i + 1).trim() };
            }),
          pictures,
        });
        note.textContent = 'Saved.';
        delete form.dataset.typed;
      } catch (x) {
        note.className = 'note bad';
        note.textContent = x.message;
        throw x;
      }
    });
    at.replaceChildren(form);
    enhance(at);
  }
  async function about2() {
    const looks = el('div');
    const n = app.P.name,
      box = $('project'),
      o = await act('options.list');
    if (app.P?.name !== n) return;
    const err = el('p', 'note'),
      f = optionForm({
        api,
        form: o.options,
        styles: o.styles,
        values: app.P.options,
        kind: app.isFilm() ? 'footage' : 'script',
        prefix: 'p',
        async onchange(k, v) {
          err.className = 'note';
          err.textContent = '';
          try {
            await act('project.set', { project: n, options: { [k]: v } });
            if (app.P?.name !== n) return;
            const x = await api('projects/' + n);
            if (app.P?.name === n) refresh(x);
            if (k === 'style') lookOf(n, looks);
            err.textContent = 'Saved.';
          } catch (e) {
            err.className = 'note bad';
            err.textContent = e.message;
          }
        },
      });
    const d = lib.project(
        { name: n, title: app.P.title, kind: app.P.kind, folder: app.P.folder, archived: app.P.archived },
        to => {
          if (to === null) location.hash = '#/';
          else
            reloadP().then(() => {
              if (app.P?.name === n && !$('project').hidden) about2();
            });
        },
      ),
      row = el('div', 'row'),
      b = (t, x, c) => {
        const e = el('button', c, t);
        e.onclick = x;
        row.append(e);
      };
    b('Rename', d.rename);
    b('Duplicate', d.duplicate);
    b('Move to folder', d.move);
    b(app.P.archived ? 'Take out of the archive' : 'Archive', d.archive);
    b('Export project', d.download);
    b('Delete', d.trash, 'danger');
    // Where no file browser can be opened, the path is the only way to the files
    const p = el('p');
    if (app.opens()) {
      const f = el('button', '', 'Show files');
      f.title = 'Open the folder of this video in the file browser';
      f.onclick = () => app.openPath(app.P.path);
      p.append(f);
    } else p.append('Files: ', lib.pathLink(app.P.host, app.P.path));
    const w = el('div');
    w.style.maxWidth = '900px';
    w.append(
      el('h2', '', 'Project'),
      p,
      el(
        'p',
        'dim',
        'How this video looks and sounds. Changing the style changes the rules for the assistant; scenes that exist already have to be rebuilt to follow it.',
      ),
      f.node,
      err,
      looks,
      el('h3', '', 'Organize'),
      row,
    );
    box.replaceChildren(w);
    lookOf(n, looks);
  }
  const saveLook = () => $('project').querySelector('form[data-typed]')?.save();
  return { about2, saveLook };
}
