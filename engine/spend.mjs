// Every paid request goes through paid(): it is compared with your limits first, and its cost is written down afterwards.
import fs from 'fs';import crypto from 'crypto';import * as C from './config.mjs';
const FILE=C.DATA+'/spending.jsonl',LOCK=C.DATA+'/spending.lock';
export const money=x=>x===null||x===undefined?'unknown':x===0?'$0':x<.01?'less than $0.01':'$'+x.toFixed(2);
const locked=f=>C.locked(LOCK,f);
const write=x=>fs.appendFileSync(FILE,JSON.stringify({at:new Date().toISOString(),...x})+'\n');
export function entries(){let t='';try{t=fs.readFileSync(FILE,'utf8')}catch{}const m=new Map();for(const l of t.split('\n'))try{const x=JSON.parse(l);m.set(x.id,{...m.get(x.id),...x,at:m.get(x.id)?.at||x.at})}catch{}return [...m.values()]}
const month=d=>{d=new Date(d);return d.getFullYear()*12+d.getMonth()};
export function totals(project){const now=month(Date.now());let video=0,all=0;for(const e of entries()){if(e.project===project)video+=e.usd||0;if(month(e.at)===now)all+=e.usd||0}return {video,month:all}}
export const unattended=()=>process.env.STUDIO_RUN==='1';
export function limits(){const run=process.env.STUDIO_LIMIT;return {video:unattended()?(run!==undefined&&run!==''?+run:C.get('limits.video')??0):C.get('limits.video'),month:C.get('limits.month')}}
export const status=project=>({...totals(project),limits:limits()});
// What stands in the way of spending this much, or ''
export function refusal(project,usd){const t=totals(project),l=limits();
  if(usd===null)return unattended()?'The price of this is not known in advance, so a person has to approve it.':'';
  if(l.video!==null&&t.video+usd>l.video+1e-9)return `This would cost about ${money(usd)}. ${money(t.video)} of this video's ${money(l.video)} limit is already used.`;
  if(l.month!==null&&t.month+usd>l.month+1e-9)return `This would cost about ${money(usd)}. ${money(t.month)} of this month's ${money(l.month)} limit is already used.`;
  return ''}
export const reserve=(project,what,usd)=>locked(()=>{const no=refusal(project,usd);if(no)throw Object.assign(Error(no),{limit:true});const id=crypto.randomUUID();write({id,project,what,usd:usd??0,state:'open'});return id});
export const settle=async(id,usd,about)=>id&&locked(()=>write({id,...(usd===null||usd===undefined?{}:{usd}),state:usd===null||usd===undefined?'estimated':'known',...(about||{})}));
export const release=id=>locked(()=>write({id,usd:0,state:'failed'}));
// run() returns {cost, value}; cost null = the service did not say, so the estimate stays
export async function paid({project,what,estimate},run){const id=await reserve(project,what,estimate);let r;try{r=await run()}catch(e){if(!e.charged)await release(id);throw e}await settle(id,r.cost);return r.value}
