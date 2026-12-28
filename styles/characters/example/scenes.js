// Two people with fixed clothes and hair in every scene, so the viewer always knows who is who
const MIA = { skin: '#c98a63', shirt: '#d9544a', hair: 'bun', hairColor: '#2f2320' },
  LEO = { skin: '#f0c4a0', shirt: '#3f7fc1', hair: 'curly', hairColor: '#8a4b25' };
scene(c => {
  P.ground(c);
  const ask = c.at('how do we know');
  P.thing(c, { kind: 'plant', x: 1700, size: 210, t: 0.1 });
  P.thing(c, { kind: 'server', x: 230, size: 330, t: 0.1 });
  const mia = P.figure(c, {
    ...MIA,
    x: 620,
    name: 'Mia',
    holding: 'laptop',
    pose: [['hold', 0]],
    face: [
      ['happy', 0],
      ['surprised', ask],
      ['sad', c.at('Nobody has')],
    ],
  });
  const leo = P.figure(c, {
    ...LEO,
    x: 1700,
    walk: [[1240, 0.8, 2.4]],
    name: 'Leo',
    pose: [
      ['stand', 0],
      ['point', ask],
      ['shrug', c.at('Nobody has')],
    ],
    face: [
      ['neutral', 0],
      ['thinking', c.at('Leo asks')],
    ],
    talk: [[ask, c.at('Nobody has')]],
  });
  P.say(c, { who: mia, text: 'Let’s ship it!', t: c.at('wants to send'), out: c.at('Leo asks'), w: 380 });
  P.say(c, { who: leo, text: 'Does it still work?', t: ask, out: c.at('Nobody has'), w: 460, side: -1 });
});
scene(c => {
  P.ground(c);
  const go = c.at('both of them can');
  P.thing(c, { kind: 'board', x: 960, size: 440, t: 0.2 });
  P.figure(c, {
    ...MIA,
    x: 560,
    name: 'Mia',
    pose: [['explain', 0]],
    face: 'happy',
    talk: [[0.4, c.at('Now the computer')]],
    walk: [[240, go, go + 2.6]],
  });
  P.figure(c, {
    ...LEO,
    x: 1360,
    facing: -1,
    name: 'Leo',
    pose: [
      ['point', 0],
      ['cheer', c.at('Now the computer')],
    ],
    face: 'happy',
    walk: [[1700, go, go + 2.6]],
  });
  P.thing(c, { kind: 'star', x: 960, y: 390, size: 170, t: c.at('checks the work') });
});
