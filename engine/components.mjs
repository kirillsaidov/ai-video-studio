// Optional parts of the studio. Nothing here is downloaded until someone chooses it, in Settings or with `node video.mjs components add <name>`.
import fs from 'fs';import path from 'path';import {execFile,spawn,execFileSync} from 'child_process';import crypto from 'crypto';import * as C from './config.mjs';
const BASE=C.DATA+'/components',ARCH=process.arch==='arm64'?'aarch64':'x86_64',LDC='1.43.0',VOSK=process.env.VOSK_URL||'https://alphacephei.com/vosk/models';
const MB=1e6,where=n=>`${BASE}/${n}`;
const model=(lang,label,size,file,bytes)=>({name:`vosk-${lang}-${size}`,group:'listen',label:`Vosk ${label}, ${size}`,bytes,help:size==='small'?'Fast. Good for clear speech close to the microphone.':'More accurate. Uses several GB of memory while it listens.',lang,size,file});
export const LIST=[
  {name:'claude',group:'assistant',label:'Claude Code',bytes:240*MB,about:true,help:'Works with a Claude plan or an Anthropic key.',bin:'claude',npm:'@anthropic-ai/claude-code'},
  {name:'opencode',group:'assistant',label:'opencode',bytes:160*MB,about:true,help:'Works with your OpenRouter key and any model there.',bin:'opencode',npm:'@opencode/cli'},
  {name:'ldc',group:'general',label:'D compiler',bytes:ARCH==='x86_64'?98222080:90*MB,about:ARCH!=='x86_64',help:'Compiles and runs the D code shown in videos.',bin:'ldc2'},
  {name:'vosk',group:'listen',label:'Vosk',bytes:12*MB,about:true,help:'Free speech recognition on this computer. It also needs at least one language below.'},
  model('en','English','small','vosk-model-small-en-us-0.15',41205931),model('en','English','large','vosk-model-en-us-0.22',1913365522),
  model('ru','Russian','small','vosk-model-small-ru-0.22',46236750),model('ru','Russian','large','vosk-model-ru-0.42',1937602113),
  model('kz','Kazakh','small','vosk-model-small-kz-0.42',59697294),model('kz','Kazakh','large','vosk-model-kz-0.42',1402452122),
];
const bins=()=>[`${where('claude')}/node_modules/.bin`,`${where('opencode')}/node_modules/.bin`,`${where('ldc')}/bin`,...(fs.existsSync(C.ROOT+'/toolchain')?fs.readdirSync(C.ROOT+'/toolchain').sort().reverse().map(d=>`${C.ROOT}/toolchain/${d}/bin`):[])].filter(d=>fs.existsSync(d));
export const PATH=()=>[...bins(),process.env.PATH].join(':');
export const findBin=b=>PATH().split(':').map(d=>path.join(d,b)).find(f=>{try{fs.accessSync(f,fs.constants.X_OK);return fs.statSync(f).isFile()}catch{return false}});
const ours=c=>fs.existsSync(where(c.name)+'/.done');
export const installed=n=>{const c=LIST.find(c=>c.name===n);return !!c&&(ours(c)||!!(c.bin&&findBin(c.bin)))};
export const list=()=>LIST.map(({file,npm,bin,...c})=>({...c,installed:installed(c.name),ours:ours(c)}));
export const voskModels=()=>LIST.filter(c=>c.lang&&ours(c)).map(c=>({lang:c.lang,size:c.size,dir:where(c.name)}));
export const voskPython=()=>installed('vosk')?where('vosk')+'/bin/python':null;
const run=(cmd,args,opt={})=>new Promise((ok,no)=>{let e='';const c=spawn(cmd,args,{...opt,stdio:['ignore','pipe','pipe']});c.stdout.on('data',()=>{});c.stderr.on('data',d=>e=(e+d).slice(-3000));c.on('error',x=>no(Error(x.code==='ENOENT'?`${cmd} is not installed.`:x.message)));c.on('close',k=>k?no(Error(e.trim().split('\n').slice(-4).join('\n')||`${cmd} failed.`)):ok())});
// npm would download all four Linux builds of opencode. This is the one its own installer would use.
async function onlyBuild(name){const v=(await new Promise((ok,no)=>execFile('npm',['view',name,'version'],(e,o)=>e?no(Error('The download could not start. Check the internet connection.')):ok(o)))).trim();if(!/^\d+\.\d+\.\d+[\w.-]*$/.test(v))throw Error('The newest version could not be read. Try again.');
  const musl=!process.report.getReport().header.glibcVersionRuntime,old=process.arch==='x64'&&!/\bavx2\b/.test(fs.readFileSync('/proc/cpuinfo','utf8'));return [`${name}@${v}`,`${name}-linux-${process.arch}${old?'-baseline':''}${musl?'-musl':''}@${v}`]}
async function fetchFile(url,file,{bytes,sha,tick}){let r;try{r=await fetch(url)}catch{throw Error('The download could not start. Check the internet connection.')}if(!r.ok)throw Error(`The download failed (${r.status}).`);
  const size=+r.headers.get('content-length')||bytes,h=crypto.createHash('sha256'),o=fs.createWriteStream(file);let n=0;
  try{for await(const b of r.body){h.update(b);n+=b.length;if(!o.write(b))await new Promise(r=>o.once('drain',r));tick(n/size)}}catch{throw Error('The download was interrupted. Try again.')}finally{await new Promise(r=>o.end(r))}
  if(bytes&&n!==bytes)throw Error('The downloaded file has a different size than expected, so it was not used.');if(sha&&h.digest('hex')!==sha)throw Error('The downloaded file does not match its checksum, so it was not used.')}
export async function add(n,progress=()=>{}){
  const c=LIST.find(c=>c.name===n);if(!c)throw Error('Components: '+LIST.map(c=>c.name).join(', '));if(ours(c))return;
  fs.mkdirSync(BASE,{recursive:true});for(const d of fs.readdirSync(BASE)){const p=+/^\.new-.*-(\d+)$/.exec(d)?.[1];if(!p)continue;let alive=p!==process.pid;try{process.kill(p,0)}catch(e){alive=e.code==='EPERM'}if(!alive)fs.rmSync(`${BASE}/${d}`,{recursive:true,force:true})} // left by an interrupted download
  const st=fs.statfsSync(BASE),need=c.bytes*(c.lang?2.6:c.name==='ldc'?7:3);if(st.bavail*st.bsize<need)throw Error(`There is not enough free space. ${c.label} needs about ${(need/1e9).toFixed(1)} GB while it is being set up.`);
  const tmp=`${BASE}/.new-${n}-${process.pid}`,say=(p,t)=>{const k=t+Math.round(p*100);if(k!==last){last=k;progress(p,`${t} ${c.label}`)}};let last;fs.mkdirSync(tmp);
  try{
    if(c.npm){say(.1,'Downloading');fs.writeFileSync(tmp+'/package.json','{"private":true}');const npm=(...a)=>run('npm',[...a,'--no-audit','--no-fund','--loglevel=error','--cache',tmp+'/.npm'],{cwd:tmp});
      if(n==='opencode'&&process.platform==='linux')await npm('install','--omit=optional',...await onlyBuild(c.npm));else await npm('install',c.npm);fs.rmSync(tmp+'/.npm',{recursive:true,force:true})}
    else if(n==='ldc'){const f=`ldc2-${LDC}-linux-${ARCH}.tar.xz`,u=`https://github.com/ldc-developers/ldc/releases/download/v${LDC}`,s=await fetch(`${u}/ldc2-${LDC}.sha256sums.txt`).then(r=>r.ok?r.text():'',()=>''),sha=s.split('\n').find(l=>l.trim().endsWith(f))?.split(/\s+/)[0];if(!sha)throw Error('The checksum list could not be downloaded. Try again.');
      await fetchFile(`${u}/${f}`,tmp+'/a.tar.xz',{sha,tick:p=>say(p*.85,'Downloading')});say(.88,'Unpacking');await run('tar',['-xJf',tmp+'/a.tar.xz','-C',tmp,'--strip-components=1']);fs.rmSync(tmp+'/a.tar.xz')}
    else if(n==='vosk'){fs.rmdirSync(tmp);say(.1,'Setting up');const d=where(n);fs.rmSync(d,{recursive:true,force:true}); // a Python environment cannot be moved after it is made
      try{await run('python3',['-m','venv',d]);say(.4,'Downloading');await run(d+'/bin/pip',['install','--disable-pip-version-check','--no-input','--no-deps','--require-hashes','-r',C.ROOT+'/engine/vosk-requirements.txt']);await run(d+'/bin/python',['-I','-c','import vosk'])}catch(e){fs.rmSync(d,{recursive:true,force:true});throw e}
      fs.writeFileSync(d+'/.done',new Date().toISOString());return progress(1,'Done')}
    else{await fetchFile(`${VOSK}/${c.file}.zip`,tmp+'/a.zip',{bytes:process.env.VOSK_URL?0:c.bytes,tick:p=>say(p*.85,'Downloading')});say(.88,'Unpacking');await run('python3',['-I','-m','zipfile','-e',tmp+'/a.zip',tmp+'/x']);fs.rmSync(tmp+'/a.zip');
      const d=fs.readdirSync(tmp+'/x');if(d.length!==1||!fs.existsSync(`${tmp}/x/${d[0]}/am`)&&!fs.existsSync(`${tmp}/x/${d[0]}/final.mdl`))throw Error('The downloaded model is not complete.');for(const f of fs.readdirSync(`${tmp}/x/${d[0]}`))fs.renameSync(`${tmp}/x/${d[0]}/${f}`,`${tmp}/${f}`);fs.rmSync(tmp+'/x',{recursive:true})}
    fs.writeFileSync(tmp+'/.done',new Date().toISOString());fs.rmSync(where(n),{recursive:true,force:true});fs.renameSync(tmp,where(n));progress(1,'Done')
  }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e}}
export function remove(n){const c=LIST.find(c=>c.name===n);if(!c)throw Error('Components: '+LIST.map(c=>c.name).join(', '));if(!ours(c))throw Error(installed(n)?`${c.label} was installed outside the studio, so the studio does not remove it.`:`${c.label} is not installed.`);fs.rmSync(where(n),{recursive:true,force:true})}
export const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':Math.round(b/1e6)+' MB';
