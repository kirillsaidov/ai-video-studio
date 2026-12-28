// People and things for the styles "stickman" and "characters". A style loads this file and sets window.FIGURES='stick' or 'flat'.
// Positions are in the 1920x1080 picture: x = the middle, y = the ground under the feet.
Object.assign(
  P,
  (() => {
    const flat = () => window.FIGURES === 'flat',
      rad = a => (a * Math.PI) / 180,
      go = (p, a, l) => [p[0] + Math.sin(rad(a)) * l, p[1] + Math.cos(rad(a)) * l],
      f = n => n.toFixed(2);
    // Angles: 0 = straight down, plus = forward. arm: [shoulder, elbow], leg: [hip, knee]. b = back limb, f = front limb
    const POSES = {
      stand: () => ({ lean: 0, head: 0, ab: [-9, 8], af: [10, 8], lb: [-6, 0], lf: [7, 0] }),
      walk: t => {
        const s = Math.sin(t * Math.PI * 2),
          c = Math.cos(t * Math.PI * 2);
        return {
          lean: 4,
          head: 0,
          ab: [s * 28, 16],
          af: [-s * 28, 16],
          lb: [-s * 26, c > 0 ? c * 38 : 0],
          lf: [s * 26, c < 0 ? -c * 38 : 0],
        };
      },
      run: t => {
        const s = Math.sin(t * Math.PI * 2),
          c = Math.cos(t * Math.PI * 2);
        return {
          lean: 15,
          head: -6,
          ab: [s * 50, 85],
          af: [-s * 50, 85],
          lb: [-s * 46, c > 0 ? 20 + c * 70 : 18],
          lf: [s * 46, c < 0 ? 20 - c * 70 : 18],
        };
      },
      wave: t => ({ ...POSES.stand(), af: [118, 34 + Math.sin(t * 9) * 22], head: 3 }),
      point: () => ({ ...POSES.stand(), af: [92, 0], lean: 3 }),
      up: () => ({ ...POSES.stand(), af: [134, 8], head: -8 }),
      think: () => ({ ...POSES.stand(), lean: 3, head: 7, af: [28, 128], ab: [34, 72] }),
      shrug: t => ({ ...POSES.stand(), ab: [-38, -72], af: [38, 72], head: 6 }),
      explain: t => ({
        ...POSES.stand(),
        lean: 2,
        af: [42 + Math.sin(t * 2.6) * 9, 52 + Math.sin(t * 3.7) * 16],
        ab: [26 + Math.sin(t * 2.1 + 1) * 7, 58 + Math.sin(t * 3.1 + 2) * 13],
        head: Math.sin(t * 1.7) * 3,
      }),
      cheer: t => ({
        lean: 0,
        head: -6,
        ab: [-126, -16],
        af: [126, 16],
        lb: [-14, 0],
        lf: [14, 0],
        jump: Math.abs(Math.sin(t * 5)) * 9,
      }),
      hold: () => ({ ...POSES.stand(), af: [52, 36], ab: [44, 42] }),
      push: () => ({ lean: 20, head: -8, af: [80, 6], ab: [72, 8], lb: [-34, 6], lf: [22, 34] }),
      sad: () => ({ lean: 11, head: 26, ab: [4, 4], af: [8, 4], lb: [-4, 2], lf: [6, 8] }),
      sit: () => ({ lean: 0, head: 0, ab: [20, 46], af: [26, 50], lb: [84, 84], lf: [90, 90] }),
      type: t => ({
        lean: 5,
        head: 6,
        ab: [36, 52 + Math.sin(t * 19) * 4],
        af: [40, 50 + Math.sin(t * 17 + 1) * 4],
        lb: [84, 84],
        lf: [90, 90],
      }),
    };
    const lerp = (a, b, p) => {
      const o = {};
      for (const k of ['lean', 'head', 'jump']) o[k] = mix(a[k] || 0, b[k] || 0, p);
      for (const k of ['ab', 'af', 'lb', 'lf']) o[k] = [0, 1].map(i => mix(a[k][i], b[k][i], p));
      return o;
    };
    const line = (pts, c, w) =>
      `<polyline points="${pts.map(p => p.map(f).join()).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    function face(kind, x, y, r, talk, ink, skin) {
      const k = r / 13,
        ex = [x + k * 1.5, x + k * 8],
        ey = y - k * 1.5,
        m = x + k * 5,
        my = y + k * 5.5,
        L = (d, w = 1.7) =>
          `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${f(w * k)}" stroke-linecap="round"/>`,
        dot = (rr = 1.6) => ex.map(e => `<circle cx="${f(e)}" cy="${f(ey)}" r="${f(rr * k)}" fill="${ink}"/>`).join('');
      const brow = (a, b) =>
          L(`M${f(ex[0] - 2.6 * k)} ${f(ey - (4 + a) * k)}l${f(5 * k)} ${f((a - b) * k)}`, 1.4) +
          L(`M${f(ex[1] - 2.4 * k)} ${f(ey - (4 + b) * k)}l${f(5 * k)} ${f((b - a) * k)}`, 1.4),
        curve = (h, w = 3.6) => L(`M${f(m - w * k)} ${f(my)}q${f(w * k)} ${f(h * k)} ${f(2 * w * k)} 0`);
      const mouth =
        {
          happy: curve(4.4),
          neutral: curve(0, 2.8),
          sad: curve(-3.6),
          angry: curve(-2.4),
          thinking: L(`M${f(m - 2 * k)} ${f(my)}l${f(4.4 * k)} ${f(-1.2 * k)}`),
          surprised: `<ellipse cx="${f(m)}" cy="${f(my + 0.6 * k)}" rx="${f(2 * k)}" ry="${f(2.7 * k)}" fill="${ink}"/>`,
          wink: curve(4.4),
        }[kind] ?? curve(3);
      return (
        dot(kind === 'surprised' ? 2.1 : 1.6) +
        (kind === 'angry'
          ? brow(1.5, -0.6)
          : kind === 'sad'
            ? brow(-0.4, 1)
            : kind === 'surprised'
              ? brow(2.4, 2.4)
              : kind === 'thinking'
                ? brow(0.4, 2.4)
                : '') +
        (talk > 0
          ? `<ellipse cx="${f(m)}" cy="${f(my + 0.4 * k)}" rx="${f(2.8 * k)}" ry="${f((0.7 + talk * 2.6) * k)}" fill="${ink}"/>`
          : mouth)
      );
    }
    const HAIR = {
      short: (x, y, r) =>
        `<path d="M${f(x - r - 1)} ${f(y + 2)}C${f(x - r - 3)} ${f(y - r * 1.6)} ${f(x + r * 0.9)} ${f(y - r * 1.75)} ${f(x + r + 1)} ${f(y - r * 0.35)}C${f(x + r * 0.4)} ${f(y - r * 0.75)} ${f(x - r * 0.2)} ${f(y - r * 0.75)} ${f(x - r * 0.45)} ${f(y - r * 0.2)}L${f(x - r * 0.6)} ${f(y + 3)}Z"/>`,
      long: (x, y, r) =>
        `<path d="M${f(x + r + 0.5)} ${f(y - r * 0.35)}C${f(x + r * 0.9)} ${f(y - r * 1.8)} ${f(x - r * 1.4)} ${f(y - r * 1.7)} ${f(x - r * 1.3)} ${f(y)}C${f(x - r * 1.3)} ${f(y + r)} ${f(x - r * 1.6)} ${f(y + r * 1.3)} ${f(x - r * 1.35)} ${f(y + r * 1.9)}L${f(x - r * 0.35)} ${f(y + r * 1.7)}L${f(x - r * 0.5)} ${f(y - r * 0.2)}C${f(x)} ${f(y - r * 0.75)} ${f(x + r * 0.5)} ${f(y - r * 0.7)} ${f(x + r + 0.5)} ${f(y - r * 0.35)}Z"/>`,
      bun: (x, y, r) =>
        HAIR.short(x, y, r) + `<circle cx="${f(x - r * 0.95)}" cy="${f(y - r * 1.05)}" r="${f(r * 0.5)}"/>`,
      curly: (x, y, r) =>
        [
          [-1, -0.1, 0.42],
          [-1, -0.6, 0.48],
          [-0.6, -1.05, 0.5],
          [0, -1.2, 0.5],
          [0.6, -1, 0.42],
          [0.95, -0.6, 0.32],
        ]
          .map(([a, b, s]) => `<circle cx="${f(x + a * r)}" cy="${f(y + b * r)}" r="${f(s * r)}"/>`)
          .join(''),
      none: () => '',
    };
    const at = (list, t, first) => {
      let v = first;
      for (const [k, t0] of list || []) if (t >= t0) v = k;
      return v;
    };
    const THINGS = {
      laptop: p =>
        p.s('M-34 -52h54a4 4 0 0 1 4 4v38h-62v-38a4 4 0 0 1 4 -4z', '#39435a') +
        p.s('M-32 -46h50v31h-50z', '#bcd3f2', 2) +
        p.s('M-46 -10h78l5 8h-88z', '#8d99b0'),
      desk: p => p.s('M-50 -62h100v8h-100z', '#b98455') + p.s('M-44 -54h7v54h-7zM37 -54h7v54h-7z', '#94653d'),
      chair: p =>
        p.s('M-26 -90h7v50h-7z', '#7f8aa3') +
        p.s('M-28 -44h52v8h-52z', '#97a2ba') +
        p.s('M-24 -36h6v36h-6zM16 -36h6v36h-6z', '#7f8aa3'),
      tree: p =>
        p.s('M-6 -34h12v34h-12z', '#8a5f3c') +
        p.s(
          'M0 -100c22 0 30 16 26 28c12 4 14 24 -2 32c-14 6 -34 6 -48 0c-16 -8 -14 -28 -2 -32c-4 -12 4 -28 26 -28z',
          '#5f9e62',
        ),
      house: p =>
        p.s('M-38 -52h76v52h-76z', '#f3dfc2') +
        p.s('M-48 -50L0 -92L48 -50z', '#c8574b') +
        p.s('M-9 -30h18v30h-18z', '#8a5f3c') +
        p.s('M-30 -40h14v14h-14zM16 -40h14v14h-14z', '#9cc4e8', 2),
      book: p =>
        p.s('M0 -14c-12 -8 -30 -8 -44 -4v-44c14 -4 32 -4 44 4z', 'main') +
        p.s('M0 -14c12 -8 30 -8 44 -4v-44c-14 -4 -32 -4 -44 4z', 'main') +
        p.l(
          'M-34 -50c8 -2 18 -1 25 2M-34 -40c8 -2 18 -1 25 2M9 -48c7 -3 17 -4 25 -2M9 -38c7 -3 17 -4 25 -2',
          '#5d4a1d',
          2.4,
        ),
      phone: p =>
        p.s('M-20 -88h40a6 6 0 0 1 6 6v76a6 6 0 0 1 -6 6h-40a-6 6 0 0 1 -6 -6v-76a6 6 0 0 1 6 -6z', '#39435a') +
        p.s('M-20 -78h40v62h-40z', '#bcd3f2', 2),
      cup: p =>
        p.l('M18 -42c18 -4 18 26 0 22', '#e4e8f0', 6) +
        p.s('M-24 -48h44v36a10 10 0 0 1 -10 10h-24a10 10 0 0 1 -10 -10z', 'main') +
        p.l('M-12 -58c-5 -8 5 -10 0 -18M6 -58c-5 -8 5 -10 0 -18', '#a9b4c8', 3),
      bulb: p =>
        p.s('M0 -96c20 0 32 14 32 32c0 16 -14 22 -16 36h-32c-2 -14 -16 -20 -16 -36c0 -18 12 -32 32 -32z', '#f6cf5c') +
        p.s('M-14 -26h28v14h-28z', '#8d99b0') +
        p.s('M-8 -12h16v7h-16z', '#66718a'),
      cloud: p => p.s('M-30 -30a18 18 0 0 1 2 -36a24 24 0 0 1 45 -6a20 20 0 0 1 14 42z', '#dbe6f5'),
      box: p =>
        p.s('M-36 -56h72v56h-72z', '#c99763') + p.s('M-40 -66h80v12h-80z', '#b98455') + p.l('M0 -54v20', '#8a5f3c', 6),
      plant: p =>
        p.s('M-18 -30h36l-5 30h-26z', '#c8705a') +
        p.s(
          'M0 -30c-30 -6 -30 -40 -26 -52c18 6 28 26 26 52zM0 -30c30 -4 30 -30 28 -42c-18 4 -28 20 -28 42z',
          '#5f9e62',
        ),
      server: p =>
        [0, 1, 2]
          .map(
            i =>
              p.s(`M-34 ${-92 + i * 31}h68v26h-68z`, '#56627c') +
              p.l(`M-24 ${-79 + i * 31}h28`, '#9fb0cc', 3) +
              p.c(24, -79 + i * 31, 3.5, i === 1 ? '#f0c36a' : '#7fd08a'),
          )
          .join(''),
      car: p =>
        p.s(
          'M-50 -14v-18c0 -5 4 -8 9 -9l14 -4l13 -17c2 -3 5 -4 8 -4h22c4 0 7 2 9 5l9 16l12 4c4 1 4 4 4 8v19z',
          'main',
        ) +
        p.s('M-18 -46l9 -12h11v12zM8 -58h10l8 12h-18z', '#cfe2f5', 2) +
        p.c(-27, -12, 11, '#2b3040') +
        p.c(28, -12, 11, '#2b3040'),
      board: p =>
        p.s('M-48 -96h96v60h-96z', '#ffffff') +
        p.l('M-30 -36l-10 36M30 -36l10 36', '#94653d', 5) +
        p.l('M-36 -48v-36M-36 -48h70M-30 -56l16 -12l14 6l24 -20', '#5f86c9', 3),
      clock: p => p.c(0, -50, 40, '#ffffff') + p.l('M0 -50v-26M0 -50l16 10', '#2b3040', 5),
      coin: p => p.c(0, -50, 36, '#f0c36a') + p.l('M8 -64c-14 -8 -22 10 -8 14c14 4 8 22 -8 14M0 -74v48', '#9a7420', 5),
      heart: p =>
        p.s('M0 -8C-60 -44 -44 -92 -18 -86C-6 -84 0 -72 0 -68C0 -72 6 -84 18 -86C44 -92 60 -44 0 -8z', '#e0584d'),
      star: p => p.s('M0 -96l13 29l31 3l-24 21l7 31l-27 -16l-27 16l7 -31l-24 -21l31 -3z', '#f0c36a'),
      question: p =>
        p.l('M-20 -72c0 -28 42 -28 42 -2c0 20 -22 18 -22 38', 'var(--red)', 11) + p.c(0, -12, 5, 'var(--red)'),
    };
    return {
      // pose: [[name,time],...]; walk: [[to x, from time, to time],...]; face: [[name,time],...]; talk: [[from,to],...]
      // stick: color. flat: skin, shirt, trousers, hair, hairColor. Returns {el, x(t), head(t)} for P.say
      figure(
        c,
        {
          x = 960,
          y = 900,
          size = 520,
          pose = 'stand',
          face: look = 'happy',
          walk = [],
          run = false,
          talk = [],
          facing = 1,
          color = 'var(--ink)',
          skin = '#e9b48f',
          shirt = 'var(--blue)',
          trousers = '#3a4256',
          hair = 'short',
          hairColor = '#3b2a24',
          shoes = '#262b38',
          name,
          t = 0.1,
          out,
          holding,
        },
      ) {
        const poses = typeof pose === 'string' ? [[pose, -1]] : pose,
          faces = typeof look === 'string' ? [[look, -1]] : look,
          k = size / 128,
          W = size * 2.2,
          H = size * 1.35,
          cx = W / 2 / k,
          by = (H - size * 0.06) / k;
        for (const [n] of poses)
          if (!POSES[n]) throw Error(`There is no pose "${n}". Poses: ${Object.keys(POSES).join(', ')}`);
        const ways = [...walk].sort((a, b) => a[1] - b[1]);
        let px = x;
        const legs = ways.map(([to, a, b]) => {
          const w = { from: px, to, a, b };
          px = to;
          return w;
        });
        const pos = t => {
          let v = x,
            d = facing,
            moving = null;
          for (const w of legs) {
            if (t < w.a) break;
            const p = clamp((t - w.a) / (w.b - w.a));
            v = mix(w.from, w.to, p);
            if (w.to !== w.from) d = w.to > w.from ? 1 : -1;
            moving = p < 1 ? w : null;
          }
          return { v, d, moving };
        };
        const el = c.add(
            `<svg width="${W}" height="${H}" viewBox="0 0 ${W / k} ${H / k}" style="display:block;overflow:visible"></svg>${name ? `<div class="who">${esc(name)}</div>` : ''}`,
            `top:${y - (H - size * 0.06)}px;width:${W}px;left:0`,
            'figure',
          ),
          svg = el.firstChild;
        const bones = t => {
          const p = pos(t);
          let i = 0;
          while (i + 1 < poses.length && t >= poses[i + 1][1]) i++;
          const get = n => POSES[poses[n][0]](t),
            still = i ? lerp(get(i - 1), get(i), io(prog(t, poses[i][1], 0.4))) : get(0);
          if (!legs.length) return { p, b: still };
          let m = 0;
          for (const w of legs) m = Math.max(m, Math.min(io(prog(t, w.a, 0.25)), 1 - io(prog(t, w.b, 0.25))));
          if (!m) return { p, b: still };
          const dist = Math.abs(p.v - x) / k;
          return { p, b: lerp(still, POSES[run ? 'run' : 'walk'](dist / (run ? 92 : 62)), m) };
        };
        const shape = t => {
          const { p, b } = bones(t),
            hip = [0, 0],
            leg = a => {
              const kn = go(hip, a[0], 25),
                ft = go(kn, a[0] - a[1], 25);
              return [hip, kn, ft];
            },
            lb = leg(b.lb),
            lf = leg(b.lf),
            low = Math.max(lb[2][1], lf[2][1]),
            dy = by - low - 3 - (b.jump || 0),
            mv = q => [q[0] + cx, q[1] + dy];
          const chest = go(hip, 180 - b.lean, 33),
            sh = go(hip, 180 - b.lean, 29),
            nk = go(chest, 180 - b.lean - b.head * 0.4, 4),
            hd = go(nk, 180 - b.lean - b.head, 12),
            arm = a => {
              const el = go(sh, a[0] - b.lean, 18),
                hn = go(el, a[0] + a[1] - b.lean, 17);
              return [sh, el, hn];
            };
          return {
            p,
            b,
            lb: lb.map(mv),
            lf: lf.map(mv),
            hip: mv(hip),
            chest: mv(chest),
            sh: mv(sh),
            nk: mv(nk),
            hd: mv(hd),
            ab: arm(b.ab).map(mv),
            af: arm(b.af).map(mv),
          };
        };
        const html = t => {
          const s = shape(t),
            r = flat() ? 13.5 : 13,
            talking = talk.some(([a, b]) => t >= a && t < b)
              ? 0.25 + 0.75 * Math.abs(Math.sin(t * 11) * Math.cos(t * 6.3))
              : 0,
            kind = at(faces, t, 'happy'),
            tilt = s.b.lean + s.b.head;
          let h;
          const thing = holding
            ? `<g transform="translate(${s.af[2].map(f).join()}) scale(.2)">${THINGS[holding](paint())}</g>`
            : '';
          const head = ink => `<g transform="rotate(${f(tilt)} ${s.hd.map(f).join()})">`;
          if (!flat())
            h =
              line(s.lb, color, 4.6) +
              line(s.ab, color, 4.6) +
              line([s.hip, s.nk], color, 4.6) +
              line(s.lf, color, 4.6) +
              thing +
              line(s.af, color, 4.6) +
              head() +
              `<circle cx="${f(s.hd[0])}" cy="${f(s.hd[1])}" r="${r}" fill="var(--panel)" stroke="${color}" stroke-width="4"/>${face(kind, s.hd[0] - 1, s.hd[1], r, talking, color)}</g>`;
          else {
            const foot = (q, b) => `<path d="M${f(q[0] - 4.5)} ${f(q[1] + 3)}q0 -7 5 -7q8 1 9 7z" fill="${shoes}"/>`,
              sleeve = q =>
                line(q, shirt, 9) + `<circle cx="${f(q[2][0])}" cy="${f(q[2][1])}" r="4.6" fill="${skin}"/>`,
              dark = s => `<g style="filter:brightness(.82)">${s}</g>`,
              n = [s.chest[0] - s.hip[0], s.chest[1] - s.hip[1]],
              l = Math.hypot(...n),
              q = [-n[1] / l, n[0] / l],
              o = (p, w, d = 0) =>
                [p[0] + q[0] * w + (n[0] / l) * d, p[1] + q[1] * w + (n[1] / l) * d].map(f).join(' ');
            h =
              dark(sleeve(s.ab)) +
              dark(line(s.lb, trousers, 11) + foot(s.lb[2])) +
              line(s.lf, trousers, 11.5) +
              foot(s.lf[2]) +
              line([s.sh, s.nk], skin, 7) +
              `<path d="M${o(s.hip, -8.5, -5)}L${o(s.chest, -10, -6)}Q${o(s.chest, -10, 2)} ${o(s.chest, -3, 2)}L${o(s.chest, 3, 2)}Q${o(s.chest, 10, 2)} ${o(s.chest, 10, -6)}L${o(s.hip, 8.5, -5)}Q${o(s.hip, 0, -9)} ${o(s.hip, -8.5, -5)}Z" fill="${shirt}"/>` +
              head() +
              (hair === 'long' ? `<g fill="${hairColor}">${HAIR.long(...s.hd, r)}</g>` : '') +
              `<circle cx="${f(s.hd[0])}" cy="${f(s.hd[1])}" r="${r}" fill="${skin}"/><circle cx="${f(s.hd[0] - r * 0.35)}" cy="${f(s.hd[1] + 2)}" r="2.6" fill="${skin}" style="filter:brightness(.9)"/>${face(kind, ...s.hd, r, talking, '#2b2430')}<g fill="${hairColor}">${hair === 'long' ? HAIR.short(...s.hd, r) : (HAIR[hair]?.(...s.hd, r) ?? '')}</g></g>` +
              thing +
              sleeve(s.af);
          }
          return [h, s];
        };
        c.on(t0 => {
          const [h, s] = html(t0),
            l = `translateX(${(s.p.v - W / 2).toFixed(1)}px)`;
          if (svg._h !== h) {
            svg._h = h;
            svg.innerHTML = h;
          }
          svg.style.transform = s.p.d < 0 ? 'scaleX(-1)' : '';
          el.style.left = '0';
          el.firstChild.parentNode.style.translate = `${(s.p.v - W / 2).toFixed(1)}px 0`;
        });
        c.show(el, t, { out, dy: 0, d: 0.3 });
        return {
          el,
          x: t => pos(t).v,
          head: t => {
            const s = shape(t),
              d = s.p.d;
            return [s.p.v + (s.hd[0] - cx) * k * d, y - (H - size * 0.06) + s.hd[1] * k, 13 * k];
          },
        };
      },
      // A speech bubble (or thought:true). who = a figure, or give x,y of the tail's tip
      say(c, { who, x, y, text, w = 460, size = 40, t = 0.2, out, thought = false, side = 1 }) {
        if (who) {
          const h = who.head(t + 0.01);
          x ??= h[0] + side * h[2] * 0.9;
          y ??= h[1] - h[2] * 1.05;
        }
        const g = c.add(
          `<div class="bubble">${text}</div>`,
          `width:${w}px;left:${Math.max(30, Math.min(1890 - w, x + (side > 0 ? -60 : 60 - w)))}px;font-size:${size}px;visibility:hidden`,
          'say',
        );
        g.style.top = y - g.offsetHeight - 44 + 'px';
        const bx = parseFloat(g.style.left),
          tip = x - bx,
          H = g.offsetHeight,
          b = Math.max(40, Math.min(w - 40, tip + (side > 0 ? 46 : -46)));
        g.insertAdjacentHTML(
          'beforeend',
          `<svg width="${w}" height="60" style="position:absolute;left:0;top:${H - 4}px;overflow:visible">${thought ? `<circle cx="${b}" cy="16" r="10"/><circle cx="${(b + tip) / 2}" cy="36" r="7"/>` : `<path d="M${b - 20} 0L${tip} 42L${b + 20} 0"/>`}</svg>`,
        );
        return c.show(g, t, { out, dy: 12, d: 0.3 });
      },
      // Things: laptop, desk, chair, tree, house, book, phone, cup, bulb, cloud, box, plant, server, car, board, clock, coin, heart, star, question
      thing(c, { kind, x = 960, y = 900, size = 200, t = 0.1, out, color, flip = false }) {
        if (!THINGS[kind]) throw Error(`There is no thing "${kind}". Things: ${Object.keys(THINGS).join(', ')}`);
        return c.show(
          c.add(
            `<svg width="${size}" height="${size}" viewBox="-50 -100 100 100" style="display:block;overflow:visible${flip ? ';transform:scaleX(-1)' : ''}">${THINGS[kind](paint(color))}</svg>`,
            `left:${x - size / 2}px;top:${y - size}px`,
          ),
          t,
          { out, dy: 14, d: 0.35 },
        );
      },
      ground(c, { y = 900, color = 'var(--faint)' } = {}) {
        return c.add(
          '',
          flat()
            ? `left:0;top:${y - 10}px;width:1920px;height:${1090 - y}px;background:${color}`
            : `left:90px;top:${y}px;width:1740px;height:5px;border-radius:3px;background:var(--ink)`,
        );
      },
    };
    function paint(main) {
      const fl = flat();
      return {
        s: (d, col, w = 3) =>
          `<path d="${d}" fill="${fl ? (main && col === 'main' ? main : col === 'main' ? 'var(--gold)' : col) : col === 'none' ? 'none' : main && col === 'main' ? main : 'var(--panel)'}" ${fl ? '' : `stroke="var(--ink)" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`}/>`,
        l: (d, col = 'var(--ink)', w = 3) =>
          `<path d="${d}" fill="none" stroke="${fl ? col : 'var(--ink)'}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`,
        c: (x, y, r, col) =>
          `<circle cx="${x}" cy="${y}" r="${r}" fill="${fl ? (col === 'main' ? main || 'var(--gold)' : col) : col === 'main' && main ? main : 'var(--panel)'}" ${fl ? '' : 'stroke="var(--ink)" stroke-width="3"'}/>`,
      };
    }
  })(),
);
