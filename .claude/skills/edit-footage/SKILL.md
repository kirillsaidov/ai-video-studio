---
name: edit-footage
description: Make a video from the user's own footage, photos and sound - find the best moments, build and change the timeline, titles, voice-over, vertical versions. Use when a project was made from footage, or when asked to cut, shorten or restyle such a video.
---
# Edit footage

The user filmed this, and often it cannot be filmed again. You choose, order and shorten; they watch the result, record a voice-over if there is one, and publish.
The timeline is `edit.json`. Change it only with `node video.mjs edit <video> '<operations>'`; without operations it explains them all. Every change can be undone,
by you and by the user. Originals are never changed.

## 1. Look at everything
- `media <video> add <folder>` if nothing is there yet, then `media <video>` for the list.
- For each video: `media <video> <name>` (shots, shake, sharpness, loudness, words) and `media <video> <name> pictures`; open every picture it prints.
  The times on the pictures are seconds in that file. Look closer with `pictures 12-20`.
- Something from another video of the user, such as an intro or music: `do files.copy '{"project":"...","from":"...","file":"..."}'`. It is a copy; the other video stays as it is.
- Speech: if recognition is set up, `transcribe <video>`. If not, say what it would add and let the user decide.
- You cannot hear. Loudness and words tell you where something is said or happens; ask the user about sound that matters.

## 2. Agree on the story
Ask what it is for, who will see it, how long, and which people or moments matter. Then propose a short story with a beginning, a middle and an end, naming the clips.
For a trip: where and with whom, setting off, what happened, the high point, the way it ended. Not every clip belongs in it. Write it into PLAN.md.

## 3. First cut
- Put the clips in order, each with the part that matters. Usual lengths: 2 to 5 seconds for a view, longer when someone speaks or something unfolds. Vary them.
- Cut on movement or a change of place. Cut sentences at pauses, a little before the first word and after the last.
- Leave out blurry, very shaky or repeated shots. `stabilize` helps with mild shake; keep it off when the camera turns on purpose.
- Plain cuts are normal. A crossfade (`fade` 0.5 to 1) means that time or place changes.
- Keep good original sound: laughter, water, wind in moderation, words. Mute (`volume` -60) noise and private talk.
- Titles: few and short, on screen long enough to read twice. `chapter` on a title makes a YouTube chapter.
- Vertical (`format` tall): choose `x` for each clip so that the subject stays visible, or `fit` blur. Check it with `frames <video> <times> tall`.
- Voice-over only where the pictures do not say it themselves; the user records it or generates it in the studio.
- Voice-overs that are recorded stay as they are unless the user asks. A generated voice costs money: name the price and ask first.
- Music: the voice-and-music skill lists the free kinds and how to place them. It gets quieter under speech and other sound.

## 4. Check
`timeline <video>` lists problems. Look at `frames <video> 1,4,9` for every clip and title, then fix framing, order and rhythm. Tell the user what to watch for, above all in the sound.

## Titles, pictures and sounds over a script video
The same `edit` works there for everything placed over the clips; the scenes themselves follow SCRIPT.md. See `edit <video>` without operations.

## Tracks and elements
- The first track lies on top and covers those below. Make as many as needed, for things that belong together, with names the user understands. Hide, mute, lock and reorder with `track-set`.
- Videos can lie on any visual track (`"op":"picture"`): `width`, `x`, `y`, `speed`, `zoom` with `cropX`, `cropY`, own sound with `volume` (-60 = silent), `fadeIn`, `fadeOut`.
- The main row (`main`: joined clips, or the scenes) is a track too. What lies below it shows where the main row is smaller (`scale`, `atX`, `atY`), transparent (`opacity`) or hidden:
  a clip beside a background, two videos side by side. For scenes these belong to the whole row: `track-set main`.
- `move` with `"track"` lifts a clip out of the main row, `"track":"main"` puts one in. `split` with `"all":true`, `remove` with `"close":true`, and `mark` for places you want to find again.
- `lower` names a person or place, `callout` and `shape` arrow point at something, `highlight` darkens the rest, `blur` hides passwords and faces,
  `captions` writes what is said into the picture. One at a time is usually enough.
- Fade in and out (`enter`, `leave`) quietly and the same way in the whole video.
- After placing something, look at it: `frames <video> <second>` for footage, `stills <video> <scene>:<second>` for a script. It must not cover what the scene shows.
- The studio keeps the state before each request in the chat. Within a long task, before a large change: `do versions.save '{"project":"...","name":"before the new ending"}'`; `versions.list` and `versions.restore` go back.

## People
- Never change how real people look, and never invent people, places or events that were not there. Generated pictures do not belong between real memories
  unless the user asks, and then they must not look like footage of what happened.
- Point out faces of strangers or children, number plates and addresses, so the user can decide before publishing.
