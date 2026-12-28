# Video studio

Make videos on your own computer, by hand, together with an AI, or on a schedule without you.

- **Narrated videos from code**: a script in Markdown, pictures in HTML and JavaScript, your voice recorded sentence by sentence over a live preview
- **Videos from your footage**: a timeline with cuts, titles, voice-over, stabilizing, crossfades and vertical versions; cut by selecting words
- **AI assistant** next to the preview: Claude Code or opencode. Everything you can do with a button, it can do with a command
- **Scheduled videos**: an order such as "every Monday, a short tip about D" is planned, built, checked and finished without you
- **Voice**: record, upload, or generate it with ElevenLabs or OpenRouter. **Music**: your own, made here, or composed
- **Pictures and clips** generated through OpenRouter, only when you ask
- **Result**: 1080p at YouTube's loudness, thumbnail, captions, chapters and text, in one download

## Start with Docker

```sh
cp .env.example .env      # set VIDEOS_DIR, REPOS_DIR and FOOTAGE_DIR
docker compose up -d --build
```

Open <http://localhost:4600>.

| Setting in `.env` | In the container | Used for |
|---|---|---|
| `VIDEOS_DIR` | `/app/videos` | projects: scripts, scenes, timelines, recordings, finished videos |
| `REPOS_DIR` | `/repos` | your repositories, read-only unless `REPOS_MODE=rw` |
| `FOOTAGE_DIR` | `/footage` | your videos, photos and sounds, always read-only |

To bind more folders, copy `compose.override.example.yaml` to `compose.override.yaml` and list them there.
On Linux, set `PUID` and `PGID` to the output of `id -u` and `id -g`, then build again.

## Start without Docker

Needs Linux, Node 22 or later, ffmpeg with libx264 and vidstab, and a C++ compiler for the terminal. Vosk also needs Python 3.11 or later with `venv`.

```sh
npm install
npx playwright-core install chromium-headless-shell
cp .env.example .env
npm start
```

## Settings

Nothing optional is downloaded until you choose it. **Settings** shows what is missing and lets you

- download **Claude Code**, **opencode**, the **D compiler** and **speech recognition**, each with its size
- enter **keys**: one OpenRouter key for everything, or a separate one for the assistant, voice, speech recognition, images or video
- choose models, voice, music, and **spending limits** for one video and for a month

Or ask the assistant: "help me set up the studio". It follows the same list, and can save a key you give it.
Keys are kept in the data folder (`DATA_DIR`), readable only by you. The page and the assistant see only their last four characters.

Every paid request shows its price first where the service publishes one, and is refused if it would pass a limit.
ElevenLabs does not report costs in dollars, so enter your own price per 1,000 characters.

## Videos with a script

1. **New video**, and choose the repository it is about, if any.
2. **Plan it with the assistant**: the story first, then `SCRIPT.md`, then `scenes.js`. The preview follows along.
3. **Record**: choose a sentence and press `R`. Read along with the highlighted words. If you slip, press `R`, and press it
   again to continue from that sentence. To redo a sentence later, click it and press `R`; stop after it, and the rest stays.
4. **Listen** with `Space`. Arrow keys move between sentences.
5. **Make video** when every sentence has a voice, then **Publish**.

Change **Pace** before recording if reading feels too fast or slow. Editing a sentence in the script means recording that sentence again; the others are kept.

For a selected sentence: **Edit** cuts, keeps a part, changes volume or adds a pause. **Upload** takes a recording of the sentence, the scene
or the whole video and divides it at your pauses. **Generate voice** sends the text to the service you chose. **Undo** takes back the last change.
None of this uses speech recognition.

## Videos from footage

1. **New video**, "Your own footage", and wide, vertical or both.
2. **Add footage** from `FOOTAGE_DIR` or upload it. The originals are never changed; the studio works with small copies.
3. Arrange it yourself, or tell the assistant: "Make a two-minute story of our hike. The lake is the high point, and keep Anna's joke."
   It looks at still pictures from your footage, but it cannot hear, so tell it which sounds matter.
4. On the timeline: drag clips to move them, drag their ends to trim, `S` splits, `Delete` removes, `Ctrl+Z` undoes. Titles and voice-over stay with their clip.
5. **Transcript**: with speech recognition on, select words to cut them. It also gives you captions.

**Speech recognition** is off at first. *Vosk* is free, runs on your computer and has models for English, Russian and Kazakh; its text has no punctuation.
*OpenRouter* is paid and receives the sound. With several languages, Vosk tries each one you downloaded on a part of the recording and keeps the best match.

## Scheduled videos

**Schedule** takes an order: what the video is about, script or footage, voice, music, a spending limit, and when: now, once, daily or weekly.
The assistant works through the stages, and the studio checks each one itself, down to the length, sound and picture of the finished file.
After three failed attempts, or when it cannot go on, the video shows **Needs you** with one question. Your answer continues it.
With your own voice, it prepares everything and waits for your recordings. You upload the finished video yourself.

- Turn it on once on the Schedule page. Without a spending limit, scheduled videos spend nothing.
- The studio has to be running at that time. If it was closed, the video starts when you open it again, and one that was cut off continues.
- The assistant may write only in its project and run the studio's commands. It sees repositories through `video.mjs repo`, which leaves out files that usually hold secrets, such as `.env`, and sees footage through `media`. Reading websites is a separate setting.
- For programming videos the studio compiles and runs code the AI wrote. With `npm start` that happens with your user account; in Docker it stays in the container.

## Files

```
video.mjs        command line; run it without arguments for help
engine/          everything the studio can do: script timing, timeline, rendering, sound, services, schedule
studio/          the web app: server.mjs and public/
template/        what a new video starts from
examples/        a video that shows every ready-made scene part
test/            npm test, with stand-ins for the paid services
.claude/skills/  how the assistant plans, builds, edits, checks and publishes
data/            settings, keys, spending, schedule, downloads (DATA_DIR)
videos/<name>/
  SCRIPT.md, scenes.js      narration and pictures, in videos with a script
  edit.json, media.json     timeline and footage, in videos from footage
  transcripts/              what was said in the footage
  PLAN.md                   purpose and facts to keep straight
  thumbnail.js              the YouTube thumbnail
  publish.json              title, description and tags
  project.json              pace, repository, voice and music
  generated.json            which pictures and clips were generated
  assets/ footage/ audio/   pictures, uploaded footage, recordings and music
  code/                     code shown on screen; check.json and project/ let `check` compile it
  output/                   final.mp4, final-tall.mp4, thumbnail.png, captions.srt, chapters.txt
  build/                    temporary files, safe to delete
```

Pictures are tied to phrases: `c.at('some phrase')` is the moment that phrase is spoken. If the script no longer contains
the phrase, the preview says which one.

Git keeps scripts, scenes, timelines and code. Footage, recordings and rendered files are ignored, so back up `videos/` yourself.

## Safety

The studio can run commands on your computer through its terminal and assistant. It answers only to `localhost` and refuses requests
from other websites. Do not publish its port to a network.

## Roadmap

- Codex as a third assistant
- Upload to YouTube as a private video
