# Pixel
Like a game from the eighties: a hero, a problem, a reward. Best for programming, learning, habits, and everything that has levels.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** someone wants something, something stands in the way, they find a tool. Humor is welcome; the facts stay exact.
- First `P.sky(c,{kind:'day'|'night'|'cave'})`, then `P.ground(c,{y})`. `P.sprite(c,{name,x,y,size,t,walk:[x,when,seconds],jump:[times]})` stands with its feet at y. Figures: hero, ghost, robot, computer, chest, key, coin, heart, star, flag, tree, cloud, door, bug; or `art`, rows of letters: k black, w white, r red, o orange, y yellow, g green, d dark green, b blue, c light blue, p violet, n brown, s skin, e gray, q dark gray, a dot is empty.
- `P.word(c,{text,x,y,size,color,blink})` for one to three words; `size` is the size of one picture point, 6 to 14. `P.say(c,{who,text,t})` for what somebody says, at most 90 letters. `P.meter(c,{label,from,to,at})` for energy, progress, time.
- Everything appears at once or in steps, never softly. One thing moves at a time.
- Do not use figures, names or music of real games.
