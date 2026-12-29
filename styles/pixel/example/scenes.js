scene(c => {
  P.sky(c);
  P.ground(c);
  P.sprite(c, { name: 'tree', x: 1700, size: 330, t: 0 });
  P.sprite(c, { name: 'computer', x: 1000, size: 250, t: 0 });
  P.sprite(c, { name: 'hero', x: 200, size: 270, t: 0, walk: [770, 0.4, 2], jump: [c.at('all is well')] });
  P.word(c, { text: 'LEVEL 1', y: 110, size: 13, t: 0.2 });
  P.sprite(c, { name: 'star', x: 1000, y: 540, size: 140, t: c.at('all is well'), out: c.at('out of nowhere') });
  P.sprite(c, { name: 'bug', x: 1420, size: 220, t: c.at('a bug appears'), jump: [c.at('a bug appears')] });
});
scene(c => {
  P.sky(c, { kind: 'cave' });
  P.ground(c, { top: '#5a577d', earth: '#3b3450', dark: '#4d4568' });
  P.sprite(c, { name: 'bug', x: 1250, size: 220, t: 0, out: c.at('every single time') });
  P.sprite(c, { name: 'hero', x: 320, size: 270, t: 0, walk: [900, 0.3, 2.2] });
  P.meter(c, { label: 'ENERGY', from: 1, to: 0.4, at: 0.4, seconds: 2, color: 'var(--red)', x: 140, y: 90, t: 0 });
  P.say(c, {
    who: 'TEST',
    text: 'I will find it. Every time.',
    x: 900,
    y: 90,
    w: 880,
    t: c.at('a test catches'),
    out: c.at('to the next level'),
  });
  P.sprite(c, { name: 'coin', x: 1250, size: 160, t: c.at('every single time') });
  P.sprite(c, { name: 'flag', x: 1650, size: 330, t: c.at('that is the way') });
  P.word(c, { text: 'LEVEL 2', x: 1300, y: 170, size: 13, t: c.at('to the next level') });
});
