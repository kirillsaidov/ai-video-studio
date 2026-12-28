# Whiteboard
A pen draws and writes while the voice explains. Best for how something works.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** build one drawing step by step. Each sentence adds one thing to it.
- `P.write(c,{text,x,y,size,color,t,seconds,align})`: at most five words. `P.draw(c,{...,t,color,fill})` with one of: `icon` (bulb, person, doc, chart, database, cloud, clock, computer, phone, lock, gear, house, heart, star, coin, question) with x, y, size; `line` or `arrow` [x1,y1,x2,y2]; `box` [x,y,w,h]; `circle` [x,y,rx,ry]; `under` [x,y,w]; `check` or `cross` [x,y,size]; `path` 'M...'.
- `P.wipe(c,{t})` cleans the board for a new drawing in the same scene.
- Draw a thing when it is named. The pen can only be in one place: let one drawing end before the next begins. Things that are already known at the start of a scene: `t:.1, seconds:.2, pen:false`.
- Black for things, blue for requests, red for answers and mistakes, yellow for the one thing to remember. Leave a third of the board empty.
