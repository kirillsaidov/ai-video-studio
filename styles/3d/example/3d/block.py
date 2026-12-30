from sea import HULL, water


def build(s):
    water(s)
    block = s.box(size=1.1, at=(0, 0.6, 4.6), color=HULL, metal=0.4, rough=0.35, turn=(8, 12, 20), name="Block")
    fall, sink = s.cue("falls"), s.cue("sinks")
    s.move(block, (0, 0.6, 2.7), fall, 0.55, "even")
    s.move(block, (0, 0.6, 0.6), fall + 0.55, max(0.9, sink - fall), "out")
    s.turn(block, (0, 0, 8), fall + 0.55 + max(0.9, sink - fall), 0.4)
