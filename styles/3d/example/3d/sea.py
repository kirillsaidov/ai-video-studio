"""The water and the steel, the same in both scenes"""

STEEL, HULL = "#c9d2de", "#e4572e"


def water(s):
    s.background("#e8eef4")
    s.floor("#cfd9e4", rough=0.9)
    # A tank with an open front, so that one sees what happens under the surface
    s.box(size=(9, 4, 2.6), at=(0, 1, 1.3), color="#2f86d6", round=0.02, rough=0.1, alpha=0.38, name="Water")
    s.box(size=(9.4, 0.15, 3.2), at=(0, 3.15, 1.6), color="#dfe6ee", name="Back")
    for x in (-4.65, 4.65):
        s.box(size=(0.15, 4.3, 3.2), at=(x, 1, 1.6), color="#dfe6ee", name="Side")
    s.camera(at=(0, -14, 5.6), look=(0, 0.6, 2.1), lens=40)
