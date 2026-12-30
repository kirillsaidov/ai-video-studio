// The Styles page: every video style with its picture; read one, make your own, give it to others and take theirs.
import { markdown } from '/studio/markdown.js';
import { ask, choose, el, icon, iconButton, make, menu, toast } from '/studio/ui.js';
const NEW = '+',
  href = (id, how) => '#styles' + (id ? '/' + encodeURIComponent(id) : '') + (how ? '/edit' : ''),
  link = (text, to, cls = '') => make('a', cls, { href: to, textContent: text });
export function stylesPage({ $, act }) {
  const box = $('styles');
  let turn = 0,
    form = null, // the open editor: {changed(), save(), address}
    start = '', // the style a new one is copied from
    fresh = Date.now(); // the picture of a style can change under its address
  const btn = (text, f, cls = '') => {
    const b = make('button', cls, { type: 'button', textContent: text });
    b.onclick = async () => {
      b.disabled = true;
      try {
        await f(b);
      } catch (e) {
        toast(e.message, true);
      }
      b.disabled = false;
    };
    return b;
  };
  const tag = (text, cls = '') => el('span', 'tag ' + cls, text);
  const picture = (id, cls = '') => {
    const i = make('img', cls, {
      src: `/api/styles/${encodeURIComponent(id)}/picture?${fresh}`,
      alt: '',
      loading: 'lazy',
    });
    i.onerror = () => i.replaceWith(el('div', 'blank ' + cls));
    return i;
  };
  const tags = s => {
    const t = el('span', 'tags');
    t.append(tag(s.own ? 'Yours' : 'Built in'));
    if (s.made === 'generated') t.append(tag('Pictures cost money'));
    if (s.locked) t.append(tag('Needs Blender', 'hot'));
    return t;
  };
  const back = (id, text) => {
    const a = make('a', 'crumb backto', { href: href(id) });
    a.append(icon('left'), text || 'All styles');
    return a;
  };
  const save = (url, name) => make('a', '', { href: url, download: name }).click();
  const share = async s => save((await act('styles.export', { style: s.name })).url, `style-${s.name}.zip`);
  async function remove(s) {
    if (
      !(await ask('It is deleted for good. Videos that use it then look like Studio.', {
        title: `Remove "${s.label}"?`,
        yes: 'Remove',
        danger: true,
      }))
    )
      return;
    await act('styles.delete', { style: s.name, confirm: true });
    toast(`"${s.label}" was removed.`);
    if (location.hash === '#styles') await open();
    else location.hash = '#styles';
  }
  const copy = s => {
    start = s.name;
    location.hash = href(NEW);
  };
  // ---- all of them
  function list(l) {
    const h = el('header', 'homehead'),
      u = el('ul', 'stylecards'),
      f = make('input', '', { type: 'file', accept: '.zip,application/zip', hidden: true });
    f.id = 'stylefile';
    f.onchange = () => f.files[0] && take(f.files[0]).catch(e => toast(e.message, true));
    h.append(
      el('h1', '', 'Styles'),
      el('span', 'grow'),
      btn('Import', () => ((f.value = ''), f.click())),
      link('New style', href(NEW), 'button primary'),
      f,
    );
    for (const s of l) {
      const li = el('li'),
        a = make('a', '', { href: href(s.name) }),
        foot = el('span', 'foot'),
        more = iconButton('more', `More for ${s.label}`, () =>
          menu(more, [
            { text: 'Copy as new', run: () => copy(s) },
            { text: 'Export', run: () => share(s).catch(e => toast(e.message, true)) },
            ...(s.own
              ? [null, { text: 'Remove', danger: true, run: () => remove(s).catch(e => toast(e.message, true)) }]
              : []),
          ]),
        );
      li.dataset.style = s.name;
      a.append(picture(s.name), el('b', '', s.label), el('span', 'about', s.about));
      foot.append(tags(s), more);
      li.append(a, foot);
      u.append(li);
    }
    box.replaceChildren(
      h,
      el(
        'p',
        'lead dim',
        'How a video looks, and how the AI makes it. You choose one for each video. A style of your own begins as a copy of another one.',
      ),
      u,
    );
  }
  // ---- one that somebody shared: everything in it is shown before it counts
  async function take(file) {
    const r = await fetch('/api/styles/import', {
        method: 'POST',
        body: file,
        headers: { 'content-type': 'application/zip' },
      }),
      s = await r.json();
    if (!r.ok) throw Error(s.error);
    const all = el('div', 'styleseen'),
      part = (t, text, open) => {
        const d = make('details', '', { open: !!open }, el('summary', '', t), el('pre', '', text || 'Nothing.'));
        all.append(d);
      };
    if (s.about) all.append(el('p', '', s.about));
    part('Instructions for the AI', s.rules, true);
    if (s.prompt) part('Description for generated pictures', s.prompt + (s.avoid ? '\n\nNot: ' + s.avoid : ''));
    for (const [n, t] of Object.entries(s.code)) part('Code: ' + n, t);
    part(`All ${s.files.length} files`, s.files.join('\n'));
    if (s.left.length) part(`${s.left.length} unknown files that are left out`, s.left.join('\n'));
    if (
      !(await ask(
        'The AI follows these instructions in every video with this style. The code draws the pictures, and cannot reach the page, your keys or other projects. Import it only if you trust who gave it to you.',
        { title: `Import "${s.label}"?`, yes: 'Import', more: all },
      ))
    )
      return;
    const n = await act('styles.import', { held: s.held, confirm: true });
    toast(`"${n.label}" can be chosen now.`);
    location.hash = href(n.name);
  }
  // ---- one style
  function look(s) {
    const top = el('header', 'skillhead'),
      name = el('div', 'grow'),
      does = el('div', 'row'),
      main = el('div', 'skillmain'),
      text = el('article', 'skilltext body'),
      side = el('aside', 'skillside'),
      part = (t, ...n) => side.append(el('h2', '', t), ...n);
    name.append(el('h1', '', s.label), tags(s));
    if (s.own) does.append(link('Edit', href(s.name, true), 'button primary'));
    else does.append(btn('Copy as new', () => copy(s), 'primary'));
    does.append(btn('Export', () => share(s)));
    if (s.own) {
      const m = iconButton('more', `More for ${s.label}`, () =>
        menu(m, [
          { text: 'Copy as new', run: () => copy(s) },
          null,
          { text: 'Remove', danger: true, run: () => remove(s).catch(e => toast(e.message, true)) },
        ]),
      );
      does.append(m);
    }
    top.append(name, does);
    markdown(text, s.rules || 'This style has no rules of its own.');
    side.append(picture(s.name, 'stylepic'));
    part('About', el('p', '', s.about));
    if (s.locked) part('Locked', el('p', '', s.locked), link('Set up Blender', '#mcp/blender'));
    if (s.made === 'generated')
      part(
        'Generated pictures',
        el('p', '', s.prompt || ''),
        el('p', 'dim', 'Each picture costs money. The AI names the price first.'),
      );
    if (s.example) {
      const show = (t, x) => make('details', '', {}, el('summary', '', t), el('pre', '', x));
      part('Example', show('Script', s.example.script || ''), show('Scenes', s.example.scenes));
    }
    if (s.own)
      part(
        'Your own',
        el('p', 'dim', 'In a chat you can also say: "in my style ' + s.label + ', make the letters larger".'),
      );
    main.append(text, side);
    box.replaceChildren(back(), top, main);
  }
  const field = (label, i, help) => {
    const w = el('label', 'field', label);
    w.append(i, el('small', 'dim', help));
    return w;
  };
  // ---- a new one
  function begin(l) {
    const f = make('form', 'skillform', { noValidate: true }),
      from = el('select'),
      name = make('input', '', { maxLength: 60, autocomplete: 'off', placeholder: 'Chalkboard' }),
      pic = el('div', 'stylefrom'),
      err = el('p', 'bad'),
      yes = make('button', 'primary', { textContent: 'Create' }),
      h = el('header', 'skillhead');
    err.setAttribute('role', 'alert');
    for (const s of l) from.append(new Option(s.label, s.name));
    from.value = l.some(s => s.name === start) ? start : 'studio';
    start = '';
    from.onchange = () => {
      const s = l.find(s => s.name === from.value);
      pic.replaceChildren(picture(s.name, 'stylepic'), el('p', 'dim', s.about));
    };
    from.onchange();
    f.append(
      field('Name', name, 'As you will find it when you make a video.'),
      field('Start from', from, 'The one that comes closest. You change the copy; the other one stays as it is.'),
      pic,
      err,
      make('div', 'row end', {}, link('Cancel', '#styles'), yes),
    );
    f.onsubmit = async e => {
      e.preventDefault();
      err.textContent = '';
      yes.disabled = true;
      try {
        if (!name.value.trim()) throw Error('Give the style a name.');
        const s = await act('styles.copy', { from: from.value, label: name.value.trim() });
        location.hash = href(s.name, true);
      } catch (e) {
        err.textContent = e.message;
        yes.disabled = false;
      }
    };
    h.append(make('div', 'grow', {}, el('h1', '', 'New style')));
    box.replaceChildren(back(), h, f);
    name.focus({ preventScroll: true });
  }
  // ---- the editor
  const FILES = { rules: 'STYLE.md', css: 'style.css', parts: 'parts.js' };
  const texts = s => ({ rules: s.rules, css: s['style.css'], parts: s['parts.js'], json: s['style.json'] });
  function edit(s, videos) {
    const f = make('form', 'skillform', { noValidate: true }),
      was = texts(s),
      info = JSON.parse(was.json),
      area = (v, rows, code) => make('textarea', code ? 'code' : '', { value: v || '', rows, spellcheck: !code }),
      i = {
        label: make('input', '', { value: info.label || '', maxLength: 60, autocomplete: 'off' }),
        about: area(info.about, 2),
        rules: area(was.rules, 16, true),
        css: area(was.css, 10, true),
        parts: area(was.parts, 10, true),
        prompt: area(info.prompt, 3),
        avoid: area(info.avoid, 2),
      },
      first = Object.fromEntries(Object.entries(i).map(([k, x]) => [k, x.value])),
      err = el('p', 'bad'),
      yes = make('button', 'primary', { textContent: 'Save' }),
      h = el('header', 'skillhead'),
      m = el('div', 'skillmain'),
      side = el('aside', 'skillside');
    err.setAttribute('role', 'alert');
    const mine = (form = {
      address: href(s.name, true),
      changed: () => Object.entries(i).some(([k, x]) => x.value !== first[k]),
      async save() {
        err.textContent = '';
        yes.disabled = true;
        try {
          if (!i.label.value.trim()) throw Error('Give the style a name.');
          const now = texts(await act('styles.read', { style: s.name, all: true }));
          if (
            Object.keys(was).some(k => was[k] !== now[k]) &&
            !(await ask(
              'It was changed since you opened it, by you in another window or by the AI. Saving replaces that with what stands here.',
              {
                title: 'There is a newer version',
                yes: 'Replace it with mine',
                danger: true,
              },
            ))
          )
            return false;
          for (const [k, file] of Object.entries(FILES))
            if (i[k].value !== first[k]) await act('styles.write', { style: s.name, file, text: i[k].value });
          const x = { ...info, label: i.label.value.trim(), about: i.about.value.trim() };
          for (const k of ['prompt', 'avoid'])
            if (i[k].value.trim()) x[k] = i[k].value.trim();
            else delete x[k];
          await act('styles.write', { style: s.name, file: 'style.json', text: JSON.stringify(x, null, 1) });
          if (form === mine) form = null;
          toast('Saved. The preview of a video shows it when you open it again.');
          return true;
        } catch (e) {
          err.textContent = e.message;
          return false;
        } finally {
          yes.disabled = false;
        }
      },
    });
    // The picture: a moment of a video
    const pic = el('div');
    const shown = () => pic.replaceChildren(picture(s.name, 'stylepic'));
    shown();
    const which = el('select'),
      at = make('input', '', { type: 'number', min: 0, step: 0.5, value: 3 });
    for (const v of videos) which.append(new Option(v.title || v.name, v.name));
    side.append(el('h2', '', 'Picture'), pic);
    if (videos.length)
      side.append(
        field('From the video', which, ''),
        field('At second', at, 'A moment that shows the style well.'),
        btn('Use this moment', async b => {
          b.textContent = 'Making the picture…';
          try {
            await act('styles.picture', { style: s.name, project: which.value, second: +at.value || 0 });
            fresh = Date.now();
            shown();
          } finally {
            b.textContent = 'Use this moment';
          }
        }),
      );
    else side.append(el('p', 'dim', 'When you have a video in this style, choose one of its moments here.'));
    side.append(
      el('h2', '', 'Easier in a chat'),
      el(
        'p',
        'dim',
        'Tell the AI what you want: "in my style ' +
          info.label +
          ', use warm colors and a handwritten font". It changes the same files.',
      ),
    );
    f.append(
      field('Name', i.label, 'As you find it when you make a video.'),
      field(
        'Description',
        i.about,
        'What it looks like and what it suits, in one sentence. The AI chooses by it, too.',
      ),
      field(
        'Rules for the AI',
        i.rules,
        'What kind of script, pictures, colors and movement belong to it. The AI reads this in every video with this style.',
      ),
      ...(info.made === 'generated'
        ? [
            field('Description for generated pictures', i.prompt, 'It is added to every picture that is generated.'),
            field('Never in generated pictures', i.avoid, 'For example: text, logos, recognizable people.'),
          ]
        : []),
      make(
        'details',
        '',
        {},
        el('summary', '', 'Look and parts, as code'),
        field('Look (CSS)', i.css, 'Colors, letters and backgrounds of all scenes.'),
        field(
          'Parts (JavaScript)',
          i.parts,
          'Ready-made parts for scenes. They draw only from the time they are given.',
        ),
      ),
      err,
      make('div', 'row end', {}, link('Cancel', href(s.name)), yes),
    );
    f.onsubmit = async e => {
      e.preventDefault();
      if (await mine.save()) location.hash = href(s.name);
    };
    f.onkeydown = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        f.requestSubmit();
      }
    };
    h.append(make('div', 'grow', {}, el('h1', '', `Edit "${info.label}"`)));
    m.append(f, side);
    box.replaceChildren(back(s.name, 'Back'), h, m);
    i.label.focus({ preventScroll: true });
  }
  async function open() {
    const mine = ++turn,
      [, part, how] = /^#styles(?:\/([^/]+))?(\/edit)?$/.exec(location.hash) || [];
    form = null;
    try {
      const id = part && decodeURIComponent(part);
      if (!id || id === NEW) {
        const { styles } = await act('styles.list');
        if (mine === turn) (id ? begin : list)(styles);
        return;
      }
      const s = await act('styles.read', { style: id, all: true });
      if (mine !== turn) return;
      if (s.missing) throw Error('There is no such style.');
      if (!how || !s.own) return look(s);
      const { projects } = await act('projects.list', {});
      if (mine === turn)
        edit(
          s,
          // Those with this style first
          [...projects].sort((a, b) => (b.style === id) - (a.style === id)),
        );
    } catch (e) {
      if (mine !== turn) return;
      toast(e.message, true);
      if (part) location.hash = '#styles';
    }
  }
  return {
    open,
    typing: () => !box.hidden && !!form?.changed(),
    address: () => form.address,
    async leave() {
      if (box.hidden || !form?.changed()) return ((form = null), true);
      const a = await choose('Your changes to this style are not saved.', {
        title: 'Not saved yet',
        answers: [
          ['save', 'Save', 'primary'],
          ['go', 'Leave without saving', 'danger'],
          ['stay', 'Stay'],
        ],
      });
      if (a === 'go') return ((form = null), true);
      return a === 'save' && !!(await form.save());
    },
  };
}
