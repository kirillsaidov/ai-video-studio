# Newspaper
Front pages that turn into the picture, cuttings on a table, and lines marked with a yellow pen. Best for history, news, economy, and "how it came to this".
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** say when and where first, then what happened, then what it meant. Every date, number and quotation needs a source; keep them in notes/.
- `P.front(c,{name,left,right,headline,deck,image,t,mark})` is a front page, once per scene. `P.cutting(c,{headline,text,source,x,y,w,turn,t,mark})` is a piece cut out; two or three can lie beside or over each other. `P.headline(c,{text,y,size})` is one large line. `P.quote(c,{text,who})` is what somebody really said.
- Words in `[[double brackets]]` are marked in yellow at the time `mark`, or at several times `mark:[a,b]`. One or two marks in a picture.
- **Never imitate a real newspaper, and never print a made-up headline or quotation as if it had been published.** Use a name that is clearly yours, such as the title of the video. A real quotation gets its source.
- Black on paper; red for a rule or one word, yellow only for the pen. Text to be read is at least 34 high; gray lines stand for the rest.
