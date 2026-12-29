// Editing a sentence, uploads, generated voice, music and publishing. A is what app.js shares.
import { ask, css, iconButton, menu, toast } from '/studio/ui.js';
const RATE = 48000;
export function panels(A) {
  const { $, el, api, post } = A,
    url = x => `projects/${A.P.name}/${x}`,
    at = () => `scenes/${A.scene + 1}/lines/${A.line}`,
    send = (u, b) => api(u, { method: 'POST', body: b });
  let ac;
  const ctx = () => (ac ??= new AudioContext({ sampleRate: RATE }));
  let node = null;
  const quiet = () => {
    if (node) {
      node.onended = null;
      try {
        node.stop();
      } catch {}
      node = null;
    }
  };
  function sound(x, done) {
    quiet();
    if (!x.length) return;
    const b = ctx().createBuffer(1, x.length, RATE);
    b.copyToChannel(x, 0);
    node = ctx().createBufferSource();
    node.buffer = b;
    node.connect(ctx().destination);
    node.onended = () => {
      node = null;
      done?.();
    };
    ctx().resume();
    node.start();
  }
  async function samples(u) {
    const r = await fetch(u);
    if (!r.ok) throw Error((await r.json()).error);
    const d = new DataView(await r.arrayBuffer()),
      x = new Float32Array((d.byteLength - 44) >> 1);
    for (let i = 0; i < x.length; i++) x[i] = d.getInt16(44 + i * 2, true) / 32768;
    return x;
  }
  function wave(cv, x, a, b, gain = 1) {
    const d = devicePixelRatio || 1,
      W = cv.clientWidth,
      H = cv.clientHeight;
    cv.width = W * d;
    cv.height = H * d;
    const g = cv.getContext('2d');
    g.scale(d, d);
    g.fillStyle = css('--well');
    g.fillRect(0, 0, W, H);
    g.fillStyle = css('--accent-ink');
    const n = (b - a) / W;
    for (let i = 0; i < W; i++) {
      let m = 0;
      const s = Math.max(0, (a + i * n) | 0),
        e = Math.min(x.length, (a + (i + 1) * n) | 0),
        st = Math.max(1, ((e - s) / 60) | 0);
      for (let k = s; k < e; k += st) m = Math.max(m, Math.abs(x[k]));
      const h = Math.max(1, Math.min(1, m * gain * 1.3) * (H - 10));
      g.fillRect(i, (H - h) / 2, 1, h);
    }
    return g;
  }
  const busy = async (b, err, f) => {
    err.textContent = '';
    b.disabled = true;
    try {
      await f();
    } catch (e) {
      err.textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', quiet));

  // ---- edit a sentence
  let x,
    orig,
    sel = null,
    steps = [];
  const gain = () => 10 ** (+$('evol').value / 20);
  function edraw() {
    const g = wave($('ewave'), x, 0, x.length, gain());
    if (sel) {
      const W = $('ewave').clientWidth,
        k = W / x.length;
      g.fillStyle = css('--red') + '55';
      g.fillRect(sel[0] * k, 0, Math.max(1, (sel[1] - sel[0]) * k), $('ewave').clientHeight);
    }
    const s = v => (v / RATE).toFixed(2) + ' s';
    $('esel').textContent = sel
      ? `Selected ${s(sel[0])} to ${s(sel[1])}. Length ${s(x.length)}.`
      : `Length ${s(x.length)}. Drag over the sound to select a part.`;
    $('ecut').disabled = $('ekeep').disabled = !sel;
    $('evolout').textContent = `${$('evol').value > 0 ? '+' : ''}${$('evol').value} dB`;
    $('epauseout').textContent = (+$('epause').value).toFixed(1) + ' s';
  }
  $('edit').onclick = async () => {
    A.stop();
    try {
      steps = [];
      x = orig = await samples('/api/' + url(at() + '/audio'));
    } catch (e) {
      return A.hint(e.message, true);
    }
    const s = A.P.scenes[A.scene];
    sel = null;
    $('etext').textContent = s.lines[A.line].text;
    $('evol').value = 0;
    $('epause').value = s.pauses[A.line];
    $('eerr').textContent = '';
    $('editbox').showModal();
    edraw();
  };
  $('ewave').onpointerdown = e => {
    const c = e.target,
      p = v =>
        Math.max(
          0,
          Math.min(x.length, (((v.clientX - c.getBoundingClientRect().left) / c.clientWidth) * x.length) | 0),
        ),
      a = p(e);
    c.setPointerCapture(e.pointerId);
    sel = null;
    edraw();
    c.onpointermove = m => {
      const b = p(m);
      sel = Math.abs(b - a) > RATE * 0.02 ? [Math.min(a, b), Math.max(a, b)] : null;
      edraw();
    };
    c.onpointerup = () => (c.onpointermove = null);
  };
  $('eplay').onclick = () => {
    if (node) return quiet();
    const k = gain();
    sound((sel ? x.slice(...sel) : x).map(v => v * k));
  };
  $('ecut').onclick = () => {
    const [a, b] = sel;
    if (x.length - (b - a) < RATE * 0.1)
      return ($('eerr').textContent = 'Something has to remain. To delete the whole sentence, use Remove recording.');
    steps.push({ cut: [a / RATE, b / RATE] });
    const y = new Float32Array(x.length - (b - a)),
      f = (RATE * 0.006) | 0;
    y.set(x.subarray(0, a));
    y.set(x.subarray(b), a);
    for (let i = 0; i < f; i++) {
      if (a - 1 - i >= 0) y[a - 1 - i] *= i / f;
      if (a + i < y.length) y[a + i] *= i / f;
    }
    x = y;
    sel = null;
    edraw();
  };
  $('ekeep').onclick = () => {
    if (sel[1] - sel[0] < RATE * 0.1) return;
    steps.push({ keep: sel.map(v => v / RATE) });
    x = x.slice(...sel);
    sel = null;
    edraw();
  };
  $('ereset').onclick = () => {
    x = orig;
    steps = [];
    sel = null;
    $('evol').value = 0;
    edraw();
  };
  $('evol').oninput = $('epause').oninput = edraw;
  $('ecancel').onclick = () => $('editbox').close();
  $('esave').onclick = () =>
    busy($('esave'), $('eerr'), async () => {
      const p = await post(url(at() + '/edit'), { steps, volume: +$('evol').value, pause: +$('epause').value });
      $('editbox').close();
      A.refresh(p);
      A.hint('Saved. The picture follows the new length.');
    });

  // ---- upload
  $('upload').onclick = () => {
    A.stop();
    $('uperr').textContent = '';
    $('upfile').value = '';
    $('upbox').showModal();
  };
  $('upcancel').onclick = () => $('upbox').close();
  $('upgo').onclick = () =>
    busy($('upgo'), $('uperr'), async () => {
      const f = $('upfile').files[0],
        w = $('upscope').value;
      if (!f) throw Error('Choose a file first.');
      if (w === 'line') {
        const p = await send(url(at() + '/upload'), f);
        $('upbox').close();
        A.refresh(p);
        return A.hint('Uploaded. Press Space to hear it.');
      }
      const r = await send(url('upload?scene=' + (w === 'scene' ? A.scene + 1 : 0)), f);
      $('upbox').close();
      await split(r);
    });
  // ---- check where a long recording was cut
  let R,
    y,
    from = 0,
    hot = 0;
  const SPAN = 14,
    cv = $('swave');
  async function split(r) {
    R = r;
    y = await samples(`/videos/${A.P.name}/build/upload/${r.id}.wav`);
    from = Math.max(0, R.cuts[0] - 1);
    hot = 0;
    $('splitnote').textContent =
      (r.sure
        ? 'Each red line is where one sentence ends and the next begins.'
        : 'There were fewer pauses than sentences, so these cuts are only estimates.') +
      ' Drag a line to move it. Choose a sentence to hear it.';
    $('serr').textContent = '';
    $('sscroll').max = Math.max(0, r.seconds - SPAN);
    $('slist').replaceChildren(
      ...r.parts.map((p, i) => {
        const li = el('li'),
          b = el('button', '', p.text);
        b.onclick = () => {
          hot = i;
          from = Math.max(0, Math.min(R.seconds - SPAN, R.cuts[i] - 1));
          sdraw();
          sound(y.slice((R.cuts[i] * RATE) | 0, (R.cuts[i + 1] * RATE) | 0));
        };
        li.append(b);
        return li;
      }),
    );
    $('splitbox').showModal();
    sdraw();
  }
  function sdraw() {
    $('sscroll').value = from;
    const g = wave(cv, y, from * RATE, (from + SPAN) * RATE),
      k = cv.clientWidth / SPAN,
      H = cv.clientHeight;
    g.fillStyle = css('--red') + '33';
    g.fillRect((R.cuts[hot] - from) * k, 0, (R.cuts[hot + 1] - R.cuts[hot]) * k, H);
    g.font = '13px Inter';
    R.cuts.forEach((c, i) => {
      const px = (c - from) * k;
      g.fillStyle = css('--red');
      g.fillRect(px - 1, 0, 2, H);
      if (R.parts[i]) {
        g.fillStyle = css('--ink');
        g.fillText(`${i + 1}. ${R.parts[i].text.slice(0, 24)}`, px + 6, 16);
      }
    });
    [...$('slist').children].forEach((l, i) => l.classList.toggle('at', i === hot));
  }
  $('sscroll').oninput = () => {
    from = +$('sscroll').value;
    sdraw();
  };
  cv.onwheel = e => {
    e.preventDefault();
    from = Math.max(0, Math.min(Math.max(0, R.seconds - SPAN), from + (e.deltaX || e.deltaY) / 90));
    sdraw();
  };
  cv.onpointerdown = e => {
    const t = v => from + ((v.clientX - cv.getBoundingClientRect().left) / cv.clientWidth) * SPAN,
      a = t(e);
    let i = 0;
    R.cuts.forEach((c, k) => {
      if (Math.abs(c - a) < Math.abs(R.cuts[i] - a)) i = k;
    });
    if (Math.abs(R.cuts[i] - a) > 0.25) return;
    cv.setPointerCapture(e.pointerId);
    cv.onpointermove = m => {
      R.cuts[i] = Math.max((R.cuts[i - 1] ?? -0.15) + 0.15, Math.min((R.cuts[i + 1] ?? R.seconds + 0.15) - 0.15, t(m)));
      sdraw();
    };
    cv.onpointerup = () => (cv.onpointermove = null);
  };
  $('scancel').onclick = () => $('splitbox').close();
  $('ssave').onclick = () =>
    busy($('ssave'), $('serr'), async () => {
      const p = await post(url('upload/apply'), { id: R.id, scene: R.scene, cuts: R.cuts });
      $('splitbox').close();
      A.refresh(p, 0);
      A.hint(`${R.parts.length} sentences saved. Press Space to hear them.`);
    });

  // ---- generated voice
  let opt = null,
    asked = 0,
    over = null;
  const NAMES = { elevenlabs: 'ElevenLabs', openrouter: 'OpenRouter' };
  const voices = () => {
    const m = opt.models.find(m => m.id === $('gmodel').value),
      v = m?.voices ?? opt.voices,
      keep = $('gvoice').value || A.P.voice?.voice;
    $('gvoice').replaceChildren(
      ...(v.length ? v : [{ id: '', name: 'Default voice' }]).map(
        q => new Option(q.name + (q.own ? ' (yours)' : ''), q.id),
      ),
    );
    if ([...$('gvoice').options].some(o => o.value === keep)) $('gvoice').value = keep;
  };
  async function provider() {
    $('gerr').textContent = '';
    $('ggo').disabled = true;
    const p = $('gprov').value;
    try {
      const o = await api('speech/' + p);
      if ($('gprov').value !== p) return;
      opt = o;
      $('gmodel').replaceChildren(...o.models.map(m => new Option(m.name, m.id)));
      const mine = A.P.voice?.provider === p && A.P.voice.model;
      $('gmodel').dataset.free = '1';
      if (mine && !o.models.some(m => m.id === mine)) $('gmodel').append(new Option(mine, mine));
      if (mine) $('gmodel').value = mine;
      voices();
      cost();
      $('ggo').disabled = false;
    } catch (e) {
      $('gerr').textContent = e.message;
    }
  }
  const chosen = () => {
    const w = $('gscope').value,
      n = A.scene,
      all = A.P.scenes.flatMap((s, i) => s.lines.map((l, k) => ({ i, k, t: l.text, have: s.recorded[k] })));
    return all.filter(l =>
      w === 'line' ? l.i === n && l.k === A.line : w === 'scene' ? l.i === n : w === 'all' || !l.have,
    );
  };
  const cost = () => {
    const l = over ? [{ t: over.text, have: over.file }] : chosen(),
      old = l.filter(q => q.have).length;
    const n = l.reduce((a, q) => a + q.t.length, 0),
      t = `${l.length} sentence${l.length === 1 ? '' : 's'}, ${n.toLocaleString('en-US')} characters, sent to ${NAMES[$('gprov').value]} and charged to your account.${old ? ` ${old} recorded sentence${old === 1 ? '' : 's'} will be replaced.` : ''}`,
      mine = ++asked;
    $('gcost').textContent = t;
    post(url('estimate'), { kind: 'voice', provider: $('gprov').value, model: $('gmodel').value, amount: n }).then(
      x => {
        if (mine === asked) $('gcost').textContent = `${t} ${x.refusal || x.text}`;
      },
      () => {},
    );
    $('gspeedout').textContent = (+$('gspeed').value).toFixed(2) + '×';
  };
  const openSpeak = () => {
    A.stop();
    $('gscope').parentElement.hidden = !!over;
    const have = A.P.speech;
    $('gerr').textContent = '';
    $('gform').hidden = !have.length;
    $('ggo').hidden = !have.length;
    $('gnone').textContent = have.length
      ? ''
      : 'To use a generated voice, add an ElevenLabs or OpenRouter key in Settings. Your own cloned voice works with ElevenLabs.';
    if (have.length) {
      $('gprov').replaceChildren(...have.map(p => new Option(NAMES[p], p)));
      if (have.includes(A.P.voice?.provider)) $('gprov').value = A.P.voice.provider;
      $('gspeed').value = A.P.voice?.speed || 1;
      $('gscope').replaceChildren(
        new Option('Selected sentence', 'line'),
        new Option('This scene', 'scene'),
        new Option('Every sentence without a voice', 'missing'),
        new Option('The whole video', 'all'),
      );
      provider();
      cost();
    }
    $('speakbox').showModal();
  };
  $('speak').onclick = () => {
    over = null;
    openSpeak();
  };
  $('gprov').onchange = () => {
    provider();
    cost();
  };
  $('gmodel').onchange = () => {
    voices();
    cost();
  };
  $('gscope').onchange = $('gspeed').oninput = cost;
  $('gcancel').onclick = () => $('speakbox').close();
  $('ggo').onclick = () =>
    busy($('ggo'), $('gerr'), async () => {
      const w = $('gscope').value,
        arg = over ? over.id : { line: `${A.scene + 1}:${A.line + 1}`, scene: String(A.scene + 1), all: 'all' }[w];
      await post(url('settings'), {
        voice: {
          provider: $('gprov').value,
          model: $('gmodel').value,
          voice: $('gvoice').value,
          speed: +$('gspeed').value,
        },
      });
      await post(url('render'), { cmd: 'speak', arg });
      $('speakbox').close();
      A.hint('Generating the voice.');
      A.pollJob();
    });

  // ---- music
  const row = (...c) => {
      const d = el('div', 'row');
      d.append(...c);
      return d;
    },
    btn = (t, f, cls) => {
      const b = el('button', cls, t);
      b.onclick = () => busy(b, err, f);
      return b;
    };
  let err = el('p', 'bad');
  const job = async (cmd, arg) => {
    await post(url('render'), { cmd, ...(arg === undefined ? {} : { arg }) });
    A.pollJob();
  };
  // ---- music: what lies under the video, making pieces, and all pieces of the project
  const AUTO = 'Let the number decide',
    wishes = {
      style: 'ambient',
      seed: '',
      keep: false,
      bpm: '',
      key: '',
      mood: '',
      energy: '',
      busy: '',
      length: '90',
      off: [],
    },
    GROUPS = [
      ['Quiet', ['ambient', 'calm', 'piano', 'meditation', 'acoustic']],
      ['With a beat', ['lofi', 'hip-hop', 'jazz', 'funk', 'corporate', 'energetic']],
      ['Electronic', ['synthwave', 'house', 'techno', 'drum-and-bass', '8-bit']],
      ['Film', ['cinematic', 'suspense']],
    ],
    PLAYS = [
      ['pad', 'Background'],
      ['chords', 'Chords'],
      ['melody', 'Melody'],
      ['bass', 'Bass'],
      ['drums', 'Drums'],
    ];
  let tunes = null,
    fresh = ''; // the piece just made
  const say = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`,
    seen = () => !$('music').hidden && !!A.P;
  async function music() {
    const box = $('music'),
      n = A.P.name;
    if (tunes?.project !== n) {
      box.replaceChildren(el('h2', '', 'Music'));
      tunes = null;
    }
    let x;
    try {
      x = await A.act('music.list', { project: n });
    } catch (e) {
      box.replaceChildren(el('h2', '', 'Music'), el('p', 'bad', e.message));
      return;
    }
    if (A.P?.name !== n) return;
    // Nothing is drawn again while nothing changed, so what plays keeps playing and what is typed stays
    const sig = JSON.stringify([n, x.pieces, A.P.music, A.P.speech, A.cursor()]);
    if (tunes?.sig === sig && box.childElementCount > 1) return;
    tunes = { project: n, sig, ...x };
    drawMusic(box);
  }
  const make = async x => {
    const before = new Set(tunes.pieces.map(p => p.file));
    await A.act('music.make', { project: A.P.name, ...x });
    fresh = before;
    A.pollJob();
  };
  function drawMusic(box) {
    const m = A.P.music,
      typed = box.querySelector('textarea')?.value || '',
      names = Object.fromEntries(tunes.styles.map(s => [s.style, s]));
    err = el('p', 'bad');
    const all = el('div', 'musicpage'),
      left = el('div'),
      right = el('div');
    // what is used
    left.append(el('h3', '', 'Under the video'));
    if (m?.pieces?.length || m?.file) {
      const one = m.pieces.length < 2,
        p = tunes.pieces.find(p => p.file === m.file),
        lv = el('input'),
        o = el('output', '', (m.level ?? -14) + ' dB'),
        l = el('label', 'prop', 'Level compared with your voice');
      lv.type = 'range';
      lv.min = -30;
      lv.max = -6;
      lv.value = m.level ?? -14;
      lv.oninput = () => (o.textContent = lv.value + ' dB');
      lv.onchange = () => busy(lv, err, async () => A.refresh(await post(url('settings'), { level: +lv.value })));
      l.append(lv, o);
      left.append(
        el('p', '', one ? (p?.about ?? m.about) : `${m.pieces.length} pieces on the tracks`),
        l,
        el('p', 'dim', 'Music gets quieter while someone speaks. Move, split, trim and fade it under Tracks.'),
        row(
          btn('Show on the tracks', () => A.view(A.P.kind === 'footage' ? 'record' : 'tracks')),
          btn('Use no music', async () => A.refresh(await post(url('settings'), { music: null }))),
        ),
      );
    } else left.append(el('p', 'dim', 'No music yet.'));
    // making one
    const f = el('form', 'maker'),
      field = (label, node, more) => {
        const l = el('label', 'field', label);
        l.append(node);
        if (more) l.append(more);
        f.append(l);
        return node;
      },
      pick = (label, k, list) => {
        const s = el('select');
        for (const [v, t] of list) s.append(new Option(t, v));
        s.value = wishes[k];
        s.onchange = () => (wishes[k] = s.value);
        return field(label, s);
      },
      st = el('select'),
      hint = el('span', 'dim');
    for (const [g, l] of GROUPS) {
      const u = el('optgroup');
      u.label = g;
      for (const v of l) u.append(new Option(names[v].name, v));
      st.append(u);
    }
    st.value = wishes.style;
    const speed = el('input'),
      told = () => {
        const s = names[wishes.style];
        hint.textContent = s.about;
        speed.placeholder = `${s.bpm[0]} to ${s.bpm[1]}`;
      };
    st.onchange = () => {
      wishes.style = st.value;
      told();
    };
    field('Style', st, hint);
    const seed = el('input'),
      dice = el('button', '', 'New number'),
      keep = el('input'),
      lock = el('label', 'tick'),
      line = el('span', 'row');
    seed.inputMode = 'numeric';
    seed.placeholder = 'New each time';
    seed.value = wishes.seed;
    seed.oninput = () => {
      wishes.seed = seed.value = seed.value.replace(/\D/g, '').slice(0, 9);
      wishes.keep = keep.checked = !!seed.value;
    };
    dice.type = 'button';
    dice.onclick = () => {
      wishes.seed = seed.value = String(1 + Math.floor(Math.random() * 999999));
      wishes.keep = keep.checked = true;
    };
    keep.type = 'checkbox';
    keep.checked = wishes.keep;
    keep.onchange = () => {
      wishes.keep = keep.checked;
      if (!keep.checked) wishes.seed = seed.value = '';
      else if (!seed.value) dice.click();
    };
    lock.append(keep, 'Keep this number');
    line.append(seed, dice);
    field('Number of the piece (seed)', line);
    f.append(
      lock,
      el(
        'p',
        'dim wide',
        'The same settings with the same number always give the same piece. Without a number, every press gives a new one.',
      ),
    );
    speed.inputMode = 'numeric';
    speed.value = wishes.bpm;
    speed.oninput = () => (wishes.bpm = speed.value.trim());
    field('Speed (beats a minute)', speed);
    told();
    pick('Length', 'length', [
      ['30', '30 seconds, repeated'],
      ['60', '1 minute, repeated'],
      ['90', '1:30, repeated'],
      ['180', '3 minutes, repeated'],
      ['video', 'As long as the video'],
    ]);
    pick('Mood', 'mood', [
      ['', AUTO],
      ['bright', 'Bright (major)'],
      ['dark', 'Dark (minor)'],
    ]);
    pick('Key', 'key', [
      ['', AUTO],
      ...['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map(k => [k, k]),
    ]);
    const usual = [
      ['', 'Usual for the style'],
      ['low', 'Low'],
      ['medium', 'Medium'],
      ['high', 'High'],
    ];
    pick('Energy of the drums', 'energy', usual);
    pick('How many notes', 'busy', usual);
    const parts = el('fieldset', 'wide row');
    parts.append(el('legend', '', 'What plays'));
    for (const [k, t] of PLAYS) {
      const l = el('label', 'tick'),
        i = el('input');
      i.type = 'checkbox';
      i.checked = !wishes.off.includes(k);
      i.onchange = () => (wishes.off = i.checked ? wishes.off.filter(x => x !== k) : [...wishes.off, k]);
      l.append(i, t);
      parts.append(l);
    }
    const go = el('button', 'primary', 'Make music');
    f.onsubmit = e => {
      e.preventDefault();
      busy(go, err, () => {
        if (wishes.off.length === PLAYS.length) throw Error('Something has to play.');
        const num = v => (v === '' ? undefined : +v);
        return make({
          style: wishes.style,
          seed: num(wishes.seed),
          bpm: num(wishes.bpm),
          length: wishes.length,
          ...Object.fromEntries(['key', 'mood', 'energy', 'busy'].filter(k => wishes[k]).map(k => [k, wishes[k]])),
          ...(wishes.off.length ? { parts: PLAYS.map(p => p[0]).filter(k => !wishes.off.includes(k)) } : {}),
        });
      });
    };
    f.append(parts, row(go));
    left.append(
      el('h3', '', 'Make music here'),
      el('p', 'dim', 'Free, made on this computer, and yours to publish. You can also ask the assistant.'),
      f,
    );
    const up = el('input');
    up.type = 'file';
    up.accept = 'audio/*';
    up.setAttribute('aria-label', 'Music file');
    left.append(
      el('h3', '', 'Upload music'),
      el('p', 'dim', 'Use music you have the right to publish.'),
      row(
        up,
        btn('Upload', async () => {
          if (!up.files[0]) throw Error('Choose a file first.');
          const x = await send(url('music?name=' + encodeURIComponent(up.files[0].name)), up.files[0]);
          A.refresh(x);
          await music();
        }),
      ),
    );
    if (A.P.speech.includes('elevenlabs')) {
      const t = el('textarea');
      t.rows = 3;
      t.value = typed;
      t.placeholder = 'Warm lofi with soft piano and light drums, relaxed, no big changes';
      t.setAttribute('aria-label', 'Description of the music');
      left.append(
        el('h3', '', 'Compose with ElevenLabs'),
        el('p', 'dim', 'Instrumental, as long as the video, up to 5 minutes. Charged to your account.'),
        t,
        row(btn('Compose', () => job('compose', t.value))),
      );
    }
    // all pieces
    right.append(el('h3', '', 'Music in this project'));
    if (!tunes.pieces.length)
      right.append(el('p', 'dim', 'What you make or upload is listed here. Nothing is replaced.'));
    const ul = el('ul', 'tunes');
    for (const p of tunes.pieces) {
      const li = el('li', fresh && !fresh.has(p.file) ? 'fresh' : ''),
        au = el('audio'),
        more = iconButton('more', 'More for ' + p.about, () =>
          menu(more, [
            p.style && { text: 'Make a variation', run: () => make({ like: p.file }).catch(wrong) },
            p.style && {
              text: 'Change its settings',
              run() {
                Object.assign(wishes, {
                  style: p.style,
                  seed: String(p.seed),
                  keep: true,
                  bpm: String(p.old ? '' : p.bpm || ''),
                  key: p.key || '',
                  mood: p.mood || '',
                  energy: p.energy || '',
                  busy: p.busy || '',
                  length: ['30', '60', '90', '180'].includes(String(p.asked)) ? String(p.asked) : '90',
                  off: p.parts ? PLAYS.map(x => x[0]).filter(k => !p.parts.includes(k)) : [],
                });
                drawMusic(box);
                box.querySelector('.maker').scrollIntoView({ block: 'nearest' });
              },
            },
            p.style && {
              text: 'Copy its number',
              run: () => navigator.clipboard.writeText(String(p.seed)).then(() => toast('Copied: ' + p.seed), wrong),
            },
            p.style && null,
            {
              text: 'Delete',
              danger: true,
              run: async () => {
                try {
                  const x = await A.act('files.delete', { project: A.P.name, file: p.file });
                  if (x.confirm) {
                    if (!(await ask(x.danger, { title: 'Delete the music?', yes: 'Delete', danger: true }))) return;
                    await A.act('files.delete', { project: A.P.name, file: p.file, confirm: true });
                  }
                  A.refresh(await api('projects/' + A.P.name));
                  await music();
                } catch (e) {
                  wrong(e);
                }
              },
            },
          ]),
        );
      au.controls = true;
      au.preload = 'metadata';
      au.src = `/videos/${A.P.name}/${p.file.split('/').map(encodeURIComponent).join('/')}?${p.at}`;
      const head = el('div', 'row');
      head.append(el('b', 'grow', p.about), el('span', 'dim num', p.seconds ? say(p.seconds) : ''), more);
      const put = async (o, text) => {
        await A.act('music.use', { project: A.P.name, file: p.file, ...o });
        A.refresh(await api('projects/' + A.P.name));
        await music();
        toast(text);
      };
      const at = A.cursor();
      li.append(
        head,
        au,
        row(
          p.used ? el('span', 'badge', 'Used in the video') : '',
          btn(p.used ? 'Use only this' : 'Use for the whole video', () =>
            put({}, 'This is the music of the video now.'),
          ),
          btn(`Put at the cursor (${say(at)})`, () =>
            put(
              { time: A.cursor(), ...(p.seconds ? { seconds: p.seconds } : {}) },
              'It lies on the music track. Move it there.',
            ),
          ),
        ),
      );
      ul.append(li);
    }
    right.append(ul);
    all.append(left, right);
    box.replaceChildren(el('h2', '', 'Music'), err, all);
  }
  const wrong = e => {
    err.textContent = e.message;
  };

  // ---- publish
  let dirty = new Set(),
    later = 0,
    put = async () => {};
  function publish() {
    const p = A.P.publish,
      box = $('publish');
    err = el('p', 'bad');
    dirty = new Set();
    box.replaceChildren(el('h2', '', 'Publish'));
    const field = (key, name, node, value, max) => {
      const l = el('label', 'field', name),
        c = el('span', 'dim');
      node.value = value;
      const n = () => {
        c.textContent = `${node.value.length} of ${max}`;
        c.className = node.value.length > max ? 'bad' : 'dim';
      };
      node.addEventListener('input', () => {
        n();
        dirty.add(key);
        clearTimeout(later);
        later = setTimeout(() => put().catch(e => (err.textContent = e.message)), 900);
      });
      l.append(node, c);
      n();
      return l;
    };
    const t = el('input'),
      d = el('textarea'),
      g = el('input');
    d.rows = 9;
    const mine = A.P.name;
    put = async () => {
      clearTimeout(later);
      if (!dirty.size) return;
      const now = dirty,
        all = { title: t.value, description: d.value, tags: g.value.split(',') };
      dirty = new Set();
      const { project: x } = await A.act('publish.set', {
        project: mine,
        ...Object.fromEntries([...now].map(k => [k, all[k]])),
      })
        .then(async () => ({ project: await api('projects/' + mine) }))
        .catch(e => {
          for (const k of now) dirty.add(k);
          throw e;
        });
      if (A.P?.name === mine) A.keep(x);
    };
    const room = 5000 - A.P.chapters.length - 2,
      left = el('div'),
      right = el('div'),
      th = el('div', 'thumb');
    if (A.P.generated)
      left.append(
        el(
          'p',
          'note',
          'This video contains generated pictures or clips. If they look real, answer "Yes" under "Altered content" when you upload it to YouTube.',
        ),
      );
    left.append(
      field('title', 'Title', Object.assign(t, { placeholder: A.P.title }), p.title, 100),
      field('description', 'Description, chapters are added below it', d, p.description, room),
      field('tags', 'Tags, separated by commas', g, p.tags.join(', '), 500),
    );
    if (A.P.output.includes('thumbnail.png')) {
      const i = el('img');
      i.alt = 'Thumbnail';
      i.src = `/videos/${A.P.name}/output/thumbnail.png?${A.P.thumbAt}`;
      th.append(i);
    } else
      th.append(el('p', 'dim', A.P.hasThumb ? 'No thumbnail made yet.' : 'Ask the assistant to design a thumbnail.'));
    const mk = btn('Make thumbnail', () => job('thumbnail'));
    mk.disabled = !A.P.hasThumb;
    const film = A.P.kind === 'footage',
      pre = el('pre', '', A.P.chapters || (film ? 'None yet. Give a title on the timeline a chapter name.' : '')),
      lens = film ? [] : A.P.scenes.map(s => s.duration);
    right.append(th, row(mk), el('h3', '', 'Chapters'), pre);
    if (!film && (lens.length < 3 || lens.some(x => x < 10)))
      right.append(
        el('p', 'dim', 'YouTube shows chapters only when there are at least three and each lasts 10 seconds or more.'),
      );
    const cols = el('div', 'cols');
    cols.append(left, right);
    const final = A.P.output.includes('final.mp4'),
      dl = (text, what, off, main) => {
        const b = el('button', main ? 'primary' : '', text);
        b.disabled = off;
        b.onclick = async () => {
          try {
            await put();
          } catch (e) {
            return (err.textContent = e.message);
          }
          location.href = '/api/' + url('bundle/' + what);
        };
        return b;
      };
    box.append(
      cols,
      el('h3', '', 'Download'),
      el(
        'p',
        'dim',
        final
          ? 'For YouTube: video, thumbnail, captions, and a text file with title, description, chapters and tags.'
          : 'Make the video first. Then everything for YouTube can be downloaded together.',
      ),
      row(dl('Download for YouTube', 'youtube', !final, true), dl('Download whole project', 'project', false)),
      err,
    );
  }
  return {
    flush: () => put(),
    // Leaving without saving: what was typed must not reach the next project
    drop() {
      clearTimeout(later);
      dirty = new Set();
      put = async () => {};
    },
    speakOver(o) {
      over = o;
      openSpeak();
    },
    show() {
      if (!A.P) return;
      if (seen()) music();
      if (!$('publish').hidden && !dirty.size) publish();
    },
    busy: () => !!dirty.size && !$('publish').hidden,
    done(j) {
      if (j.state !== 'done') return;
      if (j.cmd === 'speak') A.hint('The voice is ready. Press Space to hear it.');
    },
  };
}
