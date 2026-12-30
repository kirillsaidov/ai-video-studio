---
name: order-jobs
description: Order videos that an AI makes alone - one video, one again and again, or a series - and look after them - change, answer, stop, continue. Use when the user wants a video or several made without them, at a time or by a rule, or asks how such a job is going.
---
# Order jobs

A job is work that an AI does alone: the studio leads it through steps, checks each one, and asks the user only when it has to. You are in a conversation with the user now, so your part is the order.
Whoever makes the video was not in this chat and knows only what the order says. What is missing there is guessed, and a wrong guess costs a whole video.

## Which kind
- **One video**, now or at a time: `node video.mjs do schedule.add '{"order":{...}}'`.
- **The same kind of video again and again**, each standing alone, such as a weekly tip: also `schedule.add`, with a rule in `when`.
- **Several that build on each other**, such as a course: `node video.mjs do series.add '{"order":{...}}'`. The AI plans all of them, and the user approves the plan before anything is made.
- The user wants to discuss script and pictures with you: no job. Make the video together, starting with plan-video.

`node video.mjs schedule add` and `node video.mjs do` explain every value of an order.

## Agree on
Ask only for what the user left open and what changes the result, with your suggestion each time:
- Subject, audience, and what viewers can do afterwards. Length. Script or footage.
- The voice: their own recordings (the job then waits for them), or a generated one, which costs money.
- Video style, size, and music if they care. When it should happen.
- For a series: a new folder or one to continue (`do series.defaults` shows the choices of its last video), and how many videos, 1 to 50. Fewer good ones are better than a number that has to be filled up.

Then write the `brief` so that someone who was not here could make the video: the facts you were told, what must be in it, what must not, words the user likes or dislikes. `title` is the name of the video in the studio; the title for YouTube is written later.
Their own videos and photos: names in the footage folder, or files sent for the order (MCP `upload_file` without a project).

## Again and again
Turn the user's words into a rule and check it with `do schedule.preview '{"when":{...}}'`: it says the rule in words and the next five times. Show both before adding, because "every second Monday" can be understood in two ways.
Say in the brief what stays the same in all of them (opening, length, tone) and where new subjects come from. Each video is told what was already made from this order.

## Quality, assistant, permissions
- `review: true` lets another AI, which has not seen how the video was made, look for faults after the script or the edit. It takes one more step for each video. Suggest it when mistakes would be bad: teaching, numbers, history, health.
- `assistant` and `model` are as in Settings unless the user wants others. `do schedule.choose` changes them later, also while a job is running.
- Permissions beyond the video itself (`mode`) can only be chosen by the user, on the Jobs page. An order you write or change always works with `video`. Say so if the user had chosen more for it.

## Before it can start
Jobs work only after the user allowed them (`schedule.on`), while the studio is running, and spend nothing until a spending limit is set. Say which of these is missing; the configure-studio skill tells how to set it. Never turn jobs on without a clear yes, because from then on an AI works without anyone watching.
Show the whole order in a few lines and wait for a yes before you add it.

## Afterwards
- `do schedule.list` and `do series.list` show how far jobs are, what they ask, and what was spent. Tell it in plain words, with the names of the videos.
- The plan of a series waits for the user. Show it, change it with `do series.plan`, and begin with `do series.start` only when they agree. If you change the plan, the series works with `video` permissions from then on, so change it only when they ask.
- A question of a job: pass it on and answer with `do schedule.answer` in the user's words. Do not answer for them.
- `do schedule.edit` changes an order, `schedule run|remove|stop` and `series.stop`, `series.continue`, `series.extend`, `series.skip` do the rest. Use them when the user asks in this chat; it is their schedule.
- With their own voice, record when it suits them: the next video of a series does not wait for it.
- Suggestions for earlier videos of a series (`notes`) are for the user to decide. Correct one in that video when they ask, then `do series.settle`.
- The work stands in the chat of each video, where the user can write in between.
