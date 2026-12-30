---
name: build-scenes
description: Build or change the pictures of a video (scenes.js), including code, terminal, tables, charts and images. Use after the script is agreed, or when something on screen should look different.
---
# Build scenes

The script stands, and the user has agreed to it or ordered the video from the studio. Now each scene gets its picture, timed to the words. The pictures are looked at next, then the voice is recorded or generated, and the timing follows it by itself.
Recorded sentences stay as they are: change scenes.js, not the script, when a picture does not fit.

Follow the project's video style first: `do styles.read '{"style":"..."}'` gives its rules, parts and an example.
Read `examples/videos/parts/scenes.js` in the studio folder: it shows every ready-made part. Their options are in `engine/parts.js`,
the basic helpers in `engine/engine.js`.

- `scenes.js` has one `scene(c=>{...})` per `## ` heading in `SCRIPT.md`, in the same order. The picture is 1920x1080, whatever size is exported.
- `c.at('phrase')` is the moment a phrase is spoken. It must match the script exactly and occur once in that scene.
  After the user changed a sentence by hand, an old phrase still works at the same place of the new one; `review` names it. Tie it to the new words when you work on that scene.
  Never write times in seconds; they change when the user records. Small offsets such as `c.at('...')+.4` are fine.
- Parts: `P.title, text, code, output, terminal, table, bars, compare, counter, image, clip, blender, cards, end`; most styles add parts of their own. `t` is when a part appears, `out` when it leaves.
- `P.blender` shows a 3D scene. The blender-scenes skill explains how to make one.
- Light up a piece: write `[[name:text]]` in output, terminal or compare text, then `c.mark(part,'name',from,to)`.
- Something should change every few seconds, when the narration mentions it. Show one idea at a time. Text at least 26 px.
- Make a part yourself with `c.add`, `c.show`, `c.on` if none fits. Drawing must depend only on the time given, never on clocks or randomness.
- Another video of the user can be reused: read its `scenes.js` (`do text.read '{"project":"...","file":"scenes.js"}'`), and take pictures, clips and music with
  `do files.copy '{"project":"...","from":"...","file":"assets/x.png"}'`; `do files.list` with the other project shows what it has. Adapt a scene to this script and style, say what you reused, and never change the other video.
- Something small on top of a finished scene (a note, an arrow, a blurred area) can go on a track instead: the edit-footage skill explains the elements under "Tracks and elements". Tracks are easier for the user to move than code.
- Colours: `window.THEME={red:'#...'}` at the top of `scenes.js`; coloured type names: `window.TYPES`.

## Code and output must be real
Compile and run what is shown, and copy the actual output and error messages. For D, keep the code in `code/` and list it in
`code/check.json`; `node video.mjs check <video>` compiles it.

## Generated pictures
They cost money: name the price and ask the user first; in a job the spending limit decides. The images-and-clips skill has the commands, how to describe a picture, and what must not be made. Never invent or change real people.

## When done
Look at your work before you call it done: `node video.mjs review <video>` finds cut-off and overlapping text, `stills <video> 1:3,2:5` shows moments of scenes. The review-video skill says what to look for in them.
