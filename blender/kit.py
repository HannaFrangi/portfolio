"""Small modelling kit for the site's 3D: soft, bevelled toy shapes from plain Python.

Everything is built with Z up and its front facing -Y, which glTF turns into Y up, front +Z:
the way three.js looks at it.
"""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- palette

PALETTE = {
    "cream": "#efe5cf",
    "white": "#f7f2e6",
    "sand": "#cdb98f",
    "sage": "#8b9a5c",
    "moss": "#5c7846",
    "leaf": "#71894c",
    "olive": "#475033",
    "grass": "#93a869",
    "dirt": "#c4a57a",
    "wood": "#a8754a",
    "darkwood": "#6b4a31",
    "accent": "#e0703a",
    "brick": "#c65f33",
    "teal": "#1f8c80",
    "blue": "#1f8fc6",
    "sky": "#a9d3e2",
    "navy": "#23527f",
    "stone": "#b7b3a2",
    "ink": "#2a2e20",
    "steel": "#cfd2c8",
    "water": "#7fb5ab",
    "yellow": "#eab54a",
}


def linear(hex_color):
    def channel(v):
        v = int(v, 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    h = hex_color.lstrip("#")
    return tuple(channel(h[i : i + 2]) for i in (0, 2, 4)) + (1.0,)


def mat(name, color=None, emission=0.0, metallic=0.0, roughness=0.8):
    """One shared material per name. Names from PALETTE are plain matte paint."""
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgba = linear(color or PALETTE[name])
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission:
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = emission
    m.diffuse_color = rgba
    return m


# ---------------------------------------------------------------- scene


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except TypeError:
        pass  # no Metal on this machine: Cycles falls back to the CPU
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    scene.world = world
    return scene


def dome(strength, color="#ffffff"):
    """The even white sky everything is baked under, so the light still fits when the planet turns."""
    nodes = bpy.context.scene.world.node_tree.nodes
    bg = next((n for n in nodes if n.type == "BACKGROUND"), None) or nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = linear(color)
    bg.inputs["Strength"].default_value = strength


def link(name, bm, material, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        me.materials.append(material if not isinstance(material, str) else mat(material))
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    s = scale if hasattr(scale, "__len__") else (scale,) * 3
    rx, ry, rz = rot
    r = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
    ob.data.transform(Matrix.Translation(Vector(loc)) @ r @ Matrix.Diagonal((*s, 1.0)))
    return ob


def bevel_bm(bm, width, segments):
    if width <= 0:
        return
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(30)]
    bmesh.ops.bevel(
        bm, geom=edges, offset=width, offset_type="OFFSET", segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True
    )


def harden(ob):
    """Flat faces stay flat next to round bevels, so the soft edges catch the light cleanly."""
    mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.weight = 80
    return ob


# ---------------------------------------------------------------- shapes


def box(size, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.03, segments=3, name="box"):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bevel_bm(bm, min(bevel, min(size) * 0.49), segments)
    return place(harden(link(name, bm, material)), loc, rot)


def rounded_slab(w, d, h, radius, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02, corner=8, segments=3, name="slab"):
    """A box with big rounded corners in plan and a soft edge top and bottom. Sits on z = 0."""
    pts = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(corner + 1):
            a = math.radians(a0 + 90 * i / corner)
            pts.append((cx * (w / 2 - radius) + math.cos(a) * radius, cy * (d / 2 - radius) + math.sin(a) * radius))
    return prism(pts, h, material, loc, rot, bevel, segments, name)


def prism(points, height, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02, segments=2, name="prism"):
    """A flat outline (counter-clockwise) pulled up along Z, with rounded rims."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, 0)) for x, y in points]
    face = bm.faces.new(verts)
    out = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in (g for g in out["geom"] if isinstance(g, bmesh.types.BMVert)):
        v.co.z += height
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(
            bm, geom=rims, offset=min(bevel, height * 0.49), offset_type="OFFSET", segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True
        )
    ob = link(name, bm, material)
    sharpen(ob)
    return place(harden(ob), loc, rot)


def sharpen(ob, angle=35):
    """Mark the hard corners, so smooth shading never smears round them."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle))
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def cylinder(r, h, material, loc=(0, 0, 0), rot=(0, 0, 0), top=None, verts=32, bevel=0.015, segments=2, name="cyl"):
    """Sits on z = 0. `top` tapers it."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if top is None else top, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, h / 2))
    if bevel > 0:
        rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(
            bm, geom=rims, offset=min(bevel, h * 0.45, (top if top else r) * 0.45), offset_type="OFFSET", segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True
        )
    ob = link(name, bm, material)
    sharpen(ob, 50)
    return place(harden(ob), loc, rot)


def ball(r, material, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), detail=3, name="ball"):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=r)
    return place(link(name, bm, material), loc, rot, scale)


def lathe(profile, material, loc=(0, 0, 0), rot=(0, 0, 0), steps=32, name="lathe", sharp=40):
    """Spin a list of (radius, z) round the Z axis."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / steps), r * math.sin(2 * math.pi * i / steps), z)) for i in range(steps)])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = link(name, bm, material)
    return place(sharpen(ob, sharp), loc, rot)


def torus(radius, tube, material, loc=(0, 0, 0), rot=(0, 0, 0), major=48, minor=10, arc=2 * math.pi, squash=1.0, name="torus"):
    bm = bmesh.new()
    closed = abs(arc - 2 * math.pi) < 1e-6
    count = major if closed else major + 1
    rings = []
    for i in range(count):
        a = arc * i / major
        ring = []
        for k in range(minor):
            b = 2 * math.pi * k / minor
            r = radius + math.cos(b) * tube
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), math.sin(b) * tube * squash)))
        rings.append(ring)
    for i in range(major):
        a, b = rings[i], rings[(i + 1) % count]
        for k in range(minor):
            bm.faces.new((a[k], b[k], b[(k + 1) % minor], a[(k + 1) % minor]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return place(link(name, bm, material), loc, rot)


def rod(a, b, r, material, verts=10, name="rod"):
    """A thin round bar between two points."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = cylinder(r, d.length, material, verts=verts, bevel=0, name=name)
    ob.data.transform(Matrix.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    return ob


def star_points(outer, inner, points=5, turn=90):
    out = []
    for i in range(points * 2):
        a = math.radians(turn) + math.pi * i / points
        r = inner if i % 2 else outer
        out.append((math.cos(a) * r, math.sin(a) * r))
    return out


def star(outer, material, loc=(0, 0, 0), depth=0.08, rot=(math.pi / 2, 0, 0), name="star"):
    """A plump five-pointed star, standing up and facing the front."""
    return prism(star_points(outer, outer * 0.5), depth, material, loc, rot, bevel=outer * 0.09, segments=2, name=name)


# ---------------------------------------------------------------- assembly


def apply_modifiers(ob):
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def join(parts, name):
    """Bake a list of parts into one mesh with its origin at the parts' shared zero."""
    for p in parts:
        apply_modifiers(p)
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = parts[0]
    ob.name = name
    ob.data.name = name
    return ob


def seeded(n):
    return random.Random(n)
