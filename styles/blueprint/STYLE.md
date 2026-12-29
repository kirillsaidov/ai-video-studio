# Blueprint
White lines on blue paper that draw and measure themselves. Best for how a machine, a building or a program is made, and for designs and plans.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** from the whole to the parts. Name a part, say what it does, then how the parts work together. Give sizes and numbers where they explain something, and only real ones.
- `P.plan(c,{box|circle|line|arrow|path,t,seconds,dashed,fill,color})` draws. `P.measure(c,{from:[x,y],to:[x,y],text,off})` puts a dimension beside it; a negative `off` puts it on the other side. `P.note(c,{text,x,y,to:[x,y]})` names a part. `P.wheel(c,{x,y,r,teeth,turn,speed})` is a gear. `P.plate(c,{title,rows})` is the title block, once in a video or scene.
- Two gears fit when their radii have the same ratio as their teeth and their middles are one radius plus the other apart. The second turns the other way, slower by that ratio.
- White for the thing, yellow for measures, light blue for what moves or flows, orange-pink only for faults. Dashed lines mean hidden, planned or before.
- Keep the grid visible: at least a third of the paper stays empty. Letters are at least 30 high.
