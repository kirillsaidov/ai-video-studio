import {panels} from '/studio/panels.js';import {settingsPage} from '/studio/settings.js';import {timeline} from '/studio/timeline.js';import {schedulePage} from '/studio/schedule.js';import {library} from '/studio/library.js';import {mediaPage,wave,peaks} from '/studio/media.js';import {chat} from '/studio/chat.js';import {gate,usersPage} from '/studio/users.js';import {optionForm} from '/studio/options.js';
import {el,enhance,menu,icon,iconButton,toast,setLook,getLook,css} from '/studio/ui.js';
const $=i=>document.getElementById(i),COUNT=3,PRE=.6; // countdown; seconds of sound kept from before the sentence
const mmss=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
let P=null,scene=0,line=0,pos=0,mode='idle',raf=0,ready=false,job=null; // mode: idle | play | count | record | save
async function api(url,opt={}){const r=await fetch('/api/'+url,opt);const x=await r.json().catch(()=>({error:'The studio did not answer.'}));if(r.status===401&&me?.user)location.reload();if(!r.ok)throw Error(x.error);return x}
const post=(u,x)=>api(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x||{})});
const hint=(t,bad)=>{$('hint').textContent=t;$('hint').className=bad?'bad':''};
const act=(name,x)=>post('do/'+name,x);let me=null;const may=r=>!!me?.user?.rights[r],live=j=>j?.state==='running'||j?.state==='waiting';
// A folder of the studio in the file browser; where that is impossible, its place is copied
const openPath=async(p,f)=>{try{if(!p&&f?.external)p=P?.path;const r=await act('open.folder',{path:p});if(!r.opened){await navigator.clipboard?.writeText(r.path).catch(()=>{});toast(`${me?.docker?'The studio runs in Docker, so it cannot open folders.':'Folders cannot be opened from here.'} The path is copied: ${r.path}`)}}catch(e){toast(e.message,true)}};
const S=()=>P?.scenes[scene],lineAt=t=>{let k=0;S().lines.forEach((l,i)=>{if(t>=l.start-.05)k=i});return k};

// ---------- pages
async function route(){
  if(mode!=='idle')stop(true);closeTerm();talk.show(false);const page=/^#(settings|schedule|users)$/.exec(location.hash)?.[1];for(const k of ['settings','schedule','users'])$(k).hidden=k!==page;document.querySelectorAll('.pop').forEach(p=>p.hidePopover());drawer('');
  const name=page?'':decodeURIComponent(location.hash.replace(/^#\/?/,''));$('nav').hidden=!!name;scrollTo(0,0);document.querySelectorAll('#nav [data-page]').forEach(a=>a.dataset.page===(page||'home')?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  if(page){P=null;ready=false;$('home').hidden=$('work').hidden=true;document.title={settings:'Settings',schedule:'Scheduled videos',users:'Users'}[page]+' · Video studio';return sheets[page].open()}
  P=null;ready=false;if(name)try{P=await api('projects/'+encodeURIComponent(name))}catch(e){location.hash='#/';return}
  film.stop();$('home').hidden=!!name;$('work').hidden=!name;document.title=name?name+' · Video studio':'Video studio';
  if(!name)return lib.open().catch(e=>toast(e.message,true));
  $('work').classList.toggle('footage',isFilm());document.querySelector('[data-view=record]').textContent=isFilm()?'Edit':'Record';document.querySelector('[data-view=tracks]').hidden=isFilm();$('project').replaceChildren();view('record');
  if(isFilm()){$('title').textContent=P.name;document.querySelector('.tabs [data-kind=ai]').textContent=$('toggleterm').textContent=P.assistant;if(!$('work').classList.contains('noside'))openTerm(kind);try{await film.open()}catch(e){$('job').textContent=e.message}return pollJob()}
  const at=P.scenes.findIndex(s=>s.recorded.includes(null));scene=Math.max(0,at);line=Math.max(0,S()?.recorded.indexOf(null)??0);
  $('title').textContent=P.name;document.querySelector('.tabs [data-kind=ai]').textContent=$('toggleterm').textContent=P.assistant;$('mic').value=localStorage.mic||'';show();loadStage();if(!$('work').classList.contains('noside'))openTerm(kind);
  hint('Press R to record from the selected sentence. Press it again to stop.');pollJob();
}
// ---------- scenes and sentences
function show(){
  const nav=$('scenes'),keep=nav.scrollTop;nav.replaceChildren();
  P.scenes.forEach((s,i)=>{const n=s.recorded.filter(Boolean).length,d=el('div','scene'+(i===scene?' on':'')+(n===s.lines.length?' full':'')),b=el('button');
    b.append(el('span','',s.title),el('span','n',`${n}/${s.lines.length}`));b.onclick=()=>{pick(i,Math.max(0,s.recorded.indexOf(null)))};if(i===scene)b.setAttribute('aria-current','true');d.append(b);
    if(i===scene){const ul=el('ul','lines');s.lines.forEach((l,k)=>{const li=el('li',(s.recorded[k]?'done':'')+(k===line?' at':'')),x=el('button','',l.text);const kinds={mic:'Recorded',upload:'Uploaded',voice:'Generated voice',edit:'Edited'};x.title=(kinds[s.recorded[k]]||'Not recorded')+(s.pauses[k]?`, ${s.pauses[k]} s pause before`:'');if(s.recorded[k]&&s.recorded[k]!=='mic')x.append(el('small','',kinds[s.recorded[k]]));x.onclick=()=>{pick(i,k);drawer('')};li.append(x);ul.append(li)});d.append(ul)}
    nav.append(d)});
  nav.scrollTop=keep;nav.querySelector('.at')?.scrollIntoView({block:'nearest'});
  const all=P.scenes.flatMap(s=>s.recorded),left=all.filter(x=>!x).length;$('total').textContent=mmss(P.duration);
  $('wpm').value=P.wpm;$('wpmout').textContent=P.wpm+' wpm';$('watch').hidden=!P.output.some(f=>f.startsWith('final'));
  $('make').disabled=!!left||busyHere();$('make').title=left?`${left} sentence${left>1?'s':''} still to record`:'';buttons();
}
const busyHere=()=>live(job)&&job.project===P?.name&&job.cmd==='final';
function buttons(){const idle=mode==='idle',rec=mode==='record'||mode==='count';document.body.classList.toggle('recording',rec);
  $('rec').querySelector('span').textContent=rec?'Stop':'Record';$('rec').disabled=!ready||mode==='play'||mode==='save';$('play').textContent=mode==='play'?'Stop':'Play';$('play').disabled=!ready||rec||mode==='save';
  $('undo').disabled=!idle||!S()?.canUndo;$('wpm').disabled=!idle;$('mic').disabled=!idle;const have=S()?.recorded[line];$('edit').disabled=$('remove').disabled=!idle||!have;$('upload').disabled=$('speak').disabled=!idle||!S()}
function mark(k){if(k===line)return;line=k;const li=$('scenes').querySelectorAll('.lines li');li.forEach((e,i)=>e.classList.toggle('at',i===k));li[k]?.scrollIntoView({block:'nearest'});buttons()}
function pick(i,k){if(mode==='play')stop();if(mode!=='idle')return;const other=i!==scene;scene=i;line=k;show();if(other)openScene();else{pos=S().lines[k].start;draw(pos)}}

// ---------- the picture: the video page itself, played live
let frameReady=false,asked=0;const waits=new Map(),tell=m=>$('stage').contentWindow?.postMessage(m,'*');
addEventListener('message',e=>{if(e.source!==$('stage').contentWindow||e.data?.studio!==1)return;if(e.data.ready){frameReady=true;openScene()}else waits.get(e.data.id)?.(e.data)});
const say=m=>new Promise(ok=>{const id=++asked;waits.set(id,x=>{waits.delete(id);ok(x)});tell({...m,id})});
function fit(){const v=$('view'),h=1380,k=Math.min(v.clientWidth/1920,v.clientHeight/h);const f=$('stage');f.style.height=h+'px';f.style.transform=`scale(${k})`;f.style.left=(v.clientWidth-1920*k)/2+'px';f.style.top=(v.clientHeight-h*k)/2+'px';Object.assign($('edge').style,{left:(v.clientWidth-1920*k)/2+'px',top:(v.clientHeight-h*k)/2+'px',width:1920*k+'px',height:1080*k+'px'})}
new ResizeObserver(fit).observe($('view'));
async function loadStage(){ready=frameReady=false;buttons();const n=P.name;try{const {url}=await post(`projects/${n}/preview`);if(P?.name===n)$('stage').src=url+'&v='+encodeURIComponent(P.look)}catch(e){hint(e.message,true)}}
let opening=Promise.resolve();const openScene=()=>opening=showScene(),settled=async()=>{if(!ready&&mode==='idle')await opening;return ready&&mode==='idle'};
async function showScene(){const p=$('problem');if(!P||!frameReady)return;ready=false;const mine=scene;
  try{if(!S())throw Error('SCRIPT.md has no scenes yet. Each one starts with a line like "## 1. Opening".');pos=S().lines[line]?.start||0;const r=await say({do:'scene',n:scene,timings:P.scenes,t:pos});if(!P||mine!==scene)return;if(!r.ok)throw Error(r.error);ready=true;p.hidden=true}
  catch(e){p.textContent=e.message;p.hidden=false}
  clockAt(pos);buttons();barWave()}
// The voice of this scene under the picture, with a line where each sentence begins
let waved='';async function barWave(again){const s=S(),cv=$('barwave');if(!P||!s||$('center').hidden)return;const k=P.name+scene+P.version;if(k===waved&&!again)return;waved=k;const b=await peaks(P.name,'scene:'+(scene+1)).catch(()=>new Uint8Array());if(waved!==k||!P)return;wave(cv,b,css('--mute'));const g=cv.getContext('2d'),W=cv.clientWidth,H=cv.clientHeight;g.fillStyle=css('--edge');for(const l of s.lines.slice(1))g.fillRect(Math.round(l.start/s.duration*W),0,1,H)}
addEventListener('look',()=>{barWave(true);if(xt)xt.options.theme=termTheme()});new ResizeObserver(()=>barWave(true)).observe($('bar'));
function filmButtons(){const no=film.empty?'Add clips first.':film.problems.find(p=>/no voice yet|missing/.test(p))||'';$('total').textContent=mmss(P.duration);$('watch').hidden=!P.output.some(f=>f.startsWith('final'));$('make').disabled=!!no||busyHere();$('make').title=no}
function refresh(x,k){if(x.kind==='footage'){P=x;filmButtons();film.reload();pages();return}const old=P;P=x;scene=Math.min(scene,Math.max(0,P.scenes.length-1));if(k!==undefined)line=k;line=Math.max(0,Math.min(line,(S()?.lines.length||1)-1));show();if(old.look!==P.look)loadStage();else openScene();if(!$('film').hidden)film.reload();pages()}
function clockAt(t){const b=P.scenes.slice(0,scene).reduce((a,s)=>a+s.duration,0);$('clock').textContent=mmss(b+Math.max(0,t));$('fill').style.width=Math.min(100,Math.max(0,t)/(S()?.duration||1)*100)+'%'}
function draw(t){if(!ready)return;tell({do:'draw',t:Math.max(0,t)});clockAt(t)}
$('bar').onclick=e=>{if(mode!=='idle'||!ready)return;const r=$('bar').getBoundingClientRect();pos=(e.clientX-r.left)/r.width*S().duration;mark(lineAt(pos));draw(pos)};

// ---------- play with the recorded voice
const audio=new Audio();
async function play(){
  if(mode==='play')return stop();if(!await settled())return;if(pos>S().duration-.3)pos=0;mode='play';buttons();
  audio.src=`/api/projects/${P.name}/scenes/${scene+1}/voice?${Date.now()}`;const mine=audio.src;
  try{await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.onerror=()=>no(Error('The recording could not be played.'))});if(mode!=='play'||audio.src!==mine)return;audio.currentTime=pos;await audio.play()}catch(e){if(mode==='play'&&audio.src===mine){stop();hint(e.message,true)}return}
  const step=()=>{if(mode!=='play')return;pos=audio.currentTime;draw(pos);mark(lineAt(pos));if(audio.ended){if(scene<P.scenes.length-1){mode='idle';scene++;line=0;show();openScene().then(()=>{pos=0;if(ready&&mode==='idle')play()})}else stop();return}raf=requestAnimationFrame(step)};step();
}
// ---------- record
let mic=null;
async function openMic(){
  if(mic&&mic.id===$('mic').value&&mic.stream.active)return mic;closeMic();const id=$('mic').value;
  if(!navigator.mediaDevices)throw Error('Recording needs the address http://localhost, not an IP address of another computer.');
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id?{exact:id}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(e){throw Error(e.name==='NotAllowedError'?'The browser blocked the microphone. Allow it in the address bar, then press Record again.':'No microphone was found. Connect one, then press Record again.')}
  const ctx=new AudioContext({sampleRate:48000,latencyHint:'interactive'});await ctx.audioWorklet.addModule('/studio/recorder.js');await ctx.resume();
  const node=new AudioWorkletNode(ctx,'tap',{numberOfOutputs:0});ctx.createMediaStreamSource(stream).connect(node);mic={id,stream,ctx,node,take:null};
  node.port.onmessage=({data:[at,x]})=>{let m=0;for(const v of x)m=Math.max(m,Math.abs(v));level(m);if(mic?.take)mic.take.push([at,x])};
  const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId!=='default');$('mic').replaceChildren(new Option('Default microphone',''),...list.map(d=>new Option(d.label||'Microphone',d.deviceId)));$('mic').value=id;
  return mic}
function closeMic(){if(mic){mic.stream.getTracks().forEach(t=>t.stop());mic.ctx.close();mic=null;$('meter').firstChild.style.width='0'}}
let peak=0;function level(m){peak=Math.max(m,peak*.96);const db=20*Math.log10(peak||1e-6);$('meter').firstChild.style.width=Math.max(0,Math.min(100,(db+54)/54*100))+'%';$('meter').classList.toggle('loud',peak>.97)}
$('mic').onchange=()=>{localStorage.mic=$('mic').value;closeMic()};
let run=null;
async function record(){
  if(mode==='count'||mode==='record')return finish();if(!await settled())return;mode='count';buttons();hint('Get ready.');let m;
  try{m=await openMic()}catch(e){mode='idle';buttons();return hint(e.message,true)}
  if(mode!=='count')return;
  const first=line,from=Math.max(0,S().lines[first].start-.35),t0=m.ctx.currentTime+COUNT;m.take=[];run={first,from,t0,version:P.version,loud:0};tell({do:'draw',t:from});clockAt(from);
  const step=()=>{if(mode!=='count'&&mode!=='record')return;const t=m.ctx.currentTime-t0;
    if(t<0)tell({do:'countdown',left:-t,line:first});else{if(mode==='count'){mode='record';hint('Recording. Press R to stop. You can continue from the same sentence.');buttons()}pos=from+t;draw(Math.min(pos,S().duration));mark(lineAt(pos));if(pos>=S().duration)return finish()}
    raf=requestAnimationFrame(step)};step();
}
async function finish(){
  const m=mic,r=run,early=mode==='count';cancelAnimationFrame(raf);const stopAt=r&&m?r.from+m.ctx.currentTime-r.t0:0,chunks=m?.take||[];if(m)m.take=null;
  if(early||!r||stopAt-r.from<.3){mode='idle';line=r?r.first:line;pos=S().lines[line].start;draw(pos);show();return hint('Stopped. Nothing was recorded.')}
  mode='save';buttons();
  // file time 0 = `begin` in scene time: a little before the sentence, taken from the end of the countdown
  const begin=r.t0-PRE,use=chunks.filter(([a,x])=>a+x.length/48000>begin),n=use.reduce((a,[,x])=>a+x.length,0),b=new DataView(new ArrayBuffer(44+n*2)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');b.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,48000,true);b.setUint32(28,96000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);w(36,'data');b.setUint32(40,n*2,true);
  let o=44,top=0;for(const [,x] of use)for(const v of x){top=Math.max(top,Math.abs(v));b.setInt16(o,Math.max(-1,Math.min(1,v))*32767,true);o+=2}
  const from=use.length?r.from+(use[0][0]-r.t0):r.from;
  try{const x=await api(`projects/${P.name}/scenes/${scene+1}/recording?${new URLSearchParams({from,first:r.first,stop:stopAt,version:r.version})}`,{method:'POST',body:b.buffer});P=x.project;mode='idle';const end=x.next>=S().lines.length;
    if(!x.done)hint('Stopped before the end of the sentence, so it was not kept. Press R to read it again.');
    else hint(`${end?'Scene recorded. Press Space to hear it'+(scene<P.scenes.length-1?', or choose the next scene':'')+'.':'Saved up to here. Press R to continue from the selected sentence.'}${top<.03?' The sound is very quiet, so check the microphone.':top>.985?' It was too loud in places, so move back or lower the microphone level.':''}`,top<.03||top>.985);
    line=end?0:x.next;pos=end?0:S().lines[line].start;show();draw(pos);pages()}
  catch(e){mode='idle';line=r.first;show();hint(e.message,true)}
}
function stop(quiet){cancelAnimationFrame(raf);audio.pause();if(mic)mic.take=null;mode='idle';if(P&&!quiet){pos=Math.min(pos,S()?.duration||0);buttons()}}
$('rec').onclick=record;$('play').onclick=play;
$('undo').onclick=async()=>{try{refresh(await post(`projects/${P.name}/scenes/${scene+1}/undo`));hint('The last change to the voice in this scene was undone.')}catch(e){hint(e.message,true)}};
$('remove').onclick=async()=>{try{refresh(await post(`projects/${P.name}/scenes/${scene+1}/remove`,{lines:[line]}));hint('Removed. Undo brings it back.')}catch(e){hint(e.message,true)}};
$('wpm').oninput=()=>$('wpmout').textContent=$('wpm').value+' wpm';
$('wpm').onchange=async()=>{try{const some=P.scenes.some(s=>s.recorded.some(Boolean));refresh(await post(`projects/${P.name}/settings`,{wpm:+$('wpm').value}));if(some)hint('Sentences you already recorded keep their timing. To read one at the new pace, remove its recording first.')}catch(e){hint(e.message,true)}};
addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open],.pop')&&/scenesopen|libopen/.test($('work').className)){const lib=$('work').classList.contains('libopen');drawer('');$(lib?'libbtn':'scenesbtn').querySelector('button')?.focus();return}if(P&&!$('film').hidden&&!document.querySelector('dialog[open]')&&!e.target.closest('#term,#side,.pop,.pickbtn,select,textarea,input:not([type=range])')){if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();return film.undo(e.shiftKey)}if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target.matches('input')&&e.code.startsWith('Arrow')))film.key(e);return}
  if(!P||$('center').hidden||e.ctrlKey||e.metaKey||e.altKey||e.repeat||document.querySelector('dialog[open]')||e.target.closest('#term,#side,.pop,.pickbtn,select,textarea,input:not([type=range])'))return;
  if(e.code==='KeyR'){e.preventDefault();record()}else if(e.code==='Space'){e.preventDefault();mode==='count'||mode==='record'?finish():play()}
  else if((e.code==='ArrowDown'||e.code==='ArrowUp')&&mode==='idle'&&S()&&e.target.id!=='wpm'){e.preventDefault();pick(scene,Math.max(0,Math.min(S().lines.length-1,line+(e.code==='ArrowDown'?1:-1))))}});
addEventListener('beforeunload',e=>{if(mode==='record'||mode==='save')e.preventDefault()});

// ---------- reload when Claude or an editor changes the script or the scenes
setInterval(async()=>{if(!P||mode!=='idle')return;const n=P.name;try{const {version,extra}=await api(`projects/${n}/version`);if(P?.name!==n||mode!=='idle'||version===P.version&&extra===P.extra)return;const x=await api('projects/'+n);if(P?.name!==n||mode!=='idle')return;if(document.querySelector('dialog[open],.pop')||ui.busy()||!$('film').hidden&&film.busy)return;if(x.version===P.version&&!isFilm()){P=x;if(!$('film').hidden)film.reload();pages()}else refresh(x)}catch{}},1500);

// ---------- make the video
let jobTimer=0,started=false;
async function pollJob(){clearTimeout(jobTimer);try{const old=job;job=await api('job'+(P?'?project='+encodeURIComponent(P.name):''));const fresh=job&&!live(job)&&(old?old.id===job.id&&live(old)||old.id!==job.id:started);started=false;const j=$('job'),mine=job&&job.project===P?.name;$('stopjob').hidden=!live(job);j.className=job?.state==='failed'&&mine?'bad':'';
    j.textContent=!job?'':live(job)?`${mine?'':(job.project||'Studio')+': '}${job.text}${job.state==='running'?` ${Math.round(job.p*100)}%`:''}`:mine&&job.state==='failed'?job.error:mine&&job.state==='stopped'?'Canceled.':'';
    if(P&&fresh){if(mine&&mode==='idle')refresh(await api('projects/'+P.name));else isFilm()?filmButtons():show();if(mine)ui.done(job);if(mine&&job.state==='done'&&job.cmd==='final'&&mode==='idle')watch()}
    if(P&&live(job)){$('make').disabled=busyHere()||$('make').disabled;jobTimer=setTimeout(pollJob,700)}}catch{jobTimer=setTimeout(pollJob,2000)}}
const isFilm=()=>P?.kind==='footage';
$('stopjob').onclick=async()=>{await api('job'+(job?.id?'?id='+job.id:''),{method:'DELETE'});pollJob()};
// Size and quality start with the values of the project; others are for this one file
let xopts=null;const LOOKS=['size','fps','quality','codec'];
$('make').onclick=async()=>{if(mode==='play')stop();film.stop();$('xerr').textContent='';$('xabout').textContent='';$('exportbox').showModal();try{const o=await act('options.list');xopts=optionForm({api,form:o.options.filter(x=>LOOKS.includes(x.name)).map(x=>({...x,more:false,help:''})),styles:[],values:P.options,prefix:'x',onchange:about});$('xform').replaceChildren(xopts.node);about()}catch(e){$('xerr').textContent=e.message}};
let abouts=0;async function about(){const mine=++abouts;try{const x=await act('video.estimate',{project:P.name,...xopts.values()});if(mine!==abouts)return;const mb=x.bytes/1e6;$('xabout').textContent=`${x.main?'These are the values of this project.':`Made beside the project's own video, as ${x.file}.`} About ${mb>=1000?(mb/1000).toFixed(1)+' GB':Math.max(1,Math.round(mb))+' MB'}.${x.smaller?.length?` Smaller than this size, so not sharper: ${x.smaller.slice(0,4).join(', ')}.`:''}`;$('xgo').disabled=false}catch(e){if(mine===abouts)$('xabout').textContent=e.message}}
$('xcancel').onclick=()=>$('exportbox').close();$('xgo').onclick=async()=>{$('xgo').disabled=true;try{await act('video.make',{project:P.name,...xopts?.values()});$('exportbox').close();started=true;pollJob()}catch(e){$('xerr').textContent=e.message}finally{$('xgo').disabled=false}};
function watch(){const v=$('player').querySelector('video'),films=P.output.filter(f=>/\.mp4$/.test(f)),play=x=>{v.src=`/videos/${P.name}/output/${x}?${P.finalAt}`};const f=$('files'),ul=el('ul');play(films.includes('final.mp4')?'final.mp4':films[0]);for(const x of P.output){const li=el('li'),a=el('a','','Download');a.href=`/videos/${P.name}/output/${x}`;a.download=x==='final.mp4'?P.name+'.mp4':x.startsWith('final')?P.name+x.slice(5):x;li.append(el('span','grow',x));if(films.length>1&&films.includes(x)){const b=el('button','path','Play');b.onclick=()=>{play(x);v.play().catch(()=>{})};li.append(b)}li.append(a);ul.append(li)}f.replaceChildren(lib.pathLink(P.host+'/output',P.path+'/output'),ul);if(!$('player').open)$('player').showModal()}
$('watch').onclick=()=>{if(mode==='play')stop();film.stop();watch()};$('closeplayer').onclick=()=>$('player').close();$('player').onclose=()=>$('player').querySelector('video').pause();

// ---------- the assistant as a conversation, in its own terminal, and a plain terminal
let ws=null,xt=null,fitter=null,kind=localStorage.kind||'ai';
const termTheme=()=>({background:css('--well'),foreground:css('--ink'),cursor:css('--accent-ink'),cursorAccent:css('--well'),selectionBackground:css('--hover'),...(getLook().dark?{}:{black:'#24292f',red:'#b3261e',green:'#1d6b3a',yellow:'#7a5200',blue:'#1f5fae',magenta:'#8a3ca8',cyan:'#0f6a78',white:'#4b5563',brightBlack:'#57606a',brightRed:'#a32a20',brightGreen:'#176033',brightYellow:'#6b4a00',brightBlue:'#174f94',brightMagenta:'#74308f',brightCyan:'#0b5a66',brightWhite:'#24292f'})});
function closeTerm(){if(ws){ws.onclose=null;ws.close();ws=null}xt?.dispose();xt=null}
function openTerm(k){closeTerm();if(k!=='chat'&&!may('terminal'))k='chat';kind=k;document.querySelectorAll('.tabs [data-kind]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.kind===k);b.hidden=b.dataset.kind!=='chat'&&!may('terminal')});$('restart').hidden=k!=='chat';$('restart').textContent=k==='chat'?'New conversation':'Start again';$('term').hidden=k==='chat';talk.show(k==='chat');if(k==='chat')return;
  xt=new Terminal({fontFamily:'JB, monospace',fontSize:13,cursorBlink:true,scrollback:8000,minimumContrastRatio:4.5,theme:termTheme()});fitter=new FitAddon.FitAddon();xt.loadAddon(fitter);xt.open($('term'));fitter.fit();
  const s=ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/term?${new URLSearchParams({project:P.name,kind:k,cols:xt.cols,rows:xt.rows})}`),t=xt,tell=x=>s.readyState===1&&s.send(JSON.stringify(x));
  s.onmessage=e=>t.write(e.data);s.onopen=()=>tell({cols:t.cols,rows:t.rows});t.onData(d=>tell({d}));t.onResize(({cols,rows})=>tell({cols,rows}));s.onclose=()=>{if(ws===s)$('restart').hidden=false}}
new ResizeObserver(()=>{if(xt&&$('term').clientWidth>40)fitter.fit()}).observe($('term'));
document.querySelectorAll('.tabs [data-kind]').forEach(b=>b.onclick=()=>{localStorage.kind=b.dataset.kind;openTerm(b.dataset.kind);xt?.focus()});$('restart').onclick=()=>{if(kind==='chat')return talk.clear();openTerm(kind);xt.focus()};
const small=matchMedia('(max-width: 1100px)');
function side(on,keep){$('work').classList.toggle('noside',!on);$('toggleterm').setAttribute('aria-pressed',on);if(!small.matches&&!keep)localStorage.side=on?'1':'0';if(on&&P&&!xt)openTerm(kind);if(!on){closeTerm();talk.show(false)}shade()}
// On small screens the lists and the assistant lie over the page
function drawer(w){$('work').classList.toggle('scenesopen',w==='scenes');$('work').classList.toggle('libopen',w==='lib');if(w&&small.matches)side(false,true);shade()}
const shade=()=>{const w=$('work').classList;$('shade').hidden=!small.matches||!(w.contains('scenesopen')||w.contains('libopen')||!w.contains('noside'))};
$('shade').onclick=()=>{drawer('');side(false,true)};$('scenesbtn').append(iconButton('menu','Scenes',()=>drawer('scenes')));$('libbtn').append(iconButton('folder','Media library',()=>drawer('lib')));$('closeside').append(iconButton('close','Close the assistant',()=>side(false,true)));
small.addEventListener('change',()=>{drawer('');side(!small.matches&&localStorage.side!=='0',true)});
$('toggleterm').onclick=()=>{const on=$('work').classList.contains('noside');if(on)drawer('');side(on)};
const width=w=>$('work').style.setProperty('--side',Math.max(280,Math.min(innerWidth-620,w))+'px');
$('grip').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);e.target.onpointermove=m=>width(innerWidth-m.clientX);e.target.onpointerup=u=>{e.target.onpointermove=null;localStorage.width=innerWidth-u.clientX}};
if(localStorage.width)width(+localStorage.width);
const talk=chat({$,act,get:()=>P});
if(small.matches||localStorage.side==='0')side(false,true);
const reloadP=async()=>{const n=P?.name,x=n&&await api('projects/'+n);if(P?.name===n&&x)refresh(x)};
const film=timeline({rights:()=>me.user.rights,$,el,api,post,act,view,reload:reloadP,scene(i){view('record');pick(i,Math.max(0,P.scenes[i].recorded.indexOf(null)))},job:()=>{started=true;return pollJob()},get P(){return P},took(x){P=x},changed(){if(isFilm())filmButtons()},generate(o){ui.speakOver(o)},async mic(){return openMic()}});
const ui=panels({$,el,api,post,hint,mmss,refresh,pollJob,watch,get P(){return P},get scene(){return scene},get line(){return line},stop:()=>{if(mode==='play')stop()}});
const sheets={settings:settingsPage({$,el,api,post,act}),schedule:schedulePage({$,el,api,post}),users:usersPage({$,act})},lib=library({$,api,post,act,mmss,openPath,sheets});
const media=mediaPage({$,api,post,act,openPath,reload:reloadP,job:()=>{started=true;return pollJob()},get P(){return P},async place(f){view(isFilm()?'record':'tracks');await film.open();await film.place(f)}});

// ---------- the pages of a video
function view(v){if(mode==='play')stop();if(mode!=='idle')return;film.stop();const tracks=v==='tracks'||isFilm()&&v==='record';$('film').hidden=!tracks;$('center').hidden=isFilm()||v!=='record';$('scenes').hidden=isFilm();$('work').classList.toggle('wideview',v!=='record');$('libbtn').hidden=!tracks;for(const k of ['media','music','publish','project'])$(k).hidden=v!==k;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-selected',b.dataset.view===v));drawer('');if(!P)return;if(v==='tracks')film.open().catch(e=>toast(e.message,true));if(v==='media')media.open();if(v==='project')about2();if(v==='record')barWave();ui.show()}
const pages=()=>{ui.show();media.refresh();if(!$('project').hidden&&!$('project').contains(document.activeElement))about2()};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view));
// What describes this video, and what can be done with it as a whole
// Styles made of generated pictures: one description of the look and the people, sent with every picture
async function lookOf(n,at){const l=await act('look.get',{project:n}).catch(()=>null);if(P?.name!==n)return;if(!l||l.note)return at.replaceChildren();const form=el('form','lookform'),w=el('textarea'),c=el('textarea'),note=el('span','note'),save=el('button','primary','Save look'),f=(t,i,h)=>{const d=el('label','field');d.append(el('span','',t),i,el('small','dim',h));return d};w.rows=2;c.rows=3;w.value=l.words;c.value=l.characters.map(x=>`${x.name}: ${x.words}`).join('\n');
  w.placeholder='A small harbor town in autumn, late afternoon';c.placeholder='Yuna: a woman of about 25 with short dark blue hair, a yellow raincoat and round glasses';const r=el('div','row');r.append(save,note);form.append(el('h3','','Look of the generated pictures'),f('Place, time and light',w,'Sent with every picture of this video, together with the style.'),f('Characters',c,'One on each line: name, colon, how they look. Used when a description contains the name.'));
  const pics=(await act('files.list',{project:n,kind:'image'}).catch(()=>({files:[]}))).files.filter(x=>!x.external&&/\.(png|jpe?g|webp)$/i.test(x.file)&&x.origin!=='result').slice(0,24);if(P?.name!==n)return;if(pics.length){const d=el('div','row');for(const x of pics){const b=el('label','check'),i=el('input');i.type='checkbox';i.value=x.file;i.checked=l.pictures.includes(x.file);b.append(i,' '+x.name);d.append(b)}form.append(el('span','','Reference pictures, up to three'),d)}
  form.append(r);form.onsubmit=async e=>{e.preventDefault();note.className='note';try{const pictures=[...form.querySelectorAll('input:checked')].map(i=>i.value);if(pictures.length>3)throw Error('Choose up to three reference pictures.');await act('look.set',{project:n,words:w.value,characters:c.value.split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{const i=s.indexOf(':');if(i<1)throw Error(`Write a name and a colon first: "${s.slice(0,40)}"`);return {name:s.slice(0,i).trim(),words:s.slice(i+1).trim()}}),pictures});note.textContent='Saved.'}catch(x){note.className='note bad';note.textContent=x.message}};at.replaceChildren(form);enhance(at)}
async function about2(){const looks=el('div');const n=P.name,box=$('project'),o=await act('options.list');if(P?.name!==n)return;const err=el('p','note'),f=optionForm({api,form:o.options,styles:o.styles,values:P.options,kind:isFilm()?'footage':'script',prefix:'p',async onchange(k,v){err.className='note';err.textContent='';try{await act('project.set',{project:n,options:{[k]:v}});if(P?.name!==n)return;const x=await api('projects/'+n);if(P?.name===n)refresh(x);if(k==='style')lookOf(n,looks);err.textContent='Saved.'}catch(e){err.className='note bad';err.textContent=e.message}}});
  const d=lib.project({name:n,kind:P.kind,folder:P.folder,archived:P.archived},to=>{if(to===null)location.hash='#/';else if(to&&to!==n)location.hash='#/'+to;else reloadP()}),row=el('div','row'),b=(t,x,c)=>{const e=el('button',c,t);e.onclick=x;row.append(e)};b('Rename',d.rename);b('Duplicate',d.duplicate);b('Move to folder',d.move);b(P.archived?'Take out of the archive':'Archive',d.archive);b('Export project',d.download);b('Delete',d.trash,'danger');
  const p=el('p','','Files: ');p.append(lib.pathLink(P.host,P.path));const w=el('div');w.style.maxWidth='900px';w.append(el('h2','','Project'),p,el('p','dim','How this video looks and sounds. Changing the style changes the rules for the assistant; scenes that exist already have to be rebuilt to follow it.'),f.node,err,looks,el('h3','','Organize'),row);box.replaceChildren(w);lookOf(n,looks)}

// ---------- light and dark, and who is signed in
const MODES=[['light','Light','sun'],['dark','Dark','moon'],['system','Like the system','auto']];
for(const at of document.querySelectorAll('.lookbtn')){const b=iconButton('auto','Light or dark',()=>menu(b,MODES.map(([k,t])=>({text:(getLook().mode===k?'✓ ':'')+t,run(){setLook({mode:k});post('settings',{name:'look.mode',value:k}).catch(()=>{})}}))));const draw=()=>b.replaceChildren(icon(MODES.find(m=>m[0]===getLook().mode)[2]));draw();addEventListener('look',draw);at.append(b)}
async function begin(){try{me=await api('me')}catch(e){document.body.append(el('p','bad',e.message));return}if(!me.user)return gate({$,post},me);if(me.look)setLook(me.look);
  if(me.panel){document.querySelector('[data-page=users]').hidden=!me.user.admin;const b=iconButton('user',`Signed in as ${me.user.login}`,()=>menu(b,[{text:me.user.name||me.user.login,off:true,run(){}},{text:'Your account',run(){location.hash='#settings'}},{text:'Sign out',run:async()=>{await post('signout').catch(()=>{});location.href='/'}}]));$('who').append(b)}
  addEventListener('hashchange',route);route()}
enhance(document.body);document.fonts.load('13px JB').finally(begin);
