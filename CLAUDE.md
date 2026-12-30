# Video studio

Videos made from code and narration, or from the user's footage. docs/GUIDE.md describes the files and the workflow; read it before changing the studio.
User documents: README.md (short), docs/GUIDE.md, DEPLOYMENT.md, FEATURES.md (planned and available); keep them right when something changes.
Each video is a folder in videos/ (or VIDEOS_DIR). The user sees only its name (`title` in project.json); the folder is its id. Commands take both. Use the name when you speak of a video. With a script: SCRIPT.md, scenes.js, code/, 3d/ (Blender). From footage: edit.json, media.json. Both: PLAN.md, assets/.
Everything the user can do in the studio is also a command: `node video.mjs`, and `node video.mjs do` for the rest. A new ability is one function in engine/ and one entry in engine/actions.mjs; the page, `node video.mjs do <action>` and MCP (engine/mcp.mjs) all use that entry.
The only thing kept from the AI: what an assistant may do (`byPerson` in engine/actions.mjs).

## Making a video
Skills with the details: plan-video, video-styles, build-scenes, review-video, publish-video, voice-and-music, edit-footage, images-and-clips, blender-scenes (3D),
configure-studio (settings, keys, downloads), order-jobs (order videos that an AI makes alone, and look after them), make-video (make one alone), make-series (several videos that build on each other),
review-script (the separate reviewer of a job), write-skills (add or change a skill).
Originals are in skills/. What the user changed, added or removed is in their data folder; the studio gives assistants the skills that count now. Change one for the user with `do skills.write`, not in skills/.
- Commands that cost money print the price first. Ask the user, then add `--yes`. Never read or print keys.
- Discuss the plan, then the script, with the user before building scenes. They record the narration themselves in the studio;
  a generated voice is optional and only used when they ask. Recording from a script never uses speech recognition; it is only for footage.
- Scripts are one natural story in the user's voice, not a list of features or points.
- SCRIPT.md: one "## " heading per scene, a blank line between paragraphs. scenes.js: one scene(...) per heading, in order.
- Tie pictures to phrases with c.at('phrase'); the phrase must appear exactly once in that scene. Ready-made parts:
  examples/videos/parts/scenes.js; helpers: engine/parts.js and engine/engine.js.
- Code and output on screen must be real: compile it, and show the actual output and compiler errors
  (`node video.mjs check <video>` for D).
- Check claims against the library's docs and source. Keep performance claims honest.
- Run `node video.mjs review <video>`, then look at the changed scenes with `node video.mjs stills <video> 3:10,3:25` (scene:second).
- Style, size, frame rate, quality and voice are chosen in each project (`node video.mjs project <video>`), never in the studio's settings. Follow the project's style.
- Footage: change the timeline only with `edit`. Never alter or invent real people.
- A new command or setting for users: name it in the skill it belongs to (test/skills.test.mjs checks the names).
- After changing the studio: `npm run format`, `npm run types` and `npm test`.
- Once recording has started, change the script only when asked: every edited sentence has to be recorded again.
