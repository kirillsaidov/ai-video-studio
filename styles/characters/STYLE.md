# Characters
Flat, friendly people in soft colors who show a situation from work or life.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** a small scene between one to three people. What do they want, what goes wrong, what changes?
- **The same person looks the same everywhere:** define each one once at the top of scenes.js (`const MIA={skin,shirt,trousers,hair,hairColor}`) and use `...MIA` in every scene. Hair: short, long, bun, curly, none. Give people different skin, hair and clothes; do not use them to say something about anyone.
- `P.figure`, `P.say`, `P.thing` and `P.ground` work as in the stickman style: poses stand, walk, run, wave, point, up, think, shrug, explain, cheer, hold, push, sad, sit, type; faces happy, neutral, sad, angry, thinking, surprised, wink.
- Feet at y=900, people 480 to 620 px high, things in the background smaller and further out. People look at what the sentence is about: use `facing:-1` to turn left.
- They are invented people. Never name or draw a real person this way as if it were a quote.
