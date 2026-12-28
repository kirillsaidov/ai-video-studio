// The Settings page. Its fields come from engine/config.mjs.
export function settingsPage({$,el,api,post}){
  let D,lists={},timer=0;const box=$('settings');
  const note=(e,t,bad)=>{e.textContent=t;e.className='note'+(bad?' bad':'')},act=async(b,n,f)=>{b.disabled=true;note(n,'');try{await f()}catch(e){note(n,e.message,true)}finally{b.disabled=false}};
  const val=n=>D.settings.find(s=>s.name===n).value,set=k=>D.keys.find(x=>x.name===k)?.set,button=(t,f,cls)=>{const b=el('button',cls,t);b.type='button';b.onclick=f;return b};
  async function fill(s,sel,n){ // a menu of models or voices
    const kind=s.pick,cur=s.value;sel.replaceChildren(new Option(cur||'Not chosen',cur));if(kind==='voice'&&val('voice.source')==='own')return note(n,'Choose ElevenLabs or OpenRouter above first.');
    try{let x;if(kind==='voices'||kind==='voice'){const src=val('voice.source');if(src==='own')return note(n,'Not needed for your own recordings.');const o=lists[src]??=await api('speech/'+src);x=kind==='voice'?o.models:o.models.find(m=>m.id===val('voice.model'))?.voices??o.voices}
      else x=lists[kind]??=(await api('settings/models/'+kind)).models;
      sel.replaceChildren(new Option('Not chosen',''),...x.map(m=>new Option(m.name+(m.own?' (yours)':'')+(m.sees===false?', cannot see images':''),m.id)));if(cur&&!x.some(m=>m.id===cur))sel.append(new Option(cur,cur));sel.value=cur;const m=x.find(m=>m.id===cur);if(m?.note)note(n,m.note,m.sees===false)}
    catch(e){note(n,e.message)}}
  function field(s){const w=el('div','set'),l=el('label'),n=el('p','note'),t=el('b','',s.label);let i;
    if(s.type==='choice'){i=el('select');for(const [v,x] of Object.entries(s.options))i.append(new Option(x,v));i.value=s.value}
    else if(s.type==='yes'){i=el('input');i.type='checkbox';i.checked=s.value}
    else if(s.type==='number'){i=el('input');i.type='number';i.min=s.min;i.max=s.max;i.step=s.step;i.value=s.value??'';if(s.empty)i.placeholder='empty'}
    else{i=el('select');fill(s,i,n)}
    i.id='set-'+s.name;i.onchange=()=>act(i,n,async()=>{D=await post('settings',{name:s.name,value:s.type==='yes'?i.checked:i.value});if(['choice','yes'].includes(s.type)||s.pick)draw();else note(n,'Saved.')});
    if(s.type==='yes'){l.className='yes';l.append(i,t)}else l.append(t,i);w.append(l,el('p','dim',s.help+(s.empty?` Empty: ${s.empty[0].toLowerCase()+s.empty.slice(1)}`:'')),n);return w}
  function keyField(k){const w=el('div','set'),i=el('input'),n=el('p','note'),r=el('div','row');i.type='password';i.autocomplete='off';i.spellcheck=false;i.placeholder=k.set?`Set, ends in ${k.ends}`:'Paste the key';i.setAttribute('aria-label',k.label+' key');i.id='key-'+k.name;
    const save=button('Save',()=>act(save,n,async()=>{if(!i.value.trim())throw Error('Paste a key first.');D=await post('settings/key',{name:k.name,key:i.value});lists={};draw();const m=box.querySelector(`[data-key="${k.name}"] .note`);note(m,'Saved. Testing it.');try{note(m,(await post('settings/test',{name:k.name})).text)}catch(e){note(m,e.message,true)}}));
    r.append(i,save);if(k.set){const t=button('Test',()=>act(t,n,async()=>note(n,(await post('settings/test',{name:k.name})).text)));r.append(t)}if(k.from==='settings'){const d=button('Remove',()=>act(d,n,async()=>{D=await post('settings/key',{name:k.name,key:''});lists={};draw()}));r.append(d)}
    w.dataset.key=k.name;w.append(el('b','',k.label),el('p','dim',k.help+(k.from==='.env'?' Read from .env. A key saved here is used instead.':'')),r,n);return w}
  const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':Math.round(b/1e6)+' MB';
  function component(c){const w=el('div','set comp'),t=el('div'),n=el('p','note');w.dataset.comp=c.name;t.append(el('b','',c.label),el('p','dim',c.help),n);const b=c.installed?(c.ours?button('Remove',()=>act(b,n,async()=>{D=await post('settings/components',{name:c.name,action:'remove'});draw()})):el('span','dim','Installed on this computer')):button(`Download ${c.about?'about ':''}${size(c.bytes)}`,()=>act(b,n,async()=>{await post('settings/components',{name:c.name,action:'add'});watch(c.name)}));w.append(t);if(c.installed&&c.ours)w.append(el('span','ok','Installed'));w.append(b);return w}
  async function watch(name){clearTimeout(timer);if(box.hidden)return;const j=await api('job').catch(()=>null),n=box.querySelector(`[data-comp="${name}"] .note`);if(!j||!n)return;if(j.state==='running'){note(n,`${j.text}, ${Math.round(j.p*100)}%`);for(const b of box.querySelectorAll('.comp button'))b.disabled=true;timer=setTimeout(()=>watch(name),600)}else{D=await api('settings');draw();if(j.state==='failed')note(box.querySelector(`[data-comp="${name}"] .note`),j.error,true)}}
  const steps=()=>{const inst=n=>D.components.find(c=>c.name===n).installed,a=val('assistant.tool'),v=val('voice.source'),l=val('listen.provider');return [
    ['Choose an AI assistant',inst(a)&&(a==='claude'||set('openrouter')||set('openrouter.assistant'))&&(a==='claude'||!!val('assistant.model')),'assistant'],
    ['Choose the voice for your videos',v==='own'||!!val('voice.voice')&&set(v==='elevenlabs'?v:'openrouter')||v==='openrouter'&&!!val('voice.model')&&(set('openrouter')||set('openrouter.voice')),'voice'],
    ['For footage: choose speech recognition',l==='vosk'?D.components.some(c=>c.lang&&c.installed)&&inst('vosk'):l==='openrouter'&&!!val('listen.model'),'listen'],
    ['Set a spending limit',val('limits.video')!==null||val('limits.month')!==null,'limits']]};
  function draw(){const y=box.scrollTop,head=el('header','homehead'),back=el('a','button','Videos');back.href='#/';head.append(el('h1','','Settings'),el('span','grow'),back);
    const body=el('div','setbody'),nav=el('nav','setnav'),jump=(id,t)=>{const a=el('a','',t);a.href='#settings';a.onclick=e=>{e.preventDefault();box.querySelector('#g-'+id).scrollIntoView({behavior:'smooth'})};return a};
    const start=el('section');start.id='g-start';start.append(el('h2','','Set up'));const ol=el('ul','steps');for(const [t,done,g] of steps()){const li=el('li',done?'done':'');li.append(jump(g,t),el('span','dim',done?'Done':'Not yet'));ol.append(li)}start.append(ol,el('p','dim','Everything here is optional, and nothing is downloaded until you press its button. You can also ask the assistant in any video: "configure the studio".'));
    const ks=el('section');ks.id='g-keys';ks.append(el('h2','','Keys'),el('p','dim',`Kept on this computer in ${D.data}. They are never shown again in full.`),...D.keys.filter(k=>!k.group).map(keyField));body.append(start,ks);nav.append(jump('start','Set up'),jump('keys','Keys'));
    for(const [g,t] of Object.entries(D.groups)){const s=el('section');s.id='g-'+g;s.append(el('h2','',t));if(g==='limits'){const x=D.spending;s.append(el('p','',`Spent this month: $${x.month.toFixed(2)}`))}
      const f=D.settings.filter(x=>x.group===g&&(!/^voice\.(model|voice|speed)$/.test(x.name)||val('voice.source')!=='own')&&(x.name!=='assistant.model'||val('assistant.tool')==='opencode')&&(x.name!=='listen.model'||val('listen.provider')==='openrouter')&&(x.name!=='listen.language'||val('listen.provider')!=='off'));
      s.append(...f.map(field),...D.components.filter(c=>c.group===g).map(component));const k=D.keys.find(k=>k.group===g);if(k){const d=el('details');d.open=k.set;d.append(el('summary','','Use a separate OpenRouter key'),keyField(k));s.append(d)}body.append(s);nav.append(jump(g,t))}
    const wrap=el('div','setwrap');wrap.append(nav,body);box.replaceChildren(head,wrap);box.scrollTop=y}
  return {async open(){try{D=await api('settings');lists={};draw();const j=await api('job');if(j?.state==='running'&&j.cmd==='components')for(const c of D.components)if(j.text.endsWith(' '+c.label))watch(c.name)}catch(e){box.replaceChildren(el('p','bad',e.message))}},
    async hint(e){if(localStorage.setup==='done'){e.hidden=true;return}D=await api('settings');const left=steps().filter(s=>!s[1]).length;e.hidden=!left;const a=el('a','button','Open Settings');a.href='#settings';e.replaceChildren(el('p','',`${left} set-up step${left===1?'':'s'} left. You can also do them later.`),a,button('Hide',()=>{localStorage.setup='done';e.hidden=true}))}};
}
