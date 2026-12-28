// Drawing by hand: P.write for words, P.draw for lines and small pictures. A pen follows what is being drawn.
Object.assign(
  P,
  (() => {
    const seeded = s => {
      let h = 2166136261;
      for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      return () => ((h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
    };
    // the pen: every drawing registers [from, to, where its tip is]
    const pen = (c, a, b, where) => {
      if (!c._pens) {
        c._pens = [];
        const e = c.add(
          '<svg width="150" height="190" viewBox="0 0 75 95" style="display:block;overflow:visible"><g transform="rotate(-38)"><path d="M0 0l-5 -13h10z" fill="#23262f"/><path d="M-8 -13h16v68h-16z" transform="translate(0 -68)" fill="#2f6fc4"/><path d="M-8 -30h16v6h-16z" fill="#fff" opacity=".55"/><path d="M-8 -92h16v11h-16z" fill="#23262f"/></g></svg>',
          'left:0;top:0;z-index:50;display:none;filter:drop-shadow(5px 7px 5px #0003)',
          'pen',
        );
        c.on(t => {
          let on;
          for (const q of c._pens) if (t >= q[0] && t <= q[1]) on = q;
          e.style.display = on ? '' : 'none';
          if (on) {
            const [x, y] = on[2](t);
            e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
          }
        });
      }
      c._pens.push([a, b, where]);
    };
    const wob = (r, k) => (r() - 0.5) * k;
    // Every shape becomes a path that is not quite straight
    const SHAPES = {
      line: ([x1, y1, x2, y2], r) => {
        const l = Math.hypot(x2 - x1, y2 - y1),
          k = Math.min(10, l * 0.03);
        return [
          `M${x1 + wob(r, 3)} ${y1 + wob(r, 3)}Q${(x1 + x2) / 2 + wob(r, k * 2)} ${(y1 + y2) / 2 + wob(r, k * 2)} ${x2 + wob(r, 3)} ${y2 + wob(r, 3)}`,
        ];
      },
      arrow: (p, r) => {
        const [x1, y1, x2, y2] = p,
          a = Math.atan2(y2 - y1, x2 - x1),
          h = d => [x2 - Math.cos(a + d) * 34, y2 - Math.sin(a + d) * 34],
          b = h(0.5),
          e = h(-0.5);
        return [...SHAPES.line(p, r), `M${b[0]} ${b[1]}L${x2} ${y2}L${e[0]} ${e[1]}`];
      },
      box: ([x, y, w, h], r) => {
        const q = () => wob(r, 7);
        return [
          `M${x + q()} ${y + q()}L${x + w + q()} ${y + q()}L${x + w + q()} ${y + h + q()}L${x + q()} ${y + h + q()}L${x + q()} ${y - 4}`,
        ];
      },
      circle: ([x, y, rx, ry = rx], r) => {
        let d = '';
        for (let i = 0; i <= 26; i++) {
          const a = -1.9 + (i / 25) * Math.PI * 2,
            k = 1 + (i / 25 - 0.5) * 0.05 + wob(r, 0.02);
          d += (i ? 'L' : 'M') + (x + Math.cos(a) * rx * k).toFixed(1) + ' ' + (y + Math.sin(a) * ry * k).toFixed(1);
        }
        return [d];
      },
      under: ([x, y, w], r) => [
        `M${x} ${y + wob(r, 6)}Q${x + w / 2} ${y - 10 + wob(r, 6)} ${x + w} ${y + wob(r, 6)}`,
        `M${x + w * 0.95} ${y + 12}Q${x + w / 2} ${y + 6} ${x + w * 0.12} ${y + 16}`,
      ],
      cross: ([x, y, s = 60], r) => [
        ...SHAPES.line([x - s / 2, y - s / 2, x + s / 2, y + s / 2], r),
        ...SHAPES.line([x + s / 2, y - s / 2, x - s / 2, y + s / 2], r),
      ],
      check: ([x, y, s = 60]) => [`M${x - s / 2} ${y}L${x - s * 0.12} ${y + s * 0.42}L${x + s * 0.6} ${y - s * 0.5}`],
      path: d => [].concat(d),
    };
    // Small pictures in a 100x100 box: P.draw(c,{icon:'bulb',x,y,size})
    const ICONS = {
      bulb: [
        'M38 68c0 -14 -14 -18 -14 -36a26 26 0 0 1 52 0c0 18 -14 22 -14 36z',
        'M38 78h24',
        'M42 88h16',
        'M50 66v-22l-8 -8M50 44l8 -8',
      ],
      person: ['M50 8a16 16 0 1 0 .1 0', 'M50 42v30M50 50l-24 14M50 50l24 14M50 72l-16 24M50 72l16 24'],
      doc: ['M22 6h38l18 18v70h-56z', 'M60 6v18h18', 'M32 42h34M32 56h34M32 70h22'],
      chart: ['M12 8v80h80', 'M28 84v-24M46 84v-42M64 84v-30M82 84v-60'],
      database: [
        'M16 20c0 -16 68 -16 68 0c0 16 -68 16 -68 0',
        'M16 20v60c0 16 68 16 68 0v-60',
        'M16 50c0 16 68 16 68 0',
      ],
      cloud: ['M28 76a20 20 0 0 1 0 -40a26 26 0 0 1 49 -6a23 23 0 0 1 -1 46z'],
      clock: ['M50 8a42 42 0 1 0 .1 0', 'M50 24v28l18 12'],
      computer: ['M12 14h76v52h-76z', 'M40 66l-6 18M60 66l6 18M26 86h48', 'M30 32l10 8l-10 8M48 50h16'],
      phone: ['M30 6h40v88h-40z', 'M44 84h12'],
      lock: ['M22 44h56v46h-56z', 'M34 44v-14a16 16 0 0 1 32 0v14', 'M50 60v14'],
      gear: [
        'M50 32a18 18 0 1 0 .1 0',
        'M50 12v14M50 74v14M12 50h14M74 50h14M23 23l10 10M67 67l10 10M77 23l-10 10M33 67l-10 10',
      ],
      house: ['M10 48l40 -38l40 38', 'M20 42v50h60v-50', 'M42 92v-28h16v28'],
      heart: ['M50 90C-16 46 14 2 50 30C86 2 116 46 50 90'],
      star: ['M50 6l13 29l31 3l-24 21l7 31l-27 -16l-27 16l7 -31l-24 -21l31 -3z'],
      coin: ['M50 10a40 40 0 1 0 .1 0', 'M62 34c-18 -10 -30 12 -12 16c18 4 10 26 -12 16M50 24v52'],
      question: ['M30 30c0 -28 42 -26 42 0c0 18 -22 18 -22 36', 'M50 84v2'],
    };
    return {
      // text may have several lines. seconds: how long the writing takes
      write(
        c,
        {
          text,
          x = 200,
          y = 200,
          size = 90,
          color = 'var(--ink)',
          t = 0.2,
          seconds,
          out,
          align = 'left',
          pen: show = true,
        },
      ) {
        const rows = String(text).split('\n'),
          len = rows.reduce((a, r) => a + r.length, 0) || 1,
          dur = seconds ?? Math.min(4, 0.25 + len * 0.055),
          e = c.add(
            rows.map(r => `<div style="width:max-content;padding:0 12px 6px 4px">${esc(r) || ' '}</div>`).join(''),
            `left:${x}px;top:${y}px;font-size:${size}px;color:${color}`,
            'ink',
          );
        if (align === 'center') {
          e.style.width = '1600px';
          e.style.left = x - 800 + 'px';
          for (const d of e.children) d.style.margin = '0 auto';
        }
        const boxes = [...e.children].map(d => [
          e.offsetLeft + d.offsetLeft,
          e.offsetTop + d.offsetTop,
          d.offsetWidth,
          d.offsetHeight,
        ]);
        let a = t;
        const spans = rows.map(r => {
          const s = [a, a + dur * Math.max(0.01, r.length / len)];
          a = s[1];
          return s;
        });
        c.on(n => {
          e.style.visibility = n >= t && n < (out ?? 1e9) + 0.4 ? 'visible' : 'hidden';
          e.style.opacity = (1 - ease(prog(n, out ?? 1e9, 0.4))).toFixed(3);
          spans.forEach(([b, z], i) => {
            const p = clamp((n - b) / (z - b));
            e.children[i].style.clipPath =
              `inset(-20% calc(${(100 - p * 100).toFixed(2)}% - ${(p * 0.4).toFixed(3)}em) -20% -.4em)`;
          });
        });
        if (show)
          spans.forEach(([b, z], i) =>
            pen(c, b, z, n => {
              const q = boxes[i],
                p = clamp((n - b) / (z - b));
              return [q[0] + q[2] * p, q[1] + q[3] * (0.62 + Math.sin(n * 31) * 0.2)];
            }),
          );
        return e;
      },
      // shape: line [x1,y1,x2,y2], arrow [x1,y1,x2,y2], box [x,y,w,h], circle [x,y,rx,ry], under [x,y,w], cross [x,y,size], check [x,y,size], path 'M...'. Or icon with x, y (its middle) and size
      draw(
        c,
        {
          icon,
          x = 960,
          y = 540,
          size = 260,
          color = 'var(--ink)',
          width = 7,
          fill = 'none',
          t = 0.2,
          seconds,
          out,
          pen: show = true,
          ...o
        },
      ) {
        let d,
          tr = '',
          k = 1;
        if (icon) {
          if (!ICONS[icon]) throw Error(`There is no drawing "${icon}". Drawings: ${Object.keys(ICONS).join(', ')}`);
          d = ICONS[icon];
          k = size / 100;
          tr = `translate(${x - size / 2} ${y - size / 2}) scale(${k})`;
        } else {
          const s = Object.keys(SHAPES).find(s => o[s]);
          if (!s) throw Error('P.draw needs icon, or one of: ' + Object.keys(SHAPES).join(', '));
          d = SHAPES[s](o[s], seeded(JSON.stringify(o[s])));
        }
        const e = c.add(
            `<svg width="1920" height="1080" style="display:block;overflow:visible"><g transform="${tr}">${d.map(q => `<path d="${q}" fill="none" stroke="${color}" stroke-width="${(width / k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</g></svg>`,
            'left:0;top:0;pointer-events:none',
          ),
          ps = [...e.querySelectorAll('path')],
          ls = ps.map(p => p.getTotalLength()),
          all = ls.reduce((a, b) => a + b, 0),
          dur = seconds ?? Math.max(0.35, Math.min(2.4, (all * k) / 900));
        let a = t;
        const spans = ls.map(l => {
          const s = [a, a + (dur * l) / all];
          a = s[1];
          return s;
        });
        c.on(n => {
          e.style.visibility = n >= t ? 'visible' : 'hidden';
          e.style.opacity = (1 - ease(prog(n, out ?? 1e9, 0.4))).toFixed(3);
          ps.forEach((p, i) => {
            const q = io(clamp((n - spans[i][0]) / (spans[i][1] - spans[i][0])));
            p.style.strokeDasharray = `${(ls[i] * q).toFixed(1)} ${ls[i] + 20}`;
            p.style.visibility = q > 0 ? '' : 'hidden';
            if (i === 0 && fill !== 'none') {
              p.style.fill = fill;
              p.style.fillOpacity = ease(prog(n, a, 0.4)).toFixed(2);
            }
          });
        });
        if (show)
          ps.forEach((p, i) =>
            pen(c, ...spans[i], n => {
              const q = p.getPointAtLength(ls[i] * io(clamp((n - spans[i][0]) / (spans[i][1] - spans[i][0]))));
              return icon ? [x - size / 2 + q.x * k, y - size / 2 + q.y * k] : [q.x, q.y];
            }),
          );
        return e;
      },
      // wipes everything that is on the board
      wipe(c, { t, seconds = 0.7 }) {
        const st = document.getElementById('stage'),
          before = [...st.children].filter(e => !e.classList.contains('pen'));
        c.on(n => {
          const p = io(prog(n, t, seconds));
          for (const e of before) e.style.display = p >= 1 ? 'none' : '';
          if (p > 0 && p < 1)
            for (const e of before) {
              const r = e.offsetLeft;
              e.style.maskImage = `linear-gradient(90deg,transparent ${(p * 2100 - r - 60).toFixed(0)}px,#000 ${(p * 2100 - r).toFixed(0)}px)`;
            }
          else for (const e of before) e.style.maskImage = '';
        });
      },
    };
  })(),
);
