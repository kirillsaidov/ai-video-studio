// Faults that a review found in the engine, each with the steps that showed it.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { studio, ff, ROOT } from './helpers.mjs';
const s = await studio({ start: false }),
  V = s.video,
  cli = (...a) => s.cli(a),
  js = (n, f) => JSON.parse(fs.readFileSync(V(n) + '/' + f)),
  script = (n, t) => fs.writeFileSync(V(n) + '/SCRIPT.md', t);
after(() => s.close());
const good = async (...a) => {
    const r = await cli(...a);
    assert.equal(r.code, 0, a.join(' ') + ': ' + r.err);
    return r.out;
  },
  act = async (name, x) => JSON.parse(await good('do', name, JSON.stringify(x), '--yes'));
// Code that uses the engine directly; what it prints comes back
const engine = code => {
  const f = `${s.dir}/e${Math.random()}.mjs`;
  fs.writeFileSync(
    f,
    `import fs from 'fs';import * as L from '${ROOT}/engine/lib.mjs';import * as Ver from '${ROOT}/engine/versions.mjs';import * as F from '${ROOT}/engine/files.mjs';const out=x=>console.log(JSON.stringify(x)),wait=()=>new Promise(r=>setTimeout(r,12));\n` +
      code,
  );
  return execFileSync(process.execPath, [f], { env: s.env })
    .toString()
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
};
const TWO = '## Alpha\nFirst words here now.\n\n## Beta\nOther words here now.\n';
for (const k of ['a', 'b'])
  ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', `${s.dir}/footage/${k}.mp4`);

test('media named "scene" stays footage', async () => {
  fs.copyFileSync(s.dir + '/footage/a.mp4', s.dir + '/footage/scene.mp4');
  await good('new', 'fo', '--footage');
  await good('media', 'fo', 'add', 'scene.mp4');
  const id = Object.keys(js('fo', 'media.json'))[0];
  assert.notEqual(id, 'scene');
  await good('edit', 'fo', JSON.stringify({ op: 'add', src: id }));
  await good('edit', 'fo', '{"op":"set","id":"c1","out":1}');
  await good('edit', 'fo', '{"op":"remove","id":"c1"}');
  assert.equal(js('fo', 'edit.json').clips.length, 0);
});
test('what lies over a scene follows it, also with equal titles, new scenes and undo', async () => {
  await good('new', 'ur');
  script('ur', TWO);
  await good('edit', 'ur', '{"op":"title","text":"OnBeta","clip":"s2","offset":0.5}');
  await good('edit', 'ur', '{"op":"title","text":"Y","time":0}');
  script('ur', '## New\nBrand new words.\n\n' + TWO);
  await good('edit', 'ur', '{"op":"undo"}');
  const at = async (n, text) => {
      const [x] = lay(n),
        o = x.over.find(o => o.text === text);
      return x.clips.find(c => o.start >= c.start - 0.01 && o.start < c.end)?.title;
    },
    lay = n =>
      engine(
        `import {layout} from '${ROOT}/engine/layout.mjs';import * as E from '${ROOT}/engine/edit.mjs';out(layout(E.load('${n}')))`,
      );
  assert.equal(await at('ur', 'OnBeta'), 'Beta');
  await good('new', 'dt');
  script('dt', '# T\n\n## Example\nFirst words here now.\n\n## Example\nOther words here now.\n');
  await good('edit', 'dt', '{"op":"title","text":"X","clip":"s2","offset":0.5}');
  const [x] = lay('dt');
  assert.ok(x.over[0].start >= x.clips[1].start);
});
test('a script without scenes does not lose what lies over it', async () => {
  const n = js('ur', 'layers.json').over.length,
    was = fs.readFileSync(V('ur') + '/SCRIPT.md', 'utf8');
  assert.ok(n);
  script('ur', '# Draft\n');
  const r = await cli('edit', 'ur', '{"op":"track-add","name":"N"}');
  assert.notEqual(r.code, 0);
  script('ur', was);
  assert.equal(js('ur', 'layers.json').over.length, n);
  for (const c of ['final', 'stills', 'guide']) {
    script('dt', '# x\n');
    const r = await cli(c, 'dt');
    assert.notEqual(r.code, 0);
    assert.match(r.err, /no scenes/i, c);
    assert.doesNotMatch(r.err, /TypeError|at file:/);
  }
});
test('names come back from the trash as they were', async () => {
  for (const n of ['a'.repeat(30) + '-' + 'b'.repeat(28), 'a--b']) {
    await good('new', n);
    const { id } = await act('projects.trash', { project: n });
    await act('trash.restore', { id });
    assert.ok(fs.existsSync(V(n)), n);
  }
});
test('new sound does not get the old transcript', async () => {
  const p = V('fo');
  fs.mkdirSync(p + '/transcripts', { recursive: true });
  ff('-f', 'lavfi', '-i', 'sine=d=2', p + '/footage/talk.wav');
  await good('media', 'fo', 'add', 'footage/talk.wav');
  fs.writeFileSync(p + '/transcripts/talk.json', JSON.stringify({ words: [{ word: 'OLD', start: 0, end: 1 }] }));
  await act('files.delete', { project: 'fo', file: 'footage/talk.wav', confirm: true });
  ff('-f', 'lavfi', '-i', 'sine=f=900:d=2', p + '/footage/talk.wav');
  await good('media', 'fo', 'add', 'footage/talk.wav');
  assert.ok(!fs.existsSync(p + '/transcripts/talk.json'));
});
test('music and repository files never replace what is there', async () => {
  await good('new', 'vo');
  script('vo', TWO);
  await good('compose', 'vo', 'soft piano one', '--yes');
  const songs = () => fs.readdirSync(V('vo') + '/audio').filter(f => /composed/.test(f)),
    a = 'audio/' + songs()[0];
  fs.appendFileSync(`${V('vo')}/${a}`, 'FIRST');
  const z = fs.statSync(`${V('vo')}/${a}`).size;
  await good('compose', 'vo', 'soft piano two', '--yes');
  assert.equal(fs.statSync(`${V('vo')}/${a}`).size, z);
  assert.equal(songs().length, 2);
  assert.deepEqual(
    js('vo', 'layers.json')
      .over.filter(o => o.type === 'music')
      .map(o => o.file),
    [a],
    'a new piece does not replace the music in use',
  );
  fs.writeFileSync(s.dir + '/repos/demo-lib/logo.png', 'REPO');
  await good('project', 'vo', 'repo=demo-lib');
  fs.mkdirSync(V('vo') + '/assets', { recursive: true });
  fs.writeFileSync(V('vo') + '/assets/logo.png', 'MINE');
  await good('repo', 'vo', 'copy', 'logo.png');
  assert.equal(fs.readFileSync(V('vo') + '/assets/logo.png', 'utf8'), 'MINE');
  assert.ok(fs.readdirSync(V('vo') + '/assets').some(f => f !== 'logo.png' && /^logo/.test(f)));
});
test('voice options in any order', async () => {
  await good('project', 'vo', 'voice.voice=abc', 'voice.model=m1', 'voice=elevenlabs');
  const v = js('vo', 'project.json').voice;
  assert.equal(v.provider, 'elevenlabs');
  assert.equal(v.voice, 'abc');
  assert.equal(v.model, 'm1');
});
test('"set" explains what it cannot change', async () => {
  await good('new', 'fs', '--footage');
  for (const f of ['a.mp4', 'b.mp4']) await good('media', 'fs', 'add', f);
  await good('edit', 'fs', '{"op":"add","src":"a"}');
  assert.notEqual((await cli('edit', 'fs', '{"op":"set","id":"c1","src":"b"}')).code, 0);
});
test('footage names that differ only in case survive export and import', async () => {
  fs.mkdirSync(s.dir + '/footage/x', { recursive: true });
  fs.copyFileSync(s.dir + '/footage/a.mp4', s.dir + '/footage/x/A.mp4');
  await good('media', 'fs', 'add', 'x/A.mp4');
  const { file } = await act('projects.export', { project: 'fs' }),
    { name } = await act('projects.import', { file });
  assert.equal(Object.keys(js(name, 'media.json')).length, 3);
});
test('versions: old ones go, the one to go back to stays, generated pictures keep their history', () => {
  const [n, oldest, cur, text, kept] =
    engine(`L.create('vv');const d=L.dir('vv');await Ver.begin('vv');for(let i=0;i<60;i++){fs.writeFileSync(d+'/PLAN.md','p'+i);await Ver.save('vv',{name:'n'+i});await wait()}
  let l=Ver.list('vv');fs.writeFileSync(d+'/PLAN.md','unsaved');await wait();const old=l.at(-1);await Ver.restore('vv',old.id);const k=Ver.list('vv');out(k.length);out(k.some(v=>v.id===old.id));out(k.filter(v=>v.current).length);out(fs.readFileSync(d+'/PLAN.md','utf8'));fs.writeFileSync(d+'/PLAN.md','changed');await Ver.restore('vv');out(fs.readFileSync(d+'/PLAN.md','utf8'))`);
  assert.ok(n <= 61);
  assert.equal(oldest, true);
  assert.equal(cur, 1);
  assert.match(text, /^p\d+$/);
  assert.equal(kept, text);
  const [a, b] = engine(
    `L.create('vg');const d=L.dir('vg');await Ver.begin('vg');fs.mkdirSync(d+'/assets',{recursive:true});await Ver.save('vg',{name:'a'});fs.writeFileSync(d+'/assets/g.png','x');fs.writeFileSync(d+'/generated.json',JSON.stringify([{file:'assets/g.png',kind:'image',prompt:'p',model:'m'}]));out(F.list('vg',{kind:'image'})[0].origin);fs.writeFileSync(d+'/PLAN.md','x');await Ver.restore('vg');out(F.list('vg',{kind:'image'})[0]?.origin)`,
  );
  assert.equal(a, 'generated');
  assert.equal(b, 'generated');
});
test('a voice belongs to its text, also when the script changed meanwhile or says it twice', () => {
  const [a, b] =
    engine(`L.create('st');const f=L.dir('st')+'/SCRIPT.md';fs.writeFileSync(f,'## One\\nHello there. Second thing.\\n');const T=L.timings('st'),x=new Int16Array(48000).fill(5000);fs.writeFileSync(f,'## One\\nNew start. Hello there.\\n');L.addClips('st',1,T[0],[{line:0,pcm:x,kind:'voice'}]);out(L.recordedIn('st',1,L.timings('st')[0]).map(r=>!!r));
  L.create('ds');fs.writeFileSync(L.dir('ds')+'/SCRIPT.md','## One\\nTry again. No good. Try again.\\n');L.addClips('ds',1,L.timings('ds')[0],[{line:2,pcm:x,kind:'upload'}]);out(L.recordedIn('ds',1,L.timings('ds')[0]).map(r=>!!r))`);
  assert.deepEqual(a, [false, true]);
  assert.deepEqual(b, [false, false, true]);
});
test('paid work in progress is not copied with a project', async () => {
  fs.writeFileSync(V('vo') + '/generating.json', '[{"id":"j1","spend":"q"}]');
  const { name } = await act('projects.duplicate', { project: 'vo' });
  assert.ok(!fs.existsSync(V(name) + '/generating.json'));
  fs.rmSync(V('vo') + '/generating.json');
});
test('a video with a muted voice, and no renaming while it is made', async () => {
  await good('new', 'mu', '--size', '720', '--fps', '24');
  script('mu', '## One\nHello there.\n');
  fs.writeFileSync(V('mu') + '/scenes.js', 'scene(c=>{c.add("<b>Hi</b>")});\n');
  engine(
    `const T=L.timings('mu');T.forEach((c,i)=>L.addClips('mu',i+1,c,c.lines.map((l,k)=>({line:k,kind:'upload',pcm:Int16Array.from({length:60000},(_,q)=>9000*Math.sin(q*.05)*Math.sin(q*.0004))}))));out(1)`,
  );
  await good('music', 'mu', 'calm');
  await good('edit', 'mu', '{"op":"track-set","id":"voice","muted":true}');
  const p = cli('final', 'mu');
  let r;
  for (let i = 0; i < 60 && !r; i++) {
    await new Promise(r => setTimeout(r, 100));
    if (fs.existsSync(V('mu') + '/build') && fs.readdirSync(V('mu') + '/build').some(f => /^working-/.test(f)))
      r = await cli('do', 'projects.rename', '{"project":"mu","name":"mu2"}');
  }
  const f = await p;
  assert.equal(f.code, 0, f.err);
  assert.ok(r, 'the work is marked');
  assert.notEqual(r.code, 0);
  assert.ok(fs.existsSync(V('mu') + '/output/final.mp4'));
});
test('a footage project in a new folder, and "check" without code', async () => {
  const e = { env: { VIDEOS_DIR: s.dir + '/fresh' } },
    r = await s.cli(['new', 'a1', '--footage'], e);
  assert.equal(r.code, 0, r.err);
  await good('new', 'chk');
  const c = await cli('check', 'chk');
  assert.doesNotMatch(c.err, /ReferenceError|TypeError|ENOENT/);
});
test('rules for every second week, and which one of the month', async () => {
  const p = async w => act('schedule.preview', { when: { type: 'repeat', times: ['09:30'], ...w } }),
    a = await p({ weekdays: [1], weeks: 2 }),
    d = a.next.map(t => new Date(t));
  assert.ok(d.every(x => x.getDay() === 1));
  assert.ok(d.slice(1).every((x, i) => Math.round((x - d[i]) / 864e5) === 14));
  const b = (await p({ weekdays: [1], which: [2] })).next.map(t => new Date(t));
  assert.ok(b.every(x => x.getDay() === 1 && x.getDate() > 7 && x.getDate() < 15));
  const c = (await p({ weekdays: [5], which: ['last'] })).next.map(t => new Date(t));
  assert.ok(c.every(x => new Date(+x + 7 * 864e5).getMonth() !== x.getMonth()));
  assert.match(b.length && (await p({ weekdays: [1], which: [2] })).words, /second Monday/);
  for (const w of [{ which: [2] }, { weekdays: [1], which: [5] }, { weekdays: [1], which: [1], weeks: 2 }])
    assert.notEqual(
      (await cli('do', 'schedule.preview', JSON.stringify({ when: { type: 'repeat', times: ['09:30'], ...w } }))).code,
      0,
    );
});
