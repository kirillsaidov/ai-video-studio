---
name: voice-and-music
description: Generate a voice for sentences or make, vary and place background music in 18 styles. Use when asked about narration without recording, a cloned voice, or music.
---
# Voice and music

The script is written and the pictures are timed to it; now it gets its sound. The user normally records the narration. Generate a voice only when they ask: it costs money, and the text is sent to the provider.

## Voice
- The user picks the voice with **Generate voice** or on the Project page; `project <video> voice=openrouter` does the same. Without a choice the cheapest fitting one is used. If a key or voice is missing, the configure-studio skill says how the user adds it.
- `speak` and `compose` first print the price. Tell the user, and add `--yes` after they agree. In a scheduled video the limit decides.
- `node video.mjs speak <video>` fills sentences without a voice; `speak <video> 2` does scene 2, `2:3` its third sentence, `all` replaces everything, recordings too. Ask before `all`.
  In a footage project it fills voice-overs without a voice, or the one whose id you give.
- `node video.mjs voice <video> 2:3 cut 1.2-1.9` (or `keep`, `volume`, `pause`, `remove`) changes one recorded sentence; `voice <video> 2 undo` takes it back.
- Every take is kept. A sentence whose recording was stopped early is marked `unfinished` in `do projects.get`; tell the user, and let them record it again.
- Words that are pronounced wrongly: `"voice": {..., "say": {"dub": "dubb", "eq": "E Q"}}` in `project.json`. The script and captions keep the normal spelling.

## Music
There is no setting for it: choose what fits the video, or do what the user says. Say what you chose and why in one sentence.
- `node video.mjs music <video> <style> [seed]` makes a piece on this computer, free. Styles: ambient, calm, piano, meditation, acoustic, lofi, hip-hop, jazz, funk,
  corporate, energetic, synthwave, house, techno, drum-and-bass, 8-bit, cinematic, suspense. The seed decides key, chords, melody and rhythm: the same settings and seed
  give the same piece, no seed a new one. More: `--bpm 90 --key D --mood bright|dark --energy low|medium|high --busy low|medium|high --length 120|video --parts pad,chords,melody,bass,drums`.
- A new piece is used at once only if there is no music yet; otherwise it is listed (`do music.list`). `--use` puts it under the whole video.
  Variation: `music <video> --like audio/music-lofi-42.wav`. Offer two or three seeds and let the user choose by listening.
- Music lies on tracks as pieces (`"op":"music"` in `edit`): several, moved, split, trimmed, with `fadeIn`, `fadeOut`, `volume`, `loop`. Change it at a new chapter, or stop it where silence helps.
  `do music.use '{"project":"...","file":"audio/...","time":40}'` adds one at a time; without `time` it replaces all music.
- `node video.mjs compose <video> "<description>"` uses ElevenLabs and costs money. Describe genre, instruments, mood and tempo, and ask for little change,
  so it stays behind the voice:
  - ambient: "slow ambient pads, no drums, warm and open, very little change"
  - lofi: "relaxed lofi, soft electric piano, dusty light drums, 75 bpm, no lead melody"
  - energetic: "light upbeat electronic, 118 bpm, muted plucks, steady soft kick, no drops"
- Never name an artist or a song. The user is responsible for the right to publish a track; check the provider's current terms with them.
- `project <video> music.level=-16`: level in dB compared with the voice, for all music. For tutorials -18 to -12.
- Tutorials suit ambient, calm, lofi, piano or corporate; energetic, house and synthwave suit short showcases. You cannot hear the result, so ask the user to listen.
- The user has a recording as a file: put it into the project, then `do voice.upload '{"project":"...","file":"assets/voice.wav","scene":2,"sentence":3}'`. Without a sentence it is split at the pauses. No speech recognition is used.
