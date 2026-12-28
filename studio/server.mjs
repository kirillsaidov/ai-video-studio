// The studio: a local web app to record narration and make videos. Start it with `npm start`.
import http from 'http';import fs from 'fs';import path from 'path';import os from 'os';import {spawn} from 'child_process';import {WebSocketServer} from 'ws';
import zlib from 'zlib';import crypto from 'crypto';import * as L from '../engine/lib.mjs';import * as Speech from '../engine/speech.mjs';
import * as C from '../engine/config.mjs';import * as K from '../engine/components.mjs';import * as A from '../engine/assistants.mjs';import * as Spend from '../engine/spend.mjs';import * as S from '../engine/services.mjs';
import * as E from '../engine/edit.mjs';import * as M from '../engine/media.mjs';import * as F from '../engine/film.mjs';import * as H from '../engine/listen.mjs';import {layout} from '../engine/layout.mjs';import * as G from '../engine/generate.mjs';import * as R from '../engine/runner.mjs';
const PORT=+process.env.PORT||4600,HOST=process.env.HOST||'127.0.0.1',ROOT=L.ROOT;
const TYPES={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',woff2:'font/woff2',mp4:'video/mp4',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',flac:'audio/flac',opus:'audio/ogg',zip:'application/zip',srt:'text/plain; charset=utf-8',txt:'text/plain; charset=utf-8',md:'text/plain; charset=utf-8'};
// Only pages served from this computer may use the app: it can run commands, so other websites must not reach it.
const LOCAL=new Set(['localhost','127.0.0.1','[::1]']);
const hostOk=r=>{try{return LOCAL.has(new URL('http://'+r.headers.host).hostname)}catch{return false}};
const originOk=r=>{const o=r.headers.origin;if(!o)return false;try{return new URL(o).host===r.headers.host}catch{return false}};
const send=(res,code,x)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(x))};
const body=(req,max)=>new Promise((ok,no)=>{const b=[];let n=0;req.on('data',d=>{n+=d.length;if(n>max){no(Error('Too large.'));req.destroy()}else b.push(d)});req.on('end',()=>ok(Buffer.concat(b)));req.on('error',no)});
const MOUNTS={'/engine/':ROOT+'/engine','/videos/':L.VIDEOS,'/node_modules/@fontsource/':ROOT+'/node_modules/@fontsource','/node_modules/@fontsource-variable/':ROOT+'/node_modules/@fontsource-variable','/node_modules/@xterm/':ROOT+'/node_modules/@xterm','/studio/':ROOT+'/studio/public'};
function file(req,res,url){
  const m=Object.keys(MOUNTS).find(m=>url.startsWith(m)),f=url==='/'?ROOT+'/studio/public/index.html':m&&path.join(MOUNTS[m],url.slice(m.length));
  let real,st;try{real=fs.realpathSync(f);st=fs.statSync(real)}catch{return send(res,404,{error:'Not found.'})}
  if(url!=='/'&&!real.startsWith(fs.realpathSync(MOUNTS[m])+path.sep)||!st.isFile())return send(res,404,{error:'Not found.'});
  const h={'content-type':TYPES[path.extname(real).slice(1).toLowerCase()]||'application/octet-stream','cache-control':'no-cache','accept-ranges':'bytes','x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN'};
  const r=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');let a=0,b=st.size-1;
  if(r&&(r[1]||r[2])){if(r[1]){a=+r[1];if(r[2])b=Math.min(b,+r[2])}else a=Math.max(0,st.size-r[2]);if(a>b){res.writeHead(416,{'content-range':`bytes */${st.size}`});return res.end()}h['content-range']=`bytes ${a}-${b}/${st.size}`}
  h['content-length']=Math.max(0,b-a+1);res.writeHead(h['content-range']?206:200,h);if(req.method==='HEAD'||!st.size)return res.end();
  fs.createReadStream(real,{start:a,end:b}).on('error',()=>res.destroy()).pipe(res)}

// ---- one job at a time; project '' = the studio itself
let job=null;
const jobView=()=>job&&{id:job.id,project:job.project,cmd:job.cmd,state:job.state,p:job.p,text:job.text,error:job.error};
function start(project,cmd,args=[]){
  if(job?.state==='running')throw Error(`Wait for the current work to finish: ${job.project||'studio'}, ${job.text.toLowerCase()}.`);
  const j=job={id:crypto.randomUUID(),project,cmd,state:'running',p:0,text:'Starting',log:''};
  const c=j.child=spawn(process.execPath,[ROOT+'/video.mjs',cmd,...(project?[project]:[]),...args],{cwd:ROOT,env:{...process.env,STUDIO:'1'},detached:true});
  let buf='';c.stdout.on('data',d=>{buf+=d;const x=buf.split('\n');buf=x.pop();for(const l of x){const m=/^@([\d.]+) (.*)/.exec(l);if(m){j.p=+m[1];j.text=m[2]}}});
  c.stderr.on('data',d=>j.log=(j.log+d).slice(-4000));
  c.on('error',e=>{j.state='failed';j.error=e.message});
  c.on('close',k=>{if(j.state==='running'){j.state=k?'failed':'done';if(k)j.error=j.log.trim().split('\n').slice(-3).join('\n')||'It stopped unexpectedly.'}})}
const stopJob=()=>{if(job?.state==='running'){job.state='stopped';try{process.kill(-job.child.pid)}catch{}}};

const mtime=f=>fs.statSync(f,{throwIfNoEntry:false})?.mtimeMs||0;
const look=n=>[`${L.dir(n)}/scenes.js`,...['engine.js','parts.js','style.css','page.html'].map(f=>`${ROOT}/engine/${f}`)].map(mtime).join('-');
const film=n=>L.kind(n)==='footage';
// Pictures and clips in assets/, with a note on what was generated
const assets=n=>{const g=new Map(G.made(n).map(x=>[x.file,x])),d=L.dir(n)+'/assets';return {assets:(fs.existsSync(d)?fs.readdirSync(d,{recursive:true}).map(String):[]).filter(f=>M.TYPES.image.test(f)||M.TYPES.video.test(f)||/\.svg$/i.test(f)).sort().map(f=>({file:'assets/'+f,at:mtime(`${d}/${f}`),clip:M.TYPES.video.test(f),generated:g.get('assets/'+f)?.prompt})),generated:G.used(n).length,waiting:G.open(n).length}};
const version=n=>film(n)?['edit.json','media.json','project.json','thumbnail.js'].map(f=>mtime(`${L.dir(n)}/${f}`)).join('-'):[look(n),mtime(L.dir(n)+'/SCRIPT.md'),mtime(L.dir(n)+'/project.json'),L.audioStamp(n)].join('-');
const OUT=['final.mp4','final-tall.mp4','captions.srt','chapters.txt','thumbnail.png'];
const publish=n=>{let x={};try{x=JSON.parse(fs.readFileSync(L.dir(n)+'/publish.json'))}catch{}return {title:String(x.title||''),description:String(x.description||''),tags:Array.isArray(x.tags)?x.tags.map(String):[]}};
const chapters=T=>{let t=0;return T.map(s=>{const l=`${L.mmss(t)} ${s.title.replace(/^\d+\.\s*/,'')}`;t+=Math.round(s.duration*L.FPS)/L.FPS;return l}).join('\n')};
function project(n){if(film(n)){const e=E.load(n);return {name:n,kind:'footage',...L.settings(n),version:version(n),look:'',path:L.dir(n),duration:layout(e).duration,clips:e.clips.length,scenes:[],output:OUT.filter(f=>fs.existsSync(`${L.dir(n)}/output/${f}`)),finalAt:mtime(L.dir(n)+'/output/final.mp4'),thumbAt:mtime(L.dir(n)+'/output/thumbnail.png'),hasThumb:fs.existsSync(L.dir(n)+'/thumbnail.js'),publish:publish(n),chapters:F.chapters(e).trim(),...assets(n),speech:Speech.providers(),assistant:A.current().label}}
  const T=L.timings(n),out=OUT.filter(f=>fs.existsSync(`${L.dir(n)}/output/${f}`));
  const scenes=T.map((s,i)=>{const r=L.recordedIn(n,i+1,s);return {...s,recorded:r.map(r=>r?r.kind:null),pauses:r.map(r=>r?.pause||0),canUndo:L.canUndo(n,i+1)}});
  return {name:n,...L.settings(n),version:version(n),look:look(n),path:L.dir(n),duration:T.reduce((a,s)=>a+s.duration,0),scenes,output:out,finalAt:mtime(L.dir(n)+'/output/final.mp4'),thumbAt:mtime(L.dir(n)+'/output/thumbnail.png'),hasThumb:fs.existsSync(L.dir(n)+'/thumbnail.js'),publish:publish(n),chapters:chapters(T),...assets(n),speech:Speech.providers(),assistant:A.current().label}}
// ---- downloads
function crcOf(f){let c=0;const h=fs.openSync(f),b=Buffer.alloc(1<<20);let k;while(k=fs.readSync(h,b,0,b.length,null))c=zlib.crc32(b.subarray(0,k),c);fs.closeSync(h);return c}
async function zip(res,name,files){ // [{name, file | data}], stored without compression: video and audio do not shrink
  const now=new Date(),time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1,date=(now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate(),all=files.map(f=>({n:Buffer.from(f.name),f,size:f.data?f.data.length:fs.statSync(f.file).size,crc:f.data?zlib.crc32(f.data):crcOf(f.file)}));
  if(all.reduce((a,x)=>a+x.size+200,0)>4e9)throw Error('This is too large for one download. Copy the folder instead.');
  const head=(x,sig)=>{const b=Buffer.alloc(sig?46:30);let o=0;b.writeUInt32LE(sig?0x02014b50:0x04034b50,o);o+=4;if(sig){b.writeUInt16LE(20,o);o+=2}for(const v of [20,0x800,0,time,date]){b.writeUInt16LE(v,o);o+=2}for(const v of [x.crc,x.size,x.size]){b.writeUInt32LE(v,o);o+=4}b.writeUInt16LE(x.n.length,o);if(sig)b.writeUInt32LE(x.at,42);return b};
  res.writeHead(200,{'content-type':'application/zip','content-disposition':`attachment; filename="${name}"`,'cache-control':'no-store'});
  let at=0;const put=b=>{at+=b.length;return res.write(b)||new Promise((ok,no)=>{const gone=()=>no(Error('Canceled.'));res.once('close',gone);res.once('drain',()=>{res.off('close',gone);ok()})})};
  for(const x of all){x.at=at;await put(head(x));await put(x.n);if(x.f.data)await put(x.f.data);else for await(const c of fs.createReadStream(x.f.file))await put(c)}
  const dir=at;for(const x of all){await put(head(x,true));await put(x.n)}const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(all.length,8);e.writeUInt16LE(all.length,10);e.writeUInt32LE(at-dir,12);e.writeUInt32LE(dir,16);res.end(e)}
function bundle(n,what){const D=L.dir(n);
  if(what==='project'){const skip=/^(build|output\/clean\.mp4|output\/guide\.mp4)(\/|$)|(^|\/)(\.dub|node_modules|\.git)(\/|$)/;return fs.readdirSync(D,{recursive:true}).map(String).filter(f=>!skip.test(f)&&fs.lstatSync(`${D}/${f}`).isFile()).sort().map(f=>({name:`${n}/${f}`,file:`${D}/${f}`}))}
  if(!fs.existsSync(D+'/output/final.mp4'))throw Error('Make the video first.');
  const p=publish(n),text=`TITLE\n${p.title}\n\nDESCRIPTION\n${p.description}\n\n${film(n)?F.chapters(E.load(n)).trim():chapters(L.timings(n))}\n\nTAGS\n${p.tags.join(', ')}\n${G.used(n).length?'\nThis video contains generated pictures or clips. If they look real, answer "Yes" under "Altered content" when you upload.\n':''}`;
  return [...OUT.filter(f=>fs.existsSync(`${D}/output/${f}`)).map(f=>({name:f==='final.mp4'?n+'.mp4':f==='final-tall.mp4'?n+'-vertical.mp4':f,file:`${D}/output/${f}`})),{name:'youtube.txt',data:Buffer.from(text)},...(film(n)?[]:[{name:'script.md',file:D+'/SCRIPT.md'}])]}
// Everything the timeline page shows
const filmView=n=>{const e=E.load(n),m=E.media(n);return {edit:e,media:Object.fromEntries(Object.entries(m).map(([k,x])=>[k,{...x,ready:fs.existsSync(M.home(n,k)+'/ready.json'),words:!!M.transcript(n,k)}])),...E.canUndo(n),problems:F.problems(n),footage:!!L.FOOTAGE&&fs.existsSync(L.FOOTAGE),listen:C.get('listen.provider'),project:project(n)}};
// Large files go straight to disk
const save=(req,f)=>new Promise((ok,no)=>{const w=fs.createWriteStream(f+'.part'),bad=e=>{w.destroy();fs.rmSync(f+'.part',{force:true});no(e)};req.on('aborted',()=>bad(Error('The upload was interrupted.')));req.on('error',bad);w.on('error',bad);w.on('finish',()=>{fs.renameSync(f+'.part',f);ok()});req.pipe(w)});
async function received(req,n){ // an uploaded audio file, as samples
  const d=L.dir(n)+'/build/upload',f=`${d}/in-${crypto.randomUUID()}`;fs.mkdirSync(d,{recursive:true});fs.writeFileSync(f,await body(req,1e9));try{const x=await L.decode(f);if(x.length<L.RATE*.1)throw Error('There is no sound in this file.');return x}finally{fs.rmSync(f,{force:true})}}
const partsOf=(T,scene)=>T.flatMap((s,i)=>scene&&scene!==i+1?[]:s.lines.map((l,k)=>({scene:i+1,line:k,text:l.text})));

async function api(req,res,url){
  const p=url.slice(5).split('/').map(decodeURIComponent),q=async()=>JSON.parse((await body(req,1e5)).toString()||'{}'),GET=req.method==='GET',POST=req.method==='POST';
  if(p[0]==='job'){if(GET)return send(res,200,jobView());if(req.method==='DELETE'){stopJob();return send(res,200,jobView())}}
  if(p[0]==='settings'){
    const view=()=>({groups:C.GROUPS,settings:C.all(),keys:C.keys(),components:K.list(),spending:Spend.status(''),data:C.DATA});
    if(!p[1]&&GET)return send(res,200,view());
    if(!p[1]&&POST){const {name,value}=await q();C.set(name,value);return send(res,200,view())}
    if(p[1]==='key'&&POST){const {name,key}=await q();C.setKey(name,key);return send(res,200,view())}
    if(p[1]==='test'&&POST)return send(res,200,{text:await S.testKey((await q()).name)});
    if(p[1]==='models'&&GET)return send(res,200,{models:await S.models(p[2])});
    if(p[1]==='voices'&&GET)return send(res,200,{voices:await S.elevenVoices()});
    if(p[1]==='components'&&POST){const {name,action}=await q();if(!K.LIST.some(c=>c.name===name))throw Error('There is no such component.');if(action==='remove'){if(job?.state==='running')throw Error('Wait for the current work to finish.');K.remove(name);return send(res,200,view())}start('','components',['add',name]);return send(res,200,view())}}
  if(p[0]==='schedule'){const view=()=>({on:C.get('schedule.on'),docker:!!process.env.STUDIO_DOCKER,items:R.items().filter(i=>i.next),runs:R.runs().map(r=>({...r,log:r.log.slice(-60),stages:R.stagesOf(r.kind),session:undefined,spent:r.project?Spend.totals(r.project).video:0,exists:!!r.project&&L.exists(r.project)})),days:R.DAYS,repos:L.repos(),footage:!!L.FOOTAGE&&fs.existsSync(L.FOOTAGE),defaults:{voice:C.get('voice.source'),music:C.get('music.style'),assistant:C.get('assistant.tool'),limit:C.get('limits.video')},ready:A.ASSISTANTS[C.get('assistant.tool')].ready()});
    if(GET&&!p[1])return send(res,200,view());if(POST){const x=await q();if(p[1]==='add')await R.add(x);else if(p[1]==='run')await R.runNow(x.id);else if(p[1]==='remove')await R.remove(x.id);else if(p[1]==='answer')await R.answer(x.id,x.text);else if(p[1]==='continue')await R.resume(x.id);else if(p[1]==='forget')await R.forget(x.id);else if(p[1]==='stop'){await R.markStopped(x.id);halt(x.id)}else return send(res,404,{error:'Not found.'});beat();return send(res,200,view())}}
  if(p[0]==='footage'&&GET)return send(res,200,M.browse(new URL(req.url,'http://x').searchParams.get('sub')||''));
  if(p[0]==='speech'&&p[1]&&GET)return send(res,200,await Speech.options(p[1]));
  if(p[0]==='projects'&&!p[1]){
    if(GET)return send(res,200,{projects:L.list().map(n=>{try{const x=project(n);return x.kind?{name:n,kind:x.kind,repo:x.repo,duration:x.duration,clips:x.clips,final:x.output.includes('final.mp4')}:{name:n,repo:x.repo,duration:x.duration,scenes:x.scenes.length,lines:x.scenes.reduce((a,s)=>a+s.lines.length,0),recorded:x.scenes.reduce((a,s)=>a+s.recorded.filter(Boolean).length,0),final:x.output.includes('final.mp4')}}catch(e){return {name:n,error:e.message}}}),repos:L.repos(),reposDir:L.REPOS,videos:L.VIDEOS});
    if(POST){const {name,repo,footage,format}=await q();L.create(name,repo||undefined,{footage:!!footage,format:format||'wide'});return send(res,200,{name})}}
  if(p[0]==='projects'&&L.exists(p[1])){const n=p[1];
    if(!p[2]&&GET)return send(res,200,project(n));
    if(p[2]==='version'&&GET)return send(res,200,{version:version(n)});
    if(p[2]==='settings'&&POST){const x=await q(),set={};
      if('wpm' in x){if(!(x.wpm>=90&&x.wpm<=220))throw Error('Pace must be between 90 and 220 words per minute.');set.wpm=Math.round(x.wpm)}
      if('voice' in x){const {provider,model,voice,speed}=x.voice||{};if(!['elevenlabs','openrouter'].includes(provider))throw Error('Choose a voice provider.');set.voice={...L.settings(n).voice,provider,model:String(model||''),voice:String(voice||''),speed:Math.max(.5,Math.min(2,+speed||1))}}
      if('level' in x)set.music={...L.settings(n).music,level:Math.max(-40,Math.min(0,+x.level||0))};
      if(x.music===null)set.music=undefined;
      L.setSettings(n,set);return send(res,200,project(n))}
    if(film(n)){const u=new URL(req.url,'http://x').searchParams;
      if(p[2]==='film'&&GET)return send(res,200,filmView(n));
      if(p[2]==='edit'&&POST){const {ops,version}=JSON.parse((await body(req,2e6)).toString());let r;try{r=await E.apply(n,ops,{version})}catch(e){if(e.conflict)return send(res,409,{error:e.message});throw e}return send(res,200,{ids:r.ids,...filmView(n)})}
      if(p[2]==='media'&&p[3]==='upload'&&POST){const name=path.basename(u.get('name')||'').replace(/[^\p{L}\p{N}. _()-]/gu,'_'),ext=path.extname(name);if(!Object.values(M.TYPES).some(t=>t.test(name)))throw Error('This kind of file cannot be used.');const d=L.dir(n)+'/footage';fs.mkdirSync(d,{recursive:true});let f=name,k=2;while(fs.existsSync(`${d}/${f}`))f=`${path.basename(name,ext)}-${k++}${ext}`;await save(req,`${d}/${f}`);return send(res,200,{file:'footage/'+f})}
      if(p[2]==='media'&&p[4]==='remove'&&POST){await M.forget(n,p[3]);return send(res,200,filmView(n))}
      if(p[2]==='transcripts'&&p[3]){if(!Object.hasOwn(E.media(n),p[3]))throw Error('There is no such media.');if(GET)return send(res,200,M.transcript(n,p[3])||{words:[]});if(POST)return send(res,200,H.correct(n,p[3],JSON.parse((await body(req,2e6)).toString()).text))}
      if(p[2]==='over'&&p[4]==='voice'&&POST){await E.setVoice(n,p[3],L.trimSilence(await received(req,n)),u.get('kind')==='mic'?'mic':'upload');return send(res,200,filmView(n))}}
    if(p[2]==='publish'&&POST){const x=await q();fs.writeFileSync(L.dir(n)+'/publish.json',JSON.stringify({title:String(x.title||''),description:String(x.description||''),tags:(x.tags||[]).map(t=>String(t).trim()).filter(Boolean)},null,1)+'\n');return send(res,200,project(n))}
    if(p[2]==='estimate'&&POST){const x=await q(),usd=['image','clip'].includes(x.kind)?(await G.plan(n,x.kind,x)).usd:x.kind==='transcribe'?await H.estimate(H.plan(n,x.id?[String(x.id)]:null)):x.kind==='voice'?await Speech.estimate(x,+x.amount||0):x.kind==='compose'?null:await S.price(String(x.kind),String(x.model||''),+x.amount||1,x);return send(res,200,{usd,text:usd===null?'Price not known in advance.':`About ${Spend.money(usd)}.`,refusal:Spend.refusal(n,usd),spent:Spend.totals(n).video})}
    if(p[2]==='bundle'&&GET)return zip(res,n+(p[3]==='project'?'-project':'')+'.zip',bundle(n,p[3]));
    if(p[2]==='music'&&POST){const x=new URL(req.url,'http://x').searchParams.get('name')||'',ext=(path.extname(x).slice(1).toLowerCase().match(/^(mp3|wav|m4a|ogg|opus|flac)$/)||[])[0];const b=await body(req,3e8);if(!ext)throw Error('Use an mp3, wav, m4a, ogg, opus or flac file.');
      const f=`audio/music-uploaded.${ext}`,tmp=`${L.dir(n)}/build/music.${ext}`;fs.mkdirSync(L.dir(n)+'/audio',{recursive:true});fs.mkdirSync(L.dir(n)+'/build',{recursive:true});fs.writeFileSync(tmp,b);try{await L.decode(tmp)}catch(e){fs.rmSync(tmp);throw e}fs.renameSync(tmp,`${L.dir(n)}/${f}`);L.setSettings(n,{music:{level:C.get('music.level'),...L.settings(n).music,file:f,about:path.basename(x)}});return send(res,200,project(n))}
    if(p[2]==='upload'&&POST){const T=L.timings(n);
      if(p[3]==='apply'){const {id,cuts,scene}=await q(),parts=partsOf(T,scene);if(!/^[\w-]+$/.test(id)||!Array.isArray(cuts)||cuts.length!==parts.length+1||cuts.some((c,i)=>!(c>=0)||i&&c<=cuts[i-1]))throw Error('The script changed. Upload the file again.');
        const f=`${L.dir(n)}/build/upload/${id}.wav`,x=L.readWav(fs.readFileSync(f)),by={};parts.forEach((q,i)=>(by[q.scene]??=[]).push({line:q.line,pcm:L.trimSilence(L.slice(x,cuts[i],cuts[i+1])),kind:'upload'}));
        for(const s in by)L.addClips(n,+s,T[s-1],by[s]);fs.rmSync(f);return send(res,200,project(n))}
      const scene=+new URL(req.url,'http://x').searchParams.get('scene')||0,parts=partsOf(T,scene),x=await received(req,n);if(!parts.length)throw Error('No such scene.');
      const id=crypto.randomUUID(),r=L.splitSpeech(x,parts.map(q=>q.text));fs.writeFileSync(`${L.dir(n)}/build/upload/${id}.wav`,L.writeWav(x));return send(res,200,{id,scene,seconds:x.length/L.RATE,parts,...r})}
    if(p[2]==='render'&&POST){const {cmd,arg}=await q();if(!['final','thumbnail','speak','music','compose','image','clip',...(film(n)?['media','transcribe']:[])].includes(cmd))throw Error('Unknown command.');
      if(cmd==='image'||cmd==='clip'){if(arg==='resume'&&cmd==='clip'){start(n,cmd,['resume']);return send(res,200,jobView())}const x=arg||{};await G.plan(n,cmd,x);start(n,cmd,[String(x.prompt).replace(/^-+/,''),...[['ratio',x.ratio],['size',x.resolution],['seconds',x.seconds],['from',x.from]].flatMap(([k,v])=>v?['--'+k,String(v)]:[]),...(x.sound?['--sound']:[])]);return send(res,200,jobView())}
      if(cmd==='media'){if(typeof arg!=='string'||!arg)throw Error('Choose a file.');start(n,'media',['add',arg]);return send(res,200,jobView())}if(cmd==='transcribe'){const pl=H.plan(n,arg?[String(arg)]:null);if(!pl.ids.length)throw Error('Everything with sound already has a transcript.')}
      if(film(n)&&cmd==='speak'&&arg&&arg!=='all'){if(!E.load(n).over.some(o=>o.type==='voice'&&o.id===arg))throw Error('Unknown voice-over.');start(n,cmd,[arg]);return send(res,200,jobView())}
      const a=arg===undefined?[]:[String(arg)];if(cmd==='speak'&&a[0]&&!/^(all|\d+(:\d+)?)$/.test(a[0]))throw Error('Unknown sentence.');if(cmd==='music'){if(!/^(ambient|lofi|calm|energetic)$/.test(a[0]))throw Error('Choose a style.');a.push(String(crypto.randomInt(1,1e6)))}if(cmd==='compose'&&!(a[0]?.trim().length>3))throw Error('Describe the music.');
      start(n,cmd,a);return send(res,200,jobView())}
    if(p[2]==='scenes'){const s=+p[3],scene=L.timings(n)[s-1];if(!Number.isInteger(s)||!scene)return send(res,404,{error:'No such scene.'});
      if(p[4]==='voice'&&GET){const w=L.writeWav(L.voice(n,s,scene));res.writeHead(200,{'content-type':'audio/wav','content-length':w.length,'cache-control':'no-store'});return res.end(w)}
      if(p[4]==='remove'&&POST){const {lines}=await q();L.removeLines(n,s,scene,lines||[]);return send(res,200,project(n))}
      if(p[4]==='lines'){const k=+p[5];if(!scene.lines[k])return send(res,404,{error:'No such sentence.'});
        if(p[6]==='audio'&&GET){const w=L.writeWav(L.sentence(n,s,scene,k));res.writeHead(200,{'content-type':'audio/wav','content-length':w.length,'cache-control':'no-store'});return res.end(w)}
        if(p[6]==='upload'&&POST){const x=await received(req,n);L.addClips(n,s,scene,[{line:k,pcm:L.trimSilence(x),kind:'upload'}]);return send(res,200,project(n))}
        if(p[6]==='edit'&&POST){L.editLine(n,s,scene,k,await q());return send(res,200,project(n))}}
      if(p[4]==='undo'&&POST){L.undoRecording(n,s);return send(res,200,project(n))}
      if(p[4]==='recording'&&POST){const u=new URL(req.url,'http://x').searchParams,from=+u.get('from'),first=+u.get('first'),stop=+u.get('stop');
        if(![from,first,stop].every(Number.isFinite)||u.get('version')!==version(n)){await body(req,3e8);throw Error('The script or scenes changed while you were recording, so this recording was not saved.')}
        const r=L.addRecording(n,s,scene,await body(req,3e8),{from,first,stop});return send(res,200,{...r,project:project(n)})}}}
  send(res,404,{error:'Not found.'})}

const server=http.createServer(async(req,res)=>{
  if(!hostOk(req))return send(res,403,{error:'Open the studio at http://localhost:'+PORT});
  let url;try{url=decodeURIComponent(new URL(req.url,'http://x').pathname)}catch{return send(res,400,{error:'Bad address.'})}
  if(!['GET','HEAD'].includes(req.method)&&!originOk(req))return send(res,403,{error:'Not allowed from another site.'});
  try{if(url.startsWith('/api/'))await api(req,res,new URL(req.url,'http://x').pathname);else if(['GET','HEAD'].includes(req.method))file(req,res,url);else send(res,405,{error:'Not allowed.'})}
  catch(e){if(!res.headersSent)send(res,400,{error:e.message});else res.destroy()}});

// ---- terminals: they keep running when the page is reloaded
const pty=await import('node-pty').then(m=>m.default||m,e=>(console.error('Terminal unavailable:',e.message),null));
const terms=new Map(),wss=new WebSocketServer({noServer:true,maxPayload:1e6});
function term(n,kind,cols,rows){
  const tool=C.get('assistant.tool'),id=n+'/'+(kind==='ai'?tool:kind);if(terms.has(id))return terms.get(id);
  let cmd=process.env.SHELL||'bash',args=[],env={...process.env,PATH:K.PATH()};
  if(kind==='ai'){const a=A.ASSISTANTS[tool];({args,env}=a.panel(n));cmd=K.findBin(a.bin)}
  Object.assign(env,{TERM:'xterm-256color',COLORTERM:'truecolor'});
  const t={log:'',clients:new Set()};t.pty=pty.spawn(cmd,args,{name:'xterm-256color',cols,rows,cwd:L.dir(n),env});
  t.pty.onData(d=>{t.log=(t.log+d).slice(-200000);for(const c of t.clients)c.send(d)});
  t.pty.onExit(()=>{terms.delete(id);for(const c of t.clients)c.close(4000)});terms.set(id,t);return t}
server.on('upgrade',(req,sock,head)=>{
  const u=new URL(req.url,'http://x'),n=u.searchParams.get('project'),kind=u.searchParams.get('kind');
  if(!hostOk(req)||!originOk(req)||u.pathname!=='/term'||!L.exists(n)||!['ai','shell'].includes(kind))return sock.destroy();
  wss.handleUpgrade(req,sock,head,ws=>{
    if(!pty){ws.send('The terminal could not be loaded. Run "npm install" again.\r\n');return ws.close(4001)}
    const no=kind==='ai'&&A.ASSISTANTS[C.get('assistant.tool')].ready();if(no){ws.send(no+'\r\n');return ws.close(4001)}
    const size=(k,d)=>Math.max(2,Math.min(500,+u.searchParams.get(k)||d));let t;try{t=term(n,kind,size('cols',90),size('rows',30))}catch(e){ws.send(e.message+'\r\n');return ws.close(4001)}
    if(t.log)ws.send(t.log);t.clients.add(ws);ws.on('close',()=>t.clients.delete(ws));ws.on('error',()=>{});
    ws.on('message',m=>{let x;try{x=JSON.parse(m)}catch{return}if(typeof x.d==='string')t.pty.write(x.d);else if(x.cols>1&&x.rows>1)try{t.pty.resize(Math.min(500,x.cols|0),Math.min(500,x.rows|0))}catch{}})})});
// ---- scheduled videos: one at a time, each in a process of its own
let maker=null;const halt=id=>{if(maker&&(!id||maker.id===id))try{process.kill(-maker.child.pid,'SIGTERM')}catch{}};
async function beat(){try{if(!C.get('schedule.on')||maker)return;await R.due();if(maker)return;const live=R.runs();if(live.some(r=>r.state==='running'))return R.recover();const r=live.filter(r=>r.state==='queued').at(-1);if(!r)return;
  const c=spawn(process.execPath,[ROOT+'/video.mjs','work',r.id],{cwd:ROOT,env:{...process.env,STUDIO:''},detached:true,stdio:['ignore','ignore','pipe']});maker={id:r.id,child:c};c.stderr.on('data',d=>console.error(String(d).trim()));c.on('error',()=>maker=null);c.on('close',()=>{maker=null;setTimeout(beat,300)})}catch(e){console.error(e.message)}}
setInterval(beat,+process.env.STUDIO_TICK||5000);
const bye=()=>{halt();stopJob();for(const t of terms.values())try{t.pty.kill()}catch{}process.exit()};process.on('SIGINT',bye);process.on('SIGTERM',bye);
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`Port ${PORT} is in use. Set PORT in .env.`:e.message);process.exit(1)});
fs.mkdirSync(L.VIDEOS,{recursive:true});
server.listen(PORT,HOST,()=>console.log(`Studio: http://localhost:${process.env.PUBLIC_PORT||PORT}\nVideos: ${L.VIDEOS}${L.REPOS?`\nRepositories: ${L.REPOS}`:''}`));
