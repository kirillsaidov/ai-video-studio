// One map for the whole scene: the camera moves, the map stays. Places are [longitude, latitude].
const KAFFA = [36.5, 7.3],
  MOCHA = [43.25, 13.3],
  JAVA = [107, -6.6],
  BRAZIL = [-48.5, -1.4];
scene(c => {
  const y = c.at('By the fifteenth'),
    j = c.at('Dutch ships'),
    b = c.at('and in 1727');
  const m = P.map(c, {
    view: 'world',
    moves: [
      [['Ethiopia', 'Yemen'], 0.6, 2],
      [[78, 5, 115], j - 0.4, 1.8],
      ['world', b - 0.3, 1.8],
    ],
  });
  m.color('Ethiopia', 'var(--gold)', c.at('from Ethiopia'));
  m.color('Yemen', 'var(--red)', y + 1);
  m.color('Indonesia', 'var(--red)', c.at('to Java'));
  m.color('Brazil', 'var(--red)', c.at('reached Brazil'));
  m.pin(KAFFA, 'Ethiopia', c.at('from Ethiopia'), { left: true });
  m.pin(MOCHA, 'Yemen', c.at('in Yemen'));
  m.pin(JAVA, 'Java', c.at('to Java') + 0.3);
  m.pin(BRAZIL, 'Brazil, 1727', c.at('reached Brazil'), { left: true });
  m.route([KAFFA, MOCHA], y + 0.4, 1.4);
  m.route([MOCHA, [52, 12], [75, 3], [95, -3], [104, -7], JAVA], j + 0.6, 1.8, { icon: 'none' });
  m.route([KAFFA, BRAZIL], b, 1.6, { dashed: true });
});
scene(c => {
  P.lines(c, {
    title: 'Two lines are easy to compare',
    sub: 'Example numbers',
    series: [
      {
        name: 'Coffee',
        points: [
          [2000, 20],
          [2005, 31],
          [2010, 38],
          [2015, 52],
          [2020, 74],
        ],
      },
      {
        name: 'Tea',
        points: [
          [2000, 34],
          [2005, 36],
          [2010, 41],
          [2015, 40],
          [2020, 45],
        ],
      },
    ],
    seconds: 4,
  });
});
