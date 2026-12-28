---
name: configure-studio
description: Set up or change the studio - keys, assistant and model, voice, speech recognition, music, spending limits, scheduled videos, optional downloads. Use when the user asks to configure something, gives you a key, or a command says that a setting, key or component is missing.
---
# Configure the studio

`node video.mjs settings` (in the studio folder) shows every setting with its meaning and choices, which keys are set, which components are
installed, and what was spent. Start there. The Settings page shows the same things, so the user can always check your work.

## First set-up
Go through these one at a time. Ask what the user wants, recommend one choice with a reason, then set it. Skip what they do not need.
1. **What will they make?** Narrated programming videos, videos from their own footage, scheduled videos?
2. **Voice**: their own recordings (free), ElevenLabs (also for a cloned voice), or OpenRouter. With a generated voice, list the choices with
   `settings voices` or `settings models voice` and let them pick.
3. **Speech recognition**, only for footage: Vosk is free and private, OpenRouter is better with difficult sound and costs money. For Vosk, ask for the
   languages and size, and say how much each downloads: `components` lists them.
4. **Spending limits**: explain that scheduled videos spend nothing until `limits.video` is set.
5. **Scheduled videos**: `schedule.on` lets an AI work without asking. Turn it on only when the user clearly says so.

## Commands
- `node video.mjs settings set <name> <value>`
- `node video.mjs components add <name>` downloads something. Say what and how large, and wait for a yes.
- `node video.mjs settings test <key name>` tries a key.

## Keys
- Best: the user pastes a key on the Settings page under Keys. It then never appears in this chat. Say so once.
- If they give you a key here anyway, or ask you to save it, do it, without repeating it in your answer:
  `node video.mjs settings key openrouter <<'KEY'` with the key on the next line, then `KEY`. Never put a key in the command itself, in a file or in a script.
- One OpenRouter key is enough for everything. A separate one for a purpose (`openrouter.voice`, `.listen`, `.images`, `.video`, `.assistant`) is useful
  when the user wants OpenRouter to limit what that purpose can spend.
- Never read `keys.json` or `.env`, and never print a key.

## When done
Show what you changed in a short list, and what is still missing for what they want to make.
