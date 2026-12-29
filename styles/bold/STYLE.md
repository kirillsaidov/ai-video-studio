# Bold type
Large words that move with the voice, on strong flat colors. Best for opinions, announcements, short videos, and one idea that should stay.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** short sentences with rhythm. Contrast helps: before and now, many and one. The picture repeats the word that matters, never the whole sentence.
- `P.words(c,{text,x,y,size|fit,color,how,t,out,align,turn,outline})`: one to three words in a line, `how` is slam, rise, slide or type; `fit:1720` makes the line fill the picture; `outline:'var(--cream)'`, the color of the ground, leaves only the edge of the letters. `P.flood(c,{color,t,from})` changes the ground: draw it before the words that stand on it, and give the earlier words an `out`. `P.number(c,{to,after,size,t})` counts. `P.run(c,{text,y,bg,color,speed})` is a running band.
- One to three things in the picture, as large as possible. At least one word is 250 high or more. A new ground every one or two sentences, at the word where the thought turns.
- Colors: black on orange, yellow and cream; cream or yellow on blue and black. Never blue on orange or orange on blue.
- In calm places nothing moves. A band runs in one scene of a video, not in all.
