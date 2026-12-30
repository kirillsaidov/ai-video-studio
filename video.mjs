#!/usr/bin/env node
// Command line for every video. Run `node video.mjs` for help. The studio (npm start) uses the same commands.
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import * as L from './engine/lib.mjs';
import * as C from './engine/config.mjs';
import * as K from './engine/components.mjs';
import * as Spend from './engine/spend.mjs';
import * as U from './engine/users.mjs';
import { browser as chromium, confine } from './engine/browser.mjs';
import { TIDY, master } from './engine/mix.mjs';
import * as O from './engine/options.mjs';
import * as Out from './engine/output.mjs';
import * as Styles from './engine/styles.mjs';
import * as B3 from './engine/blender.mjs';
const { ROOT, COUNT, RATE, pad, mmss } = L,
  ARGS = process.argv.slice(2),
  YES = ARGS.includes('--yes'),
  [cmd, given, ...rest] = ARGS.filter(a => a !== '--yes');
C.enter(process.env.STUDIO_USER || '');
L.upgrade();
// A video is called by its id or its name
const name =
  !given || ['list', 'new', 'do', 'settings', 'components', 'schedule', 'work', 'ask'].includes(cmd)
    ? given
    : (L.find(given) ?? given);
const HELP = `node video.mjs list                       list the videos: id, and name where it is another one. Commands take both
node video.mjs new    "<name>" [--footage wide|tall|both] [--repo <folder in REPOS_DIR>] [--style ..] [--size 1080] [--fps 30] [--quality ..] [--voice own]   start a video with a script, or one made from footage
node video.mjs project <video> [name=value ...]    what describes this video: style, size, fps, quality, voice, pace ...
node video.mjs times  <video>             scene lengths and start times
node video.mjs stills <video> [1:5,2:10]  review images (scene:second), plus one contact sheet per scene
node video.mjs review <video>             look for cut-off or overlapping text, empty pictures and script mismatches
node video.mjs check  <video>             compile and run the D code shown on screen (code/check.json)
node video.mjs blender <video> [2]         small drafts of the 3D scenes for the preview (of all scenes, or of scene 2), and how long the finished ones take
node video.mjs blender <video> save 3d/x.py    the same scene as a Blender file beside it, to work on by hand
node video.mjs guide  <video>             video with the narration strip -> output/guide.mp4
node video.mjs clean  <video>             the picture only, no sound -> output/clean.mp4
node video.mjs final  <video> [--size 2160] [--fps 60] [--quality high] [--codec h265]    picture and your voice, captions, chapters -> output/final.mp4; with other values than the project's, a file beside it
node video.mjs voice  <video> <2:3> cut 1.2-1.9 | keep 0-3 | volume 3 | pause 0.5 | remove     change the recording of scene 2, sentence 3
node video.mjs voice  <video> <2> undo    take back the last change to the voice in scene 2
node video.mjs repo   <video> files [folder] | search "<regular expression>" [folder] | read <file> [1-80] | copy <file>     the repository it is about; copy puts a file in assets/
node video.mjs verify <video>             check the finished video file and the text for YouTube

Videos made from footage (their timeline is edit.json; change it only with these commands):
node video.mjs media  <video>             the footage, photos and sounds in this video
node video.mjs media  <video> add <file or folder>    from the footage folder or the video's own folder
node video.mjs media  <video> <name>      what is in it: shots, shake, sharpness, loudness, words
node video.mjs media  <video> <name> pictures [from-to]    still pictures with their times, to look at
node video.mjs media  <video> <name> remove    take it out of the project; the original stays
node video.mjs transcribe <video> [name]  speech recognition
node video.mjs transcribe <video> <name> text "<corrected text>"
node video.mjs timeline <video>           the timeline as text
node video.mjs edit   <video> '<operations>'    change it; @file reads them from a file; without operations, explains them
node video.mjs frames <video> 3,12.5 [tall] [keep]    pictures of the timeline at these seconds, as they will look; keep saves them in assets/
node video.mjs speak  <video> [id|all]    generate voice-overs that have no voice

For both kinds:
node video.mjs image  <video> "<description>" [--ratio 16:9] [--size 2K] [--from assets/x.png] [--name lake] [--model <id>] [--plain]     generated picture -> assets/
node video.mjs clip   <video> "<description>" [--seconds 5] [--ratio 16:9] [--size 1080p] [--from assets/x.png] [--sound]     generated video clip -> assets/
node video.mjs clip   <video> resume      collect clips that were not finished when the studio stopped
node video.mjs thumbnail <video>          thumbnail.js -> output/thumbnail.png
node video.mjs speak  <video> [2|2:3|all] generate the voice for sentences without one, for scene 2, for its sentence 3, or for all
node video.mjs music  <video> <style> [seed]     background music made here, free. The same number gives the same piece. --bpm 90 --key D --mood bright|dark
                                               --energy, --busy low|medium|high --length 120|video --parts pad,chords,melody,bass,drums --like <file> --use
                                               styles: ambient, lofi, calm, energetic, piano, acoustic, cinematic, suspense, corporate, synthwave, house, techno,
                                               drum-and-bass, hip-hop, jazz, funk, 8-bit, meditation
node video.mjs compose <video> "<description>"   instrumental music from ElevenLabs

Settings of the studio, the same as on its Settings page:
node video.mjs settings                   everything: settings, keys (never shown in full), components, spending
node video.mjs settings set <name> <value>
node video.mjs settings key <name>        save a key; it is read from standard input. An empty one removes it
node video.mjs settings test <key name>   try a key
node video.mjs settings models <chat|voice|listen|images|video>    models at OpenRouter, with prices
node video.mjs settings voices            voices at ElevenLabs
node video.mjs components [add|remove <name>]    optional downloads; D compilers are ldc@1.43.0 or dmd@2.114.0
node video.mjs components versions        D compilers that can be downloaded; choose one with: settings set d.active ldc@1.43.0

Videos made on a schedule, by an AI alone (the studio has to be running):
Series are made with: node video.mjs do series.add, series.list, series.plan, series.start
node video.mjs schedule                   what is planned, being made, or waiting for an answer
node video.mjs schedule add '<order>'     without an order, explains it
node video.mjs schedule run|remove <id>   start a planned one now, or take it off the plan
node video.mjs schedule answer <id> "<text>" | stop <id> | continue <id> | log <id>

Everything the studio can do, also what has no command of its own (projects, folders, trash, files, styles, users ...):
node video.mjs do                         the list of actions
node video.mjs do <action> '<json>'       for example: do projects.list '{"search":"ranges"}'

A scene is drawn again when its words change; a change in scenes.js or assets/ draws all of them again. Commands that cost money first say how much; add --yes after the user agreed.`;
const show = m => {
  console.log(C.hide(m));
  process.exit();
}; // help that was asked for
const die = m => {
  console.error(C.hide(m?.message || m));
  process.exit(1);
};
const progress = (p, text) => {
  if (process.env.STUDIO) console.log(`@${p.toFixed(3)} ${text}`);
};
// A person agrees to a price by pressing the button in the studio or with --yes. In scheduled videos the limits decide.
function agree(what, usd, ...key) {
  if (!U.may('generate')) die('You do not have the right to use paid services. Ask the admin.');
  const no = Spend.refusal(name, usd, Spend.ownPays(key));
  if (no) die(no);
  if (process.env.STUDIO || YES || Spend.unattended()) return;
  console.error(
    `${what} costs ${usd === null ? 'money, but the price is not known in advance' : Spend.about(usd)}. Ask the user first, then run the same command with --yes.`,
  );
  process.exit(2);
}
// Nobody is watching: an AI may work on its own video only, and may not change the rules it works under
if (Spend.unattended() && cmd !== 'work') {
  const P = process.env.STUDIO_PROJECT;
  if (
    (cmd === 'settings' && ['set', 'key', 'test'].includes(name)) ||
    (cmd === 'components' && name) ||
    cmd === 'schedule' ||
    cmd === 'new'
  )
    die('This is not possible while a scheduled video is being made.');
  if (P && name && !['settings', 'components', 'list', 'do'].includes(cmd) && name !== P)
    die(`Only the video "${P}" can be changed now.`);
  if (cmd === 'edit' && rest[0]?.startsWith('@')) {
    let f = '';
    try {
      f = fs.realpathSync(rest[0].slice(1));
    } catch {}
    if (!f.startsWith(fs.realpathSync(L.dir(P)) + '/')) die("Read operations from a file in the video's own folder.");
  }
}
if (cmd === 'do')
  try {
    const X = await import('./engine/actions.mjs'),
      P = process.env.STUDIO_PROJECT,
      a = X.ACTIONS[name];
    if (!name) {
      for (const a of X.list())
        console.log(
          `${a.name}${a.in.length ? ' {' + a.in.map(f => f.name + (f.required ? '' : '?')).join(', ') + '}' : ''}\n    ${a.about.split('\n')[0]}${a.paid ? ' Costs money.' : ''}${a.in
            .filter(f => f.about)
            .map(f => `\n      ${f.name}: ${f.about.split('\n')[0].slice(0, 300)}`)
            .join('')}`,
        );
      process.exit();
    }
    let x = {};
    if (rest.length)
      try {
        x = JSON.parse(rest[0] === '-' ? fs.readFileSync(0, 'utf8') : rest.join(' '));
      } catch (e) {
        die('Give the values as JSON, for example \'{"project":"my-video"}\'. ' + e.message);
      }
    x = X.byName(a, x);
    if (Spend.unattended() && a && !X.alone(name, x, P))
      die('This is not possible while a scheduled video is being made.');
    const r = await X.run(
      name,
      { ...x, confirm: YES || (Spend.unattended() && !a?.danger) },
      {
        via: 'command',
        job: (project, c, args) =>
          new Promise((ok, no) => {
            const k = spawn(
              process.execPath,
              [ROOT + '/video.mjs', c, ...(project ? [project] : []), ...args, ...(YES ? ['--yes'] : [])],
              { stdio: 'inherit' },
            );
            k.on('close', z => (z ? process.exit(z) : ok('finished')));
          }),
      },
    );
    if (r?.confirm) {
      console.error(`${r.danger || r.text} Ask the user first, then run the same command with --yes.`);
      process.exit(2);
    }
    console.log(typeof r?.text === 'string' && Object.keys(r).length === 1 ? r.text : JSON.stringify(r, null, 1));
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'turn') {
  const X = await import('./engine/chat.mjs');
  await X.turn(name, rest[0]);
  process.exit();
}
if (cmd === 'schedule' || cmd === 'work' || cmd === 'ask')
  try {
    const R = await import('./engine/runner.mjs'),
      { moment } = await import('./engine/dates.mjs'),
      zone = (await import('./engine/zone.mjs')).home(),
      when = t => (t ? moment(t, zone) : ''),
      // The same checks and rights as on the page
      act = async (a, x) => (await import('./engine/actions.mjs')).run(a, x, { via: 'command' });
    if (cmd === 'work') await R.make(name);
    else if (cmd === 'ask') {
      const id = process.env.STUDIO_RUN_ID;
      if (!id) die('Only a scheduled video asks this way. Ask the user directly.');
      await R.ask(id, rest.join(' '));
      console.log('Asked. Stop working now; you continue when the user has answered.');
    } else if (name === 'add') {
      if (!rest.length) show('An order looks like this:\n' + R.HELP);
      let x;
      try {
        x = JSON.parse(rest.join(' '));
      } catch (e) {
        die('This is not valid JSON: ' + e.message);
      }
      const i = await act('schedule.add', { order: x });
      console.log(
        `Planned: ${i.id}, ${i.next <= Date.now() ? 'as soon as the studio is free' : when(i.next)}.${C.get('schedule.on') ? '' : ' Jobs are still turned off in Settings (schedule.on).'}`,
      );
    } else if (name === 'remove') {
      await act('schedule.remove', { id: rest[0] });
      console.log('Removed.');
    } else if (name === 'run') {
      await act('schedule.run', { id: rest[0] });
      console.log('It starts as soon as the studio is free.');
    } else if (name === 'answer') {
      await act('schedule.answer', { id: rest[0], text: rest.slice(1).join(' ') });
      console.log('It continues.');
    } else if (name === 'continue') {
      await act('schedule.continue', { id: rest[0] });
      console.log('It continues.');
    } else if (name === 'stop') {
      const r = R.load(rest[0]);
      if (r.series) die('This belongs to a series. Stop it with: node video.mjs do series.stop');
      await R.markStopped(r.id);
      if (r.state === 'running' && r.pid && C.alive(r.pid, r.born))
        try {
          process.kill(r.pid, 'SIGTERM');
        } catch {}
      console.log('Stopped.');
    } else if (name === 'log') for (const l of R.load(rest[0]).log) console.log(`${when(l.at)}  ${l.text}`);
    else if (name) die(HELP);
    else {
      if (!C.get('schedule.on')) console.log('Jobs are turned off in Settings (schedule.on).\n');
      for (const i of R.items())
        if (i.next)
          console.log(
            `planned  ${i.id}  ${i.title}  ${when(i.next)}${['now', 'once'].includes(i.when.type) ? '' : `  (${R.words(i.when)})`}`,
          );
      for (const s of (await import('./engine/series.mjs')).list({ log: 0 }))
        console.log(`series   ${s.id}  ${s.title}  ${s.ready} of ${s.total} ready. ${s.status}`);
      for (const r of R.runs().filter(r => !r.series))
        console.log(
          `${r.state.padEnd(8)} ${r.id}  ${r.project || r.title}  ${r.state === 'done' ? '' : R.stagesOf(r)[r.stage] || ''}${r.question ? `\n         ${r.question.text.replace(/\n/g, '\n         ')}` : ''}${r.error ? `\n         ${r.error}` : ''}`,
        );
    }
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'settings')
  try {
    const [a, ...b] = rest;
    if (!name) {
      let g = '';
      for (const s of C.all()) {
        if (s.hidden || !s.applies) continue;
        if (s.group !== g) console.log(`\n${C.GROUPS[(g = s.group)]}`);
        console.log(
          `  ${s.name} = ${s.value === null ? `(${s.empty || 'empty'})` : s.value === '' ? `(${s.auto || 'not chosen'})` : s.value}\n      ${s.label}. ${s.help}${s.options ? ` Choices: ${Object.keys(s.options).join(', ')}.` : ''}`,
        );
      }
      console.log('\nKeys');
      for (const k of C.keys())
        console.log(
          `  ${k.name}: ${k.set ? `set, ends in ${k.ends}${k.from === '.env' ? ', from .env' : ''}` : 'not set'}`,
        );
      console.log('\nComponents');
      for (const c of K.list())
        console.log(
          `  ${c.name}: ${c.installed ? 'installed' : `not installed, ${c.about ? 'about ' : ''}${K.size(c.bytes)} to download`}`,
        );
      console.log(
        `\nSpent today: ${Spend.money(Spend.status().day)}, this week: ${Spend.money(Spend.status().week)}, this month: ${Spend.money(Spend.status().month)}`,
      );
    } else if (name === 'set') {
      const { value: v } = await (
        await import('./engine/actions.mjs')
      ).run('settings.set', { name: a, value: b.join(' ') }, { via: 'command' });
      console.log(`${a} = ${v === null ? '(empty)' : v}`);
    } else if (name === 'key') {
      if (b.length) die('Give the key on standard input, so it does not appear in the list of running programs.');
      C.setKey(a, fs.readFileSync(0, 'utf8'));
      const k = C.keys().find(k => k.name === a);
      console.log(k.set ? `Saved, ends in ${k.ends}. Try it with: node video.mjs settings test ${a}` : 'Removed.');
    } else {
      const S = await import('./engine/services.mjs');
      if (name === 'test') console.log(await S.testKey(a));
      else if (name === 'models')
        for (const m of await S.withPrices(a))
          console.log(
            `${m.id}  ${m.per ? (m.usd === null ? 'price not known' : '$' + +m.usd.toPrecision(2) + ' for ' + m.per) + '  ' : ''}${m.note || ''}${m.words === false ? 'text only, no word times' : ''}${m.frames?.includes('first_frame') || m.parameters?.input_references ? 'can start from a picture  ' : ''}${m.durations ? `${m.durations.join('/')} s, ${m.resolutions.join('/')}, ${m.ratios.join(' ')}` : ''}`,
          );
      else if (name === 'voices')
        for (const v of await S.elevenVoices()) console.log(`${v.id}  ${v.name}${v.own ? ' (yours)' : ''}`);
      else die(HELP);
    }
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'components')
  try {
    if (['add', 'remove'].includes(name)) U.needAdmin();
    if (name === 'add') {
      const got = await K.add(rest[0], (p, t) =>
        process.env.STUDIO
          ? progress(p, t)
          : process.stderr.isTTY
            ? process.stderr.write(`\r${t} ${Math.round(p * 100)}%   `)
            : 0,
      );
      if (/^(ldc|dmd)@/.test(got || '') && !C.get('d.active')) C.set('d.active', got);
      console.log(`${got || rest[0]} is installed.`);
    } else if (name === 'versions') {
      const v = await K.dVersions();
      for (const k of ['ldc', 'dmd']) console.log(`${k}: ${v[k].join(', ') || 'not for this computer'}`);
    } else if (name === 'remove') {
      K.remove(rest[0]);
      console.log('Removed.');
    } else
      for (const c of K.list())
        console.log(
          `${c.installed ? 'installed    ' : 'not installed'}  ${c.name.padEnd(16)} ${(c.bytes ? K.size(c.bytes) : '').padStart(7)}  ${c.label}. ${c.help}`,
        );
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'list') {
  console.log(
    L.list()
      .map(n => (L.title(n) === n ? n : `${n}  ${L.title(n)}`))
      .join('\n'),
  );
  process.exit();
}
if (!cmd || /^(-h|--help|help)$/.test(cmd)) show(HELP);
if (!name) die(`"${cmd}" needs the name of a video, or is no command. All commands:\n${HELP}`);
const flags = a => {
  const o = {};
  for (let i = 0; i < a.length; i++) {
    const k = /^--([a-z.]+)$/.exec(a[i])?.[1],
      v = a[i + 1]?.startsWith('--') ? undefined : a[i + 1];
    if (!k || (v === undefined && k !== 'footage')) die(HELP);
    o[k] = v ?? '';
    if (v !== undefined) i++;
  }
  return o;
};
if (cmd === 'new')
  try {
    const { footage, ...o } = flags(rest),
      film = footage !== undefined;
    const n = L.create(name, o.repo, { footage: film, format: footage || 'wide', options: o });
    console.log(
      film
        ? `Created ${L.dir(n)}. Add footage with: node video.mjs media ${n} add <file or folder>`
        : `Created ${L.dir(n)}. Start with SCRIPT.md, then scenes.js.`,
    );
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'check') {
  if (!U.may('code')) die('You do not have the right to run code. Ask the admin.');
}
if (['image', 'clip', 'compose'].includes(cmd)) {
  if (!U.may('generate')) die('You do not have the right to use paid services. Ask the admin.');
}
if (!L.exists(name)) die(`No video called "${name}". Videos: ${L.list().join(', ') || 'none yet'}`);
if (cmd === 'project')
  try {
    if (rest.length)
      await O.set(
        name,
        Object.fromEntries(
          rest.map(x => {
            const m = /^([a-z.]+)=(.*)$/s.exec(x);
            if (!m) die('Write options as name=value, for example fps=60.');
            return [m[1], m[2]];
          }),
        ),
      );
    const v = O.values(name);
    for (const o of O.form())
      if (o.name in v)
        console.log(
          `${o.name} = ${v[o.name] === '' ? '(not chosen)' : v[o.name]}\n    ${o.label}.${o.help ? ' ' + o.help : ''}${o.options ? ` Choices: ${Object.keys(o.options).filter(Boolean).join(', ')}.` : ''}`,
        );
    process.exit();
  } catch (e) {
    die(e);
  }
const [EXPORT, USUAL] = (() => {
    try {
      const x = {};
      if (cmd === 'final') {
        for (let i = 0; i < rest.length; i += 2) {
          const k = /^--(size|fps|quality|codec)$/.exec(rest[i])?.[1];
          if (!k || rest[i + 1] === undefined) die(HELP);
          x[k] = rest[i + 1];
        }
      }
      return [Out.spec(name, x), Out.spec(name)];
    } catch (e) {
      die(e);
    }
  })(),
  FPS = EXPORT.fps,
  STYLE = Styles.load(O.value(name, 'style'));
if (
  [
    'final',
    'guide',
    'clean',
    'speak',
    'transcribe',
    'image',
    'clip',
    'compose',
    'music',
    'thumbnail',
    'check',
    'blender',
    'stills',
  ].includes(cmd) ||
  (cmd === 'media' && rest[0] === 'add')
)
  L.working(name);
const V = L.dir(name),
  FILM = L.kind(name) === 'footage',
  T = L.timings(name),
  JOBS = Math.max(1, Math.min(+process.env.RENDER_JOBS || 4, os.cpus().length));
const ALONE = () => Spend.unattended() || !!C.user(),
  browser = () => chromium({ offline: ALONE() }).catch(die);
async function open(b, guide, extra = '', scale = 1) {
  const p = await b.newPage({ viewport: { width: 1920, height: guide ? 1380 : 1080 }, deviceScaleFactor: scale });
  await p.addInitScript(f => {
    window.CLIP_FPS = f;
  }, FPS);
  const sf = Styles.files(STYLE.name);
  if (sf.length)
    extra += `&style=${encodeURIComponent(`file://${STYLE.dir}/`)}&with=${sf.map(f => f.split('.').pop()).join(',')}`;
  p.on('pageerror', e => die('scenes.js: ' + e.message));
  await confine(p, [ROOT + '/engine', ROOT + '/node_modules', V, STYLE.dir], ALONE());
  await p.goto(`file://${ROOT}/engine/page.html?video=${name}&base=${encodeURIComponent(`file://${V}/`)}${extra}`);
  await p.evaluate(() => fontsReady());
  if (guide) await p.evaluate(() => document.body.classList.add('guide'));
  return p;
}
// at = the seconds that are needed, else the whole scene
const ready = async (p, n, at) => {
  await p
    .evaluate(n => {
      window.CLIPS = [];
      window.SHOTS = [];
      load(n);
    }, n - 1)
    .catch(() => {});
  await clipFrames(p);
  await shotFrames(p, at);
  await p
    .evaluate(
      async ([n, t]) => {
        load(n);
        seek(t, true);
        await window._wait;
        await document.fonts.ready;
        await Promise.all([...document.images].map(i => i.decode()));
      },
      [n - 1, at?.[0] ?? 0],
    )
    .catch(e => die('scenes.js: ' + e.message.split('\n')[0].replace(/^page.evaluate: (Error: )?/, '')));
};
// P.clip: footage inside a drawn scene is turned into single pictures, so every frame is exact
async function clipFrames(p) {
  const list = await p.evaluate(() => window.CLIPS || []),
    M = list.length && (await import('./engine/media.mjs'));
  for (const c of list) {
    const f = M.source(name, { file: c.src }),
      key = L.hash('2', String(FPS), c.src, String(fs.statSync(f).mtimeMs), JSON.stringify([c.in, c.dur, c.w])),
      d = `${V}/build/clips/${key}`;
    if (!fs.existsSync(d + '/done')) {
      fs.mkdirSync(d, { recursive: true });
      ff([
        '-ss',
        String(c.in),
        '-t',
        c.dur.toFixed(3),
        '-i',
        f,
        '-an',
        '-vf',
        `fps=${FPS},scale=${c.w}:-2`,
        '-q:v',
        '3',
        d + '/%05d.jpg',
      ]);
      fs.writeFileSync(d + '/done', '');
    }
    await p.evaluate(
      ([k, d, n]) => {
        (window.FRAMES ??= {})[k] = { d, n };
      },
      [c.key, `build/clips/${key}`, fs.readdirSync(d).length - 1],
    );
  }
}
// P.blender: 3D scenes. Blender renders the pictures that are missing
const LOOK3D = FILM ? 'fast' : O.value(name, 'render3d');
const shotsOn = (p, how) =>
  p
    .evaluate(() => window.SHOTS || [])
    .then(l => l.map(x => ({ x, shot: B3.shot(name, x, { size: EXPORT.size, fps: FPS, look: LOOK3D, ...how }) })));
const indexes = ({ x, shot }, at) =>
  at &&
  (shot.one
    ? [0]
    : at.map(t =>
        Math.min(shot.count - 1, Math.max(0, Math.floor(Math.min(x.dur - 0.01, t - x.t) * shot.fps + 1e-6))),
      ));
async function shotFrames(p, at) {
  try {
    const l = await shotsOn(p);
    if (!l.length) return;
    await B3.render(
      name,
      l.map(s => ({ shot: s.shot, only: indexes(s, at) })),
      progress,
    );
    await p.evaluate(
      l => l.forEach(([k, f]) => ((window.FRAMES ??= {})[k] = f)),
      l.map(({ x, shot }) => [x.name, { d: `build/3d/${shot.id}`, n: shot.count, fps: shot.fps, ext: shot.ext }]),
    );
  } catch (e) {
    die(e);
  }
}
// The 3D scenes of several scenes in one go, because starting Blender takes a while
async function shotsOf(b, list, how) {
  const p = await open(b, false),
    all = [];
  for (const n of list) {
    await p
      .evaluate(n => {
        window.SHOTS = [];
        load(n);
      }, n - 1)
      .catch(e => die('scenes.js: ' + e.message.split('\n')[0].replace(/^page.evaluate: (Error: )?/, '')));
    all.push(...(await shotsOn(p, how).catch(die)).map(s => ({ ...s, scene: n })));
  }
  await p.close();
  return all;
}
const ff = a => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] });
const frames = (n, lead) => Math.round((T[n - 1].duration + lead) * FPS);

async function picture(kind, o = USUAL) {
  // renders the scenes that changed and joins them; returns the file
  const guide = kind === 'guide',
    FPS = o.fps,
    out = `${V}/build/${kind}${Out.suffix(o)}`,
    lead = guide ? COUNT : 0;
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(V + '/output', { recursive: true });
  const files = f =>
    fs.existsSync(f)
      ? fs
          .readdirSync(f, { recursive: true })
          .map(x => `${f}/${x}`)
          .filter(x => fs.statSync(x).isFile())
          .sort()
      : [];
  const look = L.hash(
    'v2',
    kind,
    JSON.stringify([o.size, o.fps, o.quality, o.codec, STYLE.name]),
    ...Styles.files(STYLE.name).map(f => fs.readFileSync(`${STYLE.dir}/${f}`)),
    ...['page.html', 'style.css', 'engine.js', 'parts.js'].map(f => fs.readFileSync(`${ROOT}/engine/${f}`)),
    fs.readFileSync(V + '/scenes.js'),
    ...files(V + '/assets').flatMap(f => [f.slice(V.length), fs.readFileSync(f)]),
    ...(fs.existsSync(V + '/3d')
      ? [
          LOOK3D,
          fs.readFileSync(ROOT + '/engine/stage.py'),
          ...files(V + '/3d').flatMap(f => [f.slice(V.length), fs.readFileSync(f)]),
        ]
      : []),
  );
  const key = n => L.hash(look, String(n), String(T.length), JSON.stringify(T[n - 1])),
    mp4 = n => `${out}/${pad(n)}.mp4`,
    mark = n => `${out}/${pad(n)}.key`;
  const q = T.map((_, i) => i + 1)
    .filter(n => !(fs.existsSync(mp4(n)) && fs.existsSync(mark(n)) && fs.readFileSync(mark(n), 'utf8') === key(n)))
    .sort((a, b) => T[b - 1].duration - T[a - 1].duration);
  const all = q.reduce((a, n) => a + frames(n, lead), 0),
    count = q.length;
  let done = 0;
  if (count) {
    const b = await browser();
    if (fs.existsSync(V + '/3d')) {
      const l = await shotsOf(b, q, { size: o.size, fps: o.fps });
      await B3.render(name, l, (x, t) => progress(x * 0.9, t)).catch(die);
      B3.tidy(
        name,
        l.map(s => s.shot),
      );
    }
    progress(0, `Drawing ${count} scene${count > 1 ? 's' : ''}`);
    await Promise.all(
      Array.from({ length: Math.min(JOBS, count) }, async () => {
        let n;
        while ((n = q.shift())) {
          const p = await open(b, guide, '', o.size / 1080);
          await ready(p, n);
          const N = frames(n, lead);
          fs.rmSync(mark(n), { force: true });
          const f = spawn(
            'ffmpeg',
            [
              '-y',
              '-loglevel',
              'error',
              '-f',
              'image2pipe',
              '-c:v',
              'mjpeg',
              '-framerate',
              FPS,
              '-i',
              '-',
              '-vf',
              'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
              ...Out.encoder(o),
              '-threads',
              '3',
              mp4(n),
            ],
            { stdio: ['pipe', 'inherit', 'inherit'] },
          );
          f.on('error', e => die('ffmpeg: ' + e.message));
          f.stdin.on('error', () => {});
          const closed = new Promise(r => f.on('close', r));
          let img;
          for (let i = 0; i < N; i++) {
            const changed = await p.evaluate(
              async ([t, g]) => {
                const h = seek(t, g),
                  c = h !== window._p;
                window._p = h;
                await window._wait;
                return c;
              },
              [i / FPS - lead, guide],
            );
            if (changed || !img) img = await p.screenshot({ type: 'jpeg', quality: 95 });
            if (!f.stdin.write(img)) await Promise.race([closed, new Promise(r => f.stdin.once('drain', r))]);
            if (++done % 45 === 0) progress((done / all) * 0.95, `Drawing ${count} scene${count > 1 ? 's' : ''}`);
          }
          f.stdin.end();
          if (await closed) die(`Scene ${n} could not be encoded.`);
          fs.writeFileSync(mark(n), key(n));
          await p.close();
          console.log(`scene ${n}: ${N} frames`);
        }
      }),
    );
    await b.close();
  } else console.log('No scene has changed.');
  fs.writeFileSync(out + '/list.txt', T.map((_, i) => `file '${mp4(i + 1).replace(/'/g, "'\\''")}'`).join('\n'));
  const file = kind === 'final' ? `${out}/picture.mp4` : `${V}/output/${kind}.mp4`;
  ff(['-f', 'concat', '-safe', '0', '-i', out + '/list.txt', '-c', 'copy', '-movflags', '+faststart', file]);
  return file;
}

const span = t => {
  const m = /^([\d.]+)-([\d.]+)$/.exec(t || '');
  if (!m) die('Give the part as from-to in seconds, for example 1.2-1.9.');
  return [+m[1], +m[2]];
};
if (FILM && ['times', 'stills', 'blender', 'review', 'check', 'guide', 'clean', 'voice'].includes(cmd))
  die(`"${name}" is made from footage. Use timeline, frames and edit instead.`);
if (
  !FILM &&
  !T.length &&
  ['times', 'stills', 'blender', 'review', 'guide', 'clean', 'final', 'speak', 'thumbnail', 'compose'].includes(cmd)
)
  die('SCRIPT.md has no scenes yet. Each one starts with a line like "## 1. Opening".');
if (!FILM && ['transcribe', 'frames'].includes(cmd))
  die(`"${name}" is a video with a script, not one made from footage.`);
if (
  (FILM && ['final', 'speak', 'frames'].includes(cmd)) ||
  ['media', 'transcribe', 'verify', 'timeline', 'edit'].includes(cmd)
)
  try {
    const E = await import('./engine/edit.mjs'),
      M = await import('./engine/media.mjs'),
      F = await import('./engine/film.mjs');
    if (cmd === 'media') {
      const [a, b, c] = rest;
      if (!a) console.log(M.describe(name));
      else if (a === 'add') {
        if (!b) die('Say which file or folder.');
        const r = await M.add(name, b, progress);
        console.log(`Added: ${r.ids.join(', ')}${r.bad.length ? `\nNot usable: ${r.bad.join(' ')}` : ''}`);
      } else if (b === 'pictures') {
        const [f, t] = c ? span(c) : [];
        console.log((await M.sheet(name, a, f, t)).join('\n'));
      } else if (b === 'remove') {
        await M.forget(name, a);
        console.log('Removed. The original file was not touched.');
      } else if (b) die(HELP);
      else {
        await M.prepare(name, a, p => progress(p, 'Preparing footage'));
        console.log(M.describe(name, a));
      }
    } else if (cmd === 'transcribe') {
      const S = await import('./engine/listen.mjs'),
        [a, b, ...c] = rest;
      if (b === 'text') {
        S.correct(name, a, c.join(' '));
        console.log('Saved.');
      } else {
        const p = S.plan(name, a ? [a] : null);
        if (!p.ids.length) die('Everything with sound already has a transcript.');
        if (p.provider !== 'vosk')
          agree(`Speech recognition for ${L.mmss(p.seconds)}`, await S.estimate(p), 'openrouter', 'listen');
        for (const id of await S.transcribe(name, p, progress))
          console.log(
            `${id}: ${M.transcript(name, id).words.length} words, ${M.transcript(name, id).language || 'language not given'}`,
          );
      }
    } else if (cmd === 'timeline') {
      console.log(E.describe(name));
      const bad = F.problems(name);
      if (bad.length) console.log('\nTo look at:\n' + bad.join('\n'));
    } else if (cmd === 'edit') {
      if (!rest.length) show(E.HELP);
      let q =
        rest[0] === '-'
          ? fs.readFileSync(0, 'utf8')
          : rest[0].startsWith('@')
            ? fs.readFileSync(rest[0].slice(1), 'utf8')
            : rest.join(' ');
      try {
        q = JSON.parse(q);
      } catch (e) {
        die('This is not valid JSON: ' + e.message);
      }
      const r = await E.apply(name, q);
      console.log(
        (r.ids.filter(Boolean).length ? `Done: ${r.ids.filter(Boolean).join(', ')}\n` : 'Done.\n') + E.describe(name),
      );
    } else if (cmd === 'frames') {
      const t = (rest[0] || '').split(',').map(Number);
      if (t.some(x => !Number.isFinite(x))) die('Give the seconds, for example 3,12.5');
      let f = await F.stills(name, t, rest.includes('tall') ? 'tall' : rest.includes('wide') ? 'wide' : undefined);
      if (rest.includes('keep'))
        f = f.map(x => {
          const to = `assets/frame-${(+x.split('/').pop().slice(0, -4)).toFixed(2).replace('.', '-')}.jpg`;
          fs.mkdirSync(V + '/assets', { recursive: true });
          fs.copyFileSync(x, `${V}/${to}`);
          return to;
        });
      console.log(f.join('\n'));
    } else if (cmd === 'final') console.log(await F.render(name, progress, EXPORT));
    else if (cmd === 'verify') {
      const X = await import('./engine/verify.mjs'),
        bad = [...(await X.verify(name)), ...X.publishProblems(name)];
      console.log(bad.join('\n') || 'No problems found.');
      if (bad.length) process.exit(1);
    } else {
      const { say, estimate, ensure } = await import('./engine/speech.mjs');
      await ensure(name);
      const vo = L.settings(name).voice;
      if (!vo?.provider) die('Choose a voice in the studio first.');
      const all = E.load(name).over.filter(o => o.type === 'voice'),
        todo = rest[0] === 'all' ? all : rest[0] ? all.filter(o => o.id === rest[0]) : all.filter(o => !o.file);
      if (!todo.length) die('There is no voice-over to generate.');
      agree(
        `Generating ${todo.length} voice-over${todo.length > 1 ? 's' : ''}`,
        await estimate(
          vo,
          todo.reduce((a, o) => a + o.text.length, 0),
        ),
        vo.provider,
        'voice',
      );
      let k = 0;
      for (const o of todo) {
        progress(k++ / todo.length, 'Generating the voice');
        await E.setVoice(name, o.id, await say(name, L.spoken(o.text, vo.say), vo), 'voice');
      }
      console.log(`${todo.length} voice-overs`);
    }
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'repo')
  try {
    const R = await import('./engine/repo.mjs'),
      [a, b, c] = rest;
    if (!['files', 'search', 'read', 'copy'].includes(a) || (a !== 'files' && !b)) die(HELP);
    console.log(R[a](name, b, c));
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'image' || cmd === 'clip')
  try {
    const G = await import('./engine/generate.mjs'),
      o = {},
      w = [];
    for (let i = 0; i < rest.length; i++) {
      const k = /^--(ratio|size|seconds|from|name|sound|model|plain)$/.exec(rest[i])?.[1];
      if (k === 'sound') o.sound = true;
      else if (k === 'plain') o.style = false;
      else if (k) o[k === 'size' ? 'resolution' : k] = rest[++i];
      else if (rest[i].startsWith('--')) die(HELP);
      else w.push(rest[i]);
    }
    const show = r => console.log(`${r.file}${r.media ? `\nIn the project as: ${r.media}` : ''}`);
    if (cmd === 'clip' && w[0] === 'resume' && w.length === 1) {
      const r = await G.resume(name, progress);
      r.forEach(show);
      if (!r.length) console.log('Nothing is waiting.');
      process.exit();
    }
    const p = await G.plan(name, cmd, { ...o, prompt: w.join(' ') });
    agree(
      cmd === 'image' ? 'A picture' : `A clip of ${p.seconds} s in ${p.resolution || 'standard quality'}`,
      p.usd,
      'openrouter',
      cmd === 'image' ? 'images' : 'video',
    );
    progress(0.05, cmd === 'image' ? 'Making the picture' : 'Making the clip');
    show(cmd === 'image' ? await G.image(name, p) : await G.clip(name, p, progress));
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'voice')
  try {
    const [w, a, b] = rest,
      [s, k] = (w || '').split(':').map(Number),
      scene = T[s - 1];
    if (!scene) die('Say which scene and sentence, for example 2:3.');
    if (a === 'undo') console.log(L.undoRecording(name, s) ? 'Done.' : 'There is nothing to undo.');
    else {
      if (!scene.lines[k - 1]) die('There is no such sentence.');
      if (a === 'remove') L.removeLines(name, s, scene, [k - 1]);
      else if (a === 'cut' || a === 'keep') L.editLine(name, s, scene, k - 1, { steps: [{ [a]: span(b) }] });
      else if ((a === 'volume' || a === 'pause') && Number.isFinite(+b)) L.editLine(name, s, scene, k - 1, { [a]: +b });
      else die(HELP);
      console.log('Done. Take it back with: voice ' + name + ' ' + s + ' undo');
    }
    process.exit();
  } catch (e) {
    die(e);
  }
if (cmd === 'times') {
  let t = 0;
  for (const s of T) {
    console.log(`${mmss(t)}  ${s.duration.toFixed(1).padStart(5)}s  ${s.title}`);
    t += s.duration;
  }
  console.log(`total ${mmss(t)}`);
} else if (cmd === 'stills') {
  const out = V + '/build/stills';
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const bare = rest.includes('clean'),
    at =
      rest[0] && rest[0] !== 'clean'
        ? rest[0].split(',').map(x => x.split(':').map(Number))
        : T.flatMap((s, i) => [0.12, 0.3, 0.5, 0.7, 0.85, 0.98].map(f => [i + 1, +(s.duration * f).toFixed(1)]));
  const b = await browser();
  if (fs.existsSync(V + '/3d'))
    await B3.render(
      name,
      (await shotsOf(b, [...new Set(at.map(a => a[0]))])).map(s => ({
        shot: s.shot,
        only: indexes(
          s,
          at.filter(a => a[0] === s.scene).map(a => a[1]),
        ),
      })),
      progress,
    ).catch(die);
  const p = await open(b, !bare),
    shots = [];
  for (const [n, t] of at) {
    await ready(
      p,
      n,
      at.filter(a => a[0] === n).map(a => a[1]),
    );
    await p.evaluate(async t => {
      seek(t, true);
      await window._wait;
    }, t);
    await p.evaluate(() => document.fonts.ready);
    const file = `${out}/${pad(n)}_${String(Math.round(t * 10)).padStart(4, '0')}.png`;
    await p.screenshot({ path: file });
    shots.push({ file, time: T.slice(0, n - 1).reduce((a, s) => a + s.duration, 0) + t });
  }
  await b.close();
  await (await import('./engine/film.mjs')).cover(name, shots);
  for (const n of new Set(at.map(a => a[0])))
    ff([
      '-pattern_type',
      'glob',
      '-i',
      `${out}/${pad(n)}_*.png`,
      '-vf',
      `scale=960:-1,tile=2x${Math.min(5, Math.ceil(fs.readdirSync(out).filter(f => f.startsWith(pad(n) + '_')).length / 2))}:padding=8`,
      '-frames:v',
      '1',
      `${out}/sheet${pad(n)}.png`,
    ]);
  console.log(out);
} else if (cmd === 'blender') {
  const file = rest[0] === 'save' && rest[1],
    want = rest[0] && !file ? [+rest[0]] : T.map((_, i) => i + 1);
  if (want.some(n => !T[n - 1])) die('Give the number of a scene, or nothing for all of them.');
  const b = await browser(),
    small = await shotsOf(b, want, { draft: true }),
    full = await shotsOf(b, want);
  await b.close();
  if (file) {
    const s = small.find(s => s.x.file === file);
    if (!s) die(`No scene in scenes.js shows ${file}.`);
    show(await B3.toBlend(name, s.x).catch(die));
  }
  if (!small.length) show('There are no 3D scenes here. In scenes.js they are P.blender(c, { file: "3d/name.py" }).');
  try {
    await B3.render(name, small, progress);
    for (const { x, shot } of small) await B3.draft(name, x, shot);
    fs.writeFileSync(V + '/build/3d/drafts', String(Date.now()));
    B3.tidy(
      name,
      [...small, ...full].map(s => s.shot),
    );
  } catch (e) {
    die(e);
  }
  const todo = full.reduce((a, s) => a + B3.missing(s.shot).length, 0),
    each = B3.speed(LOOK3D === 'realistic' ? 'real' : 'fast');
  console.log(
    small
      .map(
        ({ scene, x }) =>
          `scene ${scene}: ${x.file}, ${x.still === undefined ? x.dur + ' s' : 'one picture'}, draft ready`,
      )
      .join('\n') +
      (todo
        ? `\nFor the finished video ${todo} pictures are still to be rendered${each ? `, ${B3.minutes(todo * each)} on this computer, less where nothing moves` : ''}.`
        : '\nAll finished pictures are there.'),
  );
} else if (cmd === 'guide' || cmd === 'clean') console.log(await picture(cmd));
else if (cmd === 'final') {
  try {
    (await import('./engine/film.mjs')).whole(name);
  } catch (e) {
    die(e.message);
  }
  const gaps = T.flatMap((s, i) =>
    L.recordedIn(name, i + 1, s).map((r, k) => (r ? null : `scene ${i + 1}, sentence ${k + 1}`)),
  ).filter(Boolean);
  const unsure = T.flatMap((s, i) =>
    L.recordedIn(name, i + 1, s).map((r, k) => (r?.part ? `scene ${i + 1}, sentence ${k + 1}` : null)),
  ).filter(Boolean);
  if (unsure.length)
    console.log(
      `May be unfinished, listen to them: ${unsure.slice(0, 8).join('; ')}${unsure.length > 8 ? `; and ${unsure.length - 8} more` : ''}.`,
    );
  if (gaps.length)
    die(`Not recorded yet: ${gaps.slice(0, 5).join('; ')}${gaps.length > 5 ? `; and ${gaps.length - 5} more` : ''}.`);
  let pic = await picture('final', EXPORT);
  progress(0.96, 'Adding your voice');
  const wav = V + '/build/final/voice.wav',
    parts = T.map((s, i) => L.voice(name, i + 1, s, frames(i + 1, 0), FPS)),
    x = new Int16Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    x.set(p, o);
    o += p.length;
  }
  fs.mkdirSync(V + '/build/final', { recursive: true });
  fs.writeFileSync(wav, L.writeWav(x));
  const out = `${V}/output/${Out.fileName(EXPORT)}`,
    tmp = V + '/build/final/final.mp4';
  try {
    const E = await import('./engine/edit.mjs'),
      e = E.load(name);
    let voice = wav,
      pre = TIDY;
    const quiet = !!e.base.voice?.muted;
    if (quiet) {
      fs.writeFileSync(wav, L.writeWav(x.fill(0)));
      console.log('The voice track is muted, so the voice is not in this video.');
    }
    const F = await import('./engine/film.mjs'),
      { layout } = await import('./engine/layout.mjs'),
      l = layout({ ...e, fps: FPS }),
      dir = V + '/build/film';
    fs.mkdirSync(dir, { recursive: true });
    if (F.covered(e, l) || l.over.some(o => !o.hidden && o.type !== 'music')) {
      pic = await F.overlay(
        name,
        { ...e, fps: FPS },
        l,
        E.media(name),
        'wide',
        dir,
        pic,
        T.map((_, i) => fs.readFileSync(`${V}/build/final${Out.suffix(EXPORT)}/${pad(i + 1)}.key`, 'utf8')),
        EXPORT,
        progress,
      );
      const s = await F.withSounds(name, l, wav, x.length / RATE, dir);
      if (s) {
        voice = s;
        pre = 'anull';
      }
    }
    await master({
      picture: pic,
      sound: voice,
      seconds: x.length / RATE,
      music: await F.tune(name, l, dir),
      level: L.settings(name).music?.level ?? -14,
      out: tmp,
      pre,
      quiet,
    });
  } catch (e) {
    die(e);
  }
  fs.renameSync(tmp, out);
  // captions: up to two lines of 42 characters, split in proportion to length
  const tc = t => {
    const ms = Math.round(t * 1000);
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
  };
  let base = 0,
    k = 0,
    srt = '',
    chap = '';
  T.forEach((s, i) => {
    chap += `${mmss(base)} ${s.title.replace(/^\d+\.\s*/, '')}\n`;
    for (const l of s.lines) {
      const rows = [''];
      for (const w of l.text.split(' ')) {
        if (rows.at(-1) && (rows.at(-1) + ' ' + w).length > 42) rows.push('');
        rows[rows.length - 1] += (rows.at(-1) ? ' ' : '') + w;
      }
      let c = 0;
      for (let j = 0; j < rows.length; j += 2) {
        const two = rows.slice(j, j + 2),
          len = two.join(' ').length + 1,
          f = x => base + l.start + (l.end - l.start) * Math.min(1, x / (l.text.length + 1));
        srt += `${++k}\n${tc(f(c))} --> ${tc(f(c + len))}\n${two.join('\n')}\n\n`;
        c += len;
      }
    }
    base += frames(i + 1, 0) / FPS;
  });
  fs.writeFileSync(V + '/output/captions.srt', srt);
  fs.writeFileSync(V + '/output/chapters.txt', chap);
  progress(1, 'Done');
  console.log(out);
} else if (cmd === 'thumbnail') {
  if (!fs.existsSync(V + '/thumbnail.js')) die('This video has no thumbnail.js yet.');
  fs.mkdirSync(V + '/output', { recursive: true });
  const b = await browser(),
    p = await open(b, false, '&thumb=1');
  await ready(p, 1);
  await p.evaluate(() => seek(1e6, false));
  const big = V + '/build/thumbnail.png',
    out = V + '/output/thumbnail.png';
  await p.screenshot({ path: big });
  await b.close();
  ff(['-i', big, '-vf', 'scale=1280:720:flags=lanczos', out]);
  console.log(out);
} else if (cmd === 'review') {
  const b = await browser(),
    p = await open(b, false);
  const n = await p.evaluate(() => SCENES.length);
  let bad = 0;
  const say = (s, t, m) => {
    bad++;
    console.log(`scene ${s}${t === null ? '' : ` at ${t.toFixed(1)}s`}: ${m}`);
  };
  if (n !== T.length) say(Math.min(n, T.length) + 1, null, `SCRIPT.md has ${T.length} scenes, scenes.js has ${n}`);
  for (let i = 1; i <= Math.min(n, T.length); i++) {
    const e = await p.evaluate(i => {
      try {
        load(i - 1);
        return '';
      } catch (e) {
        return e.message;
      }
    }, i);
    if (e) {
      say(i, null, e.replace(/^scene \d+: /i, ''));
      continue;
    }
    for (const w of await p.evaluate(() => MOVED))
      console.log(
        `scene ${i}, not a fault: scenes.js waits for "${w}" from before a change of the script. It now follows the new sentence.`,
      );
    await p.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
    });
    const seen = new Map();
    let empty = 0;
    for (let t = 0.5; t < T[i - 1].duration; t += 0.5) {
      const r = await p.evaluate(t => {
        seek(t, false);
        return problems();
      }, t);
      for (const m of r.out) {
        const q = seen.get(m) || { t, n: 0 };
        q.n++;
        seen.set(m, q);
      }
      empty = r.blank ? empty + 0.5 : 0;
      if (empty === 2.5) say(i, t - 2, 'the picture is empty for more than 2 seconds');
    }
    for (const [m, q] of seen) if (q.n > 1 || !m.startsWith('texts')) say(i, q.t, m);
  } // a single overlap is one part replacing another
  await b.close();
  console.log(bad ? `${bad} thing${bad > 1 ? 's' : ''} to look at` : 'No problems found.');
} else if (cmd === 'speak') {
  const { say, estimate, ensure } = await import('./engine/speech.mjs');
  await ensure(name).catch(die);
  const vo = L.settings(name).voice;
  if (!vo?.provider) die('Choose a voice in the studio first.');
  const [a, k] = (rest[0] || '').split(':'),
    only = a && a !== 'all' ? +a : 0;
  if (only && !T[only - 1]) die('No such scene.');
  const todo = T.flatMap((s, i) => {
    const r = L.recordedIn(name, i + 1, s);
    return s.lines.map((l, j) => ({
      s: i + 1,
      j,
      text: l.text,
      have: !!r[j],
      before: s.lines[j - 1]?.text,
      after: s.lines[j + 1]?.text,
    }));
  }).filter(x => (k ? x.s === only && x.j === +k - 1 : only ? x.s === only : a === 'all' || !x.have));
  if (!todo.length) die('Every sentence already has a voice.');
  const spoken = t => L.spoken(t, vo.say);
  {
    const n = todo.reduce((a, x) => a + spoken(x.text).length, 0);
    agree(
      `Generating ${todo.length} sentence${todo.length > 1 ? 's' : ''}`,
      await estimate(vo, n),
      vo.provider,
      'voice',
    );
  }
  const got = new Map(),
    q = [...todo];
  let n = 0,
    err;
  progress(0, 'Generating the voice');
  await Promise.all(
    [1, 2, 3].map(async () => {
      let x;
      while (!err && (x = q.shift()))
        try {
          const pcm = await say(name, spoken(x.text), vo, {
            before: x.before && spoken(x.before),
            after: x.after && spoken(x.after),
          });
          if (!got.has(x.s)) got.set(x.s, []);
          got.get(x.s).push({ line: x.j, pcm, kind: 'voice' });
          progress(++n / todo.length, 'Generating the voice');
        } catch (e) {
          err = e;
        }
    }),
  );
  for (const [s, c] of got) L.addClips(name, s, T[s - 1], c); // keep what was paid for, even if a later sentence failed
  if (err) die(err.message);
  console.log(`${n} sentences`);
} else if (cmd === 'music' || cmd === 'compose') {
  fs.mkdirSync(V + '/audio', { recursive: true });
  const Tunes = await import('./engine/tunes.mjs');
  let file, tune;
  try {
    if (cmd === 'music') {
      const named = rest[0] && !rest[0].startsWith('--'),
        x = named ? { style: rest[0] } : {};
      let always = false;
      for (let i = named ? 1 : 0; i < rest.length; i++) {
        const k = rest[i].replace(/^--/, '');
        if (k === rest[i]) x.seed = k;
        else if (k === 'use') always = true;
        else if (k === 'as') Object.assign(x, JSON.parse(rest[++i]));
        else if (['bpm', 'key', 'mood', 'energy', 'busy', 'length', 'like', 'parts'].includes(k))
          x[k] = k === 'parts' ? (rest[++i] || '').split(',') : rest[++i];
        else die(`Unknown: --${k}. Possible: --bpm --key --mood --energy --busy --length --parts --like --use`);
      }
      tune = Tunes.make(name, x.version ? x : await Tunes.wish(name, x), p => progress(p, 'Making music'));
      const used = await Tunes.use(name, tune, always);
      console.log(
        `${V}/${tune.file}\n${Tunes.about(tune)}, ${tune.seconds} s${used ? '' : '. Not used yet: add --use, or do music.use'}`,
      );
    } else {
      if (!rest[0]) die('Describe the music.');
      agree('Composing music', null, 'elevenlabs');
      progress(0.1, 'Composing music');
      file = 'audio/music-composed.mp3';
      for (let k = 2; fs.existsSync(V + '/' + file); k++) file = `audio/music-composed-${k}.mp3`;
      await (
        await import('./engine/speech.mjs')
      ).compose(
        name,
        rest[0],
        Math.min(
          300,
          FILM
            ? (await import('./engine/layout.mjs')).layout((await import('./engine/edit.mjs')).load(name)).duration ||
                60
            : T.reduce((a, s) => a + s.duration, 0),
        ),
        V + '/' + file,
      );
    }
  } catch (e) {
    die(e.message);
  }
  if (file) {
    Tunes.record(name, { file, about: rest[0].slice(0, 200), seconds: Tunes.secondsOf(`${V}/${file}`) });
    const used = await Tunes.use(name, { file, about: rest[0].slice(0, 200) });
    console.log(`${V}/${file}${used ? '' : '\nNot used yet: do music.use'}`);
  }
} else if (cmd === 'check') {
  const C = V + '/code';
  if (!fs.existsSync(C + '/check.json'))
    show('This video has no code to check: code/check.json lists the scenes with code.');
  const list = JSON.parse(fs.readFileSync(C + '/check.json')),
    DC = K.dActive();
  if (!DC) die('No D compiler is installed. Add one in Settings, or with: node video.mjs components add ldc');
  const env = { ...process.env, PATH: DC.path + ':' + K.PATH() },
    opt = { cwd: C + '/project', env },
    out = V + '/build/check';
  fs.mkdirSync(out, { recursive: true });
  execFileSync('dub', ['build', '--compiler=' + DC.bin], { ...opt, stdio: ['ignore', 'ignore', 'inherit'] });
  const data = k =>
    execFileSync('dub', ['describe', '--compiler=' + DC.bin, `--data=${k}`, '--data-list'], {
      ...opt,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean);
  const inc = data('import-paths').map(x => '-I' + x),
    libs = data('linker-files').filter(x => x.endsWith('.a'));
  const b = await browser(),
    p = await open(b, false);
  for (const c of list) {
    const x = await p.evaluate(n => {
      seek(load(n - 1), false);
      return [...document.querySelector('pre.code').children].map(x => x.textContent).join('\n');
    }, c.scene);
    fs.writeFileSync(
      `${C}/screen${c.scene}.d`,
      c.wrap
        ? `import std.stdio;\n${(c.imports || []).map(i => `import ${i};\n`).join('')}\nvoid main()\n{\n${x}\n}\n`
        : x + '\n',
    );
  }
  await b.close();
  const run = (x, a) =>
    new Promise(r => {
      let o = '';
      const c = spawn(x, a, { ...opt, stdio: ['ignore', 'pipe', 'pipe'] });
      c.stdout.on('data', d => (o += d));
      c.stderr.on('data', d => (o += d));
      c.on('close', code => r([code, o]));
    });
  const todo = [...list];
  await Promise.all(
    [1, 2, 3].map(async () => {
      let c;
      while ((c = todo.shift())) {
        const f = `${C}/screen${c.scene}.d`,
          x = `${out}/screen${c.scene}`;
        const [code, log] = await run(DC.bin, ['-g', '-d', ...inc, f, ...libs, `-od=${out}/obj${c.scene}`, `-of=${x}`]);
        let ok,
          txt = log;
        if (c.error) ok = code !== 0 && log.includes(c.error);
        else {
          ok = code === 0;
          if (ok) {
            const [rc, o] = await run(x, []);
            ok = rc === 0;
            txt = o;
          }
        }
        fs.writeFileSync(x + '.txt', txt);
        if (!ok) process.exitCode = 1;
        console.log(
          `scene ${c.scene}: ${ok ? 'ok' : 'FAILED'}${c.error ? ' (fails to compile, as intended)' : ''}  build/check/screen${c.scene}.txt`,
        );
      }
    }),
  );
} else die(HELP);
