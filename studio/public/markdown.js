// What a model writes, shown with headings, lists, tables and code. HTML in it is shown as text and never becomes part of the page.
import { Marked } from '/node_modules/marked/lib/marked.esm.js';
import DOMPurify from '/node_modules/dompurify/dist/purify.es.mjs';
import { el, icon, iconButton, toast } from '/studio/ui.js';
const escape = s =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const parser = new Marked({
  gfm: true,
  renderer: {
    html: x => (x.block ? `<p>${escape(x.text.trim())}</p>` : escape(x.text)),
    // Only links to the web can be opened; of others, such as files of the project, the target is shown
    link(x) {
      const inner = this.parser.parseInline(x.tokens);
      if (/^https?:\/\//i.test(x.href)) return `<a href="${escape(x.href)}">${inner}</a>`;
      return x.href && x.href !== x.text ? `${inner} (${escape(x.href)})` : inner;
    },
    // A picture from somewhere else would tell its server who reads this
    image: x => escape(x.text || x.href),
  },
});
const ALLOWED = {
  ALLOWED_TAGS:
    'p br hr strong em del code pre ul ol li blockquote a h1 h2 h3 h4 h5 h6 table thead tbody tr th td input'.split(
      ' ',
    ),
  ALLOWED_ATTR: ['href', 'start', 'class', 'type', 'checked', 'disabled', 'align'],
  ADD_URI_SAFE_ATTR: ['start', 'align', 'type'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOWED_URI_REGEXP: /^https?:\/\//i,
  RETURN_DOM_FRAGMENT: true,
};
// A button that copies text. Where the browser does not allow it, the text is selected instead.
export function copyButton(label, text, shown, cls) {
  let back = 0;
  const b = iconButton(
    'copy',
    label,
    async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast('Copied.');
        b.querySelector('.icon').replaceWith(icon('check'));
        clearTimeout(back);
        back = setTimeout(() => b.querySelector('.icon').replaceWith(icon('copy')), 1500);
      } catch {
        const r = document.createRange();
        r.selectNodeContents(shown);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        toast('Press Ctrl+C to copy.');
      }
    },
    cls,
  );
  return b;
}
function code(pre) {
  const text = pre.textContent.replace(/\n$/, ''),
    lang = /language-(\S+)/.exec(pre.firstElementChild?.className || '')?.[1],
    d = el('div', 'codebox'),
    h = el('div', 'codehead'),
    p = el('pre');
  const b = copyButton('Copy', text, p);
  h.append(el('span', '', lang || 'Text'), b);
  p.append(el('code', '', text));
  d.append(h, p);
  return d;
}
export function markdown(at, text) {
  const f = DOMPurify.sanitize(parser.parse(String(text)), ALLOWED);
  for (const e of f.querySelectorAll('pre')) e.replaceWith(code(e));
  for (const e of f.querySelectorAll('table')) {
    const box = el('div', 'tablebox');
    e.replaceWith(box);
    box.append(e);
  }
  for (const e of f.querySelectorAll('h1,h2,h5,h6')) {
    const h = el(/[12]/.test(e.tagName) ? 'h3' : 'h4');
    h.append(...e.childNodes);
    e.replaceWith(h);
  }
  // They open beside the studio
  for (const a of f.querySelectorAll('a')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  // Tick boxes of a list are only shown
  for (const i of f.querySelectorAll('input')) i.replaceWith(i.checked ? '☑' : '☐');
  at.append(f);
}
