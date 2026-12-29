# Isometric
Small blocks on a floor of squares, seen from above at an angle. Best for systems, networks, factories, cities, growth: many parts and what moves between them.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** place the parts one by one, then let something travel between them, then change one thing and show what happens.
- Squares: x runs to the lower right, y to the lower left, z up; 0, 0 is the middle of the picture. With a floor of 8 by 8, stay between -4 and 4.
- `P.floor(c,{x,y,w,d})` first. `P.block(c,{x,y,w,d,h,color,kind,label,t,out,grow:[height,when,seconds]})`: kind is plain, server, disk, screen or house; colors blue, red, gold, green, violet, white, gray, dark, or #rrggbb. `P.way(c,{points:[[x,y]],dashed})` is a way on the floor. `P.parcel(c,{points,t,seconds,every,until,color})` travels along it. `P.spot(c,x,y,z)` tells where a square is in the picture, for other parts.
- Leave at least one free square between blocks, and give ways straight lines along the squares. High things stand at the back (small x and y), so they hide nothing.
- One color has one meaning in the whole video. Blocks that are not talked about are white or gray. At most six labels at a time.
