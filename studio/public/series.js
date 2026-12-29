// Series on the Jobs page: the plan that waits for the user, the videos one after another, and what does not fit together
import { recent } from '/engine/dates.mjs';
import { ask, el, icon, iconButton, make } from '/studio/ui.js';
const STATE = {
  planned: 'Planned',
  waiting: 'Next in line',
  working: 'Working',
  failed: 'Stopped by a problem',
  stopped: 'Stopped',
  ready: 'Ready',
  'to record': 'To record',
  'needs you': 'Needs you',
  'left out': 'Left out',
  removed: 'Deleted',
};
// btn, row, question and record come from the Jobs page; does(action, values) runs an action and draws again
export function seriesCards({ btn, row, question, record, does, correct, log }) {
  const editors = new Map(), // series -> the plan as it is being changed
    open = new Set(); // videos whose description is shown
  const link = (name, project) => {
    const a = el('a', '', name);
    a.href = '#/' + project;
    return a;
  };
  function editor(s) {
    const old = editors.get(s.id);
    if (old?.changed) return old;
    const root = el('div', 'plan'),
      list = el('ol', 'videos'),
      me = { root, changed: false, value: () => null };
    const grow = t => (t.rows = Math.min(8, Math.max(2, Math.ceil(t.value.length / 80)))),
      touch = () => {
        me.changed = true;
        save.disabled = false;
      };
    const thread = el('textarea');
    thread.value = s.thread || '';
    grow(thread);
    thread.oninput = touch;
    const tl = el('label', 'field', 'The thread through the series');
    tl.append(thread);
    const kept = s.videos.filter(v => v.run),
      rows = [];
    const number = () => {
      rows.forEach((r, i) => {
        r.n.textContent = String(s.before.length + kept.length + i + 1);
        r.up.disabled = !i;
        r.down.disabled = i === rows.length - 1;
      });
      list.replaceChildren(...rows.map(r => r.li));
    };
    function video(v) {
      const li = el('li'),
        n = el('b', 'n'),
        t = make('input', 'title', { value: v.title || '', required: true, maxLength: 90 }),
        c = make('textarea', '', { value: v.covers || '', required: true }),
        more = el('details'),
        r = { li, n };
      t.setAttribute('aria-label', 'Title');
      t.placeholder = 'Title';
      c.setAttribute('aria-label', 'What it covers');
      c.placeholder = 'What it covers';
      grow(c);
      more.append(el('summary', '', 'What it needs and leaves'));
      const extra = [
        ['needs', 'Needs from earlier videos'],
        ['leaves', 'Leaves for later videos'],
      ].map(([k, label]) => {
        const l = el('label', 'field', label),
          x = make('textarea', '', { value: v[k] || '', rows: 2 });
        x.oninput = touch;
        l.append(x);
        more.append(l);
        return [k, x];
      });
      t.oninput = c.oninput = touch;
      const move = by => () => {
        const i = rows.indexOf(r);
        rows.splice(i, 1);
        rows.splice(i + by, 0, r);
        touch();
        number();
        const b = by < 0 ? r.up : r.down;
        (b.disabled ? (by < 0 ? r.down : r.up) : b).focus();
      };
      r.up = iconButton('up', 'Earlier', move(-1));
      r.down = iconButton('down', 'Later', move(1));
      const off = iconButton('close', 'Take out of the plan', () => {
        rows.splice(rows.indexOf(r), 1);
        touch();
        number();
      });
      for (const b of [r.up, r.down, off]) b.type = 'button';
      r.value = () => ({
        ...(v.id ? { id: v.id } : {}),
        title: t.value,
        covers: c.value,
        ...Object.fromEntries(extra.map(([k, x]) => [k, x.value])),
      });
      r.title = t;
      const h = el('div', 'row');
      h.append(n, t, r.up, r.down, off);
      li.append(h);
      if (v.changed) li.append(el('p', 'dim', 'The AI changed this: ' + v.changed));
      if (v.advice) li.append(el('p', 'dim', 'The AI suggests a change: ' + v.advice));
      li.append(c, more);
      return r;
    }
    for (const v of s.videos) if (!v.run) rows.push(video(v));
    const store = () =>
      does('series.plan', {
        id: s.id,
        thread: thread.value,
        videos: [...kept.map(v => ({ id: v.id })), ...rows.map(r => r.value())],
      });
    const done = () => editors.delete(s.id);
    const save = btn('Save plan', async () => {
      await store();
      done();
    });
    save.disabled = true;
    const plus = btn('Add a video', () => {
      const r = video({});
      rows.push(r);
      touch();
      number();
      r.title.focus();
    });
    root.append(tl, list, row(plus, save));
    if (s.phase === 'review') {
      const wish = el('textarea', 'answer');
      wish.rows = 2;
      wish.placeholder = 'For example: start slower, and leave out the history';
      const wl = el('label', 'field', 'Or say what should be different, and the AI writes another plan');
      wl.append(wish);
      root.append(
        wl,
        row(
          btn('Write another plan', async () => {
            if (!wish.value.trim()) throw Error('Write what should be different.');
            const text = wish.value;
            await does('series.plan', { id: s.id, wish: text }, () => {
              wish.value = '';
              done();
            });
          }),
          el('span', 'grow'),
          btn(
            `Start making ${rows.length === 1 ? 'the video' : 'the videos'}`,
            async () => {
              if (me.changed) await store();
              done();
              await does('series.start', { id: s.id });
            },
            'primary',
          ),
        ),
      );
    } else
      root.append(
        row(
          btn('Close', () => {
            done();
            return does();
          }),
        ),
      );
    number();
    editors.set(s.id, me);
    return me;
  }
  function videos(s) {
    const l = el('ol', 'videos');
    for (const [i, v] of s.videos.entries()) {
      const li = el('li', 'is-' + v.state.replace(' ', '-')),
        h = el('div', 'row'),
        d = el('details');
      const name = v.project ? link(v.name, v.project) : el('span', 'name', v.title);
      const how = v.stage
        ? `${STATE[v.state]}: ${v.stage}${v.attempt ? `, attempt ${v.attempt}` : ''} (${v.step} of ${v.steps})`
        : STATE[v.state];
      h.append(el('b', 'n', String(s.before.length + i + 1)), name, el('span', 'state', how), el('span', 'grow'));
      if (v.state === 'to record') h.append(record({ id: v.run }));
      li.append(h);
      if (v.changed && v.state === 'planned') li.append(el('p', 'dim', 'The AI changed the plan: ' + v.changed));
      if (v.advice && v.state === 'planned') li.append(el('p', 'dim', 'The AI suggests a change: ' + v.advice));
      d.append(el('summary', '', 'What it covers'), el('p', 'covers', v.covers));
      if (v.needs) d.append(el('p', 'dim', 'Needs from earlier videos: ' + v.needs));
      if (v.leaves) d.append(el('p', 'dim', 'Leaves for later videos: ' + v.leaves));
      d.open = open.has(v.id);
      d.ontoggle = () => (d.open ? open.add(v.id) : open.delete(v.id));
      li.append(d);
      l.append(li);
    }
    return l;
  }
  function more(s) {
    return new Promise(ok => {
      const d = el('dialog'),
        f = el('form'),
        n = make('input', '', { type: 'number', min: 1, max: 50, value: '1', required: true }),
        t = make('textarea', '', { rows: 4 }),
        nl = el('label', 'field', 'How many more videos'),
        tl = el('label', 'field', 'What they should be about'),
        m = el('menu'),
        h = el('h2', '', `More videos for "${s.title}"`);
      h.id = 'moretitle';
      d.setAttribute('aria-labelledby', h.id);
      nl.append(n);
      tl.append(
        t,
        el('small', 'dim', 'Leave it empty, and the AI goes on where the series ends. The plan waits for you again.'),
      );
      const no = make('button', '', { type: 'button', textContent: 'Cancel' });
      no.onclick = () => d.close();
      m.append(no, make('button', 'primary', { textContent: 'Plan them' }));
      f.onsubmit = e => {
        e.preventDefault();
        d.returnValue = 'yes';
        d.close('yes');
      };
      f.append(h, nl, tl, m);
      d.append(f);
      d.onclose = () => {
        d.remove();
        ok(d.returnValue === 'yes' ? { count: +n.value, brief: t.value.trim() } : null);
      };
      document.body.append(d);
      d.showModal();
    });
  }
  function card(s) {
    const c = el('section', `run series is-${s.group} phase-${s.phase}`),
      h = el('div', 'row');
    c.dataset.id = s.id;
    const folder = el('a', 'folder');
    folder.append(icon('folder'), s.folder);
    folder.href = '#in/' + encodeURIComponent(s.folder);
    h.append(el('h3', '', s.title), folder, el('span', 'grow'));
    const editing = editors.has(s.id) || s.phase === 'review';
    if (['work', 'final', 'done'].includes(s.phase)) {
      if (s.videos.some(v => !v.run) && !editing) h.append(btn('Change plan', () => (editor(s), does())));
      h.append(
        btn('Add videos', async () => {
          const x = await more(s);
          if (x) await does('series.extend', { id: s.id, ...x });
        }),
      );
    }
    if (
      s.phase === 'stopped' ||
      s.questions.some(q => q.state === 'failed') ||
      s.videos.some(v => v.state === 'stopped')
    )
      h.append(btn('Continue', () => does('series.continue', { id: s.id }), 'primary'));
    if (s.now || !['done', 'stopped', 'review'].includes(s.phase))
      h.append(btn('Stop', () => does('series.stop', { id: s.id })));
    if (!s.now && ['done', 'stopped', 'review'].includes(s.phase))
      h.append(
        btn('Remove', async () => {
          if (
            await ask(`"${s.title}" is taken off this page. Its videos and their folder stay.`, {
              yes: 'Remove',
              danger: true,
            })
          )
            await does('series.forget', { id: s.id });
        }),
      );
    c.append(h);
    const st = el('p', 'status');
    st.append(el('b', '', s.status));
    if (s.videos.length)
      st.append(
        el(
          'span',
          'dim',
          `${s.ready} of ${s.total} ready${s.rule ? `. ${s.rule}` : ''}${s.spent ? `. $${s.spent.toFixed(2)} spent` : ''}`,
        ),
      );
    c.append(st);
    if (s.videos.length) {
      const m = el('div', 'meterbar'),
        i = el('i');
      i.style.width = `${(100 * (s.ready + s.record)) / Math.max(1, s.total)}%`;
      m.append(i);
      c.append(m);
    }
    if (s.gone) {
      const f = make('input', 'answer', { value: s.folder });
      f.setAttribute('aria-label', 'Folder');
      c.append(
        el('p', 'ask', `The folder "${s.folder}" was removed. In which folder should the series go on?`),
        row(
          f,
          btn('Continue', () => does('series.folder', { id: s.id, folder: f.value }, () => (f.value = '')), 'primary'),
        ),
      );
    }
    for (const q of s.questions) {
      const w = el('div', 'asks');
      if (s.questions.length > 1 || q.video) w.append(el('b', '', q.title));
      if (q.state === 'failed') w.append(el('p', 'bad', q.text));
      else w.append(...question({ id: q.id, question: { text: q.text, need: q.need } }));
      if (s.phase !== 'plan')
        w.append(
          row(
            btn(q.video ? 'Leave this video out' : 'Go on without it', async () => {
              if (
                !q.video ||
                (await ask(
                  `"${q.title}" is not finished, and the series goes on without it. What is made of it stays.`,
                  {
                    yes: 'Leave out',
                  },
                ))
              )
                await does('series.skip', { id: s.id, run: q.id });
            }),
          ),
        );
      c.append(w);
    }
    if (s.report && s.phase === 'done') c.append(el('p', 'report', s.report));
    if (s.notes.length) {
      const l = el('ul', 'notes');
      for (const n of s.notes) {
        const li = el('li');
        li.append(link(n.name, n.project), el('p', '', n.problem), el('p', 'dim', n.change));
        li.append(
          row(
            btn('Correct with AI', () =>
              correct(
                n.project,
                `This does not fit the other videos of the series: ${n.problem}\nChange it like this: ${n.change}`,
              ),
            ),
            btn('Done', () => does('series.settle', { id: s.id, note: n.id })),
          ),
        );
        l.append(li);
      }
      c.append(el('h4', '', 'Suggestions for videos you recorded or made yourself'), l);
    }
    if (s.thread && !editing) c.append(el('p', 'thread', s.thread));
    if (editing && s.videos.length) {
      const begun = { ...s, videos: s.videos.filter(v => v.run) };
      if (begun.videos.length) c.append(videos(begun));
      c.append(editor(s).root);
    } else if (s.videos.length) c.append(videos(s));
    c.append(log(s.id, s.log, s.now?.say || 'What happened'));
    return c;
  }
  return {
    card,
    busy: () => [...editors.values()].some(e => e.changed && e.root.isConnected),
    // The plan of a series that is not being changed is drawn from what is saved
    fresh() {
      for (const [id, e] of editors) if (!e.changed && !e.root.isConnected) editors.delete(id);
    },
    forget: l => {
      for (const id of editors.keys()) if (!l.some(s => s.id === id)) editors.delete(id);
    },
  };
}
