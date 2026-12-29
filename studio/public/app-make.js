// Making the video: the choices for one file, progress, and watching the result
import { optionForm } from '/studio/options.js';
import { el } from '/studio/ui.js';
export function making(app) {
  const { api, live, $, refresh, filmButtons, show, busyHere, act } = app;

  // ---------- make the video
  let jobTimer = 0;
  async function pollJob() {
    clearTimeout(jobTimer);
    try {
      const old = app.job;
      app.job = await api('job' + (app.P ? '?project=' + encodeURIComponent(app.P.name) : ''));
      const fresh =
        app.job &&
        !live(app.job) &&
        (old ? (old.id === app.job.id && live(old)) || old.id !== app.job.id : app.started);
      app.started = false;
      const j = $('job'),
        mine = app.job && app.job.project === app.P?.name;
      $('stopjob').hidden = !live(app.job);
      j.className = app.job?.state === 'failed' && mine ? 'bad' : '';
      j.textContent = !app.job
        ? ''
        : live(app.job)
          ? `${mine ? '' : (app.job.project || 'Studio') + ': '}${app.job.text}${app.job.state === 'running' ? ` ${Math.round(app.job.p * 100)}%` : ''}`
          : mine && app.job.state === 'failed'
            ? app.job.error
            : mine && app.job.state === 'stopped'
              ? 'Canceled.'
              : '';
      if (app.P && fresh) {
        if (mine && app.mode === 'idle') refresh(await api('projects/' + app.P.name));
        else isFilm() ? filmButtons() : show();
        if (mine) app.ui.done(app.job);
        if (mine && app.job.state === 'done' && app.job.cmd === 'final' && app.mode === 'idle') watch();
      }
      if (app.P && live(app.job)) {
        $('make').disabled = busyHere() || $('make').disabled;
        jobTimer = setTimeout(pollJob, 700);
      }
    } catch {
      jobTimer = setTimeout(pollJob, 2000);
    }
  }
  const isFilm = () => app.P?.kind === 'footage';
  $('stopjob').onclick = async () => {
    await api('job' + (app.job?.id ? '?id=' + app.job.id : ''), { method: 'DELETE' });
    pollJob();
  };
  // Size and quality start with the values of the project; others are for this one file
  let xopts = null;
  const LOOKS = ['size', 'fps', 'quality', 'codec'];
  $('make').onclick = async () => {
    if (app.mode === 'play') app.stop();
    app.film.stop();
    $('xerr').textContent = '';
    $('xabout').textContent = '';
    $('exportbox').showModal();
    try {
      const o = await act('options.list');
      xopts = optionForm({
        api,
        form: o.options.filter(x => LOOKS.includes(x.name)).map(x => ({ ...x, more: false, help: '' })),
        styles: [],
        values: app.P.options,
        prefix: 'x',
        onchange: about,
      });
      $('xform').replaceChildren(xopts.node);
      about();
    } catch (e) {
      $('xerr').textContent = e.message;
    }
  };
  let abouts = 0;
  async function about() {
    const mine = ++abouts;
    try {
      const x = await act('video.estimate', { project: app.P.name, ...xopts.values() });
      if (mine !== abouts) return;
      const mb = x.bytes / 1e6;
      $('xabout').textContent =
        `${x.main ? 'These are the values of this project.' : `Made beside the project's own video, as ${x.file}.`} About ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : Math.max(1, Math.round(mb)) + ' MB'}.${x.smaller?.length ? ` Smaller than this size, so not sharper: ${x.smaller.slice(0, 4).join(', ')}.` : ''}`;
      $('xgo').disabled = false;
    } catch (e) {
      if (mine === abouts) $('xabout').textContent = e.message;
    }
  }
  $('xcancel').onclick = () => $('exportbox').close();
  $('xgo').onclick = async () => {
    $('xgo').disabled = true;
    try {
      await act('video.make', { project: app.P.name, ...xopts?.values() });
      $('exportbox').close();
      app.started = true;
      pollJob();
    } catch (e) {
      $('xerr').textContent = e.message;
    } finally {
      $('xgo').disabled = false;
    }
  };
  function watch() {
    const v = $('player').querySelector('video'),
      films = app.P.output.filter(f => /\.mp4$/.test(f)),
      play = x => {
        v.src = `/videos/${app.P.name}/output/${x}?${app.P.finalAt}`;
      };
    const f = $('files'),
      ul = el('ul');
    play(films.includes('final.mp4') ? 'final.mp4' : films[0]);
    for (const x of app.P.output) {
      const li = el('li'),
        a = el('a', '', 'Download');
      a.href = `/videos/${app.P.name}/output/${x}`;
      a.download = x === 'final.mp4' ? app.P.file + '.mp4' : x.startsWith('final') ? app.P.file + x.slice(5) : x;
      li.append(el('span', 'grow', x));
      if (films.length > 1 && films.includes(x)) {
        const b = el('button', 'path', 'Play');
        b.onclick = () => {
          play(x);
          v.play().catch(() => {});
        };
        li.append(b);
      }
      li.append(a);
      ul.append(li);
    }
    f.replaceChildren(app.lib.pathLink(app.P.host + '/output', app.P.path + '/output'), ul);
    if (!$('player').open) $('player').showModal();
  }
  $('watch').onclick = () => {
    if (app.mode === 'play') app.stop();
    app.film.stop();
    watch();
  };
  $('closeplayer').onclick = () => $('player').close();
  $('player').onclose = () => $('player').querySelector('video').pause();
  return { isFilm, pollJob, watch };
}
