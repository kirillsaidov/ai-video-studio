window.TYPES=['MyType']; // names coloured as types in code
// One scene(...) per "## " heading in SCRIPT.md, in the same order.
// c.at('phrase') is the moment that phrase is spoken; it must match SCRIPT.md exactly and appear once in that scene.
// P.title, P.code, P.table ... are ready-made parts; examples/videos/parts/scenes.js shows them all.

scene(c=>{
  P.title(c,{text:'Video title',sub:'One line about it',subT:c.at('Each paragraph')});
});

scene(c=>{
  P.code(c,{lines:[['import std.stdio;'],[''],['void main()'],['{'],['    writeln("Hello");',c.at('as you would say')],['}']]});
  P.output(c,{text:'Hello',t:c.at('Pictures are tied')});
});
