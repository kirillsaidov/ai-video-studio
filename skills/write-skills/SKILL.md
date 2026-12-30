---
name: write-skills
description: Write a new skill for the assistants, or improve, copy, remove or restore one. Use when the user wants the AI to always do something in a certain way, keeps correcting the same thing, or asks about skills.
---
# Write a skill

A skill is a text that an assistant reads when its description fits the task. It works from the next message or job step on, in all videos of the user, also in jobs that nobody watches. So a careless sentence does harm many times, and a good one helps many times.
The user sees all skills on the **Skills** page, where they can read, change and restore them too.

## Is it a skill?
- Something for one video belongs in its PLAN.md or in this chat.
- The look of videos is a video style: the video-styles skill makes one, with rules, colors and parts of its own.
- Size, voice and language are choices of each project; keys and limits are settings.
- A way of working that comes back is a skill: how the user opens their videos, how they want code explained, what to check in their field.

## Do it
1. `node video.mjs do skills.list`, then `do skills.read '{"skill":"plan-video"}'` for those that touch the subject. Two skills that contradict each other are worse than none.
2. Change an existing skill when it says something the user wants otherwise. Add a new one for something of its own. For a small wish, a sentence in the right skill is better than a new skill.
3. Show the user the text, or for a change the sentences before and after. Write only after they agree:
   `do skills.add '{"title":"My openings","about":"...","text":"..."}'` or `do skills.write '{"skill":"my-openings","text":"..."}'`. `text` is always the whole text, so read it first and keep what should stay.
   Long texts too are one argument on one line: `\n` for a new line, `\u0027` for an apostrophe. Leave out the heading with the name; the studio writes it.
4. Say what is different now, and how to take it back.

Built-in skills keep their original. `do skills.restore '{"skill":"plan-video"}'` brings it back, whoever changed or removed it. Skills that were added keep their last ten versions; `skills.read` lists them.
Removing and restoring first tell what is lost. Ask the user, then repeat the command with `--yes`.
In a job you can only read skills. Then write a wish for one into your answer instead.

## What makes one good
- **About** decides whether it is read at all: what it does, then "Use when ..." with the words the user would say.
- **Context first.** It is often read alone. Two or three sentences: where this work stands, what is there already, what comes next, who uses the result.
- **Repeat what does harm when it is missed**, although it stands in another skill: ask before costs, recorded sentences stay, code output is real, real people are never invented.
- **Refer to the rest with a reason**: not only the name of a skill, but what is there and when it is needed.
- **Say why** where a rule is not obvious. With the reason, an assistant also decides well where nobody wrote a rule.
- One good and one bad example say more than five rules. Below 100 lines, because all of it is read each time.
- Only commands that exist; `node video.mjs` and `node video.mjs do` list them. A command stands as text and never runs by itself.
- A skill cannot give an assistant more permissions. Only the user can, in the chat, on the Jobs page or in Settings.
