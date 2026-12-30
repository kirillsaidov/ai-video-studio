// Tracks: what can be done with the chosen things; buttons, keys and menus all come here
import { ask, el, iconButton, menu, point, toast, whenUp } from '/studio/ui.js';
import { at } from '/engine/layout.mjs';
export function menus(tl) {
  const {
    tracks,
    chosen,
    fixed,
    note,
    go,
    isOver,
    say,
    raw,
    splittable,
    within,
    trackOf,
    A,
    q,
    marks,
    scripted,
    scroll,
    choose,
    item,
    size0,
    ruler,
    undo,
    draw,
    reload,
    api,
    edit,
    base,
    root,
  } = tl;

  // ---- what can be done with the chosen things: buttons, keys and the menus all come here
  const timeAt = e =>
    Math.max(0, Math.min(tl.L.duration - 0.05, (e.clientX - tracks.getBoundingClientRect().left) / tl.zoom));
  async function remove(close) {
    const l = chosen(),
      said = l.filter(o => o.type === 'said'),
      rest = l.filter(o => o.type !== 'said' && !fixed(o));
    if (!said.length && !rest.length) return l.length && note('The scenes follow the script. Change them there.');
    if (
      rest.length &&
      !(await go(
        rest
          .filter(o => !isOver(o) || !rest.some(c => c.id === o.clip))
          .sort((a, b) => b.start - a.start)
          .map(o => ({ op: 'remove', id: o.id, ...(close === true && isOver(o) ? { close: true } : {}) })),
      ))
    )
      return;
    if (said.length && !(await say(said))) return;
    toast(l.length > 1 ? `${l.length} things deleted. Undo brings them back.` : 'Deleted. Undo brings it back.');
  }
  const copy = () => {
    const l = chosen().filter(o => !fixed(o) && o.type !== 'said');
    if (!l.length) return;
    const from = Math.min(...l.map(o => o.start));
    tl.clip = l.map(o => ({ item: structuredClone(raw(o.id)), at: o.start - from, clip: !o.type }));
    note(tl.clip.length > 1 ? `${tl.clip.length} things copied.` : 'Copied.');
  };
  const paste = (time = tl.t, track) => {
    if (!tl.clip.length) return;
    const c = at(tl.L, time)?.clip;
    // Clips are put in right after the one at the cursor, so the last one goes first
    const clips = tl.clip.filter(x => x.clip);
    if (c) clips.reverse();
    return go(
      [...clips, ...tl.clip.filter(x => !x.clip)].map(x =>
        x.clip
          ? { op: 'paste', item: x.item, ...(c ? { after: c.id } : {}) }
          : {
              op: 'paste',
              item: x.item,
              time: Math.min(tl.L.duration - 0.05, time + x.at),
              ...(track && tl.clip.length === 1 ? { track } : {}),
            },
      ),
      true,
    );
  };
  // How something looks and sounds, without what it says, shows and where it lies
  const OWN = new Set(
      'id type clip offset dur track text sub src in out file about chapter whole kind scene start end z index length hidden muted title toX toY'.split(
        ' ',
      ),
    ),
    looksOf = o => Object.fromEntries(Object.entries(raw(o.id) || {}).filter(([k]) => !OWN.has(k))),
    copyLook = () => {
      const o = chosen().find(o => !fixed(o) && o.type !== 'said');
      if (!o) return;
      tl.look = { type: o.type, x: looksOf(o) };
      note('Properties copied. Choose another thing of this kind and paste them.');
    },
    alike = () => (tl.look ? chosen().filter(o => o.type === tl.look.type && !fixed(o)) : []),
    pasteLook = () => {
      const l = alike();
      if (l.length)
        return go(
          l.map(o => ({
            op: 'set',
            id: o.id,
            ...Object.fromEntries(Object.keys(looksOf(o)).map(k => [k, null])),
            ...tl.look.x,
          })),
        );
    };
  const copies = () => {
      const l = chosen().filter(o => !fixed(o) && o.type !== 'said' && !(o.whole && o.type === 'captions'));
      if (l.length)
        return go(
          l.map(o => ({ op: 'duplicate', id: o.id })),
          true,
        );
    },
    split = () => {
      const l = splittable();
      if (l.length) return go(l.map(o => ({ op: 'split', id: o.id, time: tl.t })));
    },
    trim = async side => {
      const l = chosen().filter(o => within(o) && !fixed(o)),
        v = l.filter(o => o.type === 'said'),
        x = l.filter(o => o.type !== 'said');
      if (x.length) await go(x.map(o => ({ op: 'trim', id: o.id, side, time: tl.t })));
      for (const o of v)
        await say(o, { keep: side === 'start' ? [tl.t - o.start, o.end - o.start] : [0, tl.t - o.start] });
    };
  const elsewhere = (at, l) => {
    const kind = trackOf(l[0].track)?.kind;
    menu(at, [
      ...tl.V.edit.tracks
        .filter(x => x.kind === kind && !l.every(o => o.track === x.id))
        .map(x => ({ text: x.name, off: x.locked, run: () => go(l.map(o => ({ op: 'set', id: o.id, track: x.id }))) })),
      null,
      { text: 'New track', run: () => go(l.map(o => ({ op: 'set', id: o.id, track: 'new' }))) },
      !scripted() &&
        l.length === 1 &&
        l[0].type === 'picture' && {
          text: 'Main row (joined clips)',
          off: base('video').locked,
          run: () => go({ op: 'move', id: l[0].id, track: 'main' }, true),
        },
    ]);
  };
  // A clip leaves the main row; the row closes up
  const lift = (at, o) =>
    menu(at, [
      ...tl.V.edit.tracks
        .filter(x => x.kind === 'visual' && x.id !== 'main')
        .map(x => ({
          text: x.name,
          off: x.locked,
          run: () => go({ op: 'move', id: o.id, track: x.id, time: o.start }, true),
        })),
      null,
      { text: 'New track', run: () => go({ op: 'move', id: o.id, track: 'new', time: o.start }, true) },
    ]);
  function itemMenu(at) {
    const c = tl.cmd,
      l = chosen(),
      o = l[0];
    if (!o) return;
    const one = l.length === 1;
    if (one && fixed(o))
      return menu(at, [
        { text: 'Record this scene', run: () => A.scene(o.index) },
        c.item('paste'),
        c.item('splitAll'),
        null,
        { text: 'Size and place of the scenes', run: () => mainProps() },
      ]);
    const said = l.every(o => o.type === 'said'),
      over = l.filter(isOver),
      same = over.length === l.length && new Set(over.map(o => trackOf(o.track)?.kind)).size === 1;
    const heard = one && tl.heard(o),
      fades = !!(o.fadeIn || o.fadeOut);
    menu(at, [
      ...(said
        ? []
        : [
            c.item('cut'),
            c.item('copy'),
            c.item('paste'),
            c.item('copies'),
            null,
            c.item('copyLook'),
            c.item('pasteLook'),
            null,
            c.item('split'),
          ]),
      c.item('trimStart'),
      c.item('trimEnd'),
      same && { text: 'Move to track', run: () => elsewhere(at, over) },
      one && !o.type && { text: 'Move to another track', off: tl.L.clips.length < 2, run: () => lift(at, o) },
      heard &&
        (fades
          ? { text: 'No fades', run: () => go({ op: 'set', id: o.id, fadeIn: 0, fadeOut: 0 }) }
          : { text: 'Fade in and out', run: () => go({ op: 'set', id: o.id, fadeIn: 1, fadeOut: 2 }) }),
      one &&
        o.type === 'music' &&
        !o.whole && { text: 'Stretch over the whole video', run: () => go({ op: 'set', id: o.id, whole: true }) },
      one && said && { text: 'Record again', run: () => A.scene(o.index, o.line) },
      c.item('several', { text: tl.several ? 'Choose one at a time' : 'Choose several' }),
      one && {
        text: 'Properties',
        run: () => {
          const p = q('.props');
          p.scrollIntoView({ block: 'nearest' });
          p.querySelector('textarea,input,button')?.focus();
        },
      },
      null,
      c.item('remove', { text: said ? 'Delete recording' : 'Delete', danger: true }),
      over.length === l.length && c.item('close', { danger: true }),
    ]);
  }
  const mainProps = () => {
    tl.sel = null;
    tl.more.clear();
    tl.row = 'main';
    marks();
    q('.props').scrollIntoView({ block: 'nearest' });
  };
  async function rename(tr) {
    const v = await ask('', { title: 'Name of the track', input: 'Name', value: tr.name, yes: 'Save' });
    if (v) go({ op: 'track-set', id: tr.id, name: String(v) });
  }
  function trackMenu(at, tr) {
    const l = tl.V.edit.tracks,
      i = l.indexOf(tr),
      same = l.filter(x => x.kind === tr.kind),
      k = same.indexOf(tr),
      n = tl.L.over.filter(o => o.track === tr.id).length,
      c = tl.cmd,
      main = tr.id === 'main',
      flags = main ? base('video') : tr;
    tl.row = tr.id;
    menu(at, [
      !main && { text: 'Rename', run: () => rename(tr) },
      c.item('trackUp', { text: 'Move up', off: !k }),
      c.item('trackDown', { text: 'Move down', off: k === same.length - 1 }),
      { text: 'Add a track above', run: () => go({ op: 'track-add', kind: tr.kind, index: i }) },
      null,
      tr.kind === 'visual' && c.item('hide', { text: flags.hidden ? 'Show' : 'Hide' }),
      !(main && scripted()) && c.item('mute', { text: flags.muted ? 'Turn the sound on' : 'Mute' }),
      !(main && scripted()) &&
        c.item('solo', { text: tl.solo.has(tr.id) ? 'Listen to all tracks again' : 'Listen to this track alone' }),
      !(main && scripted()) && c.item('lock', { text: flags.locked ? 'Unlock' : 'Lock' }),
      main && scripted() && { text: 'Size and place', run: mainProps },
      !main && {
        text: 'Choose everything on it',
        off: !n,
        run: () => {
          tl.more = new Set(tl.L.over.filter(o => o.track === tr.id).map(o => o.id));
          tl.sel = [...tl.more][0];
          marks();
        },
      },
      !main && null,
      !main && {
        text: 'Delete track',
        danger: true,
        off: tr.locked,
        run: async () => {
          if (await go({ op: 'track-remove', id: tr.id }))
            toast(
              n
                ? `Track deleted with ${n} thing${n === 1 ? '' : 's'} on it. Undo brings it back.`
                : 'Track deleted. Undo brings it back.',
            );
        },
      },
    ]);
  }
  const library = () => {
      if (tl.tab !== 'media') q('[data-tab=media]').click();
      if (getComputedStyle(q('.lib')).position === 'fixed') tl.$('libbtn').querySelector('button')?.click();
      setTimeout(() => q('.libfind input').focus());
      note('Drag something from the list to a track, or open it there.');
    },
    voiceMenu = at => {
      const v = base('voice');
      tl.row = 'voice';
      menu(at, [
        tl.cmd.item('mute', { text: v.muted ? 'Turn the sound on' : 'Mute' }),
        tl.cmd.item('solo', {
          text: tl.solo.has('voice') ? 'Listen to all tracks again' : 'Listen to this track alone',
        }),
      ]);
    };
  const NEW = () => [
    ['Video or picture', { run: library }],
    ['Sound', { run: library, sound: true }],
    ['Music', { run: () => A.view('music'), sound: true }],
    null,
    ['Title', { op: 'title', text: 'Title', dur: 3 }],
    ['Text', { op: 'text', text: 'Text' }],
    ['Name plate', { op: 'lower', text: 'Name', sub: 'What this person does' }],
    ['Callout', { op: 'callout', text: 'Look here' }],
    null,
    ['Rectangle', { op: 'shape', shape: 'rect' }],
    ['Circle', { op: 'shape', shape: 'circle' }],
    ['Line', { op: 'shape', shape: 'line' }],
    ['Arrow', { op: 'shape', shape: 'arrow' }],
    null,
    ['Highlight an area', { op: 'highlight' }],
    ['Blur an area', { op: 'blur' }],
    ['Background color', { op: 'background' }],
    ['Captions', { op: 'captions' }],
    ...(scripted() ? [] : [null, ['Voice-over', { op: 'voice', text: 'What you want to say here.' }]]),
  ];
  const adder = (at, time = tl.t, track) =>
    menu(
      at,
      NEW()
        .filter(x => !x || !track || (track.kind === 'sound') === (!!x[1].sound || x[1].op === 'voice'))
        .filter((x, i, l) => x || (i && l[i - 1] && l.slice(i).some(Boolean)))
        .map(
          x =>
            x &&
            (x[1].run
              ? { text: x[0], run: x[1].run }
              : {
                  text: x[0],
                  off: x[1].op === 'captions' && tl.V.edit.over.some(o => o.whole),
                  run: () =>
                    go(
                      {
                        ...x[1],
                        ...(x[1].op === 'captions' ? {} : { time: Math.min(time, tl.L.duration - 0.05) }),
                        ...(track && (track.kind === 'sound') === (x[1].op === 'voice') ? { track: track.id } : {}),
                      },
                      x[1].op === 'captions' ? 'stay' : true,
                    ),
                }),
        ),
    );
  const newTrackMenu = at => {
    const have = new Set(tl.V.edit.tracks.map(t => t.name)),
      free = n => {
        let k = 1;
        while (have.has(k > 1 ? `${n} ${k}` : n)) k++;
        return k > 1 ? `${n} ${k}` : n;
      },
      add = (text, kind, name) => ({
        text,
        run: async () => {
          const x = await go({ op: 'track-add', kind, name: free(name) });
          if (!x) return;
          tl.row = x.ids.at(-1);
          marks();
          root.querySelector(`.names [data-track="${tl.row}"]`)?.scrollIntoView({ block: 'nearest' });
        },
      });
    menu(at, [
      add('Video and pictures', 'visual', 'Video'),
      add('Text and shapes', 'visual', 'Text'),
      null,
      add('Sound', 'sound', 'Sound'),
      add('Music', 'sound', 'Music'),
    ]);
  };
  const dots = iconButton('more', 'More for what is chosen', () => itemMenu(dots));
  q('.moreat').append(dots);
  q('.add').onclick = e => adder(e.currentTarget);
  q('.addtrack').onclick = e => newTrackMenu(e.currentTarget);
  // A finger held in one place opens the same menu when it is lifted. Not every browser on a phone does that by itself.
  let finger = null;
  const letGo = () => {
    clearTimeout(finger?.timer);
    finger = null;
  };
  scroll.addEventListener(
    'pointerdown',
    e => {
      letGo();
      tl.held = false;
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      const { target, clientX, clientY } = e;
      finger = { x: clientX, y: clientY };
      finger.timer = setTimeout(() => {
        tl.held = true;
        target.closest('.block')?.classList.add('held');
        target.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, buttons: 1 }),
        );
      }, 500);
    },
    true,
  );
  scroll.addEventListener(
    'pointermove',
    e => finger && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 8 && letGo(),
    true,
  );
  for (const k of ['pointerup', 'pointercancel']) scroll.addEventListener(k, letGo, true);
  scroll.addEventListener(
    'contextmenu',
    e => {
      if (!finger || !e.isTrusted) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  scroll.oncontextmenu = e => {
    if (!tl.L?.clips.length) return;
    e.preventDefault();
    if (tl.playing) tl.stop();
    const b = e.target.closest('.block'),
      p = point(e, scroll);
    const time = timeAt(e);
    if (b) {
      if (!tl.more.has(b.dataset.id)) choose(b.dataset.id);
      if (!within(item(b.dataset.id))) tl.seek(time);
      return whenUp(e, () => itemMenu(p));
    }
    tl.seek(time);
    const row = trackOf(e.target.closest('.lane')?.dataset.track),
      tr = row?.id === 'main' ? undefined : row;
    whenUp(e, () =>
      menu(p, [
        tl.cmd.item('paste', { off: !tl.clip.length || tr?.locked, run: () => paste(time, tr?.id) }),
        { text: 'Add here', off: tr?.locked, run: () => adder(p, time, tr) },
        null,
        ...(tr ? [{ text: `Track "${tr.name}"`, run: () => trackMenu(p, tr) }] : []),
        { text: 'Add track', run: () => newTrackMenu(p) },
        null,
        tl.cmd.item('splitAll'),
        tl.cmd.item('mark'),
        tl.cmd.item('fitAll'),
      ]),
    );
  };
  q('.names').oncontextmenu = e => {
    const tr = trackOf(e.target.closest('.name')?.dataset.track);
    if (!tr && !e.target.closest('.name')) return;
    e.preventDefault();
    whenUp(e, () => (tr ? trackMenu(point(e), tr) : voiceMenu(point(e))));
  };
  q('.zoom').oninput = e => zoomTo(+e.target.value);
  scroll.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(tl.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX);
    },
    { passive: false },
  );
  q('.play').onclick = tl.play;
  q('.undo').onclick = () => undo();
  q('.redo').onclick = () => undo(true);
  q('.split').onclick = split;
  q('.del').onclick = () => remove();
  q('.format').onchange = e => go({ op: 'format', value: e.target.value });
  q('.which select').onchange = e => {
    tl.size = e.target.value;
    draw();
  };
  // ---- putting media on a track: from the library, the Media page or the computer
  async function prepared(f) {
    const known = () =>
      Object.entries(tl.V.media).find(([k, m]) => (f.id ? k === f.id : m.file === f.file) && m.ready)?.[0];
    if (known()) return known();
    note(`Preparing ${f.name || f.file}.`);
    await A.act('media.add', { project: A.P.name, file: f.file });
    A.job();
    for (let i = 0; i < 2400; i++) {
      await new Promise(r => setTimeout(r, 500));
      const n = A.P?.name;
      if (n !== tl.name) throw Error('');
      await reload();
      if (known()) {
        note('');
        return known();
      }
      const j = await api('job?project=' + encodeURIComponent(n));
      if (j?.state === 'failed') throw Error(j.error);
    }
    throw Error('This takes too long.');
  }
  async function place(f, { time = tl.t, lane = '', index, track } = {}) {
    if (!tl.V || (!tl.L.clips.length && (scripted() || f.kind === 'audio')))
      throw Error(scripted() ? 'Write the script first.' : 'Add a clip first.');
    // On a music track it gets quieter under the voice; on a sound track it stays as it is
    const lane0 = trackOf(track);
    if (
      f.kind === 'audio' &&
      /^(audio|assets|footage)\//.test(f.file) &&
      lane0 &&
      !lane0.locked &&
      (/^music\b/i.test(lane0.name) || tl.L.over.some(o => o.track === track && o.type === 'music'))
    ) {
      const about = f.name || f.file.split('/').pop(),
        song = tl.files.find(x => x.file === f.file)?.duration;
      return edit(
        {
          op: 'music',
          file: f.file,
          about,
          time,
          ...(song ? { dur: Math.min(song, tl.L.duration - time) } : {}),
          track,
        },
        true,
      );
    }
    const id = await prepared(f),
      over = scripted() || (lane && lane !== 'video'),
      tr = trackOf(track),
      on = tr && !tr.locked && (tr.kind === 'sound') === (f.kind === 'audio') ? { track } : {};
    return edit(
      f.kind === 'audio'
        ? { op: 'sound', src: id, time, ...on }
        : over
          ? { op: 'picture', src: id, time, ...on }
          : { op: 'add', src: id, ...(index !== undefined ? { index } : {}) },
      true,
    );
  }
  const takes = e => [...e.dataTransfer.types].some(x => x === 'text/x-media' || x === 'Files');
  scroll.ondragover = e => {
    if (!takes(e)) return;
    e.preventDefault();
    tl.unmark();
    const l = e.target.closest('.lane');
    l?.classList.add('over');
  };
  scroll.ondragleave = e => {
    if (!scroll.contains(e.relatedTarget)) tl.unmark();
  };
  scroll.ondrop = async e => {
    if (!takes(e)) return;
    e.preventDefault();
    tl.unmark();
    const time = Math.max(
        0,
        Math.min(Math.max(0, tl.L.duration - 0.05), (e.clientX - tracks.getBoundingClientRect().left) / tl.zoom),
      ),
      lane = e.target.closest('.lane')?.dataset.lane || '',
      track = e.target.closest('.lane')?.dataset.track,
      index = tl.L.clips.filter(c => (c.start + c.end) / 2 < time).length,
      raw = e.dataTransfer.getData('text/x-media'),
      drops = [...e.dataTransfer.files],
      home = A.P.name;
    try {
      if (raw) await place(JSON.parse(raw), { time, lane, index, track });
      else
        for (const f of drops) {
          note(`Uploading ${f.name}.`);
          const r = await api(`projects/${home}/files/upload?name=${encodeURIComponent(f.name)}`, {
            method: 'POST',
            body: f,
          });
          if (A.P?.name === home && !['document', 'model'].includes(r.kind))
            await place({ file: r.file, kind: r.kind, name: f.name }, { time, lane, index, track });
        }
    } catch (x) {
      if (x.message) note(x.message, true);
    }
  };
  // ---- the commands: what each one does, and when it is not possible
  const some = () => !chosen().some(o => !fixed(o) && o.type !== 'said'),
    row = () => (tl.row === 'voice' ? { id: 'voice', kind: 'sound', ...base('voice') } : trackOf(tl.row)),
    flag = k => {
      const t = row();
      if (!t) return note('Choose a track first: click its name or something on it.');
      const f = t.id === 'main' ? base('video') : t;
      if ((t.id === 'voice' && k !== 'muted') || (t.id === 'main' && scripted() && k !== 'hidden')) return;
      if (k === 'hidden' && t.kind === 'sound') k = 'muted';
      return go({ op: 'track-set', id: t.id, [k]: !f[k] });
    },
    order = by => {
      const t = row(),
        same = t && tl.V.edit.tracks.filter(x => x.kind === t.kind);
      if (same && t.id !== 'voice') return tl.moveTrack(t, same.findIndex(x => x.id === t.id) + by);
    },
    edges = () =>
      [
        0,
        tl.L.duration,
        ...tl.marks0().map(m => m.at),
        ...tl.L.clips.concat(tl.L.over, tl.pieces()).flatMap(o => [o.start, o.end]),
      ].toSorted((a, b) => a - b),
    nudge = by => {
      const l = chosen().filter(isOver);
      if (l.length)
        return go(
          l.map(o => ({
            op: 'set',
            id: o.id,
            time: Math.max(0, Math.min(tl.L.duration - 0.05, o.start + by * frame())),
          })),
        );
    },
    frame = () => 1 / (tl.V.edit.fps || 30),
    ROWS = ['low', 'normal', 'tall'];
  // Larger or smaller around a place that stays where it is
  function zoomTo(z, x = scroll.getBoundingClientRect().left + tl.t * tl.zoom - scroll.scrollLeft) {
    const left = scroll.getBoundingClientRect().left,
      time = (x - left + scroll.scrollLeft) / tl.zoom;
    tl.zoom = Math.max(0.3, Math.min(200, z));
    localStorage.zoom = tl.zoom;
    q('.zoom').value = tl.zoom;
    size0();
    ruler();
    tl.head();
    scroll.scrollLeft = time * tl.zoom - (x - left);
    tl.soon();
  }
  function help() {
    const d = el('dialog', 'question keys'),
      m = el('menu'),
      b = el('button', 'primary', 'Close');
    b.onclick = () => d.close();
    d.onclose = () => d.remove();
    m.append(b);
    d.append(
      el('h2', '', 'Shortcuts of the tracks'),
      tl.cmd.list(),
      el(
        'p',
        'dim',
        'With the mouse: drag over an empty place to choose several things. Shift adds more. Ctrl and the wheel zoom. Drag the name of a track to move it. Hold Alt while dragging to turn snapping around.',
      ),
      m,
    );
    document.body.append(d);
    d.showModal();
  }
  tl.cmd = tl.commands(
    {
      play: () => tl.play(),
      back: () => tl.seek(tl.t - frame()),
      ahead: () => tl.seek(tl.t + frame()),
      back1: () => tl.seek(tl.t - 1),
      ahead1: () => tl.seek(tl.t + 1),
      before: () => tl.seek(edges().findLast(x => x < tl.t - 0.01) ?? 0),
      after: () => tl.seek(edges().find(x => x > tl.t + 0.01) ?? tl.L.duration),
      first: () => tl.seek(0),
      last: () => tl.seek(tl.L.duration),
      all: () => {
        tl.more = new Set(tl.L.over.map(o => o.id).concat(scripted() ? [] : tl.L.clips.map(c => c.id)));
        tl.sel = [...tl.more][0] || null;
        marks();
      },
      none: () => {
        tl.several = false;
        choose(null);
      },
      several: () => {
        tl.several = !tl.several;
        note(tl.several ? 'Every click now adds one more thing. Press Esc to stop.' : '');
      },
      cut: () => {
        copy();
        remove();
      },
      copy,
      paste: () => paste(),
      copies,
      copyLook,
      pasteLook,
      split,
      splitAll: () => go({ op: 'split', time: tl.t, all: true }),
      trimStart: () => trim('start'),
      trimEnd: () => trim('end'),
      earlier: () => nudge(-1),
      later: () => nudge(1),
      remove: () => remove(),
      close: () => remove(true),
      trackUp: () => order(-1),
      trackDown: () => order(1),
      hide: () => flag('hidden'),
      mute: () => flag('muted'),
      lock: () => flag('locked'),
      solo: () => {
        const t = row();
        if (!t) return note('Choose a track first: click its name or something on it.');
        tl.solo.has(t.id) ? tl.solo.delete(t.id) : tl.solo.add(t.id);
        note(
          tl.solo.size
            ? 'You hear only what is marked Solo. This is only for listening here, not for the finished video.'
            : '',
        );
        draw();
      },
      mark: () => go({ op: 'mark', time: Math.min(tl.t, tl.L.duration - 0.05) }),
      fitAll: () => {
        zoomTo((scroll.clientWidth - 24) / Math.max(0.5, tl.L.duration));
        scroll.scrollLeft = 0;
      },
      closer: () => zoomTo(tl.zoom * 1.3),
      wider: () => zoomTo(tl.zoom / 1.3),
      rows: () => {
        tl.rows = localStorage.rows = ROWS[(ROWS.indexOf(tl.rows) + 1) % 3];
        q('.board').dataset.rows = tl.rows;
        tl.art();
      },
      snap: () => {
        tl.snap = !tl.snap;
        localStorage.snap = tl.snap ? '1' : '0';
        shows.snap.setAttribute('aria-pressed', tl.snap);
        note(tl.snap ? 'Things stick to edges and to the cursor.' : 'Things move freely.');
      },
      help,
      undo: () => undo(),
      redo: () => undo(true),
    },
    {
      cut: some,
      copy: some,
      paste: () => !tl.clip.length,
      copies: some,
      copyLook: () => chosen().length !== 1 || some(),
      pasteLook: () => !alike().length,
      split: () => !splittable().length,
      splitAll: () => !tl.L.clips.length,
      trimStart: () => !chosen().some(o => within(o) && !fixed(o)),
      trimEnd: () => !chosen().some(o => within(o) && !fixed(o)),
      remove: () => !chosen().length,
      close: () => !chosen().some(isOver),
      mark: () => !tl.L.clips.length,
    },
  );
  const shows = {};
  for (const [id, pic] of [
    ['snap', 'snap'],
    ['fitAll', 'fit'],
    ['rows', 'rows'],
    ['help', 'keys'],
  ]) {
    const b = (shows[id] = iconButton(pic, tl.cmd.tip(id), () => tl.L && tl.cmd.item(id).run()));
    q('.views').append(b);
  }
  shows.snap.setAttribute('aria-pressed', tl.snap);
  for (const [c, id] of Object.entries({
    '.play': 'play',
    '.undo': 'undo',
    '.redo': 'redo',
    '.split': 'split',
    '.del': 'remove',
  }))
    q(c).title = tl.cmd.tip(id);
  // ---- the sizes of the parts of the page
  const film = q('.mid').parentElement,
    again = () => tl.V && tl.art();
  tl.resizer(q('.mid'), {
    name: 'lib',
    label: 'Width of the media list',
    side: 'right',
    min: 160,
    max: () => film.clientWidth * 0.4,
    size: () => q('.lib').offsetWidth,
    changed: again,
  });
  tl.resizer(q('.mid'), {
    name: 'props',
    label: 'Width of the properties',
    side: 'left',
    min: 180,
    max: () => film.clientWidth * 0.4,
    size: () => q('.props').offsetWidth,
    changed: again,
  });
  tl.resizer(q('.strip'), {
    name: 'strip',
    label: 'Height of the tracks',
    side: 'top',
    min: 130,
    max: () => film.clientHeight * 0.78,
    size: () => q('.strip').offsetHeight,
    changed: again,
  });
  tl.resizer(q('.board'), {
    name: 'names',
    label: 'Width of the track names',
    side: 'right',
    min: 80,
    max: () => Math.min(420, film.clientWidth * 0.5),
    size: () => q('.names').offsetWidth,
    changed: again,
  });
  return { dots, itemMenu, place, rename, trackMenu, voiceMenu };
}
