scene(c => {
  P.front(c, {
    name: 'The Web Story',
    left: '1991',
    right: 'Near Geneva',
    headline: 'First website [[goes online]]',
    deck: 'A page that explains what the web is',
    t: 0.3,
    mark: c.at('goes online'),
  });
  P.cutting(c, { headline: 'No pictures, no colors', x: 60, y: 610, w: 560, turn: -5, t: c.at('no pictures') });
  P.cutting(c, {
    headline: 'What is the web?',
    x: 1310,
    y: 640,
    w: 540,
    turn: 4,
    t: c.at('It explains'),
    mark: c.at('what the web is'),
  });
});
scene(c => {
  P.cutting(c, {
    headline: '1993',
    text: 'The web is given to everyone, [[free of charge]].',
    source: 'CERN, 30 April 1993',
    x: 330,
    y: 130,
    w: 1240,
    size: 130,
    turn: -2,
    t: c.at('Two years later'),
    mark: c.at('free of charge'),
  });
  P.headline(c, { text: 'Nobody had to ask', y: 700, size: 170, t: c.at('nobody had to ask') });
});
