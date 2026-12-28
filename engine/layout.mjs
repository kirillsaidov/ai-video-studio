// Where everything is on a footage timeline. Used by the studio page and by rendering, so both agree.
export const FPS=30,SIZES={wide:[1920,1080],tall:[1080,1920]};
export const sizesOf=e=>e.format==='both'?['wide','tall']:[e.format==='tall'?'tall':'wide'];
// The real size in pixels. Positions are always worked out for 1080p and then scaled.
export const dims=(shape,size=1080)=>{const long=Math.round(size*8/9)*2;return shape==='tall'?[size,long]:[long,size]};
export const lengthOf=(c,fps=FPS)=>Math.max(1/fps,Math.round((c.out-c.in)/(c.speed||1)*fps)/fps);
export function layout(e){let t=0;const fps=e.fps||FPS,frame=t=>Math.round(t*fps)/fps,lengthOf0=c=>lengthOf(c,fps);const clips=e.clips.map((c,i)=>{const len=lengthOf0(c),before=i?lengthOf0(e.clips[i-1]):0,fade=i?frame(Math.max(0,Math.min(c.fade||0,len/2,before/2))):0,start=frame(t-fade);t=start+len;return {...c,index:i,start,end:t,length:len,fade}});
  const by=new Map(clips.map(c=>[c.id,c])),over=e.over.map(o=>{const c=by.get(o.clip),start=frame(Math.max(0,(c?c.start:0)+(o.offset||0)));return {...o,start,end:frame(start+(o.dur||0))}}).sort((a,b)=>a.start-b.start);
  return {clips,over,duration:frame(t)}}
// Timeline time -> the clip there and the second in its source. During a crossfade the newer clip wins.
export function at(l,t){let c=null;for(const x of l.clips)if(t>=x.start-1e-6)c=x;return c&&{clip:c,source:c.in+Math.min(c.length,Math.max(0,t-c.start))*(c.speed||1)}}
// How many small pictures show a video on its track
export const stripCount=seconds=>Math.max(1,Math.min(100,Math.ceil(seconds/1.5)));
export const clock=t=>`${Math.floor(t/60)}:${(t%60).toFixed(1).padStart(4,'0')}`;
// Titles look the same in the page and in the video: HTML in a box of the video's size
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function titleHtml(o,size){o={...o,size:+o.size||1,align:['left','center','right'].includes(o.align)?o.align:'',color:/^#[0-9a-f]{6}$/i.test(o.color)?o.color:''};const [w,h]=SIZES[size],k=(size==='tall'?.82:1)*(o.size||1),pos=o.pos||'center',m=Math.round(w*.07),shade=o.shade===false?'':'text-shadow:0 2px 6px rgba(0,0,0,.55),0 0 44px rgba(0,0,0,.6);';
  return `<div style="position:absolute;left:${m}px;width:${w-2*m}px;${pos==='top'?`top:${Math.round(h*.1)}px`:pos==='lower'?`bottom:${Math.round(h*(size==='tall'?.2:.1))}px`:`top:0;height:${h}px;display:flex;flex-direction:column;justify-content:center`};text-align:${o.align||(pos==='lower'?'left':'center')};color:${esc(o.color||'#fff')};font-family:Inter,sans-serif;${shade}"><div style="font-size:${Math.round((pos==='center'?124:72)*k)}px;font-weight:700;line-height:1.1;letter-spacing:-.02em;text-wrap:balance;white-space:pre-line">${esc(o.text)}</div>${o.sub?`<div style="font-size:${Math.round((pos==='center'?50:40)*k)}px;font-weight:500;line-height:1.35;margin-top:${Math.round(20*k)}px;text-wrap:balance;white-space:pre-line">${esc(o.sub)}</div>`:''}</div>`}
// Where a source picture lands in the frame, in pixels of the finished video. x and y choose what stays visible.
const even=v=>Math.max(2,Math.round(v/2)*2);
export function box(c,m,[W,H]){const fit=c.fit||'fill',w=m.width||W,h=m.height||H,s=(fit==='fill'?Math.max(W/w,H/h):Math.min(W/w,H/h))*(c.zoom||1),bw=even(w*s),bh=even(h*s),place=(full,size,p)=>size>=full?-Math.round((size-full)*p/2)*2:Math.round((full-size)/4)*2;return {w:bw,h:bh,left:place(W,bw,c.x??.5),top:place(H,bh,c.y??.5)}}
export function inset(o,m,[W,H]){const f=o.width??1;if(f>=.999)return {w:W,h:H,left:0,top:0,cover:true};const w=even(W*f),h=even(w*(m.height||9)/(m.width||16));return {w,h,left:Math.round((W-w)*(o.x??.5)/2)*2,top:Math.round((H-h)*(o.y??.5)/2)*2,cover:false}}
