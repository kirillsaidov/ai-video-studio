// One picture for each thought; the next one fades in over the one before
scene(c => {
  const b = c.at('Every morning');
  P.photo(c, { src: 'assets/lighthouse.jpg', move: 'in', focus: [0.5, 0.45], out: b, shade: true });
  P.photo(c, { src: 'assets/boat.jpg', move: 'left', t: b, shade: true });
  P.caption(c, { text: 'The last light', t: 0.6, out: b - 0.3, size: 90, y: 860 });
});
