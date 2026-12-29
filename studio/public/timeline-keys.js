// Tracks: everything that can be done, with its words and its keys. Menus, buttons, keys and the list of shortcuts all read this table, so they cannot differ.
import { el } from '/studio/ui.js';
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || ''),
  CODES = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Backspace: 'Delete',
    Escape: 'Esc',
    Comma: ',',
    Period: '.',
    Equal: '+',
    NumpadAdd: '+',
    Minus: '-',
    NumpadSubtract: '-',
    Slash: '/',
  };
// The key as it is written in the table. The place on the keyboard counts, so it also works with other alphabets.
export const combo = e => {
  const k = CODES[e.code] || e.code.replace(/^(Key|Digit)/, '');
  if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey) return '?';
  if (k === '+' && !e.ctrlKey && !e.altKey && !e.metaKey) return '+';
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
};
export const keyText = k => (MAC ? k.replace('Ctrl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧') : k);
// do: {name: function}, off: {name: () => true when it is not possible now}
export function commands(DO, OFF) {
  const T = [
    [
      'Play and move the cursor',
      ['play', 'Play or pause', 'Space'],
      ['back', 'One frame back', '←'],
      ['ahead', 'One frame on', '→'],
      ['back1', 'One second back', 'Shift+←'],
      ['ahead1', 'One second on', 'Shift+→'],
      ['before', 'To the edge before', '↑'],
      ['after', 'To the next edge', '↓'],
      ['first', 'To the beginning', 'Home'],
      ['last', 'To the end', 'End'],
    ],
    [
      'Choose',
      ['all', 'Choose everything', 'Ctrl+A'],
      ['none', 'Choose nothing', 'Esc'],
      ['several', 'Choose several by clicking', 'Shift+A'],
    ],
    [
      'Change what is chosen',
      ['cut', 'Cut', 'Ctrl+X'],
      ['copy', 'Copy', 'Ctrl+C'],
      ['paste', 'Paste here', 'Ctrl+V'],
      ['copies', 'Duplicate', 'Ctrl+D'],
      ['copyLook', 'Copy properties', 'Ctrl+Alt+C'],
      ['pasteLook', 'Paste properties', 'Ctrl+Alt+V'],
      ['split', 'Split at the cursor', 'S'],
      ['splitAll', 'Split all tracks at the cursor', 'Shift+S'],
      ['trimStart', 'Cut off before the cursor', 'Q'],
      ['trimEnd', 'Cut off after the cursor', 'W'],
      ['earlier', 'Move one frame earlier', ','],
      ['later', 'Move one frame later', '.'],
      ['remove', 'Delete', 'Delete'],
      ['close', 'Delete and close the gap', 'Shift+Delete'],
    ],
    [
      'Tracks',
      ['trackUp', 'Move the track up', 'Alt+↑'],
      ['trackDown', 'Move the track down', 'Alt+↓'],
      ['hide', 'Hide or show the track', 'H'],
      ['mute', 'Track sound on or off', 'M'],
      ['lock', 'Lock or unlock the track', 'L'],
      ['solo', 'Listen to this track alone', 'O'],
      ['mark', 'Marker at the cursor', 'K'],
    ],
    [
      'View',
      ['fitAll', 'Show the whole video', 'F'],
      ['closer', 'Zoom in', '+'],
      ['wider', 'Zoom out', '-'],
      ['rows', 'Low, normal or tall rows', 'T'],
      ['snap', 'Snap to edges', 'N'],
      ['help', 'Shortcuts', '?'],
    ],
    ['Undo', ['undo', 'Undo', 'Ctrl+Z'], ['redo', 'Redo', 'Ctrl+Shift+Z']],
  ];
  const by = new Map(T.flatMap(([, ...l]) => l.map(([id, text, keys]) => [id, { id, text, keys }]))),
    keys = new Map([...by.values()].map(c => [c.keys, c]));
  keys.set('Ctrl+Y', by.get('redo'));
  const possible = id => !OFF[id]?.();
  return {
    // An entry for menu(), with other words if they fit better
    item: (id, x = {}) => ({
      text: by.get(id).text,
      keys: keyText(by.get(id).keys),
      off: !possible(id),
      run: DO[id],
      ...x,
    }),
    // For the title of a button
    tip: id => `${by.get(id).text} (${keyText(by.get(id).keys)})`,
    press(e) {
      const c = keys.get(combo(e));
      if (!c || (c.id === 'copy' && !getSelection().isCollapsed)) return false;
      e.preventDefault();
      if (possible(c.id)) DO[c.id](e);
      return true;
    },
    list() {
      const d = el('div', 'keylist');
      for (const [name, ...l] of T) {
        const s = el('section'),
          dl = el('dl');
        for (const [, text, k] of l) {
          const kb = el('dd');
          kb.append(el('kbd', '', keyText(k)));
          dl.append(el('dt', '', text), kb);
        }
        s.append(el('h3', '', name), dl);
        d.append(s);
      }
      return d;
    },
    all: [...by.values()],
  };
}
