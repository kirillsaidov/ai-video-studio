# Guide

How to use the studio, page by page. What it is: [README.md](../README.md). How to install it: [DEPLOYMENT.md](../DEPLOYMENT.md).

[Projects](#projects) · [Videos with a script](#videos-with-a-script) · [Videos from footage](#videos-from-footage) · [Video styles](#video-styles) · [Export](#export) · [Settings](#settings) · [Work](#work) · [Jobs and series](#jobs-and-series) · [Skills](#skills) · [Tools for the AI (MCP)](#tools-for-the-ai-mcp) · [Other AI apps (MCP)](#other-ai-apps-mcp) · [Several users](#several-users) · [Files](#files)

## Projects

The first page searches names and scripts, as a grid or a list. **New folder** makes a folder; drag videos onto it, and onto **Videos** to take them out. While you drag, all folders appear at the lower edge. **Move to folder** in the menu of a video shows them with what is in them, and makes new ones. **Undo** takes a move back. Select several with their box or `Ctrl`+click to move, archive or delete them together.
Give a video any name of up to 100 characters, in any language; two videos cannot have the same one. The studio makes a short id from it for the address and the folder, for example `izuchaem-d` from "Изучаем D", and a made-up one when the letters cannot be written in Latin. Renaming changes only the name, at any time.
The menu of a project (**...** or right-click) renames, duplicates, archives, exports or deletes it.
Deleted projects wait in the trash until you empty it. An exported project is one zip with everything in it; **More > Import a project** brings it back, here or on another computer. By command: `node video.mjs do projects.export` and `projects.import`.

**Media** shows every file of a project. **Where is it from?** narrows it to what you uploaded, files from the footage folder, pictures made with AI, voice recordings, music, finished videos (also the guide video) or the project's texts. Drag a file from there, or from your computer, onto the tracks. 3D models can be uploaded too, for [3D scenes](BLENDER.md); tell the AI where one should stand. **From another video** copies files of your other videos into this one, for example for a series; the copies stay when the other video is changed or deleted. Files from the footage folder are not copied; both videos use the same original. The AI can do this too, and can read the scripts and scenes of your other videos.
**Tracks** shows everything the video is made of, with sound waves and pictures. **Music** makes, uploads and lists the music of the project. Both are described below.

Changes are saved by themselves. **Save** (`Ctrl+S`) keeps a version you can go back to; the clock beside it lists them. The studio also keeps the state before each request to the AI, named after your message. Leaving a project asks nothing: what changed is kept as a version too. Only if something could not be saved, or while you record, the studio asks first; what you were just typing is saved before leaving. Recordings are never deleted by going back.

The address holds the open page, so after a reload you are where you were, and Back goes to the page before.

**AI** opens the assistant: a chat, the assistant in its own terminal, and a plain terminal. Files can be attached to a message. It can do everything the page can.
To change what you asked, press **Stop** if it is still working, then the pencil at your message, and send it again. That message and everything below it are replaced, and the AI forgets them. It works for every earlier message. What the AI changed in the video stays, unless you tick **Also take back the changes to the video since then**: that also takes back your own changes since then, and what was there is kept as a version.
What you type and do not send stays there, for each video, also after a reload. The copy button at a message copies its text.
**Speak instead of typing**: with speech recognition on in **Settings**, a microphone stands in the message field. Press it, speak, and press the check mark (or `Enter`). Your words appear in the field, where you can correct them before you send. `Esc` throws them away. It ends by itself after 5 minutes. The sound is not kept. With OpenRouter each use costs a little and nothing is asked first; your spending limit applies.

While the AI works you can go on writing: each message you send then waits above the field, and they are done one after another, also with the page closed. **Edit**, **Move up** and **Delete** change one of them and leave the others as they are. A message uses the assistant, model and permissions chosen when it starts.
When the AI asks you something, has a problem, or you press **Stop**, the others wait. Your answer, or any other message, goes first and then they go on; **Continue queue** starts the next one without an answer. Up to 50 messages can wait in a project.
The button below the message shows the assistant and its model, for example "Claude Code · Sonnet". Press it to choose another one for this project, from the next message on; the conversation goes on, and another assistant is told what was said before. Without a choice, a project uses what is set in **Settings**. An open terminal keeps its model until you press **Start again**.

The button beside it says what the assistant may do by itself in this project, also from the next message on:

| Permissions | In the chat | In its terminal |
|---|---|---|
| **Plan only** | reads, looks with the studio's commands that change nothing, and proposes | the same |
| **This video** (usual) | changes this video with the studio's commands; everything else is refused | asks you |
| **Auto** | may do more; Claude judges each step itself. Not in OpenCode, and not with every model and plan | the same |
| **Full access** | any command and any file, without asking | the same |

The usual choice of each assistant is in **Settings**. An open terminal keeps its permissions until **Start again**. When a step was refused, the reply says so; choose other permissions and press **Continue**, or send a new message.
With **Full access** the AI can read, change and delete everything your user account can, including saved keys, and what it starts by itself is not held by your spending limit. In Docker it reaches the container and the folders shared with it.
Only a person can change permissions: on the page, or with `node video.mjs do assistant.permit` in their own terminal. Assistants and apps over MCP cannot. **Auto** and **Full access** need the right to use the terminal. For jobs, see [Jobs and series](#jobs-and-series).

A path in the page opens in your file manager. In Docker that is impossible, so there it is copied instead.

## Videos with a script

1. **New video**, and choose the repository it is about, if any.
2. **Plan it with the assistant**: the story first, then `SCRIPT.md`, then `scenes.js`. The preview follows along.
3. **Record**: choose a sentence and press `R`. Read along with the highlighted words. If you slip, press `R`, and press it
   again to continue from that sentence. To redo a sentence later, click it and press `R`; stop after it, and the rest stays.
   The sound is on disk while you speak, and every take is kept. A sentence you stopped in is marked "May be unfinished".
4. **Listen** with `Space`. Arrow keys move between sentences.
5. **Make video** when every sentence has a voice, then **Publish**.

Change **Pace** before recording if reading feels too fast or slow.

**Changing the wording**: double-click a sentence, press `Enter` on it, or use its pencil. `Enter` or a click elsewhere saves, `Esc` cancels. The menu
beside it adds a sentence, joins it with the next one, or deletes it; two sentences in the field become two. The length of the video follows at once.
A changed sentence has to be recorded again, unless only capitals, commas, quotes, dashes or full stops changed; the others keep their recordings.
**Undo** in the message, or in the menu, takes changes back. Whole scenes are added or taken out by the AI, or in `SCRIPT.md` itself.

After a change, a line above the chat offers **Let the AI check**; with the panel closed, **AI** has a dot. One press gives the AI all changes together. It decides
itself whether the pictures have to follow, often changes nothing, and never touches your wording. Nothing starts by itself.

The pictures keep working without that check: what was tied to the old words happens at the same place of the new sentence, in the preview and in the
finished video. Close the offer when the meaning is the same. Use it when something on the screen, such as a number or a name, may no longer be right.

For a selected sentence: **Edit recording** cuts, keeps a part, changes volume or adds a pause. **Upload** takes a recording of the sentence, the scene
or the whole video and divides it at your pauses. **Generate voice** sends the text to the service you chose. **Undo** takes back the last change.
None of this uses speech recognition.

## Tracks

Every track above another one covers it, in the preview and in the finished video. Sounds are mixed. Make as many tracks as you like with **Add track**.

- **Video tracks** hold videos, photos, text and shapes, in any mix. A video on a track has its own sound, speed, part of the picture and fades.
- **The main row** holds the scenes of a script, or your joined clips without gaps. It is a track like the others: what lies below it shows where it is smaller, transparent or hidden.
  Change its size and place for each clip in the properties, or for all scenes after a click on its name. Drag a clip to another track to lift it out of the row, and back to put it in.
- **Sound and music tracks** hold sounds, voice-over and music. Music gets quieter while someone speaks.
- Scenes and recorded sentences follow the script: a sentence can be trimmed and its pause changed, but not split.

Drag things to move them, also to other tracks, and drag their ends to shorten or lengthen them. The round handles on a sound fade it in and out. Things stick to edges, markers and the cursor;
hold `Alt` for the opposite, or switch it off with the magnet. Drag over an empty place to choose several things. A right-click shows everything that is possible, with its key; `?` lists all keys.

Drag the name of a track, or press `Alt`+`↑` and `Alt`+`↓`, to change the order. Drag the lines between the parts of the page to resize them; a double-click brings back the usual size.
With a finger: hold a name for a moment to move the track, and hold a thing to see its menu, where **Choose several** makes every tap add one more.

## Music

**Make music here** has 18 styles, from ambient and piano to techno and 8-bit. It is free, made on your computer, and yours to publish. The **number** (seed) decides key, chords, melody and rhythm:
the same settings with the same number always give the same piece, and without a number every press gives a new one. Speed, mood, key, energy, how many notes, length and what plays can be set too.

Every piece is listed with its settings. Listen, use one for the whole video, put it at the cursor, or make a variation. A new piece never replaces the music in use.
By command: `node video.mjs music <video> lofi 42 --mood dark --length video`.

## Videos from footage

1. **New video**, "Your own footage", and wide, vertical or both.
2. **Add footage** from `FOOTAGE_DIR` or upload it. The originals are never changed; the studio works with small copies.
3. Arrange it yourself, or tell the assistant: "Make a two-minute story of our hike. The lake is the high point, and keep Anna's joke."
   It looks at still pictures from your footage, but it cannot hear, so tell it which sounds matter.
4. On the timeline: drag clips to move them, drag their ends to trim, `S` splits, `Delete` removes, `Ctrl+Z` undoes. Titles and voice-over stay with their clip. See [Tracks](#tracks).
5. **Transcript**: with speech recognition on, select words to cut them. It also gives you captions.

**Speech recognition** is off at first. *Vosk* is free, runs on your computer and has models for English, Russian and Kazakh; its text has no punctuation.
*OpenRouter* is paid and receives the sound. You can choose any of its models, or type the name of one that is not in the list. Models marked "text only" do not say when each word was spoken; in footage the studio then estimates it from your pauses, so listen to a cut afterwards. With several languages, Vosk tries each one you downloaded on a part of the recording and keeps the best match.
It is used for footage and for speaking in the chat, never for recording a script. Large Vosk models need several GB of memory and take longer to start; for the chat a small one is quicker.

## Video styles

A style decides how a video looks and how the AI makes it. *Realistic* and *Anime* use generated pictures that move slowly, so they cost money; all others are drawn by code and free. *3D* needs Blender, and stays locked until it is set up: [BLENDER.md](BLENDER.md).
The page **Styles** shows them all.

- **New style** begins as a copy of another one. Under **Edit** you change its name, description, the rules for the AI and, as code, the look; the picture it is shown with is a moment of one of your videos. Built-in styles stay as they are.
- Or ask the assistant, for example: "copy the maps style, name it atlas, with green land".
- **Export** gives one file that you can send to others. **Import** takes such a file. It shows the instructions for the AI and the code in it first, because both are used in every video with this style: import only what you trust. Nothing that is there is replaced.

Your own styles are kept in `data/styles/`. By command: `node video.mjs do styles.export`, `styles.import`, `styles.copy`, `styles.write`, `styles.picture` and `styles.delete`.

A style is a folder: `STYLE.md` (rules for the AI), `style.css`, `parts.js` (ready-made parts), `style.json` (name, and the description for generated pictures), `preview.jpg`, `example/`.

## Export

**Make video** starts with the project's size, frame rate and quality. Other values make another file beside the main one, for example `final-2160p60.mp4`. Drawn scenes are drawn in the chosen size, so text in 4K is sharp.
3D scenes are rendered in this step, which can take from minutes to hours; the draft says how long. What did not change is not rendered again, and a stopped render goes on where it was.

## Settings

Nothing optional is downloaded until you choose it. **Settings** shows what is missing and lets you

- download **Claude Code**, **OpenCode**, a **D compiler** (LDC or DMD, in the version you choose) and **speech recognition**, each with its size
- enter **keys**: one OpenRouter key for everything, or a separate one for the assistant, voice, speech recognition, images or video
- choose the assistant, its usual model and its permissions; each project can have others, chosen in its chat
- choose models, or let the AI decide each time which one fits
- set one **spending limit** for a day, a week or a month
- choose a design for the studio, light or dark

What belongs to one video is not in Settings. You choose it with **New video** and can change it on its **Project** page: style, size, frame rate, quality, 3D rendering, voice, pace, language.

Or ask the assistant: "help me set up the studio". It follows the same list. Keys are better entered on the Settings page: what you write in the chat is kept in the conversation.
Keys are kept in the data folder (`DATA_DIR`), readable only by you. The page and the assistant see only their last four characters.

Every paid request shows its price first where the service publishes one, and is refused if it would pass the limit.
A working assistant holds a part of the limit, so several at once cannot pass it together. When a price is not known in advance, you are asked; with the limit used up, or for users of a shared key, it is refused.
ElevenLabs does not report costs in dollars, so enter your own price per 1,000 characters.

## Work

**Work** shows a row for each project where something is going on, or where something is new that you have not read: a reply of the AI, a problem, or a finished video. A click opens the project with its chat; **Stop** and **Continue** are in the row. A reply counts as read as soon as you see it in the chat, a video when you open its project. **✓** and **Mark all as read** remove rows without opening them. A question of a job is answered in the chat of its video or on the **Jobs** page.

- A task goes on when you open another project, close the page or sign out. Give one to project A, one to project B, and edit project C meanwhile.
- Three assistants work at the same time (**Settings > Assistants working at the same time**). Further tasks wait in line. In one project, one task runs at a time.
- After a restart of the studio or the computer, tasks continue in the same conversation, and **Make video** starts again with the pictures it already has. Work that costs money, such as a generated picture, is not repeated by itself.
- After a lost connection it tries again after 1, 5 and then every 15 minutes. When the limit of your Claude plan is used up, it continues after the reset. After a day of waiting it stops and says so.
- It never continues by itself after **Stop**, when it asks you something, when a login is missing, or when your spending limit is reached. A task ends after 12 hours of work, or when nothing was heard from it for an hour.
- The number at **Work** is the number of rows on its page. It is quiet while work is only going on, with a turning ring while something is being done, and gets the accent color when something is new. Inside a project it is on top and counts the other projects. **Notify me** turns on notifications of the browser, while the studio is open in a tab. Browsers allow them only on `localhost` or over HTTPS.
- Programs in a terminal tab also run on when the page is closed, but end when the studio is restarted.

For an AI or a script: `node video.mjs do work.list`, `work.seen`, `assistant.continue`, `assistant.stop`, `assistant.edit`, `queue.list`, `queue.next`.

## Jobs and series

**Jobs** holds the work that the AI does alone. Each job is a row: its state and step, how far it is, assistant, model and permissions, and money spent. The arrow opens the rest: stages or videos, what happened, and the other buttons. Questions, problems, plans and recordings that wait for you are always shown.
The **i** shows what a job was given: your instructions, with a button to copy them, what you wrote later, all choices and your answers. **Change** gives it another assistant, model or permissions, and **New job like this** starts a new one with the same instructions and choices.

**New job** asks what should be made:

- **One video**, now or at a time.
- **Repeating videos**, by a rule. Each one stands alone.
- **Series**: several videos that build on each other, in one folder.

### One video, or videos by a rule

Say what the video is about, made from a script, your footage folder or files you upload there, its style, size and voice, and when.
A repeating job runs on chosen days of the week (every week, every second one, or for example the first Monday of the month) or days of the month, several times a day, every few hours, or by a cron line; the page shows the next dates. It can end after a date or a number of videos. Times are in the time zone of your browser, which is kept with the job, so "at 9" stays 9 o'clock when the clocks change. **Edit** changes it later. You can also ask the assistant to plan, change or stop one.
The assistant works through the stages, and the studio checks each one itself, down to the length, sound and picture of the finished file.
After three failed attempts, or when it cannot go on, the video shows **Needs you** with one question. Your answer continues it.
With your own voice, it prepares everything and waits for your recordings. You upload the finished video yourself.

### Series

A folder is a series. Choose one to continue, or name a new one, and say what the series is about, for whom, and how many videos to make now (1 to 50). When you continue a folder, style, size, voice and the other choices are those of its last video, and you can change them.

1. **The plan.** The AI reads the videos that are in the folder and plans the new ones: the thread through the series, and what each video covers, needs from earlier ones and leaves for later. Then it waits for you. Change titles and descriptions, the order, take videos out or add some, or write what should be different and let the AI plan again. **Start making the videos** begins the work.
2. **The videos**, one after another, or one at each time of a rule, until all are made. Each goes through the usual stages, and after the script it is compared with the earlier ones: nothing explained twice, contradicted, or used before it was explained. When a video is done, the AI writes notes for the next ones and changes their plan if needed; you see what and why. What you wrote yourself stays, and the AI only suggests a change.
3. **The last check** reads the whole series and leaves a short report.

- Opened, the row shows every video with its stage. **Stop** and **Continue** are in the row; **Change plan** for videos that have not begun, **Add videos** and **Remove** are below it.
- With your own voice, the next video does not wait for your recordings. Record when you like, then press **It is recorded** and that video is finished. A question or a problem does hold up the others, because they build on it; **Leave this video out** goes on without it.
- When something in an earlier video does not fit, the studio corrects it in a step of its own and keeps the version before. It does that only in videos of this job in which you have not recorded anything. For all others you see a suggestion: **Correct with AI** puts it into the chat of that video, where you send it.
- **Remove** takes a series off the page. The videos and the folder stay.
- For an AI or a script: `node video.mjs do series.add`, `series.list`, `series.plan`, `series.start`, `series.stop`, `series.continue`, `series.extend`, `series.skip`.

### A job in the chat of its video

The AI does the work of a job in the chat of the video, so you can follow it there and go on talking afterwards. It remembers all of it.

- Each step is a message marked **Job**, with the reply and the actions of the AI below it, and what the studio's check found. **What the AI was told** shows the whole text. These messages cannot be edited.
- Write whenever you like: your message waits above the field until the current step and its check end. The assistant and model of the job answer it, with the permissions of the chat. Then the job goes on. When the answer is a question or there is a problem, the job waits until that is settled in the chat; **Continue the job now** on the Jobs page goes on without it.
- When the job has a question, it stands in the chat too, and your next message is the answer. You can also answer on the Jobs page.
- **Stop job** stops the job, and **Stop series** the whole series, because the next videos build on this one. **Continue** goes on. While a job is stopped or waits for your recordings, the chat is yours as usual.
- The plan and the last check of a series belong to no video, so they are only on the Jobs page.

### For all jobs

- Turn them on once on the Jobs page. Without a spending limit, jobs spend nothing. The time limit in **Settings** counts for each video.
- The studio has to be running at that time. If it was closed, the video starts when you open it again, and one that was cut off continues.
- **Assistant**, **Model** and **Permissions** are chosen for each job. The form starts with what is set in **Settings**; **Plan only** is not there, because it could not make a video. The job keeps its permissions when Settings change later. Without a choice, for example in an order from a command, a job works with **This video**.
- **Review by a separate AI**, off by default: after the script, or the edit of footage, another AI looks at it in a conversation of its own. It has not seen how the video was made, so it finds more. It cannot change the video; it writes a list of faults, and the first AI corrects them once, before pictures and voice are made. In a series it also compares the video with the earlier ones. It takes one more step for each video, and one for corrections. In an order: `"review": true`.
- **Full access** in a job means that nobody watches: the AI can use every program and file of your account, and what it starts by itself is not held by the spending limit. Only a person can choose **Auto** or **Full access**. When an AI or an app over MCP makes a job, changes its order or plan, or answers its question, that job works with **This video**.
- `node video.mjs do schedule.choose` gives a job another assistant, model or permissions, also while it is being made; it counts from the next step on. A job that waits for the end of a usage limit goes on at once with another model or assistant.
- With **This video**, the assistant may write only in its project and run the studio's commands. It sees repositories through `video.mjs repo`, which leaves out files that usually hold secrets, such as `.env`, and sees footage through `media`. Reading websites is a separate setting.
- For programming videos the studio compiles and runs code the AI wrote. With `npm start` that happens with your user account; in Docker it stays in the container.

## Skills

A skill is a text that tells the AI how to do something: plan a video, build scenes, look for mistakes. It reads one when its description fits the task, in the chat, in the terminal and in jobs. The **Skills** page shows all of them.

- **Read and change**: open a card and press **Edit**. A change counts for all videos, from the next message or job step on; an open terminal needs **Start again**.
- **Restore original**: every built-in skill can go back to the version of the studio, whoever changed it, you or the AI, and however often. **Compare with original** shows what is different. Under **Changed**, **Restore all originals** does it for all of them.
- **Remove**: the AI no longer uses the skill. Built-in ones wait at the end of the page, where **Restore** brings them back. Skills marked **Used by jobs** are named in the steps of jobs, which work worse without them.
- **New skill**, or **Copy as new** in the menu of one: for what you ask the AI again and again. Your own skills keep their last ten versions, and **Use again** brings one back. Removing one deletes it for good.
- **Newer original**: an update of the studio brought another version of a skill you changed. Yours stays until you restore it.

You can also ask in the chat: "from now on, always open videos with a question; make a skill of that". An AI that works alone in a job can only read skills. With several users, each has their own.
By command: `node video.mjs do skills.list`, `skills.read`, `skills.add`, `skills.write`, `skills.remove` and `skills.restore`.

The originals are in `skills/`, what you changed or added is in `data/skills/`. `.claude/skills/` is made by the studio, so that `claude` started in the studio's folder knows the same; changes there are overwritten.

## Tools for the AI (MCP)

MCP is the common way in which programs offer their abilities to an AI. The page **MCP** shows what your AI can use besides the studio itself.

- **Blender**: 3D videos, and your open Blender window. [BLENDER.md](BLENDER.md) explains the set-up.
- **Add a tool**: a program on this computer, a web address, or the JSON text from the instructions of the tool. Its keys are entered below. The studio tests it at once and lists what it can do; one that answers is switched on.
- **Also in jobs** is off at first, because nobody watches there. With "Plan only", and for the reviewer of a job, no tool is available.

The same tools then work with Claude Code and OpenCode. Only a person can add or switch them, here or with `node video.mjs do tools.add` in a terminal; an AI can only list them.
A program among them runs with your rights and can reach your files, so add only what you trust. With several users it needs the right to use the terminal. Keys are kept in `data/tools.json`, readable only by you, and are never shown again. The studio's own keys are not given to tools.

## Other AI apps (MCP)

**Settings > Connections** makes a personal token and shows the command to paste, for example for Claude Code:

```sh
claude mcp add --transport http studio http://localhost:4600/mcp --header "Authorization: Bearer <token>"
```

Then ask there: "Make a two-minute stickman video about backups in the studio." The app creates the project and adds material, the studio's own assistant does the work, and its questions come back to you in the app.
Every action of the studio is available, each value with a description. Actions that cost money or delete something for good ask first; a project goes to the trash without a question and can be restored. Finished work is fetched with a download link: one file, the whole project, or everything for YouTube. Dates are given as `2027-01-05T09:00`, so that day and month cannot be confused. Keys can never be read. Removing the connection ends its access at once.

## Several users

Off by default: one user, no password. To turn it on, set `ADMIN_PANEL=on` in `.env` and start again. The page asks for a code that the studio prints when it starts
(`docker compose logs studio`), and you become the admin. Your videos and settings stay yours, and turning it off again brings you back to one user.

- **Users** creates, disables and deletes users, resets passwords, sets rights and spending limits, and shows storage, sessions, work and activity.
- Every user has own videos and settings. The admin has them too, and does not see the videos of others in the list.
- Your keys are shared, up to the limit you set. A user's own key replaces them.
- New users may use paid services within their limit. Jobs, running code, the terminal and the shared folders are off until you allow them.
- **Someone with the terminal or running code can reach everything the studio can**, also the files of other users. Give these rights only to people you trust.
- Your Claude plan is only for you. Other users work with OpenCode, or with Claude Code and an Anthropic key.

To open the studio from other devices, see [DEPLOYMENT.md](../DEPLOYMENT.md#other-devices-and-https).

## Files

```
video.mjs        command line; run it without arguments for help
engine/          everything the studio can do: script timing, timeline, rendering, sound, services, jobs
studio/          the web app: server.mjs and public/
styles/          the video styles
template/        what a new video starts from
examples/        a video that shows every ready-made scene part
test/            npm test, with stand-ins for the paid services; needs about 4 GB of free memory
                 npm run format and npm run types check the code while developing; nothing has to be built
skills/          how the assistant plans, builds, edits, checks and publishes; yours are in data/skills/
data/            settings, keys, spending, jobs, downloads, tools.json, your styles/ and skills/ (DATA_DIR)
videos/<name>/
  SCRIPT.md, scenes.js      narration and pictures, in videos with a script
  edit.json, media.json     timeline and footage, in videos from footage
  transcripts/              what was said in the footage
  PLAN.md                   purpose and facts to keep straight
  thumbnail.js              the YouTube thumbnail
  publish.json              title, description and tags
  project.json              style, size, frame rate, quality, voice, pace, repository, music
  layers.json               titles, pictures and sounds over drawn scenes
  wording.json              sentences before they were changed, so pictures tied to them keep their moment
  look.json                 look and characters, for generated styles
  generated.json            which pictures and clips were generated
  assets/ footage/ audio/   pictures and 3D models, uploaded footage, recordings and music
  3d/                       3D scenes for Blender: .py or .blend
  code/                     code shown on screen; check.json and project/ let `check` compile it
  output/                   final.mp4, final-tall.mp4, thumbnail.png, captions.srt, chapters.txt
  build/                    temporary files, safe to delete
```

Pictures are tied to phrases: `c.at('some phrase')` is the moment that phrase is spoken. After a sentence was changed on the Record
page or with `script.edit`, `wording.json` still knows the old words and their place, and `review` names the phrases that rely on it. If the script was
rewritten elsewhere and no longer contains the phrase, the preview says which one.

Git ignores `videos/` completely: your projects are yours. How to back them up is in [DEPLOYMENT.md](../DEPLOYMENT.md#backup).
