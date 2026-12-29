// What is far away first, what is near last
scene(c => {
  P.cut(c, { shape: 'sun', x: 1540, y: 230, size: 300, color: '#f2b53a', t: 0.2, from: 'top', sway: 2 });
  P.hills(c, { y: 700, colors: ['#8fc0cf', '#5b9db5', '#2f6f8f'], t: 0.4, wave: 26 });
  P.cut(c, {
    shape: 'boat',
    x: 1180,
    y: 690,
    size: 250,
    color: '#fffaf0',
    t: c.at('all day'),
    from: 'right',
    sway: 2.5,
  });
  [360, 520, 680].forEach((x, i) =>
    P.cut(c, {
      path: 'M50 4C70 40 84 52 84 68C84 88 68 97 50 97C32 97 16 88 16 68C16 52 30 40 50 4Z',
      x,
      y: 640 - i * 30,
      size: 80,
      color: '#cfe6ee',
      t: c.at('A little water rises') + i * 0.3,
      from: 'bottom',
      move: [x + 40, 330, c.at('far too small'), 2],
    }),
  );
  P.cut(c, {
    shape: 'cloud',
    x: 560,
    y: 270,
    w: 620,
    h: 330,
    color: '#fffaf0',
    t: c.at('gathers into a cloud'),
    from: 'left',
    sway: 1,
  });
});
scene(c => {
  P.cut(c, { shape: 'mountain', x: 1450, y: 580, w: 900, h: 720, color: '#7c8aa5', t: 0.2, from: 'right', turn: 0 });
  P.hills(c, { y: 800, t: 0.3 });
  P.cut(c, { shape: 'tree', x: 300, y: 720, size: 330, color: '#35683f', t: 0.9, sway: 1 });
  P.cut(c, { shape: 'house', x: 620, y: 780, size: 270, color: '#e58f86', t: 1.1 });
  P.cut(c, {
    shape: 'cloud',
    x: 460,
    y: 250,
    w: 620,
    h: 330,
    color: '#fffaf0',
    t: 0.4,
    from: 'left',
    move: [1180, 230, c.at('pushes the cloud'), 2.4],
  });
  for (let i = 0; i < 9; i++)
    P.cut(c, {
      path: 'M44 0L58 0L52 100L38 100Z',
      x: 930 + i * 62,
      y: 470 + (i % 3) * 70,
      w: 34,
      h: 100,
      color: '#2f6f8f',
      t: c.at('and then it rains') + (i % 3) * 0.2,
      from: 'top',
      turn: 8,
    });
  P.strip(c, {
    text: 'cold and heavy',
    x: 640,
    y: 120,
    size: 76,
    color: '#2f6f8f',
    ink: '#fff',
    t: c.at('cold and heavy'),
  });
});
