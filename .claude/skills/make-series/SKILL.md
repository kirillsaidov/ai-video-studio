---
name: make-series
description: Plan and make a series of videos that build on each other - a thread through all of them, no repetition or contradiction, notes for the next video, a check of the whole. Use when the studio starts you for a series, or when the user wants several connected videos or to continue a folder of videos.
---
# Make a series

A folder in the studio is a series. The studio leads the work: a plan for all videos, which the user approves; then one video after another with the make-video steps; corrections; one last check of everything. It decides what comes next, you do the step you are given.

## Plan of the series
- Read the videos that are there first: `build/series/<number>/` has script, plan, timeline and code of each. Continue where the last one ends, in its words, tone and look.
- Find the thread: what can the viewer do after the last video that they could not before the first? Each video is one clear step towards that, worth watching alone, and has one main idea.
- Order by what is needed: nothing is used before it is explained. Something small and useful early, the hard parts when the ground is there. The same running example through several videos is better than a new one each time.
- For each video say exactly what it covers (facts, examples, what is shown), what it needs from earlier ones, and what it leaves for later ones. Someone else must be able to write the script from it.
- Do not fill up the number: when the subject is too small for so many videos, go deeper instead of repeating. Check the subject in its sources before you plan around it.
- Titles are short, different from each other, and say what the video is about. No "Part 3" in them; the order is known.

## While you make one video
- Read the earlier scripts, not only their titles. What was explained there gets at most one sentence of reminder.
- The viewer may start here: say what is needed in a few words instead of "as we saw last time" for things that matter.
- Use the same names for the same things, the same colors, figures and layouts, and go on with code from the video before (`build/series/<number>/code/`). Pictures and music come over with `do files.copy`.
- Mention other videos only when they exist, by what they are about. Announce a next video only if it is in the plan.

## Fits the series
Compare the finished script with every earlier one, sentence by sentence where they touch the same subject. Look for: explained twice; contradicts; uses something nobody explained; another word for the same thing; an example or number that is different now; a reference to something that is not there; a promise in an earlier video that this one breaks.
- Wrong in this video: correct it at once.
- Wrong in an earlier video: you cannot change it. Write it into `notes/series-check.json`, with the sentence as it is and what it should say. Only real faults: something false, contradictory or misleading. Taste is no fault, because each finding changes a finished video.

With a separate reviewer there is no such step: the reviewer compares, and you correct what it found.

## Notes for the series
The next video is made by someone who knows only these notes and the scripts. Write what is really in the video, also where it differs from the plan. Change the plan of later videos only when this one makes it necessary, and say why in a sentence the user understands.

## Final check
Read all scripts in order as one viewer would. The report is for the user: whether the thread holds, what is weak, which videos to look at first. Plain sentences, nothing invented, no praise.

## When the user wants to order one
`node video.mjs do series.add '{"order":{...}}'`; the values are explained in `node video.mjs do`. Agree on: subject and audience, a new folder or one to continue, how many videos (1 to 50), length, voice, style, and when. For a folder that is continued, `do series.defaults` shows the choices of its last video. Assistant, model and permissions are as for one video (make-video skill); when you change the plan, the series works with `video` permissions from then on, so change it only when the user asks.
Then the plan waits: `do series.list` shows it. Show it to the user, change it with `do series.plan`, and begin with `do series.start` only when they agree. `series.stop`, `series.continue`, `series.extend` and `series.skip` do the rest. With their own recordings the next video does not wait for them.
Suggestions for earlier videos (`notes`) are for the user to decide. Correct one in that video when they ask, then `do series.settle`.
