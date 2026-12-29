// The Record page: playing with the recorded voice, the microphone, and recording
import { css, el, iconButton, toast } from '/studio/ui.js';
import { startTake } from '/studio/take.js';
export function recording(app) {
  const {
    settled,
    S,
    buttons,
    hint,
    draw,
    mark,
    lineAt,
    show,
    openScene,
    $,
    COUNT,
    PRE,
    api,
    tell,
    clockAt,
    barWave,
    refresh,
    post,
  } = app;

  // ---------- play with the recorded voice
  const audio = new Audio();
  audio.preload = 'auto';
  const once = (e, ok, bad, ms = 6000) =>
    new Promise((yes, no) => {
      const t = setTimeout(() => end(no, Error('The sound did not load.')), ms),
        end = (f, x) => {
          clearTimeout(t);
          e.removeEventListener(ok, y);
          if (bad) e.removeEventListener(bad, n);
          f(x);
        },
        y = () => end(yes),
        n = () => end(no, Error('The recording could not be played.'));
      e.addEventListener(ok, y);
      if (bad) e.addEventListener(bad, n);
    });
  let voiced = '';
  async function play() {
    if (app.mode === 'play') return stop();
    if (!(await settled())) return;
    if (app.pos > S().duration - 0.3) app.pos = 0;
    app.mode = 'play';
    buttons();
    const src = `/api/projects/${app.P.name}/scenes/${app.scene + 1}/voice?${encodeURIComponent(app.P.version)}`,
      mine = (voiced = src + Math.random());
    try {
      if (!audio.src.endsWith(src)) {
        audio.src = src;
        await once(audio, 'loadedmetadata', 'error');
      }
      if (app.mode !== 'play' || voiced !== mine) return;
      if (Math.abs(audio.currentTime - app.pos) > 0.02) {
        const w = once(audio, 'seeked', 'error');
        audio.currentTime = app.pos;
        await w;
      }
      if (app.mode !== 'play' || voiced !== mine) return;
      await audio.play();
    } catch (e) {
      if (app.mode === 'play' && voiced === mine) {
        stop();
        audio.removeAttribute('src');
        hint(e.message, true);
      }
      return;
    }
    const step = () => {
      if (app.mode !== 'play' || voiced !== mine) return;
      if (!audio.seeking) {
        app.pos = audio.currentTime;
        draw(app.pos);
        mark(lineAt(app.pos));
      }
      if (audio.ended) {
        if (app.scene < app.P.scenes.length - 1) {
          app.mode = 'idle';
          app.scene++;
          app.line = 0;
          show();
          openScene().then(() => {
            app.pos = 0;
            if (app.ready && app.mode === 'idle') play();
          });
        } else stop();
        return;
      }
      app.raf = requestAnimationFrame(step);
    };
    step();
  }
  // ---------- record
  let mic = null;
  async function openMic() {
    if (mic && mic.want === (localStorage.mic || '') && mic.stream.active) return mic;
    closeMic();
    let id = localStorage.mic || '';
    if (!navigator.mediaDevices)
      throw Error('Recording needs the address http://localhost, not an IP address of another computer.');
    const want = id,
      ask1 = id =>
        navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: id ? { exact: id } : undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
    let stream;
    try {
      stream = await ask1(id).catch(e => {
        if (!id || e.name === 'NotAllowedError') throw e;
        id = '';
        toast('The microphone you chose is not connected. The default one is used.');
        return ask1('');
      });
    } catch (e) {
      throw Error(
        e.name === 'NotAllowedError'
          ? 'The browser blocked the microphone. Allow it in the address bar, then press Record again.'
          : 'No microphone was found. Connect one, then press Record again.',
      );
    }
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('/studio/recorder.js');
    await ctx.resume();
    const node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 }),
      source = ctx.createMediaStreamSource(stream);
    source.connect(node);
    mic = { id, want, stream, ctx, node, source, take: null }; // the source must stay referenced, or Firefox stops it after a while
    node.port.onmessage = ({ data: [at, x] }) => {
      let m = 0;
      for (const v of x) m = Math.max(m, Math.abs(v));
      level(m);
      mic?.take?.push(at, x);
    };
    await micList(id);
    return mic;
  }
  async function micList(id = localStorage.mic || '') {
    const list = ((await navigator.mediaDevices?.enumerateDevices().catch(() => [])) || []).filter(
      d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default',
    );
    $('mic').replaceChildren(
      new Option('Default microphone', ''),
      ...list.map(d => new Option(d.label || 'Microphone', d.deviceId)),
    );
    if (id && !list.some(d => d.deviceId === id)) $('mic').append(new Option('The one you chose last', id));
    $('mic').value = id;
  }
  function closeMic() {
    if (mic) {
      mic.stream.getTracks().forEach(t => t.stop());
      mic.ctx.close();
      mic = null;
      $('meter').firstChild.style.width = '0';
    }
  }
  let peak = 0;
  function level(m) {
    peak = Math.max(m, peak * 0.96);
    const db = 20 * Math.log10(peak || 1e-6);
    $('meter').firstChild.style.width = Math.max(0, Math.min(100, ((db + 54) / 54) * 100)) + '%';
    $('meter').classList.toggle('loud', peak > 0.97);
  }
  $('mic').onchange = () => {
    localStorage.mic = $('mic').value;
    closeMic();
  };
  let run = null;
  async function record() {
    if (app.mode === 'count' || app.mode === 'record') return finish();
    if (app.mode === 'play') stop();
    if (!(await settled())) return;
    app.mode = 'count';
    buttons();
    hint('Get ready.');
    let m;
    try {
      m = await openMic();
    } catch (e) {
      app.mode = 'idle';
      buttons();
      return hint(e.message, true);
    }
    if (app.mode !== 'count') return;
    const first = app.line,
      from = Math.max(0, S().lines[first].start - 0.35),
      t0 = m.ctx.currentTime + COUNT;
    let warned = false;
    // The kept sound begins a little before the sentence, so its scene second is from-PRE
    m.take = startTake({
      project: app.P.name,
      t0: t0 - PRE,
      api,
      about: {
        scene: app.scene + 1,
        first,
        from: from - PRE,
        lines: S().lines.map(l => ({ text: l.text, start: l.start, end: l.end })),
      },
      onfail: e => hint(`The sound is not reaching the studio: ${e} Keep this page open.`, true),
    });
    run = { first, from, t0, take: m.take };
    tell({ do: 'draw', t: from });
    clockAt(from);
    const step = () => {
      if (app.mode !== 'count' && app.mode !== 'record') return;
      const t = m.ctx.currentTime - t0,
        s = S();
      if (t < 0) tell({ do: 'countdown', left: -t, line: first });
      else {
        if (app.mode === 'count') {
          app.mode = 'record';
          hint('Recording. Press R to stop. Everything you say is kept.');
          buttons();
        }
        app.pos = from + t;
        draw(Math.min(app.pos, s.duration));
        mark(lineAt(app.pos));
        if (t > 2.5 && run.take.peak < 0.002 && !warned) {
          warned = true;
          hint(
            'There is no sound from this microphone. Choose another one below, or check that it is not muted.',
            true,
          );
        }
        // Whoever reads more slowly than the video may finish the last sentence
        const w = run.take.wave.slice(-32),
          talking = Math.max(0, ...w) > 60;
        if (app.pos >= s.duration && (!talking || app.pos > s.duration + 15)) return finish();
      }
      liveWave();
      app.raf = requestAnimationFrame(step);
    };
    step();
  }
  // The wave of what is being recorded, over the one of the scene
  function liveWave() {
    const cv = $('barwave'),
      g = cv.getContext('2d'),
      W = cv.clientWidth,
      H = cv.clientHeight,
      s = S(),
      w = run?.take?.wave;
    if (!w || !s) return;
    const x0 = ((run.from - PRE) / s.duration) * W,
      k = W / (s.duration * 40),
      from = run.drawn || 0;
    g.fillStyle = css('--red');
    for (let i = from; i < w.length; i++) {
      const x = x0 + i * k,
        h = Math.max(1, (w[i] / 255) * (H - 8));
      if (!i || Math.floor(x) !== Math.floor(x - k)) g.clearRect(Math.floor(x), 0, Math.max(1, Math.ceil(k)), H);
      g.fillRect(Math.floor(x), (H - h) / 2, Math.max(1, k), h);
    }
    run.drawn = w.length;
  }

  async function finish() {
    const m = mic,
      r = run,
      early = app.mode === 'count';
    cancelAnimationFrame(app.raf);
    const stopAt = r && m ? r.from + m.ctx.currentTime - r.t0 : 0,
      take = m?.take;
    if (m) m.take = null;
    if (early || !r || !take) {
      take?.cancel();
      app.mode = 'idle';
      app.line = r ? r.first : app.line;
      app.pos = S().lines[app.line].start;
      draw(app.pos);
      show();
      barWave(true);
      return hint('Stopped before the recording began.');
    }
    app.mode = 'save';
    buttons();
    hint('Saving.');
    await (app.keeping = keepTake({ take, stopAt, r }));
  }
  async function keepTake(u) {
    const { take, stopAt, r } = u;
    const n0 = app.P?.name;
    try {
      const x = await take.finish(stopAt);
      app.unsaved = null;
      if (app.P?.name !== n0) return;
      app.P = x.project || app.P;
      app.mode = 'idle';
      if (x.scene) app.scene = x.scene - 1;
      const s = S(),
        n = s?.lines.length || 0,
        end = x.next >= n,
        top = take.peak;
      if (x.empty) hint('That was too short, so there is nothing to keep.');
      else if (x.silent)
        hint('There was no sound from the microphone. Choose another one below, or check that it is not muted.', true);
      else if (x.loose)
        hint(
          'Saved, but the script was changed meanwhile and no longer has these sentences. The recording is on the Media page.',
          true,
        );
      else if (x.kept)
        hint(
          'You stopped in the middle of a sentence that was already recorded completely, so that one stays. The new recording is on the Media page.',
        );
      else
        hint(
          `${end && !x.part ? 'Scene recorded. Press Space to hear it' + (app.scene < app.P.scenes.length - 1 ? ', or choose the next scene' : '') + '.' : x.part ? 'Saved. The last sentence may be unfinished: press R to read it again, or go on with the next one.' : 'Saved. Press R to continue from the selected sentence.'}${top < 0.03 ? ' The sound is very quiet, so check the microphone.' : top > 0.985 ? ' It was too loud in places, so move back or lower the microphone level.' : ''}`,
          top < 0.03 || top > 0.985,
        );
      app.line = x.next >= n ? 0 : x.next;
      app.pos = x.done && x.next >= n ? 0 : s?.lines[app.line]?.start || 0;
      show();
      app.waved = '';
      await openScene();
      draw(app.pos);
      app.pages();
    } catch (e) {
      app.mode = 'idle';
      app.unsaved = Object.assign(u, { why: e.message });
      app.line = r.first;
      show();
      hint(e.message + ' ', true);
      const b = el('button', '', 'Try again');
      b.onclick = () => {
        app.mode = 'save';
        buttons();
        hint('Saving.');
        keepTake(u);
      };
      $('hint').append(b);
    }
  }
  // Leaving the page while recording: what was said is still kept
  function stop(quiet) {
    cancelAnimationFrame(app.raf);
    audio.pause();
    if (mic?.take) {
      const t = mic.take,
        at = app.mode === 'record' && run ? run.from + mic.ctx.currentTime - run.t0 : null;
      mic.take = null;
      const keep = () =>
        (app.keeping = t.finish(at).then(
          () => {
            app.unsaved = null;
            toast('The recording was saved.');
          },
          e => {
            app.unsaved = { why: e.message, again: keep };
            toast(e.message, true);
          },
        ));
      if (at !== null) keep();
      else t.cancel();
    }
    app.mode = 'idle';
    if (app.P && !quiet) {
      app.pos = Math.min(app.pos, S()?.duration || 0);
      buttons();
    }
  }
  $('rec').onclick = record;
  $('play').onclick = play;
  $('undo').onclick = async () => {
    try {
      refresh(await post(`projects/${app.P.name}/scenes/${app.scene + 1}/undo`));
      hint('The last change to the voice in this scene was undone.');
    } catch (e) {
      hint(e.message, true);
    }
  };
  $('remove').onclick = async () => {
    try {
      refresh(await post(`projects/${app.P.name}/scenes/${app.scene + 1}/remove`, { lines: [app.line] }));
      hint('Removed. Undo brings it back.');
    } catch (e) {
      hint(e.message, true);
    }
  };
  $('wpm').oninput = () => ($('wpmout').textContent = $('wpm').value + ' wpm');
  $('wpm').onchange = async () => {
    try {
      const some = app.P.scenes.some(s => s.recorded.some(Boolean));
      refresh(await post(`projects/${app.P.name}/settings`, { wpm: +$('wpm').value }));
      if (some)
        hint(
          'Sentences you already recorded keep their timing. To read one at the new pace, remove its recording first.',
        );
    } catch (e) {
      hint(e.message, true);
    }
  };
  $('save').onclick = () => app.keepVersion();
  $('versionsbtn').append(iconButton('clock', 'Versions', () => app.versions().catch(e => toast(e.message, true))));
  return { audio, closeMic, finish, keepTake, micList, openMic, play, record, stop };
}
