from sea import HULL, water


def build(s):
    water(s)
    look = {"color": HULL, "metal": 0.4, "rough": 0.35}
    parts = [
        s.box(size=(3.6, 1.7, 0.14), at=(0, 0, 0), **look),
        s.box(size=(3.6, 0.14, 1.0), at=(0, -0.85, 0.45), **look),
        s.box(size=(3.6, 0.14, 1.0), at=(0, 0.85, 0.45), **look),
        s.box(size=(0.14, 1.7, 1.0), at=(-1.75, 0, 0.45), **look),
        s.box(size=(0.14, 1.7, 1.0), at=(1.75, 0, 0.45), **look),
    ]
    hull = s.group(parts, at=(0, 0.6, 4.6))
    block = s.box(size=1.1, at=(0, 0.6, 4.9), **look, name="Block")
    shape, push, carry = s.cue("shape"), s.cue("pushes"), s.cue("carries")
    s.leave(block, shape, 0.45)
    s.pop(hull, shape + 0.3, 0.6)
    s.move(hull, (0, 0.6, 2.05), shape + 1.2, 1.3)
    for side in (-1, 1):
        a = s.arrow((side * 2.0, -0.4, 1.7), (side * 3.4, -0.4, 1.7), color="#f0c36a", glow=0.6)
        s.pop(a, push + 0.1, 0.5)
    for x in (-1.1, 0, 1.1):
        a = s.arrow((x, -0.4, 0.35), (x, -0.4, 1.5), color="#7fe0a8", glow=0.6)
        s.pop(a, carry, 0.5)
