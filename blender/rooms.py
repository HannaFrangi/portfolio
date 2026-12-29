"""The insides of the buildings: one hall per project, walked through from the front door to the back.

The front door is at y = 0 and the hall runs along +Y, W wide. Units: the visitor's robot is 1.5 tall.
Each room returns its furniture and says where the screens, signs, robots and stops are; build.py
writes that to lib/planet/rooms.json, so the walking code and the models can't disagree.
"""

import math

from mathutils import Matrix

import bmesh
import kit
from kit import ball, box, cylinder, lathe, mat, prism, rod, rounded_slab, star, torus

W, L, H = 9.0, 24.0, 4.6
DOOR = (2.4, 3.0)
DIM = 0.55
FRONT = (math.pi / 2, 0, 0)
LEFT, RIGHT = math.pi / 2, -math.pi / 2  # hung on the left wall, facing right, and the other way round
RAIL = 1.15
REVEAL = 0.3  # how thick the walls are, seen in the windows
SUN = (34, 24, "#ffe0b0", 8.4)  # height, slant down the hall, colour, strength
# Baked apart from the lamps: three.js turns it orange, then blue, as the sun outside goes down.
OUTSIDE = ("sun", "sky", "day")


def quad(points, material, name="quad"):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in points])
    return kit.link(name, bm, material, smooth=False)


def put(parts, x, y, turn=0.0, z=0.0, scale=1.0):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(scale, 4)
    for p in parts:
        p.data.transform(m)
    return parts


class Room:
    """Collects furniture, and everything three.js and the walking code need to know about it."""

    def __init__(self, wall, base, ceiling="white", trim="white", beam="white", side=1):
        self.solid, self.glow, self.lights = [], [], []
        self.screens, self.signs, self.bots, self.stops, self.blocks, self.windows = [], [], [], [], [], []
        # The sun comes in from one side: `side` is the wall with the windows.
        self.side, self.colors = side, (wall, base, trim)
        high, slant, color, power = SUN
        e, a = math.radians(high), math.radians(slant)
        self.sun = (-side * math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), -math.sin(e))
        self.lights.append(("sun", self.sun, None, color, 0, power))
        x, y, z = self.sun
        self.extra = {"sun": [round(-x, 4), round(-z, 4), round(y, 4)], "floor": "planks"}
        self.shell(wall, base, ceiling, trim, beam)

    def shell(self, wall, base, ceiling, trim, beam):
        w, s = W / 2, self.solid
        dw, dh = DOOR[0] / 2, DOOR[1]
        rail = RAIL
        for side in (-1, 1):
            x = side * w
            s.append(quad(self.along(x, side, 0, L, 0, rail), base))
            s.append(box((0.09, L, 0.1), trim, loc=(x - side * 0.04, L / 2, rail), bevel=0.03, segments=2))
            s.append(box((0.08, L, 0.2), trim, loc=(x - side * 0.03, L / 2, 0.1), bevel=0.02, segments=2))
            # raised panels under the rail, and a lip under the ceiling with light behind it
            for i in range(16):
                s.append(box((0.05, 1.26, 0.66), base, loc=(x, 0.75 + i * 1.5, 0.67), bevel=0.022, segments=2))
            s.append(box((0.24, L, 0.09), trim, loc=(x - side * 0.12, L / 2, H - 0.17), bevel=0.03, segments=2))
            self.glow.append(box((0.05, L - 0.3, 0.025), "lamp", loc=(x - side * 0.15, L / 2, H - 0.225), bevel=0.0, segments=1))
            self.lights.append(("cove", (x - side * 0.17, L / 2, H - 0.25), (0, -side * 0.6, 0), 0.08, L - 0.4, 36))
        for y in (1.3, 6.7, 12.1, 17.5, 22.7):
            s.append(box((W, 0.3, 0.26), beam, loc=(0, y, H - 0.13), bevel=0.04, segments=2))
        for y, back in ((0, False), (L, True)):
            for x0, x1, z0, z1, m in (
                (-w, -dw, 0, rail, base), (-w, -dw, rail, H, wall), (dw, w, 0, rail, base), (dw, w, rail, H, wall), (-dw, dw, dh, H, wall),
            ):
                pts = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
                s.append(quad(pts if back else pts[::-1], m))
            d = 0.08 if back else -0.08
            for x in (-dw - 0.09, dw + 0.09):
                s.append(box((0.2, 0.2, dh + 0.18), trim, loc=(x, y - d * 0.4, (dh + 0.18) / 2), bevel=0.04))
            s.append(box((DOOR[0] + 0.5, 0.22, 0.2), trim, loc=(0, y - d * 0.4, dh + 0.1), bevel=0.04))
            # the way out is daylight; three.js draws what's out there
            self.lights.append(("day", (0, y + (-0.15 if back else 0.15), dh / 2), (math.pi / 2 if not back else -math.pi / 2, 0, 0), DOOR[0], dh, 60))
        s.append(quad([(-w, 0, H), (-w, L, H), (w, L, H), (w, 0, H)], ceiling))
        for y in (4, 9.4, 14.8, 20.2):
            s.append(box((3.4, 1.5, 0.08), trim, loc=(0, y, H - 0.02), bevel=0.03))
            self.glow.append(box((3.1, 1.2, 0.06), "lamp", loc=(0, y, H - 0.06), bevel=0.02, segments=1))
            self.lights.append(("lamp", (0, y, H - 0.14), (0, 0, 0), 3.0, 1.2, 56))

    @staticmethod
    def along(x, side, y0, y1, z0, z1):
        """A piece of side wall, facing the room."""
        pts = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
        return pts if side < 0 else pts[::-1]

    def window(self, y, w=2.1, h=2.4, z=2.62):
        self.windows.append((y, w, h, z))
        return self

    def close(self):
        """Puts up the walls over the rail once it's known where the windows are."""
        wall, _, trim = self.colors
        s, z0 = self.solid, RAIL
        for side in (-1, 1):
            x, at = side * W / 2, 0
            for y, w, h, z in sorted(self.windows) if side == self.side else ():
                s.append(quad(self.along(x, side, at, y - w / 2, z0, H), wall))
                s.append(quad(self.along(x, side, y - w / 2, y + w / 2, z0, z - h / 2), wall))
                s.append(quad(self.along(x, side, y - w / 2, y + w / 2, z + h / 2, H), wall))
                at = y + w / 2
                # the frame runs through the wall, with a sill to lean on and thin bars across
                mid, deep, t = x + side * (REVEAL / 2 - 0.04), REVEAL + 0.08, 0.13
                for dy in (-1, 1):
                    s.append(box((deep, t, h + t * 2), trim, loc=(mid, y + dy * (w / 2 + t / 2), z), bevel=0.03, segments=2))
                s.append(box((deep, w, t), trim, loc=(mid, y, z + h / 2 + t / 2), bevel=0.03, segments=2))
                s.append(box((deep + 0.16, w + 0.44, 0.1), trim, loc=(mid - side * 0.08, y, z - h / 2 - 0.05), bevel=0.035, segments=2))
                s.append(box((0.05, 0.055, h), trim, loc=(x + side * 0.16, y, z), bevel=0.012, segments=1))
                s.append(box((0.05, w, 0.055), trim, loc=(x + side * 0.16, y, z + h * 0.16), bevel=0.012, segments=1))
                self.lights.append(("sky", (x + side * 0.06, y, z), (0, side * math.pi / 2, 0), h, w, 26))
            s.append(quad(self.along(x, side, at, L, z0, H), wall))
        return self

    # ---- floors
    def planks(self, tones):
        n = 15
        for i in range(n):
            x0, x1 = -W / 2 + i * W / n, -W / 2 + (i + 1) * W / n
            y, k = -(i * 1.7) % 4 - 4, i
            while y < L:
                a, b = max(0, y), min(L, y + 4)
                if b > a:
                    self.solid.append(quad([(x0, a, 0), (x1, a, 0), (x1, b, 0), (x0, b, 0)], tones[(k * 7 + int(y)) % len(tones)]))
                y, k = y + 4, k + 1

    def checker(self, a, b, n=9):
        c = W / n
        self.extra["floor"] = "checker"
        for i in range(n):
            for j in range(math.ceil(L / c)):
                x, y0, y1 = -W / 2 + i * c, j * c, min(L, (j + 1) * c)
                if y1 > y0:
                    self.solid.append(quad([(x, y0, 0), (x + c, y0, 0), (x + c, y1, 0), (x, y1, 0)], (a, b)[(i + j) % 2]))

    def runner(self, color, edge, w=2.2, y0=0.6, y1=L - 0.6):
        self.solid.append(rounded_slab(w, y1 - y0, 0.03, 0.1, edge, loc=(0, (y0 + y1) / 2, 0.001), bevel=0.01, corner=3, segments=1))
        self.solid.append(rounded_slab(w - 0.3, y1 - y0 - 0.3, 0.02, 0.08, color, loc=(0, (y0 + y1) / 2, 0.022), bevel=0.006, corner=3, segments=1))

    # ---- things on walls
    def hang(self, side):
        return (-W / 2 if side < 0 else W / 2), (LEFT if side < 0 else RIGHT)

    def screen(self, name, side, y, w, h, z, frame="ink", rim=0.16):
        """A real project screen, hung on a wall. three.js puts the picture in the frame."""
        x, turn = self.hang(side)
        self.solid += put([rounded_slab(w + rim * 2, h + rim * 2, 0.14, 0.14, frame, rot=FRONT, bevel=0.04)], x, y, turn, z)
        self.screens.append({"id": name, "x": x - side * 0.155, "y": z, "z": -y, "turn": turn, "w": w, "h": h, "r": 0.04})
        if w > 4:
            self.lights.append(("screen", (x - side * 0.2, y, z), (0, side * math.pi / 2, 0), h, w, 34))
        return self

    def phone(self, name, x, y, turn, h=3.1):
        """A phone taller than the visitor, on a foot."""
        w = h * 0.49
        self.solid += put(
            [
                rounded_slab(w + 0.16, h + 0.16, 0.24, 0.3, "ink", loc=(0, 0.12, h / 2 + 0.36), rot=FRONT, bevel=0.07, corner=10),
                rounded_slab(w + 0.9, 1.3, 0.2, 0.3, "white", loc=(0, 0, 0), bevel=0.05),
                rounded_slab(w + 0.3, 0.6, 0.2, 0.2, "accent", loc=(0, 0, 0.18), bevel=0.05),
            ],
            x, y, turn,
        )
        fx, fy = math.sin(turn) * 0.13, -math.cos(turn) * 0.13
        self.screens.append({"id": name, "x": x + fx, "y": h / 2 + 0.36, "z": -(y + fy), "turn": turn, "w": w, "h": h, "r": 0.22})
        self.block(x, y, 0.85, 0.85)

    def sign(self, text, side, y, z, h=0.5, color="cream"):
        x, turn = self.hang(side)
        self.signs.append({"text": text, "x": x - side * 0.03, "y": z, "z": -y, "turn": turn, "h": h, "color": color})

    def name(self, text, color):
        """The project's name over the door at the far end: the first thing you see."""
        self.signs.append({"text": text, "x": 0, "y": 3.86, "z": -L + 0.03, "turn": 0, "h": 0.95, "color": color})

    def bot(self, x, y, turn):
        self.bots.append({"x": x, "z": -y, "turn": turn})
        self.block(x, y, 0.35, 0.35)

    def block(self, x, y, hw, hd):
        self.blocks.append([round(x, 3), round(-y, 3), hw, hd])

    def stop(self, name, x, y, look):
        self.stops.append({"id": name, "x": x, "z": -y, "look": [look[0], -look[1]]})

    def data(self):
        clean = lambda v: round(v, 4) if isinstance(v, float) else [clean(i) for i in v] if isinstance(v, (list, tuple)) else v
        keep = {"screens": self.screens, "signs": self.signs, "bots": self.bots, "stops": self.stops}
        out = {k: [{a: clean(b) for a, b in i.items()} for i in v] for k, v in keep.items()}
        x = self.side * W / 2
        out["windows"] = [{"x": x, "y": z, "z": round(-y, 4), "w": w, "h": h} for y, w, h, z in sorted(self.windows)]
        return {**out, "blocks": self.blocks, **self.extra}


# ---------------------------------------------------------------- furniture


def plant(h=1.5, pot="accent"):
    out = [lathe([(0, 0), (0.26, 0), (0.34, 0.5), (0.3, 0.52), (0.27, 0.44), (0, 0.44)], pot)]
    for i in range(9):
        a, r = i * 2.4, 0.16 + (i % 3) * 0.12
        x, y, z = math.cos(a) * r, math.sin(a) * r, h * (0.62 + 0.38 * ((i * 0.37) % 1))
        out.append(rod((0, 0, 0.42), (x, y, z), 0.018, "moss", verts=6))
        out.append(ball(0.2, ("leaf", "sage", "moss")[i % 3], loc=(x, y, z), scale=(1, 0.42, 1.35), rot=(0.5 * math.sin(a), 0.6 * math.cos(a), a), detail=2))
    return out


def table(w, d, h, top="wood", leg="darkwood"):
    out = [rounded_slab(w, d, 0.1, 0.1, top, loc=(0, 0, h - 0.1), bevel=0.03)]
    for x in (-1, 1):
        for y in (-1, 1):
            out.append(rod((x * (w / 2 - 0.16), y * (d / 2 - 0.14), 0), (x * (w / 2 - 0.22), y * (d / 2 - 0.2), h - 0.08), 0.055, leg, verts=12))
    return out


def stool(color="accent"):
    return [cylinder(0.3, 0.12, color, loc=(0, 0, 0.62), bevel=0.05), cylinder(0.05, 0.6, "steel", loc=(0, 0, 0.03), bevel=0), cylinder(0.26, 0.05, "steel", bevel=0.02)]


def chair(color="wood", seat="cream"):
    out = [rounded_slab(0.62, 0.6, 0.1, 0.12, seat, loc=(0, 0, 0.56), bevel=0.04), rounded_slab(0.62, 0.5, 0.08, 0.14, color, loc=(0, 0.32, 1.02), rot=(math.pi / 2 - 0.12, 0, 0), bevel=0.03)]
    for x in (-0.24, 0.24):
        out += [rod((x * 1.1, -0.26, 0), (x, -0.2, 0.58), 0.035, color, verts=8), rod((x * 1.1, 0.32, 0), (x, 0.26, 1.0), 0.035, color, verts=8)]
    return out


def shelf(w, rows, colors, seed=1, depth=0.42, gap=0.62, z=0.0):
    """Shelves with a tidy mess on them."""
    r = kit.seeded(seed)
    h = rows * gap + 0.12
    out = [box((0.08, depth, h), "wood", loc=(x, -depth / 2, z + h / 2), bevel=0.02, segments=1) for x in (-w / 2, w / 2)]
    for i in range(rows + 1):
        out.append(box((w, depth, 0.07), "wood", loc=(0, -depth / 2, z + 0.05 + i * gap), bevel=0.02, segments=1))
    for i in range(rows):
        x = -w / 2 + 0.12
        while x < w / 2 - 0.2:
            t, k = 0.08 + r.random() * 0.07, gap * (0.55 + r.random() * 0.28)
            if r.random() < 0.16:
                x += 0.22
                continue
            out.append(box((t, depth * 0.62, k), colors[r.randrange(len(colors))], loc=(x + t / 2, -depth * 0.45, z + 0.09 + i * gap + k / 2), bevel=0.014, segments=1))
            x += t + 0.012
    return out


def gear(r, color, teeth=10):
    pts = []
    for i in range(teeth * 4):
        a = 2 * math.pi * i / (teeth * 4)
        k = r if i % 4 in (0, 1) else r * 0.8
        pts.append((math.cos(a) * k, math.sin(a) * k))
    return [prism(pts, 0.12, color, rot=FRONT, bevel=0.02), cylinder(r * 0.34, 0.16, "cream", rot=FRONT, bevel=0.03)]


# ---------------------------------------------------------------- the rooms


def robostars():
    r = Room("cream", "blue", beam="white").window(4.1).window(7.3)
    r.checker("tile", "tile2")
    r.runner("blue", "white")
    r.name("RoboStars", "#1f6f9c")
    r.screen("site", -1, 7.2, 5.4, 3.0, 2.55)
    r.stop("site", -0.6, 7.2, (-4.4, 7.2))
    # the workshop: four desks, one for each part of the dashboard
    for i, label in enumerate(("Sessions", "Tutors", "Marketing", "Gallery")):
        y = 10.4 + i * 1.75
        r.solid += put(table(1.5, 0.95, 0.95, top="white", leg="steel"), 3.35, y, RIGHT)
        r.solid += put([rounded_slab(1.12, 0.78, 0.07, 0.07, "ink", loc=(0, 0.1, 1.48), rot=(math.pi / 2 - 0.2, 0, 0), bevel=0.02), cylinder(0.05, 0.25, "steel", loc=(0, 0.16, 0.95), bevel=0)], 3.35, y, RIGHT)
        r.screens.append({"id": f"desk-{label}", "x": 3.35 - 0.0, "y": 1.485, "z": -y, "turn": RIGHT, "w": 1.0, "h": 0.66, "r": 0.03, "tilt": -0.2})
        r.block(3.35, y, 0.5, 0.88)
    for y in (11.3, 14.8):
        r.bot(3.95, y, RIGHT)
    r.stop("dashboard", 1.0, 13.0, (3.6, 13.0))
    r.sign("Admin dashboard", 1, 13.0, 3.35, 0.62, "#1f6f9c")
    # wall of tools, gears and parts
    r.solid += put([rounded_slab(3.6, 2.0, 0.08, 0.08, "wood", rot=FRONT, bevel=0.02)], -W / 2, 13.4, LEFT, 2.55)
    for dx, dz, rad, c in ((-1.1, 0.35, 0.44, "accent"), (-0.42, -0.25, 0.32, "yellow"), (0.35, 0.3, 0.5, "teal"), (1.12, -0.2, 0.36, "blue"), (1.25, 0.6, 0.2, "accent")):
        r.solid += put(put(gear(rad, c), dx, -0.08, 0, dz), -W / 2, 13.4, LEFT, 2.55)
    r.solid += put(table(3.4, 1.0, 0.95), -W / 2 + 0.6, 13.4, LEFT)
    for dx, c in ((-1.2, "accent"), (-0.75, "yellow"), (0.9, "teal")):
        r.solid += put([rounded_slab(0.36, 0.5, 0.26, 0.06, c, loc=(dx, 0, 0.95), bevel=0.03)], -W / 2 + 0.6, 13.4, LEFT)
    r.block(-W / 2 + 0.6, 13.4, 0.55, 1.75)
    # permissions: a gate that knows who you are
    y = 19.0
    for side in (-1, 1):
        r.solid.append(box((3.0, 0.3, 1.5), "white", loc=(side * 3.0, y, 0.75), bevel=0.06))
        r.solid.append(box((3.0, 0.34, 0.14), "blue", loc=(side * 3.0, y, 1.5), bevel=0.05))
        r.solid.append(rounded_slab(0.5, 0.6, 2.9, 0.12, "blue", loc=(side * 1.55, y, 0), bevel=0.05))
        r.blocks.append([side * 2.95, -y, 1.6, 0.3])
    r.solid.append(rounded_slab(3.6, 0.6, 0.5, 0.16, "blue", loc=(0, y, 2.85), bevel=0.06))
    r.solid += put(plant(), -3.8, 21.6) + put(plant(1.8, "yellow"), 3.8, 21.6)
    for x, y0, z, turn, c in ((3.75, 5.0, 0, 0.1, "accent"), (3.7, 5.75, 0, -0.2, "teal"), (3.75, 6.45, 0, 0.15, "yellow"), (3.72, 5.36, 0.5, 0.25, "blue"), (3.74, 6.06, 0.5, -0.1, "accent"), (3.72, 5.7, 1.0, 0.1, "yellow")):
        brick = [rounded_slab(0.62, 0.62, 0.42, 0.06, c, bevel=0.035), *[cylinder(0.1, 0.08, c, loc=(dx, dy, 0.41), verts=18, bevel=0.02) for dx in (-0.15, 0.15) for dy in (-0.15, 0.15)]]
        r.solid += put(brick, x, y0, turn, z)
    r.block(3.75, 5.72, 0.4, 1.1)
    r.extra["gate"] = -y
    r.stop("roles", 0, 17.4, (0, 19.6))
    return r


def salon_chair(color):
    return [
        cylinder(0.42, 0.08, "steel", bevel=0.03),
        cylinder(0.1, 0.55, "steel", loc=(0, 0, 0.05), bevel=0),
        rounded_slab(0.8, 0.8, 0.22, 0.16, color, loc=(0, 0, 0.58), bevel=0.08),
        rounded_slab(0.78, 0.95, 0.2, 0.18, color, loc=(0, 0.46, 1.22), rot=(math.pi / 2 - 0.16, 0, 0), bevel=0.08),
        rounded_slab(0.4, 0.26, 0.16, 0.1, color, loc=(0, 0.52, 1.84), rot=(math.pi / 2 - 0.16, 0, 0), bevel=0.06),
        *[rounded_slab(0.14, 0.7, 0.12, 0.05, "wood", loc=(x, 0.02, 0.92), bevel=0.04) for x in (-0.46, 0.46)],
        *[rod((x, 0.2, 0.62), (x, 0.2, 0.94), 0.035, "steel", verts=8) for x in (-0.46, 0.46)],
        rounded_slab(0.6, 0.3, 0.06, 0.06, "steel", loc=(0, -0.62, 0.26), bevel=0.02),
        rod((0, -0.3, 0.5), (0, -0.6, 0.28), 0.04, "steel", verts=8),
    ]


def thebooker():
    r = Room("blush", "teal", beam="oak").window(4.1).window(7.3).window(19.4)
    r.planks(("oak", "oak2", "oak3"))
    r.runner("teal", "cream")
    r.name("TheBooker", "#17695f")
    r.screen("site", -1, 7.2, 5.4, 3.0, 2.55)
    r.stop("web", -0.6, 7.2, (-4.4, 7.2))
    for i, c in enumerate(("accent", "yellow", "accent")):
        y = 11.0 + i * 2.3
        r.solid += put(salon_chair(c), 2.75, y, LEFT)
        r.block(2.75, y, 0.75, 0.62)
        # mirror with bulbs round it, over a little counter
        x = W / 2
        r.solid += put([cylinder(0.72, 0.08, "white", rot=FRONT, verts=48, bevel=0.03), cylinder(0.58, 0.1, "mirror", rot=FRONT, verts=48, bevel=0.01)], x, y, RIGHT, 2.35)
        for k in range(12):
            a = 2 * math.pi * k / 12
            r.glow += put([ball(0.048, "lamp", loc=(math.cos(a) * 0.65, -0.1, math.sin(a) * 0.65), detail=2)], x, y, RIGHT, 2.35)
        r.solid += put([rounded_slab(1.5, 0.42, 0.1, 0.06, "wood", loc=(0, -0.21, 1.2), bevel=0.03)], x, y, RIGHT)
        for dx, h, col in ((-0.5, 0.3, "teal"), (-0.34, 0.22, "cream"), (-0.2, 0.34, "accent"), (0.42, 0.2, "yellow"), (0.56, 0.3, "white")):
            r.solid += put([cylinder(0.06, h, col, loc=(dx, -0.2, 1.3), verts=16, bevel=0.02), cylinder(0.028, 0.07, "steel", loc=(dx, -0.2, 1.3 + h), verts=10, bevel=0)], x, y, RIGHT)
    r.bot(1.55, 13.3, RIGHT)
    r.stop("booking", 0.2, 12.2, (4.2, 13.0))
    r.phone("phone", -2.9, 16.6, LEFT * 0.62)
    r.stop("app", -0.4, 17.6, (-2.9, 16.6))
    r.solid += put(table(1.4, 0.7, 0.6), -3.7, 12.4, LEFT) + put(plant(1.4), -3.8, 10.9) + put(plant(1.6, "yellow"), 3.7, 21.8)
    r.block(-3.7, 12.4, 0.4, 0.75)
    r.block(-3.8, 10.9, 0.35, 0.35)
    for i, c in enumerate(("cream", "blush", "teal", "cream")):
        r.solid.append(rounded_slab(0.5, 0.34, 0.09, 0.05, c, loc=(-3.7, 12.1, 0.6 + i * 0.09), rot=(0, 0, 1.6), bevel=0.03))
    # waiting bench by the way out
    r.solid += put([rounded_slab(2.6, 0.8, 0.24, 0.14, "accent", loc=(0, 0, 0.42), bevel=0.08), rounded_slab(2.6, 0.8, 0.2, 0.16, "accent", loc=(0, 0.4, 0.95), rot=(math.pi / 2 - 0.1, 0, 0), bevel=0.08), box((2.3, 0.6, 0.4), "wood", loc=(0, 0, 0.2), bevel=0.03)], 3.75, 19.3, RIGHT)
    r.block(3.75, 19.3, 0.6, 1.4)
    return r


def sms():
    r = Room("paleblue", "white", trim="sky", beam="white").window(3.6, w=1.8).window(12.0).window(15.2)
    r.checker("white", "tileblue")
    r.name("SMS Cleaning", "#23527f")
    r.phone("phone", 2.7, 7.6, RIGHT * 0.62, h=3.3)
    r.stop("phones", 0.2, 8.0, (2.7, 7.6))
    r.screen("site", -1, 13.6, 5.4, 3.0, 2.55, frame="navy")
    r.stop("site", -0.6, 13.6, (-4.4, 13.6))

    def bottle(c, cap, h=1.6):
        return [lathe([(0, 0), (0.36, 0), (0.42, 0.06), (0.42, h * 0.62), (0.3, h * 0.78), (0.13, h * 0.84), (0.13, h * 0.94), (0, h * 0.94)], c), cylinder(0.17, 0.2, cap, loc=(0, 0, h * 0.92), bevel=0.04), box((0.46, 0.16, 0.12), cap, loc=(-0.12, 0, h * 0.92 + 0.24), bevel=0.04), rounded_slab(0.5, 0.5, 0.05, 0.12, "white", loc=(0, -0.4, h * 0.36), rot=FRONT, bevel=0.015)]

    def bucket(c):
        return [lathe([(0, 0.02), (0.4, 0), (0.52, 0.85), (0.57, 0.86), (0.57, 0.92), (0.49, 0.92), (0.44, 0.5), (0, 0.5)], c), torus(0.5, 0.025, "steel", loc=(0, 0, 0.88), rot=(math.pi / 2 - 0.5, 0, 0), arc=math.pi, major=24)]

    def mop(h=2.6):
        out = [rod((0, 0, 0.3), (0.1, 0.5, h), 0.045, "wood"), rounded_slab(0.6, 0.2, 0.12, 0.05, "accent", loc=(0, 0, 0.24), bevel=0.03)]
        for i in range(11):
            out.append(rod((-0.26 + i * 0.052, 0, 0.28), (-0.4 + i * 0.08, -0.12 + (i % 3) * 0.12, 0.03), 0.04, "cream", verts=8))
        return out

    r.solid += put(bucket("accent"), -3.6, 9.7) + put(mop(), -3.3, 17.6, 0.4) + put(bottle("teal", "white"), 3.7, 13.9, RIGHT) + put(bottle("yellow", "accent", 1.3), 3.5, 15.0, RIGHT)
    r.solid += put([rounded_slab(1.3, 0.85, 0.42, 0.14, "yellow", bevel=0.09), rounded_slab(1.3, 0.85, 0.14, 0.14, "moss", loc=(0, 0, 0.4), bevel=0.05)], 3.3, 16.6, 1.2)
    r.block(-3.6, 9.7, 0.55, 0.55)
    r.block(-3.3, 17.7, 0.45, 0.45)
    r.block(3.65, 14.5, 0.5, 1.05)
    r.block(3.3, 16.6, 0.6, 0.75)
    r.solid += put(shelf(3.2, 3, ("white", "sky", "teal", "cream", "accent"), 5), -W / 2, 7.0, LEFT, 0.0)
    r.block(-W / 2 + 0.2, 7.0, 0.35, 1.7)
    r.bot(-3.3, 19.6, LEFT * 0.7)
    r.bot(3.2, 19.6, RIGHT * 0.7)
    r.stop("part", 0, 18.4, (0, 24))
    r.solid += put(plant(1.6, "white"), -3.8, 21.6)
    return r


def homeroots():
    r = Room("sagewall", "cream", beam="walnut").window(4.1).window(7.3).window(19.4)
    r.planks(("walnut", "walnut2", "walnut3"))
    r.name("HomeRoots", "#f7f2e6")
    r.screen("site", -1, 7.2, 5.4, 3.0, 2.55, frame="wood", rim=0.24)
    r.stop("site", -0.6, 7.2, (-4.4, 7.2))
    # the living room
    r.solid.append(rounded_slab(4.6, 5.4, 0.04, 0.4, "cream", loc=(1.7, 13.4, 0.002), bevel=0.015))
    r.solid.append(rounded_slab(4.1, 4.9, 0.02, 0.35, "blush", loc=(1.7, 13.4, 0.032), bevel=0.006))
    sofa = [
        rounded_slab(3.3, 1.25, 0.4, 0.2, "moss", loc=(0, 0, 0.16), bevel=0.1),
        rounded_slab(3.3, 1.0, 0.36, 0.24, "moss", loc=(0, 0.62, 0.85), rot=(math.pi / 2 - 0.1, 0, 0), bevel=0.13),
        *[rounded_slab(0.36, 1.3, 0.72, 0.16, "moss", loc=(x, 0, 0.14), bevel=0.12) for x in (-1.62, 1.62)],
        *[rounded_slab(1.36, 1.05, 0.24, 0.16, "sage", loc=(x, -0.08, 0.54), bevel=0.1) for x in (-0.71, 0.71)],
        rounded_slab(0.6, 0.6, 0.2, 0.14, "accent", loc=(-1.1, 0.16, 1.05), rot=(math.pi / 2 - 0.3, 0, 0.35), bevel=0.09),
        rounded_slab(0.55, 0.55, 0.2, 0.14, "yellow", loc=(1.1, 0.16, 1.03), rot=(math.pi / 2 - 0.3, 0, -0.35), bevel=0.09),
        *[cylinder(0.05, 0.2, "wood", loc=(x, y, 0), verts=12, bevel=0) for x in (-1.5, 1.5) for y in (-0.45, 0.45)],
    ]
    r.solid += put(sofa, 3.6, 13.4, RIGHT)
    r.block(3.6, 13.4, 0.85, 1.85)
    r.solid += put([cylinder(0.68, 0.1, "wood", loc=(0, 0, 0.48), verts=40, bevel=0.03), *[rod((math.cos(a) * 0.45, math.sin(a) * 0.45, 0), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.5), 0.04, "darkwood", verts=8) for a in (0.5, 2.6, 4.7)], box((0.5, 0.36, 0.06), "teal", loc=(0.1, 0.12, 0.61), rot=(0, 0, 0.3), bevel=0.015), box((0.42, 0.3, 0.05), "cream", loc=(0.08, 0.13, 0.665), rot=(0, 0, 0.1), bevel=0.015), lathe([(0, 0), (0.1, 0), (0.12, 0.16), (0.1, 0.17), (0.09, 0.05), (0, 0.05)], "accent", loc=(-0.3, -0.2, 0.58))], 1.75, 13.4)
    r.block(1.75, 13.4, 0.62, 0.62)
    lamp = [cylinder(0.28, 0.05, "ink", bevel=0.02), rod((0, 0, 0.04), (0, 0, 2.1), 0.03, "ink")]
    r.solid += put(lamp, 3.9, 11.0)
    r.glow += put([lathe([(0.24, 0.42), (0.4, 0), (0.38, 0), (0.22, 0.42)], "lamp", loc=(0, 0, 1.9))], 3.9, 11.0)
    r.lights.append(("point", (3.9, 11.0, 2.1), (0, 0, 0), 0.25, 0.25, 45))
    r.block(3.9, 11.0, 0.3, 0.3)
    for i, (dy, w, h) in enumerate(((-1.35, 1.0, 1.35), (0, 1.15, 1.55), (1.35, 1.0, 1.35))):
        r.screen(f"frame-{i}", 1, 13.4 + dy, w, h, 2.8, frame="wood", rim=0.09)
    r.stop("images", 0.1, 13.4, (3.8, 13.4))
    r.solid += put(shelf(2.8, 4, ("cream", "moss", "accent", "teal", "blush", "sand"), 3), -W / 2, 13.2, LEFT)
    r.block(-W / 2 + 0.2, 13.2, 0.35, 1.5)
    r.solid += put(plant(2.1, "cream"), -3.7, 10.9) + put(plant(1.7, "accent"), 3.8, 16.4) + put(plant(1.5, "yellow"), -3.7, 21.8)
    r.block(-3.7, 10.9, 0.35, 0.35)
    r.block(3.8, 16.4, 0.35, 0.35)
    # a corner to sit and draw
    r.solid += put(table(2.0, 1.0, 0.95), 3.4, 19.4, RIGHT) + put(chair("wood", "accent"), 2.55, 19.4, LEFT)
    for i, c in enumerate(("cream", "sage", "blush", "accent", "teal")):
        r.solid += put([rounded_slab(0.3, 0.22, 0.03, 0.03, c, loc=(-0.6 + i * 0.3, -0.1 + (i % 2) * 0.2, 0.95), rot=(0, 0, i * 0.5), bevel=0.008, segments=1)], 3.4, 19.4, RIGHT)
    r.block(3.1, 19.4, 0.85, 1.05)
    r.bot(-3.2, 18.4, LEFT * 0.75)
    r.stop("part", 0, 18.6, (0, 24))
    return r


def reevu():
    r = Room("terracotta", "olive", trim="cream", beam="darkwood").window(5.2).window(8.6).window(19.6)
    r.checker("cream", "sagewall")
    r.name("Reevu", "#f7f2e6")

    def dining(cloth):
        return [
            cylinder(0.72, 0.07, "wood", loc=(0, 0, 0.92), verts=40, bevel=0.025), cylinder(0.6, 0.02, cloth, loc=(0, 0, 0.985), verts=40, bevel=0.005),
            cylinder(0.07, 0.9, "darkwood", loc=(0, 0, 0.03), bevel=0), cylinder(0.36, 0.06, "darkwood", bevel=0.02),
            *[cylinder(0.2, 0.025, "white", loc=(0, y, 1.0), verts=28, bevel=0.01) for y in (-0.36, 0.36)],
            *[lathe([(0, 0), (0.07, 0), (0.012, 0.03), (0.012, 0.14), (0.07, 0.2), (0.075, 0.32), (0.06, 0.32), (0.05, 0.2), (0, 0.18)], "sky", loc=(0.3, y, 1.0), steps=16) for y in (-0.2, 0.25)],
        ]

    for x, y, c in ((2.9, 5.2, "accent"), (-2.9, 12.0, "yellow"), (2.9, 12.0, "accent"), (-2.9, 18.7, "accent"), (2.9, 18.7, "yellow")):
        r.solid += put(dining(c), x, y) + put(chair("darkwood", c), x, y - 1.0, math.pi) + put(chair("darkwood", c), x, y + 1.0)
        r.block(x, y, 0.72, 1.35)
        r.solid.append(rod((x, y, H), (x, y, 2.75), 0.015, "ink", verts=6))
        r.solid.append(lathe([(0.05, 0.36), (0.12, 0.34), (0.42, 0), (0.4, 0), (0.1, 0.31), (0.05, 0.33)], "olive", loc=(x, y, 2.4)))
        r.glow.append(ball(0.13, "lamp", loc=(x, y, 2.5), detail=2))
        r.lights.append(("point", (x, y, 2.34), (0, 0, 0), 0.2, 0.2, 26))
    r.bot(1.75, 5.2, LEFT)
    r.screen("business", -1, 8.0, 4.9, 3.0, 2.55)
    r.stop("business", -0.5, 8.0, (-4.4, 8.0))
    r.screen("admin", 1, 15.3, 4.9, 3.0, 2.55)
    r.stop("admin", 0.5, 15.3, (4.4, 15.3))
    for i in range(5):
        r.solid += put([star(0.3, "yellow", loc=((i - 2) * 0.72, 0, 0), depth=0.12)], -W / 2, 15.3, LEFT, 2.6)
    r.solid += put(plant(1.5, "cream"), -3.8, 5.0) + put(plant(1.5, "cream"), 3.8, 21.9) + put(plant(1.5, "cream"), -3.8, 21.9)
    r.block(-3.8, 5.0, 0.35, 0.35)
    r.stop("part", 0, 19.2, (0, 24))
    return r


def about():
    r = Room("navywall", "navy", ceiling="night", trim="wood", beam="wood", side=-1).window(3.3).window(10.6)
    r.planks(("walnut", "walnut2", "walnut3"))
    r.runner("accent", "cream")
    r.name("Hi, I'm Hanna", "#f7f2e6")
    r.screen("portrait", -1, 6.6, 2.1, 2.8, 2.55, frame="wood", rim=0.2)
    r.stop("hello", -0.4, 7.1, (-4.4, 6.6))
    # one plaque per job and degree
    for i in range(3):
        r.screen(f"job-{i}", 1, 8.6 + i * 2.35, 2.05, 1.25, 2.9, frame="wood", rim=0.09)
    for i in range(2):
        r.screen(f"study-{i}", 1, 9.75 + i * 2.35, 2.05, 1.0, 1.5, frame="wood", rim=0.09)
    r.stop("path", 0.4, 11.0, (4.4, 11.0))
    # telescope, looking out through the roof
    scope = [
        *[rod((0, 0, 1.5), (math.cos(a) * 0.75, math.sin(a) * 0.75, 0), 0.05, "darkwood") for a in (0.3, 2.4, 4.5)],
        ball(0.16, "yellow", loc=(0, 0, 1.52)),
        cylinder(0.24, 1.7, "cream", loc=(0, 0.75, 1.02), rot=(0.95, 0, 0), verts=32, bevel=0.03),
        cylinder(0.3, 0.28, "accent", loc=(0, -0.55, 1.96), rot=(0.95, 0, 0), verts=32, bevel=0.04),
        cylinder(0.12, 0.3, "yellow", loc=(0, 0.95, 0.87), rot=(0.95, 0, 0), verts=24, bevel=0.03),
    ]
    r.solid += put(scope, -3.1, 3.3, 0.7)
    r.block(-3.1, 3.3, 0.8, 0.8)
    r.solid += put(shelf(4.6, 5, ("cream", "accent", "yellow", "teal", "sage", "blush"), 9), -W / 2, 16.4, LEFT)
    r.block(-W / 2 + 0.2, 16.4, 0.35, 2.4)
    r.stop("tools", -0.6, 16.4, (-4.2, 16.4))
    r.sign("Toolkit", -1, 16.4, 3.75, 0.55, "#ffc777")
    r.sign("So far", 1, 10.95, 4.0, 0.5, "#ffc777")
    r.solid += put(table(2.2, 1.0, 0.95), 3.45, 18.0, RIGHT) + put(chair("wood", "accent"), 2.55, 18.0, LEFT)
    r.solid += put([rounded_slab(1.0, 0.66, 0.06, 0.06, "ink", loc=(0, 0.2, 1.42), rot=(math.pi / 2 - 0.15, 0, 0), bevel=0.02), rounded_slab(1.0, 0.6, 0.05, 0.05, "steel", loc=(0, -0.18, 0.95), bevel=0.015), cylinder(0.09, 0.2, "accent", loc=(0.75, -0.1, 0.95), verts=20, bevel=0.02)], 3.45, 18.0, RIGHT)
    r.screens.append({"id": "now", "x": 3.45 + 0.13, "y": 1.425, "z": -18.0, "turn": RIGHT, "w": 0.9, "h": 0.56, "r": 0.03, "tilt": -0.15})
    r.block(3.1, 18.0, 0.85, 1.15)
    r.stop("now", 0.8, 19.4, (3.4, 18.0))
    r.solid += put(plant(1.7, "yellow"), -3.8, 21.8) + put(plant(1.7, "accent"), 3.8, 21.8)
    rnd = kit.seeded(4)
    for _ in range(90):
        x, y = rnd.uniform(-4.3, 4.3), rnd.uniform(0.3, L - 0.3)
        if abs(x) > 1.9:
            r.glow.append(ball(rnd.uniform(0.012, 0.035), "lamp", loc=(x, y, H - 0.02), detail=1))
    return r


ROOMS = {f.__name__: lambda f=f: f().close() for f in (robostars, thebooker, sms, homeroots, reevu, about)}


def materials():
    for name, color in {
        "tile": "#e6dcc4", "tile2": "#d6cbb0", "tileblue": "#b9d9e2", "paleblue": "#d6e8ea", "blush": "#e8c3a8", "sagewall": "#b4bd90", "terracotta": "#c9714a",
        "navywall": "#35506b", "night": "#1b2c40", "oak": "#c89a6a", "oak2": "#bd8d5d", "oak3": "#d2a677", "walnut": "#96694a", "walnut2": "#8a5e41", "walnut3": "#a27553",
        "mirror": "#cfe0dd", "lamp": "#ffe9c2",
    }.items():
        mat(name, color)
