// Maps from offline data (engine/world.js, Natural Earth). Places are [longitude, latitude] or a country's name.
document.write('<script src="' + ENGINE + 'world.js"><\/script>');
Object.assign(
  P,
  (() => {
    let cache;
    const land = () =>
      (cache ??= (() => {
        const list = topojson.feature(WORLD, WORLD.objects.countries).features;
        return { list, by: new Map(list.map(f => [f.properties.name.toLowerCase(), f])) };
      })());
    const SHORT = {
      usa: 'United States of America',
      'united states': 'United States of America',
      uk: 'United Kingdom',
      'czech republic': 'Czechia',
      bosnia: 'Bosnia and Herz.',
      'dr congo': 'Dem. Rep. Congo',
      'ivory coast': "Côte d'Ivoire",
      'south sudan': 'S. Sudan',
      'central african republic': 'Central African Rep.',
      'dominican republic': 'Dominican Rep.',
      'north macedonia': 'Macedonia',
      eswatini: 'eSwatini',
    };
    const country = n => {
      const f = land().by.get(String(SHORT[String(n).toLowerCase()] || n).toLowerCase());
      if (f) return f;
      const k = String(n).toLowerCase().slice(0, 3);
      throw Error(
        `There is no country "${n}" on the map. Similar: ${
          land()
            .list.map(f => f.properties.name)
            .filter(x => x.toLowerCase().includes(k))
            .slice(0, 8)
            .join(', ') || 'none'
        }`,
      );
    };
    const blend = (a, b, p) => {
        const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)),
          x = h(a),
          y = h(b);
        return (
          '#' +
          x
            .map((v, i) =>
              Math.round(mix(v, y[i], p))
                .toString(16)
                .padStart(2, '0'),
            )
            .join('')
        );
      },
      real = v => {
        const m = /^var\((--[\w-]+)\)$/.exec(v);
        return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() : v;
      };
    return {
      // view: 'world', a country, a list of countries, or [longitude, latitude, width in degrees]
      // moves: [[view, time, seconds], ...]. Returns {pin, label, route, color, values}
      map(
        c,
        {
          view = 'world',
          moves = [],
          t = 0,
          out,
          projection = 'geoNaturalEarth1',
          x = 0,
          y = 0,
          w = 1920,
          h = 1080,
        } = {},
      ) {
        const g = c.add('', `left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden`, 'map'),
          pr = d3[projection]()
            .fitExtent(
              [
                [40, 40],
                [w - 40, h - 40],
              ],
              { type: 'Sphere' },
            )
            .precision(0.3),
          path = d3.geoPath(pr),
          feats = land().list.filter(f => f.properties.name !== 'Antarctica');
        g.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;left:0;top:0"><g>${feats.map(f => `<path class="c" data-n="${esc(f.properties.name)}" d="${(path(f) || '').replace(/\d+\.\d+/g, v => (+v).toFixed(2))}"/>`).join('')}</g></svg>`;
        const svg = g.firstChild,
          world = svg.firstChild;
        // the biggest piece of a country decides the frame, so France is not framed with French Guiana
        const main = n => {
          const f = country(n),
            q = f.geometry;
          if (q.type !== 'MultiPolygon') return f;
          const all = q.coordinates.map(p => ({ type: 'Polygon', coordinates: p })),
            big = Math.max(...all.map(a => d3.geoArea(a)));
          return { type: 'GeometryCollection', geometries: all.filter(a => d3.geoArea(a) > big * 0.12) };
        };
        const frame = v => {
          let b;
          if (v === 'world') return { k: 1, cx: w / 2, cy: h / 2 };
          if (Array.isArray(v) && typeof v[0] === 'number') {
            const [lon, lat, deg = 30] = v,
              a = pr([lon - deg / 2, lat]),
              z = pr([lon + deg / 2, lat]),
              m = pr([lon, lat]);
            return { k: w / Math.max(1, z[0] - a[0]), cx: m[0], cy: m[1] };
          }
          for (const n of [].concat(v)) {
            const q = path.bounds(main(n));
            b = b
              ? [
                  [Math.min(b[0][0], q[0][0]), Math.min(b[0][1], q[0][1])],
                  [Math.max(b[1][0], q[1][0]), Math.max(b[1][1], q[1][1])],
                ]
              : q;
          }
          return {
            k: Math.min(60, 0.78 * Math.min(w / (b[1][0] - b[0][0]), h / (b[1][1] - b[0][1]))),
            cx: (b[0][0] + b[1][0]) / 2,
            cy: (b[0][1] + b[1][1]) / 2,
          };
        };
        const steps = moves.map(([v, at, d = 2]) => ({ ...frame(v), at, d })),
          start = frame(view);
        const cam = n => {
          let a = start;
          for (const s of steps) {
            if (n < s.at) break;
            const p = io(prog(n, s.at, s.d)),
              lk = mix(Math.log(a.k), Math.log(s.k), p),
              k = Math.exp(lk),
              q = Math.abs(s.k - a.k) < 1e-6 ? p : (1 / a.k - 1 / k) / (1 / a.k - 1 / s.k);
            a = { k, cx: mix(a.cx, s.cx, q), cy: mix(a.cy, s.cy, q) };
          }
          return a;
        };
        let now = start;
        const at = q => [(q[0] - now.cx) * now.k + w / 2, (q[1] - now.cy) * now.k + h / 2],
          point = p => pr(typeof p === 'string' ? d3.geoCentroid(main(p)) : p),
          over = [];
        c.on(n => {
          now = cam(n);
          const s = `translate(${(w / 2 - now.cx * now.k).toFixed(2)} ${(h / 2 - now.cy * now.k).toFixed(2)}) scale(${now.k.toFixed(4)})`;
          if (world._s !== s) {
            world._s = s;
            world.setAttribute('transform', s);
          }
          for (const f of over) f(n);
        });
        c.show(g, t, { out, dy: 0, d: 0.4 });
        const el = n => {
          const name = country(n).properties.name;
          return [...world.children].find(e => e.dataset.n === name);
        };
        const pin = (p, text, t0 = t, { left = false, plain = false, until = 1e9, color, size } = {}) => {
          const q = point(p),
            e = document.createElement('div');
          e.className = 'pin a' + (left ? ' left' : '') + (plain ? ' plain' : '');
          e.innerHTML = `<i${color ? ` style="background:${color};box-shadow:0 0 0 3px ${color}"` : ''}></i><b${size ? ` style="font-size:${size}px"` : ''}>${esc(text || '')}</b>`;
          g.append(e);
          over.push(n => {
            const a = at(q),
              o = ease(prog(n, t0, 0.4)) * (1 - ease(prog(n, until, 0.3)));
            e.style.transform = `translate(${a[0].toFixed(1)}px,${a[1].toFixed(1)}px)`;
            e.style.opacity = o.toFixed(3);
            e.style.visibility =
              o > 0 && a[0] > -40 && a[0] < w + 40 && a[1] > -40 && a[1] < h + 40 ? 'visible' : 'hidden';
          });
          return e;
        };
        return {
          el: g,
          pin,
          label: (p, text, t0, o = {}) => pin(p, text, t0, { ...o, plain: true }),
          // a line along the shortest way over the globe; icon: 'plane', 'dot' or none
          route(
            points,
            t0,
            seconds = 2,
            { color = 'var(--gold)', width = 6, icon = 'dot', dashed = false, straight = false } = {},
          ) {
            const geo = points.map(p => (typeof p === 'string' ? d3.geoCentroid(main(p)) : p)),
              line = [];
            for (let i = 0; i + 1 < geo.length; i++) {
              const f = d3.geoInterpolate(geo[i], geo[i + 1]),
                a = pr(geo[i]),
                b = pr(geo[i + 1]);
              for (let k = 0; k <= 60; k++)
                line.push(straight ? [mix(a[0], b[0], k / 60), mix(a[1], b[1], k / 60)] : pr(f(k / 60)));
            }
            const s = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            svg.append(s);
            const len = [0];
            for (let i = 1; i < line.length; i++)
              len.push(len[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
            const all = len.at(-1);
            over.push(n => {
              const p = io(prog(n, t0, seconds));
              if (p <= 0) {
                s.innerHTML = '';
                return;
              }
              const want = p * all;
              let i = 1;
              while (i < line.length - 1 && len[i] < want) i++;
              const r = (want - len[i - 1]) / (len[i] - len[i - 1] || 1),
                tip = [mix(line[i - 1][0], line[i][0], r), mix(line[i - 1][1], line[i][1], r)],
                pts = [...line.slice(0, i), tip].map(at),
                e = pts.at(-1),
                b = pts.at(-2) || e,
                ang = (Math.atan2(e[1] - b[1], e[0] - b[0]) * 180) / Math.PI;
              // a jump over the edge of the map is not drawn
              const d = pts
                .map(
                  (q, j) =>
                    (j && Math.abs(q[0] - pts[j - 1][0]) < w * now.k * 0.5 ? 'L' : 'M') +
                    q.map(v => v.toFixed(1)).join(' '),
                )
                .join('');
              s.innerHTML =
                `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="2 16"' : ''}/>` +
                (icon === 'plane'
                  ? `<path transform="translate(${e.map(v => v.toFixed(1)).join(' ')}) rotate(${ang.toFixed(1)}) scale(1.7)" d="M20 0c0 -3 -4 -4 -7 -4h-7l-10 -14h-5l5 14h-9l-4 -5h-4l3 9l-3 9h4l4 -5h9l-5 14h5l10 -14h7c3 0 7 -1 7 -4z" fill="var(--ink)" stroke="var(--bg)" stroke-width="1.5"/>`
                  : icon === 'dot'
                    ? `<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="10" fill="${color}"/>`
                    : '');
            });
          },
          color(names, col = 'var(--red)', t0 = t, { until = 1e9 } = {}) {
            const a = real('var(--land)'),
              b = real(col);
            for (const n of [].concat(names)) {
              const e = el(n);
              c.on(k => {
                const p = ease(prog(k, t0, 0.6)) * (1 - ease(prog(k, until, 0.4)));
                if (p > 0 || e._on) {
                  e._on = true;
                  e.style.fill = blend(a, b, p);
                }
              });
            }
          },
          // values: {country: number}. One color from light to strong, with a legend
          values(values, { t: t0 = t, color = 'var(--gold)', label = '', unit = '', min, max, source } = {}) {
            const v = Object.values(values),
              lo = min ?? Math.min(...v),
              hi = max ?? Math.max(...v),
              base = blend(real('var(--land)'), real(color), 0.22),
              top = real(color);
            for (const [n, x] of Object.entries(values)) {
              const e = el(n),
                to = blend(base, top, clamp((x - lo) / (hi - lo || 1))),
                from = real('var(--land)');
              c.on(k => (e.style.fill = blend(from, to, ease(prog(k, t0, 0.8)))));
            }
            return c.show(
              c.add(
                `<div>${esc(label)}</div><div class="r" style="background:linear-gradient(90deg,${base},${top})"></div><div class="e"><span>${lo.toLocaleString('en-US')}${unit}</span><span>${hi.toLocaleString('en-US')}${unit}</span></div>${source ? `<div class="sub" style="font-size:24px;margin-top:8px">${esc(source)}</div>` : ''}`,
                'left:60px;bottom:50px',
                'legend',
                g,
              ),
              t0,
              { dy: 10 },
            );
          },
        };
      },
      // series: [{name, points:[[x,y],...], color}], drawn from left to right; each line is named at its end
      lines(
        c,
        {
          title,
          sub,
          series,
          x = 150,
          y = 90,
          w = 1500,
          h = 800,
          t = 0.2,
          seconds = 3,
          min,
          max,
          unit = '',
          source,
          ticks = 4,
          formatX = v => v,
          out,
        },
      ) {
        const g = c.show(c.add('', `left:${x}px;top:${y}px;width:${w + 300}px;height:${h + 100}px`), t, { out, dy: 0 }),
          top = (title ? 90 : 0) + (sub ? 60 : 0) + 20,
          all = series.flatMap(s => s.points),
          xs = all.map(p => p[0]),
          ys = all.map(p => p[1]),
          x0 = Math.min(...xs),
          x1 = Math.max(...xs),
          lo = min ?? Math.min(0, ...ys),
          raw = (max ?? Math.max(...ys)) - lo,
          mag = 10 ** Math.floor(Math.log10(raw / ticks || 1)),
          step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k * ticks >= raw * 0.999),
          hi = lo + step * ticks,
          X = v => 90 + ((v - x0) / (x1 - x0 || 1)) * (w - 90),
          Y = v => h - ((v - lo) / (hi - lo)) * (h - top);
        if (title) c.add(title, 'left:0;top:0;font-size:60px', 'big', g);
        if (sub) c.add(sub, 'left:0;top:80px;font-size:34px', 'sub', g);
        const pal = ['var(--gold)', 'var(--blue)', 'var(--red)', 'var(--ink)'],
          num = v => (+v.toFixed(2)).toLocaleString('en-US');
        let s = '';
        for (let i = 0; i <= ticks; i++) {
          const v = lo + step * i;
          s += `<path d="M90 ${Y(v)}H${w}" stroke="var(--faint)" stroke-width="2"/>`;
          c.add(num(v) + unit, `left:-60px;width:132px;text-align:right;top:${Y(v) - 18}px;font-size:28px`, 'sub', g);
        }
        const xt = [...new Set(xs)].sort((a, b) => a - b),
          every = Math.ceil(xt.length / 8);
        xt.filter((_, i) => i % every === 0).forEach(v =>
          c.add(
            String(formatX(v)),
            `left:${X(v) - 80}px;width:160px;text-align:center;top:${h + 14}px;font-size:28px`,
            'sub',
            g,
          ),
        );
        const v = c
          .add(
            `<svg width="${w + 20}" height="${h + 10}" style="overflow:visible">${s}<g></g></svg>`,
            'left:0;top:0',
            '',
            g,
          )
          .querySelector('g');
        const ends = series.map((q, i) => ({ i, y: Y(q.points.at(-1)[1]) })).sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 44);
        c.on(n => {
          const p = io(prog(n, t + 0.4, seconds)),
            to = x0 + (x1 - x0) * p;
          let o = '';
          if (p > 0)
            series.forEach((q, i) => {
              const pts = [];
              q.points.forEach((a, k) => {
                const b = q.points[k - 1];
                if (a[0] <= to) pts.push(a);
                else if (b && b[0] < to) pts.push([to, mix(b[1], a[1], (to - b[0]) / (a[0] - b[0]))]);
              });
              if (pts.length)
                o += `<polyline points="${pts.map(a => X(a[0]).toFixed(1) + ',' + Y(a[1]).toFixed(1)).join(' ')}" fill="none" stroke="${q.color || pal[i]}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(pts.at(-1)[0]).toFixed(1)}" cy="${Y(pts.at(-1)[1]).toFixed(1)}" r="10" fill="${q.color || pal[i]}"/>`;
            });
          if (v._o !== o) {
            v._o = o;
            v.innerHTML = o;
          }
        });
        for (const e of ends) {
          const q = series[e.i];
          c.show(
            c.add(
              `<span style="display:inline-block;width:18px;height:18px;border-radius:50%;margin-right:10px;background:${q.color || pal[e.i]}"></span>${esc(q.name)}`,
              `left:${w + 26}px;top:${e.y - 22}px;font-size:32px;font-weight:600;white-space:nowrap`,
              '',
              g,
            ),
            t + 0.4 + seconds,
            { dy: 0 },
          );
        }
        if (source) c.add(source, `left:0;top:${h + 66}px;font-size:26px`, 'sub', g);
        return g;
      },
    };
  })(),
);
