# Paper cut-out
Pieces of colored paper in layers, pushed into the picture as if by hand. Best for stories for everyone: nature, history, children, how a day or a cycle goes.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** warm and concrete, one place or thing after the other. Short sentences; each one brings a piece of paper.
- `P.hills(c,{y,colors})` makes the ground, always first. `P.cut(c,{shape,x,y,size,color,t,from,sway,move:[x,y,when,seconds]})` puts one piece with its middle at x, y. Shapes: circle, box, star, heart, sun, cloud, tree, bush, house, mountain, boat, bird, fish, person, bottle, book, bulb; or `path` in a 100x100 box, with `w` and `h`.
- `P.strip(c,{text,x,y,size,color,ink,t})` writes on a strip of paper, at most five words. Light strips take dark ink; on red, blue and green use `ink:'#fff'`.
- What is far away comes first and is paler; what is near comes last, larger and stronger in color. Things enter from the side where they would come from: a bird from the left, a tree from below.
- Four or five colors in one video. `sway: 1.5` for things in wind or water, nothing else moves without a reason.
