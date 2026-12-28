// The look of a video made of generated pictures: one description and up to three reference pictures, added to every request so characters and places stay alike.
// look.json in the project: {style, words, characters:[{name,words}], pictures:['assets/anna.png']}
import fs from 'fs';
import * as C from './config.mjs';
import * as L from './lib.mjs';
import * as Styles from './styles.mjs';
export function load(n) {
  const s = Styles.load(L.settings(n).style || 'studio');
  if (s.made !== 'generated') return null;
  const x = C.readJson(L.dir(n) + '/look.json', {});
  return {
    style: s.prompt || '',
    avoid: s.avoid || '',
    words: String(x.words || ''),
    characters: (Array.isArray(x.characters) ? x.characters : []).map(c => ({
      name: String(c.name || ''),
      words: String(c.words || ''),
    })),
    pictures: (Array.isArray(x.pictures) ? x.pictures : [])
      .map(String)
      .filter(f => fs.existsSync(`${L.dir(n)}/${f}`))
      .slice(0, 3),
  };
}
export const save = (n, x) => {
  C.saveJson(L.dir(n) + '/look.json', {
    words: String(x.words || '').slice(0, 2000),
    characters: (x.characters || [])
      .slice(0, 12)
      .map(c => ({ name: String(c.name || '').slice(0, 60), words: String(c.words || '').slice(0, 600) })),
    pictures: (x.pictures || []).map(String).slice(0, 3),
  });
  return load(n);
};
// Characters are described only when the request names them
export const words = (k, prompt) =>
  [
    prompt,
    ...k.characters
      .filter(c => c.name && prompt.toLowerCase().includes(c.name.toLowerCase()))
      .map(c => `${c.name}: ${c.words}`),
    k.words,
    k.style,
    k.avoid && 'Avoid: ' + k.avoid,
  ]
    .filter(Boolean)
    .join('\n');
