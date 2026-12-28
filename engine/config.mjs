// Settings and keys for the whole studio. This list makes the Settings page, `node video.mjs settings` and what the AI reads.
// Files in DATA_DIR: settings.json, keys.json (readable only by you). A video's project.json can override pace, voice and music.
import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
if(fs.existsSync(ROOT+'/.env'))process.loadEnvFile(ROOT+'/.env'); // variables already set win
export const place=(v,d)=>path.resolve(ROOT,(v||d).replace(/^~(?=\/|$)/,process.env.HOME||'~'));
export const DATA=place(process.env.DATA_DIR,'data');
export const readJson=(f,d)=>{try{return JSON.parse(fs.readFileSync(f))}catch{return d}};
export const saveJson=(f,x,mode)=>{fs.mkdirSync(path.dirname(f),{recursive:true});const t=`${f}.${process.pid}.tmp`;fs.writeFileSync(t,JSON.stringify(x,null,1)+'\n',mode?{mode}:{});fs.renameSync(t,f)};

// Only one process at a time changes a file. A lock left behind by a crash is removed after ten seconds.
export async function locked(d,f){fs.mkdirSync(path.dirname(d),{recursive:true});for(;;){try{fs.mkdirSync(d);break}catch(e){if(e.code!=='EEXIST')throw e;const s=fs.statSync(d,{throwIfNoEntry:false});if(s&&Date.now()-s.mtimeMs>10000){try{fs.rmdirSync(d)}catch{}continue}await new Promise(r=>setTimeout(r,20+Math.random()*30))}}try{return f()}finally{try{fs.rmdirSync(d)}catch{}}}
export const GROUPS={assistant:'AI assistant',voice:'Voice',listen:'Speech recognition',images:'Images',video:'Video clips',music:'Music',limits:'Spending',schedule:'Scheduled videos',general:'General'};
// type: text | number | choice | yes. A number may be empty when `empty` says what that means. pick = the list of models that fits.
export const SETTINGS=[
  {name:'assistant.tool',type:'choice',options:{claude:'Claude Code',opencode:'opencode'},default:'claude',label:'Assistant',help:'Works in the panel and makes scheduled videos.'},
  {name:'assistant.model',type:'text',default:'',pick:'chat',label:'Model for opencode',help:'An OpenRouter model. It must be able to see images, or it cannot check pictures and footage. Claude Code uses its own model setting.'},
  {name:'voice.source',type:'choice',options:{own:'My own recordings',elevenlabs:'ElevenLabs',openrouter:'OpenRouter'},default:'own',label:'Voice',help:'What new videos use. You can still record or generate any single sentence.'},
  {name:'voice.model',type:'text',default:'',pick:'voice',label:'Voice model',help:'Used with a generated voice.'},
  {name:'voice.voice',type:'text',default:'',pick:'voices',label:'Which voice',help:'With ElevenLabs, your own cloned voices are listed first.'},
  {name:'voice.speed',type:'number',min:.7,max:1.2,step:.05,default:1,label:'Speaking speed',help:'1 is normal.'},
  {name:'listen.provider',type:'choice',options:{off:'Off',vosk:'Vosk, free, on this computer',openrouter:'OpenRouter, paid'},default:'off',label:'Speech recognition',help:'Finds out what people say in your footage. Recording from a script never uses it.'},
  {name:'listen.model',type:'text',default:'',pick:'listen',label:'Model for OpenRouter',help:'Only models that return the time of every word are listed, because cutting needs it.'},
  {name:'listen.language',type:'choice',options:{auto:'Detect',en:'English',ru:'Russian',kz:'Kazakh'},default:'auto',label:'Language in footage',help:'With Vosk, detection tries every language you downloaded and keeps the best match.'},
  {name:'images.model',type:'text',default:'',pick:'images',label:'Image model',help:'Used for illustrations and thumbnails, only when asked.'},
  {name:'video.model',type:'text',default:'',pick:'video',label:'Video model',help:'Used for generated clips, only when asked.'},
  {name:'music.style',type:'choice',options:{none:'No music',ambient:'Ambient',lofi:'Lofi',calm:'Calm',energetic:'Energetic'},default:'none',label:'Music for scheduled videos',help:'A simple free track made on this computer.'},
  {name:'music.level',type:'number',min:-30,max:-6,step:1,default:-14,label:'Music level',help:'In dB, compared with the voice.'},
  {name:'limits.video',type:'number',min:0,max:10000,step:.5,default:null,empty:'No limit while you work. Scheduled videos spend nothing.',label:'Limit for one video, in US dollars',help:'Counts everything spent on that video.'},
  {name:'limits.month',type:'number',min:0,max:100000,step:1,default:null,empty:'No monthly limit',label:'Limit for one month, in US dollars',help:'Counts all videos.'},
  {name:'limits.elevenlabs',type:'number',min:0,max:100,step:.01,default:null,empty:'Unknown. Scheduled videos cannot use ElevenLabs.',label:'Your ElevenLabs price for 1,000 characters, in US dollars',help:'ElevenLabs does not report what a request costs. Divide your plan\'s price by its characters.'},
  {name:'schedule.on',type:'yes',default:false,label:'Allow scheduled videos',help:'An AI works without asking you first: it writes files in its video and runs the studio\'s commands.'},
  {name:'schedule.web',type:'yes',default:false,label:'Let scheduled videos read websites',help:'Useful for research. A website could contain text that misleads the AI.'},
  {name:'schedule.attempts',type:'number',min:1,max:10,step:1,default:3,label:'Attempts for each stage',help:'After that it asks you.'},
  {name:'schedule.hours',type:'number',min:.25,max:48,step:.25,default:4,label:'Time limit in hours',help:'For one scheduled video.'},
  {name:'pace',type:'number',min:90,max:220,step:5,default:140,label:'Reading pace for new videos, in words per minute',help:'Each video can have its own.'},
].map(s=>({...s,group:GROUPS[s.name.split('.')[0]]?s.name.split('.')[0]:'general'}));
export const PURPOSES={assistant:'AI assistant',voice:'Voice',listen:'Speech recognition',images:'Images',video:'Video clips'};
export const KEYS=[
  {name:'openrouter',label:'OpenRouter',env:'OPENROUTER_API_KEY',help:'One key for everything below, unless you add a separate one.'},
  ...Object.entries(PURPOSES).map(([p,t])=>({name:'openrouter.'+p,label:`OpenRouter, only for: ${t}`,group:p,help:'Optional. A separate key can have its own spending limit at OpenRouter.'})),
  {name:'elevenlabs',label:'ElevenLabs',env:'ELEVENLABS_API_KEY',help:'For voices, including your own cloned voice, and composed music.'},
  {name:'anthropic',label:'Anthropic',env:'ANTHROPIC_API_KEY',help:'Optional. Without it, log in once inside the Claude Code panel.'},
];
const FILE=DATA+'/settings.json',SECRET=DATA+'/keys.json';
const find=n=>{const s=SETTINGS.find(s=>s.name===n);if(!s)throw Error(`There is no setting called "${n}". Run "node video.mjs settings" to see them.`);return s};
const stored=()=>readJson(FILE,{});
export const get=n=>stored()[n]??find(n).default;
export const all=()=>{const x=stored();return SETTINGS.map(s=>({...s,value:x[s.name]??s.default,changed:s.name in x}))};
export function set(n,v){const s=find(n);
  if(v===null||v===undefined||v===''&&s.type!=='text'){if(s.type==='number'&&!s.empty&&v!==null&&v!=='')throw Error(`${s.label}: enter a number.`);v=null}
  else if(s.type==='number'){v=typeof v==='string'?+v.replace(',','.'):+v;if(!Number.isFinite(v)||v<s.min||v>s.max)throw Error(`${s.label}: enter a number from ${s.min} to ${s.max}.`)}
  else if(s.type==='yes'){if(![true,false,'yes','no','true','false'].includes(v))throw Error(`${s.label}: use yes or no.`);v=v===true||v==='yes'||v==='true'}
  else if(s.type==='choice'){if(!Object.hasOwn(s.options,v))throw Error(`${s.label}: choose one of ${Object.keys(s.options).join(', ')}.`)}
  else{v=String(v).trim();if(v.length>200||/[\x00-\x1f]/.test(v))throw Error(`${s.label}: this text cannot be used.`)}
  const x=stored();if(v===null)delete x[n];else x[n]=v;saveJson(FILE,x);return get(n)}

// ---- keys: only the studio's own requests ever see them in full
const secret=()=>readJson(SECRET,{});
export function setKey(n,v){if(!KEYS.some(k=>k.name===n))throw Error('There is no key called "'+n+'". Keys: '+KEYS.map(k=>k.name).join(', '));
  v=String(v||'').trim();if(v&&(!/^[\x21-\x7e]{8,400}$/.test(v)))throw Error('This does not look like a key. Copy it again, without spaces.');
  const x=secret();if(v)x[n]=v;else delete x[n];saveJson(SECRET,x,0o600)}
const own=n=>secret()[n]||process.env[KEYS.find(k=>k.name===n)?.env]||'';
export const key=(service,purpose)=>(service==='openrouter'&&purpose&&secret()['openrouter.'+purpose])||own(service);
export const keys=()=>{const x=secret();return KEYS.map(k=>{const v=x[k.name]||(k.env&&process.env[k.env])||'';return {name:k.name,label:k.label,help:k.help,group:k.group,set:!!v,ends:v?v.slice(-4):'',from:x[k.name]?'settings':v?'.env':''}})};
export const hide=t=>{t=String(t);for(const v of [...Object.values(secret()),...KEYS.map(k=>k.env&&process.env[k.env])])if(v&&v.length>7)t=t.split(v).join('[key]');return t};
