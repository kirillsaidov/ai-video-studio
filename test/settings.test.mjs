import {test,after} from 'node:test';import assert from 'node:assert/strict';import fs from 'fs';import {studio,browser} from './helpers.mjs';
const s=await studio({keys:false});after(()=>s.close());
test('a key is saved from standard input, readable only by its owner, and never shown',async()=>{
  assert.match((await s.cli(['settings','key','openrouter'],{input:'router-secret-5678\n'})).out,/ends in 5678/);assert.equal(fs.statSync(s.dir+'/data/keys.json').mode&0o777,0o600);
  assert.notEqual((await s.cli(['settings','key','openrouter','sk-on-the-command-line'])).code,0);
  const all=JSON.stringify(await s.api('settings'))+(await s.cli(['settings'])).out+s.log();assert.ok(!all.includes('router-secret'));assert.match(all,/5678/);
  assert.match((await s.cli(['settings','test','openrouter'])).out,/\$7\.50 left/)});
test('a separate key is used only for its purpose',async()=>{
  await s.api('settings/key',{name:'openrouter.voice',key:'voice-only-key-9999'});await s.api('settings/test',{name:'openrouter.voice'});assert.match(s.mock.log.at(-1).key,/voice-only/);
  await s.api('settings/test',{name:'openrouter.images'}).then(r=>assert.equal(r.status,400));await s.api('settings/key',{name:'openrouter.voice',key:''});
  const bad=await s.api('settings/key',{name:'elevenlabs',key:'bad-key-123456'});assert.equal(bad.status,200);const t=await s.api('settings/test',{name:'elevenlabs'});assert.match(t.error,/not accepted/);assert.ok(!t.error.includes('bad-key'));await s.api('settings/key',{name:'elevenlabs',key:''})});
test('settings are checked, and work without a restart',async()=>{
  for(const [n,v] of [['voice.speed',9],['voice.source','x'],['pace','abc'],['nothing',1]])assert.equal((await s.api('settings',{name:n,value:v})).status,400,n);
  await s.cli(['settings','set','pace','160']);assert.equal((await s.api('settings')).settings.find(x=>x.name==='pace').value,160);
  await s.api('projects',{name:'fast'});assert.equal((await s.api('projects/fast')).wpm,160);await s.cli(['settings','set','limits.video','2.5']);await s.cli(['settings','set','limits.video','']);assert.equal((await s.api('settings')).settings.find(x=>x.name==='limits.video').value,null)});
test('only speech models with word times are offered',async()=>{assert.deepEqual((await s.api('settings/models/listen')).models.map(m=>m.id),['acme/hear'])});
test('a new video can be tied to a repository by command',async()=>{assert.equal((await s.cli(['new','about-lib','--repo','demo-lib'])).code,0);assert.equal(JSON.parse(fs.readFileSync(s.video('about-lib')+'/project.json')).repo,'demo-lib');for(const x of [['--repo','../data'],['--repo','missing'],['demo-lib']])assert.notEqual((await s.cli(['new','wrong',...x])).code,0);assert.ok(!fs.existsSync(s.video('wrong')))});
test('other websites cannot read or change settings',async()=>{
  const r=await fetch(s.url+'/api/settings',{method:'POST',headers:{origin:'http://evil.example','content-type':'application/json'},body:'{"name":"schedule.on","value":true}'});assert.equal(r.status,403);
  assert.equal((await s.api('../data/keys.json')).status,404);assert.equal((await fetch(s.url+'/videos/..%2fdata%2fkeys.json')).status,404)});
test('the Settings page',async()=>{const {p,errors,close}=await browser(s.url+'/');try{
  await p.waitForSelector('#setup:not([hidden])');await p.click('#setup a');await p.waitForSelector('#set-pace');await p.shot('settings');
  await p.fill('[id="key-elevenlabs"]','eleven-secret-1234');await p.click('[data-key=elevenlabs] button');await p.waitForFunction(()=>/2 voices/.test(document.querySelector('[data-key=elevenlabs] .note').textContent));
  await p.selectOption('[id="set-voice.source"]','elevenlabs');await p.waitForFunction(()=>document.getElementById('set-voice.voice')?.options.length>2);assert.match(await p.$eval('[id="set-voice.voice"] option:nth-child(2)',o=>o.textContent),/yours/);
  await p.selectOption('[id="set-assistant.tool"]','opencode');await p.waitForFunction(()=>document.getElementById('set-assistant.model')?.options.length>2);await p.selectOption('[id="set-assistant.model"]','acme/blind');await p.waitForFunction(()=>/Cannot see images/.test(document.getElementById('set-assistant.model').closest('.set').textContent));
  await p.fill('[id="set-limits.video"]','5');await p.press('[id="set-limits.video"]','Enter');await p.waitForTimeout(300);assert.equal((await s.api('settings')).settings.find(x=>x.name==='limits.video').value,5);await p.shot('settings2');
  assert.ok(!(await p.content()).includes('eleven-secret'));assert.deepEqual(errors,[])}finally{await close()}});
