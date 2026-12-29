// Jobs: videos and series that the AI makes alone. What is planned, what is being made, and what waits for an answer.
import { isoTime, moment, recent } from '/engine/dates.mjs';
import { el, ask, icon, iconButton } from '/studio/ui.js';
import { optionForm } from '/studio/options.js';
import { repeatForm } from '/studio/repeat.js';
import { seriesCards } from '/studio/series.js';
import { cover, jobRow, worker } from '/studio/job-row.js';
import { infoButton, jobInfo, workerFields } from '/studio/job-info.js';
export function jobsPage({ $, api, post, correct, chat }) {
  const run1 = (a, x) => post('do/' + a, x);
  const box = $('jobs');
  // The work on a video stands in its chat, so the way to it opens the chat too
  box.addEventListener('click', e => {
    const a = e.target.closest('[data-chat] a[href^="#/"]');
    if (a) chat(decodeURIComponent(a.getAttribute('href').slice(2)));
  });
  let X = null,
    timer = 0,
    shown = '',
    form = null;
  const when = t => moment(t),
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
    for (const t of box.querySelectorAll('.answer')) t.value = '';
    shown = '';
    draw();
  };
  // What is being written is not taken away by what happens meanwhile
  const typing = asked =>
    [...box.querySelectorAll('.answer')].some(t => t.value.trim()) ||
    (!asked && document.activeElement?.matches('input,textarea') && !!document.activeElement.closest('.plan'));
  const record = r => btn('It is recorded', act('answer', { id: r.id, text: '' }));
  // What the AI asked, and the place for the answer
  function question(r) {
    const s = [el('p', 'ask', r.question.text)];
    if (r.question.need === 'recordings')
      s.push(row(btn('Continue', act('answer', { id: r.id, text: '' }), 'primary')));
    else if (r.question.need === 'chat') {
      const a = el('a', 'button primary', 'Open the chat'),
        d = el('span', 'row');
      a.href = '#/' + r.project;
      d.dataset.chat = '';
      d.append(a);
      s.push(row(d, btn('Continue the job now', act('answer', { id: r.id, text: '' }))));
    } else if (r.question.need === 'limit') {
      const t = el('input', 'answer'),
        a = el('a', 'button', 'Open Settings');
      a.href = '#settings';
      t.type = 'number';
      t.min = 0;
      t.step = 0.5;
      t.placeholder = 'New limit';
      t.setAttribute('aria-label', 'New limit in US dollars, or empty to try again');
      s.push(
        row(
          t,
          a,
          btn('Continue', () => act('answer', { id: r.id, text: t.value })(), 'primary'),
        ),
      );
    } else {
      const t = el('textarea', 'answer');
      t.rows = 3;
      t.setAttribute('aria-label', 'Your answer');
      s.push(t, row(btn('Answer and continue', () => act('answer', { id: r.id, text: t.value })(), 'primary')));
    }
    return s;
  }
  // What happened, the newest first
  function log(l) {
    const d = el('div'),
      o = el('ol', 'log');
    for (const x of l.slice().reverse()) o.append(el('li', '', `${recent(x.at)}  ${x.text}`));
    d.append(el('h4', '', 'What happened'), o);
    return l.length ? d : null;
  }
  const again = async () => {
    X = await api('schedule');
    shown = '';
    draw(true);
  };
  const series = seriesCards({
    btn,
    row,
    question,
    record,
    info: s => info(s, 'series'),
    correct,
    log,
    async does(a, x, then) {
      if (a) await run1(a, x);
      then?.();
      await again();
    },
  });
  const repeats = i => !['now', 'once'].includes(i.when.type);
  // kind: planned, run or series
  const info = (x, kind) =>
    infoButton(x.title, () =>
      jobInfo({
        x: { ...x },
        kind,
        X,
        act: run1,
        changed: again,
        like: () =>
          show(order(null, kind === 'series' ? 'series' : kind === 'planned' && repeats(x) ? 'again' : 'one', x)),
      }),
    );
  const money = x => (x ? `$${x.toFixed(2)} spent` : '');
  function run(r) {
    const step = r.stages[r.stage] || '',
      last = r.log.at(-1)?.text || '',
      record = r.question?.need === 'recordings',
      open = t => {
        const a = el('a', 'button', t);
        a.href = '#/' + r.project;
        return a;
      },
      continues = btn('Continue', act('continue', { id: r.id }), 'primary');
    return jobRow({
      id: r.id,
      chat: r.state !== 'done' && !record,
      cls: r.state,
      picture: cover(r.exists && r, r.kind === 'footage' ? 'video' : 'text'),
      name: r.name || r.title,
      href: r.exists && '#/' + r.project,
      kind: r.repeats ? 'Repeating' : 'One video',
      status:
        r.state === 'running'
          ? r.paused
            ? `${r.paused.why} It goes on by itself at ${recent(r.paused.until)}.`
            : r.talks
              ? 'Answers your message in the chat'
              : `Working: ${step}, step ${r.stage + 1} of ${r.stages.length}${r.tries > 1 ? `, attempt ${r.tries}` : ''}`
          : record
            ? 'Waits for your recordings'
            : r.question?.need === 'chat'
              ? 'Waits for you in the chat'
              : STATE[r.state],
      part: r.state === 'done' ? undefined : r.stage / r.stages.length,
      facts: [
        r.state !== 'done' || r.assistant ? worker(r.uses) : '',
        money(r.spent),
        r.state === 'done' && r.finished ? `Finished ${recent(r.finished)}` : '',
      ],
      say: r.state === 'running' && !r.paused && last !== step ? last : '',
      info: info(r, 'run'),
      main: ['queued', 'running'].includes(r.state)
        ? btn('Stop', act('stop', { id: r.id }))
        : ['stopped', 'failed'].includes(r.state)
          ? continues
          : r.exists && open(r.state === 'done' ? 'Open and publish' : 'Open'),
      needs: [...(r.question ? question(r) : []), ...(r.error ? [el('p', 'bad', r.error)] : [])],
      more() {
        const o = el('ol', 'stages'),
          b = row();
        r.stages.forEach((t, i) => {
          const l = el('li', i < r.stage ? 'done' : i === r.stage ? 'at' : '', t);
          if (i === r.stage) l.setAttribute('aria-current', 'step');
          o.append(l);
        });
        if (r.exists && !['done', 'waiting'].includes(r.state)) b.append(open('Open'));
        if (['done', 'stopped', 'failed'].includes(r.state))
          b.append(btn('Remove from list', act('forget', { id: r.id })));
        return [
          r.name && r.name !== r.title && el('p', 'dim', `Ordered as "${r.title}"`),
          b.childNodes.length && b,
          r.state !== 'done' && o,
          log(r.log),
        ];
      },
    });
  }
  const planned = i =>
    jobRow({
      id: i.id,
      cls: 'planned',
      picture: cover(null, repeats(i) ? 'calendar' : 'video'),
      name: i.title,
      kind: repeats(i) ? 'Repeating' : 'One video',
      status: `Next: ${when(i.next)}`,
      facts: [repeats(i) && i.words, i.made && `${i.made} made so far`, worker(i.uses)],
      info: info(i, 'planned'),
      main: btn('Start now', act('run', { id: i.id })),
      more: () => [
        row(
          btn('Edit', () => show(order(i))),
          btn('Remove', async () => {
            if (await ask(`"${i.title}" is taken off the plan.`, { yes: 'Remove', danger: true }))
              await act('remove', { id: i.id })();
          }),
        ),
      ],
    });
  // What is to be made: one video, one again and again, or several that build on each other
  const KINDS = [
    ['one', 'video', 'One video', 'Now, or at a time you choose.'],
    ['again', 'calendar', 'Repeating videos', 'By a rule, for example every Monday. Each one stands alone.'],
    [
      'series',
      'folder',
      'Series',
      'Several videos that build on each other, in one folder. You approve the plan first.',
    ],
  ];
  function pick() {
    const f = el('section', 'order kinds'),
      l = el('div', 'kindlist');
    f.append(el('h2', '', 'What should be made?'), l);
    for (const [k, i, name, about] of KINDS) {
      const b = el('button', 'kind');
      b.type = 'button';
      b.dataset.kind = k;
      b.append(icon(i), el('b', '', name), el('span', 'dim', about));
      b.onclick = () => show(order(null, k));
      l.append(b);
    }
    f.append(row(btn('Cancel', close)));
    return f;
  }
  const close = () => {
      form = null;
      shown = '';
      draw();
    },
    show = f => {
      if (form?.isConnected) form.replaceWith(f);
      else box.querySelector('.sched').prepend(f);
      form = f;
      f.querySelector('input,button').focus();
      f.scrollIntoView({ block: 'nearest' });
    };
  // i: the job that is changed; like: a job whose instructions and choices a new one starts with
  function order(i, job, like) {
    const many = job === 'series';
    job ||= ['now', 'once'].includes(i.when.type) ? 'one' : 'again';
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
      o = i || like || {};
    f.append(el('h2', '', i ? 'Change the job' : KINDS.find(k => k[0] === job)[2]));
    const title = inp('Title', el('input')),
      brief = inp(
        many ? 'What the series is about' : job === 'again' ? 'What the videos should be' : 'What the video should be',
        el('textarea'),
        many
          ? 'Say who it is for, what the viewer can do at the end, how long each video is, and what must be in it.'
          : 'Say what it is about, who it is for, how long, and what must be in it. Music too, if you have a wish.',
      );
    // A series goes into a folder: one that is there is continued
    let folder, fresh, number, was;
    if (many) {
      folder = inp('Folder', sel([['', 'New folder'], ...X.folders.map(n => ['=' + n, n])], ''));
      folder.id = 'sfolder';
      fresh = inp('Name of the new folder', el('input'), 'Empty: the title of the series.');
      fresh.maxLength = 60;
      was = el('p', 'dim');
      was.hidden = true;
      f.append(was);
      number = inp('How many videos to make now', el('input'), 'You can add more later.');
      Object.assign(number, {
        type: 'number',
        min: 1,
        max: 50,
        step: 1,
        value: String(like ? like.videos.length || like.count : 5),
        required: true,
      });
    }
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
    const options = (values, kind) =>
      optionForm({
        api,
        form: X.options,
        styles: X.styles,
        values,
        kind,
        prefix: 's',
      });
    let opts = options(
      {
        ...o.options,
        ...Object.fromEntries(['voice', 'format', 'repo'].filter(k => o[k] !== undefined).map(k => [k, o[k]])),
      },
      kind.value === 'script' ? 'script' : 'footage',
    );
    f.append(opts.node);
    const ai = workerFields({
      assistants: X.assistants,
      act: run1,
      values: {
        review: !!o.review,
        ...(i || like ? { assistant: o.assistant, model: o.model, mode: o.uses.mode } : {}),
      },
    });
    f.append(
      ai.node,
      el(
        'p',
        'dim',
        X.limit.length
          ? 'Spending is limited in Settings.'
          : 'No spending limit is set in Settings, so nothing paid is used.',
      ),
    );
    const w0 = (i || job === 'again' ? o.when : many && o.pace) || { type: 'now' },
      type = inp(
        'When',
        sel(
          job === 'again'
            ? [['again', 'Again and again']]
            : [['now', 'Now'], ['once', many ? 'At a time' : 'Once, at'], ...(i ? [['again', 'Again and again']] : [])],
          job === 'again' ? 'again' : many ? 'now' : w0.type,
        ),
      ),
      at = el('input'),
      rule = repeatForm({
        act: run1,
        ends: !many,
        when: ['now', 'once'].includes(w0.type) ? null : { ...w0, zone: w0.zone || X.zone }, // an old order follows the studio's clock
      });
    at.setAttribute('aria-label', 'Date and time');
    type.id = 'when';
    if (i && job === 'again') type.prepend(new Option('Once, at', 'once'));
    if (i) type.querySelector('[value=now]')?.remove();
    if (job === 'again' && !i) type.closest('.field').hidden = true;
    at.type = 'datetime-local';
    if (w0.at) at.value = isoTime(w0.at);
    const w = row(at);
    f.append(w);
    let pace;
    if (many) {
      type.closest('.field').firstChild.textContent = 'Begin';
      pace = inp(
        'After that',
        sel([
          ['', 'One video after another'],
          ['rule', 'One video each time, by a rule'],
        ]),
        'With your own voice, the next video does not wait for your recordings.',
      );
      pace.id = 'pace';
      if (o.pace) pace.value = 'rule';
    }
    f.append(rule.node);
    const fit = () => {
      const k = kind.value,
        film = k !== 'script';
      foot.closest('.field').hidden = k !== 'footage' || !X.footage;
      nofolder.hidden = k !== 'footage' || X.footage;
      up.closest('.field').hidden = have.hidden = state.hidden = k !== 'files';
      opts.kind(film ? 'footage' : 'script');
      w.hidden = at.hidden = type.value !== 'once';
      rule.node.hidden = many ? pace.value !== 'rule' : type.value !== 'again';
      if (many) fresh.closest('.field').hidden = !!folder.value;
    };
    kind.onchange = type.onchange = fit;
    if (many) {
      pace.onchange = fit;
      let turn = 0;
      folder.onchange = async () => {
        fit();
        const mine = ++turn,
          d = folder.value ? await run1('series.defaults', { folder: folder.value.slice(1) }).catch(() => ({})) : {};
        if (mine !== turn) return;
        was.hidden = !folder.value;
        if (!folder.value) return;
        was.textContent = d.videos
          ? `Continues after ${d.videos === 1 ? 'the video' : `the ${d.videos} videos`} in it. The AI reads ${d.videos === 1 ? 'it' : 'them'} first. The choices below are those of "${d.last}".`
          : 'There is no video in it yet.';
        if (!d.videos) return;
        if (d.kind === 'script') kind.value = 'script';
        else if (kind.value === 'script') kind.value = X.footage ? 'footage' : 'files';
        kind.dispatchEvent(new Event('change'));
        const next = options(
          { ...d.options, ...Object.fromEntries(['voice', 'format', 'repo'].filter(k => d[k]).map(k => [k, d[k]])) },
          d.kind,
        );
        opts.node.replaceWith(next.node);
        opts = next;
        fit();
      };
    }
    fit();
    f.append(
      row(
        btn('Cancel', close),
        btn(
          i ? 'Save' : many ? 'Plan the series' : 'Add',
          async () => {
            if (!f.reportValidity()) return;
            if (sending) throw Error('Wait until the files are uploaded.');
            if (kind.value === 'files' && !sent.length) throw Error('Choose the files.');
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
              options: opts.values({ empty: !!i || many }),
              ...ai.value(),
              review: ai.review(),
              when:
                type.value === 'again'
                  ? rule.value()
                  : { type: type.value, ...(type.value === 'once' ? { at: new Date(at.value).toISOString() } : {}) },
            };
            if (many) {
              const { when, ...rest } = order;
              await run1('series.add', {
                order: {
                  ...rest,
                  folder: folder.value.slice(1) || fresh.value.trim() || title.value.trim().slice(0, 60),
                  count: +number.value,
                  start: when,
                  ...(pace.value ? { pace: rule.value() } : {}),
                },
              });
              form = null;
              return await again();
            }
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
  // asked: the user did something, and wants to see it
  function draw(asked) {
    const sig = JSON.stringify([
      X.on,
      X.ready,
      X.items,
      X.folders,
      X.series.map(s => ({ ...s, now: s.now && { ...s.now, active: 0 } })),
      X.runs.map(r => ({ ...r, active: 0 })),
    ]);
    if (form || sig === shown || typing(asked)) return;
    shown = sig;
    series.forget(X.series);
    const h = el('header', 'homehead');
    h.append(el('h1', '', 'Jobs'), el('span', 'grow'));
    const w = el('div', 'sched');
    if (X.on)
      h.append(
        btn(
          'New job',
          () => {
            if (!form) show(pick());
          },
          'primary',
        ),
      );
    if (!X.may) {
      w.append(el('section', 'allow', 'The admin has not allowed jobs for you.'));
    } else if (!X.on) {
      const s = el('section', 'allow');
      s.append(
        el('h3', '', 'Allow an AI to work alone?'),
        el(
          'p',
          '',
          `It plans, writes and builds videos, and the studio checks every stage. It may read your repositories and footage, write only inside the video it is making, and run the studio's commands. Everything else is refused, unless you give a job more permissions.`,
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
            'Allow jobs',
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
    part(
      'Series',
      [...X.series].sort((a, b) => (b.group === 'needs') - (a.group === 'needs')).map(s => series.card(s)),
    );
    part('In progress', now.sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting')).map(run));
    part('Planned', X.items.map(planned));
    part('Ready', done.map(run));
    if (X.on && !X.runs.length && !X.items.length && !X.series.length)
      w.append(
        el(
          'p',
          'dim',
          'Nothing is planned. The AI can make one video, videos again and again, for example every weekday at nine, or a series of videos that build on each other. The studio has to be running at that time; if it was closed, the work starts when you open it again. You can also ask the assistant to plan a job.',
        ),
      );
    // A plan that is being changed is the same as before, so the focus stays in it
    const at = document.activeElement,
      job = e => e?.closest('.job')?.dataset.id,
      named = e => (e.getAttribute('aria-label') || e.textContent).replace(/^(More|Less) about/, ''),
      mine = box.contains(at) && job(at) && { id: job(at), tag: at.tagName, name: named(at) },
      far = new Map([...box.querySelectorAll('.job .log')].map(l => [job(l), l.scrollTop]));
    box.replaceChildren(h, w);
    if (at?.isConnected && box.contains(at)) at.focus();
    // Everything else is new: the same button of the same job gets the focus
    else if (mine) [...box.querySelectorAll(mine.tag)].find(e => job(e) === mine.id && named(e) === mine.name)?.focus();
    for (const l of box.querySelectorAll('.job .log')) l.scrollTop = far.get(job(l)) || 0;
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
      if (series.busy()) return poll();
      form = null;
      shown = '';
      series.fresh();
      await poll();
    },
  };
}
