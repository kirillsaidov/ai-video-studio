scene(c => {
  P.blender(c, { file: '3d/block.py', cues: { falls: c.at('falls'), sinks: c.at('it sinks') } });
  P.tag(c, { text: 'Steel', x: 1420, y: 640, to: [1060, 690], t: c.at('Steel is'), out: c.dur });
});
scene(c => {
  P.blender(c, {
    file: '3d/hull.py',
    cues: { shape: c.at('shape'), pushes: c.at('pushes away'), carries: c.at('carries it') },
  });
  P.headline(c, { text: 'The water pushed aside holds the ship up', t: c.at('that water') });
});
