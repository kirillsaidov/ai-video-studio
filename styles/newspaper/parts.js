// Printed paper: P.front a front page that turns in, P.cutting a piece cut out, P.headline one large line, P.quote words of someone. Words in [[double brackets]] are marked at `mark`.
Object.assign(
  P,
  (() => {
    // Lines that stand for text, the same every time
    const lines = (n, k) =>
      Array.from(
        { length: n },
        (_, i) => `<i style="width:${(i + 1) % 7 === 0 ? 45 + ((i * 31 + k * 17) % 40) : 100}%"></i>`,
      ).join('');
    const marked = s => esc(s).replace(/\[\[([\s\S]*?)\]\]/g, '<span class="mk">$1</span>');
    const marks = (c, e, at) => {
      const l = [...e.querySelectorAll('.mk')];
      if (l.length && at !== undefined)
        c.on(n =>
          l.forEach((m, i) => {
            m.style.backgroundSize = `${(io(prog(n, [at].flat()[i] ?? [at].flat().at(-1) + i * 0.6, 0.6)) * 100).toFixed(1)}% 78%`;
          }),
        );
    };
    const come = (c, e, { t, out, how, turn }) =>
      c.on(n => {
        const p = ease(prog(n, t, how === 'spin' ? 0.9 : 0.5)),
          q = io(prog(n, out ?? 1e9, 0.45));
        e.style.visibility = n >= t && q < 1 ? 'visible' : 'hidden';
        e.style.opacity = clamp(p * 5).toFixed(2);
        e.style.transform =
          how === 'spin'
            ? `rotate(${(turn + (1 - p) * -720).toFixed(2)}deg) scale(${(0.05 + 0.95 * p).toFixed(3)}) translateY(${(q * 1300).toFixed(0)}px)`
            : `translate(${((1 - p) * 90).toFixed(1)}px,${((1 - p) * -60 + q * 1300).toFixed(1)}px) rotate(${(turn + (1 - p) * 6).toFixed(2)}deg)`;
      });
    return {
      // A front page. image: a picture of the project, shown in gray
      front(
        c,
        {
          name,
          left = '',
          right = '',
          headline,
          deck,
          image,
          x = 460,
          y = 50,
          w = 1000,
          h = 980,
          size = 96,
          cols = 3,
          turn = -2,
          t = 0.2,
          out,
          mark,
          how = 'spin',
        },
      ) {
        const n = 26,
          e = c.add(
            `<div class="mast">${esc(name)}</div><div class="date"><span>${esc(left)}</span><span>${esc(right)}</span></div><div class="head" style="font-size:${size}px">${marked(headline)}</div>${deck ? `<div class="deck">${esc(deck)}</div>` : '<div style="height:24px"></div>'}<div class="cols" style="grid-template-columns:repeat(${cols},1fr)">${Array.from({ length: cols }, (_, i) => `<div>${image && i === 1 ? `<img src="${image}">` : ''}${lines(n, i)}</div>`).join('')}</div>`,
            `left:${x}px;top:${y}px;width:${w}px;height:${h}px`,
            'sheet',
          );
        marks(c, e, mark);
        come(c, e, { t, out, how, turn });
        return e;
      },
      // A piece cut from a page: a headline and a few lines
      cutting(c, { headline, text, source, x = 200, y = 200, w = 700, size = 54, turn = 2, t = 0.2, out, mark }) {
        const e = c.add(
          `<div class="head" style="font-size:${size}px;text-align:left">${marked(headline)}</div>${text ? `<div style="font-size:34px;line-height:1.4;margin-top:16px">${marked(text)}</div>` : `<div class="cols" style="grid-template-columns:1fr 1fr;margin-top:22px"><div>${lines(8, 1)}</div><div>${lines(8, 2)}</div></div>`}${source ? `<div style="font-size:26px;color:var(--mute);font-style:italic;margin-top:16px">${esc(source)}</div>` : ''}`,
          `left:${x}px;top:${y}px;width:${w}px;clip-path:polygon(0 1%,30% 0,64% 1.4%,100% 0,99.4% 50%,100% 99%,70% 100%,33% 98.8%,.6% 100%)`,
          'sheet',
        );
        marks(c, e, mark);
        come(c, e, { t, out, turn });
        return e;
      },
      // One line in large print across the picture, between rules
      headline(c, { text, y = 380, size = 150, t = 0.2, out, mark, w = 1720 }) {
        const e = c.add(
          `<div class="head sheethead" style="font:700 ${size}px/1.04 var(--serif);letter-spacing:-.03em;text-align:center;text-wrap:balance;border:solid var(--ink);border-width:8px 0 3px;padding:26px 0 34px">${marked(text)}</div>`,
          `left:${960 - w / 2}px;top:${y}px;width:${w}px`,
        );
        marks(c, e, mark);
        return c.show(e, t, { out, dy: 40 });
      },
      quote(c, { text, who, x = 260, y = 260, w = 1400, size = 84, t = 0.2, whoT, out, mark }) {
        const e = c.add(
          `<div style="font:italic ${size}px/1.22 var(--serif);text-wrap:balance">&ldquo;${marked(text)}&rdquo;</div>`,
          `left:${x}px;top:${y}px;width:${w}px;border-left:10px solid var(--red);padding-left:50px`,
        );
        marks(c, e, mark);
        c.show(e, t, { out });
        if (who)
          c.show(
            c.add(
              esc(who),
              `left:${x + 60}px;top:${y + e.offsetHeight + 34}px;width:${w}px;font-size:42px;color:var(--mute)`,
            ),
            whoT ?? t + 0.6,
            { out },
          );
        return e;
      },
    };
  })(),
);
