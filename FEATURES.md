# Features

What was asked for, split into parts that can be checked. `[ ]` open, `[x]` built and tested, `[-]` not possible or left out, with the reason.
The numbers are those of the request from 28 December 2026.

**Rules for all of them**
- Everything a person can do in the page, the AI can do by command and through MCP.
- Everything that describes one video is chosen in the project, never in Settings.
- Nothing optional is downloaded until it is chosen.

## 1. Export
- [x] 1.1 Size: 720p, 1080p, 1440p, 4K
- [x] 1.2 Frame rate: 24, 25, 30, 50, 60
- [x] 1.3 Quality: small, standard, high; H.264 or H.265
- [x] 1.4 Chosen when creating the project, and changeable later
- [x] 1.5 Other values for a single export, beside the main video
- [x] 1.6 Estimated file size, and a warning when footage is smaller than the export

## 2. Tracks
- [x] 2.1 Sound waves for every sound: footage, voice, music, sounds
- [x] 2.2 Small pictures along the clips
- [x] 2.3 Track names, playhead, time, zoom, mute
- [x] 2.4 Tracks for videos with a script: scenes, voice, music and added layers
- [x] 2.5 The preview plays the music

## 3. Users and admin panel
- [x] 3.1 On or off in `.env`; off = one user without login
- [x] 3.2 When turned on, the existing user becomes the admin and keeps everything
- [x] 3.3 The admin also has projects of their own
- [x] 3.4 Login, logout, change password, slowed-down wrong attempts
- [x] 3.5 Create, disable, delete users, reset passwords, change roles
- [x] 3.6 Rights for each user: paid generation, scheduling, running code, terminal
- [x] 3.7 Spending limit for each user; own keys replace the shared ones
- [x] 3.8 Storage, sessions, jobs and activity log
- [x] 3.9 Projects of a deleted user: keep, hand over or delete
- [x] 3.10 Other devices can be allowed

## 4. Paths
- [x] 4.1 Every path in the page opens in the file manager
- [x] 4.2 In Docker: shows the path on the computer, ready to copy

## 5. Projects
- [x] 5.1 Search by name, title and script
- [x] 5.2 Sort and filter
- [x] 5.3 Folders
- [x] 5.4 Rename and duplicate
- [x] 5.5 Archive
- [x] 5.6 Delete to trash, restore, delete for good
- [x] 5.7 Export and import a complete project

## 6. Preview
- [x] 6.1 An outline that is visible in every design

## 7. Screen sizes
- [x] 7.1 Desktop, tablet and phone
- [x] 7.2 Tracks and recording work by touch (tried with a simulated touch screen, not on a real tablet)

## 8. Video styles
- [x] 8.1 Studio (today's look)
- [x] 8.2 Stickman
- [x] 8.3 Characters (simple flat figures)
- [x] 8.4 Maps and charts
- [x] 8.5 Whiteboard
- [x] 8.6 Realistic, with generated pictures that move
- [x] 8.7 Anime, with generated pictures that move
- [x] 8.8 Own styles, copied from another or made by the AI
- [x] 8.9 Chosen in the project; the AI follows it

## 9. Light and dark
- [x] 9.1 Light, dark, or like the system, with a switch in the header

## 10. Designs
- [x] 10.1 Default, Simple, Terminal, Rainbow, Nature, Sun & Moon, Solaris, Retro, Paper, High contrast
- [x] 10.2 Text is readable in all of them, light and dark

## 11. Media page
- [x] 11.1 Everything in the project: footage, uploads, generated, recordings, music, results
- [x] 11.2 Sections: All, Video, Images, Audio, Documents
- [x] 11.3 Search and filters
- [x] 11.4 Upload, download, preview, rename, delete
- [x] 11.5 Drag onto a track
- [x] 11.6 The same by command and MCP

## 12. MCP
- [x] 12.1 Connection with a personal token
- [x] 12.2 Projects, media, editing, rendering, results
- [x] 12.3 Give the internal AI a task, follow it, answer its questions, stop it
- [x] 12.4 Schedules
- [x] 12.5 Settings and spending
- [x] 12.6 Every other action, so nothing is missing

## 13. Own controls
- [x] 13.1 Dropdowns, search, sliders, checkboxes, radio buttons, numbers, dates, colors, files, confirmations
- [x] 13.2 They work with keyboard, screen reader and touch

## 14. Settings
- [x] 14.1 "OpenCode"
- [x] 14.2 Only what fits the chosen provider is shown: Vosk models, or OpenRouter model and key
- [x] 14.3 Image and video model: "Let the AI decide"
- [x] 14.4 No music settings; the AI decides or follows instructions
- [x] 14.5 One spending limit, daily, weekly or monthly; none per video
- [x] 14.6 The AI can schedule videos when asked; the page can also edit them
- [x] 14.7 D compiler: LDC or DMD, and the version
- [x] 14.8 What describes one video is in the project, not in Settings

# Feedback after the first use

The numbers go on from the list above.

## 15. Recording and playback
- [x] 15.1 Recording works in Firefox and Chromium, and is on disk while you speak
- [x] 15.2 Every take is kept, also an unfinished sentence, also when the script changed meanwhile
- [x] 15.3 The sound wave is visible while recording and afterwards
- [x] 15.4 Play from any position, on Record and on Tracks

## 16. Tracks
- [ ] 16.1 Add, name, reorder, hide, mute, lock and delete tracks
- [ ] 16.2 Delete, copy, split and move items: right-click menu, "..." button, keys
- [ ] 16.3 More elements: text, lower third, callout, shapes, arrow, highlight, blur, background, captions
- [ ] 16.4 No voice on the track where nothing was recorded
- [ ] 16.5 Move and resize in the preview

## 17. Saving
- [ ] 17.1 Autosave that can be seen, a Save button, versions to go back to
- [ ] 17.2 Keep, Discard or Stay when leaving with changes

## 18. AI panel
- [ ] 18.1 The button is called AI; tabs only for assistants that are set up
- [ ] 18.2 A real chat

## 19. Schedule
- [ ] 19.1 Flexible repeat rules with a cron line, next dates, an end
- [ ] 19.2 "Made from" shows every choice

## 20. Projects
- [ ] 20.1 Grid or list
- [ ] 20.2 Folders to open, a New folder button, moving several at once

## 21. All of it
- [ ] 21.1 The AI can do everything above by command and MCP
- [ ] 21.2 Every page looked at again as a new user
