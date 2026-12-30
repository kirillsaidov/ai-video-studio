// The Skills page: what the assistants know how to do. Cards, one skill to read, its editor, and the way back to the original.
import { moment } from '/engine/dates.mjs';
import { markdown } from '/studio/markdown.js';
import { choose, ask, el, icon, iconButton, make, menu, toast } from '/studio/ui.js';
const SIGNS = {
    'plan-video': 'text',
    'build-scenes': 'grid',
    'blender-scenes': 'box',
    'review-video': 'eye',
    'review-script': 'search',
    'publish-video': 'up',
    'video-styles': 'sun',
    'voice-and-music': 'sound',
    'edit-footage': 'video',
    'images-and-clips': 'picture',
    'make-video': 'play',
    'make-series': 'folder',
    'order-jobs': 'calendar',
    'configure-studio': 'keys',
    'write-skills': 'pen',
  },
  KINDS = [
    ['all', 'All', () => true],
    ['builtin', 'Built in', s => s.builtin],
    ['own', 'Yours', s => !s.builtin],
    ['changed', 'Changed', s => s.changed],
  ],
  href = (id, edit) => `#skills/${encodeURIComponent(id)}${edit ? '/edit' : ''}`,
  NEW = '+',
  hand = by => (by === 'ai' ? 'by the AI' : 'by you');
// Which lines went and which came: the longest common part stays
function lines(a, b) {
  const A = a.split('\n'),
    B = b.split('\n'),
    t = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      t[i][j] = A[i] === B[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = [];
  let i = 0,
    j = 0;
  while (i < A.length || j < B.length)
    if (i < A.length && j < B.length && A[i] === B[j]) out.push([' ', A[i++], j++]);
    else if (i < A.length && (j >= B.length || t[i + 1][j] >= t[i][j + 1])) out.push(['-', A[i++]]);
    else out.push(['+', B[j++]]);
  return out;
}
export function skillsPage({ $, act }) {
  const box = $('skills');
  let l = [],
    kind = 'all',
    find = '',
    turn = 0,
    form = null; // {id, changed(), save(), drop()} while one is written
  const btn = (text, f, cls = '') => {
    const b = make('button', cls, { type: 'button', textContent: text });
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f();
      } catch (e) {
        toast(e.message, true);
      }
      b.disabled = false;
    };
    return b;
  };
  const link = (text, to, cls = 'button') => make('a', cls, { href: to, textContent: text });
  const go = to => (location.hash === to ? open() : (location.hash = to));
  const sign = s => {
    const w = el('span', 'sign' + (s.builtin ? '' : ' own'));
    w.append(icon(SIGNS[s.id] || 'ai'));
    return w;
  };
  const tags = s => {
    const d = el('span', 'tags'),
      t = (text, cls = '', title = '') => d.append(make('span', 'tag ' + cls, { textContent: text, title }));
    t(s.builtin ? 'Built in' : 'Yours');
    if (s.changed) t('Changed', 'hot', `${moment(s.at)}, ${hand(s.by)}`);
    if (s.newer) t('Newer original', 'hot', 'The studio brought another original since you changed this skill.');
    if (s.jobs) t('Used by jobs', '', 'The steps of jobs name this skill.');
    return d;
  };
  const JOBS = 'Jobs use this skill in their steps, and work worse without it.';
  async function restore(s) {
    if (
      s.changed &&
      !(await ask(
        `The studio's own version of this skill is used again. What was changed in it is lost.${s.newer ? ' The original is newer than the one you changed.' : ''}`,
        { title: `Restore the original of "${s.title}"?`, yes: 'Restore original', danger: true },
      ))
    )
      return;
    await act('skills.restore', { skill: s.id, confirm: true });
    toast(`"${s.title}" is the original again.`);
    await open();
  }
  async function remove(s) {
    if (
      !(await ask(
        (s.builtin
          ? `The assistants do not use it any more.${s.changed ? ' What was changed in it is lost.' : ''} You can restore the original at the end of this page.`
          : 'It and its earlier versions are deleted for good.') + (s.jobs ? ' ' + JOBS : ''),
        { title: `Remove "${s.title}"?`, yes: 'Remove', danger: true },
      ))
    )
      return;
    await act('skills.remove', { skill: s.id, confirm: true });
    toast(`"${s.title}" was removed.`);
    go('#skills');
  }
  // ---- all of them
  function card(s) {
    const li = el('li'),
      a = make('a', '', { href: href(s.id) }),
      foot = el('span', 'foot');
    li.dataset.skill = s.id;
    a.append(sign(s), el('b', '', s.title), el('span', 'about', s.about));
    foot.append(tags(s));
    if (s.changed) {
      const b = btn('Restore original', () => restore(s));
      b.setAttribute('aria-label', `Restore original of ${s.title}`);
      foot.append(b);
    }
    li.append(a, foot);
    return li;
  }
  function list() {
    const h = el('header', 'homehead'),
      at = el('div', 'finder'),
      q = make('input', '', { type: 'search', placeholder: 'Search skills', value: find }),
      chips = el('div', 'chips'),
      out = el('div');
    q.setAttribute('aria-label', 'Search skills');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Show');
    h.append(el('h1', '', 'Skills'), el('span', 'grow'), link('New skill', href(NEW), 'button primary'));
    at.append(q);
    const draw = () => {
      const on = l.filter(s => !s.removed),
        text = find.trim().toLowerCase(),
        fits = s => !text || `${s.title} ${s.about} ${s.id}`.toLowerCase().includes(text);
      if (kind === 'changed' && !on.some(s => s.changed)) kind = 'all';
      chips.replaceChildren(
        ...KINDS.map(([k, t, f]) => {
          const n = on.filter(f).length;
          if (k === 'changed' && !n) return '';
          const b = make('button', '', { type: 'button', onclick: () => ((kind = k), draw()) });
          b.dataset.kind = k;
          b.append(t, el('small', '', String(n)));
          b.setAttribute('aria-pressed', kind === k);
          return b;
        }).filter(Boolean),
      );
      out.replaceChildren();
      const shown = on.filter(KINDS.find(k => k[0] === kind)[2]).filter(fits);
      if (kind === 'changed')
        out.append(
          make(
            'div',
            'row',
            {},
            btn('Restore all originals', async () => {
              if (
                !(await ask('What was changed in the built-in skills is lost. Skills you added stay as they are.', {
                  title: 'Restore all originals?',
                  yes: 'Restore all',
                  danger: true,
                }))
              )
                return;
              await act('skills.restore', { all: true, confirm: true });
              toast('All built-in skills are the originals again.');
              await open();
            }),
          ),
        );
      const part = (title, l, cls = '') => {
        if (!l.length) return;
        const u = el('ul', 'skillcards ' + cls);
        u.append(...l.map(card));
        out.append(...(title ? [el('h2', '', title)] : []), u);
      };
      const mine = shown.filter(s => !s.builtin),
        ours = shown.filter(s => s.builtin);
      part(mine.length && ours.length ? 'Yours' : '', mine);
      part(mine.length && ours.length ? 'Built in' : '', ours);
      if (!shown.length) {
        const e = el('div', 'noskill');
        e.append(
          el('p', '', kind === 'own' && !text ? 'You have not added a skill yet.' : 'No skill fits.'),
          el(
            'p',
            'dim',
            'When you often ask the AI for the same thing, write it down once as a skill, or ask the AI in a chat to do it.',
          ),
        );
        out.append(e);
      }
      const gone = l.filter(s => s.removed && fits(s));
      if (gone.length && ['all', 'builtin'].includes(kind)) {
        const u = el('ul', 'goneskills');
        for (const s of gone) {
          const li = el('li'),
            b = btn('Restore', () => restore(s));
          li.dataset.skill = s.id;
          b.setAttribute('aria-label', 'Restore ' + s.title);
          li.append(sign(s), el('b', '', s.title), el('span', 'dim grow', s.about), b);
          u.append(li);
        }
        out.append(el('h2', '', 'Removed'), u);
      }
    };
    q.oninput = () => ((find = q.value), draw());
    box.replaceChildren(
      h,
      el(
        'p',
        'lead dim',
        'What the AI knows how to do. It reads a skill when its description fits the task, in the chat, in the terminal and in jobs.',
      ),
      at,
      chips,
      out,
    );
    draw();
  }
  // ---- one skill
  const back = to => {
    const a = link('', to, 'crumb backto');
    a.append(icon('left'), to === '#skills' ? 'All skills' : 'Back');
    return a;
  };
  function compared(a, b) {
    const d = el('div', 'compare'),
      p = el('div', 'difflines');
    const all = x => `${x.title}\n${x.about}\n\n${x.text}`,
      r = lines(all(a), all(b)),
      near = i => r.slice(Math.max(0, i - 2), i + 3).some(x => x[0] !== ' ');
    let cut = false;
    r.forEach(([k, t], i) => {
      if (!near(i)) {
        if (!cut) p.append(el('span', 'cut', '…'));
        return (cut = true);
      }
      cut = false;
      const s = el(k === '+' ? 'ins' : k === '-' ? 'del' : 'span', '', t || ' ');
      p.append(s);
    });
    d.append(p);
    return d;
  }
  function look(s) {
    const top = el('header', 'skillhead'),
      name = el('div', 'grow'),
      does = el('div', 'row'),
      text = el('article', 'skilltext body'),
      side = el('aside', 'skillside');
    name.append(el('h1', '', s.title), tags(s));
    top.append(sign(s), name, does);
    if (s.removed) does.append(btn('Restore', () => restore(s), 'primary'));
    else {
      does.append(link('Edit', href(s.id, true), 'button primary'));
      if (s.changed) does.append(btn('Restore original', () => restore(s)));
      const m = iconButton('more', `More for ${s.title}`, () =>
        menu(m, [
          { text: 'Copy as new', run: () => copy(s) },
          null,
          { text: 'Remove', danger: true, run: () => remove(s).catch(e => toast(e.message, true)) },
        ]),
      );
      does.append(m);
    }
    const read = () => (text.replaceChildren(), markdown(text, s.text));
    read();
    const part = (t, ...n) => side.append(el('h2', '', t), ...n);
    part('When the AI uses it', el('p', '', s.about));
    if (s.jobs) part('In jobs', el('p', '', 'The steps of jobs name this skill.'));
    if (s.changed) {
      const c = btn('Compare with original', () => {
        const on = c.getAttribute('aria-pressed') !== 'true';
        c.setAttribute('aria-pressed', on);
        c.textContent = on ? 'Show the skill' : 'Compare with original';
        if (on) text.replaceChildren(compared(s.original, s));
        else read();
      });
      part(
        'Changed',
        el(
          'p',
          '',
          `${moment(s.at)}, ${hand(s.by)}.${s.newer ? ' The studio has brought a newer original since then.' : ''}`,
        ),
        c,
      );
    } else if (!s.builtin && s.at) part('Written', el('p', '', `${moment(s.at)}, ${hand(s.by)}.`));
    if (s.versions?.length) {
      const u = el('ul', 'oldskills');
      for (const v of s.versions) {
        const li = el('li'),
          when = moment(v.at),
          see = btn('Compare', () => {
            const on = see.getAttribute('aria-pressed') !== 'true';
            u.querySelectorAll('[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', false));
            see.setAttribute('aria-pressed', on);
            if (on) text.replaceChildren(compared(v, s));
            else read();
          }),
          use = btn('Use again', async () => {
            await act('skills.restore', { skill: s.id, version: v.id, confirm: true });
            toast('The earlier version is used again.');
            await open();
          });
        see.setAttribute('aria-pressed', false);
        see.setAttribute('aria-label', `Compare with ${when}`);
        use.setAttribute('aria-label', `Use the version of ${when} again`);
        li.append(el('span', '', `${when}, ${hand(v.by)}`), make('span', 'row', {}, see, use));
        u.append(li);
      }
      part('Earlier versions', u);
    }
    const main = el('div', 'skillmain');
    main.append(text, side);
    box.replaceChildren(back('#skills'), top, main);
  }
  let from = null; // what a new one starts with
  const copy = s => {
    from = { title: `My ${s.title.toLowerCase()}`.slice(0, 60), about: s.about, text: s.text };
    go(href(NEW));
  };
  // ---- the editor
  const KEY = 'skilldraft',
    drafts = () => {
      try {
        return JSON.parse(sessionStorage[KEY] || '{}');
      } catch {
        return {};
      }
    };
  function edit(s) {
    const id = s?.id || NEW,
      first = s || from || { title: '', about: '', text: '' },
      had = drafts()[id],
      was = had ? had.was : s?.state, // what it was written on
      f = make('form', 'skillform', { noValidate: true }), // save() asks, so that a hidden field can be shown first
      field = (label, i, help) => {
        const w = el('label', 'field', label);
        w.append(i, el('small', 'dim', help));
        return w;
      },
      title = make('input', '', {
        value: had?.title ?? first.title,
        maxLength: 60,
        required: true,
        autocomplete: 'off',
      }),
      about = make('textarea', '', { value: had?.about ?? first.about, maxLength: 1000, required: true, rows: 3 }),
      text = make('textarea', 'code', { value: had?.text ?? first.text, required: true, rows: 22, spellcheck: false }),
      seen = el('article', 'skilltext body'),
      err = el('p', 'bad'),
      count = el('small', 'dim'),
      yes = make('button', 'primary', { textContent: s ? 'Save' : 'Add skill' }),
      // An empty new one, or one that starts as a copy, was not written by hand yet
      plain = s || from ? first : { title: '', about: '', text: '' };
    from = null;
    err.setAttribute('role', 'alert');
    text.setAttribute('aria-label', 'Instructions');
    const value = () => ({ title: title.value.trim(), about: about.value.trim(), text: text.value.trim() }),
      changed = () => ['title', 'about', 'text'].some(k => value()[k] !== plain[k].trim()),
      put = x => {
        const d = drafts();
        if (x) d[id] = { ...x, was };
        else delete d[id];
        sessionStorage[KEY] = JSON.stringify(d);
      };
    const mine = (form = {
      id,
      changed,
      drop: () => (put(null), (form = null)),
      async save(over) {
        // A field that is hidden cannot say that it is empty
        if (!f.checkValidity()) show(false);
        if (!f.reportValidity()) return false;
        yes.disabled = true;
        err.textContent = '';
        try {
          const r = s
            ? await act('skills.write', { skill: s.id, ...value(), ...(over ? {} : { was }) })
            : await act('skills.add', value());
          mine.drop();
          toast(s ? 'Saved. It counts from the next message or job step on.' : `"${r.title}" was added.`);
          return r;
        } catch (e) {
          yes.disabled = false;
          if (e.conflict) return mine.other();
          err.textContent = e.message;
          return false;
        }
      },
    });
    // It was changed while this page was open
    mine.other = async () => {
      const a = await choose(
        'This skill was changed since you opened it, by you in another window or by the AI. If you open the other version, what you typed here is gone.',
        {
          title: 'There is a newer version',
          answers: [
            ['mine', 'Replace it with mine', 'primary'],
            ['other', 'Open the other', 'danger'],
            ['stay', 'Stay'],
          ],
        },
      );
      if (a === 'mine') return mine.save(true);
      if (a === 'other') {
        mine.drop();
        go(href(s.id));
      }
      return false;
    };
    const tabs = el('div', 'chips'),
      show = on => {
        text.hidden = on;
        seen.hidden = !on;
        if (on) {
          seen.replaceChildren();
          markdown(seen, text.value || 'Nothing is written yet.');
        }
        [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', !!i === on));
      };
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Instructions');
    tabs.append(
      ...['Write', 'Preview'].map((t, i) =>
        make('button', '', { type: 'button', textContent: t, onclick: () => show(!!i) }),
      ),
    );
    f.oninput = () => {
      put(changed() ? value() : null);
      const n = text.value.split('\n').length;
      count.textContent =
        n > 100
          ? `${n} lines. The AI reads all of it each time, so shorter is better.`
          : `${n} line${n === 1 ? '' : 's'}`;
    };
    f.append(
      field('Name', title, 'As you will find it among your skills.'),
      field(
        'When the AI uses it',
        about,
        'What it does, then "Use when ..." with the words you would say. By this alone the AI decides to read it.',
      ),
      make('div', 'row', {}, el('b', '', 'Instructions'), el('span', 'grow'), tabs),
      text,
      seen,
      count,
      err,
      make('div', 'row end', {}, link('Cancel', s ? href(s.id) : '#skills'), yes),
    );
    f.onsubmit = async e => {
      e.preventDefault();
      const r = await mine.save();
      if (r) go(href(r.id));
    };
    f.onkeydown = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        f.requestSubmit();
      }
    };
    const tips = el('aside', 'skillside');
    tips.append(
      el('h2', '', 'A good skill'),
      make(
        'ul',
        '',
        {},
        ...[
          'Begins with a little context: what is there already, and who uses the result.',
          'Says why, so that the AI also decides well where there is no rule.',
          'Repeats what does harm when it is missed, such as asking before something costs money.',
          'Shows one good and one bad example.',
        ].map(t => el('li', '', t)),
      ),
      el('p', 'dim', 'You can also tell the AI in a chat what you want, and it writes the skill for you.'),
    );
    if (s?.builtin) tips.append(el('p', 'dim', 'This is a built-in skill. You can restore its original at any time.'));
    const h = el('header', 'skillhead'),
      m = el('div', 'skillmain');
    h.append(sign(s || {}), make('div', 'grow', {}, el('h1', '', s ? `Edit "${s.title}"` : 'New skill')));
    m.append(f, tips);
    box.replaceChildren(back(s ? href(s.id) : '#skills'), h, m);
    show(false);
    f.oninput();
    if (had) toast('What you had typed is still here.');
    (s ? text : title).focus({ preventScroll: true });
    if (s) text.setSelectionRange(0, 0);
  }
  const decode = v => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  async function open() {
    const mine = ++turn,
      [, part, how] = /^#skills(?:\/([^/]+))?(\/edit)?$/.exec(location.hash) || [],
      id = part && decode(part);
    form = null;
    try {
      if (!id) {
        const r = await act('skills.list');
        if (mine !== turn) return;
        l = r.skills;
        return list();
      }
      if (id === NEW) return edit(null);
      const s = await act('skills.read', { skill: id });
      if (mine !== turn) return;
      if (how && !s.removed) edit(s);
      else look(s);
    } catch (e) {
      if (mine !== turn) return;
      toast(e.message, true);
      if (id) location.hash = '#skills';
    }
  }
  // An AI may have changed something meanwhile
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !box.hidden && !form && !document.querySelector('dialog[open]')) open();
  });
  return {
    open,
    typing: () => !box.hidden && !!form?.changed(),
    address: () => (form?.id === NEW ? href(NEW) : href(form.id, true)),
    // Before another page opens: true when nothing is lost
    async leave() {
      if (box.hidden || !form) return true;
      if (!form.changed()) return (form.drop(), true);
      const a = await choose('Your changes to this skill are not saved.', {
        title: 'Not saved yet',
        answers: [
          ['save', 'Save', 'primary'],
          ['go', 'Leave without saving', 'danger'],
          ['stay', 'Stay'],
        ],
      });
      if (a === 'go') return (form.drop(), true);
      return a === 'save' && !!(await form.save());
    },
  };
}
