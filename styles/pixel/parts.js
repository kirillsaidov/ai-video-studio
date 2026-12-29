// Like an old video game. One picture point is 8x8. P.sky and P.ground make the place, P.sprite the figures, P.say a speech box, P.meter a bar, P.word large letters.
Object.assign(
  P,
  (() => {
    const U = 8,
      COLORS = {
        k: '#12112a',
        w: '#f7f3e3',
        r: '#e0483e',
        o: '#f28a3c',
        y: '#ffd447',
        g: '#4fb457',
        d: '#2c7a45',
        b: '#3f8fd2',
        c: '#8fdcf2',
        p: '#9a6bd0',
        n: '#8a5a3a',
        s: '#f2bd91',
        e: '#8d8aa8',
        q: '#5a577d',
      };
    // One letter = one picture point; a dot is empty
    const ART = {
      hero: [
        '...pp.pp...',
        '..ppppppp..',
        '.ppppppppp.',
        '.ppsssssp..',
        '..skssks...',
        '..sssssss..',
        '...sssss...',
        '..yyyyyy...',
        '.gyyyyyyg..',
        '.sggggggs..',
        '..gggggg...',
        '..qq..qq...',
        '..qq..qq...',
        '..kkk.kkk..',
      ],
      hero2: [
        '...pp.pp...',
        '..ppppppp..',
        '.ppppppppp.',
        '.ppsssssp..',
        '..skssks...',
        '..sssssss..',
        '...sssss...',
        '.yyyyyyy...',
        '.gyyyyyygs.',
        '..gggggg...',
        '..gggggg...',
        '.qqq.qqq...',
        'kqq....qqk.',
        'k.......kk.',
      ],
      ghost: [
        '...wwwww...',
        '..wwwwwww..',
        '.wwwwwwwww.',
        '.wkkwwwkkw.',
        '.wkkwwwkkw.',
        '.wwwwwwwww.',
        '.wwwwkwwww.',
        '.wwwwwwwww.',
        '.wwwwwwwww.',
        '.ww.www.ww.',
      ],
      robot: [
        '.....r.....',
        '.....e.....',
        '..eeeeeee..',
        '..ekkkkke..',
        '..ekcckce..',
        '..ekkkkke..',
        '..eeeeeee..',
        '.qeeeyeeeq.',
        '.qeeeeeeeq.',
        '.q.eeeee.q.',
        '...qq.qq...',
        '..eee.eee..',
      ],
      computer: [
        'eeeeeeeeeee',
        'ekkkkkkkkke',
        'ekggkkkkkke',
        'ekkkggkkkke',
        'ekggkkkkkke',
        'ekkkkkkkkke',
        'eeeeeeeeeee',
        '...qqqqq...',
        '.wwwwwwwww.',
        '.eeeeeeeee.',
      ],
      chest: [
        '.nnnnnnnnn.',
        'nnnnnnnnnnn',
        'nooooooooon',
        'nnnnnnnnnnn',
        'yyyykkkyyyy',
        'nnnnkykonnn',
        'noooykkooon',
        'nooooooooon',
        'nnnnnnnnnnn',
      ],
      key: ['.yyy.......', 'yy.yy......', 'y...yyyyyyy', 'yy.yy..y.y.', '.yyy...y.y.'],
      coin: ['..yyyy..', '.yyyyyy.', 'yywwooyy', 'yywyyoyy', 'yywyyoyy', 'yywoooyy', '.yyyyyy.', '..yyyy..'],
      heart: ['.rr...rr.', 'rwrr.rrrr', 'rrrrrrrrr', 'rrrrrrrrr', '.rrrrrrr.', '..rrrrr..', '...rrr...', '....r....'],
      star: [
        '....y....',
        '....y....',
        '...yyy...',
        'yyyyyyyyy',
        '.yyyyyyy.',
        '..yyyyy..',
        '..yyyyy..',
        '.yyy.yyy.',
        '.y.....y.',
      ],
      flag: [
        'e.........',
        'eggggg....',
        'eggggggggg',
        'eggggggggg',
        'eggggggg..',
        'egg.......',
        'e.........',
        'e.........',
        'e.........',
        'e.........',
        'e.........',
      ],
      tree: [
        '....ggg....',
        '..ggggggg..',
        '.gggdggggg.',
        'ggggggggdgg',
        'gdggggggggg',
        '.gggggdggg.',
        '..ggggggg..',
        '....nnn....',
        '....nnn....',
        '....nnn....',
      ],
      cloud: ['....www......', '..wwwwwww....', '.wwwwwwwwww..', 'wwwwwwwwwwwww', '.ccccccccccc.'],
      door: [
        'nnnnnnnn',
        'nooooooon'.slice(0, 8),
        'nokkkkon',
        'nokkkkon',
        'noooooon',
        'noooooyn',
        'noooooon',
        'noooooon',
        'noooooon',
        'nnnnnnnn',
      ],
      bug: [
        '.k.....k.',
        '..k...k..',
        '..ddddd..',
        '.dkdddkd.',
        'kdddddddk',
        '.dgdgdgd.',
        'kdddddddk',
        '.dgdgdgd.',
        'k.ddddd.k',
      ],
    };
    const draw = rows => {
      const w = Math.max(...rows.map(r => r.length));
      let h = '';
      rows.forEach((r, y) => {
        for (let x = 0; x < r.length;) {
          let k = 1;
          while (r[x + k] === r[x]) k++;
          if (r[x] !== '.') h += `<rect x="${x}" y="${y}" width="${k}" height="1" fill="${COLORS[r[x]] || '#f0f'}"/>`;
          x += k;
        }
      });
      return [h, w, rows.length];
    };
    const snap = (v, k = U) => Math.round(v / k) * k;
    // Letters as real picture points
    const letters = (text, color, px) => {
      const cv = document.createElement('canvas'),
        g = cv.getContext('2d', { willReadFrequently: true }),
        rows = String(text).split('\n'),
        F = 12;
      g.font = `700 ${F}px JB`;
      cv.width = Math.ceil(Math.max(...rows.map(r => g.measureText(r).width))) + 2;
      cv.height = rows.length * (F + 3) + 1;
      g.font = `700 ${F}px JB`;
      g.textBaseline = 'top';
      g.fillStyle = color;
      rows.forEach((r, i) => g.fillText(r, 1, i * (F + 3) + 2));
      const d = g.getImageData(0, 0, cv.width, cv.height);
      for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 105 ? 255 : 0;
      g.putImageData(d, 0, 0);
      cv.style.width = cv.width * px + 'px';
      cv.style.height = cv.height * px + 'px';
      return cv;
    };
    const hex = v =>
      v.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue(v.slice(4, -1)).trim() : v;
    const on = (c, e, t, out) => c.on(n => (e.style.visibility = n >= t && n < (out ?? 1e9) ? 'visible' : 'hidden'));
    return {
      // The place: day, night or cave. Stars and clouds move slowly
      sky(c, { kind = 'day' } = {}) {
        const l = {
          day: ['#4aa3df', '#6cbcec', '#93d3f4', '#bfe7f8'],
          night: ['#12112a', '#1d1b3a', '#2a2759', '#3b3870'],
          cave: ['#1a1420', '#231b2b', '#2c2336', '#352b41'],
        }[kind];
        if (!l) throw Error('P.sky knows day, night and cave.');
        c.add(
          '',
          `left:0;top:0;width:1920px;height:1080px;background:linear-gradient(${l.map((k, i) => `${k} ${i * 25}% ${i * 25 + 25}%`).join(',')})`,
        );
        for (let i = 0; i < (kind === 'night' ? 40 : 0); i++)
          c.add(
            '',
            `left:${snap((i * 997) % 1920)}px;top:${snap((i * 463) % 640)}px;width:8px;height:8px;background:${i % 5 ? '#b5b0d8' : '#ffd447'}`,
          );
        if (kind === 'day')
          [
            [160, 120],
            [620, 330],
            [1500, 90],
          ].forEach(([x, y], i) => {
            const e = this.sprite(c, { name: 'cloud', x, y: y + 80, size: 260 - i * 30, t: 0 });
            c.on(n => (e.style.marginLeft = snap(n * (8 + i * 3)) + 'px'));
          });
      },
      ground(c, { y = 840, top = '#4fb457', earth = '#8a5a3a', dark = '#6f452b' } = {}) {
        let h = `<rect width="240" height="4" fill="${top}"/><rect y="4" width="240" height="40" fill="${earth}"/>`;
        for (let i = 0; i < 60; i++)
          h += `<rect x="${(i * 37) % 240}" y="${8 + ((i * 11) % 24)}" width="${2 + (i % 3)}" height="1" fill="${dark}"/><rect x="${(i * 23) % 240}" y="4" width="1" height="${1 + (i % 2)}" fill="${top}"/>`;
        return c.add(
          `<svg width="1920" height="352" viewBox="0 0 240 44">${h}</svg>`,
          `left:0;top:${snap(y)}px`,
          'pix',
        );
      },
      // name, or art: rows of letters. x = its middle, y = where it stands. walk: [x, when, seconds]; jump: [times]
      sprite(c, { name, art, x = 960, y = 840, size = 240, t = 0.2, out, walk, jump = [], left }) {
        const rows = art || ART[name];
        if (!rows)
          throw Error(
            `There is no figure "${name}". Figures: ${Object.keys(ART)
              .filter(k => k !== 'hero2')
              .join(', ')}, or art.`,
          );
        const [h, w, H] = draw(rows),
          px = Math.max(4, snap(size / Math.max(w, H), 4)),
          two = name === 'hero' && draw(ART.hero2)[0],
          e = c.add(
            `<svg width="${w * px}" height="${H * px}" viewBox="0 0 ${w} ${H}"><g>${h}</g>${two ? `<g>${two}</g>` : ''}</svg>`,
            `left:${snap(x - (w * px) / 2)}px;top:${snap(y - H * px)}px`,
            'pix',
          ),
          [a, b] = e.querySelectorAll('g');
        c.on(n => {
          const f = Math.floor(n * 15) / 15,
            p = walk ? prog(f, walk[1], walk[2] || 2) : 0,
            going = p > 0 && p < 1,
            up = jump.reduce((s, j) => Math.max(s, Math.sin(prog(f, j, 0.6) * Math.PI) * 130), 0),
            back = walk ? walk[0] < x && p > 0 : left;
          e.style.visibility = n >= t && n < (out ?? 1e9) ? 'visible' : 'hidden';
          e.style.transform = `translate(${snap(walk ? (walk[0] - x) * p : 0)}px,${-snap(up)}px)${back ? ' scaleX(-1)' : ''}`;
          if (b) {
            const step = up > 5 || (going && Math.floor(f * 8) % 2);
            a.style.display = step ? 'none' : '';
            b.style.display = step ? '' : 'none';
          }
        });
        return e;
      },
      // Large letters made of picture points, x = the middle
      word(
        c,
        { text, x = 960, y = 120, size = 8, color = 'var(--gold)', shade = 'var(--panel)', t = 0.2, out, blink },
      ) {
        const e = c.add('', 'left:0;top:0', 'pix'),
          a = letters(text, hex(shade), size),
          b = letters(text, hex(color), size);
        a.style.cssText += `;position:absolute;left:${size}px;top:${size}px`;
        b.style.position = 'relative';
        e.append(a, b);
        e.style.left = snap(x - e.offsetWidth / 2) + 'px';
        e.style.top = y + 'px';
        e.setAttribute('aria-label', text);
        c.on(
          n =>
            (e.style.visibility =
              n >= t && n < (out ?? 1e9) && !(blink && Math.floor(n * 2) % 2) ? 'visible' : 'hidden'),
        );
        return e;
      },
      // A box at the bottom in which someone speaks; the letters come one by one
      say(c, { text, who, t = 0.2, out, cps = 30, x = 200, y = 90, w = 1520, size = 44 }) {
        const e = c.add(
            `${who ? `<b style="color:var(--gold)">${esc(who)}</b><br>` : ''}<span></span>`,
            `left:${x}px;top:${y}px;width:${w}px;min-height:${size * 1.5 * (who ? 3 : 2) + 60}px;padding:26px 40px;font-size:${size}px;line-height:1.5`,
            'panel',
          ),
          s = e.querySelector('span');
        on(c, e, t, out);
        c.on(n => {
          const h = text.slice(0, Math.max(0, Math.floor((n - t) * cps)));
          if (s.textContent !== h) s.textContent = h;
        });
        return e;
      },
      // A bar that fills in steps. from and to between 0 and 1
      meter(c, { label, x = 200, y = 300, from = 0, to = 1, at, seconds = 1.5, color = 'var(--green)', t = 0.2, out }) {
        const e = c.add(
            `<div style="font-size:40px;font-weight:700;margin-bottom:12px">${esc(label)}</div><div style="width:640px;height:56px;padding:8px;border:8px solid var(--ink);background:var(--panel)"><i style="display:block;height:100%;background:${color}"></i></div>`,
            `left:${x}px;top:${y}px`,
          ),
          i = e.querySelector('i');
        on(c, e, t, out);
        c.on(n => (i.style.width = Math.round(mix(from, to, prog(n, at ?? t, seconds)) * 16) * 6.25 + '%'));
        return e;
      },
    };
  })(),
);
