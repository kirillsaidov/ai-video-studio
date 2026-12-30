// Whatever the page can do, an assistant can do too. A new button or address in the page fails here until it has an action, or a reason why only a person may use it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { ROOT } from './helpers.mjs';
import { ACTIONS, list } from '../engine/actions.mjs';
import * as Mcp from '../engine/mcp.mjs';
// The source without the spaces that a formatter may put anywhere
const squeeze = s => s.replace(/\s*([()[\]{}=&|,;!?:])\s*/g, '$1');
const page = squeeze(
    fs
      .readdirSync(ROOT + '/studio/public')
      .filter(f => f.endsWith('.js'))
      .map(f => fs.readFileSync(ROOT + '/studio/public/' + f, 'utf8'))
      .join('\n'),
  ),
  server = squeeze(fs.readFileSync(ROOT + '/studio/server.mjs', 'utf8'));
// Addresses that change something, and the action that does the same. A sentence instead of a name: why there is none.
const SAME = {
  takes: 'speaking into the microphone needs a person; voice.upload takes a file',
  version: 'only tells the page what changed',
  preview: 'timeline.pictures',
  'files/upload': 'files.list',
  'files/get': 'files.list',
  edit: 'timeline.edit',
  settings: 'project.set',
  film: 'timeline.get',
  tracks: 'timeline.get',
  hear: 'assistant.hear',
  peaks: 'media.look',
  strip: 'media.pictures',
  'media/upload': 'files.list',
  'media/remove': 'files.delete',
  transcripts: 'media.transcript',
  'over/voice': 'voice.upload',
  publish: 'publish.set',
  estimate: 'an action with a price tells it first',
  bundle: 'projects.export',
  music: 'music.use',
  upload: 'voice.upload',
  'upload/apply': 'voice.upload',
  render: 'video.make',
  scenes: 'voice.edit',
  'scenes/voice': 'voice.edit',
  'scenes/remove': 'voice.remove',
  'scenes/lines': 'voice.edit',
  'scenes/audio': 'voice.edit',
  'scenes/upload': 'voice.upload',
  'scenes/edit': 'voice.edit',
  'scenes/undo': 'voice.undo',
};
const RENDER = {
  final: 'video.make',
  thumbnail: 'thumbnail.make',
  speak: 'voice.generate',
  music: 'music.make',
  compose: 'music.compose',
  image: 'image.generate',
  clip: 'clip.generate',
  media: 'media.add',
  transcribe: 'media.transcribe',
  guide: 'video.guide',
  clean: 'video.guide',
};
const TOP = {
  blender: 'blender.status',
  job: 'jobs.stop',
  do: 'every action',
  actions: 'every action',
  import: 'projects.import',
  styles: 'styles.list',
  settings: 'settings.set',
  speech: 'voice.options',
  footage: 'media.browse',
  schedule: 'schedule.add',
  projects: 'projects.create',
  me: 'who is signed in',
  signin: 'a person signs in',
  signout: 'a person signs out',
  setup: 'the first admin',
};
const known = (a, where) => {
  if (/ /.test(a)) return;
  assert.ok(ACTIONS[a], `${where}: there is no action ${a}`);
};
test('every action the page calls exists', () => {
  const names = [...page.matchAll(/\b(?:act|run1)\('([a-z]+\.[a-z]+)'/g)].map(m => m[1]);
  assert.ok(names.length > 30);
  for (const n of names) known(n, 'page');
  for (const m of page.matchAll(/'do\/([a-z]+\.[a-z]+)/g)) known(m[1], 'page');
});
test('every address of the server has an action, or a reason', () => {
  const from = server.indexOf("if(p[0]==='projects'&&L.exists(p[1]))"),
    own = server.slice(from, server.indexOf('// ---- who is asking')),
    seen = new Set([...own.matchAll(/p\[2\]==='([a-z]+)'/g)].map(m => m[1]));
  assert.ok(seen.size > 15);
  for (const r of seen)
    assert.ok(
      Object.keys(SAME).some(k => k.split('/')[0] === r),
      `projects/<name>/${r} has no action`,
    );
  for (const [k, a] of Object.entries(SAME)) {
    assert.ok(seen.has(k.split('/')[0]), `${k} is not in the server any more`);
    known(a, k);
  }
  const cmds = /!\[('final'[^\]]*?)\]/
    .exec(own)[1]
    .match(/'[a-z]+'/g)
    .map(x => x.slice(1, -1));
  for (const c of cmds) {
    assert.ok(RENDER[c], `render ${c} has no action`);
    known(RENDER[c], c);
  }
  for (const m of server.slice(server.indexOf('async function api('), from).matchAll(/p\[0\]==='([a-z]+)'/g)) {
    assert.ok(TOP[m[1]], `/api/${m[1]} has no action`);
    known(TOP[m[1]], m[1]);
  }
  const sched = /a=\{(add:[^}]+)\}\[p\[1\]\]/.exec(server)[1].match(/'[a-z]+'/g);
  for (const x of sched) known('schedule.' + x.slice(1, -1), 'schedule');
});
test('MCP offers all of it, and says what it is for', () => {
  const n = Mcp.names();
  assert.equal(new Set(n).size, n.length);
  for (const t of [
    'run_action',
    'list_actions',
    'save_version',
    'restore_version',
    'preview_schedule',
    'create_series',
    'change_series_plan',
    'start_series',
    'edit_timeline',
    'upload_file',
    'ask_assistant',
  ])
    assert.ok(n.includes(t), t);
  for (const a of list()) {
    assert.ok(a.about.length > 8, a.name);
    for (const f of a.in) assert.ok(f.name);
  }
});
