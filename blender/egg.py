"""The easter egg: a small flying saucer, and the cow it is taking home.

Painted in the vertices like everything else in the sky (see sky.py). The glass and the lights are
separate pieces, because three.js gives them their own materials.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import kit
import sky
from kit import ball, join, lathe, mat, rod, seeded, torus

LIGHTS = 10
HATCH = -0.165  # where the lens sits
SEAT = 0.135  # where the glass sits


def materials():
    mat("pink", "#ec9f94")
    mat("patch", "#5b3a26")
    mat("alien", "#9ccb5c")
    mat("night", "#1c1f17")


# ---------------------------------------------------------------- shapes


def puff(size, material, loc=(0, 0, 0), rot=(0, 0, 0), power=2.6, cuts=4, name="puff"):
    """Somewhere between a ball (power 2) and a box (power 5 or so), with an even mesh."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        d = Vector([math.tan(c * math.pi / 4) for c in v.co])  # spreads the points evenly
        d /= sum(abs(c) ** power for c in d) ** (1 / power)
        v.co = Vector((d.x * size[0], d.y * size[1], d.z * size[2])) / 2
    return kit.place(kit.link(name, bm, material), loc, rot)


def button(r, h, material, loc, toward, stretch=1.0, steps=14, rings=2, base=0.4):
    """A shallow dome facing `toward`: eyes, nostrils and lights. `stretch` makes it taller."""
    arc = [math.pi / 2 * i / rings for i in range(rings)]
    ob = lathe([(r, -h * base), *((r * math.cos(a), h * math.sin(a)) for a in arc), (0, h)], material, steps=steps, sharp=180)
    turn = Vector(toward).to_track_quat("Z", "Y").to_matrix().to_4x4()
    ob.data.transform(Matrix.Translation(Vector(loc)) @ turn @ Matrix.Diagonal((1, stretch, 1, 1)))
    return ob


def tube(points, radii, material, sides=8, name="tube"):
    """A bent, tapering tube through the points, closed at both ends."""
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    rings, side = [], None
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = along.orthogonal() if side is None else side - along * side.dot(along)
        side.normalize()
        up = along.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a)) * radii[i]) for a in (math.tau * k / sides for k in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return kit.link(name, bm, material)


def skin(ob):
    """Finds the point on a shape in some direction from its middle, a little above the surface, and which way is out."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(bm)
    middle = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    bm.free()

    def at(toward, lift=0.0):
        hit, out, _, _ = tree.ray_cast(middle, Vector(toward).normalized())
        return hit + out * lift, out

    return at


def spot(on, toward, size, material, seed, lift=0.011, steps=16):
    """A blot of paint that follows the shape it is on. `toward` points at it from the middle of the shape."""
    at = skin(on)
    rng = seeded(seed)
    waves = [(n, rng.uniform(0.06, 0.13), rng.uniform(0, math.tau)) for n in (2, 3)]
    out = Vector(toward).normalized()
    u = out.orthogonal().normalized()
    w = out.cross(u)
    bm = bmesh.new()

    def ring(count, far, h):
        found = []
        for i in range(count):
            a = math.tau * i / count
            r = size * far * (1 + sum(k * math.sin(n * a + s) for n, k, s in waves))
            found.append(bm.verts.new(at(out + (u * math.cos(a) + w * math.sin(a)) * r, h)[0]))
        return found

    centre = bm.verts.new(at(out, lift)[0])
    inner, edge, under = ring(steps // 2, 0.55, lift), ring(steps, 1.0, lift * 0.8), ring(steps, 1.05, -0.01)
    for i in range(steps // 2):
        j = (i + 1) % (steps // 2)
        a, b, c = edge[2 * i], edge[2 * i + 1], edge[(2 * i + 2) % steps]
        for f in ((centre, inner[i], inner[j]), (inner[i], a, b), (inner[i], b, inner[j]), (inner[j], b, c)):
            bm.faces.new(f)
    for i in range(steps):
        j = (i + 1) % steps
        bm.faces.new((edge[i], under[i], under[j], edge[j]))
    return kit.link("spot", bm, material)


def covered(face, tree, rays=80):
    """Whether nothing can look at any part of this face."""
    up = face.normal
    ways = []
    for i in range(rays):
        z = 1 - (2 * i + 1) / rays
        d = Vector((math.cos(i * 2.39996) * math.sqrt(1 - z * z), math.sin(i * 2.39996) * math.sqrt(1 - z * z), z))
        if d.dot(up) > 0.05:
            ways.append(d)
    c = [v.co for v in face.verts]
    middle = face.calc_center_median()
    for a, b in zip(c, c[1:] + c[:1]):
        for s, t in ((0.5, 0.5), (0.02, 0.96), (0.25, 0.73), (0.49, 0.49), (0.73, 0.25), (0.25, 0.4), (0.4, 0.25), (0.1, 0.1)):
            p = middle + (a - middle) * s + (b - middle) * t + up * 1e-4
            if any(tree.ray_cast(p, d)[0] is None for d in ways):
                return False
    return True


def unbury(ob, least=0.3):
    """Points hidden inside another part are baked black, and that smears out onto what can be seen.
    They take the shade of their neighbours instead, and whatever is hidden altogether goes."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    layer = bm.loops.layers.float_color["shade"]
    bm.verts.ensure_lookup_table()
    paint = [Vector(v.link_loops[0][layer]).xyz for v in bm.verts]
    seen = set()
    for first in bm.verts:
        if first.index in seen:
            continue
        part, queue = [], [first]
        seen.add(first.index)
        while queue:
            v = queue.pop()
            part.append(v)
            for o in (e.other_vert(v) for e in v.link_edges):
                if o.index not in seen:
                    seen.add(o.index)
                    queue.append(o)
        full = max(paint[v.index].length for v in part)
        dark = {v for v in part if paint[v.index].length < full * least}
        while dark:
            fixed = {}
            for v in dark:
                near = [paint[o.index] for o in (e.other_vert(v) for e in v.link_edges) if o not in dark]
                if near:
                    fixed[v] = sum(near, Vector((0, 0, 0))) / len(near)
            if not fixed:
                break
            for v, c in fixed.items():
                paint[v.index] = c
            dark -= fixed.keys()
    for v in bm.verts:
        for loop in v.link_loops:
            loop[layer] = (*paint[v.index], 1.0)
    tree = BVHTree.FromBMesh(bm)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if covered(f, tree)], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


# ---------------------------------------------------------------- saucer


def pilot():
    """Shoulders up, waving."""
    head = puff((0.27, 0.225, 0.2), "alien", (0, -0.01, 0.293), power=2.2, cuts=4)
    face = skin(head)
    smile = [face((x, -1, z), 0.002)[0] for x, z in ((-0.4, -0.42), (-0.22, -0.53), (0, -0.57), (0.22, -0.53), (0.4, -0.42))]
    parts = [
        head,
        lathe([(0.13, 0.11), (0.125, 0.145), (0.09, 0.185), (0.04, 0.2), (0, 0.2)], "accent", steps=16, sharp=180),
        tube([(-0.09, -0.01, 0.15), (-0.14, -0.04, 0.185), (-0.165, -0.055, 0.235)], (0.028, 0.026, 0.024), "accent", sides=8),
        ball(0.036, "alien", (-0.17, -0.06, 0.265), detail=2),
        tube(smile, (0.004, 0.0065, 0.007, 0.0065, 0.004), "night", sides=5),
    ]
    for s in (1, -1):
        parts += [
            button(0.044, 0.022, "night", (s * 0.061, -0.103, 0.293), (s * 0.45, -1, 0.05), stretch=1.3, rings=3),
            button(0.014, 0.008, "white", (s * 0.061 + 0.012, -0.123, 0.316), (s * 0.3, -1, 0.3), steps=8),
            rod((s * 0.05, 0, 0.375), (s * 0.075, 0, 0.42), 0.009, "alien", verts=6),
            ball(0.021, "accent", (s * 0.077, 0, 0.425), detail=2),
        ]
    return parts


def saucer():
    steps = 44
    parts = [
        lathe([(0, HATCH + 0.012), (0.125, HATCH + 0.012), (0.14, -0.19), (0.225, -0.18)], "steel", steps=steps, sharp=50),
        # no points where the feet go: the shade under them would spread
        lathe([(0.225, -0.18), (0.375, -0.115)], "steel", steps=steps, sharp=50),
        lathe([(0.375, -0.115), (0.405, -0.093)], "accent", steps=steps, sharp=50),
        lathe([(0.405, -0.093), (0.455, -0.04)], "steel", steps=steps, sharp=50),
        lathe([(0.455, 0.04), (0.415, 0.073), (0.38, 0.091)], "white", steps=steps, sharp=50),
        lathe([(0.38, 0.091), (0.35, 0.104)], "accent", steps=steps, sharp=50),
        lathe([(0.35, 0.104), (0.28, 0.127), (0.215, 0.135), (0.205, 0.115), (0, 0.115)], "white", steps=steps, sharp=50),
        torus(0.448, 0.048, "teal", major=steps, minor=10),
        torus(0.232, 0.024, "accent", (0, 0, SEAT), major=32, minor=8),
        torus(0.145, 0.024, "teal", (0, 0, -0.19), major=28, minor=8),
    ]
    for i in range(3):
        a = math.radians(90 + 120 * i)
        parts.append(lathe([(0.062, 0.05), (0.06, 0.0), (0.047, -0.035), (0.02, -0.05), (0, -0.052)], "accent", (math.cos(a) * 0.3, math.sin(a) * 0.3, -0.155), steps=14, sharp=180))
    return join(parts + pilot(), "ufo")


def glass():
    n, r = 7, 0.235
    outline = [(r * math.cos(math.pi / 2 * (i / n)) ** 0.85 if i < n else 0, SEAT + 0.33 * math.sin(math.pi / 2 * (i / n))) for i in range(n + 1)]
    return join([lathe(outline, "bubble", steps=32, sharp=180)], "ufo_dome")


def lights():
    parts = [lathe([(0.118, HATCH + 0.015), (0.11, HATCH - 0.005), (0.07, HATCH - 0.018), (0, HATCH - 0.024)], "glow", steps=24, sharp=180)]
    for i in range(LIGHTS):
        a = math.tau * (i + 0.5) / LIGHTS
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append(button(0.035, 0.021, "glow", out * 0.499, out, steps=12, base=1.5))
    return join(parts, "ufo_glow")


# ---------------------------------------------------------------- cow


def cow():
    """Not happy about any of this."""
    body = puff((0.46, 0.6, 0.43), "cream", (0, 0.09, 0.42), power=2.8, cuts=5)
    head = puff((0.34, 0.28, 0.33), "cream", (0, -0.26, 0.63), power=2.7, cuts=4)
    muzzle = puff((0.37, 0.2, 0.2), "pink", (0, -0.4, 0.535), power=3.2, cuts=3)
    nose = skin(muzzle)
    parts = [
        body,
        head,
        muzzle,
        button(0.031, 0.01, "night", *nose((0, -1, -0.42), 0.003), stretch=1.15, steps=12, rings=1, base=1.2),
        spot(body, (1, 0.35, 0.45), 0.62, "patch", 3),
        spot(body, (-1, -0.45, 0.35), 0.5, "patch", 8),
        spot(body, (-0.7, 0.9, 0.5), 0.42, "patch", 5),
        spot(head, (0.95, -0.35, 0.35), 0.75, "patch", 6),
        puff((0.2, 0.2, 0.13), "pink", (0, 0.2, 0.215), power=2.2, cuts=2),
        tube([(0, 0.35, 0.55), (0, 0.41, 0.575), (0.003, 0.448, 0.63), (0.012, 0.458, 0.69), (0.03, 0.44, 0.76)], (0.03, 0.024, 0.02, 0.018, 0.017), "cream", sides=6),
        ball(0.05, "patch", (0.035, 0.435, 0.8), scale=(0.85, 0.85, 1.3), detail=2),
        torus(0.165, 0.022, "accent", (0, -0.17, 0.5), (math.radians(62), 0, 0), major=14, minor=5),
        lathe([(0, 0.05), (0.03, 0.045), (0.042, 0.015), (0.047, -0.03), (0.06, -0.05), (0, -0.05)], "yellow", (0, -0.27, 0.335), steps=10, sharp=60),
        ball(0.02, "darkwood", (0, -0.27, 0.283), detail=1),
        ball(0.055, "patch", (0.005, -0.31, 0.79), scale=(1.15, 1.3, 0.75), rot=(math.radians(20), 0, math.radians(-25)), detail=2),  # a fringe
    ]
    for s in (1, -1):
        eye = Vector((s * 0.083, -0.375, 0.725))
        look = Vector((-s * 0.08, -1, 0.2)).normalized()
        parts += [
            lathe([(0, -0.064), (0.055, -0.049), (0.074, 0), (0.064, 0.037), (0.037, 0.064), (0, 0.074)], "white", eye, (math.radians(90), 0, 0), steps=15, sharp=180),
            button(0.032, 0.012, "night", eye + look * 0.0705, look, rings=1, base=1.0),
            button(0.02, 0.007, "patch", *nose((s * 0.78, -1, 0.42), 0.002), stretch=1.3, steps=10, rings=1, base=1.2),
            tube([(s * 0.1, -0.24, 0.75), (s * 0.135, -0.24, 0.79), (s * 0.152, -0.242, 0.83), (s * 0.15, -0.247, 0.875)], (0.037, 0.032, 0.023, 0.008), "sand", sides=7),
            puff((0.2, 0.06, 0.12), "patch" if s > 0 else "cream", (s * 0.235, -0.2, 0.66), (0, math.radians(s * 28), math.radians(s * 12)), power=2.2, cuts=2),
        ]
        for y in (-0.08, 0.27):
            parts += [
                lathe([(0, 0.4), (0.045, 0.385), (0.069, 0.32), (0.072, 0.07)], "cream", (s * 0.128, y, 0), steps=12, sharp=180),
                lathe([(0.072, 0.07), (0.083, 0.012), (0, 0)], "patch", (s * 0.128, y, 0), steps=12, sharp=60),
            ]
        for y in (0.15, 0.24):
            parts.append(ball(0.022, "pink", (s * 0.05, y, 0.15), scale=(1, 1, 1.5), detail=1))
    return join(parts, "cow")


def build():
    materials()
    painted = [saucer(), cow()]
    sky.shade_into_vertices(painted, depth=0.35)
    for ob in painted:
        unbury(ob)
    return painted + [glass(), lights()]


def show():
    """Paints with the vertex colours and lays out a few views of each for a picture."""
    m = mat("sky_paint")
    nodes, links = m.node_tree.nodes, m.node_tree.links
    c = nodes.new("ShaderNodeVertexColor")
    c.layer_name = "shade"
    links.new(c.outputs["Color"], next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    next(n for n in mat("bubble").node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = 0.22
    views = [
        # (what, x, z, tilt towards the camera, turn, size)
        ("ufo", -1.55, 0.95, 24, 12, 1.25),
        ("ufo", 0.0, 0.95, -38, 0, 1.25),
        ("cow", -1.65, -1.05, 10, 35, 1.25),
        ("cow", -0.3, -1.05, 4, 90, 1.25),
        ("cow", 0.85, -1.05, 6, 0, 1.25),
        ("cow", 1.85, -1.05, 14, 215, 1.0),
        # and together, small, as the game shows them
        ("ufo", 1.6, 1.1, -14, 10, 0.75),
        ("cow", 1.6, 0.25, -14, 50, 0.3),
    ]
    for name, x, z, tilt, turn, size in views:
        for ob in [o for o in bpy.data.objects if o.name in (name, f"{name}_dome", f"{name}_glow")]:
            copy = ob.copy()
            copy.name = f"view.{ob.name}"
            bpy.context.scene.collection.objects.link(copy)
            copy.location, copy.scale = (x, 0, z), (size,) * 3
            copy.rotation_euler = (math.radians(tilt), 0, math.radians(turn))
    for ob in list(bpy.data.objects):
        if ob.type == "MESH" and not ob.name.startswith("view."):
            ob.hide_render = True
