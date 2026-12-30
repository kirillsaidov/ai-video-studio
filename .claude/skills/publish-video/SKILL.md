---
name: publish-video
description: Prepare a video for YouTube - title, description, tags and thumbnail. Use when a video is nearly done, or when asked for its thumbnail or text.
---
# Publish a video

The video is nearly done. This is what people see before they decide to watch, and what they were promised when they do. The user uploads it themselves; nothing here publishes anything.

- **publish.json** in the video's folder: `{"title": "...", "description": "...", "tags": ["..."]}`. The Publish page shows and edits it.
  - The title is not the name of the video in the studio: the name is for finding it there (`do projects.rename`), and only suggested while the title is empty.
    `do publish.set '{"project":"...","title":"..."}'` changes one of the three and keeps the others.
  - Title: at most 100 characters, the subject in the first 50, true to the video.
  - Description: what the viewer gets in the first two lines, then links and install commands. Check that links open.
    Do not add chapters; the studio adds them. Together they may have 5000 characters.
  - Tags: 5 to 10, at most 500 characters in total.
- **thumbnail.js**: one `thumbnail(c=>{...})`, drawn with the same helpers as a scene (1920x1080, saved as 1280x720).
  Two to four huge words and one picture, readable at the size of a stamp. Do not repeat the title, and keep the lower right corner free: YouTube puts the length there.
  Make it with `node video.mjs thumbnail <video>`, then look at `output/thumbnail.png`.
- Then `node video.mjs verify <video>` checks the finished file and the text.
- Footage projects: chapters come from titles with a `chapter`. A good thumbnail is often one frame: `frames <video> 12.5 keep` saves it in `assets/`; draw it large in thumbnail.js. Do not change how real people look in it.
- A generated picture for the thumbnail costs money: name the price and ask first. The images-and-clips skill has the commands.
- If generated pictures or clips look real, tell the user to answer Yes under "Altered content" when uploading.
- When every sentence has a voice, the user presses **Make video**, or run `node video.mjs final <video>`. `--size 2160 --fps 60 --quality high --codec h265` make another file beside it.
- **Download for YouTube** on the Publish page holds everything to upload. Uploading is done by the user.
