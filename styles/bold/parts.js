// Words as the picture. P.flood changes the color of the ground, P.words shows large words that arrive with the voice, P.run a band of moving words, P.number a huge number.
Object.assign(
  P,
  (() => {
    const back = x => {
      x = clamp(x) - 1;
      return 1 + 2.4 * x * x * x + 1.4 * x * x;
    };
    return {
      // A new ground: from left, right, top, bottom, or circle (from the middle, or x, y)
      flood(c, { color, t = 0, seconds = 0.5, from = 'left', x = 960, y = 540 }) {
        const e = c.add('', `left:0;top:0;width:1920px;height:1080px;background:${color}`);
        c.on(n => {
          const p = io(prog(n, t, seconds)),
            q = (100 - p * 100).toFixed(2) + '%';
          e.style.visibility = n >= t ? 'visible' : 'hidden';
          e.style.clipPath =
            from === 'circle'
              ? `circle(${(p * 2300).toFixed(0)}px at ${x}px ${y}px)`
              : `inset(${from === 'bottom' ? q : 0} ${from === 'left' ? q : 0} ${from === 'top' ? q : 0} ${from === 'right' ? q : 0})`;
        });
        return e;
      },
      // One line of large words. size is the height of the letters; fit makes the line this wide instead. outline: the color of the ground, for letters that are only a line. how: slam, rise, slide, type
      words(
        c,
        {
          text,
          x = 100,
          y = 100,
          size = 260,
          fit,
          color = 'var(--ink)',
          align = 'left',
          how = 'slam',
          t = 0.2,
          step = 0.09,
          out,
          turn = 0,
          outline,
        },
      ) {
        const parts = how === 'type' ? [...text] : text.split(/(?<= )/),
          e = c.add(
            parts.map(w => `<i>${esc(w)}</i>`).join(''),
            `left:0;top:${y}px;font-size:${size}px;${outline ? `color:${outline};-webkit-text-stroke:${Math.max(8, size / 24)}px ${color};paint-order:stroke fill;letter-spacing:0` : `color:${color}`};transform-origin:0 50%`,
            'kw',
          );
        if (fit) e.style.fontSize = Math.floor((size * fit) / e.offsetWidth) + 'px';
        const w = e.offsetWidth;
        e.style.left = (align === 'center' ? x - w / 2 : align === 'right' ? x - w : x) + 'px';
        if (turn) e.style.rotate = turn + 'deg';
        const l = [...e.children];
        c.on(n => {
          const q = io(prog(n, out ?? 1e9, 0.3));
          e.style.visibility = n >= t && q < 1 ? 'visible' : 'hidden';
          e.style.transform = `translateY(${(-q * 160).toFixed(1)}px)`;
          e.style.opacity = (1 - q).toFixed(3);
          e.toggleAttribute('data-moves', n < t + l.length * step + 0.4 || q > 0);
          l.forEach((i, k) => {
            const p = prog(n, t + k * (how === 'type' ? 0.045 : step), how === 'type' ? 0.01 : 0.36),
              b = back(p);
            i.style.opacity = p > 0 ? (how === 'rise' ? 1 : clamp(p * 4).toFixed(2)) : 0;
            i.style.transform =
              how === 'slam'
                ? `scale(${(1.9 - 0.9 * b).toFixed(3)})`
                : how === 'rise'
                  ? `translateY(${((1 - b) * 110).toFixed(1)}%)`
                  : how === 'slide'
                    ? `translateX(${((1 - b) * 340).toFixed(1)}px)`
                    : '';
            i.style.clipPath = how === 'rise' ? `inset(-10% -10% ${((1 - clamp(b)) * 145 - 30).toFixed(1)}% -10%)` : '';
          });
        });
        return e;
      },
      // A band across the picture in which words run; speed in points a second, negative to the right
      run(
        c,
        { text, y = 820, h = 170, color = 'var(--gold)', bg = 'var(--ink)', speed = 260, turn = -3, t = 0.2, out },
      ) {
        const e = c.add(
            `<div class="kw" style="font-size:${h * 0.66}px;line-height:${h}px;color:${color}"></div>`,
            `left:-100px;top:${y}px;width:2120px;height:${h}px;background:${bg};overflow:hidden;rotate:${turn}deg`,
          ),
          d = e.firstChild;
        e.dataset.moves = '';
        d.textContent = text + '  ';
        d.style.whiteSpace = 'pre';
        const w = d.getBoundingClientRect().width && d.scrollWidth;
        d.style.width = 'max-content';
        const one = Math.max(200, d.offsetWidth || w);
        d.textContent = (text + '  ').repeat(Math.ceil(2200 / one) + 2);
        c.on(n => {
          const p = io(prog(n, t, 0.5)),
            q = io(prog(n, out ?? 1e9, 0.4));
          e.style.visibility = n >= t && q < 1 ? 'visible' : 'hidden';
          e.style.transform = `translateX(${((1 - p) * -2200 + q * 2200).toFixed(0)}px)`;
          const m = (((n * speed) % one) + one) % one;
          d.style.transform = `translateX(${(-m).toFixed(1)}px)`;
        });
        return e;
      },
      // A number that counts and fills the picture
      number(
        c,
        {
          from = 0,
          to,
          before = '',
          after = '',
          x = 960,
          y = 250,
          size = 560,
          color = 'var(--ink)',
          t = 0.2,
          seconds = 1,
          digits = 0,
          out,
        },
      ) {
        const f = v =>
            before +
            v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) +
            after,
          e = c.add(
            esc(f(to)),
            `left:0;top:${y}px;font-size:${size}px;color:${color};font-variant-numeric:tabular-nums;text-align:center`,
            'kw',
          ),
          w = e.offsetWidth;
        e.style.left = x - w / 2 + 'px';
        e.style.width = w + 'px';
        c.on(n => {
          const p = ease(prog(n, t, seconds)),
            s = f(mix(from, to, p)),
            q = io(prog(n, out ?? 1e9, 0.3));
          if (e.textContent !== s) e.textContent = s;
          e.style.visibility = n >= t && q < 1 ? 'visible' : 'hidden';
          e.style.opacity = (1 - q).toFixed(3);
          e.style.transform = `scale(${(0.7 + 0.3 * back(prog(n, t, 0.4))).toFixed(3)})`;
        });
        return e;
      },
    };
  })(),
);
