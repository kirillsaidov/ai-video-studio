# Video studio

Make videos on your own computer, by hand, together with an AI, or on a schedule without you.

- **Narrated videos from code**: a script in Markdown, pictures in HTML and JavaScript, your voice recorded sentence by sentence over a live preview
- **Videos from your footage**: a timeline with cuts, titles, voice-over, stabilizing, crossfades and vertical versions; cut by selecting words
- **Video styles**: Studio, Stickman, Characters, Maps and charts, Whiteboard, Realistic, Anime, or one of your own
- **AI assistant** next to the preview: Claude Code or OpenCode, as a chat or in its own window. Everything you can do with a button, it can do with a command
- **Other AI apps** can drive the studio through MCP
- **Scheduled videos**: an order such as "every Monday, a short tip about D" is planned, built, checked and finished without you
- **Voice**: record, upload, or generate it with ElevenLabs or OpenRouter. **Music**: your own, made here, or composed
- **Pictures and clips** generated through OpenRouter, only when you ask
- **Result**: 720p to 4K at YouTube's loudness, thumbnail, captions, chapters and text, in one download
- **Users**, if you want them: an admin panel with rights and spending limits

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

Claude Code and OpenCode are part of the image and independent of those on your computer: nothing of their logins or settings is shared.

- **Claude Code:** open a video, then AI, then the Claude Code tab, and log in once with your plan. Or save an Anthropic key in Settings.
- **OpenCode:** save your OpenRouter key and choose a model in Settings. The studio always starts it with these two. What you set up yourself, in the Terminal tab with `opencode`, counts only there.
- Logins, settings and conversations are in Docker volumes and survive a rebuild. `docker compose down -v` deletes them.
- For newer versions: `docker compose build --build-arg ASSISTANTS=$(date +%F)`, then `docker compose up -d`.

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

- download **Claude Code**, **OpenCode**, a **D compiler** (LDC or DMD, in the version you choose) and **speech recognition**, each with its size
- enter **keys**: one OpenRouter key for everything, or a separate one for the assistant, voice, speech recognition, images or video
- choose models, or let the AI decide each time which one fits
- set one **spending limit** for a day, a week or a month
- choose a design for the studio, light or dark

What belongs to one video is not in Settings. You choose it with **New video** and can change it on its **Project** page: style, size, frame rate, quality, voice, pace, language.

Or ask the assistant: "help me set up the studio". It follows the same list. Keys are better entered on the Settings page: what you write in the chat is kept in the conversation.
Keys are kept in the data folder (`DATA_DIR`), readable only by you. The page and the assistant see only their last four characters.

Every paid request shows its price first where the service publishes one, and is refused if it would pass the limit.
A working assistant holds a part of the limit, so several at once cannot pass it together. When a price is not known in advance, you are asked; with the limit used up, or for users of a shared key, it is refused.
ElevenLabs does not report costs in dollars, so enter your own price per 1,000 characters.

## Projects

The first page searches names and scripts, as a grid or a list. **New folder** makes a folder; drag videos onto it, and onto **Videos** to take them out. Select several with their box or `Ctrl`+click to move, archive or delete them together.
The menu of a project (**...** or right-click) renames, duplicates, archives, exports or deletes it.
Deleted projects wait in the trash until you empty it. An exported project is one zip with everything in it; **More > Import a project** brings it back, here or on another computer. By command: `node video.mjs do projects.export` and `projects.import`.

**Media** shows every file of a project: footage, uploads, generated pictures, recordings, music, results (also the guide video) and texts. Drag a file from there, or from your computer, onto the tracks.
**Tracks** shows scenes, voice, music and what lies over them, with sound waves and pictures. In a video with a script, scenes and voice follow the script; everything else can be placed freely.
Add, name, reorder, hide, mute, lock and delete tracks; the first one lies on top. **Add** has titles, text, name plates, callouts, shapes, arrows, highlights, blurred areas, backgrounds and captions. Move and resize them in the preview. Right-click, or **...**, shows what can be done with an item: copy, split, delete and more.

Changes are saved by themselves. **Save** (`Ctrl+S`) keeps a version you can go back to; the clock beside it lists them. Leaving a project with changes asks whether to keep or discard them. Recordings are never deleted by going back.

**AI** opens the assistant: a chat, a tab for each assistant that is set up, and a terminal. Files can be attached to a message. It can do everything the page can.

A path in the page opens in your file manager. In Docker that is impossible, so there it is copied instead.

## Video styles

A style decides how a video looks and how the AI makes it. *Realistic* and *Anime* use generated pictures that move slowly, so they cost money; all others are drawn by code and free.
To make your own, ask the assistant, for example: "copy the maps style, name it atlas, with green land". It is kept in `data/styles/`.

A style is a folder: `STYLE.md` (rules for the AI), `style.css`, `parts.js` (ready-made parts), `style.json` (name, and the description for generated pictures), `preview.jpg`, `example/`.

## Export

**Make video** starts with the project's size, frame rate and quality. Other values make another file beside the main one, for example `final-2160p60.mp4`. Drawn scenes are drawn in the chosen size, so text in 4K is sharp.

## Videos with a script

1. **New video**, and choose the repository it is about, if any.
2. **Plan it with the assistant**: the story first, then `SCRIPT.md`, then `scenes.js`. The preview follows along.
3. **Record**: choose a sentence and press `R`. Read along with the highlighted words. If you slip, press `R`, and press it
   again to continue from that sentence. To redo a sentence later, click it and press `R`; stop after it, and the rest stays.
   The sound is on disk while you speak, and every take is kept. A sentence you stopped in is marked "May be unfinished".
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

**Schedule** takes an order: what the video is about, made from a script, your footage folder or files you upload there, its style, size and voice, and when: now, once, or again and again.
A repeating order runs on chosen days of the week (every week, every second one, or for example the first Monday of the month) or days of the month, several times a day, every few hours, or by a cron line; the page shows the next dates. It can end after a date or a number of videos. Times are in the time zone of the studio (`TZ` in `.env` for Docker). **Edit** changes it later. You can also ask the assistant to plan, change or stop one.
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
styles/          the video styles
template/        what a new video starts from
examples/        a video that shows every ready-made scene part
test/            npm test, with stand-ins for the paid services; needs about 4 GB of free memory
                 npm run format and npm run types check the code while developing; nothing has to be built
.claude/skills/  how the assistant plans, builds, edits, checks and publishes
data/            settings, keys, spending, schedule, downloads (DATA_DIR)
videos/<name>/
  SCRIPT.md, scenes.js      narration and pictures, in videos with a script
  edit.json, media.json     timeline and footage, in videos from footage
  transcripts/              what was said in the footage
  PLAN.md                   purpose and facts to keep straight
  thumbnail.js              the YouTube thumbnail
  publish.json              title, description and tags
  project.json              style, size, frame rate, quality, voice, pace, repository, music
  layers.json               titles, pictures and sounds over drawn scenes
  look.json                 look and characters, for generated styles
  generated.json            which pictures and clips were generated
  assets/ footage/ audio/   pictures, uploaded footage, recordings and music
  code/                     code shown on screen; check.json and project/ let `check` compile it
  output/                   final.mp4, final-tall.mp4, thumbnail.png, captions.srt, chapters.txt
  build/                    temporary files, safe to delete
```

Pictures are tied to phrases: `c.at('some phrase')` is the moment that phrase is spoken. If the script no longer contains
the phrase, the preview says which one.

Git keeps scripts, scenes, timelines and code. Footage, recordings and rendered files are ignored, so back up `videos/` yourself.

## Other AI apps (MCP)

**Settings > Connections** makes a personal token and shows the command to paste, for example for Claude Code:

```sh
claude mcp add --transport http studio http://localhost:4600/mcp --header "Authorization: Bearer <token>"
```

Then ask there: "Make a two-minute stickman video about backups in the studio." The app creates the project and adds material, the studio's own assistant does the work, and its questions come back to you in the app.
Every action of the studio is available. Actions that cost money or delete something ask first. Keys can never be read. Removing the connection ends its access at once.

## Several users

Off by default: one user, no password. To turn it on, set `ADMIN_PANEL=on` in `.env` and start again. The page asks for a code that the studio prints when it starts
(`docker compose logs studio`), and you become the admin. Your videos and settings stay yours, and turning it off again brings you back to one user.

- **Users** creates, disables and deletes users, resets passwords, sets rights and spending limits, and shows storage, sessions, work and activity.
- Every user has own videos and settings. The admin has them too, and does not see the videos of others in the list.
- Your keys are shared, up to the limit you set. A user's own key replaces them.
- New users may use paid services within their limit. Scheduling, running code, the terminal and the shared folders are off until you allow them.
- **Someone with the terminal or running code can reach everything the studio can**, also the files of other users. Give these rights only to people you trust.
- Your Claude plan is only for you. Other users work with OpenCode, or with Claude Code and an Anthropic key.

For other devices, put the address into `ALLOWED_HOSTS` and use HTTPS, because browsers allow the microphone only there. With [Caddy](https://caddyserver.com) on the same computer, this `Caddyfile` is enough:

```
studio.example.com {
  reverse_proxy localhost:4600
}
```

## Safety

The studio can run commands on your computer through its terminal and assistant. It answers only to `localhost` and refuses requests
from other websites. Do not publish its port to a network without `ADMIN_PANEL=on` and HTTPS.
The pictures of a video are code. The studio shows them in a closed frame that cannot reach the page, your keys or other projects.

## Roadmap

Long-term plans are in [ROADMAP.md](ROADMAP.md).
