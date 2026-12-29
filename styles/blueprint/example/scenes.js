scene(c => {
  P.wheel(c, {
    x: 1220,
    y: 520,
    r: 260,
    teeth: 40,
    t: c.at('toothed wheels'),
    turn: c.at('turns with the pedals'),
    speed: -0.12,
  });
  P.wheel(c, {
    x: 560,
    y: 520,
    r: 130,
    teeth: 20,
    t: c.at('toothed wheels') + 0.4,
    turn: c.at('turns with the wheel'),
    speed: -0.24,
  });
  P.note(c, { text: 'pedals', x: 1630, y: 230, to: [1410, 330], t: c.at('with the pedals') });
  P.note(c, { text: 'back wheel', x: 420, y: 250, to: [500, 400], t: c.at('with the wheel') });
  P.plan(c, { line: [533, 390, 1167, 262], dashed: true, color: 'var(--blue)', t: c.at('a chain') });
  P.plan(c, { line: [533, 650, 1167, 778], dashed: true, color: 'var(--blue)', t: c.at('a chain') + 0.4 });
  P.plate(c, { title: 'Bicycle drive', rows: ['Seen from the side', 'Sheet 1 of 2'], t: 0.3, w: 480, x: 1370 });
});
scene(c => {
  P.wheel(c, { x: 1220, y: 480, r: 260, teeth: 40, t: 0, turn: c.at('one turn of the pedals'), speed: -0.2 });
  P.wheel(c, { x: 560, y: 480, r: 130, teeth: 20, t: 0, turn: c.at('one turn of the pedals'), speed: -0.4 });
  P.measure(c, { from: [960, 760], to: [1480, 760], text: '40 teeth', off: 60, t: c.at('forty teeth') });
  P.measure(c, { from: [430, 640], to: [690, 640], text: '20 teeth', off: 60, t: c.at('twenty') });
  P.text(c, { text: '1 turn', x: 1130, y: 930, w: 400, size: 64, t: c.at('one turn of the pedals') });
  P.text(c, { text: '2 turns', x: 440, y: 810, w: 400, size: 64, t: c.at('two turns') });
});
