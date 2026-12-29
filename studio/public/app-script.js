// Changing the sentences of the script in the list of scenes: a field in place of the sentence, a small menu, and taking it back
import { el, iconButton, menu, point, toast, whenUp } from '/studio/ui.js';
const DONE = {
  change: 'Sentence changed.',
  add: 'Sentence added.',
  join: 'Sentences joined.',
  remove: 'Sentence deleted.',
};
export function scriptEditor(app) {
  const { $, act, api } = app;
  let now = null, // what is being typed: {project, scene, line, op, was, node}
    saving = Promise.resolve(''), // answers what went wrong
    down = false;
  addEventListener('pointerdown', () => (down = true), true);
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => (down = false), true);
  // The list is not drawn anew between pressing and letting go of the mouse: the click would be lost
  const letGo = () =>
    new Promise(ok => {
      const look = () => (down ? setTimeout(look, 30) : setTimeout(ok));
      look();
    });
  const items = () => [...$('scenes').querySelectorAll('.lines > li')];
  function grow() {
    now.node.style.height = 'auto';
    now.node.style.height = now.node.scrollHeight + 2 + 'px';
  }
  // A place that can be changed now, or null
  function here() {
    if (app.mode === 'play') app.stop();
    const l = app.S()?.lines[app.line];
    if (!l || app.mode !== 'idle' || now) return null;
    if (app.talk.busy())
      return (
        toast('The AI is working on this video. Change the script when it has finished, or stop it first.', true),
        null
      );
    return { project: app.P.name, scene: app.scene, line: app.line, was: l.text };
  }
  function type(op, text) {
    const at = here();
    if (!at) return;
    if (app.small.matches) app.drawer('scenes');
    const node = el('textarea'),
      li = items()[at.line],
      box = op === 'add' ? el('li', 'typing') : li;
    node.value = text ?? (op === 'add' ? '' : at.was);
    node.rows = 1;
    node.setAttribute('aria-label', op === 'add' ? 'New sentence' : 'Text of the sentence');
    if (op === 'add') {
      node.placeholder = 'New sentence';
      li.after(box);
    } else box.classList.add('typing');
    box.append(node, el('small', 'dim', 'Enter saves, Esc cancels'));
    now = { ...at, op, node };
    node.oninput = grow;
    node.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        end(e.key === 'Enter');
      }
    };
    // Leaving the field saves; another window in front of the browser does not
    node.onblur = () => setTimeout(() => now?.node === node && document.activeElement !== node && end(true));
    grow();
    let tries = 0;
    const focus = () => {
      node.focus();
      if (document.activeElement !== node && ++tries < 10) return setTimeout(focus, 40); // the list may still be sliding in
      node.setSelectionRange(node.value.length, node.value.length);
      box.scrollIntoView({ block: 'nearest' });
    };
    focus();
  }
  function end(keep) {
    if (!now) return saving;
    const x = now,
      text = x.node.value.replace(/\s+/g, ' ').trim();
    now = null;
    if (!keep || !text || (x.op === 'change' && text === x.was)) {
      letGo().then(() => !now && app.P?.name === x.project && app.show());
      return saving;
    }
    x.node.readOnly = true;
    return (saving = send(x, text));
  }
  async function send({ project, scene, line, op, was }, text) {
    const mine = () => app.P?.name === project,
      had = app.P.scenes[scene]?.recorded[line];
    try {
      const r = await act('script.edit', {
          project,
          scene: scene + 1,
          sentence: line + 1,
          op,
          was,
          ...(text ? { text } : {}),
        }),
        P = await api('projects/' + project);
      await letGo();
      if (!mine()) return '';
      // The chosen sentence stays the same one, also when there are more or fewer before it
      let k = app.line;
      if (app.scene === scene) {
        if (k > line) k += r.sentences;
        else if (k === line && op === 'add') k++;
      }
      app.refresh(P, Math.max(0, k));
      const again = op === 'change' && had && !P.scenes[scene]?.recorded[line];
      if (!r.same) toast(DONE[op] + (again ? ' It has to be recorded again.' : ''), false, { text: 'Undo', run: undo });
      return '';
    } catch (e) {
      toast(e.message, true);
      const P = await api('projects/' + project).catch(() => null);
      await letGo();
      if (!mine() || app.mode !== 'idle' || now) return e.message;
      if (P) app.refresh(P);
      if (text) {
        // What was typed is not lost: the field opens again with it
        const s = app.P.scenes[scene];
        if (s) {
          const other = app.scene !== scene;
          app.scene = scene;
          app.line = Math.min(line, s.lines.length - 1);
          app.show();
          if (other) app.openScene();
          if (!app.talk.busy()) type(line < s.lines.length ? op : 'add', text);
        }
      }
      return e.message;
    }
  }
  const run = op => {
    const at = here();
    if (at) saving = send({ ...at, op });
  };
  async function undo() {
    const n = app.P?.name;
    if (!n || app.mode !== 'idle') return;
    try {
      const { scene } = await act('script.undo', { project: n }),
        P = await api('projects/' + n);
      if (app.P?.name !== n) return;
      app.scene = scene - 1;
      app.refresh(P);
      toast('Taken back.');
    } catch (e) {
      toast(e.message, true);
    }
  }
  function choices(anchor) {
    if (app.mode === 'play') app.stop();
    const l = app.S()?.lines;
    if (!l || app.mode !== 'idle' || now) return;
    menu(anchor, [
      { text: 'Edit text', run: () => type('change') },
      { text: 'Add a sentence after it', run: () => type('add') },
      { text: 'Join with the next one', off: app.line >= l.length - 1, run: () => run('join') },
      { text: 'Delete', danger: true, off: l.length < 2, run: () => run('remove') },
      ...(app.P.script?.undo ? [null, { text: 'Undo the last change', run: undo }] : []),
    ]);
  }
  // What belongs to one sentence of the list
  function dress(li, b, i, k) {
    b.onkeydown = e => {
      if (e.key === 'Enter' && k === app.line && !e.repeat) {
        e.preventDefault();
        type('change');
      }
    };
    li.oncontextmenu = e => {
      if (now || app.mode === 'record' || app.mode === 'count') return;
      e.preventDefault();
      const at = point(e, b);
      whenUp(e, () => {
        app.pick(i, k);
        choices({ ...at, focus: () => items()[k]?.querySelector('button').focus({ preventScroll: true }) });
      });
    };
    const t = el('div', 'tools'),
      m = iconButton('more', 'More for this sentence', () => choices(m));
    t.append(
      iconButton('pen', 'Edit text', () => type('change')),
      m,
    );
    li.append(t);
  }
  $('edittext').onclick = () => type('change');
  return {
    script: {
      dress,
      type,
      undo,
      typing: () => !!now,
      // Saves what is being typed, and waits for what is on its way
      async settle() {
        const wrong = await end(true);
        if (wrong) {
          saving = Promise.resolve('');
          throw Error(wrong);
        }
      },
      drop() {
        now = null;
        saving = Promise.resolve('');
      },
    },
  };
}
