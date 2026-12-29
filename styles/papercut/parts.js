// Cut paper: P.cut for one piece, P.hills for the ground in layers, P.strip for words. Pieces are pushed in from a side and settle, a few pictures a second, as if moved by hand.
Object.assign(
  P,
  (() => {
    const seeded = s => {
      let h = 2166136261;
      for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      return () => ((h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
    };
    // Each drawing in a 100x100 box: [path, color or null for the color of the piece]
    const SHAPES = {
      circle: [['M50 3C78 2 97 22 97 50C98 78 78 97 50 97C22 98 3 78 3 50C2 22 22 4 50 3Z', null]],
      box: [['M4 5L96 3L97 95L3 97Z', null]],
      star: [['M50 4L63 36L97 38L70 60L80 95L50 75L20 95L30 60L3 38L37 36Z', null]],
      heart: [['M50 94L8 48C-6 20 28 -4 50 24C72 -4 106 20 92 48Z', null]],
      sun: [
        [
          'M50 0L58 17L74 6L75 25L94 24L84 41L100 50L84 59L94 76L75 75L74 94L58 83L50 100L42 83L26 94L25 75L6 76L16 59L0 50L16 41L6 24L25 25L26 6L42 17Z',
          '#e58a2f',
        ],
        ['M50 20C70 20 80 34 80 50C80 68 66 80 50 80C32 80 20 66 20 50C20 32 34 20 50 20Z', null],
      ],
      cloud: [['M20 78C2 78 0 54 18 50C14 26 44 18 52 36C64 20 88 32 82 52C102 54 100 78 82 78Z', null]],
      tree: [
        ['M45 62L55 61L58 98L42 98Z', '#7b5236'],
        ['M50 2L80 40L68 40L90 70L10 70L32 40L20 40Z', null],
      ],
      bush: [['M4 96C-4 66 18 60 24 66C28 40 60 38 66 60C84 50 104 70 96 96Z', null]],
      house: [
        ['M16 44L84 44L82 97L18 97Z', null],
        ['M4 48L50 8L96 48L84 52L50 24L16 52Z', '#8c3b2a'],
        ['M43 66L59 66L58 97L43 97Z', '#5a3a2b'],
        ['M25 57L37 57L37 70L25 70ZM65 57L77 57L77 70L65 70Z', '#ffe9a8'],
      ],
      mountain: [
        ['M0 98L38 12L52 36L66 18L100 98Z', null],
        ['M38 12L52 36L46 44L38 34L28 42Z', '#fffaf0'],
      ],
      boat: [
        ['M6 66L94 66L80 92L20 92Z', '#8c3b2a'],
        ['M47 6L52 6L52 66L47 66Z', '#5a3a2b'],
        ['M55 10L88 58L55 58ZM44 18L44 58L18 58Z', null],
      ],
      bird: [['M4 40C20 20 40 24 50 44C60 24 80 20 96 40C78 34 62 44 50 62C38 44 22 34 4 40Z', null]],
      fish: [
        ['M4 50C24 18 60 20 74 46L96 26L92 74L74 54C60 82 24 82 4 50Z', null],
        ['M22 42A4 4 0 1 0 22.1 42Z', '#2d2a3e'],
      ],
      person: [
        ['M22 98L30 48C34 38 66 38 70 48L78 98Z', null],
        ['M50 6C66 6 68 38 50 39C32 38 34 6 50 6Z', '#e9b78f'],
        ['M33 20C32 0 68 0 67 20C58 12 44 12 33 20Z', '#4a3328'],
      ],
      bottle: [
        ['M40 4L60 4L60 24C78 34 76 48 76 60L75 97L25 97L24 60C24 48 22 34 40 24Z', null],
        ['M25 58L75 57L75 78L25 79Z', '#fffaf0'],
      ],
      book: [
        ['M4 18C22 8 40 12 50 22C60 12 78 8 96 18L96 88C78 80 60 82 50 92C40 82 22 80 4 88Z', null],
        [
          'M10 24C24 16 38 18 47 27L47 82C38 75 24 73 10 79ZM90 24C76 16 62 18 53 27L53 82C62 75 76 73 90 79Z',
          '#fffaf0',
        ],
      ],
      bulb: [
        ['M50 3C78 3 86 30 74 48C68 57 65 62 65 72L35 72C35 62 32 57 26 48C14 30 22 3 50 3Z', null],
        ['M36 76L64 76L61 96L39 96Z', '#5f5768'],
      ],
    };
    const settle = (c, e, { x, y, t, out, from, turn, sway, move }) => {
      const r = seeded(x + ',' + y + t),
        a0 = turn ?? (r() - 0.5) * 5,
        far = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[from] || [0, 0],
        way = far[0] ? (far[0] < 0 ? x + 500 : 2420 - x) : far[1] < 0 ? y + 500 : 1580 - y;
      c.on(n => {
        const k = Math.floor(n * 12) / 12, // twelve positions a second
          p = ease(prog(k, t, 0.7)),
          q = io(prog(k, out ?? 1e9, 0.6)),
          m = move ? io(prog(k, move[2], move[3] || 1.5)) : 0,
          s = sway ? Math.sin(k * 1.7 + x) * sway : 0,
          d = way * (1 - p + q);
        e.style.visibility = k >= t && q < 1 ? 'visible' : 'hidden';
        e.style.transform = `translate(${(far[0] * d + (move ? (move[0] - x) * m : 0)).toFixed(1)}px,${(far[1] * d + (move ? (move[1] - y) * m : 0)).toFixed(1)}px) rotate(${(a0 + (1 - p) * 14 + s).toFixed(2)}deg)${far[0] || far[1] ? '' : ` scale(${(p * (1 - q)).toFixed(3)})`}`;
      });
      return e;
    };
    return {
      // One piece with its middle at x, y. shape, or path 'M...' in a 100x100 box. move: [x, y, when, seconds]
      cut(
        c,
        {
          shape,
          path,
          x = 960,
          y = 540,
          size = 300,
          w,
          h,
          color = 'var(--red)',
          t = 0.2,
          out,
          from = 'bottom',
          turn,
          sway,
          move,
        },
      ) {
        const d = path ? [[path, null]] : SHAPES[shape];
        if (!d) throw Error(`There is no paper shape "${shape}". Shapes: ${Object.keys(SHAPES).join(', ')}, or path.`);
        const W = w || size,
          H = h || size;
        return settle(
          c,
          c.add(
            `<svg width="${W}" height="${H}" viewBox="0 0 100 100" preserveAspectRatio="none" style="display:block;overflow:visible">${d.map(([q, f]) => `<path d="${q}" fill="${f || color}"/>`).join('')}</svg>`,
            `left:${x - W / 2}px;top:${y - H / 2}px;width:${W}px;height:${H}px`,
            'paper',
          ),
          { x, y, t, out, from, turn, sway, move },
        );
      },
      // The ground: layers of paper hills, the last one in front
      hills(c, { y = 760, colors = ['#9dbf9a', '#6fa077', '#4c8258'], gap = 95, t = 0.1, wave = 46 }) {
        return colors.map((k, i) => {
          const r = seeded(k + i),
            top = y + i * gap;
          let d = `M-80 ${wave * 2}`;
          for (let x = -80; x < 2000; x += 260)
            d += `Q${x + 130} ${(wave * (r() * 2 - 0.6)).toFixed(0)} ${x + 260} ${(wave * (1 + r())).toFixed(0)}`;
          return settle(
            c,
            c.add(
              `<svg width="1920" height="620" style="display:block;overflow:visible"><path d="${d}V620H-80Z" fill="${k}"/></svg>`,
              `left:0;top:${top}px`,
              'paper',
            ),
            { x: 960, y: top, t: t + i * 0.2, from: 'bottom', turn: 0 },
          );
        });
      },
      // Words on a strip of paper with cut edges. x, y = its middle
      strip(
        c,
        {
          text,
          x = 960,
          y = 170,
          size = 84,
          color = 'var(--panel)',
          ink = 'var(--ink)',
          t = 0.2,
          out,
          from = 'top',
          turn,
        },
      ) {
        const e = c.add(
          `<div class="strip2" style="background:${color};color:${ink};font-size:${size}px">${esc(text)}</div>`,
          'left:0;top:0',
          'paper',
        );
        e.style.left = x - e.offsetWidth / 2 + 'px';
        e.style.top = y - e.offsetHeight / 2 + 'px';
        return settle(c, e, { x, y, t, out, from, turn });
      },
    };
  })(),
);
