// Words over a 3D scene. They are drawn by the studio, so they stay sharp.
Object.assign(P, {
  // A name beside a thing, with a line to it. x, y = the middle of the words; to = [x, y] of the thing in the picture
  tag(c, { text, x, y, to, t = 0.2, out }) {
    const box = c.add(esc(text), `left:${x}px;top:${y}px;transform:translate(-50%,-50%)`, 'tag3d');
    if (to) {
      const w = box.offsetWidth / 2 + 6,
        h = box.offsetHeight / 2 + 6,
        dx = to[0] - x,
        dy = to[1] - y,
        k = Math.min(1, Math.min(w / Math.max(1, Math.abs(dx)), h / Math.max(1, Math.abs(dy))));
      c.show(
        c.add(
          `<svg width="1920" height="1080" style="display:block"><line x1="${x + dx * k}" y1="${y + dy * k}" x2="${to[0]}" y2="${to[1]}" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="${to[0]}" cy="${to[1]}" r="9" fill="#fff"/></svg>`,
          'left:0;top:0;width:1920px;height:1080px',
        ),
        t,
        { out, dy: 0 },
      );
    }
    return c.show(box, t, { out, dy: 14 });
  },
  // One short line at the top or the bottom of the picture
  headline(c, { text, place = 'bottom', t = 0.2, out }) {
    const g = c.add(
      `<span class="head3d" style="display:inline-block">${esc(text)}</span>`,
      `left:120px;width:1680px;text-align:center;${place === 'top' ? 'top:70px' : 'top:900px'}`,
    );
    return c.show(g, t, { out, dy: 14 });
  },
});
