"""Tablet, phone and laptop shells. The screens are drawn by three.js, on top of the black glass.

Built lying on the XZ plane, facing the front (-Y). Sizes match components/three/pieces.tsx.
"""

import math

from kit import box, cylinder, rounded_slab

FRONT = (math.pi / 2, 0, 0)


def slate(w, h, t, radius, buttons, camera):
    """A metal body with a glass front, front face at y = -t/2."""
    metal = [rounded_slab(w, h, t, radius, "metal", loc=(0, t / 2, 0), rot=FRONT, bevel=t * 0.42, corner=14, segments=6)]
    glass = [rounded_slab(w - 0.05, h - 0.05, 0.02, radius - 0.025, "glass", loc=(0, -t / 2 + 0.014, 0), rot=FRONT, bevel=0.008, corner=14, segments=2)]
    for x, z, length, vertical in buttons:
        size = (0.018, t * 0.34, length) if vertical else (length, t * 0.34, 0.018)
        metal.append(box(size, "metal", loc=(x, 0, z), bevel=0.007, segments=2))
    lens = []
    for x, z, r in camera:
        lens.append(cylinder(r, 0.03, "metal", loc=(x, t / 2 - 0.006, z), rot=(-math.pi / 2, 0, 0), verts=28, bevel=0.008))
        lens.append(cylinder(r * 0.72, 0.034, "glass", loc=(x, t / 2 - 0.006, z), rot=(-math.pi / 2, 0, 0), verts=28, bevel=0.004))
    return {"metal": metal + [o for o in lens if o.data.materials[0].name == "metal"], "glass": glass + [o for o in lens if o.data.materials[0].name == "glass"]}


def tablet():
    w, h = 3.2, 2.2
    return slate(w, h, 0.11, 0.17, [(w / 2, 0.72, 0.24, True), (-1.2, h / 2, 0.2, False), (-0.92, h / 2, 0.2, False)], [(-1.35, 0.85, 0.1)])


def phone():
    w, h = 1.05, 2.18
    return slate(
        w, h, 0.11, 0.17,
        [(w / 2, 0.42, 0.3, True), (-w / 2, 0.62, 0.1, True), (-w / 2, 0.4, 0.19, True), (-w / 2, 0.16, 0.19, True)],
        [(-0.3, 0.86, 0.1), (-0.3, 0.61, 0.1), (-0.07, 0.735, 0.1)],
    )


def laptop_base():
    """Origin at the hinge; the deck reaches towards the viewer (-Y)."""
    w, d = 3.3, 2.2
    metal = [rounded_slab(w, d, 0.085, 0.13, "metal", loc=(0, -d / 2, -0.045), bevel=0.035, corner=10, segments=4)]
    keys = []
    # keyboard: rows of soft keycaps in a dark well
    keys.append(rounded_slab(w * 0.84, 0.86, 0.004, 0.05, "well", loc=(0, -0.64, 0.0395), bevel=0.001, segments=1))
    unit = w * 0.82 / 14
    rows = [[1] * 14, [1.5] + [1] * 11 + [1.5], [1.75] + [1] * 10 + [2.25], [2.25] + [1] * 9 + [2.75], [1.25, 1, 1, 1.25, 5, 1.25, 1, 1, 1.25]]
    for j, row in enumerate(rows):
        total = sum(row)
        x = -w * 0.41
        k = (w * 0.82) / total
        for u in row:
            kw = u * k
            keys.append(box((kw - 0.026, 0.135, 0.022), "key", loc=(x + kw / 2, -0.3 - j * 0.163 - 0.02, 0.05), bevel=0.008, segments=1))
            x += kw
    del unit
    pad = [rounded_slab(1.16, 0.7, 0.004, 0.05, "trackpad", loc=(0, -1.6, 0.0395), bevel=0.001, segments=1)]
    return {"metal": metal, "dark": keys, "pad": pad}


def laptop_lid():
    """Stands up from the hinge along +Z; the screen faces the front."""
    w, d = 3.3, 2.2
    return {
        "metal": [rounded_slab(w, d, 0.06, 0.13, "metal", loc=(0, 0.03, d / 2), rot=FRONT, bevel=0.025, corner=10, segments=4)],
        "glass": [rounded_slab(w - 0.05, d - 0.05, 0.016, 0.11, "glass", loc=(0, -0.022, d / 2), rot=FRONT, bevel=0.005, corner=10, segments=2)],
        "hinge": [cylinder(0.045, w * 0.72, "dark", loc=(-w * 0.36, 0.0, 0.0), rot=(0, math.pi / 2, 0), verts=16, bevel=0.01)],
    }
