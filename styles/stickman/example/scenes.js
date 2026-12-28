// The stickman acts, the words stay few. Everything stands on the ground line at y=900.
scene(c => {
  P.ground(c);
  const sit = c.at('Sam sits down');
  P.figure(c, {
    x: 560,
    walk: [[960, 0.4, 2.2]],
    pose: [
      ['stand', 0],
      ['explain', 2.4],
      ['shrug', c.at('but not at the office')],
    ],
    face: [
      ['happy', 0],
      ['sad', c.at('has a bug')],
      ['neutral', c.at('works at home')],
      ['sad', c.at('but not at the office')],
    ],
    name: 'Sam',
    out: sit - 0.3,
  });
  P.thing(c, { kind: 'house', x: 420, size: 300, t: c.at('works at home'), out: sit - 0.3 });
  P.thing(c, { kind: 'question', x: 1420, size: 260, t: c.at('but not at the office'), out: sit - 0.3 });
  P.thing(c, { kind: 'desk', x: 1120, size: 300, t: sit });
  P.thing(c, { kind: 'laptop', x: 1130, y: 715, size: 190, t: sit, flip: true });
  P.thing(c, { kind: 'chair', x: 850, size: 290, t: sit });
  const s = P.figure(c, {
    x: 850,
    pose: [
      ['type', 0],
      ['think', c.at('all evening')],
    ].slice(0, 1),
    face: [
      ['thinking', 0],
      ['sad', c.at('all evening')],
    ],
    t: sit,
  });
  P.say(c, { who: s, text: 'Hmm…', w: 260, size: 64, thought: true, t: c.at('looks for it') });
});
scene(c => {
  P.ground(c);
  const got = c.at('the answer is there');
  const sam = P.figure(c, {
    x: 180,
    walk: [[760, 0.2, 2.4]],
    pose: [
      ['stand', 0],
      ['explain', 2.6],
      ['up', got],
      ['cheer', c.at('The clock at')],
    ],
    face: [
      ['neutral', 0],
      ['surprised', got],
      ['happy', got + 1],
    ],
    talk: [[c.at('explains the problem'), c.at('Halfway through')]],
    name: 'Sam',
  });
  P.figure(c, {
    x: 1240,
    facing: -1,
    pose: [
      ['stand', 0],
      ['think', c.at('explains the problem')],
      ['cheer', c.at('The clock at')],
    ],
    face: [
      ['happy', 0],
      ['thinking', c.at('explains the problem')],
      ['happy', got],
    ],
    name: 'A friend',
  });
  P.say(c, {
    who: sam,
    text: 'So, when I start it…',
    t: c.at('explains the problem'),
    out: got - 0.1,
    w: 440,
    size: 52,
    side: -1,
  });
  P.thing(c, { kind: 'bulb', x: 770, y: 350, size: 190, t: got });
  P.thing(c, { kind: 'clock', x: 1640, size: 280, t: c.at('The clock at') });
});
