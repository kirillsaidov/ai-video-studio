// One scene(...) per "## " heading in SCRIPT.md, in the same order.
// c.at('phrase') is the moment that phrase is spoken; it must match SCRIPT.md exactly and appear once in that scene.
// P.title, P.image, P.table ... are ready-made parts; examples/videos/parts/scenes.js shows them all.
window.TYPES = []; // names coloured as types, when code is shown

scene(c => {
  P.title(c, { text: 'Video title', sub: 'One line about it', subT: c.at('Each paragraph') });
});

scene(c => {
  P.title(c, { text: 'Next scene', sub: 'Tied to the words', subT: c.at('Pictures are tied') });
});
