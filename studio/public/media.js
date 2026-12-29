// The media page of a video: every file that can be used in it, with upload, preview, generating and dragging onto the tracks.
import { moment } from '/engine/dates.mjs';
import { el, ask, menu, iconButton, toast, css } from '/studio/ui.js';
export const wave = (cv, b, color) => {
  const d = devicePixelRatio || 1,
    W = cv.clientWidth || 200,
    H = cv.clientHeight || 60;
  cv.width = W * d;
  cv.height = H * d;
  const g = cv.getContext('2d');
  g.scale(d, d);
  g.fillStyle = color;
  for (let i = 0; i < W; i++) {
    let m = 0;
    for (let k = Math.floor((i / W) * b.length), e = Math.max(k + 1, Math.floor(((i + 1) / W) * b.length)); k < e; k++)
      m = Math.max(m, b[k] || 0);
    const h = Math.max(1, (m / 255) * (H - 8));
    g.fillRect(i, (H - h) / 2, 1, h);
  }
};
export const peaks = async (n, of) => {
  const r = await fetch(`/api/projects/${n}/peaks?of=${encodeURIComponent(of)}`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array();
};
export function mediaPage(A) {
  const { $, api, post, act } = A,
    box = $('media');
  let list = [],
    kind = '',
    q = '',
    origin = '',
    only = '',
    making = false,
    name = '';
  let groups = [];
  const from = f => groups.find(g => g.origin === f.origin)?.name,
    TABS = [
      ['', 'All'],
      ['video', 'Video'],
      ['image', 'Images'],
      ['audio', 'Audio'],
      ['document', 'Documents'],
    ];
  const url = (f, dl) =>
      `/api/projects/${A.P.name}/files/get?file=${encodeURIComponent(f.file)}${dl ? '&download=1' : ''}&v=${Math.round(f.at)}`,
    big = b =>
      b >= 1e9
        ? (b / 1e9).toFixed(1) + ' GB'
        : b >= 1e6
          ? (b / 1e6).toFixed(1) + ' MB'
          : Math.max(1, Math.round(b / 1e3)) + ' KB',
    safe =
      f =>
      async (...a) => {
        try {
          await f(...a);
        } catch (e) {
          toast(e.message, true);
        }
      };
  const len = s => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
  async function load() {
    const n = A.P.name,
      r = await act('files.list', { project: n });
    if (A.P?.name !== n || box.hidden) return;
    list = r.files;
    groups = r.groups;
    sources();
    grid();
  }
  let g, count, told;
  // "Where is it from?" offers only what this project has
  function sources() {
    const o = $('morigin');
    if (!o) return;
    if (!groups.some(x => x.origin === origin)) origin = '';
    o.replaceChildren(
      new Option('Where is it from?', ''),
      ...groups.map(x => new Option(`${x.name} (${x.count})`, x.origin)),
    );
    o.value = origin;
    told.textContent = groups.find(x => x.origin === origin)?.about || '';
    told.hidden = !origin;
  }
  function grid() {
    if (!g) return;
    const s = q.toLowerCase(),
      l = list.filter(
        f =>
          (!kind || f.kind === kind) &&
          (!origin || f.origin === origin) &&
          (!only || f.used === (only === 'yes')) &&
          (!s || `${f.name} ${f.label || ''} ${f.prompt || ''}`.toLowerCase().includes(s)),
      );
    g.replaceChildren(...l.map(card));
    count.textContent = l.length
      ? ''
      : list.length
        ? 'Nothing matches.'
        : 'No files yet. Upload some, drop them here, or generate a picture.';
    for (const b of box.querySelectorAll('[data-kind]')) {
      const k = b.dataset.kind;
      b.querySelector('small').textContent = list.filter(
        f => (!k || f.kind === k) && (!origin || f.origin === origin),
      ).length;
      b.setAttribute('aria-pressed', k === kind);
    }
  }
  function card(f) {
    const c = el('figure'),
      s = el('button', 'shot'),
      cap = el('figcaption'),
      t = el('div');
    s.type = 'button';
    s.setAttribute('aria-label', 'Look at ' + (f.label || f.name));
    s.onclick = () => look(f);
    if (f.missing) s.textContent = 'Missing';
    else if (f.kind === 'image' || (f.kind === 'video' && f.id && f.ready)) {
      const i = el('img');
      i.loading = 'lazy';
      i.alt = f.prompt || f.name;
      i.src =
        f.kind === 'image'
          ? f.id && f.ready
            ? `/videos/${A.P.name}/build/media/${f.id}/proxy.jpg`
            : url(f)
          : `/videos/${A.P.name}/build/media/${f.id}/thumb.jpg`;
      s.append(i);
    } else if (f.kind === 'video') {
      const v = el('video');
      v.preload = 'metadata';
      v.muted = true;
      v.src = url(f) + '#t=0.5';
      v.style.cssText = 'width:100%;height:100%';
      s.append(v);
    } else if (f.kind === 'audio') {
      const cv = el('canvas');
      s.append(cv);
      seen(cv, async () => wave(cv, await peaks(A.P.name, 'file:' + f.file), css('--accent-ink')));
    } else s.textContent = f.name.split('.').pop().toUpperCase();
    t.append(
      el('b', '', f.label || f.name),
      el('small', '', [from(f), len(f.duration), f.used ? 'used' : '', big(f.bytes)].filter(Boolean).join(', ')),
    );
    t.firstChild.title = f.name;
    cap.append(
      t,
      iconButton('more', `More for ${f.name}`, e => more(e.currentTarget, f)),
    );
    c.append(s, cap);
    if (['video', 'image', 'audio'].includes(f.kind) && !f.missing && f.origin !== 'result') {
      c.draggable = true;
      c.ondragstart = e => {
        e.dataTransfer.setData('text/x-media', JSON.stringify({ file: f.file, id: f.id, kind: f.kind }));
        e.dataTransfer.effectAllowed = 'copy';
      };
    }
    return c;
  }
  const io = new IntersectionObserver(l => {
      for (const x of l)
        if (x.isIntersecting) {
          io.unobserve(x.target);
          x.target.draw?.();
        }
    }),
    seen = (e, f) => {
      e.draw = () => f().catch(() => {});
      io.observe(e);
    };
  const usable = f =>
    ['video', 'image', 'audio'].includes(f.kind) && !f.missing && f.origin !== 'result' && !/\.svg$/i.test(f.file);
  const more = (b, f) =>
    menu(b, [
      usable(f) && {
        text: A.P.kind === 'footage' || f.kind === 'audio' ? 'Put on the timeline' : 'Put over the video',
        run: safe(() => A.place(f)),
      },
      f.kind === 'audio' &&
        !f.external &&
        f.origin !== 'recording' && {
          text: 'Use as background music',
          run: safe(async () => {
            await act('music.use', { project: A.P.name, file: f.file });
            toast('This is the background music now.');
            A.reload();
          }),
        },
      !f.missing && {
        text: 'Download',
        run: () => {
          location.href = url(f, true);
        },
      },
      { text: 'Show in the file browser', run: () => A.openPath(f.external ? undefined : `${A.P.path}/${f.file}`, f) },
      !f.external &&
        !['recording', 'project', 'result'].includes(f.origin) && {
          text: 'Rename',
          run: safe(async () => {
            const n = await ask('Where it is used, the new name is put in.', {
              title: 'Rename file',
              input: 'Name',
              value: f.name,
              yes: 'Rename',
            });
            if (n && n !== f.name) {
              await act('files.rename', { project: A.P.name, file: f.file, name: n });
              load();
            }
          }),
        },
      f.origin !== 'recording' &&
        f.origin !== 'project' && {
          text: f.external ? 'Take out of the project' : 'Delete',
          danger: true,
          run: safe(async () => {
            const x = await act('files.delete', { project: A.P.name, file: f.file });
            if (
              x.confirm &&
              (await ask(x.danger, {
                title: f.external ? 'Take out of the project?' : 'Delete this file?',
                yes: f.external ? 'Take out' : 'Delete',
                danger: true,
              }))
            ) {
              await act('files.delete', { project: A.P.name, file: f.file, confirm: true });
              load();
            }
          }),
        },
    ]);
  async function look(f) {
    const d = $('mediabox'),
      s = $('mshow');
    $('mtitle').textContent = f.label || f.name;
    s.replaceChildren();
    if (f.missing) s.append(el('p', 'bad', 'The original is not in the footage folder any more.'));
    else if (f.kind === 'image') {
      const i = el('img');
      i.src = url(f);
      i.alt = f.prompt || f.name;
      s.append(i);
    } else if (f.kind === 'video' || f.kind === 'audio') {
      const v = el(f.kind);
      v.controls = true;
      v.src =
        f.id && f.ready && f.external
          ? `/videos/${A.P.name}/build/media/${f.id}/proxy.${f.kind === 'video' ? 'mp4' : 'm4a'}`
          : url(f);
      s.append(v);
    } else
      s.append(
        el(
          'pre',
          '',
          /\.(pdf|docx?|xlsx?|pptx?)$/i.test(f.file)
            ? 'Download this file to read it.'
            : (await (await fetch(url(f))).text()).slice(0, 200000),
        ),
      );
    $('mabout').textContent = [
      f.prompt && `"${f.prompt}"`,
      f.model && 'Made by ' + f.model,
      f.width && `${f.width} × ${f.height}`,
      len(f.duration),
      big(f.bytes),
      moment(f.at),
    ]
      .filter(Boolean)
      .join('  ·  ');
    const m = $('mmenu'),
      b = (t, x, c) => {
        const e = el('button', c, t);
        e.onclick = x;
        return e;
      };
    m.replaceChildren(
      ...[
        usable(f) &&
          b(
            'Put on the timeline',
            safe(async () => {
              d.close();
              await A.place(f);
            }),
          ),
        !f.missing &&
          b('Download', () => {
            location.href = url(f, true);
          }),
        b('Close', () => d.close(), 'primary'),
      ].filter(Boolean),
    );
    if (!d.open) d.showModal();
  }
  $('mediabox').addEventListener('close', () => $('mshow').replaceChildren());
  async function upload(files) {
    const n = A.P.name;
    for (const [i, f] of [...files].entries()) {
      status.textContent = `Uploading ${i + 1} of ${files.length}: ${f.name}`;
      try {
        await api(`projects/${n}/files/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
      } catch (e) {
        toast(`${f.name}: ${e.message}`, true);
      }
    }
    status.textContent = '';
    if (A.P?.name !== n) return;
    A.job();
    load();
  }
  let status;
  function open() {
    name = A.P.name;
    box.replaceChildren(el('h2', '', 'Media'));
    const bar = el('div', 'mediabar'),
      s = el('input'),
      up = el('input'),
      o = el('select'),
      u = el('select'),
      ub = el('button', '', 'Upload'),
      gen = el('button', 'primary', 'Generate');
    s.type = 'search';
    s.placeholder = 'Search files';
    s.id = 'mfind';
    s.setAttribute('aria-label', 'Search files');
    s.value = q;
    s.oninput = () => {
      q = s.value;
      grid();
    };
    o.setAttribute('aria-label', 'Where is it from?');
    o.id = 'morigin';
    o.onchange = () => {
      origin = o.value;
      sources();
      grid();
    };
    u.setAttribute('aria-label', 'Used in the video');
    u.id = 'mused';
    u.append(new Option('Used or not', ''), new Option('Used', 'yes'), new Option('Not used', 'no'));
    u.value = only;
    u.onchange = () => {
      only = u.value;
      grid();
    };
    up.type = 'file';
    up.multiple = true;
    up.hidden = true;
    up.id = 'mup';
    ub.onclick = () => up.click();
    up.onchange = () => {
      const f = [...up.files];
      up.value = '';
      upload(f);
    };
    gen.onclick = () => {
      making = !making;
      panel.hidden = !making;
      if (making) generator();
    };
    bar.append(s, o, u, ub, up, gen);
    const tabs = el('div', 'chips');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Kind');
    for (const [k, t] of TABS) {
      const b = el('button', '', t);
      b.dataset.kind = k;
      b.append(el('small'));
      b.onclick = () => {
        kind = k;
        grid();
      };
      tabs.append(b);
    }
    status = el('p', 'note');
    panel = el('section', 'panel');
    panel.id = 'generate';
    panel.hidden = !making;
    count = el('p', 'dim');
    told = el('p', 'dim');
    told.id = 'mabouts';
    g = el('div', 'assets');
    box.append(bar, panel, status, tabs, told, count, g);
    sources();
    if (making) generator();
    load().catch(e => (count.textContent = e.message));
  }
  box.ondragover = e => {
    if ([...e.dataTransfer.items].some(i => i.kind === 'file')) {
      e.preventDefault();
      box.classList.add('over-files');
    }
  };
  box.ondragleave = e => {
    if (!box.contains(e.relatedTarget)) box.classList.remove('over-files');
  };
  box.ondrop = e => {
    box.classList.remove('over-files');
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      upload(e.dataTransfer.files);
    }
  };
  // ---- generating pictures and clips
  let panel,
    want = { kind: 'image', prompt: '', from: '', seconds: 5, ratio: '', sound: false },
    lists = {},
    quote = 0,
    turn = 0;
  async function generator() {
    const my = ++turn;
    const err = el('p', 'bad'),
      n = A.P.name,
      btn = (t, f, cls) => {
        const b = el('button', cls, t);
        b.onclick = async () => {
          b.disabled = true;
          err.textContent = '';
          try {
            await f();
          } catch (e) {
            err.textContent = e.message;
          } finally {
            b.disabled = false;
          }
        };
        return b;
      },
      row = (...c) => {
        const d = el('div', 'row');
        d.append(...c);
        return d;
      },
      film = A.P.kind === 'footage',
      job = async (cmd, arg) => {
        await post(`projects/${n}/render`, { cmd, arg });
        A.job();
      };
    const s = await api('settings').catch(() => null);
    if (A.P?.name !== n || !panel.isConnected || my !== turn) return;
    const val = k => s?.settings.find(x => x.name === k)?.value,
      K = want.kind,
      set = K === 'image' ? val('images.model') : val('video.model'),
      has = s?.keys.some(
        k => k.set && ['openrouter', 'openrouter.' + (K === 'image' ? 'images' : 'video')].includes(k.name),
      ),
      old = panel.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA';
    panel.replaceChildren(el('h3', '', 'Generate with OpenRouter'));
    panel.firstChild.style.margin = '0 0 8px';
    if (A.P.waiting)
      panel.append(
        row(
          el('span', 'note', `${A.P.waiting} clip${A.P.waiting > 1 ? 's are' : ' is'} paid for but not collected yet.`),
          btn('Collect', () => job('clip', 'resume')),
        ),
      );
    if (!has) {
      const a = el('a', 'button', 'Open Settings');
      a.href = '#settings';
      return panel.append(el('p', 'dim', 'This needs an OpenRouter key.'), row(a), err);
    }
    const kd = el('select');
    kd.setAttribute('aria-label', 'Kind');
    kd.append(new Option('Picture', 'image'), new Option('Video clip', 'clip'));
    kd.value = K;
    kd.onchange = () => {
      want.kind = kd.value;
      want.model = '';
      generator();
    };
    const t = el('textarea');
    t.rows = 3;
    t.value = want.prompt;
    t.setAttribute('aria-label', 'Description');
    t.placeholder =
      K === 'image'
        ? 'A mountain lake at sunrise, thin mist, seen from above, natural light'
        : 'Slow flight over a mountain lake at sunrise, thin mist';
    const cost = el('p', 'dim');
    const M = (lists[K] ??= (
      await api('settings/models/' + (K === 'image' ? 'images' : 'video')).catch(
        e => ((err.textContent = e.message), { models: [] }),
      )
    ).models);
    if (!panel.isConnected || my !== turn) return;
    const ms = el('select');
    ms.id = 'gmodelpick';
    ms.append(
      new Option(set ? `As in Settings: ${M.find(m => m.id === set)?.name || set}` : 'Let the AI decide', ''),
      ...M.map(
        m =>
          new Option(
            m.name + (m.usd ? `, $${+m.usd.toPrecision(2)}${m.per === 'a second' ? ' a second' : ''}` : ''),
            m.id,
          ),
      ),
    );
    ms.value = want.model || '';
    ms.onchange = () => {
      want.model = ms.value;
      generator();
    };
    const m = M.find(m => m.id === (want.model || set)),
      ratios = ((K === 'image' ? m?.parameters?.aspect_ratio?.values : m?.ratios) || ['16:9', '1:1', '9:16']).filter(
        r => /^\d+:\d+$/.test(r),
      ),
      ra = el('select');
    ra.append(...ratios.map(r => new Option(r, r)));
    want.ratio = ratios.includes(want.ratio)
      ? want.ratio
      : film && A.P.format === 'tall' && ratios.includes('9:16')
        ? '9:16'
        : ratios.includes('16:9')
          ? '16:9'
          : ratios[0] || '';
    ra.value = want.ratio;
    const pics = list.filter(f => f.kind === 'image' && !f.external && !/svg$/i.test(f.file) && f.origin !== 'result'),
      from = el('select');
    from.append(new Option('Nothing', ''), ...pics.map(a => new Option(a.name, a.file)));
    from.value = want.from;
    if (from.selectedIndex < 0) from.value = want.from = '';
    const lab = (x, c) => {
        const l = el('label', '', x + ' ');
        l.append(c);
        return l;
      },
      opts = [kd, lab('Model', ms), lab('Shape', ra)];
    if (!m || (K === 'image' ? m.parameters?.input_references : m.frames?.includes('first_frame')))
      opts.push(lab('Start from', from));
    else want.from = '';
    if (K === 'clip') {
      const d = el('select');
      d.append(
        ...(m?.durations || [...new Set(M.flatMap(m => m.durations || []))].sort((a, b) => a - b) || [5])
          .filter(x => x > 0)
          .map(x => new Option(x + ' s', x)),
      );
      d.value = want.seconds;
      if (d.selectedIndex < 0) d.selectedIndex = 0;
      want.seconds = +d.value;
      d.onchange = () => {
        want.seconds = +d.value;
        quoteIt();
      };
      opts.push(lab('Length', d));
      if (m?.sound) {
        const c = el('input');
        c.type = 'checkbox';
        c.checked = want.sound;
        c.onchange = () => {
          want.sound = c.checked;
          quoteIt();
        };
        const l = el('label', '');
        l.append(c, ' With sound');
        opts.push(l);
      }
    }
    const quoteIt = async () => {
      const mine = ++quote;
      if (want.prompt.trim().length < 4) {
        cost.textContent = 'The description is sent to OpenRouter.';
        return;
      }
      try {
        const x = await post(`projects/${n}/estimate`, {
          ...want,
          use: want.model || undefined,
          model: undefined,
          kind: K,
        });
        if (mine === quote) cost.textContent = x.refusal || x.text;
      } catch (e) {
        if (mine === quote) cost.textContent = e.message;
      }
    };
    let tm;
    t.oninput = () => {
      want.prompt = t.value;
      clearTimeout(tm);
      tm = setTimeout(quoteIt, 500);
    };
    ra.onchange = () => {
      want.ratio = ra.value;
      quoteIt();
    };
    from.onchange = () => {
      want.from = from.value;
      quoteIt();
    };
    panel.append(
      row(...opts),
      t,
      cost,
      row(
        btn(
          'Generate',
          async () => {
            const { kind: _, model, ...x } = want;
            await job(K, { ...x, use: model || undefined });
          },
          'primary',
        ),
      ),
      err,
    );
    if (old) t.focus();
    quoteIt();
  }
  return {
    open,
    load,
    refresh() {
      if (box.hidden) return;
      if (name !== A.P?.name) return open();
      load().catch(() => {});
      if (A.P.waiting !== undefined && making && !panel.contains(document.activeElement)) generator();
    },
  };
}
