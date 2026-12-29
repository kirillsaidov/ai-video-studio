// The versions of a project: saving, going back, and the question when leaving
import { moment } from '/engine/dates.mjs';
import { ask, el, toast } from '/studio/ui.js';
export function versionList(app) {
  const { $, api, refresh } = app;

  function savedNow() {
    if (!app.P) return;
    const s = $('saved'),
      bad = !app.writing && app.unwritten;
    s.className = bad ? 'bad' : 'dim';
    s.textContent = app.writing ? 'Saving' : bad ? 'Not saved' : 'Saved';
    s.title = bad ? app.unwritten : 'Changes are saved by themselves. Press Save to keep a version you can go back to.';
    $('save').disabled = !app.P.saved?.changed;
    $('save').title = app.P.saved?.changed ? 'Keep this version (Ctrl+S)' : 'Nothing changed since the last version';
  }
  async function keepVersion(name) {
    if (!app.P) return;
    try {
      const wrong = await app.finishAll();
      if (wrong.length) throw Error(wrong.join(' '));
      const n = app.P.name;
      await app.act('versions.save', { project: n, ...(name ? { name } : {}) });
      app.P.saved = (await api(`projects/${n}/version`)).saved;
      savedNow();
      toast('Version saved.');
    } catch (e) {
      toast(e.message, true);
    }
  }
  // What is open is finished first; afterwards everything shows the video as it is now
  async function goBack(does) {
    const n = app.P.name;
    if (app.mode !== 'idle') app.stop();
    app.film.stop();
    await app.finishAll();
    await does(n);
    if (app.P?.name !== n) return;
    refresh(await api('projects/' + n));
    await app.film.open().catch(() => {});
    savedNow();
  }
  async function versions() {
    const { versions: l, changed } = await app.act('versions.list', { project: app.P.name }),
      d = el('dialog', 'versions'),
      ul = el('ul', 'versionlist'),
      when = v => moment(v.at);
    for (const v of l) {
      const li = el('li'),
        t = el('span', '', v.name || (v.auto ? 'Kept when leaving' : 'Version'));
      t.append(
        el('small', 'dim', when(v) + (v.current ? (changed ? ', changed since' : ', this is what you see') : '')),
      );
      li.append(t);
      if (!v.current || changed) {
        const b = el('button', '', 'Go back to this');
        b.onclick = async () => {
          b.disabled = true;
          try {
            await goBack(n => app.act('versions.restore', { project: n, version: v.id }));
            d.close();
            toast('This is the version from ' + when(v) + '. What was there before is in the list too.');
          } catch (e) {
            b.disabled = false;
            toast(e.message, true);
          }
        };
        li.append(b);
      }
      ul.append(li);
    }
    const m = el('menu'),
      x = el('button', '', 'Close'),
      n = el('button', 'primary', 'Save with a name');
    n.onclick = async () => {
      const name = await ask('', { title: 'Name of this version', input: 'Name', yes: 'Save' });
      if (name) {
        await keepVersion(name);
        d.close();
        versions();
      }
    };
    x.onclick = () => d.close();
    m.append(x, n);
    d.append(
      el('h2', '', 'Versions'),
      el(
        'p',
        'dim',
        'Script, scenes, timeline and choices as they were. Recordings, pictures and videos are never deleted by going back.',
      ),
      ul,
      m,
    );
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
  }
  return { goBack, keepVersion, savedNow, versions };
}
