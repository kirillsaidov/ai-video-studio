# 3D
Real things in a room with light and shadow, and a camera that moves. Best for objects and how they work: machines, buildings, physics, space, products, data as solid shapes. Rendering takes a while, so keep a video short or mix 3D with drawn scenes.
Example: `example/SCRIPT.md`, `example/scenes.js` and `example/3d/` in this folder. The blender-scenes skill explains how to build a 3D scene. All parts of the studio style work too.
- **Script:** talk about things that can be seen and touched. One place for each scene, two to four things in it, one change at a time.
- Each scene of the script has one 3D file, `3d/<name>.py`, shown with `P.blender(c,{file,cues})`. Everything that happens is tied to a cue, a phrase of the narration.
- **Shapes:** simple and solid, with round edges. Few colors: calm ones for the surroundings, one strong color for what matters, and it keeps its meaning in the whole video. The same thing looks the same in every scene: put it into a file of its own, such as `3d/things.py`, and import it.
- **Camera:** at eye height or a little above, and close enough that the things fill half of the picture. At most one slow move in a scene, while nothing else happens. Never cut or turn quickly.
- **Words:** sharp ones over the picture, few and short. `P.tag(c,{text,x,y,to:[x,y],t,out})` names a thing, `P.headline(c,{text,place:'top'|'bottom',t,out})` is one line. Letters inside the 3D scene only for a word on a thing. Code is never 3D: show it with the usual parts, beside or instead of the scene.
- Leave the place free where words will stand, and look at a still before you place a tag.
