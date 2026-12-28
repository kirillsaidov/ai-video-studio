// The design is set before anything is drawn, so the page does not flash in another one
(() => {
  const r = document.documentElement,
    m = localStorage.mode || 'system';
  r.dataset.design = localStorage.design || 'default';
  r.dataset.mode =
    m === 'dark' || (m === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
})();
