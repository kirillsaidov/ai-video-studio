// What a model writes, shown as text with headings, lists, tables and code. Everything goes in as text, never as HTML.
import { el, iconButton, toast } from '/studio/ui.js';
export function spans(at, s) {
  for (const x of s.split(
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|(?<![\w*])\*[^*\s][^*\n]*\*(?![\w*])|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()`"']+[^\s<>()`"'.,;:!?])/,
  )) {
    let m;
    if (!x) continue;
    if (/^`.+`$/.test(x)) at.append(el('code', '', x.slice(1, -1)));
    else if (/^\*\*.+\*\*$/.test(x)) {
      const b = el('b');
      spans(b, x.slice(2, -2));
      at.append(b);
    } else if (/^\*[^*].*\*$/.test(x)) at.append(el('em', '', x.slice(1, -1)));
    else if (
      (m = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(x)) ||
      (/^https?:\/\/\S+$/.test(x) && (m = [0, x, x]))
    ) {
      const a = el('a', '', m[1]);
      a.href = m[2];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      at.append(a);
    } else at.append(x);
  }
}
function code(lang, text) {
  const d = el('div', 'codebox'),
    h = el('div', 'codehead'),
    p = el('pre'),
    b = iconButton('copy', 'Copy', async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast('Copied.');
      } catch {
        const r = document.createRange();
        r.selectNodeContents(p);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        toast('Press Ctrl+C to copy.');
      }
    });
  h.append(el('span', '', lang || 'Text'), b);
  p.append(el('code', '', text));
  d.append(h, p);
  return d;
}
const ITEM = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
function list(lines) {
  const root = el('div'),
    stack = [];
  for (const l of lines) {
    const m = ITEM.exec(l);
    if (!m) {
      const li = stack.at(-1)?.u.lastChild;
      if (li) spans(li, ' ' + l.trim());
      continue;
    }
    const deep = m[1].length;
    while (stack.length && stack.at(-1).deep > deep) stack.pop();
    if (!stack.length || stack.at(-1).deep < deep) {
      const u = el(/\d/.test(m[2]) ? 'ol' : 'ul');
      if (/\d/.test(m[2])) u.start = parseInt(m[2]);
      (stack.at(-1)?.u.lastChild || root).append(u);
      stack.push({ deep, u });
    }
    const li = el('li');
    spans(li, m[3]);
    stack.at(-1).u.append(li);
  }
  return [...root.children];
}
const cells = l =>
  l
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(c => c.trim().replaceAll('\\|', '|'));
export function markdown(at, text) {
  const L = String(text).replaceAll('\r', '').split('\n');
  let i = 0,
    para = [];
  const flush = () => {
    if (!para.length) return;
    const p = el('p');
    spans(p, para.join('\n'));
    at.append(p);
    para = [];
  };
  while (i < L.length) {
    const l = L[i];
    let m;
    if ((m = /^\s*(```+|~~~+)\s*([\w+#.-]*)/.exec(l))) {
      flush();
      const out = [];
      i++;
      while (i < L.length && !L[i].trim().startsWith(m[1])) out.push(L[i++]);
      i++;
      at.append(code(m[2], out.join('\n')));
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) {
      flush();
      const h = el(m[1].length < 3 ? 'h3' : 'h4');
      spans(h, m[2].replace(/\s*#+$/, ''));
      at.append(h);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      flush();
      at.append(el('hr'));
      i++;
      continue;
    }
    if (/\|/.test(l) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(L[i + 1] || '')) {
      flush();
      const w = el('div', 'tablebox'),
        t = el('table'),
        r = el('tr');
      for (const c of cells(l)) {
        const h = el('th');
        spans(h, c);
        r.append(h);
      }
      t.append(r);
      i += 2;
      while (i < L.length && /\|/.test(L[i])) {
        const r = el('tr');
        for (const c of cells(L[i])) {
          const d = el('td');
          spans(d, c);
          r.append(d);
        }
        t.append(r);
        i++;
      }
      w.append(t);
      at.append(w);
      continue;
    }
    if (/^\s*>/.test(l)) {
      flush();
      const q = el('blockquote'),
        out = [];
      while (i < L.length && /^\s*>/.test(L[i])) out.push(L[i++].replace(/^\s*>\s?/, ''));
      markdown(q, out.join('\n'));
      at.append(q);
      continue;
    }
    if (ITEM.test(l)) {
      flush();
      const out = [];
      while (
        i < L.length &&
        (ITEM.test(L[i]) || /^\s{2,}\S/.test(L[i]) || (!L[i].trim() && ITEM.test(L[i + 1] || '')))
      ) {
        if (L[i].trim()) out.push(L[i]);
        i++;
      }
      at.append(...list(out));
      continue;
    }
    if (!l.trim()) flush();
    else para.push(l);
    i++;
  }
  flush();
}
