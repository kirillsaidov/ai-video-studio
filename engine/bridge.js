// The studio shows scenes in a frame that cannot reach the studio. They talk with messages only:
// in: {id, do:'scene', n, timings, t} | {do:'draw', t} | {do:'countdown', left, line}   out: {ready, scenes} | {id, ok, error}
(() => {
  const guide = Q.get('guide') !== '0';
  if (guide) document.body.classList.add('guide');
  let open = -1;
  const count = () => {
      try {
        return SCENES.length;
      } catch {
        return 0;
      }
    },
    say = x => parent.postMessage({ studio: 1, ...x }, '*');
  addEventListener('message', e => {
    if (e.source !== parent || !e.data || typeof e.data !== 'object') return;
    const m = e.data;
    try {
      if (m.do === 'scene') {
        if (!count()) throw Error('scenes.js has an error, so there is nothing to show yet.');
        window.TIMINGS = m.timings;
        if (!SCENES[m.n]) throw Error(`scenes.js has no picture for "${m.timings[m.n]?.title}" yet.`);
        load(m.n);
        open = m.n;
        draw(m.t, guide);
        say({ id: m.id, ok: true });
      } else if (open >= 0 && m.do === 'draw') draw(m.t, guide);
      else if (open >= 0 && m.do === 'countdown') countdown(m.left, m.line);
    } catch (x) {
      say({ id: m.id, ok: false, error: String((x && x.message) || x) });
    }
  });
  addEventListener('load', () => fontsReady().then(() => say({ ready: true, scenes: count() })));
})();
