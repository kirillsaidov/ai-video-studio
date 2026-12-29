// Tracks: the list of media, the source window, the transcript and adding footage
import { at, clock } from '/engine/layout.mjs';
import { ask } from '/studio/ui.js';
export function mediaList(tl) {
  const { root, q, el, button, scripted, file, go, A, note, media, screen, edit, reload, api, url, post, $ } = tl;

  // ---- footage and transcript
  root.querySelectorAll('[data-tab]').forEach(
    b =>
      (b.onclick = () => {
        tl.tab = b.dataset.tab;
        root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b));
        lib();
      }),
  );
  q('.libfind input').oninput = e => {
    tl.find = e.target.value.toLowerCase();
    lib();
  };
  // Media that is ready for the timeline first, then other files of the project
  function lib() {
    q('.libfind').hidden = tl.tab === 'text';
    if (tl.tab === 'text') return text();
    const box = q('.libbody'),
      keep = box.scrollTop,
      r = el('div', 'row');
    r.append(button(scripted() ? 'Add media' : 'Add footage', browse, Object.keys(tl.V.media).length ? '' : 'primary'));
    box.replaceChildren(r);
    const ul = el('ul', 'media'),
      hit = s => !tl.find || s.toLowerCase().includes(tl.find),
      card = (f, pic, label, about, open, add) => {
        const li = el('li'),
          b = el('button');
        if (pic) {
          const i = el('img');
          i.src = pic;
          i.alt = '';
          i.draggable = false;
          b.append(i);
        } else b.append(el('i', '', f.kind === 'audio' ? '♪' : ''));
        const d = el('span', '', label);
        d.append(el('small', 'dim', about));
        b.append(d);
        b.onclick = open;
        if (add) b.ondblclick = add;
        b.draggable = true;
        b.ondragstart = e => {
          e.dataTransfer.setData('text/x-media', JSON.stringify(f));
          e.dataTransfer.effectAllowed = 'copy';
        };
        li.append(b);
        ul.append(li);
        return b;
      };
    for (const [id, m] of Object.entries(tl.V.media)) {
      if (!hit(id + ' ' + m.file)) continue;
      card(
        { id, file: m.file, kind: m.kind },
        m.kind !== 'audio' && m.ready ? file(id, 'thumb.jpg') : '',
        id,
        [
          m.kind === 'image' ? 'Photo' : clock(m.duration),
          m.hdr ? 'HDR' : '',
          m.generated ? 'Generated' : '',
          m.words ? 'Transcript' : '',
        ]
          .filter(Boolean)
          .join(', '),
        () => openSource(id),
        () => m.kind !== 'audio' && !scripted() && go({ op: 'add', src: id }, true),
      ).classList.toggle('on', tl.src?.id === id);
    }
    const have = new Set(Object.values(tl.V.media).map(m => m.file));
    for (const f of tl.files) {
      if (
        have.has(f.file) ||
        f.external ||
        !['video', 'image', 'audio'].includes(f.kind) ||
        ['result', 'recording'].includes(f.origin) ||
        /\.svg$/i.test(f.file) ||
        !hit(f.name)
      )
        continue;
      card(
        { file: f.file, kind: f.kind, name: f.name },
        f.kind === 'image' ? `/videos/${A.P.name}/${f.file}` : '',
        f.name,
        f.origin === 'music' && f.used ? 'Background music' : 'Not on the timeline yet',
        () => tl.place(f).catch(e => note(e.message, true)),
      );
    }
    box.append(ul);
    box.scrollTop = keep;
  }
  function openSource(id, clip) {
    if (tl.playing) tl.stop();
    const m = media(id),
      s = q('.source');
    tl.src = { id, a: clip?.in ?? 0, b: clip?.out ?? (m.duration || 4) };
    s.hidden = false;
    screen.hidden = true;
    const v = m.kind === 'image' ? el('img') : el(m.kind === 'audio' ? 'audio' : 'video');
    v.src = file(id, { image: 'proxy.jpg', audio: 'proxy.m4a', video: 'proxy.mp4' }[m.kind]);
    if (m.kind !== 'image') {
      v.controls = true;
      v.currentTime = tl.src.a;
    }
    const r = el('div', 'row'),
      span = el('span', 'dim'),
      say = () => (span.textContent = m.kind === 'image' ? '' : `${clock(tl.src.a)} to ${clock(tl.src.b)}`);
    say();
    if (m.kind !== 'image')
      r.append(
        button('Start here', () => {
          tl.src.a = Math.min(v.currentTime, tl.src.b - 0.1);
          if (tl.src.a < 0) tl.src.a = 0;
          say();
        }),
        button('End here', () => {
          tl.src.b = Math.max(v.currentTime, tl.src.a + 0.1);
          say();
        }),
        span,
      );
    const now = () => (m.kind === 'image' ? {} : { in: tl.src.a, out: tl.src.b });
    if (m.kind !== 'audio' && !scripted())
      r.append(
        button(
          'Add to video',
          () => {
            const x = now();
            closeSource();
            return edit({ op: 'add', src: id, ...x }, true);
          },
          'primary',
        ),
      );
    if (tl.L.clips.length)
      r.append(
        button(m.kind === 'audio' ? 'Add sound here' : 'Place over the video', () => {
          const x = now();
          closeSource();
          return edit(
            {
              op: m.kind === 'audio' ? 'sound' : 'picture',
              src: id,
              time: tl.t,
              ...(x.out ? { in: x.in, dur: x.out - x.in } : {}),
            },
            true,
          );
        }),
      );
    r.append(
      el('span', 'grow'),
      button('Remove from project', async () => {
        const f = tl.V.media[id].file,
          x = await A.act('files.delete', { project: A.P.name, file: f });
        if (!x.confirm || !(await ask(x.danger, { title: 'Remove from the project?', yes: 'Remove', danger: true })))
          return;
        await A.act('files.delete', { project: A.P.name, file: f, confirm: true });
        closeSource();
        await reload();
      }),
      button('Close', closeSource),
    );
    s.replaceChildren(v, r);
    if (tl.tab === 'media') lib();
  }
  function closeSource() {
    if (!tl.src) return;
    tl.src = null;
    const s = q('.source');
    s.querySelector('video,audio')?.pause();
    s.replaceChildren();
    s.hidden = true;
    screen.hidden = false;
    tl.fit();
    if (tl.tab === 'media' && tl.V) lib();
  }
  async function text() {
    const box = q('.libbody'),
      c = (tl.sel && tl.L.clips.find(c => c.id === tl.sel)) || at(tl.L, tl.t)?.clip;
    if (!c) {
      box.replaceChildren(el('p', 'dim', 'Add a clip first.'));
      return;
    }
    const id = c.src,
      m = media(id);
    if (!m.audio) {
      box.replaceChildren(el('p', 'dim', 'This clip has no sound.'));
      return;
    }
    if (!m.words) {
      const r = el('div', 'row');
      if (tl.V.listen === 'off') {
        const a = el('a', 'button', 'Set up speech recognition');
        a.href = '#settings';
        r.append(a);
      } else
        r.append(
          button('Find the words', () => listen(id)),
          button('In all footage', () => listen()),
        );
      box.replaceChildren(
        el(
          'p',
          'dim',
          tl.V.listen === 'off'
            ? 'With speech recognition you can find what was said, cut by text, and get captions. It is off.'
            : `No transcript of ${id} yet.`,
        ),
        r,
      );
      return;
    }
    const T =
      tl.words[id] && tl.words[id].v === tl.V.edit.version
        ? tl.words[id]
        : (tl.words[id] = { ...(await api(url('transcripts/' + id))), v: tl.V.edit.version });
    if (tl.tab !== 'text') return;
    const d = el('div', 'words');
    d.dataset.clip = c.id;
    T.words.forEach((w, i) => {
      const s = el('span', w.start >= c.in - 0.01 && w.end <= c.out + 0.01 ? '' : 'off', w.word);
      s.dataset.i = i;
      s.onclick = () => {
        if (getSelection().isCollapsed && !s.classList.contains('off'))
          tl.seek(c.start + (w.start - c.in) / (c.speed || 1) + 0.01);
      };
      d.append(s, ' ');
    });
    const cut = button('Cut selected words', async () => {
        const x = range();
        if (!x) throw Error('Select words in the text first.');
        const a = T.words[x[0]],
          b = T.words[x[1]],
          p = T.words[x[0] - 1],
          n = T.words[x[1] + 1],
          mid = (u, v) => (u + v) / 2;
        getSelection().removeAllRanges();
        await edit({
          op: 'cut',
          id: c.id,
          from: Math.max(c.in, p ? Math.max(a.start - 0.15, mid(p.end, a.start)) : a.start - 0.1),
          to: Math.min(c.out, n ? Math.min(b.end + 0.15, mid(b.end, n.start)) : b.end + 0.1),
        });
      }),
      r = el('div', 'row');
    const range = () => {
      const s = getSelection();
      if (s.isCollapsed) return null;
      const x = [...d.children]
        .filter(e => s.containsNode(e, true) && !e.classList.contains('off'))
        .map(e => +e.dataset.i);
      return x.length ? [x[0], x.at(-1)] : null;
    };
    r.append(
      cut,
      button('Correct text', () => {
        const a = el('textarea');
        a.rows = 14;
        a.value = T.words.map(w => w.word).join(' ');
        const s = el('div', 'row');
        s.append(
          button(
            'Save',
            async () => {
              await post(url('transcripts/' + id), { text: a.value });
              delete tl.words[id];
              await reload();
              lib();
            },
            'primary',
          ),
          button('Cancel', lib),
        );
        box.replaceChildren(a, s);
      }),
    );
    box.replaceChildren(
      el(
        'p',
        'dim',
        `${c.src}. Select words to cut them from the video.${T.guessed ? ' Word times are estimated, so listen to a cut afterwards.' : ''}`,
      ),
      r,
      d,
    );
    spoken();
  }
  function spoken() {
    const d = q('.words'),
      c = d && tl.L.clips.find(c => c.id === d.dataset.clip),
      T = c && tl.words[c.src];
    if (!T) return;
    const s = c.in + (tl.t - c.start) * (c.speed || 1);
    [...d.children].forEach((e, i) =>
      e.classList.toggle('now', tl.t >= c.start && tl.t < c.end && s >= T.words[i].start && s < T.words[i].end),
    );
  }
  async function listen(id) {
    let text = '';
    if (tl.V.listen === 'openrouter') {
      const x = await post(url('estimate'), { kind: 'transcribe', id });
      if (x.refusal) throw Error(x.refusal);
      text = `The sound is sent to OpenRouter. ${x.text} Continue?`;
    }
    if (text && !(await ask(text, { title: 'Find the words' }))) return;
    await post(url('render'), { cmd: 'transcribe', ...(id ? { arg: id } : {}) });
    A.job();
  }
  // ---- add footage
  let sub = '';
  async function browse() {
    $('fbox').showModal();
    $('ferr').textContent = '';
    await folder(sub);
  }
  async function folder(s) {
    sub = s;
    const x = A.rights().folders ? await api('footage?sub=' + encodeURIComponent(s)) : { items: [], own: true },
      ul = $('flist');
    $('fnote').textContent = x.folder
      ? `${x.folder}${s ? '/' + s : ''}`
      : x.own
        ? 'Upload your own files. The shared footage folder is open only to users with that right.'
        : 'Set FOOTAGE_DIR in .env to choose from your footage folder here. Until then, upload files.';
    ul.replaceChildren();
    if (s) {
      const b = el('button', '', 'Back');
      b.onclick = () => folder(s.split('/').slice(0, -1).join('/'));
      const li = el('li');
      li.append(b);
      ul.append(li);
    }
    for (const f of x.items) {
      const li = el('li'),
        b = el('button', '', f.name + (f.dir ? '/' : ''));
      if (f.dir) b.onclick = () => folder(f.path);
      else b.onclick = () => add(f.path);
      li.append(b);
      if (f.dir) {
        const a = el('button', '', 'Add all');
        a.onclick = () => add(f.path);
        li.append(a);
      }
      ul.append(li);
    }
    if (x.folder && !x.items.length) ul.append(el('li', 'dim', 'No videos, photos or sounds here.'));
  }
  async function add(f) {
    try {
      await post(url('render'), { cmd: 'media', arg: f });
      $('fbox').close();
      A.job();
    } catch (e) {
      $('ferr').textContent = e.message;
    }
  }
  $('fclose').onclick = () => $('fbox').close();
  $('fup').onchange = async () => {
    const files = [...$('fup').files],
      home = A.P.name,
      into = scripted() ? 'files' : 'media';
    $('ferr').textContent = '';
    try {
      const out = [];
      for (const [i, f] of files.entries()) {
        $('fnote').textContent = `Uploading ${i + 1} of ${files.length}: ${f.name}`;
        out.push(
          (await api(`projects/${home}/${into}/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }))
            .file,
        );
      }
      if (A.P?.name !== home) return;
      if (scripted()) {
        $('fbox').close();
        A.job();
      } else await add(out.length === 1 ? out[0] : 'footage');
    } catch (e) {
      $('ferr').textContent = e.message;
    } finally {
      $('fup').value = '';
    }
  };
  return { closeSource, lib, openSource, spoken };
}
