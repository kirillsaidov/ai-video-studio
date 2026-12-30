# AI Video studio

Make YouTube videos on your own computer: by hand, together with an AI, or on a schedule without you.

You write a script, or start from your own footage. The studio draws the scenes, records or generates the voice, puts everything on tracks, and makes the finished file with captions, chapters and a thumbnail. An AI assistant can do every step that you can.

It is made for tutorials, explainers and videos cut from footage. It runs locally as a web app, with a command line and an MCP server beside it.

## Gallery

| | |
|---|---|
| ![The Tracks page: preview, titles, scenes, voice and music](docs/images/tracks.jpg) | ![The Record page: script, preview and the sentence to read](docs/images/record.jpg) |
| **Tracks**: scenes, voice, music, and what lies over them | **Record**: read along, sentence by sentence |
| ![The AI panel beside the preview](docs/images/chat.jpg) | ![Twelve of the fourteen video styles](docs/images/styles.jpg) |
| **AI**: a chat beside the preview (example conversation) | **Styles**: Stickman, Characters, Maps, 3D, Realistic, Anime, Paper cut-out, Blueprint, Pixel, Bold type, Isometric, Newspaper |

## What it can do

- **Videos from a script**: narration in Markdown, pictures in HTML and JavaScript, your voice recorded over a live preview
- **Videos from footage**: cuts, titles, voice-over, stabilizing, crossfades, vertical versions; cut by selecting words
- **3D scenes** with [Blender](docs/BLENDER.md), which move with your words, also with your own 3D models
- **Styles**: fourteen looks, from stick figures to 3D. Make your own from a copy, and share it as one file
- **AI assistants**: Claude Code or OpenCode, as a chat or in a terminal. They go on working while you do something else, also with the page closed
- **Skills and tools**: read and change what the AI knows how to do, give it more tools through MCP, or connect other AI apps to the studio
- **Series**: say what a series is about and how many videos it has; the AI plans it, you approve the plan, and it makes one video after another, each building on the ones before
- **Jobs**: an order such as "every Monday, a short tip about D" is planned, built and checked without you
- **Voice, music, pictures and clips**: your own, made here, or generated through ElevenLabs and OpenRouter, within a spending limit
- **Result**: 720p to 4K at YouTube's loudness, with thumbnail, captions, chapters and text, in one download

The full list, and what is planned next, is in **[FEATURES.md](FEATURES.md)**.

## Quick start

With Docker:

```sh
cp .env.example .env
docker compose up -d --build
```

Or directly on your computer, with Linux, Node 22 or later, ffmpeg and a C++ compiler:

```sh
npm install
npx playwright-core install --with-deps chromium-headless-shell   # draws the scenes; asks for your password to add system libraries
cp .env.example .env
npm start
```

Open <http://localhost:4600> and press **New video**. The assistant, keys and optional downloads are set up in **Settings**; without them you can still write, record and make videos.
3D videos also need Blender, and work only without Docker for now: [docs/BLENDER.md](docs/BLENDER.md).

**[DEPLOYMENT.md](DEPLOYMENT.md)** has the rest: what to install first, all settings, other devices and HTTPS, updates and backups.

## Documentation

| File | About |
|---|---|
| [docs/GUIDE.md](docs/GUIDE.md) | Using the studio: projects, recording, footage, styles, jobs and series, skills, MCP, users, files |
| [docs/BLENDER.md](docs/BLENDER.md) | 3D videos: setting up Blender and connecting its window |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Installing, configuring, updating and backing up |
| [FEATURES.md](FEATURES.md) | What is planned and what is there |
| [CLAUDE.md](CLAUDE.md) | Rules for AI assistants that work in this folder |

## Safety

The studio can run commands on your computer through its terminal and assistant. It answers only to `localhost` and refuses requests from other websites. Do not open its port to a network without `ADMIN_PANEL=on` and HTTPS.
The pictures of a video are code. The studio shows them in a closed frame that cannot reach the page, your keys or other projects.
What you allow the AI runs with your rights and can reach your files: **Full access**, tools you add on the MCP page, and your open Blender window. All of it is off until you switch it on, and only a person can do that.

## Development

Node.js without a build step: `engine/` holds the abilities, `studio/` the web app, `video.mjs` the command line.

```sh
npm run format   # Prettier
npm run types    # type check of the shared files
npm test         # stand-ins for the paid services; needs about 4 GB of free memory
```

## Resources
* Map data: Natural Earth, public domain.

## License

[MIT](LICENSE). 


