---
name: video-styles
description: Choose, follow, copy or make a video style (Studio, Stickman, Characters, Maps and charts, Whiteboard, Realistic, Anime, Paper cut-out, Blueprint, Pixel, Bold type, Isometric, Newspaper, or the user's own). Use when choosing how a video looks, when the user wants another look, or wants a style of their own.
---
# Video styles

A style decides how a video looks and what kind of story it needs: its rules reach script, scenes and generated pictures. So it is chosen before the script, for each project, never in Settings.

`node video.mjs do styles.list` shows them all, `do styles.read '{"style":"maps"}'` the rules and an example of one. `project <video> style=maps` chooses it.

## Which one
- **studio**: code, libraries, numbers. **whiteboard**: how something works. **maps**: places, history, trade, change over time. **stickman**: a story with humor.
  **characters**: people at work or in daily life. **realistic, anime**: mood and stories; every picture costs money, so name the price and ask.
  **papercut**: nature, history, stories for everyone. **blueprint**: how a machine, a building or a program is made. **pixel**: programming and learning, with humor.
  **bold**: opinions, announcements, short videos. **isometric**: systems, networks, cities, growth. **newspaper**: history, news, economy; never with made-up headlines of real papers.
- Suggest one with a reason, and let the user decide. After scenes exist, another style means building them again; say so.

## A style of the user's own
1. Ask for an example they like and what matters: colors, letters, movement, mood. Do not copy a brand, a series or a living artist.
2. `do styles.copy '{"from":"whiteboard","name":"chalk","label":"Chalkboard","about":"..."}'` from the closest one.
3. `do styles.write '{"style":"chalk","file":"style.css","text":"..."}'`, and the same for `STYLE.md` (rules for you: script, picture, parts, colors), `parts.js` (new parts, added with `Object.assign(P,{...})`) and `style.json` (`prompt` and `avoid` for generated pictures).
   A part draws only from the time it is given, never from clocks or randomness.
   How the AI should work, and not how things look, is a skill: the write-skills skill makes one.
4. Make a project with it, build one scene, run `review` and look at `stills`. Text needs a contrast of at least 4.5 to 1.
