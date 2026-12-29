// The AI panel: its tabs, the terminal, and its width
import { css, el, getLook, icon, iconButton, resizer } from '/studio/ui.js';
export function sidePanel(app) {
  const { may, $ } = app;

  // ---------- the assistant as a conversation, in its own terminal, and a plain terminal
  let ws = null,
    fitter = null;
  // The terminal of the chosen assistant, and of another one only while it is running
  function aiTabs() {
    const l = app.P.assistants || [],
      show = l.filter(a => a.current || a.running),
      bar = document.querySelector('#side .tabs'),
      sig = JSON.stringify([app.P.name, show, may('terminal')]);
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.querySelectorAll('[data-tool]').forEach(b => b.remove());
    for (const a of show) {
      const b = el('button', '', a.label);
      b.dataset.kind = a.id;
      b.dataset.tool = '1';
      b.title = a.why || `${a.label} in its own terminal`;
      b.onclick = () => tab(a.id);
      bar.querySelector('[data-kind=shell]').before(b);
    }
    if (!['chat', 'shell'].includes(app.kind) && !show.some(a => a.id === app.kind)) app.kind = 'chat';
    for (const b of bar.querySelectorAll('[data-kind]')) {
      b.setAttribute('aria-pressed', b.dataset.kind === app.kind);
      b.hidden = b.dataset.kind !== 'chat' && !may('terminal');
    }
  }
  const tab = k => {
    localStorage.kind = k;
    openTerm(k);
    app.xt?.focus();
  };
  const termTheme = () => ({
    background: css('--well'),
    foreground: css('--ink'),
    cursor: css('--accent-ink'),
    cursorAccent: css('--well'),
    selectionBackground: css('--hover'),
    ...(getLook().dark
      ? {}
      : {
          black: '#24292f',
          red: '#b3261e',
          green: '#1d6b3a',
          yellow: '#7a5200',
          blue: '#1f5fae',
          magenta: '#8a3ca8',
          cyan: '#0f6a78',
          white: '#4b5563',
          brightBlack: '#57606a',
          brightRed: '#a32a20',
          brightGreen: '#176033',
          brightYellow: '#6b4a00',
          brightBlue: '#174f94',
          brightMagenta: '#74308f',
          brightCyan: '#0b5a66',
          brightWhite: '#24292f',
        }),
  });
  function closeTerm() {
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    app.xt?.dispose();
    app.xt = null;
  }
  function openTerm(k) {
    closeTerm();
    if (k !== 'chat' && !may('terminal')) k = 'chat';
    app.kind = k;
    document.querySelectorAll('.tabs [data-kind]').forEach(b => {
      b.setAttribute('aria-pressed', b.dataset.kind === k);
      b.hidden = b.dataset.kind !== 'chat' && !may('terminal');
    });
    $('restart').hidden = k !== 'chat';
    {
      const b = $('restart'),
        t = k === 'chat' ? 'New chat' : 'Start again';
      b.replaceChildren(k === 'chat' ? icon('plus') : t);
      b.className = k === 'chat' ? 'iconbtn' : '';
      b.title = t;
      b.setAttribute('aria-label', t);
    }
    $('term').hidden = k === 'chat';
    app.talk.show(k === 'chat');
    if (k === 'chat') return;
    app.xt = new Terminal({
      fontFamily: 'JB, monospace',
      fontSize: 13,
      cursorBlink: true,
      scrollback: 8000,
      minimumContrastRatio: 4.5,
      theme: termTheme(),
    });
    fitter = new FitAddon.FitAddon();
    app.xt.loadAddon(fitter);
    app.xt.open($('term'));
    fitter.fit();
    const s = (ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/term?${new URLSearchParams({ project: app.P.name, kind: k, cols: app.xt.cols, rows: app.xt.rows })}`,
      )),
      t = app.xt,
      tell = x => s.readyState === 1 && s.send(JSON.stringify(x));
    const mine = app.P.assistants?.find(a => a.id === k);
    s.onmessage = e => {
      t.write(e.data);
      if (mine?.ready) mine.running = true;
    };
    s.onopen = () => tell({ cols: t.cols, rows: t.rows });
    t.onData(d => tell({ d }));
    t.onResize(({ cols, rows }) => tell({ cols, rows }));
    s.onclose = () => {
      if (mine) mine.running = false;
      if (ws === s) $('restart').hidden = false;
    };
  }
  new ResizeObserver(() => {
    if (app.xt && $('term').clientWidth > 40) fitter.fit();
  }).observe($('term'));
  document.querySelectorAll('.tabs [data-kind]').forEach(b => (b.onclick = () => tab(b.dataset.kind)));
  $('toggleterm').replaceChildren(icon('ai'), el('span', '', 'AI'));
  $('toggleterm').setAttribute('aria-label', 'AI');
  $('restart').onclick = () => {
    if (app.kind === 'chat') return app.talk.clear();
    openTerm(app.kind);
    app.xt.focus();
  };
  const small = matchMedia('(max-width: 1100px)');
  function side(on, keep) {
    $('work').classList.toggle('noside', !on);
    $('toggleterm').setAttribute('aria-pressed', on);
    if (!small.matches && !keep) localStorage.side = on ? '1' : '0';
    if (on && app.P && !app.xt) openTerm(app.kind);
    if (!on) {
      closeTerm();
      app.talk.show(false);
    }
    shade();
  }
  // On small screens the lists and the assistant lie over the page
  function drawer(w) {
    $('work').classList.toggle('scenesopen', w === 'scenes');
    $('work').classList.toggle('libopen', w === 'lib');
    if (w && small.matches) side(false, true);
    shade();
  }
  const shade = () => {
    const w = $('work').classList;
    $('shade').hidden = !small.matches || !(w.contains('scenesopen') || w.contains('libopen') || !w.contains('noside'));
  };
  $('shade').onclick = () => {
    drawer('');
    side(false, true);
  };
  $('scenesbtn').append(iconButton('menu', 'Scenes', () => drawer('scenes')));
  $('libbtn').append(iconButton('folder', 'Media library', () => drawer('lib')));
  $('closeside').append(iconButton('close', 'Close the assistant', () => side(false, true)));
  small.addEventListener('change', () => {
    drawer('');
    side(!small.matches && localStorage.side !== '0', true);
  });
  $('toggleterm').onclick = () => {
    const on = $('work').classList.contains('noside');
    if (on) drawer('');
    side(on);
  };
  // The width of the assistant and of the list of scenes
  if (localStorage.width) {
    localStorage['size:side'] ??= Math.round(localStorage.width); // as it was kept before
    localStorage.removeItem('width');
  }
  resizer($('grip'), {
    name: 'side',
    label: 'Width of the assistant',
    side: 'left',
    min: 280,
    max: () => Math.max(280, innerWidth - 620),
    size: () => $('side').offsetWidth,
  });
  resizer($('center'), {
    name: 'scenes',
    label: 'Width of the list of scenes',
    side: 'right',
    min: 160,
    max: () => $('work').clientWidth * 0.4,
    size: () => $('scenes').offsetWidth,
  });
  return { aiTabs, closeTerm, drawer, openTerm, side, small, termTheme };
}
