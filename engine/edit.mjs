// The timeline of a footage video, edit.json, and every operation on it. The studio's buttons and the AI both come through apply().
import fs from 'fs';import crypto from 'crypto';import * as C from './config.mjs';import * as L from './lib.mjs';import {layout,lengthOf,at as findAt,clock} from './layout.mjs';
// A video with a script has the same timeline: its scenes are the clips and stay as the script says; what lies over them is in layers.json.
const film=n=>L.kind(n)==='footage',file=n=>L.dir(n)+(film(n)?'/edit.json':'/layers.json'),past=n=>L.dir(n)+(film(n)?'/edit-history.json':'/layers-history.json'),list=n=>L.dir(n)+'/media.json';
export const EMPTY={version:1,format:'wide',clips:[],over:[]};
const fpsOf=n=>+L.settings(n).fps||30;
// Project files can come from elsewhere or be written by an AI. What is read from them ends up in commands and in the page, so every value has to follow the same rules as an operation.
const good=(f,v)=>{try{return f(v)}catch{}},ID=/^[a-z]\d{1,9}$/,NAME=/^[a-z0-9-]{1,60}$/,sec=v=>num(v,-60,1e6,'time');
const keepOnly=(o,rules)=>{const r={};for(const [k,f] of Object.entries(rules))if(o[k]!==undefined&&o[k]!==null){const v=good(f,o[k]);if(v!==undefined)r[k]=v}return r};
export function tidy(e){const src=v=>pick(NAME.test(v),[true],'src')&&v,list=l=>(Array.isArray(l)?l:[]).filter(o=>o&&typeof o==='object'&&ID.test(o.id)),ref=v=>pick(ID.test(v),[true],'clip')&&v;
  const clips=list(e.clips).map(c=>({id:c.id,...keepOnly(c,{src,in:sec,out:sec,...CLIP})})).filter(c=>c.src&&c.out>c.in);
  const over=list(e.over).filter(o=>Object.hasOwn(OVER,o.type)).map(o=>({id:o.id,type:o.type,...keepOnly(o,{src,clip:ref,offset:v=>num(v,-60,1e6,'offset'),dur:v=>num(v,0,36000,'dur'),scene:v=>text(v,500,'scene'),...OVER[o.type],...(o.type==='voice'?{file:v=>pick(/^audio\/over\/[\w-]+\.wav$/.test(v),[true],'file')&&v,kind:v=>pick(v,['mic','upload','voice'],'kind')}:{})})})).filter(o=>o.dur!==undefined&&(!['picture','sound'].includes(o.type)||o.src)&&(!['title','voice'].includes(o.type)||o.text));
  return {version:Math.max(1,Math.floor(+e.version)||1),format:['wide','tall','both'].includes(e.format)?e.format:'wide',clips,over}}
export const tidyMedia=x=>Object.fromEntries(Object.entries(x&&typeof x==='object'?x:{}).filter(([k,m])=>NAME.test(k)&&m&&typeof m.file==='string'&&['video','image','audio'].includes(m.kind)).map(([k,m])=>{m={...m};for(const f of ['width','height','duration','fps'])if(m[f]!==undefined&&!(typeof m[f]==='number'&&Number.isFinite(m[f])&&m[f]>=0&&m[f]<1e7))delete m[f];return [k,m]}));
export function load(n){const e=tidy(C.readJson(file(n),{}));if(film(n))return {...e,fps:fpsOf(n)};const T=L.timings(n),clips=T.map((s,i)=>({id:'s'+(i+1),src:'scene',title:s.title,in:0,out:s.duration}));
  // Things stay with their scene when scenes are added, moved or renumbered
  const bare=t=>String(t).replace(/^\d+\.\s*/,''),over=clips.length?e.over.map(o=>{const c=clips.find(c=>o.scene&&bare(c.title)===bare(o.scene))||clips.find(c=>c.id===o.clip)||clips.at(-1);return {...o,clip:c.id}}):[];return {version:e.version,format:'wide',fps:fpsOf(n),clips,over}}
const store=(n,e)=>{const {fps,...x}=e;return film(n)?x:{version:e.version,over:e.over.map(o=>({...o,scene:e.clips.find(c=>c.id===o.clip)?.title}))}};
const back=(n,x)=>film(n)?x:{...load(n),over:x.over};
export const media=n=>tidyMedia(C.readJson(list(n),{}));
export const HELP=`Operations, as one JSON object or an array of them. They are applied together or not at all, and undone together.
Times are in seconds. "in" and "out" are places in the source; "time" is a place on the timeline.
  {"op":"add","src":"<media>","in":2,"out":6}       a clip at the end; or with "index":0, "before":"c3", "after":"c3"
  {"op":"set","id":"c1", ...}                       change a clip or anything placed over it:
      clip: in, out, speed (0.25 to 8), volume (dB; -60 = silent), fade (crossfade from the clip before, seconds),
            fit (fill, fit, blur), x and y (what stays visible, 0 to 1), zoom (1 to 4), stabilize (true), motion (photos: in, out, none)
  {"op":"split","id":"c1","time":12.5}              or "source": a second in the source
  {"op":"cut","id":"c1","from":3,"to":4.5}          remove this part of the source from the clip
  {"op":"move","id":"c4","index":0}                 or "before" / "after"
  {"op":"remove","id":"c2"}                         what was placed over the clip goes with it
  {"op":"title","text":"..","sub":"..","time":1,"dur":3}      pos (center, lower, top), size (0.4 to 2), color, chapter (a name for YouTube)
  {"op":"picture","src":"<media>","time":4,"dur":3}           a photo or a muted clip over the video: x, y, width (0 to 1), in, volume
  {"op":"voice","text":"..","time":4}                         voice-over; record it in the studio or generate it with "speak"
  {"op":"sound","src":"<media>","time":4}                     in, dur, volume
      placed things follow their clip: give "time", or "clip" and "offset"
  {"op":"format","value":"wide"}                    wide, tall or both
  {"op":"undo"}  {"op":"redo"}`;
const num=(v,a,b,what)=>{v=+v;if(!Number.isFinite(v)||v<a||v>b)throw Error(`${what} must be a number from ${a} to ${b}.`);return Math.round(v*1000)/1000};
const pick=(v,x,what)=>{if(!x.includes(v))throw Error(`${what} must be one of: ${x.join(', ')}.`);return v};
const text=(v,max,what)=>{v=String(v??'').trim();if(v.length>max)throw Error(`${what} is too long.`);return v};
const CLIP={speed:v=>num(v,.25,8,'speed'),volume:v=>num(v,-60,20,'volume'),fade:v=>num(v,0,5,'fade'),fit:v=>pick(v,['fill','fit','blur'],'fit'),x:v=>num(v,0,1,'x'),y:v=>num(v,0,1,'y'),zoom:v=>num(v,1,4,'zoom'),stabilize:v=>!!v,motion:v=>pick(v,['none','in','out'],'motion')};
const OVER={title:{text:v=>{v=text(v,300,'The title');if(!v)throw Error('The title is empty.');return v},sub:v=>text(v,400,'The second line'),pos:v=>pick(v,['center','lower','top'],'pos'),align:v=>pick(v,['left','center','right'],'align'),size:v=>num(v,.4,2,'size'),color:v=>{if(!/^#[0-9a-f]{6}$/i.test(v))throw Error('color looks like #ffcc00.');return v},shade:v=>!!v,chapter:v=>text(v,90,'The chapter')},
  picture:{x:v=>num(v,0,1,'x'),y:v=>num(v,0,1,'y'),width:v=>num(v,.05,1,'width'),in:v=>num(v,0,1e5,'in'),volume:v=>num(v,-60,20,'volume')},voice:{text:v=>text(v,2000,'The text'),volume:v=>num(v,-30,20,'volume')},sound:{in:v=>num(v,0,1e5,'in'),volume:v=>num(v,-60,20,'volume')}};
const newId=(e,p)=>{let k=1;const used=new Set([...e.clips,...e.over].map(x=>x.id));for(const x of used){const m=/^[a-z](\d+)$/.exec(x);if(m)k=Math.max(k,+m[1]+1)}return p+k};
function span(m,a,b,id){a=num(a,0,1e6,'in');b=num(b,0,1e6,'out');if(m.kind!=='image'){if(a>=m.duration)throw Error(`"${id}" is only ${m.duration.toFixed(1)} s long.`);b=Math.min(b,Math.floor(m.duration*1000)/1000)}if(b-a<.1)throw Error('A clip must be at least 0.1 s long.');return [a,b]}
const SCENES='The scenes follow the script: change SCRIPT.md and scenes.js instead. Titles, pictures and sounds can be placed over them.';
function change(e,M,q){const scripted=e.clips[0]?.src==='scene';if(scripted&&(['add','split','cut','move','format'].includes(q.op)||['set','remove'].includes(q.op)&&e.clips.some(c=>c.id===q.id)))throw Error(SCENES);if(scripted&&q.op==='voice')throw Error('What is said belongs in SCRIPT.md.');
  const clipAt=id=>{const i=e.clips.findIndex(c=>c.id===id);if(i<0)throw Error(`There is no clip "${id}". Clips: ${e.clips.map(c=>c.id).join(', ')||'none'}.`);return i},get=id=>{const m=M[id];if(!m)throw Error(`There is no media "${id}". Media: ${Object.keys(M).join(', ')||'none yet, add some first'}.`);return m};
  const spot=()=>{if(q.before!==undefined)return clipAt(q.before);if(q.after!==undefined)return clipAt(q.after)+1;if(q.index!==undefined)return Math.max(0,Math.min(e.clips.length,num(q.index,-1e4,1e4,'index')));return e.clips.length};
  const props=(o,rules)=>{for(const [k,v] of Object.entries(q)){if(['op','id','src','time','clip','offset','dur','index','before','after','type'].includes(k)||(k in o&&!rules[k]&&['in','out'].includes(k)))continue;if(!rules[k])throw Error(`"${k}" cannot be used here. Possible: ${Object.keys(rules).join(', ')}.`);if(v===null)delete o[k];else o[k]=rules[k](v)}};
  const anchor=o=>{if(q.time!==undefined){const l=layout(e),t=num(q.time,0,1e6,'time'),f=findAt(l,t);if(!f)throw Error('Add a clip first.');o.clip=f.clip.id;o.offset=Math.round((t-f.clip.start)*1000)/1000}else if(q.clip!==undefined||q.offset!==undefined){o.clip=q.clip??o.clip;clipAt(o.clip);o.offset=num(q.offset??o.offset??0,-60,1e5,'offset')}else if(!o.clip)throw Error('Say where: "time", or "clip" and "offset".')};
  const shift=(id,by,to)=>{for(const o of e.over)if(o.clip===id&&(to===undefined||o.offset>=by-1e-6)){o.offset=Math.max(0,Math.round((o.offset-by)*1000)/1000);if(to)o.clip=to}};
  const divide=(i,s)=>{const c=e.clips[i];if(s<=c.in+.1||s>=c.out-.1)throw Error(`The place to split must be inside the clip, from ${c.in} to ${c.out} s of its source.`);const b={...c,id:newId(e,'c'),in:s};delete b.fade;c.out=s;e.clips.splice(i+1,0,b);shift(c.id,lengthOf(c,e.fps),b.id);return b};
  const drop=id=>{e.clips.splice(clipAt(id),1);e.over=e.over.filter(o=>o.clip!==id)};
  switch(q.op){
    case 'add':{const m=get(q.src);if(m.kind==='audio')throw Error('Sound has no picture. Use "sound" to place it.');const [a,b]=span(m,q.in??0,q.out??(m.kind==='image'?(q.in??0)+4:m.duration),q.src),c={id:newId(e,'c'),src:q.src,in:a,out:b},i=spot();props(c,CLIP);e.clips.splice(i,0,c);return c.id}
    case 'set':{const i=e.clips.findIndex(c=>c.id===q.id);if(i>=0){const c=e.clips[i],was=c.in,sp=c.speed||1;if('in' in q||'out' in q)[c.in,c.out]=span(get(c.src),q.in??c.in,q.out??c.out,c.src);props(c,CLIP);if(c.in!==was)shift(c.id,(c.in-was)/sp);return c.id}
      const o=e.over.find(o=>o.id===q.id);if(!o)throw Error(`There is nothing called "${q.id}" on the timeline.`);const said=o.text;props(o,OVER[o.type]);if('time' in q||'clip' in q||'offset' in q)anchor(o);if('dur' in q&&o.type!=='voice')o.dur=num(q.dur,.1,3600,'dur');if(o.type==='voice'&&o.text!==said){delete o.file;delete o.kind;o.dur=guess(o.text)}return o.id}
    case 'split':{const i=q.id!==undefined?clipAt(q.id):findAt(layout(e),num(q.time,0,1e6,'time'))?.clip.index;if(i===undefined)throw Error('Add a clip first.');let s=q.source;if(s===undefined){const l=layout(e).clips[i];s=l.in+(num(q.time,0,1e6,'time')-l.start)*(l.speed||1)}return divide(i,num(s,0,1e6,'source')).id}
    case 'cut':{const c=e.clips[clipAt(q.id)],a=Math.max(c.in,num(q.from,0,1e6,'from')),b=Math.min(c.out,num(q.to,0,1e6,'to'));if(b<=a)throw Error('That part is not in the clip.');const left=a-c.in>.1,right=c.out-b>.1;if(!left&&!right){drop(c.id);return null}
      if(!left){shift(c.id,(b-c.in)/(c.speed||1));c.in=b;return c.id}if(!right){c.out=a;return c.id}const r=divide(clipAt(c.id),a);shift(r.id,(b-a)/(c.speed||1));r.in=b;return r.id}
    case 'move':{const [c]=e.clips.splice(clipAt(q.id),1);e.clips.splice(spot(),0,c);return c.id}
    case 'remove':{if(e.clips.some(c=>c.id===q.id))drop(q.id);else{const i=e.over.findIndex(o=>o.id===q.id);if(i<0)throw Error(`There is nothing called "${q.id}" on the timeline.`);e.over.splice(i,1)}return null}
    case 'format':e.format=pick(q.value,['wide','tall','both'],'format');return null;
    case 'title':case 'picture':case 'voice':case 'sound':{const o={id:newId(e,'o'),type:q.op};if(q.op==='picture'||q.op==='sound'){const m=get(q.src);if((m.kind==='audio')!==(q.op==='sound')&&!(q.op==='sound'&&m.audio))throw Error(q.op==='sound'?'This media has no sound.':'This media has no picture.');o.src=q.src;const rest=m.kind==='image'?4:Math.max(.1,m.duration-(+q.in||0));o.dur=num(q.dur??(q.op==='picture'?Math.min(4,rest):rest),.1,3600,'dur');if(m.kind!=='image')o.dur=Math.min(o.dur,rest)}
      if(q.op==='title'){if(q.text===undefined)throw Error('Give the title its "text".');o.dur=num(q.dur??3,.3,600,'dur')}if(q.op==='voice'){if(!String(q.text||'').trim())throw Error('Give the voice-over its "text".');o.dur=guess(q.text)}anchor(o);props(o,OVER[q.op]);e.over.push(o);return o.id}
    default:throw Error(`There is no operation "${q.op}".\n${HELP}`)}}
const guess=t=>Math.round(String(t).trim().split(/\s+/).length/140*60*1000)/1000;
const locked=(n,f)=>C.locked(L.dir(n)+'/.edit-lock',f);
export const changeMedia=(n,f)=>locked(n,()=>{const m=media(n),r=f(m);C.saveJson(list(n),m);return r});
// ops: one or many. version: the timeline the change was based on; if it is older than the current one, the change is refused.
export const apply=(n,ops,{version}={})=>locked(n,()=>{ops=Array.isArray(ops)?ops:[ops];if(!ops.length||ops.some(q=>!q||typeof q!=='object'))throw Error('Give an operation.\n'+HELP);
  const now=load(n),h=C.readJson(past(n),{undo:[],redo:[]});if(version!==undefined&&+version!==now.version)throw Object.assign(Error('The timeline was changed in the meantime. Look at it again, then repeat your change.'),{conflict:true});
  let e=structuredClone(now);const ids=[];
  if(ops[0].op==='undo'||ops[0].op==='redo'){const a=ops[0].op,b=a==='undo'?'redo':'undo';if(ops.length>1)throw Error(`Use "${a}" on its own.`);if(!h[a].length)throw Error(`There is nothing to ${a}.`);h[b].push(store(n,now));e=back(n,tidy(h[a].pop()))}
  else{const M=media(n);ops.forEach((q,i)=>{try{ids.push(change(e,M,q))}catch(x){throw Error(ops.length>1?`Operation ${i+1} (${q.op}): ${x.message}`:x.message)}});h.undo.push(store(n,now));h.undo=h.undo.slice(-200);h.redo=[]}
  e.version=now.version+1;C.saveJson(past(n),h);C.saveJson(file(n),store(n,e));return {ids,edit:{...e,fps:now.fps}}});
// Attach a recorded, uploaded or generated voice to a voice-over; not an undo step of its own
export const setVoice=(n,id,pcm,kind)=>locked(n,()=>{const e=load(n),o=e.over.find(o=>o.id===id&&o.type==='voice');if(!o)throw Error('There is no such voice-over.');if(pcm.length<L.RATE*.1)throw Error('There is no sound in it.');
  const f=`audio/over/${id}-${crypto.randomBytes(3).toString('hex')}.wav`;fs.mkdirSync(L.dir(n)+'/audio/over',{recursive:true});fs.writeFileSync(`${L.dir(n)}/${f}`,L.writeWav(pcm));const h=C.readJson(past(n),{undo:[],redo:[]});h.undo.push(structuredClone(store(n,e)));h.redo=[];o.file=f;o.kind=kind;o.dur=Math.round(pcm.length/L.RATE*1000)/1000;e.version++;C.saveJson(past(n),h);C.saveJson(file(n),store(n,e));return e});
export const canUndo=n=>{const h=C.readJson(past(n),{undo:[],redo:[]});return {undo:h.undo.length>0,redo:h.redo.length>0}};
export function describe(n){const e=load(n),l=layout(e),M=media(n),show=(o,k)=>k.filter(k=>o[k]!==undefined&&o[k]!=='').map(k=>`${k}=${typeof o[k]==='string'?JSON.stringify(o[k]):o[k]}`).join(' ');
  return [`Timeline of ${n}: ${clock(l.duration)}, format ${e.format}, version ${e.version}`,...l.clips.flatMap(c=>[`${clock(c.start)}-${clock(c.end)}  ${c.id}  ${c.src==='scene'?c.title:`${c.src} ${c.in}-${c.out}`} ${show(c,['speed','volume','fade','fit','x','y','zoom','stabilize','motion'])}${M[c.src]?.generated?' (generated)':''}`.trimEnd(),...l.over.filter(o=>o.clip===c.id).map(o=>`    ${clock(o.start)}-${clock(o.end)}  ${o.id}  ${o.type} ${show(o,['src','text','sub','pos','chapter','in','volume','width','x','y'])}${o.type==='voice'?(o.file?` (${{mic:'recorded',upload:'uploaded',voice:'generated'}[o.kind]})`:' (NO VOICE YET)'):''}`)]),...(l.clips.length?[]:['Empty. Add clips with: edit <video> \'{"op":"add","src":"<media>"}\''])].join('\n')}
