// @ts-check
// Everything the studio can do, in one list. The page (POST /api/do/<action>), the command line (node video.mjs do <action> '<json>') and other AIs (MCP) all use it.
// in: {name:'type description'}; type: text, number, yes, list, object, any; * = required; a|b|c = one of these.
// read = changes nothing. right = what the user needs (see users.mjs); admin = admins only. danger = what is lost: it needs confirm, unless it says nothing.
// price(x) = dollars, or null when not known: it needs confirm too. job(x) = [project, command, ...arguments], long work that is queued.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as O from './options.mjs';
import * as K from './components.mjs';
import * as S from './services.mjs';
import * as Spend from './spend.mjs';
import * as Speech from './speech.mjs';
import * as A from './assistants.mjs';
import * as Ver from './versions.mjs';
import * as E from './edit.mjs';
import * as Tunes from './tunes.mjs';
import * as M from './media.mjs';
import * as Film from './film.mjs';
import * as H from './listen.mjs';
import * as G from './generate.mjs';
import * as R from './runner.mjs';
import * as Series from './series.mjs';
import * as When from './repeat.mjs';
import * as V from './verify.mjs';
import * as Lib from './library.mjs';
import * as Files from './files.mjs';
import * as Skills from './skills.mjs';
import * as Styles from './styles.mjs';
import * as Look from './look.mjs';
import * as B3 from './blender.mjs';
import * as T from './tools.mjs';
import * as Out from './output.mjs';
import * as U from './users.mjs';
import * as Chat from './chat.mjs';
import * as Work from './work.mjs';
import * as Script from './script.mjs';
import * as Bundle from './bundle.mjs';
import { layout } from './layout.mjs';
// Stop a run and the process that works on it
const halt = async (id, c) => {
  const r = R.load(id);
  await R.markStopped(id);
  c.halt?.(id);
  if (r.state === 'running' && r.pid && C.alive(r.pid, r.born))
    for (const p of [-r.pid, r.pid])
      try {
        process.kill(p, 'SIGTERM');
        break;
      } catch {}
  await R.halted(r);
};
const SKILL = 'text* Its id or name in skills.list';
const SERIES = 'text* The id from series.list';
const P = "text* The project's id or name",
  exists = n => {
    if (!L.exists(n))
      throw Error(
        `There is no project called "${n}". Projects: ${
          L.list()
            .map(n => (L.title(n) === n ? n : `${n} ("${L.title(n)}")`))
            .join(', ') || 'none yet'
        }.`,
      );
    return n;
  },
  film = n => L.kind(exists(n)) === 'footage',
  named = n => ({ project: n, title: L.title(n) });
const scene = (n, s) => {
    const x = L.timings(n)[+s - 1];
    if (film(n) || !x) throw Error('There is no such scene.');
    return x;
  },
  line = (n, s, k) => {
    if (!scene(n, s).lines[+k - 1]) throw Error('There is no such sentence.');
    return +k - 1;
  };
// The assistant and the user do not write in the script at the same time
const mayEdit = n => {
  if (film(n)) throw Error('A video from footage has no script. Use timeline.edit.');
  if (process.env.STUDIO_CHAT !== '1' && !(Spend.unattended() && process.env.STUDIO_PROJECT === n) && Chat.busy(n))
    throw Error('The AI is working on this video. Change the script when it has finished, or stop it first.');
};
const TEXT =
  /^(SCRIPT\.md|PLAN\.md|scenes\.js|thumbnail\.js|look\.json|notes\/[^/]+\.(md|txt|json|csv)|3d\/[\w-]+\.py|code\/check\.json|code\/(?:[\w-]+\/)*[\w.-]+\.(d|di|sdl|json|md|txt|py|js|ts|c|h|cpp|rs|go|java|sh|css|html|csv))$/;
// An assistant that could widen its own permissions would have none
const person = c => !(c.via === 'mcp' || process.env.STUDIO_AI || Spend.unattended());
const GIVES = 'Only a person can give tools to an assistant: on the MCP page, or by command in their own terminal.';
const byPerson = (c, why) => {
  if (!person(c))
    throw Error(
      why ||
        'Only a person can change what an assistant may do: in the chat of the project, on the Jobs page, or in Settings.',
    );
};
// Otherwise a limited assistant could have one without limits work for it: what an AI has written is done with "This video" only
const written = (order, c) => {
  if (person(c)) return order;
  if (order?.mode && order.mode !== 'video') byPerson(c);
  return { ...order, mode: 'video' };
};
// The zip of a style: one that was sent to the studio, or a file of this computer
const styleFile = x => {
  if (x.held) return Styles.held(x.held);
  if (!fs.existsSync(x.file)) throw Error('There is no such file.');
  if (C.user() && !fs.realpathSync(x.file).startsWith(fs.realpathSync(L.videos()) + '/'))
    throw Error('Only files of your own projects can be imported this way.');
  return x.file;
};
// Who did it, for the lists that say so
const hand = c => (person(c) ? 'you' : 'ai');
const need = (v, name) => {
  if (!v) throw Error(`"${name}" is missing.`);
  return v;
};
const narrow = async (series, c) => person(c) || (await Series.choose(series, { mode: 'video' }));
// The answer to a question of a job, from the Jobs page or from the chat of its video
const answered = async (x, c) => {
  const r = R.load(x.id);
  if (r.series && r.question?.need !== 'recordings' && Series.load(r.series).phase === 'stopped')
    throw Error('This series is stopped. Continue the series first.');
  if (!person(c) && x.text?.trim() && r.question?.need !== 'limit') await R.choose(x.id, { mode: 'video' });
  await R.answer(x.id, x.text);
};
// A sound file of the project, as a path
const sound = x => {
  const f = Files.list(exists(x.project), { kind: 'audio' }).find(f => f.file === x.file || f.id === x.file);
  if (!f) throw Error(`There is no sound file "${x.file}" in this project.`);
  return Files.where(x.project, f.file);
};
// Files of the project, given by an action
const some = (n, l) =>
  [l ?? []]
    .flat()
    .slice(0, 20)
    .map(f => (Files.where(n, String(f)), String(f)));
// Going back to an earlier state needs a project that nothing is writing to
const still = (n, c) => {
  exists(n);
  c.free?.(n);
  if (L.inWork(n)) throw Error('Something is being made in this project right now. Wait, or stop it first.');
};
const textFile = (n, f) => {
  exists(n);
  if (!TEXT.test(f || '') || f.includes('..'))
    throw Error(
      'Only the script, the plan, scenes.js, thumbnail.js, look.json, and files in notes/, code/ and 3d/ can be read or written like this.',
    );
  const full = path.join(L.dir(n), f),
    real = fs.existsSync(full) ? fs.realpathSync(full) : full;
  if (!real.startsWith(fs.realpathSync(L.dir(n)) + path.sep)) throw Error('This file is outside the project.');
  return full;
};
export function overview(n) {
  exists(n);
  const D = L.dir(n),
    f = film(n),
    e = E.load(n),
    T = f ? [] : L.timings(n),
    l = layout(e),
    lib = Lib.list({ state: 'all' }).find(p => p.name === n),
    spot = f =>
      T.flatMap((s, i) => L.recordedIn(n, i + 1, s).map((r, k) => (f(r) ? `${i + 1}:${k + 1}` : null))).filter(Boolean),
    missing = spot(r => !r),
    unfinished = spot(r => r?.part);
  return {
    name: n,
    title: L.title(n),
    kind: f ? 'footage' : 'script',
    path: D,
    folder: lib?.folder || '',
    archived: !!lib?.archived,
    options: O.values(n),
    seconds: +l.duration.toFixed(2),
    scenes: T.map((s, i) => ({
      scene: i + 1,
      title: s.title,
      seconds: s.duration,
      sentences: s.lines.map(x => x.text),
    })),
    timeline: e.clips.length || e.over.length ? E.describe(n) : '',
    sentencesWithoutVoice: missing,
    unfinished,
    voiceOversWithoutVoice: e.over.filter(o => o.type === 'voice' && !o.file).map(o => o.id),
    music: E.musicOf(n),
    publish: C.readJson(D + '/publish.json', {}),
    results: fs.existsSync(D + '/output')
      ? fs.readdirSync(D + '/output').filter(x => !/^(clean|guide)\.mp4$/.test(x))
      : [],
    problems: Film.problems(n),
    spent: Spend.spentOn(n),
  };
}
const gen = x => [
  String(x.prompt || '').replace(/^-+/, ''),
  ...[
    ['ratio', x.ratio],
    ['size', x.size],
    ['seconds', x.seconds],
    ['from', x.from],
    ['name', x.name],
    ['model', x.model],
  ].flatMap(([k, v]) => (v ? ['--' + k, String(v)] : [])),
  ...(x.sound ? ['--sound'] : []),
  ...(x.style === false ? ['--plain'] : []),
];
const GEN = {
  project: P,
  prompt: 'text* What to show',
  ratio: 'text For example 16:9 or 9:16',
  size: 'text For example 1K, 2K or 1080p',
  from: 'text A picture in the project to start from',
  name: 'text A short name for the file',
  model: 'text A model at OpenRouter; normally left out',
  style: 'yes No = without the look of the video style',
};
const speakPlan = x => {
  const n = exists(x.project),
    vo = L.settings(n).voice;
  if (!vo?.provider)
    throw Error(
      'Choose a voice for this project first: project.set with {"voice":"openrouter"} takes the cheapest one, voice.options shows the others.',
    );
  const w = x.what ? String(x.what) : '';
  if (film(n)) {
    const all = E.load(n).over.filter(o => o.type === 'voice'),
      todo = w === 'all' ? all : w ? all.filter(o => o.id === w) : all.filter(o => !o.file);
    if (!todo.length) throw Error('There is no voice-over to generate.');
    return [vo, todo.reduce((a, o) => a + o.text.length, 0)];
  }
  if (w && !/^(all|\d+(:\d+)?)$/.test(w)) throw Error('Say which: 2 for scene 2, 2:3 for its sentence 3, or all.');
  const [s, k] = w.split(':'),
    only = w && w !== 'all' ? +s : 0,
    todo = L.timings(n)
      .flatMap((sc, i) => {
        const r = L.recordedIn(n, i + 1, sc);
        return sc.lines.map((l, j) => ({ s: i + 1, j, t: l.text, have: !!r[j] }));
      })
      .filter(q => (k ? q.s === only && q.j === +k - 1 : only ? q.s === only : w === 'all' || !q.have));
  if (!todo.length) throw Error('Every sentence already has a voice.');
  return [vo, todo.reduce((a, q) => a + L.spoken(q.t, vo.say).length, 0)];
};
const settingsView = () => ({ groups: C.GROUPS, settings: C.all(), keys: C.keys(), components: K.list() });
const onHost = v => (v?.startsWith('.') ? (process.env.HOST_DIR ? path.posix.join(process.env.HOST_DIR, v) : '') : v),
  HOSTS = {
    videos: onHost(process.env.HOST_VIDEOS_DIR),
    data: onHost(process.env.HOST_DATA_DIR),
    footage: onHost(process.env.HOST_FOOTAGE_DIR),
    repos: onHost(process.env.HOST_REPOS_DIR),
  };
// The place on the user's own computer; inside a container the paths are different
export function hostPath(p) {
  for (const [root, host] of [
    [L.VIDEOS, HOSTS.videos],
    [C.DATA, HOSTS.data],
    [L.FOOTAGE, HOSTS.footage],
    [L.REPOS, HOSTS.repos],
  ])
    if (root && host && (p === root || p.startsWith(root + '/'))) return host + p.slice(root.length);
  return p;
}
export const ACTIONS = {
  'projects.list': {
    about:
      'List projects. `title` is the name the user gave, `name` the id made from it, `youtube` the title for YouTube. Search looks at names, titles and scripts.',
    read: true,
    in: {
      search: 'text Words to look for',
      folder: 'text Only this folder; empty for projects in none',
      state: 'active|archived|all',
      sort: 'changed|name|created',
      kind: 'script|footage',
      style: 'text Only this video style, by its name in options.list',
    },
    run: x => ({ projects: Lib.list(x), folders: Lib.folders() }),
  },
  'projects.create': {
    about: 'Create a project. Everything that describes the video goes into options; see options.list.',
    in: {
      name: 'text* Any name of up to 100 characters, in any language. The answer has the id made from it as `name`',
      kind: 'script|footage A script with drawn scenes, or footage',
      folder: 'text Put it into this folder; a new one is made if needed',
      options: 'object For example {"style":"stickman","size":1080,"fps":30}',
    },
    async run(x) {
      const o = x.options || {};
      const n = L.create(x.name, o.repo || undefined, {
        footage: x.kind === 'footage',
        format: o.format || 'wide',
        options: o,
      });
      if (x.folder) await Lib.move(n, x.folder);
      return overview(n);
    },
  },
  'projects.get': {
    about: 'Everything about one project: script, timeline, what is missing, results.',
    read: true,
    in: { project: P },
    run: x => overview(x.project),
  },
  'options.list': {
    about: 'What can be chosen for a project, with all choices, for example video styles.',
    read: true,
    in: {},
    run: () => ({ options: O.form(), styles: Styles.list().map(({ dir, prompt, avoid, ...s }) => s) }),
  },
  'project.set': {
    about:
      'Change what describes a video: style, size, fps, quality, codec, format, voice, pace, language, repo, music.level.',
    in: { project: P, options: 'object* For example {"size":2160,"fps":60}' },
    run: x => O.set(exists(x.project), x.options),
  },
  'projects.rename': {
    about: 'Give a project another name. Its id and its folder stay as they are.',
    in: { project: P, name: 'text* The new name, of up to 100 characters' },
    run: x => ({ project: x.project, title: Lib.rename(exists(x.project), x.name) }),
  },
  'projects.duplicate': {
    about: 'Copy a project, without its finished videos.',
    in: { project: P, name: 'text Name of the copy' },
    run: async x => named(await Lib.duplicate(exists(x.project), x.name)),
  },
  'projects.move': {
    about: 'Put a project into a folder. A new folder is made if needed; empty takes it out.',
    in: { project: P, folder: 'text Its name; empty takes the project out of its folder' },
    run: x => Lib.move(exists(x.project), x.folder),
  },
  'projects.archive': {
    about: 'Archive a project, or bring it back.',
    in: { project: P, archived: 'yes false brings it back' },
    run: x => Lib.archive(exists(x.project), x.archived !== false),
  },
  'projects.trash': {
    about: 'Move a project to the trash. It can be restored.',
    in: { project: P },
    run: async (x, c) => {
      c.free?.(x.project);
      return { id: await Lib.trash(exists(x.project)) };
    },
  },
  'projects.import': {
    about:
      'Bring in an exported project. As a command: file is the zip on this computer. Over MCP: gives a link to send it to.',
    in: { file: 'text The zip on this computer', name: 'text A new name for it' },
    async run(x, c) {
      if (c.link) return { link: c.link({ kind: 'import', name: x.name }), how: 'Send the zip there with PUT.' };
      if (!x.file) throw Error('Give the "file" to import.');
      if (C.user() && !fs.realpathSync(x.file).startsWith(fs.realpathSync(L.videos()) + '/'))
        throw Error('Only files of your own projects can be imported this way.');
      return Lib.unpack(x.file, { name: x.name });
    },
  },
  'projects.export': {
    about:
      'The whole project as one file, or everything for YouTube: video, thumbnail, captions and a text file with title, description, chapters and tags. Answers with the address to download it, or as a command with the file that was written.',
    read: true,
    in: {
      project: P,
      what: 'project|youtube Usually the whole project',
      footage: 'yes Include the original footage of a project',
    },
    async run(x, c) {
      const what = x.what || 'project',
        l = Bundle.files(exists(x.project), what, x.footage !== false);
      if (c.via === 'mcp') {
        const u = c.link({
          kind: 'download',
          project: exists(x.project),
          zip: true,
          what,
          name: Bundle.name(x.project, what),
          footage: x.footage !== false,
        });
        return { link: u, how: `curl -o '<where to save it>' '${u}'` };
      }
      if (!c.url) {
        const d = C.home() + '/exports',
          f = `${d}/${what === 'project' ? L.fileName(x.project) + '.zip' : Bundle.name(x.project, what)}`;
        fs.mkdirSync(d, { recursive: true });
        const o = fs.createWriteStream(f),
          end = /** @type {Promise<void>} */ (new Promise((ok, no) => o.on('close', () => ok()).on('error', no)));
        await (await import('./zip.mjs')).write(o, l);
        await end;
        return { file: f };
      }
      return {
        url: `${c.url}/api/projects/${exists(x.project)}/bundle/${what}${what === 'project' && x.footage === false ? '?footage=0' : ''}`,
        path: hostPath(L.dir(x.project)),
      };
    },
  },
  'folders.create': {
    about: 'Make a folder for projects.',
    in: { name: 'text* Its name' },
    run: x => Lib.addFolder(x.name),
  },
  'folders.rename': {
    about: 'Rename a folder.',
    in: { folder: 'text* Its name now', name: 'text* The new name' },
    run: async x => {
      const to = await Lib.renameFolder(x.folder, x.name);
      await Series.renamed(x.folder, to);
      return to;
    },
  },
  'folders.remove': {
    about: 'Remove a folder. The projects in it stay.',
    in: { folder: 'text* Its name' },
    run: async x => {
      await Lib.removeFolder(x.folder);
      await Series.renamed(x.folder);
    },
  },
  'versions.save': {
    about:
      'Keep the project as it is now as a version to go back to. Changes are saved without this too. It holds the script, scenes, timeline, choices, and which recording belongs to which sentence; finished videos are not part of it. Good before large changes.',
    in: {
      project: P,
      name: 'text What this version is, for example before the new ending',
      auto: 'yes Made in passing: goes first when there are many',
    },
    run: x => Ver.save(exists(x.project), { name: x.name, auto: x.auto }),
  },
  'versions.list': {
    about: 'Versions of a project, the newest first, and whether something changed since the current one.',
    read: true,
    in: { project: P },
    run: x => ({ versions: Ver.list(exists(x.project)), ...Ver.status(x.project) }),
  },
  'versions.restore': {
    about:
      'Go back to a version, or without one to the last one. What is there now is kept as a version too ("before" in the answer), so nothing is lost.',
    in: { project: P, version: 'text The id from versions.list' },
    run: (x, c) => {
      still(x.project, c);
      return Ver.restore(x.project, x.version || undefined);
    },
  },
  'trash.list': { about: 'What is in the trash.', read: true, in: {}, run: () => ({ items: Lib.trashed() }) },
  'trash.restore': {
    about: 'Bring a project back from the trash.',
    in: { id: 'text* The id from trash.list' },
    run: async x => named(await Lib.restore(x.id)),
  },
  'trash.delete': {
    about: 'Delete one project from the trash for good.',
    danger: () => 'The project and all its files are deleted for good.',
    in: { id: 'text* The id from trash.list' },
    run: x => Lib.erase(x.id),
  },
  'trash.empty': {
    about: 'Delete everything in the trash for good.',
    danger: () => `${Lib.trashed().length} projects and all their files are deleted for good.`,
    in: {},
    run: async () => ({ deleted: await Lib.empty() }),
  },
  'files.list': {
    about:
      'All files of a project, and the groups they are in: ' +
      Object.entries(Files.ORIGINS)
        .map(([k, [t]]) => `${k} = ${t}`)
        .join(', ') +
      '.',
    read: true,
    in: {
      project: P,
      kind: 'video|image|audio|model|document',
      origin: Object.keys(Files.ORIGINS).join('|'),
      used: 'yes Only files that the video uses, or with false only those it does not use',
      search: 'text Part of a file name',
    },
    run: x => ({ files: Files.list(exists(x.project), x), groups: Files.groups(Files.list(x.project)) }),
  },
  'files.rename': {
    about: 'Rename a file. Scenes that use it are updated.',
    in: { project: P, file: 'text* The file as files.list gives it', name: 'text* The new name' },
    run: async x => ({ file: await Files.rename(exists(x.project), x.file, x.name) }),
  },
  'files.copy': {
    about:
      'Take a picture, clip, sound, piece of music, 3D model, document, recording or finished video from another video of the user, for example to keep the look of a series. files.list with the other project shows what it has. It is a copy: the other video is not changed, and nothing here is replaced. A file of the footage folder is not copied but used from there. Scripts and scenes: read them with text.read and write what fits.',
    in: {
      project: P,
      from: "text* The other project's id or name",
      file: 'text* The file as files.list gives it for the other project',
      name: 'text Another name for it here',
    },
    async run(x, c) {
      const from = L.find(x.from) ?? x.from,
        { add, ...r } = await Files.copy(exists(x.project), exists(from), x.file, x.name);
      return { ...r, ...(add ? { job: await c.job(x.project, 'media', ['add', add]) } : {}) };
    },
  },
  'files.delete': {
    about: 'Delete a file from a project. Originals in the footage folder stay.',
    in: { project: P, file: 'text* The file as files.list gives it' },
    danger: x => {
      const f = Files.list(exists(x.project)).find(f => f.file === x.file || f.id === x.file);
      if (!f) throw Error('There is no such file.');
      return f.external
        ? `"${f.name}" is taken out of the project${f.used ? ', and what uses it is removed from the timeline' : ''}. The original stays.`
        : `"${f.name}" is deleted for good${f.used ? ', although the video uses it' : ''}.`;
    },
    run: x => Files.remove(exists(x.project), x.file, { force: true }),
  },
  'text.read': {
    about: 'Read SCRIPT.md, PLAN.md, scenes.js, thumbnail.js, look.json, or a file in notes/, code/ or 3d/.',
    read: true,
    in: { project: P, file: 'text* For example SCRIPT.md' },
    run(x) {
      const f = textFile(x.project, x.file);
      if (!fs.existsSync(f)) throw Error('This file does not exist yet.');
      return { text: fs.readFileSync(f, 'utf8') };
    },
  },
  'text.write': {
    about:
      'Write one of these files. SCRIPT.md: "# " and the title of the video, then one "## " heading for each scene, a blank line between paragraphs. scenes.js draws one scene(...) for each heading and is tied to phrases of the script: after writing one of them, use video.review. To change single sentences use script.edit instead. How to draw: styles.read with the project\'s style shows its parts and a finished example. Changed sentences have to be recorded again.',
    in: { project: P, file: 'text* For example SCRIPT.md', text: 'text* The whole new content' },
    run(x) {
      const f = textFile(x.project, x.file);
      if (x.file.startsWith('code/')) U.need('code');
      if (film(x.project) && ['SCRIPT.md', 'scenes.js'].includes(x.file))
        throw Error('A video from footage has no script. Use timeline.edit.');
      const t = String(x.text);
      if (t.length > 2e6) throw Error('This is too long.');
      if (x.file.endsWith('.json'))
        try {
          JSON.parse(t);
        } catch (e) {
          throw Error('This is not valid JSON: ' + e.message);
        }
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + '.new', t);
      fs.renameSync(f + '.new', f);
      return {
        written: x.file,
        ...(['SCRIPT.md', 'scenes.js'].includes(x.file)
          ? { next: 'Check with video.review whether scenes.js and the script still fit together.' }
          : {}),
      };
    },
  },
  'script.edit': {
    about:
      'Change one sentence of the script; everything else stays as it is, and the other recordings too. The sentence itself has to be recorded again, unless only capitals, commas, quotes or full stops changed. Two sentences in "text" become two. Afterwards script.changes lists what is not yet checked against the pictures.',
    in: {
      project: P,
      op: 'change|add|join|remove* change: replace the sentence; add: put "text" after it; join: make one sentence of it and the next one; remove: take it out',
      scene: 'number* The scene, from 1',
      sentence: 'number* The sentence in that scene, from 1',
      text: 'text The new text, for change and add. For join: the joined sentence, if a comma between the two is not enough',
      was: 'text The sentence as you know it. If it is no longer the same, nothing is changed',
    },
    async run(x) {
      mayEdit(x.project);
      const r = await Script.edit(
        x.project,
        { ...x, scene: +x.scene, sentence: +x.sentence },
        { own: process.env.STUDIO_CHAT === '1' || Spend.unattended() },
      );
      return { ...r, changes: Script.changes(x.project).text };
    },
  },
  'script.undo': {
    about:
      'Take back the last change made with script.edit, as long as the script was not changed otherwise since then.',
    in: { project: P },
    run(x) {
      mayEdit(x.project);
      return Script.undo(x.project);
    },
  },
  'script.changes': {
    about:
      'What was changed in the script by hand since the pictures were last checked against it: each sentence before and now.',
    read: true,
    in: { project: P },
    run: x => Script.changes(exists(x.project)),
  },
  'script.check': {
    about:
      'Let the assistant inside the studio check all changes of the script together. It decides itself whether the pictures have to follow, and often changes nothing. Returns at once; follow it with assistant.status.',
    in: { project: P, with: 'claude|opencode Another assistant than the one in Settings' },
    run(x) {
      const c = Script.changes(exists(x.project));
      if (!c.count) throw Error('Nothing was changed in the script since the last check.');
      return Chat.ask(x.project, `Check my changes of the script: ${c.text}.`, {
        with: x.with,
        task: Script.task(x.project),
        check: true,
      });
    },
  },
  'script.dismiss': {
    about: 'Regard the changes of the script as checked, without the assistant.',
    in: { project: P },
    run: async x => (await Script.dismiss(exists(x.project)), { ok: true }),
  },
  'media.browse': {
    about: 'Look into the shared footage folder.',
    read: true,
    right: 'folders',
    in: { folder: 'text A folder inside it; empty for the top one' },
    run: x => M.browse(x.folder || ''),
  },
  'media.add': {
    about:
      "Add a file or folder to the project, from the footage folder or the project's own folder. Afterwards it can be placed on the timeline.",
    in: { project: P, file: 'text* Its path, as media.browse or files.list gives it' },
    job: x => [exists(x.project), 'media', 'add', String(x.file)],
  },
  'media.look': {
    about: 'What is in a video, photo or sound: shots, shake, sharpness, loudness, words. Without a name, all media.',
    read: true,
    in: { project: P, name: 'text The media name' },
    async run(x) {
      exists(x.project);
      if (x.name) await M.prepare(x.project, x.name);
      return { text: M.describe(x.project, x.name || undefined) };
    },
  },
  'media.pictures': {
    about: 'Still pictures from a video with their times.',
    read: true,
    in: { project: P, name: 'text* The media name', from: 'number Seconds', to: 'number Seconds' },
    run: async x => ({ pictures: await M.sheet(exists(x.project), x.name, +x.from || 0, x.to ? +x.to : undefined) }),
  },
  'media.transcribe': {
    about: 'Find out what is said, with the speech recognition from Settings.',
    in: { project: P, name: 'text Only this one' },
    price: async x => {
      const p = H.plan(exists(x.project), x.name ? [x.name] : null);
      if (!p.ids.length) throw Error('Everything with sound already has a transcript.');
      return p.provider === 'vosk' ? 0 : H.estimate(p);
    },
    pays: () => ['openrouter', 'listen'],
    job: x => [x.project, 'transcribe', ...(x.name ? [x.name] : [])],
  },
  'media.transcript': {
    about: 'Read what is said, or correct it.',
    in: { project: P, name: 'text* The media name', text: 'text The corrected text' },
    run: x => {
      exists(x.project);
      if (!Object.hasOwn(E.media(x.project), x.name)) throw Error('There is no such media.');
      return x.text === undefined
        ? M.transcript(x.project, x.name) || { words: [] }
        : H.correct(x.project, x.name, x.text);
    },
  },
  'timeline.get': {
    about: 'The timeline as text. For videos with a script: the scenes and what lies over them.',
    read: true,
    in: { project: P },
    run: x => ({
      text: E.describe(exists(x.project)),
      version: E.load(x.project).version,
      problems: Film.problems(x.project),
    }),
  },
  'timeline.edit': {
    about: 'Change the timeline. ' + E.HELP,
    in: { project: P, operations: 'any* One operation or a list', version: 'number The version it is based on' },
    run: async x => {
      const r = await E.apply(exists(x.project), x.operations, { version: x.version });
      return { ids: r.ids, text: E.describe(x.project) };
    },
  },
  'timeline.pictures': {
    about: 'Pictures of moments of the video as it will be, with everything on the tracks. Seconds on the timeline.',
    read: true,
    in: { project: P, seconds: 'list* Moments on the timeline, at most 12, for example [1, 8.5]', shape: 'wide|tall' },
    run: async x => {
      const n = exists(x.project),
        t = [x.seconds].flat().map(Number).filter(Number.isFinite).slice(0, 12);
      if (film(n)) return { pictures: await Film.stills(n, t, x.shape) };
      const l = layout(E.load(n));
      if (!l.clips.length) throw Error('The script has no scenes yet, so there is nothing to see.');
      const at = t.map(s => {
          const c = l.clips.findLast(c => s >= c.start) || l.clips[0];
          return `${c.index + 1}:${(s - c.start).toFixed(1)}`;
        }),
        d = await cli(['stills', n, at.join(','), 'clean']);
      return {
        pictures: at.map(a => {
          const [s, q] = a.split(':');
          return `${d.trim().split('\n').pop()}/${L.pad(s)}_${String(Math.round(+q * 10)).padStart(4, '0')}.png`;
        }),
      };
    },
  },
  'voice.generate': {
    about: "Generate a voice for sentences or voice-overs without one, in the project's voice.",
    right: 'generate',
    in: { project: P, what: 'text 2 = scene 2, 2:3 = its sentence 3, all, or the id of a voice-over' },
    price: async x => {
      await Speech.ensure(exists(x.project));
      return Speech.estimate(...speakPlan(x));
    },
    pays: x => [L.settings(x.project).voice.provider, 'voice'],
    job: x => [x.project, 'speak', ...(x.what ? [String(x.what)] : [])],
  },
  'voice.upload': {
    about:
      'Use a sound file of the project (see files.list) as the voice: for one sentence, a scene, the whole video, or a voice-over over footage. Longer files are split at the pauses.',
    in: {
      project: P,
      file: 'text* The file as files.list gives it',
      scene: 'number Number of the scene, from 1',
      sentence: 'number Number of the sentence in it, from 1',
      over: 'text The id of a voice-over',
    },
    run: x =>
      Files.asVoice(exists(x.project), x.file, { scene: x.scene || 0, sentence: x.sentence || 0, over: x.over }),
  },
  'voice.edit': {
    about: 'Change the recording of one sentence.',
    in: {
      project: P,
      scene: 'number* Number of the scene, from 1',
      sentence: 'number* Number of the sentence in it, from 1',
      cut: 'list from, to in seconds: remove this part',
      keep: 'list from, to in seconds: keep only this',
      volume: 'number dB',
      pause: 'number Seconds before it',
    },
    run: x =>
      L.editLine(exists(x.project), +x.scene, scene(x.project, x.scene), line(x.project, x.scene, x.sentence), {
        steps: [...(x.cut ? [{ cut: x.cut }] : []), ...(x.keep ? [{ keep: x.keep }] : [])],
        volume: x.volume,
        pause: x.pause,
      }),
  },
  'voice.remove': {
    about: 'Remove the recording of one sentence. voice.undo brings it back.',
    in: {
      project: P,
      scene: 'number* Number of the scene, from 1',
      sentence: 'number* Number of the sentence in it, from 1',
    },
    run: x =>
      L.removeLines(exists(x.project), +x.scene, scene(x.project, x.scene), [line(x.project, x.scene, x.sentence)]),
  },
  'voice.undo': {
    about: 'Take back the last change to the voice of a scene.',
    in: { project: P, scene: 'number* Number of the scene, from 1' },
    run: x => {
      scene(exists(x.project), x.scene);
      return { undone: L.undoRecording(x.project, +x.scene) };
    },
  },
  'voice.options': {
    about: 'Models and voices of a voice service.',
    read: true,
    in: { service: 'elevenlabs|openrouter*', model: 'text Show all voices of this model' },
    run: x => Speech.choices(x.service, x.model),
  },
  'image.generate': {
    about: 'Generate a picture into the project.',
    right: 'generate',
    in: GEN,
    price: async x => (await G.plan(exists(x.project), 'image', { ...x, resolution: x.size })).usd,
    pays: () => ['openrouter', 'images'],
    job: x => [x.project, 'image', ...gen(x)],
  },
  'clip.generate': {
    about: 'Generate a short video clip into the project. Costs much more than a picture.',
    right: 'generate',
    in: {
      ...GEN,
      seconds: 'number Length of the clip; what is possible depends on the model',
      sound: 'yes With sound, if the model can',
    },
    price: async x => (await G.plan(exists(x.project), 'clip', { ...x, resolution: x.size })).usd,
    pays: () => ['openrouter', 'video'],
    job: x => [x.project, 'clip', ...gen(x)],
  },
  'clip.resume': {
    about: 'Collect clips that were still being made.',
    in: { project: P },
    job: x => [exists(x.project), 'clip', 'resume'],
  },
  'music.make': {
    about:
      'Free background music made on this computer. The same settings and seed always give the same piece; without a seed every call gives a new one. It is put under the video if there is no music yet, or with use. For a variation give "like" and what should be different.',
    in: {
      project: P,
      style: Object.keys(Tunes.STYLES).join('|'),
      seed: 'number The number of the piece, 1 to 999999999',
      bpm: 'number Beats a minute, 40 to 200',
      key: 'text ' + Tunes.KEYS.join(', '),
      mood: 'bright|dark',
      energy: 'low|medium|high',
      busy: 'low|medium|high',
      length: 'text Seconds, or "video" for as long as the video; usually 90, repeated to the end',
      parts: 'list Which play: ' + Object.keys(Tunes.PARTS).join(', '),
      like: 'text A piece whose settings are taken',
      use: 'yes Put it under the whole video in place of the music there is',
    },
    async job({ project, use, ...x }) {
      if (!x.style && !x.like) throw Error('Choose a style: ' + Object.keys(Tunes.STYLES).join(', '));
      const w = await Tunes.wish(exists(project), x);
      return [project, 'music', w.style, String(w.seed), '--as', JSON.stringify(w), ...(use ? ['--use'] : [])];
    },
  },
  'music.list': {
    about: 'The pieces of music in a project with their settings, and the styles that can be made.',
    read: true,
    in: { project: P },
    run: x => ({
      pieces: Tunes.list(exists(x.project)),
      styles: Object.entries(Tunes.STYLES).map(([style, s]) => ({ style, name: s.name, about: s.about, bpm: s.bpm })),
    }),
  },
  'music.compose': {
    about: 'Instrumental music from ElevenLabs, from a description.',
    right: 'generate',
    in: { project: P, prompt: 'text* What it should sound like' },
    price: () => null,
    pays: () => ['elevenlabs'],
    job: x => {
      if (String(x.prompt).trim().length < 4) throw Error('Describe the music.');
      return [exists(x.project), 'compose', String(x.prompt)];
    },
  },
  'music.use': {
    about:
      'Use an audio file of the project as background music for the whole video, in place of the music there is, or none. With a time it is put there as one more piece. Afterwards timeline.edit can move, split, trim and fade it.',
    in: {
      project: P,
      file: 'text Empty = no music',
      time: 'number Seconds on the timeline; left out = the whole video',
      seconds: 'number How long, with time',
    },
    async run(x) {
      exists(x.project);
      if (!x.file) return void (await E.useMusic(x.project, ''));
      const f = Files.list(x.project, { kind: 'audio' }).find(f => f.file === x.file || f.id === x.file);
      if (!f || f.external) throw Error('Choose a sound that is in the project itself.');
      await E.useMusic(x.project, f.file, { about: f.name, time: x.time, dur: x.seconds });
    },
  },
  'look.get': {
    about: 'The description of look and characters for generated video styles.',
    read: true,
    in: { project: P },
    run: x => Look.load(exists(x.project)) || { note: 'This video style does not use generated pictures.' },
  },
  'look.set': {
    about: 'Set the look that is added to every generated picture: words, characters, up to three reference pictures.',
    in: {
      project: P,
      words: 'text The look in words',
      characters: 'list {name, words}',
      pictures: 'list Files in the project',
    },
    run: x =>
      Look.save(exists(x.project), {
        ...C.readJson(L.dir(x.project) + '/look.json', {}),
        ...Object.fromEntries(['words', 'characters', 'pictures'].filter(k => x[k] !== undefined).map(k => [k, x[k]])),
      }),
  },
  'styles.list': {
    about: 'Video styles.',
    read: true,
    in: {},
    run: () => ({ styles: Styles.list().map(({ dir, ...s }) => s) }),
  },
  'styles.read': {
    about: 'The rules of a video style.',
    read: true,
    in: { style: 'text* Its name in styles.list', all: 'yes With the text of style.css, parts.js and style.json' },
    run: x => {
      const { dir, ...s } = Styles.load(x.style),
        ex = f => {
          try {
            return fs.readFileSync(`${dir}/example/${f}`, 'utf8');
          } catch {}
        };
      return {
        ...s,
        rules: Styles.rules(x.style),
        files: Styles.parts(s.missing ? 'studio' : x.style),
        ...(x.all
          ? Object.fromEntries(
              ['style.css', 'parts.js', 'style.json'].map(f => [
                f,
                fs.existsSync(`${dir}/${f}`) ? fs.readFileSync(`${dir}/${f}`, 'utf8') : '',
              ]),
            )
          : {}),
        example: ex('scenes.js') && { script: ex('SCRIPT.md'), scenes: ex('scenes.js') },
      };
    },
  },
  'styles.copy': {
    about: 'Make your own video style, starting from another one. Then change its rules.',
    in: {
      from: 'text* The style to start from',
      name: 'text Lowercase letters, digits, dashes; without it, made from the label',
      label: 'text The name that is shown',
      about: 'text What it looks like and suits, in one sentence',
    },
    run: x => Styles.copy(x.from, x.name, x),
  },
  'styles.write': {
    about: 'Change your own style: STYLE.md (rules for the AI), style.css, parts.js or style.json.',
    in: {
      style: 'text* Its name',
      file: 'STYLE.md|style.css|parts.js|style.json*',
      text: 'text* The whole new content',
    },
    run: x => Styles.write(x.style, x.file, x.text),
  },
  'styles.delete': {
    about: 'Delete one of your own styles.',
    danger: () => 'The style is deleted for good. Videos that use it fall back to Studio.',
    in: { style: 'text* Its name' },
    run: x => Styles.remove(x.style),
  },
  'styles.picture': {
    about: 'Choose the picture your own style is shown with: a moment of a video.',
    in: { style: 'text* Its name', project: P, second: 'number* A moment on the timeline of the video' },
    run: async (x, c) => {
      const { pictures } = await ACTIONS['timeline.pictures'].run({ project: x.project, seconds: [x.second] });
      const { dir, ...s } = await Styles.picture(x.style, pictures[0]);
      return s;
    },
  },
  'styles.export': {
    about:
      'A video style as one file, to share it. Answers with the address to download it, or as a command with the file that was written.',
    read: true,
    in: { style: 'text* Its name in styles.list' },
    run: async (x, c) => {
      const l = Styles.packed(x.style),
        name = `style-${x.style}.zip`;
      if (c.via === 'mcp') {
        const u = c.link({ kind: 'download', style: x.style, name });
        return { link: u, how: `curl -o '<where to save it>' '${u}'` };
      }
      if (c.url) return { url: `${c.url}/api/styles/${x.style}/zip` };
      const f = `${C.home()}/exports/${name}`;
      fs.mkdirSync(C.home() + '/exports', { recursive: true });
      const o = fs.createWriteStream(f),
        end = /** @type {Promise<void>} */ (new Promise((ok, no) => o.on('close', () => ok()).on('error', no)));
      await (await import('./zip.mjs')).write(o, l);
      await end;
      return { file: f };
    },
  },
  'styles.import': {
    about:
      'Bring in a style that somebody shared. It contains instructions for the AI and code for the pictures, so first everything in it is shown; show it to the user, and confirm only when they agree. As a command: file is the zip on this computer. Over MCP: without a value it gives a link to send the zip to, which answers with "held". Nothing that is there is replaced.',
    in: {
      file: 'text The zip on this computer',
      held: 'text What the upload answered, instead of file',
      label: 'text Another name for it',
    },
    danger: async x =>
      x.file || x.held
        ? `Do you trust this style? It contains instructions for the AI and code for the pictures:\n${JSON.stringify(await Styles.look(styleFile(x)), null, 1)}`
        : '', // it only gives a link to send the file to
    run: async (x, c) => {
      if (!x.file && !x.held) {
        if (c.link) return { link: c.link({ kind: 'style' }), how: 'Send the zip there with PUT.' };
        throw Error('Give the "file" to import.');
      }
      const { dir, ...s } = await Styles.bring(styleFile(x), x.label);
      return s;
    },
  },
  // Skills steer all later work, so an AI that works alone may only read them (alone)
  'skills.list': {
    about:
      'The skills of the assistants: what each is for, whether it belongs to the studio (builtin), was changed or removed, and whether jobs use it. newer = the studio brought another original since it was changed.',
    read: true,
    in: {},
    run: () => ({ skills: Skills.list() }),
  },
  'skills.read': {
    about:
      'A skill with its instructions, and its original when it was changed. Of an added one, also the earlier versions.',
    read: true,
    in: { skill: SKILL },
    run: x => Skills.read(x.skill),
  },
  'skills.add': {
    about:
      'Add a skill of the user: instructions the assistants follow from the next message or job step on, in all videos.',
    in: {
      title: 'text* Its name, as people read it',
      about:
        'text* What it does and when to use it, in one or two sentences. By this alone an assistant decides to read it',
      text: 'text* The instructions, in Markdown, without the heading',
    },
    run: (x, c) => Skills.add(x, hand(c)),
  },
  'skills.write': {
    about:
      'Change a skill, a built-in one too: its original stays and can be restored. Only what is given changes. Of an added one, the version before is kept.',
    in: {
      skill: SKILL,
      title: 'text Its name',
      about: 'text What it does and when to use it',
      text: 'text The whole new instructions',
      was: 'text "state" from skills.read, so that a change made since then is not replaced',
    },
    run: (x, c) => Skills.write(x.skill, x, hand(c)),
  },
  'skills.remove': {
    about: 'Remove a skill. A built-in one can be restored; an added one is deleted for good.',
    danger: x => {
      const s = Skills.read(x.skill);
      return `${s.builtin ? `"${s.title}" is not used any more${s.changed ? ', and what was changed in it is lost' : ''}. The original can be restored.` : `"${s.title}" and its earlier versions are deleted for good.`}${s.jobs ? ' Jobs use this skill in their steps, and work worse without it.' : ''}`;
    },
    in: { skill: SKILL },
    run: (x, c) => Skills.remove(x.skill, hand(c)),
  },
  'skills.restore': {
    about:
      'Bring back a skill. A built-in one becomes as the studio brings it, whoever changed or removed it; all does this for every changed one. An added one goes back to an earlier version.',
    danger: x => {
      if (x.all) return 'What was changed in the built-in skills is lost. Added skills stay as they are.';
      const s = Skills.read(need(x.skill, 'skill'));
      return !s.builtin
        ? 'The earlier version is used again. The one of now is kept among the versions.'
        : s.changed
          ? `What was changed in "${s.title}" is lost.`
          : `"${s.title}" is used again.`;
    },
    in: {
      skill: 'text Its id or name in skills.list',
      version: 'text For an added skill: an id from skills.read',
      all: 'yes Every changed built-in skill',
    },
    run: (x, c) => (x.all ? Skills.restoreAll() : Skills.restore(need(x.skill, 'skill'), x.version, hand(c))),
  },
  'blender.status': {
    about:
      'Blender for 3D scenes: the program that was found, whether 3D can be used (ready, or why not), and whether the open window of the user is connected (window.allowed) and answers (window.open).',
    read: true,
    in: {},
    run: async () => ({
      ...(await B3.status()),
      chosen: C.get('blender.path'),
      docker: !!process.env.STUDIO_DOCKER,
      admin: U.current().admin,
    }),
  },
  // The tools of the user. What one may do is decided by a person, as with permissions; a program among them has the rights of the user.
  'tools.list': {
    about:
      'The tools of other programs that the user gave to the assistants over MCP: whether each is on, also in jobs, what it can do, and its problem if it has one. Keys are never shown.',
    read: true,
    in: {},
    run: () => ({ tools: T.list(), may: U.may('terminal') }),
  },
  'tools.add': {
    about:
      'Add an MCP tool for the assistants, and test it: either a command or a web address, or json as the instructions of a tool show it. Only a person can do this; tell them what to enter on the MCP page.',
    right: 'terminal',
    in: {
      name: 'text The name that is shown',
      command: 'text The command that starts it, such as "uvx some-mcp"',
      address: 'text Its web address, instead of a command',
      stream: 'http|sse How the address answers; http without it',
      keys: 'object {"NAME": "value"}: variables for a command, headers for an address',
      json: 'text {"mcpServers": {...}} instead of everything else',
    },
    run: (x, c) => (byPerson(c, GIVES), T.add(x)),
  },
  'tools.write': {
    about: 'Change a tool and test it again. An empty value of a key keeps the old one. Only a person can do this.',
    right: 'terminal',
    in: {
      tool: 'text* The id from tools.list',
      name: 'text A new name',
      command: 'text The command that starts it',
      address: 'text Its web address',
      stream: 'http|sse How the address answers',
      keys: 'object All its keys; what is left out is removed',
    },
    run: (x, c) => (byPerson(c, GIVES), T.write(x.tool, x)),
  },
  'tools.set': {
    about: 'Switch a tool on or off for the chat, and for jobs. Only a person can do this.',
    right: 'terminal',
    in: { tool: 'text* The id from tools.list', on: 'yes On at all', jobs: 'yes Also in jobs, where nobody watches' },
    run: (x, c) => (byPerson(c, GIVES), T.choose(x.tool, x)),
  },
  'tools.test': {
    about: 'Start a tool, or call its address, and list what it can do. Only a person can do this.',
    right: 'terminal',
    in: { tool: 'text* The id from tools.list' },
    run: (x, c) => (byPerson(c, GIVES), T.test(x.tool)),
  },
  'tools.remove': {
    about: 'Remove a tool with its keys. Only a person can do this.',
    right: 'terminal',
    in: { tool: 'text* The id from tools.list' },
    danger: () => 'The tool and its keys are removed.',
    run: (x, c) => (byPerson(c, GIVES), T.remove(x.tool)),
  },
  'blender.test': {
    about:
      'Look for Blender again and render one small picture with it. After that 3D scenes and the style 3D can be used.',
    right: 'code',
    in: {},
    run: async () => {
      const { picture, path: at, ...x } = await B3.test();
      return { ...x, program: at, picture: '/api/blender/picture' };
    },
  },
  'blender.draft': {
    about:
      'Render small drafts of the 3D scenes of a video, which the preview then plays. Says how long the finished pictures will take. The finished ones are rendered by video.make.',
    right: 'code',
    in: { project: P, scene: 'number Only this scene' },
    job: x => [exists(x.project), 'blender', ...(x.scene ? [String(x.scene)] : [])],
  },
  'blender.look': {
    about:
      'What is in the Blender window that the user has open: its objects as a list, and a picture of the 3D view. Only when a person has connected it. Not in jobs.',
    read: true,
    in: { project: P },
    run: async x => {
      const { picture, ...r } = await B3.look(exists(x.project));
      return { ...r, ...(picture ? { file: picture } : {}) };
    },
  },
  'blender.run': {
    about:
      'Run Python code in the Blender window that the user has open. Begin with `import bpy`. Put what you want to know into the dictionary `result`. Look at the scene before and after. Change only what the user asked for, and save their file only when they want that.',
    in: { code: 'text* The Python code', seconds: 'number How long to wait, 120 without it' },
    run: x => B3.run(x.code, x.seconds),
  },
  'blender.take': {
    about:
      'Copy the scene that is open in Blender into a video, as 3d/<name>.blend. Show it with P.blender in scenes.js. The open file stays as it is.',
    in: { project: P, name: 'text A name for it, such as robot' },
    run: x => B3.bring(exists(x.project), x.name),
  },
  'blender.open': {
    about:
      'Open a 3D scene of a video in Blender on this computer. A .py scene is first saved as a Blender file beside it.',
    in: { project: P, file: 'text* 3d/<name>.py or 3d/<name>.blend' },
    run: async x => {
      const n = exists(x.project);
      U.need('terminal');
      if (process.env.STUDIO_DOCKER || process.env.STUDIO_RUN === '1')
        throw Error('Blender can only be opened by a person or the AI in the chat, on the computer of the studio.');
      let f = String(x.file);
      if (f.endsWith('.py')) {
        const said = (await cli(['blender', n, 'save', f])).split('\n').pop();
        if (!/^3d\/[\w-]+\.blend$/.test(said)) throw Error(said);
        f = said;
      }
      B3.openWindow(n, f);
      return { file: f };
    },
  },
  'video.review': {
    about: 'Look for cut-off or overlapping text, empty pictures and phrases that do not match the script.',
    read: true,
    in: { project: P },
    run: async x => ({ text: await cli(['review', exists(x.project)]) }),
  },
  'video.check': {
    about: 'Compile and run the D code shown on screen.',
    right: 'code',
    in: { project: P },
    run: async x => ({ text: await cli(['check', exists(x.project)]) }),
  },
  'video.make': {
    about:
      "Make the finished video. With other values than the project's, another file is made beside it. The result is output/final.mp4; other values are in the name, for example output/final-1440p60.mp4.",
    in: {
      project: P,
      size: 'number 720, 1080, 1440 or 2160',
      fps: 'number 24, 25, 30, 50 or 60',
      quality: 'small|standard|high',
      codec: 'h264|h265',
    },
    job: x => {
      Out.spec(exists(x.project), x);
      return [
        x.project,
        'final',
        ...['size', 'fps', 'quality', 'codec'].flatMap(k => (x[k] !== undefined ? ['--' + k, String(x[k])] : [])),
      ];
    },
  },
  'video.estimate': {
    about: 'Roughly how large a file will be, and warnings about the chosen size.',
    read: true,
    in: {
      project: P,
      size: 'number Height in lines, for example 1080',
      fps: 'number Pictures a second',
      quality: 'text As in options.list',
      codec: 'text As in options.list',
    },
    run(x) {
      const n = exists(x.project),
        s = Out.spec(n, x),
        e = E.load(n),
        m = E.media(n),
        small = [...new Set(e.clips.map(c => c.src))].filter(
          k => m[k] && m[k].kind === 'video' && Math.min(m[k].width, m[k].height) < s.size * 0.9,
        );
      return { ...s, file: Out.fileName(s), bytes: Out.estimate(n, s, layout(e).duration), smaller: small };
    },
  },
  'video.verify': {
    about: 'Check the finished video and the text for YouTube.',
    read: true,
    in: { project: P },
    run: async x => ({ problems: [...(await V.verify(exists(x.project))), ...V.publishProblems(x.project)] }),
  },
  'video.guide': {
    about:
      'A video with the narration on screen (output/guide.mp4), or only the picture without sound (output/clean.mp4).',
    in: { project: P, kind: 'guide|clean' },
    job: x => [exists(x.project), x.kind || 'guide'],
  },
  'thumbnail.make': {
    about: 'Draw thumbnail.js as the thumbnail.',
    in: { project: P },
    job: x => [exists(x.project), 'thumbnail'],
  },
  'publish.set': {
    about: 'Title, description and tags for YouTube.',
    in: {
      project: P,
      title: 'text At most 100 characters',
      description: 'text The text under the video',
      tags: 'list Words, for example ["tea","cooking"]',
    },
    run(x) {
      const f = L.dir(exists(x.project)) + '/publish.json',
        o = C.readJson(f, {});
      C.saveJson(f, {
        title: String(x.title ?? o.title ?? ''),
        description: String(x.description ?? o.description ?? ''),
        tags: (x.tags ?? o.tags ?? []).map(t => String(t).trim()).filter(Boolean),
      });
      return C.readJson(f);
    },
  },
  'repo.look': {
    about: 'Look into the repository the video is about: files, search, read, or copy a file into assets/.',
    right: 'folders',
    in: {
      project: P,
      do: 'files|search|read|copy*',
      what: 'text A folder, regular expression or file',
      more: 'text The folder to search in, or lines like 1-80',
    },
    run: async x => ({ text: (await import('./repo.mjs'))[x.do](exists(x.project), x.what, x.more) }),
  },
  'assistant.ask': {
    about:
      'Give the assistant inside the studio a task for a project, in plain words. It plans, writes, builds and checks by itself, and may spend money within the limit without asking. Returns at once; follow it with assistant.status.',
    in: {
      project: P,
      text: 'text* What it should do',
      with: 'claude|opencode Another assistant than the one chosen for the project, only for this task',
      model:
        'text Another model, only for this task: fable, opus, sonnet, haiku or default for Claude Code, the id of an OpenRouter model for OpenCode',
      files: 'list Files of the project it should look at',
      queue:
        'yes If the assistant is still working on this project, put the message behind the others that wait. It starts by itself when its turn comes',
    },
    async run(x, c) {
      const j = Chat.jobOf(exists(x.project)),
        files = some(x.project, x.files);
      if (j?.asks && !Spend.unattended()) {
        U.need('schedule');
        await answered(
          { id: j.run.id, text: String(x.text || '') + (files.length ? `\n\nFiles: ${files.join(', ')}` : '') },
          c,
        );
        return { id: j.run.id, answered: true };
      }
      return Chat.ask(x.project, x.text, { with: x.with, model: x.model, files, queue: !!x.queue });
    },
  },
  'assistant.hear': {
    about:
      'Write down what is said in a sound file of the project, with the speech recognition from Settings, for example a spoken task. Nothing is sent to the assistant.',
    in: { project: P, file: 'text* A sound file of the project' },
    price: x => H.hearing(Tunes.secondsOf(sound(x))),
    pays: () => ['openrouter', 'listen'],
    run: x => H.hear(x.project, sound(x)),
  },
  'queue.list': {
    about:
      'Messages to the assistant that wait for their turn, in order. They start one after another by themselves. "held" (asked, failed or stopped) means that they wait until the assistant gets its answer, or until queue.next or assistant.continue.',
    read: true,
    in: { project: P },
    run: x => Chat.queue(exists(x.project)),
  },
  'queue.change': {
    about: 'Change a message that waits, or its place. The others keep their order.',
    in: {
      project: P,
      id: 'text* Its id from queue.list',
      text: 'text What it should say',
      files: 'list Files of the project it should look at, in place of those it had. An empty list for none',
      place: 'number Its new place, from 1',
    },
    run: x =>
      Chat.requeue(exists(x.project), x.id, {
        text: x.text,
        files: x.files === undefined ? undefined : some(x.project, x.files),
        place: x.place,
      }),
  },
  'queue.remove': {
    about: 'Take a message out of the queue. The others stay, in their order.',
    in: { project: P, id: 'text* Its id from queue.list' },
    run: x => Chat.unqueue(exists(x.project), x.id),
  },
  'queue.next': {
    about:
      'Start the next message that waits, although the assistant asked something, failed or was stopped. The others follow by themselves.',
    in: { project: P },
    run: x => Chat.goOn(exists(x.project)),
  },
  'assistant.edit': {
    about:
      'Change an earlier message to the assistant and send it again, for example after stopping it. That message and everything after it are removed from the conversation, and the assistant forgets them. Not while it is working. What it changed in the video stays, unless "restore" is given.',
    in: {
      project: P,
      id: 'text The message, by its id from assistant.history. Without it, the last one',
      text: 'text What it should say now. Without it, the same again',
      files: 'list Files of the project it should look at, in place of those it had. An empty list for none',
      restore:
        'yes Take back all changes to the video since that message too, also those made by hand. What is there now is kept as a version. Recordings are never deleted',
    },
    run(x, c) {
      if (x.restore) still(x.project, c);
      return Chat.edit(exists(x.project), x.id, {
        text: x.text,
        files: x.files === undefined ? undefined : some(x.project, x.files),
        restore: !!x.restore,
      });
    },
  },
  'assistant.list': {
    about:
      'The assistants of the studio, which are set up, and which one works with which model: in a project, or without one as in Settings. own: chosen for this project.',
    read: true,
    in: { project: 'text The name of a project' },
    run: x => ({ assistants: x.project ? Chat.assistants(exists(x.project)) : A.all() }),
  },
  'assistant.choose': {
    about:
      'Choose the assistant and the model for a project, from the next task on. The conversation goes on. With neither, the project follows Settings again.',
    in: {
      project: P,
      with: 'claude|opencode',
      model:
        'text fable, opus, sonnet, haiku or default for Claude Code; for OpenCode the id of a model from models.list with kind chat. Without it, the one in Settings',
    },
    run: x => Chat.choose(exists(x.project), x.with, x.model),
  },
  'assistant.permit': {
    about:
      'What the assistant may do by itself in a project, from the next task on: plan (reads and proposes), video (changes this video with the commands of the studio), auto (Claude judges each step), full (everything, without asking). Without a mode, as in Settings. Only a person can change this, not an assistant and not another app.',
    in: { project: P, mode: 'plan|video|auto|full' },
    run(x, c) {
      byPerson(c);
      return Chat.permit(exists(x.project), x.mode);
    },
  },
  'assistant.status': {
    about:
      'What the assistant is doing or answered. state: working, waiting (in line), paused (a used-up limit or a lost connection; `why` tells more, and it goes on by itself), asked (it needs an answer: use assistant.ask), done, failed, stopped.',
    read: true,
    in: {
      project: P,
      id: 'text The id of a task from assistant.ask; without it the last one',
      wait: 'number Wait up to this many seconds for it to finish',
    },
    async run(x) {
      exists(x.project);
      for (const end = Date.now() + Math.min(50, +x.wait || 0) * 1000; ;) {
        const s = { ...Chat.status(x.project, x.id), ...(R.inChat(x.project) ? { job: R.inChat(x.project) } : {}) };
        if (s.finished || Date.now() >= end) return s;
        await new Promise(r => setTimeout(r, 500));
      }
    },
  },
  'assistant.stop': {
    about:
      'Stop the assistant of this project. What it finished so far stays. When a job works on the project, the job stops, and with a series the whole series.',
    in: { project: P },
    async run(x, c) {
      const j = Chat.jobOf(exists(x.project));
      if (!j?.holds) return Chat.stop(x.project);
      const live = j.run.series ? await Series.stop(j.run.series).catch(() => []) : [];
      for (const id of new Set([j.run.id, ...live.map(r => r.id)])) await halt(id, c);
      // A message of the user that was being answered
      const m = Chat.load(x.project).messages.at(-1);
      if (m && !m.job && ['waiting', 'working', 'paused'].includes(m.state)) await Chat.stop(x.project);
    },
  },
  'assistant.continue': {
    about:
      'Go on with a task of the assistant that is paused, was stopped or failed. It continues in the same conversation. Without this, paused tasks go on by themselves. When the last thing in the conversation is a job that was stopped, the job goes on.',
    in: { project: P },
    async run(x) {
      const j = Chat.jobOf(exists(x.project)),
        m = Chat.load(x.project).messages.at(-1),
        stopped = j && ['stopped', 'failed'].includes(R.inChat(x.project).state);
      if (!stopped || (m && !m.job && ['paused', 'failed', 'stopped'].includes(m.state))) return Chat.resume(x.project);
      U.need('schedule');
      if (j.run.series) await Series.resume(j.run.series);
      else await R.resume(j.run.id);
      return { id: j.run.id, state: 'waiting' };
    },
  },
  'work.list': {
    about:
      'Everything that is being done in all projects: tasks of the assistant, jobs, series and videos being made. `cards` has one entry for each project as the Work page shows it: what goes on there, and what the user has not read yet (unread), with the actions that stop, continue or mark it; `items` has every single task. `total` is the number of these entries, `active` of those where something is being done now, `count` of those with something unread. group: needs (a scheduled video waits for an answer), working, waiting (in line or paused), ended.',
    read: true,
    in: { brief: 'yes Without steps and answers' },
    run: (x, c) => Work.list({ brief: x.brief, jobs: c.jobs?.() }),
  },
  'work.seen': {
    about: 'Mark as read: the Work page no longer shows it. Without values, everything that is finished.',
    in: { project: 'text Only what belongs to this project', id: 'text Only this one, by its id in `items`' },
    run: (x, c) => Work.seen({ project: x.project, id: x.id, jobs: c.jobs?.() }),
  },
  'assistant.history': {
    about:
      'The conversation about a project. "edit" marks the messages that assistant.edit can change; "changed" says that the video is not as it was before that message. Messages with "job" are steps of a job; "job" beside them says what a job that is not finished does now, and "asks" is its question: the next message is the answer.',
    read: true,
    in: { project: P },
    run: x => ({ messages: Chat.history(exists(x.project)), ...Chat.queue(x.project), job: R.inChat(x.project) }),
  },
  'assistant.told': {
    about: 'The whole text the assistant was given for one message, for example a step of a job.',
    read: true,
    in: { project: P, id: 'text* The id of the message from assistant.history' },
    run: x => Chat.toldTo(exists(x.project), x.id),
  },
  'assistant.clear': {
    about: 'Start a new conversation. Messages that wait in the queue go too. The project stays as it is.',
    in: { project: P },
    run: x => Chat.clear(exists(x.project)),
  },
  'schedule.list': {
    about: 'Planned videos, and videos being made without a person. Series are in series.list.',
    read: true,
    in: { log: 'number How many of the last steps of each, usually 5' },
    run: x => ({
      on: C.get('schedule.on'),
      planned: R.items()
        .filter(i => i.next)
        .map(i => ({ ...i, ...R.exact(i.next), words: R.words(i.when), uses: R.uses(i) })),
      runs: R.runs()
        .filter(r => !r.series)
        .map(r => ({
          ...r,
          session: undefined,
          apart: undefined,
          pid: undefined,
          born: undefined,
          log: x.log === 0 ? [] : r.log.slice(-Math.min(300, x.log || 5)),
          ...(r.project && L.exists(r.project) ? { name: L.title(r.project) } : {}),
          stages: R.stagesOf(r),
          uses: R.uses(r),
          spent: r.project ? Spend.spentOn(r.project) : 0,
        })),
    }),
  },
  'schedule.add': {
    about: 'Plan a video that an AI makes alone, now, once or again and again. An order: ' + R.HELP,
    right: 'schedule',
    in: { order: 'object* title, brief, when and the other values named above' },
    run: async (x, c) => ({
      ...(await R.add(written(x.order, c)).then(i => ({ ...i, ...R.exact(i.next) }))),
      on: C.get('schedule.on'),
      ...(C.get('schedule.on')
        ? {}
        : {
            note: 'Jobs are turned off, so nothing is made yet. The user turns them on once on the Jobs page.',
          }),
    }),
  },
  'schedule.preview': {
    about: 'Check a rule for when videos are made: what it means in words, and the next five times. ' + When.HELP,
    read: true,
    in: { when: 'object* The rule, for example {"type":"repeat","weekdays":[1],"times":["09:00"]}' },
    run: x => R.preview(x.when),
  },
  'schedule.edit': {
    about: 'Change a planned video. Only what is given changes.',
    right: 'schedule',
    in: {
      id: 'text* The id from schedule.list',
      order: 'object* Only the values that change, named as in schedule.add',
    },
    run: async (x, c) => {
      const i = await R.edit(x.id, written(x.order, c));
      return { ...i, ...R.exact(i.next) };
    },
  },
  'schedule.remove': {
    about: 'Take a video off the plan.',
    in: { id: 'text* The id from schedule.list' },
    run: x => R.remove(x.id),
  },
  'schedule.run': {
    about: 'Start a planned video now.',
    right: 'schedule',
    in: { id: 'text* The id from schedule.list' },
    run: x => R.runNow(x.id),
  },
  'schedule.choose': {
    about:
      'Another assistant, model or permissions for a job: a planned one, one that is being made, or a whole series. It counts from the next step on. Only what is given changes; an empty text means as in Settings. Permissions (mode) can only be changed by a person.',
    right: 'schedule',
    in: {
      id: 'text* The id from schedule.list or series.list',
      assistant: 'text claude or opencode',
      model: 'text As in assistant.choose',
      mode: 'video|auto|full',
    },
    run(x, c) {
      if (x.mode) byPerson(c);
      return R.choose(x.id, x);
    },
  },
  'schedule.answer': {
    about:
      'Answer the question of a video that is being made, also one of a series. When it waits for recordings, call this once they are made.',
    right: 'schedule',
    in: { id: 'text* The id from schedule.list', text: 'text The answer' },
    run: answered,
  },
  'schedule.stop': {
    about: 'Stop a video that is being made.',
    in: { id: 'text* The id from schedule.list' },
    run: async (x, c) => {
      if (R.load(x.id).series) throw Error('This belongs to a series: use series.stop.');
      await halt(x.id, c);
    },
  },
  'schedule.continue': {
    about: 'Go on with a stopped or failed video.',
    right: 'schedule',
    in: { id: 'text* The id from schedule.list' },
    run: async x => {
      await R.resume(x.id);
    },
  },
  'schedule.forget': {
    about: 'Remove a finished or stopped entry from the list. The project stays.',
    in: { id: 'text* The id from schedule.list' },
    run: x => {
      if (R.load(x.id).series) throw Error('This belongs to a series: use series.forget.');
      return R.forget(x.id);
    },
  },
  'series.list': {
    about:
      'Series: several videos that build on each other, made one after another by an AI alone. With the plan, the state and stage of every video, what waits for the user (questions), suggestions for earlier videos (notes) and money spent. phase: plan (the AI plans), review (the plan waits for the user), work, final (last check), done, stopped.',
    read: true,
    in: { log: 'number How many of the last entries of each log, usually 5' },
    run: x => ({ on: C.get('schedule.on'), series: Series.list({ log: x.log }) }),
  },
  'series.get': {
    about: 'One series, with its whole log.',
    read: true,
    in: { id: SERIES },
    run: x => Series.view(Series.load(x.id), { log: 200 }),
  },
  'series.defaults': {
    about: 'What a series uses when it continues this folder: the choices of the last video in it.',
    read: true,
    in: { folder: 'text* Name of the folder' },
    run: x => Series.defaults(x.folder),
  },
  'series.add': {
    about:
      'Make a series: the AI first writes a plan for all videos, the user approves it (series.start), then the videos are made one after another. An order: ' +
      Series.HELP,
    right: 'schedule',
    in: { order: 'object* title, brief, count, folder and the other values named above' },
    run: async (x, c) => ({
      ...Series.view(await Series.add(written(x.order, c))),
      on: C.get('schedule.on'),
      ...(C.get('schedule.on')
        ? {}
        : {
            note: 'Jobs are turned off, so nothing is made yet. The user turns them on once on the Jobs page.',
          }),
    }),
  },
  'series.plan': {
    about:
      'Change the plan of a series: give the whole list of videos in order, those that have begun first and unchanged; a video without an id is new, one that is missing is taken out. Or give a wish, and the AI writes another plan.',
    right: 'schedule',
    in: {
      id: SERIES,
      videos: 'list [{"id":"from series.get","title":"","covers":"","needs":"","leaves":""}]',
      thread: 'text How the videos lead from one to the next',
      wish: 'text What should be different, for the AI. Only while the plan waits for the user',
    },
    run: async (x, c) => {
      await narrow(x.id, c);
      return Series.view(await Series.plan(x.id, x));
    },
  },
  'series.start': {
    about: 'Approve the plan: the videos are made now. Show the plan to the user first.',
    right: 'schedule',
    in: { id: SERIES },
    run: async x => Series.view(await Series.start(x.id)),
  },
  'series.stop': {
    about: 'Stop a series. What is made stays.',
    in: { id: SERIES },
    run: async (x, c) => {
      for (const r of await Series.stop(x.id)) await halt(r.id, c);
    },
  },
  'series.continue': {
    about: 'Go on with a series that was stopped or has failed.',
    right: 'schedule',
    in: { id: SERIES },
    run: async x => Series.view(await Series.resume(x.id)),
  },
  'series.skip': {
    about: 'Go on without something that waits for an answer or has failed: a video, a correction or the last check.',
    right: 'schedule',
    in: { id: SERIES, run: 'text* The id from "questions" of the series' },
    run: async x => Series.view(await Series.skip(x.id, x.run)),
  },
  'series.extend': {
    about: 'Add more videos to a series. The AI plans them, and the user approves the plan again.',
    right: 'schedule',
    in: { id: SERIES, count: 'number* How many more', brief: 'text What they should be about' },
    run: async (x, c) => {
      await narrow(x.id, c);
      return Series.view(await Series.extend(x.id, x));
    },
  },
  'series.folder': {
    about: 'Choose the folder of a series, for example after its folder was removed.',
    right: 'schedule',
    in: { id: SERIES, folder: 'text* Name of the folder' },
    run: async x => Series.view(await Series.place(x.id, x.folder)),
  },
  'series.settle': {
    about: 'Take a suggestion for an earlier video off the list, when it is done or not wanted.',
    in: { id: SERIES, note: 'text* Its id in "notes"' },
    run: x => Series.settle(x.id, x.note),
  },
  'series.forget': {
    about: 'Remove a series from the list. Its videos and their folder stay.',
    in: { id: SERIES },
    run: x => Series.forget(x.id),
  },
  'settings.get': {
    about: 'Settings with their choices, which keys are set (never the keys), downloads.',
    read: true,
    in: {},
    run: settingsView,
  },
  'settings.set': {
    about: 'Change a setting. An empty value goes back to the usual one.',
    in: { name: 'text* Its name in settings.get', value: 'any The new value; empty for the usual one' },
    run(x, c) {
      const s = /** @type {any} */ (C.SETTINGS.find(s => s.name === x.name));
      if (s?.studio) U.needAdmin();
      if (s?.person) {
        byPerson(c);
        if (['auto', 'full'].includes(x.value) || s.name === 'blender.window') U.need('terminal');
      }
      if (x.name === 'schedule.on' && x.value && String(x.value) !== 'false') U.need('schedule');
      K.checkSetting(x.name, x.value);
      return { name: x.name, value: C.set(x.name, x.value) };
    },
  },
  'keys.set': {
    about: 'Save a key of a service, or remove it with an empty one. Keys can never be read again.',
    in: { name: C.KEYS.map(k => k.name).join('|') + '*', key: 'text The key; empty removes it' },
    run(x) {
      C.setKey(x.name, x.key);
      return C.keys().find(k => k.name === x.name);
    },
  },
  'keys.test': {
    about: 'Try a key.',
    read: true,
    in: { name: 'text* The service, as settings.get names the key' },
    run: async x => ({ text: await S.testKey(x.name) }),
  },
  'models.list': {
    about:
      'Models at OpenRouter with prices and what they can do. For pictures and clips choose the cheapest that fits, and stay with one for a whole video.',
    read: true,
    in: {
      kind: 'chat|voice|listen|images|video*',
      id: 'text Look up only this one, also a model that is not in the list. Its full name, such as qwen/qwen3-asr-0.6b. Any model that OpenRouter knows can be set.',
    },
    run: async x => ({
      models: (await S.named(x.kind, x.id)).map(({ price, parameters, endpoints, voices, formats, ...m }) => ({
        ...m,
        ...(parameters
          ? {
              sizes: parameters.resolution?.values,
              shapes: parameters.aspect_ratio?.values,
              startsFromPicture: !!parameters.input_references,
            }
          : {}),
        ...(voices ? { voices: voices.length } : {}),
      })),
    }),
  },
  'downloads.list': {
    about: 'Optional parts: assistants, speech recognition, D compilers.',
    read: true,
    in: {},
    run: () => ({ components: K.list() }),
  },
  'downloads.versions': {
    about: 'Versions of the D compilers LDC and DMD that can be downloaded.',
    read: true,
    in: {},
    run: () => K.dVersions(),
  },
  'downloads.add': {
    about: 'Download a part, for example vosk, vosk-en-small, ldc@1.43.0 or dmd@2.114.0.',
    admin: true,
    in: { name: 'text* Its name, as downloads.list gives it' },
    job: x => {
      if (!K.known(x.name) && !['ldc', 'dmd'].includes(x.name)) throw Error('There is no such component.');
      return ['', 'components', 'add', String(x.name)];
    },
  },
  'downloads.remove': {
    about: 'Remove a downloaded part.',
    admin: true,
    in: { name: 'text* Its name, as downloads.list gives it' },
    run: (x, c) => {
      c.free?.();
      K.remove(x.name);
    },
  },
  'spending.status': {
    about: 'What was spent today, this week and this month, and the limits.',
    read: true,
    in: { project: 'text Also what this project cost' },
    run: x => ({ ...Spend.status(), ...(x.project ? { project: Spend.spentOn(x.project) } : {}) }),
  },
  'jobs.list': {
    about: 'Long work that is waiting, running or finished.',
    read: true,
    in: { everyone: 'yes All users, for admins' },
    server: true,
    run(x, c) {
      if (x.everyone) U.needAdmin();
      return { jobs: c.jobs(x.everyone) };
    },
  },
  'jobs.stop': {
    about: 'Cancel long work.',
    in: { id: 'text* The id from jobs.list, or all' },
    server: true,
    run: (x, c) => {
      if (!x.id) throw Error('Say which work to cancel: the "id" from jobs.list, or "all".');
      return c.stopJob(x.id);
    },
  },
  'open.folder': {
    about: 'Show a folder or file of the studio in the file browser of the computer it runs on.',
    in: { path: 'text* Its path' },
    server: true,
    run: (x, c) => c.open(String(x.path)),
  },
  'connections.list': {
    about: 'Other apps that may use the studio in your name.',
    read: true,
    in: {},
    run: () => ({ connections: U.connections() }),
  },
  'connections.create': {
    about: 'Make a token for another app. It is shown only once.',
    person: true,
    in: { name: 'text* The app that will use it' },
    run: x => U.connect(x.name),
  },
  'connections.remove': {
    about: 'Take the access of an app away.',
    in: { id: 'text* The id from connections.list' },
    run: x => U.disconnect(x.id),
  },
  'account.change': {
    about: 'Change your own name or password.',
    person: true,
    in: { name: 'text The name that others see', old: 'text The current password', password: 'text The new one' },
    async run(x, c) {
      await U.changeOwn(x, c.token);
      if (x.password) await c.endUser?.(C.user());
    },
  },
  'users.list': {
    about: 'All users with rights, limits, spending and storage.',
    read: true,
    admin: true,
    in: {},
    run: () => ({
      rights: U.RIGHTS,
      users: U.all().map(u => ({
        ...U.view(u),
        me: u.id === C.user(),
        sessions: U.sessions(u.id).length,
        spent: Spend.spentBy(u.id, u.limit?.period || 'month'),
        ...C.asUser(u.id, () => ({ projects: L.list().length, bytes: L.list().reduce((a, n) => a + Lib.size(n), 0) })),
      })),
    }),
  },
  'users.create': {
    about: 'Create a user.',
    admin: true,
    in: {
      login: 'text* The name to sign in with',
      name: 'text The name that others see',
      password: 'text* At least 10 characters',
      role: 'user|admin',
      rights: 'object For example {"generate":true,"schedule":false}',
      limit: 'object {"amount":5,"period":"month"}',
    },
    run: x => U.create(x),
  },
  'users.change': {
    about: 'Change a user: name, role, rights, limit, password, or disable them.',
    admin: true,
    in: {
      id: 'text* The id from users.list',
      login: 'text The name to sign in with',
      name: 'text The name that others see',
      password: 'text A new password',
      role: 'user|admin',
      rights: 'object Only the rights that change, for example {"schedule":true}',
      limit: 'object {"amount":5,"period":"month"}; {"amount":null} = no limit',
      disabled: 'yes true: this person can no longer sign in',
    },
    async run({ id, ...x }, c) {
      if (x.password && c.via === 'mcp') throw Error('A person has to set a password, in the studio under Users.');
      const r = await U.change(id, x),
        now = U.actor(id);
      if (!now || x.password || !now.rights.terminal) c.endUser?.(id, { work: !now });
      if (now && !now.rights.schedule) c.halt?.(undefined, id);
      return r;
    },
  },
  'users.delete': {
    about: 'Delete a user.',
    admin: true,
    danger: x =>
      `The user is deleted. Their projects: ${{ keep: 'stay on the disk', give: 'become yours', delete: 'are deleted for good' }[x.projects] || 'say what happens to them'}.`,
    in: { id: 'text* The id from users.list', projects: 'keep|give|delete*' },
    async run(x, c) {
      await c.endUser?.(x.id, { work: true });
      return U.remove(x.id, x.projects);
    },
  },
  'users.sessions': {
    about: 'Where a user is signed in.',
    read: true,
    admin: true,
    in: { id: 'text* The id from users.list' },
    run: x => ({ sessions: U.sessions(x.id) }),
  },
  'users.signout': {
    about: 'Sign a user out, everywhere or in one place.',
    admin: true,
    in: { id: 'text* The id from users.list', session: 'text Only this one, by its id from users.sessions' },
    async run(x, c) {
      await U.endSessions(x.id, { id: x.session });
      await c.endUser?.(x.id);
    },
  },
  'users.activity': {
    about: 'What happened: sign-ins and changes to users.',
    read: true,
    admin: true,
    in: {},
    run: () => ({ activity: U.activity().map(a => ({ ...a, login: U.find(a.user)?.login || a.user })) }),
  },
};
// A command of the studio for this user, with its output
const cli = async a => {
  const { spawn } = await import('child_process');
  return new Promise((ok, no) => {
    let o = '';
    const c = spawn(process.execPath, [C.ROOT + '/video.mjs', ...a], {
      env: { ...process.env, STUDIO_USER: C.user(), STUDIO: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    c.stdout.on('data', d => (o = (o + d).slice(-40000)));
    c.stderr.on('data', d => (o = (o + d).slice(-40000)));
    c.on('error', no);
    c.on('close', k =>
      k && !o.trim()
        ? no(Error('It stopped unexpectedly.'))
        : k && a[0] === 'stills'
          ? no(Error(o.trim()))
          : ok(o.trim()),
    );
  });
};
export function fields(a) {
  return Object.entries(a.in).map(([name, d]) => {
    const m = /^(\S*?)(\*?)(?:\s+(.*))?$/s.exec(d),
      t = m[1];
    return {
      name,
      type: t.includes('|') ? 'choice' : t || 'text',
      options: t.includes('|') ? t.split('|') : undefined,
      required: !!m[2],
      about: m[3] || '',
    };
  });
}
function check(name, a, x) {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) throw Error('Give the values as an object.');
  const F = fields(a),
    o = { confirm: x.confirm === true };
  for (const k of Object.keys(x))
    if (k !== 'confirm' && !F.some(f => f.name === k))
      throw Error(`"${name}" has no value called "${k}". Possible: ${F.map(f => f.name).join(', ') || 'none'}.`);
  for (const f of F) {
    let v = x[f.name];
    if (v === undefined || v === null) {
      if (f.required) throw Error(`Give "${f.name}"${f.about ? `: ${f.about}` : ''}.`);
      if (v === null && f.type === 'any') o[f.name] = v;
      if (v === null && f.name === 'limit') o.limit = { amount: null };
      continue;
    }
    if (f.type === 'number') {
      v = typeof v === 'string' && v.trim() ? +v : v;
      if (typeof v !== 'number' || !Number.isFinite(v)) throw Error(`"${f.name}" must be a number.`);
    }
    if (f.type === 'yes') {
      if (v === 'true') v = true;
      if (v === 'false') v = false;
      if (typeof v !== 'boolean') throw Error(`"${f.name}" must be true or false.`);
    }
    if (f.type === 'text') {
      if (typeof v === 'number') v = String(v);
      if (typeof v !== 'string') throw Error(`"${f.name}" must be text.`);
      if (f.required && !v.trim() && f.name !== 'id' && !(f.name === 'text')) throw Error(`Give "${f.name}".`);
    }
    if (f.type === 'list') {
      if (!Array.isArray(v)) v = [v];
    }
    if (f.type === 'object' && (typeof v !== 'object' || Array.isArray(v)))
      throw Error(`"${f.name}" must be an object.`);
    if (f.type === 'choice') {
      if (v === '' && !f.required) continue;
      if (!f.options.includes(v)) throw Error(`"${f.name}" must be one of: ${f.options.join(', ')}.`);
    }
    o[f.name] = v;
  }
  return o;
}
// A video may be called by its name; from here on it is the id
export const byName = (a, x) =>
  a?.in.project && typeof x?.project === 'string' ? { ...x, project: L.find(x.project) ?? x.project } : x;
// ctx: {job(project,command,args) starts long work; what else the server offers; via:'mcp'|'page'|'command'}
export async function run(name, input = {}, ctx = {}) {
  const a = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
  if (!a) throw Error(`There is no action "${name}".`);
  if (a.admin) U.needAdmin();
  if (a.right) U.need(a.right);
  if (a.server && !ctx.jobs) throw Error('This works only while the studio is running, from its page or over MCP.');
  if (a.person && ctx.via !== 'page') throw Error('A person has to do this in the studio, under Settings.');
  const x = check(name, a, byName(a, input));
  if (a.danger) {
    const lost = await a.danger(x);
    if (lost && !x.confirm) return { confirm: true, danger: lost };
  }
  if (a.price) {
    const usd = await a.price(x);
    if (usd !== 0) {
      U.need('generate');
      const no = Spend.refusal(x.project, usd, Spend.ownPays(a.pays(x)));
      if (no) throw Object.assign(Error(no), { limit: true });
      if (!x.confirm)
        return {
          confirm: true,
          price: usd,
          text:
            usd === null
              ? 'This costs money, but the price is not known in advance.'
              : `This costs ${Spend.about(usd)}.`,
        };
    }
  }
  if (a.job) {
    const [project, cmd, ...args] = await a.job(x);
    return { job: await ctx.job(project, cmd, args) };
  }
  return (await a.run(x, ctx)) ?? { ok: true };
}
// What a scheduled video may do without a person: look around, and work on its own project. It may copy a file from another project, but not change one, nor settings, users, or another assistant.
const ALONE =
    /^(project\.set|text\.write|media\.|timeline\.|voice\.|image\.|clip\.|blender\.draft|music\.|look\.|video\.|thumbnail\.|publish\.|repo\.|versions\.save|files\.rename|files\.copy)/,
  LOOK = /^(projects|options|versions|files|styles|skills|models|spending|blender)\./;
export function alone(name, x, project) {
  const a = ACTIONS[name];
  if (!a || a.danger) return false;
  return a.in.project
    ? x.project === project && (ALONE.test(name) || (!!a.read && LOOK.test(name)))
    : !!a.read && LOOK.test(name);
}
export const list = () =>
  Object.entries(ACTIONS).map(([name, a]) => ({
    name,
    about: a.about,
    in: fields(a),
    read: !!a.read,
    right: a.right,
    admin: !!a.admin,
    danger: !!a.danger,
    paid: !!a.price,
    long: !!a.job,
  }));
