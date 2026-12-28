// The AI assistants the studio can start: in the panel next to a video, or on their own for scheduled videos.
// To add another one (Codex is planned), add an entry with the same four functions.
import path from 'path';import fs from 'fs';import {spawn} from 'child_process';import * as C from './config.mjs';import * as K from './components.mjs';import * as L from './lib.mjs';import * as Styles from './styles.mjs';
const V=()=>`node ${C.ROOT}/video.mjs`;
const readable=()=>[L.reposDir(),L.footage()].filter(d=>d&&fs.existsSync(d)).map(d=>path.resolve(d));
const rules=(n,repo,film)=>`${L.reposDir()&&!film?` Look into ${repo?`the repository "${repo}", which the video is about,`:"the user's repositories"} with "${V()} repo ${n} files|search|read|copy"; there is no other access.`:''} In the shell only the studio's commands and simple reading commands such as ls, cat and grep are allowed, one at a time and without redirecting output. "check" compiles and runs D code.`;
// The rules of the chosen video style travel with every task. Its example is read with a command, because your own styles are in the private data folder.
const styleOf=n=>{const s=Styles.load(L.settings(n).style||'studio'),r=Styles.rules(s.name).trim();return ` The user chose the video style "${s.label}" for this project; follow its rules, they come before the general advice in the skills.${fs.existsSync(s.dir+'/example')?` See a finished example with: ${V()} do styles.read '{"style":"${s.name}"}'.`:''}${r?`\n<style-rules>\n${r}\n</style-rules>\n`:''}`};
export function context(n,alone){const repo=L.settings(n).repo,film=L.kind(n)==='footage';
  return `You are running inside the video studio, a local web app, with the video project "${n}" open. Its folder is the current directory. ${film?'It is a video made from footage: its timeline is edit.json. Change it only with "'+V()+' edit", so the user can undo your changes.':'The studio shows SCRIPT.md and scenes.js live and reloads them when they change.'} Everything the user can do in the studio you can do with "${V()} <command>"; run it without a command to see them all. Commands that cost money tell you the price first: ask the user, then add --yes. Skills are in ${C.ROOT}/.claude/skills, rules in ${C.ROOT}/CLAUDE.md.${styleOf(n)}${alone?rules(n,repo,film)+(alone==='chat'?' The user reads your answers in a chat and cannot see your work, so say in a few plain sentences what you did and what they can look at. If you need a decision, or a command names a price, end your answer with one question; the user\'s next message answers it.':''):`${repo&&L.reposDir()?` The video is about the repository at ${L.reposDir()}/${repo}. Read it, but do not change it unless asked.`:''}${L.reposDir()&&!repo&&!film?` The user's repositories are in ${L.reposDir()}.`:''}${L.footage()&&film?` The user's footage is in ${L.footage()}. Never change it.`:''}`}`}
const clean=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>k==='CLAUDE_CONFIG_DIR'||!/^(CLAUDE|OPENCODE|STUDIO$)/.test(k)));
const env=(n,more)=>({...clean(),PATH:K.PATH(),PWD:L.dir(n),STUDIO_USER:C.user(),...more}); // opencode takes PWD for its working folder
const claudeEnv=n=>env(n,C.key('anthropic')?{ANTHROPIC_API_KEY:C.key('anthropic')}:{});
// ---- opencode is configured with one environment value, so nothing is written into the video's folder
// It also trusts the folder of every file named here, so the rules are copied into a folder of their own.
const HOLD=()=>`${C.home()}/assistant`;
function openConfig(n,permissions,alone){fs.mkdirSync(HOLD(),{recursive:true});const f=`${HOLD()}/${n}.md`;fs.writeFileSync(f,context(n,alone)+'\n\n'+fs.readFileSync(C.ROOT+'/CLAUDE.md','utf8'));const url=process.env.OPENROUTER_URL;
  return {OPENCODE_DISABLE_AUTOUPDATE:'1',OPENROUTER_API_KEY:C.key('openrouter','assistant'),OPENCODE_CONFIG_CONTENT:JSON.stringify({$schema:'https://opencode.ai/config.json',model:model(),providers:{openrouter:{settings:{apiKey:'{env:OPENROUTER_API_KEY}',...(url?{baseURL:url}:{})},models:{[C.get('assistant.model')]:{}}}},skills:[C.ROOT+'/.claude/skills'],instructions:[f],permissions})}}
const model=()=>{const m=C.get('assistant.model');if(!m)throw Error('Choose a model for OpenCode in Settings.');if(!C.key('openrouter','assistant'))throw Error('Add your OpenRouter key in Settings first.');return 'openrouter/'+m};
// The skills as a folder of their own, so that an assistant on its own does not need the studio's folder, where .env and the keys can be
function skillsFor(n){const d=L.dir(n)+'/build/assistant';fs.rmSync(d,{recursive:true,force:true});fs.cpSync(C.ROOT+'/.claude/skills',d+'/.claude/skills',{recursive:true});return d}
const SECRETS=['**/.env','**/.env.*','**/*keys.json','**/*.pem','**/.ssh/**','**/.git/config'];
const rule=(action,resource,effect)=>({action,resource,effect});
// What an assistant may do when nobody is watching: read, write inside its video, run the studio's commands
// Parts of the studio an assistant may look at. The folder with keys is not among them, nor is the studio folder as a whole.
const studioParts=()=>[...['.claude','engine','examples','styles','template','toolchain'].map(d=>`${C.ROOT}/${d}`).filter(d=>fs.existsSync(d)),L.videos()];
const outside=(n,effect)=>[rule('external_directory','*',effect),...[L.dir(n),...studioParts(),...(effect==='deny'?[]:readable())].flatMap(d=>[rule('external_directory',d,'allow'),rule('external_directory',d+'/*','allow')]),...[C.DATA,C.DATA+'/*',...(C.user()?[]:[L.VIDEOS+'/@*'])].map(d=>rule('external_directory',d,effect))];
const openRules=(n,web)=>[rule('*','*','deny'),...['read','glob','grep','skill'].map(a=>rule(a,'*','allow')),...outside(n,'deny'),rule('edit','*','allow'),rule('edit','/*','deny'),rule('edit','../*','deny'),rule('edit',L.dir(n)+'/*','allow'),...['*.env','*.env.*','*keys.json*'].map(p=>rule('read',p,'deny')),
  rule('shell',V()+' *','allow'),rule('shell','*>*','deny'),rule('shell','*settings key*','deny'),...(web?[rule('webfetch','https://*','allow'),rule('websearch','*','allow')]:[])];

export const ASSISTANTS={
  claude:{label:'Claude Code',bin:'claude',
    ready:()=>K.installed('claude')?'':'Claude Code is not installed yet. Add it in Settings, under AI assistant.',
    panel:n=>({args:['--add-dir',C.ROOT,...(readable().length?['--allowedTools',...readable().map(d=>`Read(/${d}/**)`)]:[]),'--append-system-prompt',context(n)],env:claudeEnv(n)}), // reading only: Read(//absolute/path/**)
    // No direct access to repositories and footage: commands such as grep -r would also read files with secrets. `repo` and `media` show the rest.
    run:(n,{prompt,session,usd,web,mode})=>({args:['-p',prompt,'--output-format','stream-json','--verbose','--permission-mode','dontAsk','--setting-sources','project','--strict-mcp-config',...[skillsFor(n),...studioParts().filter(d=>!d.endsWith('/.claude'))].flatMap(d=>['--add-dir',d]),...(session?['--resume',session]:[]),...(usd!==null?['--max-budget-usd',String(Math.max(.01,usd))]:[]),'--append-system-prompt',context(n,mode)+'\n\n'+fs.readFileSync(C.ROOT+'/CLAUDE.md','utf8'),
      '--allowedTools',`Bash(${V()} *)`,`Edit(/${L.dir(n)}/**)`,`Write(/${L.dir(n)}/**)`,...[L.dir(n),...studioParts()].map(d=>`Read(/${d}/**)`),'Skill',...(web?['WebFetch','WebSearch']:[]),'--disallowedTools',`Read(/${C.DATA}/**)`,...(C.user()?[]:[`Read(/${L.VIDEOS}/@*/**)`]),...SECRETS.map(p=>`Read(//${p})`),`Bash(${V()} settings key *)`,...(web?[]:['WebFetch','WebSearch'])],env:claudeEnv(n)}),
    read(x,r){if(x.type==='system'&&x.subtype==='init'){r.session=x.session_id;r.billed=!!x.apiKeySource&&x.apiKeySource!=='none'}
      if(x.type==='assistant')for(const c of x.message?.content||[]){if(c.type==='text')r.say(c.text);if(c.type==='tool_use')r.say(null,c.name,c.input)}
      if(x.type==='user')for(const c of Array.isArray(x.message?.content)?x.message.content:[])if(c.type==='tool_result'&&c.is_error&&/denied|not allowed|permission/i.test(JSON.stringify(c.content).slice(0,400)))r.say(null,'refused',undefined,String(c.content?.[0]?.text||c.content).slice(0,160));
      if(x.type==='result'){r.session=x.session_id||r.session;r.cost=r.billed?x.total_cost_usd??null:0;r.text=x.result||r.text;if(x.is_error||x.subtype&&x.subtype!=='success')r.error=x.result||x.subtype.replaceAll('_',' ')}}},
  opencode:{label:'OpenCode',bin:'opencode',
    ready(){if(!K.installed('opencode'))return 'OpenCode is not installed yet. Add it in Settings, under AI assistant.';try{model();return ''}catch(e){return e.message}},
    panel:n=>({args:['--standalone'],env:env(n,openConfig(n,[rule('*','*','allow'),...outside(n,'ask'),rule('edit','*','ask'),rule('edit',L.dir(n)+'/*','allow'),rule('shell','*','ask'),rule('shell',V()+' *','allow'),rule('shell','*>*','ask'),...['*.env','*keys.json*'].map(p=>rule('read',p,'ask'))]))}),
    run:(n,{prompt,session,web,mode})=>({args:['run','--standalone','--format','json','--model',model(),...(session?['--session',session]:[]),prompt],env:env(n,openConfig(n,openRules(n,web),mode))}),
    read(x,r){r.session=x.sessionID||r.session;r.billed=true;if(x.type==='text')r.say(r.text=x.part.text);if(x.type==='tool_use')r.say(null,x.part.tool,x.part.state?.input,x.part.state?.error);if(x.type==='step_finish'){r.cost=(r.cost||0)+(x.part.cost||0);r.over?.()}if(x.type==='error')r.error=x.error?.data?.message||x.error?.message||'The model stopped with an error.'}},
};
// All of them: which are set up, and which is chosen in Settings
export const all=()=>Object.entries(ASSISTANTS).map(([id,a])=>{const why=C.user()&&id==='claude'&&!C.key('anthropic')?'Add an Anthropic key in Settings: the Claude plan of this computer belongs to its owner.':a.ready();return {id,label:a.label,ready:!why,...(why?{why}:{}),current:id===C.get('assistant.tool')}});
export const current=()=>{const id=C.get('assistant.tool');return {id,label:ASSISTANTS[id].label}};
// Give an assistant one task without a person. Returns {session, text, cost, error}. cost 0 = covered by a plan.
export function work(n,tool,{prompt,session,usd=null,web=false,chat=false,env:more={},onEvent=()=>{},onCost=()=>false,signal,minutes=60}){
  const a=ASSISTANTS[tool],no=a.ready();if(no)return Promise.resolve({error:no,cost:0});const {args,env:e}=a.run(n,{prompt,session,usd,web,mode:chat?'chat':true});
  return new Promise(done=>{const r={session,text:'',cost:null,error:'',say:(text,name,input,fault)=>onEvent({text,tool:name,input,fault})};let buf='',err='',over='';
    const c=spawn(K.findBin(a.bin),args,{cwd:L.dir(n),env:{...e,...more},stdio:['ignore','pipe','pipe'],detached:true}),stop=why=>{over||=why;try{process.kill(-c.pid)}catch{}};
    r.over=()=>{if(onCost(r.cost)||usd!==null&&r.cost>usd)stop('The spending limit was reached.')};const timer=setTimeout(()=>stop('This took too long.'),minutes*6e4),halt=()=>stop('Stopped.');signal?.addEventListener('abort',halt);if(signal?.aborted)halt();
    c.stdout.on('data',d=>{buf+=d;const x=buf.split('\n');buf=x.pop();for(const l of x)try{a.read(JSON.parse(l),r)}catch{}});c.stderr.on('data',d=>err=(err+d).slice(-3000));c.on('error',x=>r.error=x.message);
    c.on('close',k=>{clearTimeout(timer);signal?.removeEventListener('abort',halt);if(buf)try{a.read(JSON.parse(buf),r)}catch{}if(over)r.error=over;else if(k&&!r.error)r.error=err.trim().split('\n').slice(-3).join('\n')||`${a.label} stopped unexpectedly.`;done({session:r.session,text:r.text,cost:r.cost??0,billed:r.billed,error:C.hide(r.error),limit:/spending limit|budget/i.test(over||r.error)})})})}
