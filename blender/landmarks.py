"""The places on the planet: one landmark per project, plus an empty plot for the next one.

Each function returns {"solid": [...], "glow": [...], extra moving parts...}. Units: the plinth a
landmark stands on has a radius of 1. Fronts face -Y.
"""

import math

from kit import ball, box, cylinder, lathe, prism, rod, rounded_slab, star, torus

FRONT = (math.pi / 2, 0, 0)  # stands a flat shape up, facing the front


def plinth(top="grass", rim="sand", r=1.0):
    return [
        cylinder(r, 0.12, rim, loc=(0, 0, -0.07), verts=48, bevel=0.05, segments=3),
        cylinder(r * 0.93, 0.05, top, loc=(0, 0, 0.03), verts=48, bevel=0.025, segments=2),
    ]


GROUND = 0.08


def window(w, h, loc, frame="white", rot=(0, 0, 0)):
    """Frame plus a glowing pane, on a wall that faces the front. Returns (solid, glow)."""
    x, y, z = loc
    return (
        box((w + 0.05, 0.05, h + 0.05), frame, loc=(x, y, z), rot=rot, bevel=0.012, segments=2),
        box((w, 0.05, h), "glow", loc=(x, y - 0.012, z), rot=rot, bevel=0.004, segments=1),
    )


def bush(x, y, r=0.12, color="leaf"):
    return ball(r, color, loc=(x, y, GROUND + r * 0.6), scale=(1, 1, 0.85), detail=2)


def awning(w, d, loc, colors, stripes=7, drop=0.13):
    """Striped fabric awning with a scalloped edge."""
    x0, y0, z0 = loc
    sw = w / stripes
    out = []
    tilt = math.atan2(drop, d)
    for i in range(stripes):
        c = colors[i % 2]
        x = x0 - w / 2 + sw * (i + 0.5)
        out.append(box((sw, math.hypot(d, drop), 0.03), c, loc=(x, y0 - d / 2, z0 - drop / 2), rot=(tilt, 0, 0), bevel=0.006, segments=1))
        out.append(cylinder(sw / 2, 0.028, c, loc=(x, y0 - d + 0.016, z0 - drop - 0.005), rot=FRONT, verts=14, bevel=0.004, segments=1))
    return out


# ---------------------------------------------------------------- RoboStars: robotics academy


def robostars():
    s, g = plinth(), []
    # two soft storeys with a blue belt
    s += [
        rounded_slab(1.3, 0.86, 0.44, 0.16, "cream", loc=(0, 0.12, GROUND), bevel=0.04),
        rounded_slab(1.36, 0.92, 0.07, 0.18, "blue", loc=(0, 0.12, GROUND + 0.42), bevel=0.03),
        rounded_slab(0.98, 0.7, 0.32, 0.16, "cream", loc=(0, 0.14, GROUND + 0.48), bevel=0.04),
        rounded_slab(1.06, 0.78, 0.05, 0.18, "blue", loc=(0, 0.14, GROUND + 0.79), bevel=0.02),
    ]
    # door and steps
    s += [
        rounded_slab(0.34, 0.36, 0.06, 0.03, "accent", loc=(0, -0.29, GROUND + 0.19), rot=FRONT, bevel=0.015),
        rounded_slab(0.52, 0.2, 0.04, 0.05, "white", loc=(0, -0.42, GROUND), bevel=0.012),
    ]
    g.append(rounded_slab(0.25, 0.29, 0.05, 0.02, "glow", loc=(0, -0.312, GROUND + 0.18), rot=FRONT, bevel=0.004))
    for x in (-0.42, 0.42):
        a, b = window(0.24, 0.2, (x, -0.31, GROUND + 0.24))
        s.append(a)
        g.append(b)
    for x in (-0.28, 0, 0.28):
        a, b = window(0.17, 0.14, (x, -0.21, GROUND + 0.63))
        s.append(a)
        g.append(b)
    # the giant robot head from the RoboStars logo, on the roof
    k = 1 / 700
    head = [((x - 358) * k, (438 - y) * k) for x, y in ((200, 438), (515, 438), (643, 208), (73, 208))]
    z = GROUND + 0.9
    s += [
        cylinder(0.09, 0.1, "steel", loc=(0, 0.1, GROUND + 0.82), verts=20),
        prism(head, 0.34, "blue", loc=(0, 0.28, z), rot=FRONT, bevel=0.035, segments=3),
        cylinder(0.022, 0.2, "blue", loc=(0, 0.11, z + 0.31), verts=14, bevel=0),
        ball(0.062, "accent", loc=(0, 0.11, z + 0.53), detail=3),
    ]
    for x in (-0.1, 0.1):
        s.append(cylinder(0.062, 0.02, "white", loc=(x, -0.055, z + 0.18), rot=FRONT, verts=24, bevel=0.006))
        g.append(cylinder(0.04, 0.02, "glow", loc=(x, -0.068, z + 0.18), rot=FRONT, verts=20, bevel=0.004))
    # star over the door
    s.append(star(0.1, "accent", loc=(0, -0.3, GROUND + 0.455), depth=0.05))
    # greenery
    s += [bush(-0.76, -0.12, 0.13), bush(-0.68, -0.36, 0.09, "moss"), bush(0.77, -0.1, 0.12, "moss"), bush(0.7, -0.35, 0.1)]
    return {"solid": s, "glow": g}


# ---------------------------------------------------------------- TheBooker: salon and booking


def booker():
    s, g = plinth(), []
    s += [
        rounded_slab(1.16, 0.84, 0.72, 0.2, "white", loc=(-0.1, 0.14, GROUND), bevel=0.045),
        rounded_slab(1.22, 0.9, 0.16, 0.22, "teal", loc=(-0.1, 0.14, GROUND), bevel=0.03),
        rounded_slab(1.24, 0.92, 0.07, 0.23, "teal", loc=(-0.1, 0.14, GROUND + 0.69), bevel=0.03),
    ]
    # shop window, door, awning
    a, b = window(0.52, 0.3, (-0.3, -0.29, GROUND + 0.32))
    s.append(a)
    g.append(b)
    s.append(box((0.26, 0.05, 0.46), "teal", loc=(0.2, -0.29, GROUND + 0.23), bevel=0.02))
    g.append(box((0.17, 0.05, 0.32), "glow", loc=(0.2, -0.305, GROUND + 0.26), bevel=0.004))
    s += awning(1.04, 0.26, (-0.1, -0.27, GROUND + 0.66), ("teal", "white"), stripes=9)
    # rooftop calendar with a ticked day: the booking
    z = GROUND + 0.78
    s += [
        rounded_slab(0.66, 0.6, 0.13, 0.08, "white", loc=(-0.12, 0.2, z + 0.3), rot=FRONT, bevel=0.03),
        box((0.665, 0.14, 0.16), "accent", loc=(-0.12, 0.135, z + 0.53), bevel=0.035),
    ]
    for x in (-0.3, 0.06):
        s.append(torus(0.045, 0.016, "steel", loc=(x, 0.135, z + 0.62), rot=(0, math.pi / 2, 0), major=18, minor=8))
    for i in range(4):
        for j in range(2):
            if (i, j) != (2, 1):
                s.append(box((0.085, 0.03, 0.075), "sand", loc=(-0.33 + i * 0.14, 0.07, z + 0.34 - j * 0.14), bevel=0.012, segments=2))
    tick = [(-0.1, 0.0), (-0.02, -0.08), (0.14, 0.12), (0.09, 0.16), (-0.02, 0.02), (-0.06, 0.05)]
    s.append(prism(tick, 0.06, "teal", loc=(-0.06, 0.085, z + 0.2), rot=FRONT, bevel=0.012))
    # barber pole housing on the corner; the striped core spins on its own
    px, py = 0.66, -0.28
    s += [
        cylinder(0.13, 0.12, "teal", loc=(px, py, GROUND), verts=28, bevel=0.03),
        cylinder(0.12, 0.08, "teal", loc=(px, py, GROUND + 0.7), verts=28, bevel=0.03),
        ball(0.1, "white", loc=(px, py, GROUND + 0.83), detail=3),
    ]
    s += [bush(-0.82, -0.18, 0.11), bush(-0.72, -0.42, 0.09, "moss"), bush(0.72, 0.28, 0.14)]
    return {"solid": s, "glow": g, "pole": (px, py, GROUND + 0.41)}


def barber_pole():
    """The spinning core, about its own centre."""
    out = [cylinder(0.085, 0.6, "white", loc=(0, 0, -0.3), verts=28, bevel=0)]
    turns, steps = 2.0, 40
    for lane, color in ((0, "accent"), (math.pi, "teal")):
        pts = [
            (math.cos(lane + turns * 2 * math.pi * i / steps) * 0.083, math.sin(lane + turns * 2 * math.pi * i / steps) * 0.083, -0.29 + 0.58 * i / steps)
            for i in range(steps + 1)
        ]
        out += [rod(a, b, 0.03, color, verts=8) for a, b in zip(pts, pts[1:])]
    return out


# ---------------------------------------------------------------- SMS Cleaning


def cleaning():
    s, g = plinth(), []
    s += [
        rounded_slab(1.24, 0.84, 0.56, 0.1, "white", loc=(0, 0.14, GROUND), bevel=0.035),
        rounded_slab(1.3, 0.9, 0.13, 0.12, "navy", loc=(0, 0.14, GROUND + 0.52), bevel=0.035),
        rounded_slab(1.27, 0.87, 0.1, 0.11, "sky", loc=(0, 0.14, GROUND), bevel=0.02),
    ]
    # roll-up garage door and an office door
    for i in range(5):
        s.append(box((0.5, 0.05, 0.075), "sky", loc=(-0.26, -0.285, GROUND + 0.05 + i * 0.078), bevel=0.02, segments=2))
    s.append(box((0.58, 0.04, 0.45), "navy", loc=(-0.26, -0.27, GROUND + 0.22), bevel=0.02))
    s.append(box((0.24, 0.05, 0.4), "navy", loc=(0.24, -0.285, GROUND + 0.2), bevel=0.02))
    g.append(box((0.16, 0.05, 0.24), "glow", loc=(0.24, -0.3, GROUND + 0.25), bevel=0.004))
    a, b = window(0.16, 0.2, (0.48, -0.285, GROUND + 0.27))
    s.append(a)
    g.append(b)
    # giant spray bottle
    z = GROUND + 0.65
    s += [
        lathe(
            [(0, 0), (0.17, 0), (0.2, 0.03), (0.2, 0.28), (0.17, 0.36), (0.075, 0.43), (0.07, 0.48), (0, 0.48)],
            "sky", loc=(0.08, 0.16, z), steps=32,
        ),
        cylinder(0.206, 0.17, "white", loc=(0.08, 0.16, z + 0.09), verts=32, bevel=0.01),
        cylinder(0.085, 0.07, "navy", loc=(0.08, 0.16, z + 0.46), verts=24, bevel=0.015),
        box((0.36, 0.13, 0.12), "navy", loc=(0.0, 0.16, z + 0.58), bevel=0.04),
        box((0.08, 0.08, 0.08), "accent", loc=(-0.2, 0.16, z + 0.59), bevel=0.02),
        rod((-0.09, 0.16, z + 0.54), (-0.13, 0.16, z + 0.42), 0.022, "accent"),
        star(0.075, "accent", loc=(0.08, -0.04, z + 0.175), depth=0.03),
    ]
    s += [bush(-0.8, -0.12, 0.12, "moss"), bush(0.78, -0.2, 0.12), bush(0.66, -0.44, 0.08, "moss")]
    return {"solid": s, "glow": g}


def bubbles():
    """Soap bubbles off the spray nozzle; they float on their own."""
    spots = [(-0.36, 0.08, 1.36, 0.085), (-0.52, 0.2, 1.52, 0.06), (-0.3, 0.26, 1.62, 0.05), (-0.62, 0.02, 1.3, 0.045), (-0.46, 0.05, 1.72, 0.035)]
    return [ball(r, "bubble", loc=(x, y, z), detail=3) for x, y, z, r in spots]


# ---------------------------------------------------------------- HomeRoots Interior


def homeroots():
    s, g = plinth(), []
    # mid-century house: stone wall, wood box, one long flat roof
    s += [
        rounded_slab(1.12, 0.74, 0.5, 0.06, "white", loc=(-0.02, 0.14, GROUND), bevel=0.02),
        box((0.34, 0.8, 0.54), "stone", loc=(-0.44, 0.12, GROUND + 0.27), bevel=0.04),
        rounded_slab(1.5, 1.0, 0.07, 0.08, "wood", loc=(0, 0.08, GROUND + 0.5), bevel=0.02),
        rounded_slab(1.44, 0.94, 0.03, 0.08, "darkwood", loc=(0, 0.08, GROUND + 0.565), bevel=0.01),
    ]
    a, b = window(0.52, 0.34, (0.2, -0.245, GROUND + 0.27), frame="darkwood")
    s.append(a)
    g.append(b)
    s += [
        box((0.02, 0.06, 0.36), "darkwood", loc=(0.11, -0.27, GROUND + 0.27), bevel=0.004, segments=1),
        box((0.02, 0.06, 0.36), "darkwood", loc=(0.29, -0.27, GROUND + 0.27), bevel=0.004, segments=1),
        box((0.19, 0.05, 0.4), "accent", loc=(-0.15, -0.245, GROUND + 0.21), bevel=0.015),
        ball(0.016, "steel", loc=(-0.09, -0.275, GROUND + 0.21), detail=2),
        cylinder(0.02, 0.5, "steel", loc=(0.68, -0.36, GROUND), verts=12, bevel=0),
        cylinder(0.02, 0.5, "steel", loc=(-0.68, -0.36, GROUND), verts=12, bevel=0),
    ]
    # the giant armchair on the roof
    z = GROUND + 0.6
    s += [
        rounded_slab(0.5, 0.44, 0.14, 0.07, "accent", loc=(0.12, 0.1, z + 0.09), bevel=0.05),
        rounded_slab(0.36, 0.34, 0.09, 0.07, "brick", loc=(0.12, 0.05, z + 0.21), bevel=0.04),
        box((0.52, 0.14, 0.46), "accent", loc=(0.12, 0.3, z + 0.32), rot=(-0.14, 0, 0), bevel=0.065, segments=4),
        box((0.12, 0.42, 0.26), "accent", loc=(-0.15, 0.1, z + 0.22), bevel=0.055, segments=4),
        box((0.12, 0.42, 0.26), "accent", loc=(0.39, 0.1, z + 0.22), bevel=0.055, segments=4),
    ]
    for x in (-0.12, 0.36):
        for y in (-0.06, 0.26):
            s.append(cylinder(0.018, 0.12, "darkwood", loc=(x, y, z), top=0.026, verts=12, bevel=0))
    # floor lamp beside it
    s += [
        cylinder(0.075, 0.02, "ink", loc=(-0.42, 0.12, z), verts=20, bevel=0.006),
        cylinder(0.012, 0.52, "ink", loc=(-0.42, 0.12, z), verts=10, bevel=0),
        lathe([(0.075, 0.18), (0.135, 0), (0.125, 0.0), (0.066, 0.175)], "white", loc=(-0.42, 0.12, z + 0.46), steps=28),
    ]
    g.append(ball(0.052, "glow", loc=(-0.42, 0.12, z + 0.52), detail=2))
    # the roots: a tree growing up beside the house
    s += [
        cylinder(0.045, 0.62, "darkwood", loc=(0.74, 0.3, GROUND), top=0.03, verts=12, bevel=0),
        ball(0.2, "leaf", loc=(0.74, 0.3, GROUND + 0.76), detail=3),
        ball(0.14, "moss", loc=(0.64, 0.2, GROUND + 0.66), detail=3),
        ball(0.13, "sage", loc=(0.82, 0.2, GROUND + 0.88), detail=3),
        bush(-0.76, -0.16, 0.11), bush(-0.8, 0.1, 0.13, "moss"),
    ]
    return {"solid": s, "glow": g}


# ---------------------------------------------------------------- Reevu: restaurant reviews


def reevu():
    s, g = plinth(), []
    # a rounded diner
    s += [
        rounded_slab(1.38, 0.8, 0.5, 0.36, "cream", loc=(0, 0.12, GROUND), bevel=0.04, corner=12),
        rounded_slab(1.42, 0.84, 0.09, 0.38, "accent", loc=(0, 0.12, GROUND + 0.05), bevel=0.02, corner=12),
        rounded_slab(1.46, 0.88, 0.08, 0.4, "olive", loc=(0, 0.12, GROUND + 0.48), bevel=0.03, corner=12),
    ]
    for x in (-0.33, 0.33):
        a, b = window(0.32, 0.2, (x, -0.285, GROUND + 0.27))
        s.append(a)
        g.append(b)
    s.append(box((0.22, 0.06, 0.4), "olive", loc=(0, -0.285, GROUND + 0.2), bevel=0.02))
    g.append(box((0.14, 0.06, 0.26), "glow", loc=(0, -0.3, GROUND + 0.23), bevel=0.004))
    s += awning(1.02, 0.2, (0, -0.27, GROUND + 0.47), ("accent", "white"), stripes=9, drop=0.09)
    # rooftop: a cloche on its plate, crowned by a star
    z = GROUND + 0.56
    s += [
        cylinder(0.4, 0.035, "white", loc=(0, 0.18, z + 0.02), verts=44, bevel=0.015),
        cylinder(0.24, 0.03, "steel", loc=(0, 0.18, z), verts=32, bevel=0.008),
        lathe(
            [(0.33, 0), (0.34, 0.03), (0.325, 0.045)] + [(0.31 * math.cos(a), 0.045 + 0.29 * math.sin(a)) for a in (math.radians(d) for d in range(0, 90, 9))] + [(0, 0.335)],
            "steel", loc=(0, 0.18, z + 0.055), steps=44, sharp=60,
        ),
        cylinder(0.02, 0.07, "steel", loc=(0, 0.18, z + 0.38), verts=12, bevel=0),
        star(0.19, "yellow", loc=(0, 0.225, z + 0.6), depth=0.09),
    ]
    # five little stars on the front edge of the roof
    for i in range(5):
        s.append(star(0.06, "yellow", loc=(-0.3 + i * 0.15, -0.3, z + 0.045), depth=0.035))
    # one outdoor table
    s += [
        cylinder(0.012, 0.18, "ink", loc=(0.7, -0.4, GROUND), verts=10, bevel=0),
        cylinder(0.11, 0.022, "white", loc=(0.7, -0.4, GROUND + 0.17), verts=24, bevel=0.008),
        cylinder(0.012, 0.42, "darkwood", loc=(0.7, -0.4, GROUND), verts=10, bevel=0),
        lathe([(0.2, 0), (0.0, 0.1)], "accent", loc=(0.7, -0.4, GROUND + 0.38), steps=8, sharp=10),
        bush(-0.78, -0.2, 0.11), bush(-0.68, -0.42, 0.08, "moss"),
    ]
    return {"solid": s, "glow": g}


# ---------------------------------------------------------------- the empty plot


def plot():
    s, g = plinth(top="dirt"), []
    # string fence, open at the front
    n = 9
    spots = []
    for i in range(n):
        a = math.radians(-50 + 280 * i / (n - 1))
        spots.append((math.cos(a) * 0.8, math.sin(a) * 0.8))
    for x, y in spots:
        s.append(cylinder(0.024, 0.2, "white", loc=(x, y, GROUND), verts=12, bevel=0.006))
    s += [rod((*a, GROUND + 0.16), (*b, GROUND + 0.16), 0.008, "accent", verts=6) for a, b in zip(spots, spots[1:])]
    # foundations marked out
    s += [
        rounded_slab(0.62, 0.42, 0.05, 0.06, "stone", loc=(-0.22, 0.12, GROUND), bevel=0.015),
        rounded_slab(0.5, 0.3, 0.052, 0.04, "sand", loc=(-0.22, 0.12, GROUND), bevel=0.01),
    ]
    # bricks waiting
    for j in range(3):
        for i in range(3 - j):
            s.append(box((0.13, 0.09, 0.055), "brick", loc=(-0.5 + i * 0.14 + j * 0.07, -0.34, GROUND + 0.03 + j * 0.058), bevel=0.01, segments=2))
    # the sign: a blueprint of whatever comes next
    sx, sy, sz = 0.14, -0.585, GROUND + 0.38
    s += [
        cylinder(0.022, 0.42, "darkwood", loc=(-0.04, -0.52, GROUND), verts=10, bevel=0),
        cylinder(0.022, 0.42, "darkwood", loc=(0.32, -0.52, GROUND), verts=10, bevel=0),
        box((0.54, 0.05, 0.36), "white", loc=(sx, -0.55, sz), bevel=0.02),
        box((0.48, 0.03, 0.3), "blue", loc=(sx, -0.57, sz), bevel=0.012, segments=2),
    ]
    outline = [(-0.1, -0.1), (0.1, -0.1), (0.1, 0.03), (0.0, 0.11), (-0.1, 0.03), (-0.1, -0.1)]
    door = [(-0.03, -0.1), (-0.03, -0.02), (0.03, -0.02), (0.03, -0.1)]
    for pts in (outline, door):
        s += [rod((sx + x0, sy, sz + z0), (sx + x1, sy, sz + z1), 0.0085, "white", verts=6) for (x0, z0), (x1, z1) in zip(pts, pts[1:])]
    s += [rod((sx - 0.2, sy, sz + z), (sx - 0.15, sy, sz + z), 0.007, "white", verts=6) for z in (-0.06, 0.0, 0.06)]
    # crane mast; the jib turns on its own
    mx, my = 0.42, 0.24
    s.append(rounded_slab(0.34, 0.34, 0.09, 0.05, "stone", loc=(mx, my, GROUND), bevel=0.02))
    for dx in (-0.055, 0.055):
        for dy in (-0.055, 0.055):
            s.append(rod((mx + dx, my + dy, GROUND + 0.05), (mx + dx, my + dy, GROUND + 1.24), 0.013, "accent", verts=8))
    levels = 9
    for i in range(levels):
        z0, z1 = GROUND + 0.1 + i * 0.125, GROUND + 0.1 + (i + 1) * 0.125
        f = 1 if i % 2 else -1
        for ax, ay, bx, by in ((-f, -1, f, -1), (-f, 1, f, 1), (-1, -f, -1, f), (1, -f, 1, f)):
            s.append(rod((mx + ax * 0.055, my + ay * 0.055, z0), (mx + bx * 0.055, my + by * 0.055, z1), 0.008, "accent", verts=6))
    g.append(ball(0.03, "glow", loc=(0.14, -0.6, GROUND + 0.6), detail=2))
    s.append(rod((0.14, -0.53, GROUND + 0.54), (0.14, -0.6, GROUND + 0.62), 0.008, "ink", verts=6))
    return {"solid": s, "glow": g, "jib": (mx, my, GROUND + 1.24)}


def crane_jib():
    """Everything above the mast, about the slewing ring. The arm reaches along -X."""
    out = [
        cylinder(0.085, 0.05, "steel", verts=24, bevel=0.01),
        box((0.17, 0.15, 0.17), "white", loc=(0.02, -0.1, 0.12), bevel=0.03),
        box((0.12, 0.02, 0.08), "navy", loc=(0.02, -0.18, 0.13), bevel=0.006, segments=1),
        rod((0.0, 0, 0.05), (0, 0, 0.42), 0.02, "accent", verts=8),
        box((0.17, 0.15, 0.13), "stone", loc=(0.42, 0, 0.08), bevel=0.025),
        rod((0, 0, 0.42), (-0.62, 0, 0.17), 0.007, "ink", verts=6),
        rod((0, 0, 0.42), (0.4, 0, 0.15), 0.007, "ink", verts=6),
    ]
    for y, z in ((-0.04, 0.09), (0.04, 0.09), (0, 0.16)):
        out.append(rod((0.48, y, z), (-0.86, y, z), 0.011, "accent", verts=8))
    for i in range(12):
        x0, x1 = 0.44 - i * 0.108, 0.44 - (i + 1) * 0.108
        for y in (-0.04, 0.04):
            out.append(rod((x0, y, 0.09), ((x0 + x1) / 2, 0, 0.16), 0.006, "accent", verts=5))
            out.append(rod(((x0 + x1) / 2, 0, 0.16), (x1, y, 0.09), 0.006, "accent", verts=5))
    return out


def crane_load():
    """The hook and the brick it carries, hanging from its own top."""
    return [
        box((0.09, 0.07, 0.05), "ink", loc=(0, 0, 0), bevel=0.012, segments=2),
        rod((0, 0, 0), (0, 0, -0.42), 0.007, "ink", verts=6),
        rod((0, 0, -0.42), (-0.09, 0, -0.52), 0.005, "ink", verts=5),
        rod((0, 0, -0.42), (0.09, 0, -0.52), 0.005, "ink", verts=5),
        box((0.26, 0.16, 0.12), "blue", loc=(0, 0, -0.58), bevel=0.025),
        cylinder(0.035, 0.03, "blue", loc=(-0.06, 0, -0.525), verts=16, bevel=0.006),
        cylinder(0.035, 0.03, "blue", loc=(0.06, 0, -0.525), verts=16, bevel=0.006),
    ]


# ---------------------------------------------------------------- observatory (Discover)


def observatory():
    s, g = plinth(r=0.8), []
    s += [
        cylinder(0.46, 0.42, "cream", loc=(0, 0.05, GROUND), top=0.43, verts=40, bevel=0.03),
        cylinder(0.48, 0.07, "moss", loc=(0, 0.05, GROUND + 0.38), verts=40, bevel=0.025),
        box((0.2, 0.06, 0.28), "olive", loc=(0, -0.4, GROUND + 0.14), bevel=0.02),
        bush(-0.56, -0.24, 0.1), bush(0.58, -0.2, 0.09, "moss"),
    ]
    g.append(box((0.12, 0.06, 0.16), "glow", loc=(0, -0.412, GROUND + 0.16), bevel=0.004))
    for a in (-55, 55):
        r = math.radians(a - 90)
        x, y = math.cos(r) * 0.445, 0.05 + math.sin(r) * 0.445
        s.append(cylinder(0.075, 0.03, "white", loc=(x, y, GROUND + 0.24), rot=(math.pi / 2, 0, r + math.pi / 2), verts=20, bevel=0.008))
        g.append(cylinder(0.05, 0.036, "glow", loc=(x, y, GROUND + 0.24), rot=(math.pi / 2, 0, r + math.pi / 2), verts=20, bevel=0))
    return {"solid": s, "glow": g, "dome": (0, 0.05, GROUND + 0.44)}


def observatory_dome():
    """Dome and telescope: turns about its own base centre."""
    quarter = [(0.42 * math.cos(a), 0.42 * math.sin(a)) for a in (math.radians(d) for d in range(0, 90, 9))] + [(0, 0.42)]
    t = math.radians(42)  # telescope's lift
    ax, az = math.cos(t), math.sin(t)
    tilt = (math.pi / 2 - t + math.pi, 0, 0)
    out = [
        lathe(quarter, "moss", steps=40, sharp=70),
        torus(0.42, 0.025, "steel", major=40, minor=8),
        box((0.2, 0.36, 0.5), "ink", loc=(0, -0.2, 0.16), rot=(t - math.pi / 2, 0, 0), bevel=0.03),
        cylinder(0.075, 0.42, "white", loc=(0, -ax * 0.22, az * 0.22 + 0.06), rot=(math.pi / 2 - t, 0, 0), verts=28, bevel=0.012),
        cylinder(0.09, 0.09, "accent", loc=(0, -ax * 0.58, az * 0.58 + 0.06), rot=(math.pi / 2 - t, 0, 0), verts=28, bevel=0.015),
        cylinder(0.07, 0.006, "sky", loc=(0, -ax * 0.668, az * 0.668 + 0.06), rot=(math.pi / 2 - t, 0, 0), verts=24, bevel=0),
    ]
    del tilt
    return out


# ---------------------------------------------------------------- launch pad and rocket (Ship)


def launchpad():
    s, g = plinth(top="stone", r=0.8), []
    s += [
        cylinder(0.36, 0.05, "steel", loc=(0, 0, GROUND), verts=36, bevel=0.015),
        torus(0.36, 0.02, "accent", loc=(0, 0, GROUND + 0.05), major=40, minor=8),
    ]
    # gantry
    gx, gy = 0.46, 0.2
    for dx in (-0.06, 0.06):
        for dy in (-0.06, 0.06):
            s.append(rod((gx + dx, gy + dy, GROUND), (gx + dx, gy + dy, GROUND + 0.98), 0.014, "accent", verts=8))
    for i in range(7):
        z0, z1 = GROUND + 0.06 + i * 0.13, GROUND + 0.19 + i * 0.13
        f = 1 if i % 2 else -1
        for ax, ay, bx, by in ((-f, -1, f, -1), (-f, 1, f, 1), (-1, -f, -1, f), (1, -f, 1, f)):
            s.append(rod((gx + ax * 0.06, gy + ay * 0.06, z0), (gx + bx * 0.06, gy + by * 0.06, z1), 0.008, "accent", verts=6))
    s += [
        box((0.18, 0.18, 0.04), "white", loc=(gx, gy, GROUND + 1.0), bevel=0.012),
        box((0.24, 0.07, 0.04), "white", loc=(gx - 0.18, gy - 0.07, GROUND + 0.72), rot=(0, 0, 0.4), bevel=0.012),
        lathe([(0, 0), (0.1, 0), (0.115, 0.02), (0.115, 0.2), (0.08, 0.27), (0, 0.29)], "white", loc=(-0.52, 0.18, GROUND), steps=24),
        cylinder(0.118, 0.05, "teal", loc=(-0.52, 0.18, GROUND + 0.08), verts=24, bevel=0.006),
    ]
    for a in range(0, 360, 60):
        r = math.radians(a + 30)
        g.append(ball(0.024, "glow", loc=(math.cos(r) * 0.62, math.sin(r) * 0.62, GROUND + 0.025), detail=2))
    return {"solid": s, "glow": g, "rocket": (0, 0, GROUND + 0.05)}


def rocket():
    """A plump retro rocket standing on its fins. Origin at the ground."""
    body = [(0, 0.13), (0.09, 0.13), (0.135, 0.2), (0.17, 0.34), (0.175, 0.48), (0.15, 0.64), (0.1, 0.78), (0.045, 0.88), (0, 0.92)]
    fine = []
    for (r0, z0), (r1, z1) in zip(body, body[1:]):
        for k in range(3):
            t = k / 3
            fine.append((r0 + (r1 - r0) * t, z0 + (z1 - z0) * t))
    fine.append(body[-1])
    s = [
        lathe(body[:7] + [(0.1, 0.78)], "white", steps=36, sharp=70),
        lathe([(0.1035, 0.77), (0.075, 0.835), (0.045, 0.885), (0.018, 0.925), (0, 0.935)], "accent", steps=36, sharp=70),
        torus(0.171, 0.014, "accent", loc=(0, 0, 0.36), major=36, minor=8),
        cylinder(0.075, 0.07, "ink", loc=(0, 0, 0.075), top=0.06, verts=24, bevel=0.01),
        torus(0.066, 0.017, "steel", loc=(0, -0.162, 0.53), rot=(math.pi / 2 - 0.1, 0, 0), major=24, minor=8),
    ]
    fin = [(0.0, 0.0), (0.09, 0.0), (0.105, 0.12), (0.0, 0.3)]
    for k in range(3):
        a = math.radians(90 + 120 * k)
        s.append(prism([(x + 0.115, y) for x, y in fin], 0.04, "accent", loc=(math.sin(a) * 0.02, -math.cos(a) * 0.02, 0.0), rot=(math.pi / 2, 0, a), bevel=0.012))
    g = [cylinder(0.056, 0.03, "glow", loc=(0, -0.15, 0.53), rot=(math.pi / 2 - 0.1, 0, 0), verts=24, bevel=0.006)]
    del fine
    return {"solid": s, "glow": g}


# ---------------------------------------------------------------- small things


def tree_round():
    return [
        cylinder(0.05, 0.34, "darkwood", top=0.032, verts=10, bevel=0),
        ball(0.24, "leaf", loc=(0, 0, 0.5), detail=3),
        ball(0.16, "moss", loc=(-0.15, -0.06, 0.4), detail=2),
        ball(0.15, "sage", loc=(0.12, -0.08, 0.62), detail=2),
    ]


def tree_cone():
    out = [cylinder(0.045, 0.2, "darkwood", verts=10, bevel=0)]
    for i, (r, z, c) in enumerate(((0.25, 0.14, "olive"), (0.2, 0.33, "moss"), (0.14, 0.52, "moss"))):
        out.append(lathe([(0, 0.0), (r * 0.94, 0.0), (r, 0.03), (r * 0.9, 0.07), (0.03, 0.27 - i * 0.01), (0, 0.28 - i * 0.01)], c, loc=(0, 0, z), steps=18, sharp=80))
    return out


def tree_tall():
    """An orange lollipop tree, for the odd warm spot."""
    return [
        cylinder(0.035, 0.42, "darkwood", top=0.024, verts=10, bevel=0),
        ball(0.17, "accent", loc=(0, 0, 0.58), scale=(1, 1, 1.35), detail=3),
    ]


def rock():
    return [ball(0.14, "stone", loc=(0, 0, 0.05), scale=(1.2, 0.9, 0.7), detail=2), ball(0.08, "stone", loc=(0.15, -0.05, 0.03), scale=(1, 1, 0.75), detail=2)]


def lamp():
    return {
        "solid": [
            cylinder(0.045, 0.04, "ink", verts=14, bevel=0.008),
            cylinder(0.014, 0.46, "ink", verts=10, bevel=0),
            cylinder(0.05, 0.02, "ink", loc=(0, 0, 0.56), top=0.03, verts=14, bevel=0),
        ],
        "glow": [ball(0.055, "glow", loc=(0, 0, 0.51), detail=2)],
    }


def dish():
    """Satellite dish."""
    bowl = [(0, 0), (0.09, 0.012), (0.17, 0.045), (0.24, 0.1), (0.25, 0.112), (0.238, 0.115), (0.165, 0.062), (0.085, 0.028), (0, 0.016)]
    tilt = (math.radians(48), 0, math.radians(20))
    return [
        cylinder(0.12, 0.05, "stone", verts=24, bevel=0.012),
        cylinder(0.03, 0.26, "steel", verts=14, bevel=0),
        lathe(bowl, "white", loc=(0, 0, 0.3), rot=tilt, steps=32),
        ball(0.028, "accent", loc=(-math.sin(math.radians(20)) * -0.13, -0.135, 0.44), detail=2),
        rod((0, 0, 0.3), (-math.sin(math.radians(20)) * -0.13, -0.135, 0.44), 0.009, "steel", verts=6),
    ]


def boat():
    """A little sailing boat for the lake."""
    hull = [(-0.3, 0.0), (-0.2, -0.105), (0.08, -0.115), (0.34, 0.0), (0.08, 0.115), (-0.2, 0.105)]
    return [
        prism(hull, 0.11, "accent", loc=(0, 0, -0.03), bevel=0.03, segments=3),
        prism([(x * 0.82, y * 0.78) for x, y in hull], 0.02, "sand", loc=(0, 0, 0.075), bevel=0.004, segments=1),
        cylinder(0.012, 0.58, "darkwood", loc=(0.03, 0, 0.06), verts=10, bevel=0),
        prism([(0.0, 0.0), (0.0, 0.46), (-0.27, 0.0)], 0.018, "white", loc=(0.012, 0.009, 0.16), rot=FRONT, bevel=0.005, segments=1),
        prism([(0.0, 0.0), (0.2, 0.0), (0.0, 0.38)], 0.018, "cream", loc=(0.05, 0.009, 0.16), rot=FRONT, bevel=0.005, segments=1),
    ]


def pylon(h):
    return [cylinder(0.05, h, "cream", top=0.036, verts=14, bevel=0), cylinder(0.075, 0.03, "stone", verts=16, bevel=0.008)]


def train_car(front=False):
    """One rounded monorail car, straddling the rail. Runs along +X. Origin on the rail."""
    s = [
        rounded_slab(0.44, 0.2, 0.17, 0.085 if not front else 0.095, "white", loc=(0, 0, 0.0), bevel=0.05, corner=8),
        rounded_slab(0.445, 0.205, 0.045, 0.087, "accent", loc=(0, 0, 0.012), bevel=0.012, corner=8),
        box((0.3, 0.12, 0.05), "ink", loc=(0, 0, -0.02), bevel=0.012),
    ]
    g = [box((0.075, 0.208, 0.055), "glow", loc=(x, 0, 0.11), bevel=0.012, segments=2) for x in (-0.12, 0.0, 0.12)]
    return {"solid": s, "glow": g}


def cloud(variant=0):
    lumps = (
        [(0, 0, 0, 0.3), (0.3, 0.02, -0.05, 0.22), (-0.32, 0, -0.05, 0.24), (0.1, -0.1, -0.08, 0.22), (-0.12, 0.05, 0.12, 0.2), (0.52, 0, -0.1, 0.13), (-0.55, 0, -0.1, 0.13)],
        [(0, 0, 0, 0.24), (0.26, 0, -0.04, 0.18), (-0.24, 0.02, -0.05, 0.17), (0.44, 0, -0.08, 0.1), (-0.4, 0, -0.08, 0.09)],
    )[variant]
    return [ball(r, "white", loc=(x, y, z), scale=(1.08, 0.9, 0.86), detail=3) for x, y, z, r in lumps]
