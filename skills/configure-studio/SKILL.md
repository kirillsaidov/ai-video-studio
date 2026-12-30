---
name: configure-studio
description: Set up or change the studio - keys, assistant and model, voice, speech recognition, spending limit, D compiler, connections for other AI apps, jobs, optional downloads. Use when the user asks to configure something, gives you a key, or a command says that a setting, key or component is missing.
---
# Configure the studio

The user wants to make videos, not to configure. Set what the next video needs, explain each choice in a sentence, and leave the rest for the day it is needed.

`node video.mjs settings` (in the studio folder) shows every setting with its meaning and choices, which keys are set, which components are
installed, and what was spent. Start there. The Settings page shows the same things, so the user can always check your work.

## First set-up
Go through these one at a time. Ask what the user wants, recommend one choice with a reason, then set it. Skip what they do not need.
1. **What will they make?** Narrated programming videos, videos from their own footage, series, videos made alone?
2. **Generated voice**, only if they want one: a key for ElevenLabs (also for a cloned voice) or OpenRouter. The service and the voice themselves are chosen in each project.
3. **Speech recognition**, for footage and the microphone in the chat, never for recording a script: Vosk is free and private, OpenRouter is better with difficult sound and costs money. For Vosk, ask for the
   languages and size, and say how much each downloads: `components` lists them.
4. **Spending limit**: one amount (`limits.amount`) for a day, a week or a month (`limits.period`). Jobs spend nothing until it is set.
5. **Jobs** (videos and series made by the AI alone): `schedule.on` lets an AI work without asking. Turn it on only when the user clearly says so. What to order and how is in the order-jobs skill.

Not here: style, size, frame rate, quality, voice, pace and language belong to one video. Use `node video.mjs project <video>`. Music is never a setting; choose it for the video or follow the user's words.

## Models
The assistant and its usual model: `assistant.tool`, `assistant.claude`, `assistant.model`. One project can have another: `node video.mjs do assistant.choose '{"project":"...","with":"claude","model":"sonnet"}'`; without `with` and `model` it follows the settings again.
Claude Code works with the user's Claude plan, or an Anthropic key. OpenCode needs an OpenRouter key and a model: `settings models chat` lists them with prices.
`studio.assistants` is how many assistants work at the same time, `studio.jobs` how many videos are made at once; more need more memory.
What the assistant may do (`assistant.claude.mode`, `assistant.opencode.mode`, `assistant.permit` for one project) can only be changed by a person: send the user to the button beside the model in the chat, or to Settings. `assistant.list` shows what is chosen. Jobs have their own choice, made in the form of a new job.
`images.model` and `video.model` are normally empty: you choose for each video. `settings models images` and `settings models video` list prices, cheapest first. Set one only if the user wants always the same.

## Skills
What the assistants know how to do stands on the **Skills** page: read, change, add, remove, and restore the original of a built-in one. The write-skills skill does the same by command. A wish such as "always explain code like this" is a skill, not a setting.

## D compiler
`components versions` lists LDC and DMD versions; `components add ldc@1.43.0` downloads one, `settings set d.active ldc@1.43.0` chooses it.

## Blender
3D videos need Blender 5.1 or newer. `do blender.status` says what is missing. A person sets it up on the page **MCP > Blender**: where the program is, a test, and whether you may use the Blender window they have open. You cannot switch these on. `docs/BLENDER.md` has every step; explain it one step at a time.

## Tools over MCP
`do tools.list` shows the tools of other programs that the user gave you, and the problem of one that does not answer. Only a person adds or switches them, on the page **MCP**. Tell the user what to enter: the command or address from the instructions of the tool, and the name of each key, never its value.

## Other AI apps
The user makes a token for MCP under Settings > Connections; you cannot do it for them. It is shown once and gives access to everything they can do.

## Commands
- `node video.mjs settings set <name> <value>`
- `node video.mjs components add <name>` downloads something. Say what and how large, and wait for a yes.
- `node video.mjs settings test <key name>` tries a key.

## Keys
- Best: the user pastes a key on the Settings page under Keys. It then never appears in this chat. Say so once.
- In the studio's own chat you cannot save a key; send them to the Settings page. Elsewhere, if they give you a key anyway, or ask you to save it, do it, without repeating it in your answer:
  `node video.mjs settings key openrouter <<'KEY'` with the key on the next line, then `KEY`. Never put a key in the command itself, in a file or in a script.
- One OpenRouter key is enough for everything. A separate one for a purpose (`openrouter.voice`, `.listen`, `.images`, `.video`, `.assistant`) is useful
  when the user wants OpenRouter to limit what that purpose can spend.
- Never read `keys.json` or `.env`, and never print a key.

## When done
Show what you changed in a short list, and what is still missing for what they want to make.
