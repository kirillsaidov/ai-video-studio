import {panels} from '/studio/panels.js';import {settingsPage} from '/studio/settings.js';import {timeline} from '/studio/timeline.js';import {schedulePage} from '/studio/schedule.js';
const $=i=>document.getElementById(i),COUNT=3,PRE=.6; // countdown; seconds of sound kept from before the sentence
const mmss=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
let P=null,scene=0,line=0,pos=0,mode='idle',raf=0,ready=false,job=null; // mode: idle | play | count | record | save
async function api(url,opt={}){const r=await fetch('/api/'+url,opt);const x=await r.json().catch(()=>({error:'The studio did not answer.'}));if(!r.ok)throw Error(x.error);return x}
const post=(u,x)=>api(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x||{})});
const hint=(t,bad)=>{$('hint').textContent=t;$('hint').className=bad?'bad':''};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const S=()=>P?.scenes[scene],lineAt=t=>{let k=0;S().lines.forEach((l,i)=>{if(t>=l.start-.05)k=i});return k};

// ---------- pages
async function route(){
  if(mode!=='idle')stop(true);closeTerm();const page=/^#(settings|schedule)$/.exec(location.hash)?.[1];for(const k of ['settings','schedule'])$(k).hidden=k!==page;
  if(page){P=null;ready=false;$('home').hidden=$('work').hidden=true;document.title=(page==='settings'?'Settings':'Scheduled videos')+' · Video studio';return sheets[page].open()}
  const name=decodeURIComponent(location.hash.replace(/^#\/?/,''));P=null;ready=false;
  if(name)try{P=await api('projects/'+encodeURIComponent(name))}catch(e){location.hash='#/';return}
  film.stop();$('work').classList.toggle('footage',isFilm());document.querySelector('[data-view=record]').textContent=isFilm()?'Edit':'Record';view('record');$('home').hidden=!!name;$('work').hidden=!name;document.title=name?name+' · Video studio':'Video studio';
  if(!name)return home();
  if(isFilm()){$('title').textContent=P.name;document.querySelector('.tabs [data-kind=ai]').textContent=$('toggleterm').textContent=P.assistant;if(!$('work').classList.contains('noside'))openTerm(kind);try{await film.open()}catch(e){$('job').textContent=e.message}return pollJob()}
  const at=P.scenes.findIndex(s=>s.recorded.includes(null));scene=Math.max(0,at);line=Math.max(0,S()?.recorded.indexOf(null)??0);
  $('title').textContent=P.name;document.querySelector('.tabs [data-kind=ai]').textContent=$('toggleterm').textContent=P.assistant;$('mic').value=localStorage.mic||'';show();loadStage();if(!$('work').classList.contains('noside'))openTerm(kind);
  hint('Press R to record from the selected sentence. Press it again to stop.');pollJob();
}
async function home(){
  const x=await api('projects'),ul=$('cards');ul.replaceChildren();sheets.settings.hint($('setup'));sheets.schedule.hint($('making'));
  for(const p of x.projects){const li=el('li'),a=el('a');a.href='#/'+p.name;a.append(el('b','',p.name),el('span','dim',p.error?'':mmss(p.duration)),
    el('span',p.error?'bad':'dim',p.error||(p.kind?(p.final?'Video made. ':'')+`From footage, ${p.clips} clip${p.clips===1?'':'s'}`:(p.final?'Video made. ':'')+(p.recorded===p.lines?'All sentences recorded':`${p.recorded} of ${p.lines} sentences recorded`))),el('span','dim',p.repo||''));li.append(a);ul.append(li)}
  if(!x.projects.length)ul.append(el('li','empty','No videos yet. Create one, then ask the assistant to write its script with you.'));
  $('where').textContent='Saved in '+x.videos;
  $('nrepo').replaceChildren(new Option('None',''),...x.repos.map(r=>new Option(r,r)));$('repobox').hidden=!x.repos.length;
  $('nohint').textContent=x.repos.length?'Claude can read the repository when you plan the video.':'Set REPOS_DIR in .env to choose from your repositories here.';
}
const filmNew=()=>document.querySelector('[name=nkind]:checked').value==='film';document.querySelectorAll('[name=nkind]').forEach(r=>r.onchange=()=>{$('nformatbox').hidden=!filmNew();$('repobox').hidden=$('nohint').hidden=filmNew()});
$('new').onclick=()=>{$('nerr').textContent='';$('newbox').showModal();$('nname').focus()};
$('newbox').querySelector('form').onsubmit=async e=>{if(e.submitter?.value!=='yes')return;e.preventDefault();
  try{const {name}=await post('projects',{name:$('nname').value.trim(),repo:$('nrepo').value,...(filmNew()?{footage:true,format:$('nformat').value}:{})});$('newbox').close();$('nname').value='';location.hash='#/'+name}catch(e){$('nerr').textContent=e.message}};

// ---------- scenes and sentences
function show(){
  const nav=$('scenes'),keep=nav.scrollTop;nav.replaceChildren();
  P.scenes.forEach((s,i)=>{const n=s.recorded.filter(Boolean).length,d=el('div','scene'+(i===scene?' on':'')+(n===s.lines.length?' full':'')),b=el('button');
    b.append(el('span','',s.title),el('span','n',`${n}/${s.lines.length}`));b.onclick=()=>pick(i,Math.max(0,s.recorded.indexOf(null)));if(i===scene)b.setAttribute('aria-current','true');d.append(b);
    if(i===scene){const ul=el('ul','lines');s.lines.forEach((l,k)=>{const li=el('li',(s.recorded[k]?'done':'')+(k===line?' at':'')),x=el('button','',l.text);const kinds={mic:'Recorded',upload:'Uploaded',voice:'Generated voice',edit:'Edited'};x.title=(kinds[s.recorded[k]]||'Not recorded')+(s.pauses[k]?`, ${s.pauses[k]} s pause before`:'');if(s.recorded[k]&&s.recorded[k]!=='mic')x.append(el('small','',kinds[s.recorded[k]]));x.onclick=()=>pick(i,k);li.append(x);ul.append(li)});d.append(ul)}
    nav.append(d)});
  nav.scrollTop=keep;nav.querySelector('.at')?.scrollIntoView({block:'nearest'});
  const all=P.scenes.flatMap(s=>s.recorded),left=all.filter(x=>!x).length;$('total').textContent=mmss(P.duration);
  $('wpm').value=P.wpm;$('wpmout').textContent=P.wpm+' wpm';$('watch').hidden=!P.output.includes('final.mp4');
  $('make').disabled=!!left||job?.state==='running';$('make').title=left?`${left} sentence${left>1?'s':''} still to record`:'';buttons();
}
function buttons(){const idle=mode==='idle',rec=mode==='record'||mode==='count';document.body.classList.toggle('recording',rec);
  $('rec').querySelector('span').textContent=rec?'Stop':'Record';$('rec').disabled=!ready||mode==='play'||mode==='save';$('play').textContent=mode==='play'?'Stop':'Play';$('play').disabled=!ready||rec||mode==='save';
  $('undo').disabled=!idle||!S()?.canUndo;$('wpm').disabled=!idle;$('mic').disabled=!idle;const have=S()?.recorded[line];$('edit').disabled=$('remove').disabled=!idle||!have;$('upload').disabled=$('speak').disabled=!idle||!S()}
function mark(k){if(k===line)return;line=k;const li=$('scenes').querySelectorAll('.lines li');li.forEach((e,i)=>e.classList.toggle('at',i===k));li[k]?.scrollIntoView({block:'nearest'});buttons()}
function pick(i,k){if(mode==='play')stop();if(mode!=='idle')return;const other=i!==scene;scene=i;line=k;show();if(other)openScene();else{pos=S().lines[k].start;draw(pos)}}

// ---------- the picture: the video page itself, played live
const W=()=>$('stage').contentWindow;
function fit(){const v=$('view'),h=1380,k=Math.min(v.clientWidth/1920,v.clientHeight/h);const f=$('stage');f.style.height=h+'px';f.style.transform=`scale(${k})`;f.style.left=(v.clientWidth-1920*k)/2+'px';f.style.top=(v.clientHeight-h*k)/2+'px'}
new ResizeObserver(fit).observe($('view'));
function loadStage(){ready=false;buttons();$('stage').onload=()=>{W().document.body.classList.add('guide');openScene()};$('stage').src=`/engine/page.html?video=${P.name}&v=${P.look}`}
function openScene(){const p=$('problem');ready=false;
  try{if(!S())throw Error('SCRIPT.md has no scenes yet. Each one starts with a line like "## 1. Opening".');if(typeof W().load!=='function'||!W().eval('SCENES.length'))throw Error('scenes.js has an error, so there is nothing to show yet.');
    if(!W().eval('SCENES')[scene])throw Error(`scenes.js has no picture for "${S().title}" yet.`);W().TIMINGS=P.scenes;W().load(scene);pos=S().lines[line]?.start||0;W().draw(pos,true);ready=true;p.hidden=true}
  catch(e){p.textContent=e.message;p.hidden=false}
  clockAt(pos);buttons()}
function filmButtons(){const no=film.empty?'Add clips first.':film.problems.find(p=>/no voice yet|missing/.test(p))||'';$('total').textContent=mmss(P.duration);$('watch').hidden=!P.output.some(f=>f.startsWith('final'));$('make').disabled=!!no||job?.state==='running';$('make').title=no}
function refresh(x,k){if(x.kind==='footage'){P=x;filmButtons();film.reload();ui.show();return}const old=P;P=x;scene=Math.min(scene,Math.max(0,P.scenes.length-1));if(k!==undefined)line=k;line=Math.max(0,Math.min(line,(S()?.lines.length||1)-1));show();if(old.look!==P.look)loadStage();else openScene();ui.show()}
function clockAt(t){const b=P.scenes.slice(0,scene).reduce((a,s)=>a+s.duration,0);$('clock').textContent=mmss(b+Math.max(0,t));$('fill').style.width=Math.min(100,Math.max(0,t)/(S()?.duration||1)*100)+'%'}
function draw(t){if(!ready)return;W().draw(Math.max(0,t),true);clockAt(t)}
$('bar').onclick=e=>{if(mode!=='idle'||!ready)return;const r=$('bar').getBoundingClientRect();pos=(e.clientX-r.left)/r.width*S().duration;mark(lineAt(pos));draw(pos)};

// ---------- play with the recorded voice
const audio=new Audio();
async function play(){
  if(mode==='play')return stop();if(mode!=='idle'||!ready)return;if(pos>S().duration-.3)pos=0;mode='play';buttons();
  audio.src=`/api/projects/${P.name}/scenes/${scene+1}/voice?${Date.now()}`;const mine=audio.src;
  try{await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.onerror=()=>no(Error('The recording could not be played.'))});if(mode!=='play'||audio.src!==mine)return;audio.currentTime=pos;await audio.play()}catch(e){if(mode==='play'&&audio.src===mine){stop();hint(e.message,true)}return}
  const step=()=>{if(mode!=='play')return;pos=audio.currentTime;draw(pos);mark(lineAt(pos));if(audio.ended){if(scene<P.scenes.length-1){mode='idle';pick(scene+1,0);pos=0;if(ready)play()}else stop();return}raf=requestAnimationFrame(step)};step();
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
  if(mode==='count'||mode==='record')return finish();if(mode!=='idle'||!ready)return;mode='count';buttons();hint('Get ready.');let m;
  try{m=await openMic()}catch(e){mode='idle';buttons();return hint(e.message,true)}
  if(mode!=='count')return;
  const first=line,from=Math.max(0,S().lines[first].start-.35),t0=m.ctx.currentTime+COUNT;m.take=[];run={first,from,t0,version:P.version,loud:0};W().draw(from,true);clockAt(from);
  const step=()=>{if(mode!=='count'&&mode!=='record')return;const t=m.ctx.currentTime-t0;
    if(t<0)W().countdown(-t,first);else{if(mode==='count'){mode='record';hint('Recording. Press R to stop. You can continue from the same sentence.');buttons()}pos=from+t;draw(Math.min(pos,S().duration));mark(lineAt(pos));if(pos>=S().duration)return finish()}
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
    line=end?0:x.next;pos=end?0:S().lines[line].start;show();draw(pos);ui.show()}
  catch(e){mode='idle';line=r.first;show();hint(e.message,true)}
}
function stop(quiet){cancelAnimationFrame(raf);audio.pause();if(mic)mic.take=null;mode='idle';if(P&&!quiet){pos=Math.min(pos,S()?.duration||0);buttons()}}
$('rec').onclick=record;$('play').onclick=play;
$('undo').onclick=async()=>{try{refresh(await post(`projects/${P.name}/scenes/${scene+1}/undo`));hint('The last change to the voice in this scene was undone.')}catch(e){hint(e.message,true)}};
$('remove').onclick=async()=>{try{refresh(await post(`projects/${P.name}/scenes/${scene+1}/remove`,{lines:[line]}));hint('Removed. Undo brings it back.')}catch(e){hint(e.message,true)}};
$('wpm').oninput=()=>$('wpmout').textContent=$('wpm').value+' wpm';
$('wpm').onchange=async()=>{try{const some=P.scenes.some(s=>s.recorded.some(Boolean));refresh(await post(`projects/${P.name}/settings`,{wpm:+$('wpm').value}));if(some)hint('Sentences you already recorded keep their timing. To read one at the new pace, remove its recording first.')}catch(e){hint(e.message,true)}};
addEventListener('keydown',e=>{if(isFilm()&&!$('film').hidden&&!document.querySelector('dialog[open]')&&!e.target.closest('#term,select,textarea,input:not([type=range])')){if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();return film.undo(e.shiftKey)}if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target.matches('input')&&e.code.startsWith('Arrow')))film.key(e);return}
  if(!P||isFilm()||$('center').hidden||e.ctrlKey||e.metaKey||e.altKey||e.repeat||document.querySelector('dialog[open]')||e.target.closest('#term,select,textarea,input:not([type=range])'))return;
  if(e.code==='KeyR'){e.preventDefault();record()}else if(e.code==='Space'){e.preventDefault();mode==='count'||mode==='record'?finish():play()}
  else if((e.code==='ArrowDown'||e.code==='ArrowUp')&&mode==='idle'&&S()&&e.target.id!=='wpm'){e.preventDefault();pick(scene,Math.max(0,Math.min(S().lines.length-1,line+(e.code==='ArrowDown'?1:-1))))}});
addEventListener('beforeunload',e=>{if(mode==='record'||mode==='save')e.preventDefault()});

// ---------- reload when Claude or an editor changes the script or the scenes
setInterval(async()=>{if(!P||mode!=='idle')return;const n=P.name;try{const {version}=await api(`projects/${n}/version`);if(P?.name!==n||mode!=='idle'||version===P.version)return;const x=await api('projects/'+n);if(P?.name!==n||mode!=='idle')return;if(document.querySelector('dialog[open]')||ui.busy()||isFilm()&&film.busy)return;refresh(x)}catch{}},1500);

// ---------- make the video
let jobTimer=0,started=false;
async function pollJob(){clearTimeout(jobTimer);try{const old=job;job=await api('job');const fresh=job&&job.state!=='running'&&(old?old.id===job.id&&old.state==='running'||old.id!==job.id:started);started=false;const j=$('job'),mine=job&&job.project===P?.name;$('stopjob').hidden=job?.state!=='running';j.className=job?.state==='failed'&&mine?'bad':'';
    j.textContent=!job?'':job.state==='running'?`${mine?'':job.project+': '}${job.text} ${Math.round(job.p*100)}%`:mine&&job.state==='failed'?job.error:mine&&job.state==='stopped'?'Canceled.':'';
    if(P&&fresh){if(mine&&mode==='idle')refresh(await api('projects/'+P.name));else isFilm()?filmButtons():show();if(mine)ui.done(job);if(mine&&job.state==='done'&&job.cmd==='final'&&mode==='idle')watch()}
    if(P&&job?.state==='running'){$('make').disabled=true;jobTimer=setTimeout(pollJob,700)}}catch{jobTimer=setTimeout(pollJob,2000)}}
$('make').onclick=async()=>{try{await post(`projects/${P.name}/render`,{cmd:'final'});pollJob()}catch(e){hint(e.message,true)}};
const isFilm=()=>P?.kind==='footage';
$('stopjob').onclick=async()=>{await api('job',{method:'DELETE'});pollJob()};
function watch(){const v=$('player').querySelector('video');v.src=`/videos/${P.name}/output/final.mp4?${P.finalAt}`;const f=$('files');f.replaceChildren(el('span','dim',P.path+'/output/ '));for(const x of P.output){const a=el('a','','Download '+x);a.href=`/videos/${P.name}/output/${x}`;a.download=x==='final.mp4'?P.name+'.mp4':x;f.append(a)}if(!$('player').open)$('player').showModal()}
$('watch').onclick=()=>{if(mode==='play')stop();film.stop();watch()};$('closeplayer').onclick=()=>$('player').close();$('player').onclose=()=>$('player').querySelector('video').pause();

// ---------- Claude Code and a terminal
let ws=null,xt=null,fitter=null,kind='ai';
function closeTerm(){if(ws){ws.onclose=null;ws.close();ws=null}xt?.dispose();xt=null}
function openTerm(k){closeTerm();kind=k;document.querySelectorAll('.tabs [data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===k));$('restart').hidden=true;
  xt=new Terminal({fontFamily:'JB, monospace',fontSize:13,cursorBlink:true,scrollback:8000,theme:{background:'#0b0e15',foreground:'#dfe4ee',cursor:'#f0c36a',selectionBackground:'#3a4767'}});fitter=new FitAddon.FitAddon();xt.loadAddon(fitter);xt.open($('term'));fitter.fit();
  const s=ws=new WebSocket(`ws://${location.host}/term?${new URLSearchParams({project:P.name,kind:k,cols:xt.cols,rows:xt.rows})}`),t=xt,tell=x=>s.readyState===1&&s.send(JSON.stringify(x));
  s.onmessage=e=>t.write(e.data);s.onopen=()=>tell({cols:t.cols,rows:t.rows});t.onData(d=>tell({d}));t.onResize(({cols,rows})=>tell({cols,rows}));s.onclose=()=>{if(ws===s)$('restart').hidden=false}}
new ResizeObserver(()=>{if(xt&&$('term').clientWidth>40)fitter.fit()}).observe($('term'));
document.querySelectorAll('.tabs [data-kind]').forEach(b=>b.onclick=()=>{openTerm(b.dataset.kind);xt.focus()});$('restart').onclick=()=>{openTerm(kind);xt.focus()};
function side(on){$('work').classList.toggle('noside',!on);$('toggleterm').setAttribute('aria-pressed',on);localStorage.side=on?'1':'0';if(on&&P&&!xt)openTerm(kind);if(!on)closeTerm()}
$('toggleterm').onclick=()=>side($('work').classList.contains('noside'));
const width=w=>$('work').style.setProperty('--side',Math.max(280,Math.min(innerWidth-620,w))+'px');
$('grip').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);e.target.onpointermove=m=>width(innerWidth-m.clientX);e.target.onpointerup=u=>{e.target.onpointermove=null;localStorage.width=innerWidth-u.clientX}};
if(localStorage.width)width(+localStorage.width);if(localStorage.side==='0')side(false);
const film=timeline({$,el,api,post,job:()=>{started=true;return pollJob()},get P(){return P},took(x){P=x},changed(){filmButtons()},generate(o){ui.speakOver(o)},async mic(){return openMic()}});
const ui=panels({$,el,api,post,hint,mmss,refresh,pollJob,watch,get P(){return P},get scene(){return scene},get line(){return line},stop:()=>{if(mode==='play')stop()}});
const sheets={settings:settingsPage({$,el,api,post}),schedule:schedulePage({$,el,api,post})};
addEventListener('hashchange',route);document.fonts.load('13px JB').finally(route);

// ---------- Record, Music, Publish
function view(v){if(mode==='play')stop();if(mode!=='idle')return;film.stop();$('film').hidden=!isFilm()||v!=='record';$('center').hidden=isFilm()||v!=='record';$('scenes').hidden=isFilm();$('scenes').inert=v!=='record';for(const k of ['pictures','music','publish'])$(k).hidden=v!==k;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-selected',b.dataset.view===v));ui.show()}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view));
