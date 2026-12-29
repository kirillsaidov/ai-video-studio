scene(c => {
  P.floor(c, { t: 0.1 });
  P.block(c, {
    x: -3,
    y: 1.5,
    w: 1.2,
    d: 1.2,
    h: 0.9,
    kind: 'house',
    color: 'white',
    label: 'Visitors',
    t: c.at('Visitors'),
  });
  P.block(c, {
    x: -0.5,
    y: -0.5,
    w: 1.2,
    d: 1.2,
    h: 1.6,
    kind: 'server',
    color: 'blue',
    label: 'Server',
    t: c.at('one server'),
  });
  P.block(c, {
    x: 2,
    y: -2.6,
    w: 1.2,
    d: 1.2,
    h: 1.1,
    kind: 'disk',
    color: 'green',
    label: 'Database',
    t: c.at('a database'),
  });
  P.way(c, {
    points: [
      [-1.8, 2.1],
      [0.1, 2.1],
      [0.1, 0.7],
    ],
    dashed: true,
    t: c.at('send their orders'),
  });
  P.way(c, {
    points: [
      [0.7, 0.1],
      [2.6, 0.1],
      [2.6, -1.4],
    ],
    dashed: true,
    t: c.at('writes them'),
  });
  P.parcel(c, {
    points: [
      [-1.8, 2.1],
      [0.1, 2.1],
      [0.1, 0.7],
    ],
    t: c.at('send their orders') + 0.5,
    every: 1.3,
    seconds: 1.2,
  });
  P.parcel(c, {
    points: [
      [0.7, 0.1],
      [2.6, 0.1],
      [2.6, -1.4],
    ],
    t: c.at('writes them') + 0.6,
    every: 1.3,
    seconds: 1.2,
  });
});
scene(c => {
  P.floor(c, { t: 0 });
  P.block(c, { x: 2.4, y: -3.4, w: 1.2, d: 1.2, h: 1.1, kind: 'disk', color: 'green', label: 'Database', t: 0 });
  P.block(c, { x: -0.5, y: -0.6, w: 1, d: 1, h: 1.6, kind: 'server', color: 'blue', t: 0 });
  P.block(c, { x: -0.5, y: -2.8, w: 1, d: 1, h: 1.6, kind: 'server', color: 'blue', t: c.at('two more') });
  P.block(c, { x: -0.5, y: 1.6, w: 1, d: 1, h: 1.6, kind: 'server', color: 'blue', t: c.at('beside it') });
  P.block(c, {
    x: -3.6,
    y: -0.6,
    w: 1,
    d: 1,
    h: 0.5,
    color: 'violet',
    label: 'Shares the orders',
    t: c.at('the orders are shared'),
  });
  [-2.3, -0.1, 2.1].forEach((y, i) => {
    const l = [
      [-2.6, -0.1],
      [-1.6, -0.1],
      [-1.6, y],
      [-0.5, y],
    ];
    P.way(c, { points: l, dashed: true, t: c.at('the orders are shared') + 0.3 });
    P.parcel(c, { points: l, t: c.at('shared between them') + i * 0.4, every: 1.4, seconds: 1.2 });
  });
  P.way(c, {
    points: [
      [0.5, -0.1],
      [3, -0.1],
      [3, -2.2],
    ],
    dashed: true,
    t: 0.1,
  });
});
