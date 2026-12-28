// Draw a thing when it is named, never before
scene(c => {
  P.write(c, { text: 'Opening a page', x: 960, y: 70, size: 110, align: 'center', t: 0.2, seconds: 1 });
  P.draw(c, { icon: 'computer', x: 340, y: 500, size: 290, t: c.at('your browser') });
  P.write(c, { text: 'you', x: 300, y: 660, size: 70, t: c.at('your browser') + 1.1 });
  P.draw(c, { arrow: [520, 480, 790, 480], t: c.at('asks a server'), color: 'var(--blue)' });
  P.draw(c, { box: [830, 350, 280, 270], t: c.at('asks a server') + 0.5 });
  P.write(c, { text: 'server', x: 885, y: 440, size: 80, t: c.at('asks a server') + 1 });
  P.draw(c, { arrow: [1140, 480, 1400, 480], t: c.at('asks its database'), color: 'var(--blue)' });
  P.draw(c, { icon: 'database', x: 1570, y: 480, size: 270, t: c.at('asks its database') + 0.5 });
  P.draw(c, {
    path: 'M1560 680C1450 880 560 900 370 770',
    t: c.at('the answer travels'),
    color: 'var(--red)',
    seconds: 1.6,
  });
  P.write(c, { text: 'the answer', x: 830, y: 870, size: 80, color: 'var(--red)', t: c.at('all the way back') });
});
scene(c => {
  P.write(c, { text: 'Remember the answer', x: 960, y: 70, size: 110, align: 'center', t: 0.2, seconds: 1 });
  P.draw(c, { icon: 'computer', x: 340, y: 500, size: 290, t: 0.1, seconds: 0.2, pen: false });
  P.draw(c, { icon: 'database', x: 1570, y: 480, size: 270, t: 0.1, seconds: 0.2, pen: false });
  P.draw(c, { box: [800, 370, 320, 230], t: c.at('a small box'), color: 'var(--gold)', fill: 'var(--gold)', width: 9 });
  P.write(c, { text: 'cache', x: 870, y: 430, size: 100, t: c.at('that remembers') });
  P.draw(c, { arrow: [530, 450, 770, 450], t: c.at('The next visitor'), color: 'var(--blue)' });
  P.draw(c, { arrow: [770, 540, 530, 540], t: c.at('gets it from there'), color: 'var(--red)' });
  P.draw(c, { check: [960, 680, 90], t: c.at('from there') + 0.4, color: 'var(--str)', width: 12 });
  P.write(c, { text: 'zzz', x: 1650, y: 270, size: 100, t: c.at('can rest'), color: 'var(--mute)' });
});
