// Technical drawing: P.plan draws lines, P.measure a dimension, P.note a remark with a line to its place, P.plate the title block, P.wheel a gear that turns
Object.assign(
  P,
  (() => {
    const svg = (c, inner, cls = '') =>
      c.add(
        `<svg width="1920" height="1080" style="display:block;overflow:visible">${inner}</svg>`,
        'left:0;top:0;pointer-events:none',
        cls,
      );
    const fade = (e, n, t, out) => {
      e.style.opacity = (1 - ease(prog(n, out ?? 1e9, 0.4))).toFixed(3);
      e.style.visibility = n >= t ? 'visible' : 'hidden';
    };
    const label = (c, text, x, y, size, color, t, out, align = 'center') => {
      const e = c.add(
        esc(text),
        `left:0;top:0;font-size:${size}px;color:${color};background:var(--bg);padding:0 12px`,
        'bp',
      );
      e.style.left = x - (align === 'center' ? e.offsetWidth / 2 : align === 'right' ? e.offsetWidth : 0) + 'px';
      e.style.top = y - e.offsetHeight / 2 + 'px';
      return c.show(e, t, { out, dy: 0 });
    };
    return {
      // One of: box [x,y,w,h], circle [x,y,r], line [x1,y1,x2,y2], arrow [x1,y1,x2,y2], path 'M...'. The line draws itself in `seconds`.
      plan(
        c,
        { box, circle, line, arrow, path, color = 'var(--ink)', width = 5, dashed, fill, t = 0.2, seconds, out },
      ) {
        const l = arrow || line,
          a = arrow && Math.atan2(l[3] - l[1], l[2] - l[0]),
          tip = d => `${l[2] - Math.cos(a + d) * 30} ${l[3] - Math.sin(a + d) * 30}`,
          d = box
            ? `M${box[0]} ${box[1]}h${box[2]}v${box[3]}h${-box[2]}Z`
            : circle
              ? `M${circle[0] - circle[2]} ${circle[1]}a${circle[2]} ${circle[2]} 0 1 1 ${circle[2] * 2} 0a${circle[2]} ${circle[2]} 0 1 1 ${-circle[2] * 2} 0`
              : l
                ? `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`
                : path;
        if (!d) throw Error('P.plan needs box, circle, line, arrow or path.');
        const e = svg(
            c,
            `<mask id="m"><path d="${d}" fill="none" stroke="#fff" stroke-width="${width + 12}"/></mask><path d="${d}" fill="${fill || 'none'}" fill-opacity="0" stroke="none"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" ${dashed ? 'stroke-dasharray="18 12"' : ''}/>${arrow ? `<path d="M${tip(0.42)}L${l[2]} ${l[3]}L${tip(-0.42)}" fill="none" stroke="${color}" stroke-width="${width}"/>` : ''}`,
          ),
          [mask, face, line1, head] = e.querySelectorAll('path'),
          len = mask.getTotalLength(),
          dur = seconds ?? Math.max(0.4, Math.min(1.8, len / 1100)),
          id = 'bp' + (c._bp = (c._bp || 0) + 1);
        e.querySelector('mask').id = id;
        for (const [k, v] of [
          ['maskUnits', 'userSpaceOnUse'],
          ['x', -200],
          ['y', -200],
          ['width', 2400],
          ['height', 1500],
        ])
          e.querySelector('mask').setAttribute(k, v);
        line1.setAttribute('mask', `url(#${id})`);
        c.on(n => {
          fade(e, n, t, out);
          mask.style.strokeDasharray = `${(len * io(prog(n, t, dur))).toFixed(1)} ${len + 50}`;
          face.setAttribute('fill-opacity', (0.22 * ease(prog(n, t + dur, 0.5))).toFixed(3));
          if (head) head.style.opacity = n >= t + dur * 0.93 ? 1 : 0;
        });
        return e;
      },
      // A dimension beside a thing: from and to are its ends, off how far away the line lies
      measure(c, { from, to, text, off = 60, size = 34, color = 'var(--gold)', t = 0.2, out }) {
        const [x1, y1] = from,
          [x2, y2] = to,
          L = Math.hypot(x2 - x1, y2 - y1),
          u = [(x2 - x1) / L, (y2 - y1) / L],
          v = [-u[1], u[0]],
          p = (q, k) => [q[0] + v[0] * k, q[1] + v[1] * k],
          mid = [(x1 + x2) / 2 + v[0] * off, (y1 + y2) / 2 + v[1] * off],
          e = svg(c, `<g stroke="${color}" stroke-width="3" fill="none"><path/><path/><path/></g>`),
          [a, b, m] = e.querySelectorAll('path');
        c.on(n => {
          fade(e, n, t, out);
          const k = ease(prog(n, t, 0.7)),
            h = (L / 2) * k,
            c0 = mid,
            A = [c0[0] - u[0] * h, c0[1] - u[1] * h],
            B = [c0[0] + u[0] * h, c0[1] + u[1] * h],
            tip = (q, s) =>
              `M${q[0] + (u[0] * 20 + v[0] * 9) * s} ${q[1] + (u[1] * 20 + v[1] * 9) * s}L${q[0]} ${q[1]}L${q[0] + (u[0] * 20 - v[0] * 9) * s} ${q[1] + (u[1] * 20 - v[1] * 9) * s}`;
          m.setAttribute('d', `M${A}L${B}${tip(A, 1)}${tip(B, -1)}`);
          const s = Math.sign(off);
          a.setAttribute('d', `M${p(from, 10 * s)}L${p(from, (off + 16 * s) * k)}`);
          b.setAttribute('d', `M${p(to, 10 * s)}L${p(to, (off + 16 * s) * k)}`);
        });
        label(c, text, mid[0], mid[1], size, color, t + 0.35, out);
        return e;
      },
      // A remark at x, y with a line to the point `to`
      note(c, { text, x, y, to, size = 38, color = 'var(--ink)', t = 0.2, out }) {
        const right = to[0] > x,
          e = svg(c, `<path fill="none" stroke="${color}" stroke-width="3"/><circle r="9" fill="${color}"/>`),
          w = label(c, text, x, y, size, color, t, out, right ? 'right' : 'left'),
          x0 = x + (right ? 8 : -8),
          bend = x0 + (right ? 50 : -50);
        c.on(n => {
          fade(e, n, t + 0.2, out);
          const k = ease(prog(n, t + 0.2, 0.6)),
            q = [mix(bend, to[0], k), mix(y, to[1], k)];
          e.querySelector('path').setAttribute('d', `M${x0} ${y}H${bend}L${q}`);
          e.querySelector('circle').setAttribute('cx', q[0]);
          e.querySelector('circle').setAttribute('cy', q[1]);
        });
        return w;
      },
      // A gear around x, y. speed in turns a second, from the time `turn`; a negative one turns the other way
      wheel(c, { x, y, r = 160, teeth = 16, color = 'var(--ink)', t = 0.2, out, turn = 1e9, speed = 0.1, phase = 0 }) {
        let d = '';
        const s = (Math.PI * 2) / teeth,
          a = (k, q) => `${(Math.cos(k) * q).toFixed(1)} ${(Math.sin(k) * q).toFixed(1)}`;
        for (let i = 0; i < teeth; i++) {
          const k = i * s;
          d += `${i ? 'L' : 'M'}${a(k - s * 0.3, r - 13)}L${a(k - s * 0.16, r + 13)}L${a(k + s * 0.16, r + 13)}L${a(k + s * 0.3, r - 13)}`;
        }
        const e = svg(
            c,
            `<g fill="none" stroke="${color}" stroke-width="5"><path d="${d}Z"/><circle r="${r * 0.68}" stroke-width="3" stroke-dasharray="14 10"/><circle r="${r * 0.2}"/><path d="M0 ${-r * 0.2}V${-r * 0.68}M${r * 0.174} ${r * 0.1}L${r * 0.59} ${r * 0.34}M${-r * 0.174} ${r * 0.1}L${-r * 0.59} ${r * 0.34}"/></g>`,
          ),
          g = e.querySelector('g'),
          ps = [...g.children],
          ls = ps.map(p => p.getTotalLength());
        ps[1].dataset.dash = 1;
        c.on(n => {
          fade(e, n, t, out);
          g.setAttribute(
            'transform',
            `translate(${x} ${y}) rotate(${(phase + Math.max(0, n - turn) * 360 * speed).toFixed(2)})`,
          );
          ps.forEach((p, i) => {
            const k = io(prog(n, t + i * 0.15, 1));
            if (p.dataset.dash) p.style.opacity = k;
            else p.style.strokeDasharray = `${(ls[i] * k).toFixed(1)} ${ls[i] + 20}`;
          });
        });
        return e;
      },
      // The title block at the bottom right
      plate(c, { title, rows = [], x = 1330, y, w = 520, t = 0.2, out }) {
        const e = c.add(
          `<b>${esc(title)}</b>${rows.map(r => `<div>${esc(r)}</div>`).join('')}`,
          `left:${x}px;top:0;width:${w}px`,
          'plate',
        );
        e.style.top = (y ?? 1010 - e.offsetHeight) + 'px';
        return c.show(e, t, { out });
      },
    };
  })(),
);
