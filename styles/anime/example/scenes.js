// One picture for each thought; the next one fades in over the one before
scene(c => {
  const b = c.at('Then she found');
  P.photo(c, { src: 'assets/pier.jpg', move: 'out', out: b });
  P.photo(c, { src: 'assets/compass.jpg', move: 'in', focus: [0.5, 0.6], t: b });
  P.caption(c, { text: '…and stopped waiting.', t: c.at('and stopped waiting') });
});
