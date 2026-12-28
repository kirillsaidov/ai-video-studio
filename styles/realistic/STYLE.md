# Realistic
Photo-like pictures in a calm documentary look. Every picture is generated and moves slowly; a few moments are real clips. This costs money: tell the user the price of the whole video before you start.
Work in this order:
1. **Script** first: short scenes that can be shown as one place, one person, one action. About one picture for every 6 to 10 seconds.
2. **Look:** `node video.mjs do look.set` with `words` (place, time, light, colors) and `characters` (name; age, hair, clothes, one mark that is easy to recognize). It is added to every request, so do not repeat it. Use the character's name in the description.
3. **Reference:** make one picture of each main character alone, show it to the user, and put the best into `pictures` of the look (up to three). Later pictures start from them and stay alike.
4. **Pictures:** one model for the whole video. Describe who, what, where and the viewpoint; change the distance from picture to picture (wide, medium, close). Look at every result: hands, faces, number of people, text by accident. Make it again only for a reason you can name.
5. **Clips:** two to four for a whole video, only where movement tells something. Start from the finished picture (`clip --from assets/x.png`), with one movement.
6. **Scenes:** `P.photo(c,{src,t,out,move,focus,fade,shade})` fills the frame; move: in, out, left, right, up, down, still. `P.clip` for clips, `P.caption(c,{text,t,out})` for few words. Pictures overlap by the fade: the next one's `t` is the `out` of the one before.
Rules: Never a real or recognizable person, a real event or a real product as if it were a photo of it. YouTube requires "Altered content: Yes" for such videos; the studio reminds the user. No text in pictures. Code, output, numbers and maps are drawn with the normal parts, never generated.
