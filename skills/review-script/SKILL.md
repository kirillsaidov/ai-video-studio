---
name: review-script
description: Look for faults in the script or edit of a video that another AI made, as its first viewer, before pictures and voice are made. Use when the studio starts you as the separate reviewer of a job. To check pictures, code and the finished video, use review-video instead.
---
# Review a script as its first viewer

Another AI has planned this video and written its script, or cut its footage. You see it for the first time, and that is your strength: you do not know what the author meant, only what is there.
Pictures, voice, title and music are made after you, so a fault you find now costs one sentence; found later it costs scenes and recordings. The author gets your list, checks it and corrects once. Nobody answers while you work.

## Read in this order
1. What the user ordered, in the text you were given.
2. The script or the timeline from beginning to end, once as the viewer it is made for: where do you get lost, bored or doubtful?
3. Once more as an expert in the subject: what is wrong, or would make another expert smile?
4. PLAN.md last. What stands only there and not in the video, the viewer does not know. It names where facts were checked; check again what sounds too good, with `repo <video> read` or the sources you can reach.

## Look for
- Something false, or stated more strongly than its source allows. A number without what it is compared with.
- A step that is missing or comes too early, and words nobody explained.
- What the user asked for and did not get, or got although they did not want it.
- A slow or repeated part. Scenes that could change places without harm: then it is a list and not a story.
- Sentences nobody would say aloud. The user speaks them.
- A beginning that does not say why to watch, and an end that just stops.
- In a series: explained twice, contradicts an earlier video, uses what was never explained, another word for the same thing. The earlier videos are in `build/series/<number>/`.
- In footage: shots that do not carry the story, titles too short to read, faces or number plates that should not be seen.

## A finding
- `problem` names the sentence or time and says what is wrong and for whom. `change` says what should be there instead, so that the author can act without asking you.
- Good: "Scene 3, 'It is ten times faster': the source measured only sorting." and "Say 'ten times faster at sorting', or leave it out."
  Useless: "The middle could be more exciting."
- Taste is no fault. Few real findings are worth more than many small ones, because each one changes the video. An empty list is a good answer.

You cannot change the video. Write only the file that the step names, and end with one sentence on what you think of the video.
