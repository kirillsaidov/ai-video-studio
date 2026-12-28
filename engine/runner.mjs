// Videos made without a person. The assistant does the creative work; after every stage the studio itself checks the result.
// schedule.json: what to make and when. runs/<id>.json: one video being made, so it continues where it stopped.
import * as U from './users.mjs';import fs from 'fs';import path from 'path';import crypto from 'crypto';import {spawn} from 'child_process';import * as C from './config.mjs';import * as L from './lib.mjs';import * as A from './assistants.mjs';import * as Spend from './spend.mjs';import * as O from './options.mjs';import * as Speech from './speech.mjs';import {OPTIONS} from './options.mjs';import * as E from './edit.mjs';import * as F from './film.mjs';import * as V from './verify.mjs';
const FILE=()=>C.home()+'/schedule.json',RUNS=()=>C.home()+'/runs',file=id=>{if(!/^[a-z0-9-]{4,60}$/.test(id||''))throw Error('There is no such scheduled video.');return `${RUNS()}/${id}.json`},HOUR=36e5;
const locked=f=>C.locked(C.home()+'/schedule.lock',f);
export const items=()=>C.readJson(FILE(),[]);
export const load=id=>{const r=C.readJson(file(id),null);if(!r)throw Error('There is no such scheduled video.');return r};
export const runs=()=>(fs.existsSync(RUNS())?fs.readdirSync(RUNS()):[]).filter(f=>f.endsWith('.json')).map(f=>C.readJson(`${RUNS()}/${f}`,null)).filter(Boolean).sort((a,b)=>b.created-a.created);
const change=(id,f)=>locked(()=>{const r=load(id);f(r);C.saveJson(file(id),r);return r});
export const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function nextTime(w,from=Date.now()){if(w.type==='now')return from;if(w.type==='once')return Date.parse(w.at);const [h,m]=w.time.split(':').map(Number),d=new Date(from);d.setHours(h,m,0,0);while(d.getTime()<=from||w.type==='weekly'&&d.getDay()!==w.day)d.setDate(d.getDate()+1);return d.getTime()}
export const HELP=`{"title":"D ranges in five minutes","brief":"What it should be about, for whom, how long, what to include","kind":"script"}
  kind: script (drawn scenes and narration) or footage; format: wide, tall, both (footage)
  repo: a repository it is about; footage: ["folder or file in the footage folder"]
  when: {"type":"now"}, {"type":"once","at":"2027-01-05T09:00"}, {"type":"daily","time":"09:00"}, {"type":"weekly","day":1,"time":"09:00"} (0 = Sunday)
  assistant: claude or opencode; voice: own, elevenlabs, openrouter, none (footage only)
  Everything else that describes a video goes in "options": ${OPTIONS.filter(o=>!['voice','format','repo'].includes(o.name)).map(o=>o.name).join(', ')}, for example {"style":"stickman","size":1080}
  Music and other wishes belong in the brief.`;
const KNOWN=['title','brief','kind','format','repo','footage','when','assistant','voice','options','id','created','next','extra'];
function clean(x){ // what describes the video may stand beside the rest; anything unknown is an error instead of being lost
  const own=OPTIONS.map(o=>o.name),odd=Object.keys(x).filter(k=>!KNOWN.includes(k)&&!own.includes(k));if(odd.length)throw Error(`An order has no "${odd[0]}". ${odd[0]==='music'?'Wishes about music belong in the brief.':`Possible: ${KNOWN.slice(0,10).join(', ')}, and in options: ${own.join(', ')}.`}`);
  const beside=Object.fromEntries(own.filter(k=>!KNOWN.includes(k)&&x[k]!==undefined).map(k=>[k,x[k]]));if(Object.keys(beside).length)x={...x,options:{...beside,...x.options}};
const s=(v,n,max)=>{v=String(v??'').trim();if(!v)throw Error(`Give it a ${n}.`);if(v.length>max)throw Error(`The ${n} is too long.`);return v},one=(v,list,n)=>{if(v===undefined||v===null||v==='')return undefined;if(!list.includes(v))throw Error(`${n} must be one of: ${list.join(', ')}.`);return v};
  const o={title:s(x.title,'title',100),brief:s(x.brief,'description',8000),kind:one(x.kind,['script','footage'],'kind')||'script',format:one(x.format,['wide','tall','both'],'format')||'wide',assistant:one(x.assistant,Object.keys(A.ASSISTANTS),'assistant'),voice:one(x.voice??x.options?.voice,['own','elevenlabs','openrouter','none'],'voice')};
  const {voice:_,format:f2,repo:r2,...more}=x.options||{};if(f2&&!x.format)o.format=one(f2,['wide','tall','both'],'format');if(r2&&!x.repo)x={...x,repo:r2};o.options=O.checkAll(more,o.kind);
  if(o.voice==='none'&&o.kind==='script')throw Error('A video with a script needs a voice.');
  if(x.repo){if(!L.repos().includes(x.repo))throw Error('There is no such repository.');o.repo=x.repo}
  if(o.kind==='footage'){o.footage=[x.footage||[]].flat().map(f=>String(f).trim()).filter(Boolean);if(!o.footage.length)throw Error('Say which footage to use.');const base=L.footage()&&fs.existsSync(L.footage())&&fs.realpathSync(L.footage());if(!base)throw Error('Set FOOTAGE_DIR in .env to your footage folder first.');for(const f of o.footage){let r;try{r=fs.realpathSync(path.resolve(base,f))}catch{throw Error(`"${f}" was not found in the footage folder.`)}if(r!==base&&!r.startsWith(base+path.sep))throw Error(`"${f}" is outside the footage folder.`)}}
  const w=x.when||{type:'now'};one(w.type,['now','once','daily','weekly'],'when.type');o.when={type:w.type};if(w.type==='once'){if(!Number.isFinite(Date.parse(w.at)))throw Error('Give the date and time, like 2027-01-05T09:00.');o.when.at=w.at}if(['daily','weekly'].includes(w.type)){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.time||''))throw Error('Give the time like 09:00.');o.when.time=w.time}if(w.type==='weekly'){if(!(Number.isInteger(w.day)&&w.day>=0&&w.day<=6))throw Error('Give the day as a number, 0 is Sunday.');o.when.day=w.day}return o}
export const add=x=>{const o=clean(x);return locked(()=>{const all=items(),it={id:crypto.randomUUID().slice(0,8),...o,created:Date.now(),next:nextTime(o.when)};C.saveJson(FILE(),[...all,it]);return it})};
// Change an order that is planned. What is not given stays.
export const edit=(id,x)=>{const old=items().find(i=>i.id===id);if(!old)throw Error('There is no such entry.');const y={...old,...x},more={...old.options,...x.options};
  // Voice, shape and repository stand beside the other options in an order. An empty value takes a choice back.
  for(const k of ['voice','format','repo']){if(x.options&&k in x.options&&x[k]===undefined)y[k]=x.options[k];delete more[k]}if(y.voice!==old.voice)for(const k of ['voice.model','voice.voice'])if(!x.options?.[k])delete more[k];
  y.options=Object.fromEntries(Object.entries(more).filter(([,v])=>v!==''&&v!==null));const o=clean(y);return locked(()=>{const all=items(),i=all.findIndex(i=>i.id===id);if(i<0)throw Error('There is no such entry.');all[i]={id,...o,created:old.created,next:x.when||!old.next?nextTime(o.when):old.next};C.saveJson(FILE(),all);return all[i]})};
export const remove=id=>locked(()=>{const all=items();if(!all.some(i=>i.id===id))throw Error('There is no such entry.');C.saveJson(FILE(),all.filter(i=>i.id!==id))});
export const runNow=id=>locked(()=>{const all=items(),i=all.find(i=>i.id===id);if(!i)throw Error('There is no such entry.');i.next=Date.now();if(i.when.type!=='now')i.extra=true;C.saveJson(FILE(),all)});
// Entries whose time has come become runs. One that was missed while the studio was closed starts once.
export const due=()=>{if(!items().some(i=>i.next&&i.next<=Date.now()))return;return locked(()=>{const all=items();fs.mkdirSync(RUNS(),{recursive:true});for(const i of all)if(i.next&&i.next<=Date.now()){const id=`${i.id}-${Date.now().toString(36)}`;C.saveJson(file(id),{id,item:i.id,...Object.fromEntries(['title','brief','kind','format','assistant','voice','options','repo','footage'].filter(k=>i[k]!==undefined).map(k=>[k,i[k]])),repeats:['daily','weekly'].includes(i.when.type),state:'queued',created:Date.now(),stage:0,tries:0,active:0,log:[]});i.next=['daily','weekly'].includes(i.when.type)?nextTime(i.when):null;delete i.extra}C.saveJson(FILE(),all)})};
export const answer=(id,text)=>change(id,r=>{if(r.state!=='waiting')throw Error('This video is not waiting for an answer.');text=String(text||'').trim();if(r.question?.need==='limit'){const x=+text.replace(/^\$/,'').replace(',','.');if(text){if(!(x>=0&&x<=10000))throw Error('Give the new limit as an amount in US dollars.');if(C.user())throw Error('Only an admin can change the limit. Leave this empty to try again.');C.set('limits.amount',x)}}else if(r.question?.need!=='recordings'&&!text)throw Error('Write an answer.');r.answers=[...(r.answers||[]),{question:r.question.text,answer:text||'Done.'}];r.told=false;delete r.question;r.tries=0;r.state='queued';if(r.active>=C.get('schedule.hours')*HOUR)r.active=0});
export const resume=id=>change(id,r=>{if(!['stopped','failed'].includes(r.state))throw Error('This video is not stopped.');r.state='queued';r.tries=0;delete r.error});
export const forget=id=>locked(()=>{const r=load(id);if(r.state==='running')throw Error('Stop it first.');fs.rmSync(file(id))});
export const markStopped=id=>change(id,r=>{if(['queued','running','waiting'].includes(r.state)){r.state='stopped';delete r.question}});
const alive=pid=>{try{process.kill(pid,0);return true}catch{return false}};
// Runs that were cut off when the studio or the computer stopped go on
export function recover(){for(const r of runs())if(r.state==='running'&&!(r.pid&&alive(r.pid)))locked(()=>{const x=load(r.id);x.state='queued';C.saveJson(file(r.id),x)})}
// The assistant asks its question with `ask`; the run stops after the current step and waits for the user
export const ask=(id,text)=>change(id,r=>{text=String(text||'').trim();if(text.length<5)throw Error('Write the question.');r.question={text:text.slice(0,3000),at:Date.now()}});

// ---- stages. work: what the assistant is told. check: problems found by the studio. do: work of the studio alone.
const template=f=>{try{return fs.readFileSync(`${C.ROOT}/template/${f}`,'utf8').trim()}catch{return ''}},text=(n,f)=>{try{return fs.readFileSync(`${L.dir(n)}/${f}`,'utf8').trim()}catch{return ''}};
const own=(n,f,min)=>{const t=text(n,f);return t.length<min||t===template(f)?[`${f} is not written yet.`]:[]};
const command=(r,...a)=>new Promise(done=>{let o='';const c=spawn(process.execPath,[C.ROOT+'/video.mjs',...a],{env:{...process.env,STUDIO_USER:C.user(),...runEnv(r),STUDIO:''},stdio:['ignore','pipe','pipe']});c.stdout.on('data',d=>o=(o+d).slice(-6000));c.stderr.on('data',d=>o=(o+d).slice(-6000));c.on('close',k=>done({ok:!k,out:o.trim()}))});
const ran=async(r,...a)=>{const x=await command(r,...a);return x.ok?[]:[`"${a[0]}" reports:\n${x.out}`]};
const quiet=n=>L.timings(n).flatMap((s,i)=>L.recordedIn(n,i+1,s)).filter(x=>!x).length,unspoken=n=>E.load(n).over.filter(o=>o.type==='voice'&&!o.file).length;
const pictures=async r=>{const n=r.project,bad=await ran(r,'review',n);if(U.may('code')&&fs.existsSync(L.dir(n)+'/code/check.json'))bad.push(...await ran(r,'check',n));return bad};
const film=r=>{const l=F.problems(r.project).filter(p=>!/no voice yet/.test(p));if(voiceOf(r)==='none'&&E.load(r.project).over.some(o=>o.type==='voice'))l.push('This video has no voice-over, so remove the voice-overs.');return l};
const voiceOf=r=>r.voice||'own';
const voiceStage={name:'Voice',async do(r){const n=r.project,footage=r.kind==='footage',left=()=>footage?unspoken(n):quiet(n);if(!left())return;
  if(voiceOf(r)==='own')return {question:{need:'recordings',text:`Everything is ready for your voice: ${left()} ${footage?'voice-over':'sentence'}${left()===1?'':'s'} to record. Open the video, record or upload them, then continue.`}};
  const p=voiceOf(r);if(p==='none')return;if(!L.settings(n).voice?.voice&&!(p==='openrouter'&&L.settings(n).voice?.model)){const v=await Speech.choose(p).catch(e=>null);if(!v)return {question:{text:`No voice could be chosen for ${p==='openrouter'?'OpenRouter':'ElevenLabs'}. Add its key in Settings, or choose a voice in the project's settings, then continue.`}};L.setSettings(n,{voice:{...L.settings(n).voice,provider:p,...v}});note(r,`Voice: ${v.name}`)}
  const x=await command(r,'speak',n);if(!x.ok)return {question:{text:`The voice could not be generated. ${x.out}`}}}};
const publishStage={name:'Title, text and thumbnail',work:r=>`Prepare the video for YouTube with the publish-video skill: publish.json and thumbnail.js. ${r.kind==='footage'?'For the thumbnail, use a good frame from the timeline: save it with "frames <video> <second> keep" and draw it large in thumbnail.js.':''} Make the thumbnail and look at it.`,check:async r=>[...await ran(r,'thumbnail',r.project),...V.publishProblems(r.project)]};
const musicStage={name:'Music',skip:r=>!!L.settings(r.project).music?.file,work:r=>`Decide about background music. Follow what the user asked for; if they said nothing, choose what fits the video, or none if it would disturb. "music ${r.project} <ambient|lofi|calm|energetic>" makes a free track; "compose" costs money, so use it only when the user asked for special music. Set its level under the voice with "project ${r.project} music.level=-16" if needed. If you decide against music, say why in one sentence.`,check:()=>[]};
const finalStage={name:'Final video',work:r=>`The studio made the video, but its check found problems. Correct their cause, without starting over.`,first:true,check:async r=>{const n=r.project,x=await command(r,'final',n);if(!x.ok)return [`The video could not be made:\n${x.out}`];return [...await V.verify(n),...V.publishProblems(n)]}};
const STAGES={script:[
  {name:'Plan',work:()=>'Research the subject and write PLAN.md with the plan-video skill: the idea, who it is for, the scenes, and every fact with where you checked it. Do not write the script yet.',check:r=>own(r.project,'PLAN.md',400)},
  {name:'Script',work:()=>'Write SCRIPT.md with the plan-video skill, from PLAN.md. Then read it once more as a critical viewer and improve it. Set project.json "wpm" only if the pace has to differ.',check:r=>{const b=own(r.project,'SCRIPT.md',300);if(b.length)return b;const T=L.timings(r.project),t=T.reduce((a,s)=>a+s.duration,0);if(!T.length)b.push('SCRIPT.md has no scenes. Every scene starts with a line like "## 1. Opening".');if(T.some(s=>!s.lines.length))b.push('A scene in SCRIPT.md has no sentences.');if(t<20)b.push(`The script is only ${Math.round(t)} seconds long.`);return b}},
  {name:'Pictures',work:()=>'Build the pictures for every scene in scenes.js with the build-scenes skill. Then use the review-video skill: run review, look at stills of every scene, and fix what you find.',check:pictures},
  publishStage,voiceStage,{name:'Pictures with the voice',work:()=>'With the finished voice the timing changed and the check found problems. Correct them in scenes.js.',first:true,check:pictures},musicStage,finalStage],
 footage:[
  {name:'Footage',async do(r){for(const f of r.footage){const x=await command(r,'media',r.project,'add',path.resolve(L.footage(),f));if(!x.ok)throw Error(x.out)}if(C.get('listen.provider')!=='off'){const x=await command(r,'transcribe',r.project);if(!x.ok&&!/already has/.test(x.out))note(r,'No transcript: '+x.out)}}},
  {name:'Plan',work:()=>'Look at all the footage with the edit-footage skill, and write PLAN.md: the story, the best moments with their media names and times, and what to leave out. Do not edit yet.',check:r=>own(r.project,'PLAN.md',400)},
  {name:'Edit',work:r=>`Make the video on the timeline with the edit-footage skill, from PLAN.md. ${{none:'It has no voice-over: titles, pictures and the original sound tell the story.',own:'Voice-over is recorded by the user later. Use it only where it helps, and leave it without a voice.'}[voiceOf(r)]||'Add voice-over where it helps the story. The studio generates the voice later.'} Look at frames from the whole timeline and improve it until you would publish it.`,check:film},
  publishStage,voiceStage,{name:'Edit with the voice',work:()=>'With the finished voice the check found problems on the timeline. Correct them.',first:true,check:film},musicStage,finalStage]};
export const stagesOf=kind=>STAGES[kind].map(s=>s.name);
const runEnv=r=>({STUDIO_RUN:'1',STUDIO_RUN_ID:r.id,STUDIO_PROJECT:r.project});
const note=(r,t)=>{r.log.push({at:Date.now(),text:C.hide(String(t)).slice(0,600)});r.log=r.log.slice(-300)};
const nameFor=r=>{const b=(r.title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'video').slice(0,40).replace(/-$/,''),d=new Date(),stem=r.repeats?`${b}-${d.getFullYear()}-${L.pad(d.getMonth()+1)}-${L.pad(d.getDate())}`:b;let n=stem,k=2;while(fs.existsSync(L.dir(n)))n=`${stem}-${k++}`;return n};
function brief(r){const before=r.repeats?runs().filter(x=>x.item===r.item&&x.id!==r.id&&x.project).map(x=>{const t=C.readJson(L.dir(x.project)+'/publish.json',{}).title;return `- ${t||x.project}`}).slice(0,60):[];
  return `You are making a finished video without a person watching. Follow the make-video skill.\n\nTITLE OF THE ORDER\n${r.title}\n\nWHAT THE USER WANTS\n${r.brief}\n${before.length?`\nAlready made from this order, so choose something new:\n${before.join('\n')}\n`:''}`}
// Makes one video, stage after stage. Runs in a process of its own: node video.mjs work <run>
export async function make(id){
  if(!C.get('schedule.on'))throw Error('Scheduled videos are not allowed in Settings.');let r=await change(id,r=>{if(r.state==='running'&&r.pid!==process.pid&&r.pid&&alive(r.pid))throw Error('This video is already being made.');r.state='running';r.pid=process.pid});
  const stop=new AbortController();let ending=false;process.on('SIGTERM',()=>{ending=true;stop.abort();setTimeout(()=>process.exit(143),3000)});
  // `ask` writes into the same file from another process, so its question is taken over before saving
  const keep=()=>locked(()=>{if(ending)return;const now=C.readJson(file(id),{});if(now.state==='stopped'){r.state='stopped';return}if(now.question&&!r.question)r.question=now.question;C.saveJson(file(id),r)});
  const t0=Date.now(),was=r.active,tick=setInterval(()=>{r.active=was+Date.now()-t0;keep()},5000),end=async(state,more={})=>{clearInterval(tick);r.active=was+Date.now()-t0;Object.assign(r,more,{state});delete r.pid;note(r,{done:'Finished.',waiting:'Waiting for you.',failed:'Stopped: '+(more.error||'')}[state]);await keep()};
  const timeUp=()=>was+Date.now()-t0>C.get('schedule.hours')*HOUR,needs=(text,need)=>end('waiting',{question:{text,at:Date.now(),...(need?{need}:{})}});
  try{
    if(!r.project){r.project=nameFor(r);L.create(r.project,r.repo,{footage:r.kind==='footage',format:r.format});O.write(r.project,{...r.options,...(r.voice&&r.voice!=='none'?{voice:r.voice}:{})});note(r,'Created the project '+r.project);await keep()}
    process.env.STUDIO_RUN='1';process.env.STUDIO_PROJECT=r.project;const S=STAGES[r.kind],n=r.project,tool=r.assistant||C.get('assistant.tool'),max=C.get('schedule.attempts');
    while(r.stage<S.length){const s=S[r.stage];if(r.state==='stopped')return clearInterval(tick);if(timeUp())return await needs(`The time limit of ${C.get('schedule.hours')} hours was reached during "${s.name}". Answer to continue with the same time again.`);
      if(s.skip?.(r)){r.stage++;await keep();continue}
      if(s.do){note(r,s.name);await keep();const x=await s.do(r);if(stop.signal.aborted)return;if(x?.question)return await needs(x.question.text,x.question.need)}
      else{let bad=s.first?await s.check(r):null;if(stop.signal.aborted)return;
        while(bad===null||bad.length){
          if(r.tries>=max){r.tries=0;return await needs(`"${s.name}" still has problems after ${max} attempts:\n${bad?bad.join('\n').slice(0,1500):'The work was not finished.'}\nHow should it continue?`)}
          r.tries++;note(r,`${s.name}${r.tries>1?`, attempt ${r.tries}`:''}`);await keep();const said=!r.told&&r.answers?.length?`\nYou asked: ${r.answers.at(-1).question}\nThe user answered: ${r.answers.at(-1).answer}\n`:'';r.told=true;
          const prompt=`${r.session?'':brief(r)+'\n'}THIS STEP: ${s.name}\n${s.work(r)}\n${said}${bad?`\nThe studio checked your work and found:\n${bad.join('\n').slice(0,5000)}\n`:''}\nDo only this step, completely. If you cannot go on without the user, run: node ${C.ROOT}/video.mjs ask ${n} "<one clear question>" and stop.`;
          const x=await assist(r,tool,prompt,stop.signal,C.get('schedule.hours')*60-(was+Date.now()-t0)/6e4);if(stop.signal.aborted)return;
          await keep();if(r.state==='stopped')return clearInterval(tick);if(r.question)return await needs(r.question.text);if(x.limit)return await needs(`${x.error} Give a new limit in US dollars to continue.`,'limit');if(x.error&&x.login)return await needs(x.error);
          if(x.error){note(r,x.error);if(/took too long/.test(x.error))continue}bad=await s.check(r);if(stop.signal.aborted)return;if(x.error&&bad.length)bad.unshift('The last attempt stopped early: '+x.error);if(bad.length)note(r,'Found: '+bad.join(' '))}}
      r.stage++;r.tries=0;await keep()}
    await end('done',{finished:Date.now()})}
  catch(e){if(!stop.signal.aborted)await end('failed',{error:C.hide(e.message)})}}
async function assist(r,tool,prompt,signal,minutes){const n=r.project,paid=tool!=='claude'||!!C.key('anthropic'),own=!!C.user()&&C.ownKey(tool==='claude'?'anthropic':'openrouter','assistant'),b=paid?await Spend.begin(n,own):{usd:null},id=b.id;
  if(b.error)return {error:b.error,limit:true};
  const x=await A.work(n,tool,{prompt,session:r.session,usd:b.usd,web:C.get('schedule.web'),env:runEnv(r),signal,minutes:Math.max(1,minutes),onEvent:e=>{if(e.text)note(r,e.text);else if(e.tool)note(r,e.tool==='refused'?'Refused: '+e.fault:`${e.tool} ${JSON.stringify(e.input||{}).slice(0,200)}${e.fault?' (refused)':''}`)},onCost:c=>{if(!id)return false;Spend.settle(id,c);return Spend.over(id,c,own)}});
  if(id)await Spend.settle(id,x.cost||0,{hold:0});r.session=x.session||r.session;if(/log ?in|authenticat|api key/i.test(x.error||''))x.login=true;return x}
