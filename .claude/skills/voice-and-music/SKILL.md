---
name: voice-and-music
description: Generate a voice for sentences or add background music in a style such as ambient, lofi, calm or energetic. Use when asked about narration without recording, a cloned voice, or music.
---
# Voice and music

The user normally records the narration. Generate a voice only when they ask: it costs money, and the text is sent to the provider.

## Voice
- The user picks the voice with **Generate voice** or on the Project page; `project <video> voice=openrouter` does the same. Without a choice the cheapest fitting one is used. If a key or voice is missing, use the configure-studio skill.
- `speak` and `compose` first print the price. Tell the user, and add `--yes` after they agree. In a scheduled video the limit decides.
- `node video.mjs speak <video>` fills sentences without a voice; `speak <video> 2` does scene 2, `2:3` its third sentence, `all` replaces everything, recordings too. Ask before `all`.
  In a footage project it fills voice-overs without a voice, or the one whose id you give.
- `node video.mjs voice <video> 2:3 cut 1.2-1.9` (or `keep`, `volume`, `pause`, `remove`) changes one recorded sentence; `voice <video> 2 undo` takes it back.
- Every take is kept. A sentence whose recording was stopped early is marked `unfinished` in `do projects.get`; tell the user, and let them record it again.
- Words that are pronounced wrongly: `"voice": {..., "say": {"dub": "dubb", "eq": "E Q"}}` in `project.json`. The script and captions keep the normal spelling.

## Music
There is no setting for it: choose what fits the video, or do what the user says. Say what you chose and why in one sentence.
- `node video.mjs music <video> <ambient|lofi|calm|energetic> [seed]` makes a simple track on this computer, free. Another seed gives another piece.
- `node video.mjs compose <video> "<description>"` uses ElevenLabs and costs money. Describe genre, instruments, mood and tempo, and ask for little change,
  so it stays behind the voice:
  - ambient: "slow ambient pads, no drums, warm and open, very little change"
  - lofi: "relaxed lofi, soft electric piano, dusty light drums, 75 bpm, no lead melody"
  - energetic: "light upbeat electronic, 118 bpm, muted plucks, steady soft kick, no drops"
- Never name an artist or a song. The user is responsible for the right to publish a track; check the provider's current terms with them.
- `"music": {"file": "audio/...", "level": -14}` in `project.json`: level in dB compared with the voice. For tutorials -18 to -12.
- Tutorials suit ambient, calm or lofi; energetic suits short showcases. You cannot hear the result, so ask the user to listen.
- The user has a recording as a file: put it into the project, then `do voice.upload '{"project":"...","file":"assets/voice.wav","scene":2,"sentence":3}'`. Without a sentence it is split at the pauses. No speech recognition is used.
