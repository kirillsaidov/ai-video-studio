# Deployment

The studio runs on one computer and is opened in a browser. Docker is the easiest way.

## With Docker

Needs Docker with Compose, about 4 GB of disk space for the image, and 4 GB of free memory.

```sh
cp .env.example .env            # change what you need, see below
docker compose up -d --build    # the first build takes several minutes
```

Open <http://localhost:4600>. `docker compose logs -f studio` shows what it does, `docker compose down` stops it.

On Linux, set `PUID` and `PGID` in `.env` to the output of `id -u` and `id -g` before building, so that files belong to you.
To bind more folders, copy `compose.override.example.yaml` to `compose.override.yaml` and list them there.

## Without Docker

Needs Linux, [Node](https://nodejs.org) 22 or later, ffmpeg with libx264 and vidstab, and make, Python and a C++ compiler to build the terminal. The speech recognition Vosk needs Python 3.11 or later with `venv`. On Debian and Ubuntu, everything except Node:

```sh
sudo apt install ffmpeg g++ make python3 python3-venv
sudo apt install bubblewrap     # only for 3D videos
```

Once, in the folder of the studio:

```sh
npm install
npx playwright-core install --with-deps chromium-headless-shell   # draws the scenes; asks for your password to add system libraries
cp .env.example .env                                              # change what you need, see below
```

Then, every time:

```sh
npm start
```

Open <http://localhost:4600>. The studio runs as long as this terminal is open; `Ctrl+C` stops it. Jobs are done only while it runs.

3D videos need Blender 5.1 or newer and `bubblewrap` as well: [docs/BLENDER.md](docs/BLENDER.md). In Docker they are not available yet.

## Settings in `.env`

| Name | Default | Used for |
|---|---|---|
| `PORT` | `4600` | Address: `http://localhost:4600` |
| `VIDEOS_DIR` | `./videos` | Projects: scripts, scenes, recordings, finished videos. In the container: `/app/videos` |
| `REPOS_DIR` | `./repos` | Your repositories, for videos about code. In the container: `/repos` |
| `FOOTAGE_DIR` | `./footage` | Your videos, photos and sounds, only read. In the container: `/footage` |
| `REPOS_MODE` | `ro` | Docker: `rw` lets the assistant change the repositories |
| `PUID`, `PGID` | `1000` | Docker: owner of the files; build again after a change |
| `TZ` | `UTC` | Docker: the clock of the studio, for the days of the spending limit. Pages and new orders use the time zone of the browser |
| `RENDER_JOBS` | `4` | Scenes drawn at the same time; lower it if memory runs out |
| `DATA_DIR` | `./data` | Without Docker: settings, keys, spending, jobs, downloads, and your own styles, skills and tools |
| `BLENDER` | | Without Docker: where Blender is, if the studio does not find it. A place entered on the MCP page wins; `off` = never use it |
| `BLENDER_PORT` | `9876` | Without Docker: the port of the add-on in your open Blender |
| `ADMIN_PANEL` | `off` | Several users with passwords |
| `ALLOWED_HOSTS` | | Other addresses the studio may be opened at; only with the admin panel |
| `OPENROUTER_API_KEY`, `ELEVENLABS_API_KEY`, `ANTHROPIC_API_KEY` | | Optional; keys can also be saved in the app, and those win |

## AI assistants in the container

Claude Code and OpenCode are part of the image and independent of those on your computer: no login or setting is shared.

- **Claude Code**: open a video, then **AI**, then the **Claude Code** tab, and log in once. Or save an Anthropic key in Settings.
- **OpenCode**: save an OpenRouter key and choose a model in Settings. The studio always starts it with these two. What you set up yourself with `opencode` in the Terminal tab counts only there.
- Newer versions: `docker compose build --build-arg ASSISTANTS=$(date +%F)`, then `docker compose up -d`.

Without Docker, the studio uses those installed on your computer, or downloads them in Settings.

## Other devices and HTTPS

The port is open only to this computer, because the studio can run commands. For other devices:

1. In `.env`, set `ADMIN_PANEL=on` and `ALLOWED_HOSTS=studio.example.com`, then `docker compose up -d`.
2. Open the studio, and enter the code from `docker compose logs studio`. You become the admin.
3. Put HTTPS in front; browsers allow the microphone only there. With [Caddy](https://caddyserver.com) on the same computer, this `Caddyfile` is enough:

```
studio.example.com {
  reverse_proxy localhost:4600
}
```

What users may do is described in the [guide](docs/GUIDE.md#several-users).

## Restarts

Tasks of the AI and videos being made go on by themselves after `docker compose restart`, an update or a restart of the computer; see [Work](docs/GUIDE.md#work). The computer has to be on: while it sleeps, everything pauses. With Docker, the studio starts again with the computer if Docker does.

Without Docker, `Ctrl+C` ends the studio and **Make video**, while tasks of the AI that already run go on. What waits continues at the next start.

## Update

```sh
git pull
docker compose up -d --build                # with Docker
npm install && npm start                    # without Docker; stop the old one first
```

Projects, settings and logins stay.

## Backup

Git keeps the studio, not your work. Two things need a copy:

- **Projects**: the folder `VIDEOS_DIR`. A single project can also be exported as a zip in the app.
- **Settings, keys, jobs, chats, logins, and your own styles, skills and tools**: without Docker the folder `DATA_DIR`; the logins of the assistants then stay in your home folder. With Docker they are in volumes:

```sh
# save; the file contains your keys and logins, so keep it private
docker compose exec -T studio tar cz -C / data home/node/.claude home/node/.config/opencode home/node/.local/share > studio-backup.tgz
# bring back, then restart
docker compose exec -T studio tar xz -C / < studio-backup.tgz && docker compose restart
```

`docker compose down -v` deletes these volumes.

## Common problems

| Problem | Solution |
|---|---|
| "Port 4600 is in use" | Set another `PORT` in `.env` |
| The studio cannot write to `videos/` | Set `PUID` and `PGID`, then build again; the folder has to belong to that user |
| The computer runs out of memory | Lower `RENDER_JOBS` |
| No microphone on another device | Open the studio through HTTPS |
| "This address is not allowed" | Add the address to `ALLOWED_HOSTS` |
| Something about Blender or 3D | See [docs/BLENDER.md](docs/BLENDER.md#problems) |
