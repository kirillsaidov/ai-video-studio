// Scheduled videos: what is planned, what is being made, and what waits for an answer.
import { el, ask, iconButton } from '/studio/ui.js';
import { optionForm } from '/studio/options.js';
import { repeatForm } from '/studio/repeat.js';
export function schedulePage({ $, api, post }) {
  const run1 = (a, x) => post('do/' + a, x);
  const box = $('schedule');
  let X = null,
    timer = 0,
    shown = '',
    form = null;
  const when = t => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
    STATE = {
      queued: 'Next in line',
      running: 'Working',
      waiting: 'Needs you',
      done: 'Ready',
      failed: 'Stopped by a problem',
      stopped: 'Stopped',
    };
  const btn = (t, f, cls) => {
      const b = el('button', cls, t);
      b.type = 'button';
      b.onclick = async () => {
        b.disabled = true;
        try {
          await f();
        } catch (e) {
          alertIn(b, e.message);
        } finally {
          b.disabled = false;
        }
      };
      return b;
    },
    alertIn = (b, m) => {
      const at = b.closest('section,form') || box;
      let p = at.querySelector('.bad');
      if (!p) {
        p = el('p', 'bad');
        p.setAttribute('role', 'alert');
        at.append(p);
      }
      p.textContent = m;
    },
    row = (...c) => {
      const d = el('div', 'row');
      d.append(...c);
      return d;
    };
  const act = (what, x) => async () => {
    X = await post('schedule/' + what, x);
    for (const t of box.querySelectorAll('.run textarea,.run input')) t.value = '';
    shown = '';
    draw();
  };
  function run(r) {
    const s = el('section', 'run ' + r.state),
      h = el('div', 'row');
    h.append(el('h3', '', r.title), el('span', 'state', STATE[r.state]), el('span', 'grow'));
    if (r.exists) {
      const a = el('a', 'button', r.state === 'done' ? 'Open and publish' : 'Open');
      a.href = '#/' + r.project;
      h.append(a);
    }
    if (['queued', 'running'].includes(r.state)) h.append(btn('Stop', act('stop', { id: r.id })));
    if (['stopped', 'failed'].includes(r.state)) h.append(btn('Continue', act('continue', { id: r.id })));
    if (['done', 'stopped', 'failed'].includes(r.state)) h.append(btn('Remove from list', act('forget', { id: r.id })));
    s.append(h);
    if (r.state !== 'done') {
      const o = el('ol', 'stages');
      r.stages.forEach((t, i) => {
        const l = el('li', i < r.stage ? 'done' : i === r.stage ? 'at' : '', t);
        if (i === r.stage) l.setAttribute('aria-current', 'step');
        o.append(l);
      });
      s.append(o);
    }
    if (r.question) {
      s.append(el('p', 'ask', r.question.text));
      if (r.question.need === 'recordings')
        s.append(row(btn('Continue', act('answer', { id: r.id, text: '' }), 'primary')));
      else if (r.question.need === 'limit') {
        const t = el('input'),
          a = el('a', 'button', 'Open Settings');
        a.href = '#settings';
        t.type = 'number';
        t.min = 0;
        t.step = 0.5;
        t.placeholder = 'New limit';
        t.setAttribute('aria-label', 'New limit in US dollars, or empty to try again');
        s.append(
          row(
            t,
            a,
            btn('Continue', () => act('answer', { id: r.id, text: t.value })(), 'primary'),
          ),
        );
      } else {
        const t = el('textarea');
        t.rows = 3;
        t.setAttribute('aria-label', 'Your answer');
        s.append(t, row(btn('Answer and continue', () => act('answer', { id: r.id, text: t.value })(), 'primary')));
      }
    }
    if (r.error) s.append(el('p', 'bad', r.error));
    const d = el('details'),
      last = r.log.at(-1);
    d.append(
      el(
        'summary',
        '',
        `${last && r.state === 'running' ? last.text.slice(0, 110) : 'What happened'}${r.spent ? `  ($${r.spent.toFixed(2)} spent)` : ''}`,
      ),
    );
    const l = el('ol', 'log');
    for (const x of r.log.slice().reverse())
      l.append(el('li', '', `${new Date(x.at).toLocaleTimeString([], { timeStyle: 'short' })}  ${x.text}`));
    d.append(l);
    d.open = opened.has(r.id);
    d.ontoggle = () => (d.open ? opened.add(r.id) : opened.delete(r.id));
    s.append(d);
    return s;
  }
  const opened = new Set();
  function order(i) {
    const f = el('form', 'order'),
      inp = (label, node, help, to = f) => {
        const l = el('label', 'field', label);
        l.append(node);
        if (help) l.append(el('small', 'dim', help));
        to.append(l);
        return node;
      },
      sel = (list, v) => {
        const s = el('select');
        for (const [a, b] of list) s.append(new Option(b, a));
        s.value = v ?? '';
        return s;
      },
      o = i || {};
    f.append(el('h2', '', i ? 'Change the order' : 'New order'));
    const title = inp('Title', el('input')),
      brief = inp(
        'What the video should be',
        el('textarea'),
        'Say what it is about, who it is for, how long, and what must be in it. Music too, if you have a wish. For a repeating order, describe the series.',
      );
    brief.rows = 6;
    title.required = brief.required = true;
    title.value = o.title || '';
    brief.value = o.brief || '';
    const sent = (o.footage || []).filter(x => /^upload:/.test(x)),
      kind = inp(
        'Made from',
        sel(
          [
            ['script', 'A script, with drawn scenes'],
            ['footage', 'Your footage folder'],
            ['files', 'Files you upload here'],
          ],
          o.kind === 'footage' ? (sent.length ? 'files' : 'footage') : 'script',
        ),
      ),
      foot = inp('Folder or files in your footage folder', el('textarea'), 'One per line.');
    foot.rows = 2;
    foot.value = (o.footage || []).filter(x => !/^upload:/.test(x)).join('\n');
    const nofolder = el(
      'p',
      'note',
      'No footage folder is set. Put FOOTAGE_DIR=/path/to/your/videos into the file .env and start the studio again, or upload the files here.',
    );
    f.append(nofolder);
    const up = el('input');
    up.type = 'file';
    up.multiple = true;
    up.accept = 'video/*,image/*,audio/*';
    inp('Videos, photos and sounds', up);
    const have = el('ul', 'sent'),
      state = el('p', 'dim');
    f.append(have, state);
    let sending = 0;
    const listed = () =>
      have.replaceChildren(
        ...sent.map((x, k) => {
          const l = el('li', '', x.split('/').pop());
          l.append(
            iconButton('close', 'Remove ' + x.split('/').pop(), () => {
              sent.splice(k, 1);
              listed();
            }),
          );
          return l;
        }),
      );
    listed();
    up.onchange = async () => {
      const l = [...up.files];
      sending++;
      try {
        for (const x of l) {
          state.textContent = `Uploading ${x.name}.`;
          sent.push((await api('schedule/files?name=' + encodeURIComponent(x.name), { method: 'POST', body: x })).file);
          listed();
        }
        state.textContent = '';
      } catch (e) {
        state.textContent = e.message;
      } finally {
        sending--;
        up.value = '';
      }
    };
    const opts = optionForm({
      api,
      form: X.options,
      styles: X.styles,
      values: {
        ...o.options,
        ...Object.fromEntries(['voice', 'format', 'repo'].filter(k => o[k] !== undefined).map(k => [k, o[k]])),
      },
      kind: kind.value === 'script' ? 'script' : 'footage',
      prefix: 's',
    });
    f.append(opts.node);
    const v = opts.field('voice');
    const ai = inp(
      'Assistant',
      sel(
        [
          ['', 'As in Settings'],
          ['claude', 'Claude Code'],
          ['opencode', 'OpenCode'],
        ],
        o.assistant || '',
      ),
    );
    f.append(
      el(
        'p',
        'dim',
        X.limit.length
          ? 'Spending is limited in Settings.'
          : 'No spending limit is set in Settings, so nothing paid is used.',
      ),
    );
    const w0 = o.when || { type: 'now' },
      type = inp(
        'When',
        sel(
          [
            ['now', 'Now'],
            ['once', 'Once, at'],
            ['again', 'Again and again'],
          ],
          ['now', 'once'].includes(w0.type) ? w0.type : 'again',
        ),
      ),
      at = el('input'),
      rule = repeatForm({ act: run1, when: ['now', 'once'].includes(w0.type) ? null : w0 });
    at.setAttribute('aria-label', 'Date and time');
    type.id = 'when';
    if (i) type.querySelector('[value=now]').remove();
    const local = t => {
      const d = new Date(t);
      return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    };
    at.type = 'datetime-local';
    if (w0.at) at.value = local(w0.at);
    const w = row(at);
    f.append(w, rule.node);
    const fit = () => {
      const k = kind.value,
        film = k !== 'script';
      foot.closest('.field').hidden = k !== 'footage' || !X.footage;
      nofolder.hidden = k !== 'footage' || X.footage;
      up.closest('.field').hidden = have.hidden = state.hidden = k !== 'files';
      opts.kind(film ? 'footage' : 'script');
      w.hidden = at.hidden = type.value !== 'once';
      rule.node.hidden = type.value !== 'again';
    };
    kind.onchange = type.onchange = fit;
    fit();
    f.append(
      row(
        btn('Cancel', () => {
          form = null;
          shown = '';
          draw();
        }),
        btn(
          i ? 'Save' : 'Add',
          async () => {
            if (!f.reportValidity()) return;
            if (sending) throw Error('Wait until the files are uploaded.');
            if (kind.value === 'files' && !sent.length) throw Error('Choose the files for the video.');
            if (type.value === 'once' && !at.value) throw Error('Choose the date and time.');
            const order = {
              title: title.value,
              brief: brief.value,
              kind: kind.value === 'script' ? 'script' : 'footage',
              footage:
                kind.value === 'files'
                  ? sent
                  : kind.value === 'footage'
                    ? foot.value
                        .split('\n')
                        .map(x => x.trim())
                        .filter(Boolean)
                    : [],
              options: opts.values({ empty: !!i }),
              assistant: ai.value,
              when:
                type.value === 'again'
                  ? rule.value()
                  : { type: type.value, ...(type.value === 'once' ? { at: new Date(at.value).toISOString() } : {}) },
            };
            X = await post(i ? 'schedule/edit' : 'schedule/add', i ? { id: i.id, order } : order);
            form = null;
            shown = '';
            draw();
          },
          'primary',
        ),
      ),
    );
    return f;
  }
  function draw() {
    const sig = JSON.stringify([X.on, X.ready, X.items, X.runs.map(r => ({ ...r, active: 0 }))]);
    if (form || sig === shown || [...box.querySelectorAll('.run textarea,.run input')].some(t => t.value)) return;
    shown = sig;
    const h = el('header', 'homehead');
    h.append(el('h1', '', 'Scheduled videos'), el('span', 'grow'));
    const w = el('div', 'sched'),
      open = i => {
        form?.remove();
        form = order(i);
        w.prepend(form);
        form.querySelector('input').focus();
        form.scrollIntoView({ block: 'nearest' });
      };
    if (X.on)
      h.append(
        btn(
          'New order',
          () => {
            if (!form) open();
          },
          'primary',
        ),
      );
    if (!X.may) {
      w.append(el('section', 'allow', 'The admin has not allowed scheduled videos for you.'));
    } else if (!X.on) {
      const s = el('section', 'allow');
      s.append(
        el('h3', '', 'Allow an AI to work alone?'),
        el(
          'p',
          '',
          `It plans, writes and builds the video, and the studio checks every stage. It may read your repositories and footage, write only inside its own video, and run the studio's commands. Everything else is refused.`,
        ),
        el(
          'p',
          '',
          X.docker
            ? 'The studio runs in Docker, so programs it writes for a video run in the container.'
            : 'One thing to know: for programming videos the studio compiles and runs the code that the AI wrote, with your user account. If you want that kept apart from your computer, run the studio in Docker instead.',
        ),
        row(
          btn(
            'Allow scheduled videos',
            async () => {
              await post('settings', { name: 'schedule.on', value: true });
              X = await api('schedule');
              draw();
            },
            'primary',
          ),
        ),
      );
      w.append(s);
    } else if (X.ready) {
      const p = el('section', 'allow'),
        a = el('a', 'button', 'Open Settings');
      a.href = '#settings';
      p.append(el('p', 'note', X.ready), row(a));
      w.append(p);
    }
    const now = X.runs.filter(r => r.state !== 'done'),
      done = X.runs.filter(r => r.state === 'done'),
      part = (t, x) => {
        if (x.length) w.append(el('h2', '', t), ...x);
      };
    part('In progress', now.sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting')).map(run));
    part(
      'Planned',
      X.items.map(i => {
        const s = el('section', 'run'),
          h = el('div', 'row');
        h.append(
          el('h3', '', i.title),
          el('span', 'dim', `Next: ${when(i.next)}`),
          el('span', 'grow'),
          btn('Start now', act('run', { id: i.id })),
          btn('Edit', () => open(i)),
          btn('Remove', async () => {
            if (await ask(`"${i.title}" is taken off the plan.`, { yes: 'Remove', danger: true }))
              await act('remove', { id: i.id })();
          }),
        );
        s.append(h);
        if (!['now', 'once'].includes(i.when.type))
          s.append(el('p', 'dim', i.words + (i.made ? `. ${i.made} made so far` : '')));
        return s;
      }),
    );
    part('Ready', done.map(run));
    if (X.on && !X.runs.length && !X.items.length)
      w.append(
        el(
          'p',
          'dim',
          'Nothing is planned. An order can be made once, or again and again, for example every weekday at nine. The studio has to be running at that time; if it was closed, the video starts when you open it again. You can also ask the assistant to plan one.',
        ),
      );
    box.replaceChildren(h, w);
  }
  async function poll() {
    clearTimeout(timer);
    if (box.hidden) return;
    try {
      X = await api('schedule');
      draw();
    } catch {}
    timer = setTimeout(poll, 2000);
  }
  return {
    async open() {
      if (
        form?.isConnected &&
        [...form.querySelectorAll('input:not([type]),textarea')].some(
          x => x.value.trim() && x.value !== x.defaultValue && x.closest('.field'),
        )
      )
        return poll();
      form = null;
      shown = '';
      await poll();
    },
    async hint(at) {
      const x = await api('schedule').catch(() => null),
        n = x?.runs.filter(r => r.state === 'waiting').length || 0,
        w = x?.runs.find(r => r.state === 'running');
      at.hidden = !n && !w;
      if (at.hidden) return;
      const a = el('a', 'button', 'Open');
      a.href = '#schedule';
      at.replaceChildren(
        el(
          'p',
          n ? 'note' : 'dim',
          n ? `${n === 1 ? 'A scheduled video needs' : n + ' scheduled videos need'} you.` : `Being made: ${w.title}`,
        ),
        a,
      );
    },
  };
}
