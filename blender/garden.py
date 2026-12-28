"""What grows and stands along the walk: trees with real leaves, bushes, reeds, stones, benches and signs.

Painted in the vertices like the sky (sky.py). The leaves are single folded blades scattered over a soft
core. They're lit as if they were the crown itself, so a tree reads as one round thing with a ragged edge.
"""

import math
import random

import bpy
from mathutils import Vector

import kit
import sky
from kit import ball, box, cylinder, join, lathe, linear, mat, prism, rod, torus

GREENS = ("#2f4a26", "#5f8a3a", "#a9c65a")
FRESH = ("#3a5526", "#7fa03f", "#cddb74")
NEEDLES = ("#1c3a2c", "#2f6544", "#7fa866")
AUTUMN = ("#7c2f16", "#d8642a", "#ffb347")
BLOSSOM = ("#a5566c", "#f09fb4", "#ffe3e6")


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Soup:
    """Triangles with their own normals and colours, turned into one mesh at the end."""

    def __init__(self):
        self.at, self.normals, self.colors = [], [], []

    def tri(self, points, normals, colors):
        # always facing the way it's lit
        a, b, c = points
        if (Vector(b) - Vector(a)).cross(Vector(c) - Vector(a)).dot(Vector(normals[0])) < 0:
            points, normals, colors = [a, c, b], [normals[0], normals[2], normals[1]], [colors[0], colors[2], colors[1]]
        self.at += [tuple(p) for p in points]
        self.normals += [tuple(n) for n in normals]
        self.colors += colors

    def add(self, ob, color):
        """Takes over an object, coloured by color(position, normal)."""
        me = ob.data
        me.calc_loop_triangles()
        for t in me.loop_triangles:
            ps = [ob.matrix_world @ me.vertices[v].co for v in t.vertices]
            ns = [Vector(me.corner_normals[i].vector) for i in t.loops]
            self.tri(ps, ns, [color(p, n) for p, n in zip(ps, ns)])
        bpy.data.objects.remove(ob)

    def mesh(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.at, [], [(i, i + 1, i + 2) for i in range(0, len(self.at), 3)])
        shade = me.color_attributes.new(name="shade", type="FLOAT_COLOR", domain="CORNER")
        for i, c in enumerate(self.colors):
            shade.data[i].color = (*c[:3], 1.0)
        me.shade_smooth()
        me.normals_split_custom_set(self.normals)
        me.color_attributes.active_color = me.color_attributes["shade"]
        me.materials.append(mat("sky_paint", "#ffffff"))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def melt(parts, voxel, keep):
    ob = join(parts, "core")
    m = ob.modifiers.new("remesh", "REMESH")
    m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", voxel, True
    s = ob.modifiers.new("smooth", "SMOOTH")
    s.factor, s.iterations = 0.5, 4
    d = ob.modifiers.new("decimate", "DECIMATE")
    d.ratio = keep
    kit.apply_modifiers(ob)
    return ob


def crown(soup, core, tones, count, leaf, rng, droop=0.25, odd=None):
    """Paints the core dark, then covers it in leaves: light on top, deep green underneath."""
    dark, mid, light = (linear(c) for c in tones)
    me = core.data
    zs = [v.co.z for v in me.vertices]
    low, high = min(zs), max(zs)

    def tone(p, n, extra=0.0):
        k = 0.5 * (p.z - low) / (high - low) + 0.5 * (0.5 + 0.5 * n.z) + extra
        return mix(mix(dark, mid, smooth(0.05, 0.52, k)), light, smooth(0.5, 1.02, k))

    me.calc_loop_triangles()
    tris = [([me.vertices[v].co.copy() for v in t.vertices], [Vector(me.vertices[v].normal) for v in t.vertices], t.area) for t in me.loop_triangles]
    total, start, step = sum(t[2] for t in tris), rng.random(), 0
    # evenly over the surface, so there are no bald spots
    edge, at = 0.0, (start * total) / count
    for ps, ns, area in tris:
        edge += area
        while at < edge and step < count:
            step += 1
            at += total / count
            u, v = rng.random(), rng.random()
            if u + v > 1:
                u, v = 1 - u, 1 - v
            p = ps[0] + (ps[1] - ps[0]) * u + (ps[2] - ps[0]) * v
            n = (ns[0] * (1 - u - v) + ns[1] * u + ns[2] * v).normalized()
            wild = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
            along = wild - n * wild.dot(n)
            along = (along.normalized() * 0.75 + n * 0.62 + Vector((0, 0, -droop))).normalized()
            side = along.cross(n)
            side = (side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))) * leaf * rng.uniform(0.26, 0.36)
            long = along * leaf * rng.uniform(0.75, 1.25)
            root = p - n * leaf * 0.12
            belly = root + long * 0.48 + n * leaf * 0.09
            c = tone(p, n, rng.uniform(-0.16, 0.16))
            if odd and rng.random() < odd[1]:
                c = mix(c, linear(odd[0]), 0.7)
            tip = mix(c, light, 0.22)
            lit = (n * 0.8 + along * 0.2 + Vector((0, 0, 0.12))).normalized()
            for a, b, ca, cb in ((belly - side, root + long, c, tip), (root + long, belly + side, tip, c)):
                soup.tri([root, a, b], [lit] * 3, [mix(c, dark, 0.35), ca, cb])
    core.data = me
    soup.add(core, lambda p, n: mix(tone(p, n), dark, 0.55))


def bark(tone, stripe=None):
    a, b = linear(tone), linear(stripe or tone)

    def paint(p, n):
        k = 0.62 + 0.38 * smooth(-0.6, 0.6, n.x * 0.6 - n.y * 0.5 + n.z * 0.3)
        if stripe and math.sin(p.z * 95 + math.sin(p.x * 60) * 2) > 0.72:
            return mix((0, 0, 0, 1), b, k)
        return mix((0, 0, 0, 1), a, k)

    return paint


def trunk(r, h, branches=(), verts=9):
    outline = [(r * 2.1, -0.02), (r * 1.35, 0.03), (r, 0.09), (r * 0.82, h * 0.6), (r * 0.66, h), (0, h)]
    return [lathe(outline, "wood", steps=verts, sharp=180)] + [rod(a, b, r * 0.5, "wood", verts=6) for a, b in branches]


def tree_oak():
    rng, soup = random.Random(3), Soup()
    blobs = [(0, 0, 0.55, 0.2), (0.17, 0.03, 0.47, 0.15), (-0.17, -0.02, 0.49, 0.155), (0.03, 0.17, 0.48, 0.145), (0, -0.17, 0.46, 0.15), (0.08, -0.05, 0.69, 0.13), (-0.08, 0.07, 0.66, 0.125)]
    crown(soup, melt([ball(r, "leaf", (x, y, z), detail=3) for x, y, z, r in blobs], 0.035, 0.22), GREENS, 620, 0.088, rng)
    soup.add(join(trunk(0.042, 0.42, [((0, 0, 0.24), (0.14, 0.02, 0.44)), ((0, 0, 0.27), (-0.13, -0.02, 0.45))]), "t"), bark("#7b5638"))
    return soup.mesh("tree_oak")


def tree_maple():
    rng, soup = random.Random(5), Soup()
    blobs = [(0, 0, 0.56, 0.2), (0.12, 0.05, 0.44, 0.15), (-0.12, 0.04, 0.45, 0.15), (0.01, -0.13, 0.46, 0.15), (0, 0, 0.73, 0.13)]
    crown(soup, melt([ball(r, "accent", (x, y, z), detail=3) for x, y, z, r in blobs], 0.035, 0.22), AUTUMN, 560, 0.09, rng, odd=("#e9c14a", 0.12))
    soup.add(join(trunk(0.036, 0.42, [((0, 0, 0.25), (0.1, -0.05, 0.43))]), "t"), bark("#6a4630"))
    return soup.mesh("tree_maple")


def tree_blossom():
    rng, soup = random.Random(8), Soup()
    blobs = [(0.05, 0, 0.53, 0.17), (0.21, 0.04, 0.5, 0.13), (-0.16, -0.03, 0.52, 0.15), (-0.02, 0.16, 0.5, 0.13), (0.02, -0.16, 0.48, 0.13), (-0.04, 0.02, 0.65, 0.12)]
    crown(soup, melt([ball(r, "white", (x, y, z), detail=3) for x, y, z, r in blobs], 0.035, 0.22), BLOSSOM, 640, 0.074, rng, droop=0.1, odd=("#ffffff", 0.2))
    soup.add(join(trunk(0.034, 0.36, [((0, 0, 0.2), (0.18, 0.03, 0.44)), ((0, 0, 0.22), (-0.15, -0.02, 0.46)), ((0, 0, 0.24), (0, 0.13, 0.44))]), "t"), bark("#5b4038"))
    return soup.mesh("tree_blossom")


def tree_poplar():
    rng, soup = random.Random(13), Soup()
    blobs = [(0, 0, 0.3, 0.1), (0.02, 0, 0.42, 0.125), (-0.015, 0.01, 0.55, 0.125), (0.01, -0.01, 0.68, 0.108), (0, 0, 0.8, 0.08), (0, 0, 0.89, 0.045)]
    crown(soup, melt([ball(r, "sage", (x, y, z), detail=3) for x, y, z, r in blobs], 0.03, 0.25), FRESH, 520, 0.075, rng, droop=-0.45)
    soup.add(join(trunk(0.03, 0.3), "t"), bark("#d9d2c0", "#5a5348"))
    return soup.mesh("tree_poplar")


def tree_pine():
    """Skirts of needles hanging from a pole, wide at the bottom."""
    rng, soup = random.Random(21), Soup()
    dark, mid, light = (linear(c) for c in NEEDLES)
    tiers = [(0.13, 0.255, 0.2), (0.27, 0.215, 0.19), (0.41, 0.172, 0.18), (0.54, 0.128, 0.16), (0.66, 0.082, 0.15)]
    for z, r, h in tiers:
        core = lathe([(r * 0.8, z + 0.01), (r * 0.45, z + h * 0.5), (0.012, z + h), (0, z + h)], "moss", steps=12, sharp=180)
        soup.add(core, lambda p, n, z=z, h=h: mix(dark, mid, 0.25 * (p.z - z) / h))
        for row, (k, n_row) in enumerate(((1.0, 26), (0.74, 20), (0.46, 13))):
            n_row = max(7, int(n_row * (0.45 + r * 2.2)))
            for i in range(n_row):
                a = (i + rng.uniform(-0.3, 0.3) + row * 0.5) / n_row * math.tau
                out = Vector((math.cos(a), math.sin(a), 0))
                top = out * r * (k - 0.42 if k > 0.5 else 0.02) + Vector((0, 0, z + h * (1.12 - k * 0.72)))
                tip = out * r * k * rng.uniform(0.94, 1.12) + Vector((0, 0, z + h * (0.62 - k * 0.68) - rng.uniform(0, 0.02)))
                side = Vector((-out.y, out.x, 0)) * r * 0.2 * rng.uniform(0.85, 1.2)
                belly = top.lerp(tip, 0.62) + Vector((0, 0, 0.014))
                lit = (out * 0.72 + Vector((0, 0, 0.7))).normalized()
                c = mix(dark, mid, 0.35 + 0.4 * (z / 0.7) + rng.uniform(-0.15, 0.2))
                end = mix(c, light, 0.55)
                soup.tri([top, belly - side, tip], [lit] * 3, [mix(c, dark, 0.6), c, end])
                soup.tri([top, tip, belly + side], [lit] * 3, [mix(c, dark, 0.6), end, c])
    soup.add(join(trunk(0.034, 0.3), "t"), bark("#5d4230"))
    return soup.mesh("tree_pine")


def bush(name, tones, odd, seed):
    rng, soup = random.Random(seed), Soup()
    blobs = [(0, 0, 0.13, 0.17), (0.17, 0.03, 0.09, 0.13), (-0.16, 0.04, 0.1, 0.13), (0.03, -0.14, 0.08, 0.12)]
    crown(soup, melt([ball(r, "leaf", (x, y, z), detail=3) for x, y, z, r in blobs], 0.035, 0.2), tones, 300, 0.085, rng, droop=0.0, odd=odd)
    return soup.mesh(name)


def reeds():
    """Cattails for the edge of the lake."""
    rng, soup = random.Random(4), Soup()
    dark, light = linear("#4c6b35"), linear("#b9c86a")
    for i in range(26):
        a, r = rng.uniform(0, math.tau), rng.uniform(0, 0.12)
        foot, tall = Vector((math.cos(a) * r, math.sin(a) * r, 0)), rng.uniform(0.34, 0.62)
        lean = Vector((math.cos(a), math.sin(a), 0)) * rng.uniform(0.04, 0.2)
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.014
        knee, tip = foot + lean * 0.35 + Vector((0, 0, tall * 0.6)), foot + lean + Vector((0, 0, tall))
        up = Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, 0.8)).normalized()
        k = mix(dark, light, rng.uniform(0.4, 0.8))
        soup.tri([foot - side, foot + side, knee + side], [up] * 3, [dark, dark, k])
        soup.tri([foot - side, knee + side, knee - side], [up] * 3, [dark, k, k])
        soup.tri([knee - side, knee + side, tip], [up] * 3, [k, k, light])
    for x, y, h in ((0.03, 0.02, 0.6), (-0.06, 0.04, 0.52), (0.05, -0.06, 0.47)):
        soup.add(rod((x, y, 0), (x * 1.3, y * 1.3, h), 0.006, "moss", verts=5), bark("#6d8440"))
        soup.add(cylinder(0.02, 0.1, "wood", (x * 1.3, y * 1.3, h - 0.03), verts=8, bevel=0.008), bark("#7a4a2a"))
    return soup.mesh("reeds")


def mushrooms():
    parts = []
    for x, y, h, r in ((0, 0, 0.16, 0.1), (0.12, 0.05, 0.1, 0.066), (-0.08, 0.09, 0.075, 0.05)):
        parts += [
            cylinder(r * 0.3, h, "cream", (x, y, 0), top=r * 0.22, verts=10, bevel=0),
            lathe([(r * 0.3, 0), (r * 0.98, 0.0), (r, r * 0.14), (r * 0.78, r * 0.56), (r * 0.4, r * 0.8), (0, r * 0.88)], "brick", (x, y, h - r * 0.1), steps=16, sharp=70),
        ]
        for i in range(6):
            a, t = i * 2.4, 0.35 + (i % 3) * 0.2
            parts.append(ball(r * 0.13, "white", (x + math.cos(a) * r * t * 1.05, y + math.sin(a) * r * t * 1.05, h - r * 0.1 + r * (0.9 - t * t * 0.75)), scale=(1, 1, 0.6), detail=1))
    return join(parts, "mushrooms")


def stone(name, seed, flat):
    rng = random.Random(seed)
    parts = [ball(0.1 * rng.uniform(0.8, 1.2), "stone", (rng.uniform(-0.07, 0.07), rng.uniform(-0.05, 0.05), 0.02), scale=(1.2, 0.9, flat), detail=2) for _ in range(3)]
    ob = melt(parts, 0.03, 0.3)
    ob.name = name
    for v in ob.data.vertices:
        v.co += Vector((math.sin(v.co.y * 40), math.sin(v.co.z * 37 + 1), math.sin(v.co.x * 43 + 2))) * 0.005
    return ob


def log():
    along = (math.radians(90), 0, 0)
    parts = [cylinder(0.085, 0.52, "darkwood", (0, 0.26, 0.075), along, verts=16, bevel=0.012), cylinder(0.07, 0.525, "sand", (0, 0.2625, 0.075), along, verts=16, bevel=0)]
    parts += [torus(0.045, 0.004, "wood", (0, s * 0.2628, 0.075), along, major=16, minor=5) for s in (1, -1)]
    parts += [rod((0.05, 0.05, 0.12), (0.13, 0.08, 0.2), 0.022, "darkwood", verts=8), ball(0.075, "sage", (-0.02, -0.08, 0.145), scale=(0.9, 1.7, 0.32), detail=2), ball(0.05, "leaf", (0.03, 0.14, 0.15), scale=(0.9, 1.3, 0.35), detail=2)]
    return join(parts, "log")


def bench():
    parts = [box((0.5, 0.05, 0.022), "wood", (0, -0.06 + 0.06 * i, 0.15), bevel=0.008, segments=2) for i in range(3)]
    parts += [box((0.5, 0.02, 0.05), "wood", (0, 0.098 + 0.012 * i, 0.215 + 0.066 * i), (math.radians(-12), 0, 0), bevel=0.008, segments=2) for i in range(2)]
    for s in (1, -1):
        parts += [
            rod((s * 0.19, -0.06, 0), (s * 0.19, -0.05, 0.14), 0.013, "teal", verts=8),
            rod((s * 0.19, 0.08, 0), (s * 0.19, 0.12, 0.31), 0.013, "teal", verts=8),
            rod((s * 0.19, -0.075, 0.135), (s * 0.19, 0.1, 0.135), 0.011, "teal", verts=8),
        ]
    return join(parts, "bench")


def signpost():
    parts = [cylinder(0.02, 0.5, "darkwood", verts=10, bevel=0.004), ball(0.028, "accent", (0, 0, 0.515), detail=2)]
    arrow = [(-0.13, -0.038), (0.1, -0.038), (0.155, 0), (0.1, 0.038), (-0.13, 0.038)]
    for z, turn, c in ((0.42, 12, "cream"), (0.33, 196, "teal"), (0.24, 40, "yellow")):
        b = prism(arrow, 0.018, c, bevel=0.006)
        kit.place(b, (0.03, 0, 0), (math.radians(90), 0, 0))
        kit.place(b, (0, 0, z), (0, 0, math.radians(turn)))
        parts.append(b)
    return join(parts, "signpost")


def fence():
    parts = [box((0.045, 0.045, 0.26), "cream", (x, 0, 0.12), bevel=0.012, segments=2) for x in (-0.2, 0.2)]
    parts += [box((0.52, 0.018, 0.04), "cream", (0, -0.02, z), (0, math.radians(t), 0), bevel=0.007, segments=2) for z, t in ((0.1, 1.5), (0.18, -1.5))]
    return join(parts, "fence")


def lamp():
    parts = [
        lathe([(0.05, 0), (0.05, 0.02), (0.034, 0.045), (0.02, 0.09), (0.0135, 0.16), (0.0125, 0.5), (0.02, 0.515), (0.034, 0.525), (0.034, 0.535), (0, 0.535)], "teal", steps=14, sharp=50),
        torus(0.02, 0.006, "accent", (0, 0, 0.17), major=14, minor=6),
        lathe([(0.0, 0.7), (0.012, 0.692), (0.02, 0.672), (0.052, 0.655), (0.05, 0.645), (0, 0.645)], "teal", steps=16, sharp=40),
    ]
    glow = ball(0.062, "glow", (0, 0, 0.592), detail=3)
    glow.name = "lamp_glow"
    return join(parts, "lamp"), glow


def lilypads():
    parts = []
    for x, y, r, t in ((0, 0, 0.13, 20), (0.2, 0.06, 0.09, 130), (0.06, 0.2, 0.075, 250)):
        disc = [(0, 0)] + [(math.cos(math.radians(t + a)) * r, math.sin(math.radians(t + a)) * r) for a in range(18, 343, 27)]
        parts.append(prism(disc, 0.012, "moss", (x, y, 0), bevel=0.004, segments=1))
    for i in range(8):
        a = i / 8 * math.tau
        parts.append(ball(0.036, "white", (0.2 + math.cos(a) * 0.03, 0.06 + math.sin(a) * 0.03, 0.032), scale=(1, 0.5, 0.5), rot=(0, math.radians(-35), a), detail=1))
    parts.append(ball(0.018, "yellow", (0.2, 0.06, 0.04), detail=1))
    return join(parts, "lilypads")


def build():
    leafy = [tree_oak(), tree_maple(), tree_blossom(), tree_poplar(), tree_pine(), bush("bush", GREENS, None, 2), bush("bush_bloom", FRESH, ("#ffd1dc", 0.2), 6), reeds()]
    post, glow = lamp()
    solid = [mushrooms(), stone("stone_a", 1, 0.75), stone("stone_b", 9, 0.55), log(), bench(), signpost(), fence(), post, lilypads()]
    # The trees all stand in the same spot; they'd put everything else in the dark.
    for ob in leafy + [glow]:
        ob.hide_render = True
    sky.shade_into_vertices(solid, depth=0.25)
    for ob in leafy + [glow]:
        ob.hide_render = False
    glow.data.materials.clear()
    glow.data.materials.append(mat("glow"))
    return leafy + solid + [glow]


def show():
    m = mat("sky_paint")
    c = m.node_tree.nodes.new("ShaderNodeVertexColor")
    c.layer_name = "shade"
    m.node_tree.links.new(c.outputs["Color"], next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    rows = [("tree_oak", "tree_maple", "tree_blossom", "tree_poplar", "tree_pine"), ("bush", "bush_bloom", "reeds", "mushrooms", "stone_a", "stone_b"), ("log", "bench", "signpost", "fence", "lamp", "lilypads")]
    for row, names in enumerate(rows):
        for i, name in enumerate(names):
            ob = bpy.data.objects[name]
            ob.location = ((i - (len(names) - 1) / 2) * (0.78 if row == 0 else 0.66), 0.9 - row * 0.9, 0)
            ob.rotation_euler = (0, 0, math.radians(25))
    bpy.data.objects["lamp_glow"].location = bpy.data.objects["lamp"].location
