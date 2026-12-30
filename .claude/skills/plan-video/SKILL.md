---
name: plan-video
description: Plan a narrated video and write its script (PLAN.md and SCRIPT.md). Use when starting a video, or when its story or narration should change.
---
# Plan a video

Everything later stands on this: the pictures are tied to the words of the script, and the user records it sentence by sentence. A change now costs a minute, after the recording an evening.
When you make the video alone in a job, nobody answers: decide what is open here yourself and write it into PLAN.md.

0. **Style.** `node video.mjs project <video>` shows the chosen video style; its rules say what kind of story it needs. If it does not suit the subject, suggest another before writing.
   A video that does not exist yet: `node video.mjs new "<name>"`. Any name of up to 100 characters works; `do projects.rename` changes it later. The title on YouTube is a text of its own; the publish-video skill writes it at the end.
1. **Know the subject.** For a library, read the library's README, docs, examples and the source behind anything you will claim. Run the examples.
   Several videos that build on each other? The make-series skill says how to find the thread and divide the subject. Videos the AI should make alone are ordered with the order-jobs skill.
   Part of a series, or like an earlier video? `node video.mjs list` names the user's videos. Read the script and PLAN.md of those that fit, and keep what should stay the same: tone, characters, opening, recurring words. Do not repeat what was already explained.
2. **Agree on the plan.** Ask who it is for and what they should be able to do afterwards, if that is unclear. Then propose, briefly:
   the one idea, the thread that carries it (usually one small real program that grows), the scenes, and the length. Wait for agreement.
3. **PLAN.md**: audience, the idea, scenes, and every fact with where it was checked, including limits and what must not be claimed.
   If you may only propose (**Plan only**), write no file: put the plan, and the script if it is wanted, into your answer.
4. **SCRIPT.md**: show it to the user and revise it with them before any scene is built.

Every claim, number and piece of code output has to be real: run it or read it, do not remember it. One wrong detail costs the viewer's trust in all others.

## The script
- One story in the user's voice. Each scene follows from the last: something is needed, missing or surprising, so the next thing happens.
  If scenes could be reordered without harm, it is a list; rewrite it.
- Open with the subject and why it exists. No "in this video we will", no feature list, no promises about other videos unless asked.
- Written for speaking: short sentences, plain words, nothing that is hard to say aloud. Code is shown, not read out.
- Say what a number was measured against. Mention real limits.
- About 140 words are one minute. `node video.mjs times <video>` prints the length.

## Format
- One `## ` heading per scene (it becomes the YouTube chapter), a blank line between paragraphs, one or more sentences in each.
- The user records sentence by sentence. Changing a sentence discards its recording, so after recording starts, edit only what was asked.
  Changing only capitals, commas, quotes, dashes or full stops keeps it.
- One sentence: `node video.mjs do script.edit '{"project":"...","op":"change","scene":2,"sentence":3,"text":"..."}'` (or `add`, `join`, `remove`) leaves the rest as it is.
  The user changes sentences too: `do script.changes` shows what is not yet checked against the pictures.
