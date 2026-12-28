// Every ready-made part from engine/parts.js. Copy from here.
scene(c=>{
  const term=c.at('And this is the terminal');
  P.title(c,{text:'The title part',sub:'A smaller line under it',subT:c.at('It has a big line'),out:term-.4});
  P.terminal(c,{t:term,lines:[['$ dub init report -n',term+.4],['Success created empty project',c.at('and output appears'),'out'],['Error: something [[bad:went wrong]]',c.at('at once'),'err']]});
});
scene(c=>{
  P.code(c,{lines:[['import std.stdio;'],[''],['void main()'],['{'],['    int total = 40 + 2;',c.at('Code is typed')],['    writeln(total);',c.at('line by line')],['}']]});
  const o=P.output(c,{text:'[[answer:42]]',size:40,t:c.at('The output sits')});
  c.mark(o,'answer',c.at('any piece can light up'));
  P.text(c,{text:'A short note beside the output.',t:c.at('any piece can light up'),sub:true});
});
scene(c=>{
  const cmp=c.at('Compare puts two');
  const t=P.table(c,{x:310,w:1300,y:150,size:40,tab:'sales',head:['region','product','qty','revenue'],rows:[['North','apple',12,14.40],['South','cherry',16,62.40],['East','banana',18,9.90]].map(r=>[...r.slice(0,3),r[3].toFixed(2)]),rowT:.5,out:cmp-.4});
  c.mark(t,'row2',c.at('light up a row'));
  const [a,b]=P.compare(c,{a:['pandas','df[df["region"][[x: == ]]"South"]'],b:['D','df[df["region"].[[x:eq("South")]]]'],tA:cmp,tB:cmp+.7});
  c.mark(a,'x',cmp+1);c.mark(b,'x',cmp+1.4);
});
scene(c=>{
  const n=c.at('A counter runs');
  P.bars(c,{title:'Time compared',sub:'Shorter is better.',ref:{value:1,label:'baseline = 1'},rows:[['Pivot',6.7,'6.7×',c.at('Bars grow')],['Sort',.7,'0.7×',c.at('when you mention them'),false]],source:'Example numbers',out:n-.4});
  P.counter(c,{from:8,to:8000000,label:'rows',t:n,at:n+.3});
});
scene(c=>{
  const k=c.at('Cards sum things up'),e=c.at('And this is the end card');
  P.image(c,{src:'assets/logo.svg',x:660,y:140,w:600,caption:'The caption',out:k-.4});
  P.cards(c,{t:k,out:e-.4,cards:[['first','An empty folder',k],['second','<b>An answer</b>',k+.8],['third','<span class="err">Error:</span> no column',k+1.6]]});
  P.end(c,{logo:'assets/logo.svg',name:'project',link:'github.com/you/project',command:'dub add project',t:e});
});
