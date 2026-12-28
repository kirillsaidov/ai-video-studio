# Stickman
A stickman lives through the story on white paper. Humor comes from poses and faces, not from many words.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** give the stickman a name, a wish and a problem. Short sentences with things that can be acted: walks, waits, asks, finds.
- **Picture:** one or two figures, at most three things. Everything stands on `P.ground(c)` at y=900. A new pose or face for every sentence, set on its phrase with `c.at`.
- `P.figure(c,{x,size,walk:[[toX,from,to]],pose:[[name,time]],face:[[name,time]],talk:[[from,to]],name,holding,color})` returns the figure for `P.say(c,{who,text,t,out,side,thought})`.
  Poses: stand, walk, run, wave, point, up, think, shrug, explain, cheer, hold, push, sad, sit, type. Faces: happy, neutral, sad, angry, thinking, surprised, wink.
- `P.thing(c,{kind,x,y,size,t,out})`: laptop, desk, chair, tree, house, book, phone, cup, bulb, cloud, box, plant, server, car, board, clock, coin, heart, star, question.
- Color only for the one thing that matters. A bubble has at most six words. Code and output stay real and are shown large, without a figure in front of them.
