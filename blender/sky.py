"""What drifts over the planet: clouds, hot-air balloons, an airship and birds.

No textures: the paint and the soft shading in the creases are stored in the vertices, because there
are dozens of these in view and none of them is ever close.
"""

import math

import bpy
from mathutils import Vector

import kit
from kit import ball, box, cylinder, join, lathe, linear, mat, prism, rod, seeded, torus

CLOUDS = {
    # (x, y, z, radius): a proud heap, a long bank, a small tuft, a tower and a flat drift
    "heap": [(0, 0, 0.16, 0.31), (0.31, 0.05, 0.05, 0.23), (-0.31, -0.03, 0.06, 0.24), (0.12, -0.23, 0.05, 0.19), (-0.14, 0.23, 0.04, 0.2), (0.17, 0.12, 0.24, 0.19), (-0.17, -0.12, 0.23, 0.18), (0.53, 0, -0.02, 0.14), (-0.52, 0.05, -0.02, 0.15)],
    "bank": [(-0.72, 0.03, 0, 0.16), (-0.47, -0.05, 0.07, 0.23), (-0.17, 0.05, 0.15, 0.28), (0.13, -0.04, 0.08, 0.24), (0.38, 0.05, 0.14, 0.24), (0.65, 0, 0.03, 0.18), (0, 0.2, 0.02, 0.18), (0.28, -0.17, 0.01, 0.16), (-0.32, -0.19, 0, 0.17), (0.88, 0.02, -0.02, 0.11), (-0.92, 0, -0.03, 0.09)],
    "tuft": [(0, 0, 0.07, 0.24), (0.25, 0.04, 0, 0.17), (-0.24, -0.03, 0.02, 0.18), (0.05, -0.18, 0.02, 0.15), (-0.06, 0.18, 0.02, 0.15)],
    "tower": [(0, 0, 0.1, 0.3), (0.05, 0.02, 0.36, 0.24), (-0.09, -0.03, 0.54, 0.17), (0.31, 0, 0.03, 0.22), (-0.31, 0.03, 0.05, 0.23), (0.2, -0.17, 0.2, 0.17), (-0.2, 0.17, 0.24, 0.17), (0.52, 0.03, -0.02, 0.13), (-0.52, 0, -0.02, 0.14)],
    "drift": [(-0.8, 0, 0, 0.1), (-0.55, 0.04, 0.02, 0.15), (-0.27, -0.04, 0.04, 0.18), (0.03, 0.04, 0.05, 0.19), (0.32, -0.03, 0.03, 0.17), (0.58, 0.03, 0.01, 0.14), (0.82, 0, 0, 0.09)],
}
FLAT = -0.05  # clouds are level underneath


def cloud(name, balls):
    rng = seeded(len(name) * 31)
    parts = [ball(r, "white", (x, y, z), detail=3) for x, y, z, r in balls]
    # small billows riding on the big ones
    for x, y, z, r in balls:
        for _ in range(5 if r > 0.15 else 2):
            a, up = rng.uniform(0, math.tau), rng.uniform(0.0, 1.2)
            d = Vector((math.cos(a) * math.cos(up), math.sin(a) * math.cos(up), math.sin(up)))
            parts.append(ball(r * rng.uniform(0.34, 0.5), "white", Vector((x, y, z)) + d * r * 0.8, detail=2))
    ob = join(parts, f"cloud_{name}")
    for v in ob.data.vertices:
        if v.co.z < FLAT:
            v.co.z = FLAT + (v.co.z - FLAT) * 0.3
    melt = ob.modifiers.new("remesh", "REMESH")
    melt.mode, melt.voxel_size, melt.use_smooth_shade = "VOXEL", 0.022, True
    soft = ob.modifiers.new("smooth", "SMOOTH")
    soft.factor, soft.iterations = 0.5, 3
    thin = ob.modifiers.new("decimate", "DECIMATE")
    thin.ratio = 0.16
    kit.apply_modifiers(ob)
    return ob


def balloon(name, stripe, plain, trim):
    """Twelve puffy panels, a skirt, ropes and a basket. One unit tall or so, hanging round zero."""
    outline = [(0.105, -0.6), (0.15, -0.52), (0.25, -0.38), (0.36, -0.21), (0.445, -0.02), (0.48, 0.16), (0.455, 0.33), (0.375, 0.48), (0.25, 0.585), (0.11, 0.635), (0, 0.645)]
    panels, fine = 12, 5
    bag = lathe(outline, stripe, steps=panels * fine, sharp=180)
    bag.data.materials.append(mat(plain))
    for v in bag.data.vertices:
        a = (math.atan2(v.co.y, v.co.x) / math.tau) % 1.0 * panels % 1.0
        swell = 1 + 0.075 * (math.sin(math.pi * a) - 0.5)
        v.co.x, v.co.y = v.co.x * swell, v.co.y * swell
    for p in bag.data.polygons:
        a = (math.atan2(p.center.y, p.center.x) / math.tau) % 1.0
        p.material_index = int(a * panels) % 2
    parts = [bag, torus(0.108, 0.02, trim, (0, 0, -0.605), major=24, minor=8), cylinder(0.075, 0.03, trim, (0, 0, 0.625), verts=20, bevel=0.012)]
    for a in range(4):
        x, y = math.cos(math.radians(45 + 90 * a)), math.sin(math.radians(45 + 90 * a))
        parts.append(rod((x * 0.1, y * 0.1, -0.6), (x * 0.085, y * 0.085, -0.83), 0.006, "darkwood", verts=5))
    parts += [
        cylinder(0.075, 0.13, "wood", (0, 0, -0.95), top=0.095, verts=20, bevel=0.02),
        torus(0.095, 0.016, "darkwood", (0, 0, -0.82), major=24, minor=8),
        ball(0.03, trim, (0.1, 0, -0.9), scale=(1, 1, 1.5), detail=1),
        ball(0.03, trim, (-0.1, 0, -0.9), scale=(1, 1, 1.5), detail=1),
    ]
    return join(parts, name)


def airship():
    """A plump one, flying towards -Y. Its windows are a separate piece, so they can light up."""
    n = 14
    outline = []
    for i in range(n + 1):
        t = i / n
        outline.append((0.235 * math.sin(math.pi * t**0.86) ** 0.72 if 0 < t < 1 else 0, (t - 0.5) * 1.3))
    hull = lathe(outline, "cream", rot=(math.radians(90), 0, 0), steps=32, sharp=180)
    for extra in ("accent", "teal"):
        hull.data.materials.append(mat(extra))
    for p in hull.data.polygons:
        side = math.degrees(math.atan2(p.center.z, abs(p.center.x)))
        p.material_index = 1 if p.center.y < -0.5 else 2 if -14 < side < 9 else 0
    parts = [hull]
    fin = [(0.0, 0.0), (0.26, 0.04), (0.29, 0.2), (0.2, 0.24), (0.02, 0.13)]
    for i in range(4):
        f = prism(fin, 0.028, "accent", (0, 0, -0.014), bevel=0.01)
        kit.place(f, (0, 0, 0), (math.radians(90), 0, math.radians(90)))
        kit.place(f, (0, 0.36, 0.06))
        kit.place(f, (0, 0, 0), (0, math.radians(90 * i), 0))
        parts.append(f)
    parts += [
        kit.rounded_slab(0.15, 0.4, 0.11, 0.07, "wood", (0, -0.08, -0.325), bevel=0.03),
        box((0.17, 0.42, 0.022), "darkwood", (0, -0.08, -0.215), bevel=0.01),
    ]
    glow = []
    for s in (1, -1):
        parts += [
            rod((s * 0.06, 0.04, -0.25), (s * 0.19, 0.06, -0.27), 0.012, "darkwood", verts=6),
            cylinder(0.034, 0.11, "accent", (s * 0.19, 0.12, -0.27), (math.radians(90), 0, 0), verts=14, bevel=0.012),
            cylinder(0.075, 0.008, "steel", (s * 0.19, 0.14, -0.27), (math.radians(90), 0, 0), verts=18, bevel=0.002),
        ]
        glow += [box((0.012, 0.06, 0.05), "glow", (s * 0.075, -0.2 + 0.085 * i, -0.265), bevel=0.012) for i in range(4)]
    return join(parts, "airship"), join(glow, "airship_glow")


def bird():
    """Flies towards -Y with its wings along X. Three.js beats them."""
    parts = [
        ball(0.12, "olive", (0, 0, 0), scale=(0.8, 2.3, 0.75), detail=2),
        ball(0.085, "olive", (0, -0.27, 0.045), detail=2),
        cylinder(0.03, 0.09, "accent", (0, -0.34, 0.04), (math.radians(90), 0, 0), top=0.004, verts=6, bevel=0),
        prism([(-0.035, 0.18), (0.035, 0.18), (0.13, 0.5), (0, 0.42), (-0.13, 0.5)], 0.02, "olive", bevel=0),
    ]
    for s in (1, -1):
        pts = [(0.05, -0.13), (0.42, -0.2), (0.75, -0.1), (1.05, 0.16), (0.66, 0.08), (0.38, 0.12), (0.05, 0.15)]
        wing = prism([(x * s, y) for x, y in (pts if s > 0 else reversed(pts))], 0.022, "olive", (0, 0, 0.03), bevel=0)
        wing.data.materials.append(mat("ink"))
        parts.append(wing)
    return join(parts, "bird")


def shade_into_vertices(objs, depth=0.5):
    """Bakes the shading in the creases, multiplies the paint in, and leaves both in the vertices."""
    scene = bpy.context.scene
    scene.world.light_settings.distance = depth
    scene.cycles.samples = 96
    scene.render.bake.target = "VERTEX_COLORS"
    for ob in objs:
        me = ob.data
        for o in objs:
            o.hide_render = o is not ob
        shade = me.color_attributes.new(name="shade", type="FLOAT_COLOR", domain="CORNER")
        me.color_attributes.active_color = shade
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO")
        shade = me.color_attributes["shade"]
        # Every corner of a vertex gets the same shade, or the triangles would show.
        total, count = [0.0] * len(me.vertices), [0] * len(me.vertices)
        for loop in me.loops:
            total[loop.vertex_index] += shade.data[loop.index].color[0]
            count[loop.vertex_index] += 1
        paints = [tuple(next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value) for m in me.materials]
        for p in me.polygons:
            paint = paints[p.material_index]
            for i in p.loop_indices:
                v = me.loops[i].vertex_index
                k = max(0.0, min(1.0, total[v] / max(1, count[v])))
                shade.data[i].color = (paint[0] * k, paint[1] * k, paint[2] * k, 1.0)
        for p in me.polygons:
            p.material_index = 0
        me.materials.clear()
        me.materials.append(mat("sky_paint", "#ffffff"))
        me.color_attributes.render_color_index = me.color_attributes.find("shade")
    for o in objs:
        o.hide_render = False


def build():
    balloons = [balloon("balloon_0", "accent", "white", "teal"), balloon("balloon_1", "teal", "white", "accent"), balloon("balloon_2", "blue", "yellow", "accent")]
    ship, lights = airship()
    objs = [cloud(n, b) for n, b in CLOUDS.items()] + balloons + [ship, bird()]
    shade_into_vertices(objs)
    lights.data.materials.clear()
    lights.data.materials.append(mat("glow"))
    return objs + [lights]


def show():
    """Paints with the vertex colours and lays everything out for a picture."""
    m = mat("sky_paint")
    nodes, links = m.node_tree.nodes, m.node_tree.links
    c = nodes.new("ShaderNodeVertexColor")
    c.layer_name = "shade"
    links.new(c.outputs["Color"], next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    spots = {"cloud_heap": (-3.2, 1.6), "cloud_bank": (-1.0, 1.7), "cloud_tuft": (0.9, 1.6), "cloud_tower": (2.1, 1.5), "cloud_drift": (3.6, 1.7), "balloon_0": (-3.1, -0.1), "balloon_1": (-1.9, -0.1), "balloon_2": (-0.7, -0.1), "airship": (1.1, 0), "airship_glow": (1.1, 0), "bird": (3.2, -0.1)}
    for name, (x, z) in spots.items():
        ob = bpy.data.objects[name]
        ob.location = (x, 0, z)
        ob.rotation_euler = (math.radians(-8), 0, math.radians(52 if "airship" in name else 35))
