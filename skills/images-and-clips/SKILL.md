---
name: images-and-clips
description: Generate pictures or short video clips with OpenRouter, for scenes, backgrounds or thumbnails. Use when the user asks for generated images or video, or when a scene needs an illustration that cannot be drawn with code.
---
# Generated pictures and clips

For what cannot be drawn with code: a place, a mood, a character. Scenes, footage projects and thumbnails use the files afterwards, so look and light have to fit the rest of the video.
They cost money and the description is sent to OpenRouter. Draw diagrams, code, charts and text with scene parts instead: that is free, exact and sharp (the build-scenes skill lists the parts).

- `node video.mjs image <video> "<description>" [--ratio 16:9] [--size 2K] [--from assets/x.png] [--name lake]`
- `node video.mjs clip <video> "<description>" [--seconds 5] [--ratio 16:9] [--size 1080p] [--from assets/first.png] [--sound]`
  Both print the price first. Tell the user, and add `--yes` after they agree. In a scheduled video the limit decides.
- The file lands in `assets/`; in a footage project also in the library. Look at it before you use it, and make it again only for a reason you can name.
- `clip <video> resume` collects a clip that was paid for while the studio stopped.
- **Model:** if none is set in Settings, you choose. `settings models images` and `settings models video` list them with prices, cheapest first.
  Take the cheapest that can do what you need (a picture to start from, the size, the length), and `--model <id>`. If the result is not good enough, go one step up and say so.
  Stay with one model for all pictures of a video. Without `--model` the studio takes the one used before, or the cheapest that fits.
- In styles made of generated pictures (Realistic, Anime, and the user's own copies of them) the look of the project (`do look.set`) is added to every request; `--plain` leaves it out.

## Description
Subject, place, light, viewpoint, style, in one or two plain sentences. For clips add one movement of the subject or the camera. No text in the picture: add it as a title.
For several pictures in one video, repeat the same words for style and light, or start from the first picture with `--from`.
A clip that continues a picture: make the picture first, then `clip --from` it.

## In scenes
`<img src="assets/lake.png">` with a scene part, or `P.clip(c,{src:'assets/x.mp4',from:0,dur:4,...})`.

## Limits
- No real or recognizable people, no imitation of a living artist's style, no brands. Never change real people in the user's photos or footage.
- Never show generated material as if it were real footage, a real product or a real result.
- The studio marks what was generated. If it looks real, YouTube requires "Altered content: Yes" when uploading; remind the user.
