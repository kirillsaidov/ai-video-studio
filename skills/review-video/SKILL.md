---
name: review-video
description: Check a video's pictures, code and claims before recording or publishing. Use after building or changing scenes, or when asked whether a video is ready.
---
# Review a video

You check what was built, before the user spends an evening recording it or shows it to others. After you, only they will look. (Judging a script of another AI in a job, before there are pictures, is the review-script skill.)
Change pictures freely. Change a sentence only when it is wrong, and ask first if it is recorded, because it has to be recorded again.

1. `node video.mjs review <video>` finds cut-off, tiny or overlapping text, missing images, empty pictures, and phrases missing from the script.
   For a video from footage, `node video.mjs timeline <video>` lists the problems instead.
2. `node video.mjs check <video>` compiles the code, for videos with `code/check.json`. What is shown on screen must be its real output.
3. Look at every scene. `node video.mjs stills <video> 1:3,1:9,2:4` (scene:second) prints the picture files; open them.
   Choose moments just after something appears and just before it leaves. Look for: attention on the right thing, unused space,
   text appearing before it is mentioned, highlighted parts matching the words, text that stands out clearly from what is behind it.
   What lies on tracks over the scenes is in these pictures too; it must not cover what the scene shows.
   Footage: `node video.mjs frames <video> 1,4.5,9` (seconds), a moment in every clip and under every title, and `tall` for the vertical version.
4. Compare the script with PLAN.md: every claim checked, every number with its comparison.
   `do script.changes '{"project":"..."}'` names sentences the user changed since the pictures were last checked: do the pictures still say the same?
5. When the video has been made: `node video.mjs verify <video>` checks the file, its length, sound and picture, and the text for YouTube.

Fix what you find, repeat step 1, and tell the user what you checked and what you could not. You cannot hear the recording; ask the user to listen.
