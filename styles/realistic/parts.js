// A generated picture that fills the frame and moves slowly.
Object.assign(P, {
  // move: 'in', 'out', 'left', 'right', 'up', 'down', 'still'. focus: [x,y] from 0 to 1, the point the camera cares about
  photo(c, { src, t = 0, out = c.dur + 1, move = 'in', amount = 0.12, focus = [0.5, 0.5], fade = 0.6, shade = false }) {
    const g = c.add(
        `<img src="${esc(src)}" style="width:100%;height:100%;object-fit:cover;object-position:${focus[0] * 100}% ${focus[1] * 100}%;display:block;transform-origin:${focus[0] * 100}% ${focus[1] * 100}%">${shade ? '<div class="shade"></div>' : ''}`,
        'left:0;top:0;width:1920px;height:1080px;overflow:hidden',
      ),
      i = g.firstChild,
      end = Math.min(out, c.dur);
    c.on(n => {
      const p = clamp((n - t + fade) / (end - t + 2 * fade)),
        s = move === 'in' ? 1 + amount * p : move === 'out' ? 1 + amount * (1 - p) : move === 'still' ? 1 : 1 + amount,
        d = (p - 0.5) * amount * 90,
        x = move === 'left' ? -d : move === 'right' ? d : 0,
        y = move === 'up' ? -d : move === 'down' ? d : 0,
        o = (t <= 0 ? 1 : io(prog(n, t, fade))) * (n >= out + fade ? 0 : 1);
      i.style.transform = `scale(${s.toFixed(5)}) translate(${(x / 2).toFixed(3)}%,${(y / 2).toFixed(3)}%)`;
      g.style.opacity = o.toFixed(3);
      g.style.visibility = o > 0 ? 'visible' : 'hidden';
    });
    return g;
  },
  // a line of text low in the picture, on a soft shadow
  caption(c, { text, t = 0.4, out, y = 880, size = 54 }) {
    return c.show(
      c.add(
        text,
        `left:160px;width:1600px;top:${y}px;text-align:center;font-size:${size}px;font-weight:650;line-height:1.25;text-shadow:0 2px 6px #000b,0 0 26px #000b;text-wrap:balance`,
      ),
      t,
      { out, dy: 14 },
    );
  },
});
