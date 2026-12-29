scene(c => {
  P.words(c, {
    text: 'everybody',
    x: 960,
    y: 330,
    fit: 1720,
    align: 'center',
    t: 0.2,
    out: c.at('more. More') - 0.2,
    how: 'rise',
  });
  P.words(c, {
    text: 'more',
    x: 960,
    y: 320,
    fit: 1500,
    align: 'center',
    t: c.at('more. More'),
    out: c.at('More tasks') - 0.1,
  });
  P.flood(c, { color: 'var(--gold)', t: c.at('More tasks') - 0.15 });
  P.words(c, {
    text: 'more tasks',
    y: 90,
    size: 270,
    t: c.at('More tasks'),
    how: 'slide',
    out: c.at('nothing is done') - 0.1,
  });
  P.words(c, {
    text: 'more tabs',
    y: 370,
    size: 270,
    t: c.at('more tabs'),
    how: 'slide',
    out: c.at('nothing is done') - 0.1,
  });
  P.words(c, {
    text: 'more meetings',
    y: 650,
    size: 250,
    t: c.at('more meetings'),
    how: 'slide',
    out: c.at('nothing is done') - 0.1,
  });
  P.flood(c, { color: 'var(--ink)', t: c.at('nothing is done') - 0.3, from: 'top' });
  P.words(c, {
    text: 'nothing',
    x: 960,
    y: 300,
    fit: 1720,
    align: 'center',
    color: 'var(--cream)',
    t: c.at('nothing is done'),
    how: 'rise',
  });
});
scene(c => {
  P.flood(c, { color: 'var(--blue)', t: 0, seconds: 0.01 });
  P.words(c, {
    text: 'one',
    x: 960,
    y: 150,
    size: 700,
    align: 'center',
    color: 'var(--gold)',
    t: c.at('one thing'),
    out: c.at('Write it down'),
  });
  P.words(c, {
    text: 'write it down',
    x: 100,
    y: 180,
    fit: 1700,
    color: 'var(--cream)',
    t: c.at('Write it down'),
    how: 'type',
    out: c.at('Everything else'),
  });
  P.words(c, {
    text: 'do it first',
    x: 100,
    y: 520,
    fit: 1500,
    color: 'var(--gold)',
    t: c.at('do it first'),
    out: c.at('Everything else'),
  });
  P.flood(c, { color: 'var(--cream)', t: c.at('Everything else'), from: 'circle' });
  P.words(c, {
    text: 'the rest',
    x: 960,
    y: 170,
    size: 330,
    align: 'center',
    outline: 'var(--cream)',
    t: c.at('Everything else') + 0.3,
  });
  P.run(c, { text: 'can wait', y: 640, h: 240, t: c.at('can wait'), speed: 200 });
});
