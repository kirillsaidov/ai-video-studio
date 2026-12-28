// Tracks: what can be done with the chosen things; buttons, keys and menus all come here
import { ask, iconButton, menu, point, toast, whenUp } from '/studio/ui.js';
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
  } = tl;

  // ---- what can be done with the chosen things: buttons, keys and the menus all come here
  const timeAt = e =>
    Math.max(0, Math.min(tl.L.duration - 0.05, (e.clientX - tracks.getBoundingClientRect().left) / tl.zoom));
  async function remove() {
    const l = chosen(),
      said = l.filter(o => o.type === 'said'),
      rest = l.filter(o => o.type !== 'said' && !fixed(o));
    if (!said.length && !rest.length) return l.length && note('The scenes follow the script. Change them there.');
    if (
      rest.length &&
      !(await go(
        rest
          .sort((a, b) => !a.type - !b.type)
          .filter(o => !isOver(o) || !rest.some(c => c.id === o.clip))
          .map(o => ({ op: 'remove', id: o.id })),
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
    return go(
      tl.clip.map(x =>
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
  const copies = () => {
      const l = chosen().filter(o => !fixed(o) && o.type !== 'said' && !o.whole);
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
    ]);
  };
  function itemMenu(at) {
    const l = chosen(),
      o = l[0];
    if (!o) return;
    const one = l.length === 1;
    if (one && fixed(o))
      return menu(at, [
        { text: 'Record this scene', run: () => A.scene(o.index) },
        { text: 'Paste here', off: !tl.clip.length, run: () => paste() },
      ]);
    const said = l.every(o => o.type === 'said'),
      over = l.filter(isOver),
      same = over.length === l.length && new Set(over.map(o => trackOf(o.track)?.kind)).size === 1;
    menu(at, [
      ...(said
        ? []
        : [
            {
              text: 'Cut',
              run: () => {
                copy();
                remove();
              },
            },
            { text: 'Copy', run: copy },
            { text: 'Paste here', off: !tl.clip.length, run: () => paste() },
            { text: 'Duplicate', run: copies },
            null,
            { text: 'Split at the cursor', off: !splittable().length, run: split },
          ]),
      { text: 'Cut off before the cursor', off: !l.some(within), run: () => trim('start') },
      { text: 'Cut off after the cursor', off: !l.some(within), run: () => trim('end') },
      same && { text: 'Move to track', run: () => elsewhere(at, over) },
      one && said && { text: 'Record again', run: () => A.scene(o.index, o.line) },
      one && {
        text: 'Properties',
        run: () => {
          const p = q('.props');
          p.scrollIntoView({ block: 'nearest' });
          p.querySelector('textarea,input,button')?.focus();
        },
      },
      null,
      { text: said ? 'Delete recording' : 'Delete', danger: true, run: remove },
    ]);
  }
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
      set = x => () => go({ op: 'track-set', id: tr.id, ...x });
    menu(at, [
      { text: 'Rename', run: () => rename(tr) },
      { text: 'Move up', off: !k, run: () => go({ op: 'track-set', id: tr.id, index: l.indexOf(same[k - 1]) }) },
      {
        text: 'Move down',
        off: k === same.length - 1,
        run: () => go({ op: 'track-set', id: tr.id, index: l.indexOf(same[k + 1]) }),
      },
      { text: 'Add a track above', run: () => go({ op: 'track-add', kind: tr.kind, index: i }) },
      null,
      { text: tr.hidden ? 'Show' : 'Hide', run: set({ hidden: !tr.hidden }) },
      { text: tr.muted ? 'Turn the sound on' : 'Mute', run: set({ muted: !tr.muted }) },
      { text: tr.locked ? 'Unlock' : 'Lock', run: set({ locked: !tr.locked }) },
      {
        text: 'Choose everything on it',
        off: !n,
        run: () => {
          tl.more = new Set(tl.L.over.filter(o => o.track === tr.id).map(o => o.id));
          tl.sel = [...tl.more][0];
          marks();
        },
      },
      null,
      {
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
  const NEW = () => [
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
      NEW().map(
        x =>
          x && {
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
          },
      ),
    );
  const newTrackMenu = at =>
    menu(at, [
      { text: 'For pictures and text', run: () => go({ op: 'track-add', kind: 'visual' }) },
      { text: 'For sound', run: () => go({ op: 'track-add', kind: 'sound' }) },
    ]);
  const dots = iconButton('more', 'More for what is chosen', () => itemMenu(dots));
  q('.moreat').append(dots);
  q('.add').onclick = e => adder(e.currentTarget);
  q('.addtrack').onclick = e => newTrackMenu(e.currentTarget);
  scroll.oncontextmenu = e => {
    if (!tl.L?.clips.length) return;
    e.preventDefault();
    if (tl.playing) tl.stop();
    const b = e.target.closest('.block'),
      p = point(e, scroll);
    if (b?.dataset.music)
      return whenUp(e, () =>
        menu(p, [
          { text: 'Change the music', run: () => A.view('music') },
          {
            text: 'Remove the music',
            danger: true,
            run: async () => {
              await A.act('music.use', { project: A.P.name, file: '' });
              await A.reload();
            },
          },
        ]),
      );
    const time = timeAt(e);
    if (b) {
      if (!tl.more.has(b.dataset.id)) choose(b.dataset.id);
      if (!within(item(b.dataset.id))) tl.seek(time);
      return whenUp(e, () => itemMenu(p));
    }
    tl.seek(time);
    const tr = trackOf(e.target.closest('.lane')?.dataset.track);
    whenUp(e, () =>
      menu(p, [
        { text: 'Paste here', off: !tl.clip.length || tr?.locked, run: () => paste(time, tr?.id) },
        { text: 'Add here', off: tr?.locked, run: () => adder(p, time, tr) },
        null,
        ...(tr ? [{ text: `Track "${tr.name}"`, run: () => trackMenu(p, tr) }] : []),
        { text: 'Add track', run: () => newTrackMenu(p) },
      ]),
    );
  };
  q('.names').oncontextmenu = e => {
    const tr = trackOf(e.target.closest('.name')?.dataset.track);
    if (!tr) return;
    e.preventDefault();
    whenUp(e, () => trackMenu(point(e), tr));
  };
  scroll.onpointerdown = e => {
    if (
      e.button ||
      e.target.closest('.block') ||
      !tl.L.clips.length ||
      (e.offsetY > scroll.clientHeight && e.target === scroll)
    )
      return;
    const f = v => tl.seek((v.clientX - tracks.getBoundingClientRect().left) / tl.zoom);
    if (e.pointerType === 'touch' && !e.target.closest('.ruler')) {
      scroll.onclick = v => {
        scroll.onclick = null;
        f(v);
      };
      return;
    }
    f(e);
    scroll.setPointerCapture(e.pointerId);
    scroll.onpointermove = f;
    scroll.onpointerup = () => (scroll.onpointermove = null);
  };
  q('.zoom').oninput = e => {
    const mid = tl.t * tl.zoom - scroll.scrollLeft;
    tl.zoom = +e.target.value;
    localStorage.zoom = tl.zoom;
    size0();
    ruler();
    tl.head();
    scroll.scrollLeft = tl.t * tl.zoom - mid;
    tl.soon();
  };
  scroll.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = q('.zoom');
      z.value = tl.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
      z.dispatchEvent(new Event('input'));
    },
    { passive: false },
  );
  q('.play').onclick = tl.play;
  q('.undo').onclick = () => undo();
  q('.redo').onclick = () => undo(true);
  q('.split').onclick = split;
  q('.del').onclick = remove;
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
    if (lane === 'music' && f.kind === 'audio') {
      await A.act('music.use', { project: A.P.name, file: f.file });
      return A.reload();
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
  const takes = e => [...e.dataTransfer.types].some(x => x === 'text/x-media' || x === 'Files'),
    unmark = () => tracks.querySelectorAll('.over').forEach(l => l.classList.remove('over'));
  scroll.ondragover = e => {
    if (!takes(e)) return;
    e.preventDefault();
    unmark();
    const l = e.target.closest('.lane');
    l?.classList.add('over');
  };
  scroll.ondragleave = e => {
    if (!scroll.contains(e.relatedTarget)) unmark();
  };
  scroll.ondrop = async e => {
    if (!takes(e)) return;
    e.preventDefault();
    unmark();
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
          if (A.P?.name === home && r.kind !== 'document')
            await place({ file: r.file, kind: r.kind, name: f.name }, { time, lane, index, track });
        }
    } catch (x) {
      if (x.message) note(x.message, true);
    }
  };
  return { copies, copy, dots, itemMenu, paste, place, remove, rename, split, trackMenu, unmark };
}
