// Blocks seen from above at an angle. Everything stands on squares: x runs to the lower right, y to the lower left, z up. The middle of the picture is x 0, y 0.
Object.assign(
  P,
  (() => {
    const A = 96, // half a square is A wide and A/2 high
      Z = 84;
    const NAMES = {
      red: '#d9485f',
      blue: '#4568dc',
      gold: '#f0a92e',
      green: '#2f9e79',
      violet: '#8257c9',
      white: '#f7f8fd',
      gray: '#98a1bf',
      dark: '#39406a',
    };
    const rgb = k => {
        const h = NAMES[k] || k;
        if (!/^#[0-9a-f]{6}$/i.test(h))
          throw Error(`"${k}" is not a color here. Use ${Object.keys(NAMES).join(', ')}, or #rrggbb.`);
        return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      },
      shade = (k, f) => `rgb(${rgb(k).map(v => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))})`;
    const world = c => {
      if (!c._iso) {
        const e = c.add(
          '<svg width="1920" height="1080" style="display:block;overflow:visible"><g></g></svg>',
          'left:0;top:0;pointer-events:none',
        );
        c._iso = { g: e.querySelector('g'), at: [960, 560], list: [] };
      }
      return c._iso;
    };
    const point = (c, x, y, z = 0) => {
      const [X, Y] = world(c).at;
      return [X + (x - y) * A, Y + ((x + y) * A) / 2 - z * Z];
    };
    // Things nearer to the eye are drawn later
    const put = (c, html, depth) => {
      const w = world(c),
        g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = html;
      g.depth = depth;
      const next = w.list.filter(q => q.depth > depth).sort((a, b) => a.depth - b.depth)[0];
      w.g.insertBefore(g, next || null);
      w.list.push(g);
      return g;
    };
    const flat = l => l.map(p => p.map(v => v.toFixed(1)).join()).join(' ');
    const drop = (c, g, t, out, fall = 260) =>
      c.on(n => {
        const p = prog(n, t, 0.6),
          b = p < 1 ? 1 - Math.pow(1 - p, 3) * Math.cos(p * 5) : 1,
          q = ease(prog(n, out ?? 1e9, 0.4));
        g.style.visibility = n >= t && q < 1 ? 'visible' : 'hidden';
        g.style.opacity = (clamp(p * 3) * (1 - q)).toFixed(3);
        g.setAttribute('transform', `translate(0 ${(-(1 - b) * fall - q * 80).toFixed(1)})`);
      });
    const label = (c, text, x, y, size, color, t, out) => {
      const e = c.add(esc(text), `left:0;top:0;font-size:${size}px;color:${color};z-index:20`, 'isolabel');
      e.style.left = x - e.offsetWidth / 2 + 'px';
      e.style.top = y - e.offsetHeight + 'px';
      return c.show(e, t, { out, dy: 14 });
    };
    const faces = (c, x, y, z, w, d, h) => {
      const q = (i, j, k) => point(c, x + i * w, y + j * d, z + k * h);
      return {
        top: [q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)],
        left: [q(0, 1, 1), q(1, 1, 1), q(1, 1, 0), q(0, 1, 0)],
        right: [q(1, 0, 1), q(1, 1, 1), q(1, 1, 0), q(1, 0, 0)],
      };
    };
    return {
      // Where a place of the squares is in the picture: for other parts beside a block
      spot: (c, x, y, z) => point(c, x, y, z),
      // The ground: w by d squares with its corner at x, y
      floor(c, { x = -4, y = -4, w = 8, d = 8, color = '#dfe5f4', t = 0 }) {
        const f = faces(c, x, y, -0.25, w, d, 0.25);
        let lines = '';
        for (let i = 1; i < w; i++)
          lines += `<polyline points="${flat([point(c, x + i, y), point(c, x + i, y + d)])}"/>`;
        for (let i = 1; i < d; i++)
          lines += `<polyline points="${flat([point(c, x, y + i), point(c, x + w, y + i)])}"/>`;
        const g = put(
          c,
          `<polygon points="${flat(f.left)}" fill="${shade(color, 0.84)}"/><polygon points="${flat(f.right)}" fill="${shade(color, 0.74)}"/><polygon points="${flat(f.top)}" fill="${shade(color, 1)}"/><g stroke="${shade(color, 0.93)}" stroke-width="2" fill="none">${lines}</g>`,
          -1e6,
        );
        drop(c, g, t, undefined, -120);
        return g;
      },
      // A block with its corner at x, y. kind: plain, server (lamps), house (roof), screen, disk. grow: [height, when, seconds]
      block(
        c,
        {
          x = 0,
          y = 0,
          z = 0,
          w = 1,
          d = 1,
          h = 1,
          color = 'blue',
          kind = 'plain',
          label: text,
          size = 32,
          t = 0.2,
          out,
          grow,
        },
      ) {
        const g = put(c, '', (x + y + (w + d) / 2) * 100 + z * 10),
          make = H => {
            const f = faces(c, x, y, z, w, d, H),
              on = (face, u, v) =>
                face[0].map((_, i) => face[3][i] + (face[2][i] - face[3][i]) * u + (face[0][i] - face[3][i]) * v),
              quad = (face, a, b, a2, b2, k) =>
                `<polygon points="${flat([on(face, a, b2), on(face, a2, b2), on(face, a2, b), on(face, a, b)])}" fill="${k}"/>`,
              foot = [
                point(c, x, y + d, z),
                point(c, x + w, y + d, z),
                point(c, x + w + 0.34, y + d + 0.1, z),
                point(c, x + w + 0.34, y + 0.4, z),
                point(c, x + w, y, z),
              ];
            let s = `<polygon points="${flat(foot)}" fill="#232946" opacity=".13"/>`;
            if (kind === 'disk') {
              const [cx, cy] = point(c, x + w / 2, y + d / 2, z),
                rx = A * w * 0.92,
                ry = rx / 2;
              s = `<ellipse cx="${cx + 18}" cy="${cy + 10}" rx="${rx}" ry="${ry}" fill="#232946" opacity=".13"/>`;
              for (let i = 0; i < 3; i++) {
                const b = cy - (H * Z * i) / 3,
                  e = b - (H * Z) / 3 + 7;
                s += `<path d="M${cx - rx} ${e}V${b}A${rx} ${ry} 0 0 0 ${cx + rx} ${b}V${e}Z" fill="${shade(color, 0.76)}"/><ellipse cx="${cx}" cy="${e}" rx="${rx}" ry="${ry}" fill="${shade(color, 1.18)}"/>`;
              }
              return s;
            }
            s += `<polygon points="${flat(f.left)}" fill="${shade(color, 0.86)}"/><polygon points="${flat(f.right)}" fill="${shade(color, 0.66)}"/><polygon points="${flat(f.top)}" fill="${shade(color, 1.22)}"/>`;
            if (kind === 'server') {
              const n = Math.max(2, Math.round(H * 2));
              for (let i = 0; i < n; i++) {
                const a = (i + 0.24) / n,
                  b = (i + 0.76) / n;
                s +=
                  quad(f.left, 0.1, a, 0.9, b, shade(color, 0.55)) +
                  quad(f.left, 0.72, (i + 0.4) / n, 0.8, (i + 0.6) / n, i % 2 ? '#ffd35c' : '#7ff0b2');
              }
            }
            if (kind === 'screen')
              s +=
                quad(f.left, 0.08, 0.12, 0.92, 0.9, '#1d2342') +
                quad(f.left, 0.16, 0.62, 0.6, 0.7, '#7fd0ff') +
                quad(f.left, 0.16, 0.44, 0.78, 0.52, '#c4cdf2') +
                quad(f.left, 0.16, 0.26, 0.5, 0.34, '#c4cdf2');
            if (kind === 'house') {
              const a = point(c, x + w / 2, y, z + H + 0.6),
                b = point(c, x + w / 2, y + d, z + H + 0.6),
                r = 'red';
              s +=
                `<polygon points="${flat([a, b, f.top[3], f.top[0]])}" fill="${shade(r, 1.15)}"/><polygon points="${flat([a, b, f.top[2], f.top[1]])}" fill="${shade(r, 0.72)}"/><polygon points="${flat([b, f.top[3], f.top[2]])}" fill="${shade(color, 0.86)}"/>` +
                quad(f.left, 0.38, 0, 0.62, 0.6, shade('dark', 1)) +
                quad(f.right, 0.2, 0.35, 0.42, 0.72, '#ffe08a') +
                quad(f.right, 0.58, 0.35, 0.8, 0.72, '#ffe08a');
            }
            return s;
          };
        g.innerHTML = make(h);
        if (grow) {
          let was = h;
          c.on(n => {
            const H = Math.round(mix(h, grow[0], io(prog(n, grow[1], grow[2] || 1))) * 100) / 100;
            if (H !== was) g.innerHTML = make((was = H));
          });
        }
        drop(c, g, t, out);
        if (text) {
          const [X, Y] = point(c, x + w / 2, y + d / 2, z + Math.max(h, grow?.[0] || 0) + (kind === 'house' ? 0.6 : 0));
          label(c, text, X, Y - A * 0.3 * Math.max(w, d) - 12, size, 'var(--ink)', t + 0.4, out);
        }
        return g;
      },
      // A way on the ground through points [x,y]
      way(c, { points, color = 'gray', width = 16, dashed, t = 0.2, seconds, out }) {
        const l = points.map(p => point(c, p[0], p[1])),
          d = 'M' + l.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'),
          g = put(
            c,
            `<path d="${d}" fill="none" stroke="${shade(color, 1)}" stroke-width="${width}" stroke-linejoin="round" ${dashed ? '' : 'stroke-linecap="round"'}/>`,
            -1e5,
          ),
          p = g.firstChild,
          len = p.getTotalLength(),
          dur = seconds ?? Math.min(1.6, len / 800);
        c.on(n => {
          const k = io(prog(n, t, dur));
          g.style.visibility = n >= t ? 'visible' : 'hidden';
          g.style.opacity = (1 - ease(prog(n, out ?? 1e9, 0.4))).toFixed(3);
          if (dashed) {
            let s = [];
            for (let q = 0; q < len * k; q += 42) s.push(Math.min(24, len * k - q).toFixed(1), 18);
            p.style.strokeDasharray = (s.length ? s.join(' ') : '0 1') + ` 0 ${len + 100}`;
          } else p.style.strokeDasharray = `${(len * k).toFixed(1)} ${len + 100}`;
        });
        return g;
      },
      // A small block that travels along points [x,y] from t to until, again every `every` seconds
      parcel(c, { points, color = 'gold', t = 0.2, seconds = 1.4, until, every, size = 0.32 }) {
        const L = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1])),
          all = L.reduce((a, b) => a + b, 0),
          g = put(c, '', 0),
          place = k => {
            let r = k * all,
              i = 0;
            while (i < L.length - 1 && r > L[i]) r -= L[i++];
            return [0, 1].map(j => mix(points[i][j], points[i + 1][j], clamp(r / L[i])));
          },
          [bx, by] = points[0],
          f = faces(c, bx - size / 2, by - size / 2, 0.1, size, size, size);
        g.innerHTML = `<polygon points="${flat(f.left)}" fill="${shade(color, 0.86)}"/><polygon points="${flat(f.right)}" fill="${shade(color, 0.66)}"/><polygon points="${flat(f.top)}" fill="${shade(color, 1.22)}"/>`;
        // It lies above everything, so nothing drawn later is put in before it
        c._iso.list.splice(c._iso.list.indexOf(g), 1);
        c._iso.g.append(g);
        c.on(n => {
          const e = every ? (n - t) % every : n - t,
            start = n - e,
            live = n >= t && e >= 0 && e <= seconds && start <= (until ?? (every ? 1e9 : t));
          g.style.visibility = live ? 'visible' : 'hidden';
          if (!live) return;
          const [x, y] = place(io(e / seconds)),
            a = point(c, x, y),
            b = point(c, bx, by);
          g.setAttribute('transform', `translate(${(a[0] - b[0]).toFixed(1)} ${(a[1] - b[1]).toFixed(1)})`);
        });
        return g;
      },
    };
  })(),
);
