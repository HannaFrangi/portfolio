"""Builds every 3D asset on the site and writes them to blender/out (raw GLBs and light bakes).

    npm run models            # Blender, then compression into public/models

Everything is generated: change the numbers in landmarks.py / robot.py / devices.py and rerun.
Pass `-- preview` to only render check images, or `-- quick` for fast, noisy bakes.
"""

import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

import devices
import egg
import garden
import kit
import landmarks as lm
import robot
import rooms
import sky
from kit import cylinder, join, linear, mat, seeded, torus

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
QUICK = "quick" in ARGS
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

# The planet is a wheel seen from the side: its axis points at the viewer (-Y), the landmarks
# stand round the rim, and the front face carries the road, the monorail, the lake and the woods.
R = 1.0
SITE = 0.172  # a landmark's size on the planet
ROAD_LAT = 15.5  # degrees from the rim towards the viewer
RAIL_LAT = 27.5
RAIL_H = 0.085

# Clockwise from the top, as the visitor sees it.
SITES = [
    ("robostars", 0),
    ("booker", 60),
    ("cleaning", 120),
    ("homeroots", 180),
    ("reevu", 240),
    ("plot", 300),
]


def surface(lon, lat, r=R):
    """Longitude runs clockwise from the top; latitude from the rim towards the viewer."""
    a, b = math.radians(90 - lon), math.radians(lat)
    return Vector((math.cos(a) * math.cos(b), -math.sin(b), math.sin(a) * math.cos(b))) * r


def stand(lon, lat, scale=1.0, turn=0.0, r=R):
    """Matrix that stands something on the ground there, its front towards the viewer."""
    up = surface(lon, lat).normalized()
    front = Vector((0, -1, 0))
    front = (front - up * front.dot(up)).normalized()
    back = -front
    right = back.cross(up).normalized()
    m = Matrix((right, back, up)).transposed().to_4x4()
    return Matrix.Translation(up * r) @ m @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(scale, 4)


def empty(name, matrix, parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    ob.matrix_local = matrix
    return ob


# ---------------------------------------------------------------- ground

LAKE = (Vector((0.22, -0.93, 0.18)).normalized(), 0.34)
HILLS = [(Vector((-0.42, -0.86, -0.26)).normalized(), 0.24, 0.05), (Vector((0.3, -0.84, -0.45)).normalized(), 0.2, 0.04), (Vector((-0.34, -0.85, 0.42)).normalized(), 0.18, 0.035)]


def ground_height(n):
    h = noise.noise(n * 2.3 + Vector((4, 1, 7))) * 0.016
    lat = math.degrees(math.asin(max(-1, min(1, -n.y))))
    # level where things have to stand flat: the rim, the road and the rail
    flat = max(0.0, 1 - max(0.0, abs(lat - 12) - 20) / 8)
    h *= 1 - flat
    for c, rad, up in HILLS:
        d = math.acos(max(-1, min(1, n.dot(c)))) / rad
        if d < 1:
            h += up * (0.5 + 0.5 * math.cos(math.pi * d))
    d = math.acos(max(-1, min(1, n.dot(LAKE[0]))))
    wob = LAKE[1] * (1 + 0.16 * noise.noise(n * 5))
    if d < wob * 1.15:
        t = max(0.0, min(1.0, (wob * 1.15 - d) / (wob * 0.3)))
        h = h * (1 - t) - 0.026 * t * t * (3 - 2 * t)
    return h


def build_ground():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
    for v in bm.verts:
        n = v.co.normalized()
        v.co = n * (R + ground_height(n))
    ob = kit.link("ground", bm, None)
    ob.data.materials.append(ground_material())
    return ob


def ground_material():
    """Grass in three soft greens, a cream road with worn edges, sand round the lake."""
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    bsdf = next(x for x in n if x.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.95
    geo = n.new("ShaderNodeNewGeometry")
    pos = n.new("ShaderNodeVectorMath")
    pos.operation = "NORMALIZE"
    l.new(geo.outputs["Position"], pos.inputs[0])
    length = n.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    l.new(geo.outputs["Position"], length.inputs[0])
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(pos.outputs[0], sep.inputs[0])

    def noise_tex(scale, detail=3.0):
        t = n.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value = scale
        t.inputs["Detail"].default_value = detail
        l.new(pos.outputs[0], t.inputs["Vector"])
        return t.outputs[0]

    def ramp(src, stops):
        r = n.new("ShaderNodeValToRGB")
        el = r.color_ramp.elements
        while len(el) > 1:
            el.remove(el[-1])
        el[0].position, el[0].color = stops[0]
        for p, c in stops[1:]:
            e = el.new(p)
            e.color = c
        l.new(src, r.inputs[0])
        return r.outputs[0]

    def mix(fac, a, b):
        x = n.new("ShaderNodeMix")
        x.data_type = "RGBA"
        l.new(fac, x.inputs[0])
        colour = [s for s in x.inputs if s.type == "RGBA"]
        for sock, val in zip(colour, (a, b)):
            if isinstance(val, tuple):
                sock.default_value = val
            else:
                l.new(val, sock)
        return next(s for s in x.outputs if s.type == "RGBA")

    def math_node(op, a, b=None, c=None):
        x = n.new("ShaderNodeMath")
        x.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            else:
                l.new(v, x.inputs[i])
        return x.outputs[0]

    patches = noise_tex(3.1, 2.0)
    fine = noise_tex(26.0, 4.0)
    grass = ramp(patches, [(0.36, linear("#7f9857")), (0.5, linear("#93a969")), (0.66, linear("#a9b67a"))])
    grass = mix(math_node("MULTIPLY", fine, 0.35), grass, linear("#8da262"))

    # latitude towards the viewer, wobbled a touch so the road looks walked, not ruled
    lat = math_node("MULTIPLY", math_node("ARCSINE", math_node("MULTIPLY", sep.outputs[1], -1.0)), 180 / math.pi)
    lat = math_node("ADD", lat, math_node("MULTIPLY", math_node("SUBTRACT", noise_tex(5.0, 1.0), 0.5), 2.0))
    off = math_node("ABSOLUTE", math_node("SUBTRACT", lat, ROAD_LAT))
    verge = ramp(math_node("DIVIDE", off, 8.0), [(0.34, (1, 1, 1, 1)), (0.46, (0, 0, 0, 1))])
    road = ramp(math_node("DIVIDE", off, 8.0), [(0.28, (1, 1, 1, 1)), (0.33, (0, 0, 0, 1))])
    out = mix(verge, grass, linear("#b9b683"))
    out = mix(road, out, linear("#e6d7b2"))

    # sand on the shore, darker bed under the water
    shore = ramp(math_node("MULTIPLY", math_node("SUBTRACT", 1.0, length.outputs["Value"]), 40.0), [(0.12, (0, 0, 0, 1)), (0.3, (1, 1, 1, 1))])
    out = mix(shore, out, linear("#e2cf9f"))
    # a dusting on the hilltops
    top = ramp(math_node("MULTIPLY", math_node("SUBTRACT", length.outputs["Value"], 1.0), 20.0), [(0.5, (0, 0, 0, 1)), (0.85, (1, 1, 1, 1))])
    out = mix(top, out, linear("#c3c088"))
    l.new(out, bsdf.inputs["Base Color"])
    return m


# ---------------------------------------------------------------- world


def solid_and_glow(name, built, parent):
    """Two meshes: painted parts (baked) and the parts that light up at night."""
    out = [join(built["solid"], name)]
    if built.get("glow"):
        out.append(join(built["glow"], f"{name}_glow"))
    for o in out:
        o.parent = parent
    return out


def moving_part(name, parts, at, parent):
    """A part three.js moves. The empty is its pivot: compression rewrites the mesh's own transform."""
    pivot = empty(name, Matrix.Translation(at), parent)
    ob = join(parts, f"{name}_body")
    ob.parent = pivot
    return pivot, ob


def build_world():
    root = empty("planet", Matrix.Identity(4))
    solids, unique, glows = [], [], []

    def keep(objs):
        for o in objs:
            (glows if o.name.split(".")[0].endswith("_glow") else unique).append(o)

    ground = build_ground()
    ground.parent = root

    water = kit.ball(0.984, "water", detail=5, name="water")
    bm = bmesh.new()
    bm.from_mesh(water.data)
    far = [v for v in bm.verts if v.co.normalized().angle(LAKE[0]) > LAKE[1] * 1.35]
    bmesh.ops.delete(bm, geom=far, context="VERTS")
    bm.to_mesh(water.data)
    bm.free()
    water.parent = root

    builders = {"robostars": lm.robostars, "booker": lm.booker, "cleaning": lm.cleaning, "homeroots": lm.homeroots, "reevu": lm.reevu, "plot": lm.plot}
    for name, lon in SITES:
        at = empty(f"at_{name}", stand(lon, 0, SITE, r=R - 0.012), root)
        built = builders[name]()
        keep(solid_and_glow(name, built, at))
        if name == "booker":
            keep([moving_part("pole", lm.barber_pole(), built["pole"], at)[1]])
        if name == "cleaning":
            moving_part("bubbles", lm.bubbles(), (0, 0, 0), at)
        if name == "plot":
            jib, body = moving_part("jib", lm.crane_jib(), built["jib"], at)
            keep([body, moving_part("load", lm.crane_load(), (-0.66, 0, 0.07), jib)[1]])

    # Discover and Ship: also used on their own beside the process steps
    built = lm.observatory()
    at = empty("at_observatory", stand(28, 47, 0.15, turn=0.2), root)
    keep(solid_and_glow("observatory", built, at))
    keep([moving_part("dome", lm.observatory_dome(), built["dome"], at)[1]])

    built = lm.launchpad()
    at = empty("at_launchpad", stand(208, 45, 0.16), root)
    keep(solid_and_glow("launchpad", built, at))
    ship = empty("at_rocket", Matrix.Translation(built["rocket"]), at)
    keep(solid_and_glow("rocket", lm.rocket(), ship))

    d = join(lm.dish(), "dish")
    d.parent = empty("at_dish", stand(330, 44, 0.3), root)
    keep([d])

    # the boat's pivot is the middle of the lake, so it can drift in a circle
    lake_lon = 90 - math.degrees(math.atan2(LAKE[0].z, LAKE[0].x))
    lake_lat = math.degrees(math.asin(-LAKE[0].y))
    mooring = empty("boat", stand(lake_lon, lake_lat, 0.17, r=0.984), root)
    boat = join(lm.boat(), "boat_body")
    boat.parent = empty("at_boat", Matrix.Translation((0.55, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z"), mooring)
    keep([boat])

    # ---- monorail
    a = math.radians(RAIL_LAT)
    up = R + RAIL_H
    rail_r, rail_y = math.cos(a) * up, -math.sin(a) * up
    rail = [torus(rail_r, 0.0125, "white", loc=(0, rail_y, 0), rot=FRONT, major=120, minor=8)]
    for i in range(24):
        m = stand(i * 15 + 7, RAIL_LAT, 0.19)
        for part in lm.pylon((RAIL_H - 0.004) / 0.19):
            part.data.transform(m)
            rail.append(part)
    rail = join(rail, "rail")
    rail.parent = root
    keep([rail])
    for i, front in enumerate((True, False, True)):
        # each car hangs off the planet's centre, so three.js only has to turn it
        turn = empty(f"car_{i}", Matrix.Identity(4), root)
        seat = empty(f"seat_{i}", stand((i - 1) * 6.1 + 30, RAIL_LAT, 0.21, r=up + 0.012), turn)
        if i == 0:
            keep(solid_and_glow("car", lm.train_car(front), seat))
        else:
            for src in ("car", "car_glow"):
                ob = bpy.data.objects.new(f"{src}.{i}", bpy.data.objects[src].data)
                bpy.context.scene.collection.objects.link(ob)
                ob.parent = seat
                if src == "car_glow":
                    glows.append(ob)

    scatter(root, keep, glows)
    return {"root": root, "ground": ground, "water": water, "unique": unique, "glows": glows, "solids": solids}


FRONT = (math.pi / 2, 0, 0)


def scatter(root, keep, glows):
    """Trees, rocks and lamps, clear of everything that has to stay clear."""
    protos = {
        "tree_round": join(lm.tree_round(), "tree_round"),
        "tree_cone": join(lm.tree_cone(), "tree_cone"),
        "tree_tall": join(lm.tree_tall(), "tree_tall"),
        "rock": join(lm.rock(), "rock"),
    }
    lamp = lm.lamp()
    protos["lamp"] = join(lamp["solid"], "lamp")
    protos["lamp_glow"] = join(lamp["glow"], "lamp_glow")
    used = set()

    def put(kind, lon, lat, scale, turn=0.0):
        m = stand(lon, lat, scale, turn)
        n = surface(lon, lat).normalized()
        m.translation = n * (R + ground_height(n) - 0.004)
        first = kind not in used
        used.add(kind)
        ob = protos[kind] if first else bpy.data.objects.new(f"{kind}.{len(bpy.data.objects)}", protos[kind].data)
        if not first:
            bpy.context.scene.collection.objects.link(ob)
        ob.parent = root
        ob.matrix_local = m
        if first:
            keep([ob])
        elif kind.endswith("_glow"):
            glows.append(ob)

    taken = [(surface(lon, 0).normalized(), 0.21) for _, lon in SITES]
    taken += [(surface(28, 47).normalized(), 0.16), (surface(208, 45).normalized(), 0.17), (surface(330, 44).normalized(), 0.1)]
    taken += [(LAKE[0], LAKE[1] * 1.2)]

    def free(n, r):
        return all(n.angle(c) > rad + r for c, rad in taken)

    # street lamps along the road, on the side away from the houses
    for i in range(12):
        lon = i * 30 + 15
        put("lamp", lon, ROAD_LAT - 7.5, 0.2)
        put("lamp_glow", lon, ROAD_LAT - 7.5, 0.2)

    rnd = seeded(11)
    # between the houses, and a dense wood behind them so the skyline is never bare
    bands = [((-34, -13), 90, 0.05), ((-7, 7), 26, 0.055), ((35, 88), 120, 0.06)]
    for (lo, hi), tries, gap in bands:
        for _ in range(tries):
            lat = math.degrees(math.asin(rnd.uniform(math.sin(math.radians(lo)), math.sin(math.radians(hi)))))
            lon = rnd.uniform(0, 360)
            n = surface(lon, lat).normalized()
            if not free(n, gap):
                continue
            kind = rnd.choices(["tree_round", "tree_cone", "tree_tall", "rock"], [5, 6, 1.4, 1.2])[0]
            size = {"tree_round": 0.2, "tree_cone": 0.2, "tree_tall": 0.18, "rock": 0.24}[kind] * rnd.uniform(0.75, 1.2)
            put(kind, lon, lat, size, rnd.uniform(0, 6.28))
            taken.append((n, gap * 0.75))


# ---------------------------------------------------------------- baking


def select(objs):
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def unwrap(objs, margin=0.0035, angle=66):
    """One shared atlas, every surface at the same texel density."""
    for o in objs:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="uv")
    select(objs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(objs, name, size, samples, buried_by=(), movers=(), light_only=False):
    """Bakes paint and light together into one image, so the browser has no light to work out."""
    img = bpy.data.images.new(name, size, size)
    img.colorspace_settings.name = "sRGB"
    mats = {s.material for o in objs for s in o.material_slots}
    for m in mats:
        nt = m.node_tree
        node = nt.nodes.get("bake_target") or nt.nodes.new("ShaderNodeTexImage")
        node.name = "bake_target"
        node.image = img
        nt.nodes.active = node
    scene = bpy.context.scene
    scene.cycles.samples = 32 if QUICK else samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    b = scene.render.bake
    b.use_pass_direct = b.use_pass_indirect = True
    b.use_pass_color = not light_only
    b.margin = 4
    b.use_clear = False
    # one at a time: linked copies of a tree must not bake over each other
    for o in objs:
        # Landmarks also stand on their own beside the projects, so the ground they're sunk into
        # must not leave a black tide line on their plinths.
        for hidden in buried_by:
            hidden.hide_render = on_plinth(o)
        # A train that drives off must not leave its shadow behind on the rail.
        for m in movers:
            m.hide_render = o not in movers
        select([o])
        bpy.ops.object.bake(type="DIFFUSE")
    for hidden in (*buried_by, *movers):
        hidden.hide_render = False
    img.filepath_raw = os.path.join(OUT, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    return img


def smooth_out(path):
    """Takes the grain out of a light bake. The browser magnifies it, so any left over shows as blotches on the walls."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, img = bpy.context.scene, bpy.data.images.load(path)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    tree = bpy.data.node_groups.new("clean", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = tree
    source, clean, out = (tree.nodes.new(k) for k in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
    source.image = img
    tree.links.new(source.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs["Image"], out.inputs[0])
    r = scene.render
    r.resolution_x, r.resolution_y = img.size
    r.engine, r.use_compositing, r.dither_intensity = "BLENDER_WORKBENCH", True, 1.0
    scene.view_settings.view_transform = "Standard"
    r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGB"
    r.filepath = path.replace(".png", "-clean.png")
    bpy.ops.render.render(write_still=True)


def on_plinth(ob):
    while ob:
        if ob.name.startswith("at_") and ob.name not in ("at_boat", "at_dish"):
            return True
        ob = ob.parent
    return False


def baked_material(name, image, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = image
    m.node_tree.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    # Each needs its own value: the compressor merges materials that look the same without textures.
    bsdf.inputs["Roughness"].default_value = roughness
    m.use_backface_culling = True
    return m


def swap(objs, material):
    done = set()
    for o in objs:
        if o.data.name in done:
            continue
        done.add(o.data.name)
        o.data.materials.clear()
        o.data.materials.append(material)
        for p in o.data.polygons:
            p.material_index = 0


def export(path, objs=None, **more):
    if objs:
        select(objs)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=bool(objs),
        export_apply=False,
        export_image_format="NONE",
        export_animations=False,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
        **more,
    )


# ---------------------------------------------------------------- preview renders


def shot(name, eye, target, fov=30, size=(1100, 800), samples=48, sun=True):
    scene = bpy.context.scene
    cam = bpy.data.objects.get("cam")
    if not cam:
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(cam)
    cam.data.angle = math.radians(fov)
    cam.location = eye
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    light = bpy.data.objects.get("sun")
    if not light:
        light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        light.data.angle = 0.15
        light.data.energy = 3.0
        light.data.color = (1.0, 0.92, 0.8)
        light.rotation_euler = (math.radians(48), math.radians(12), math.radians(-38))
        scene.collection.objects.link(light)
    light.hide_render = not sun
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.filepath = os.path.join(OUT, f"preview-{name}.png")
    bpy.ops.render.render(write_still=True)
    light.hide_render = True


def glow_strength(v):
    for name, color in (("glow", "#ffc27a"),):
        m = mat(name, color)
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Emission Color"].default_value = linear("#ffb765")
        bsdf.inputs["Emission Strength"].default_value = v


# ---------------------------------------------------------------- the jobs


def setup_materials():
    mat("glow", "#ffc27a")
    mat("glass", "#14170f", roughness=0.15)
    mat("bulb", "#e0703a")
    mat("bubble", "#cfe8ef", roughness=0.1)
    mat("metal", "#cfd2c8", metallic=1.0, roughness=0.3)
    mat("dark", "#23271b", roughness=0.5)
    mat("well", "#23271b", roughness=0.6)
    mat("key", "#343929", roughness=0.6)
    mat("trackpad", "#bfc3b7", metallic=0.6, roughness=0.35)


def job_world():
    scene = kit.reset()
    setup_materials()
    kit.dome(1.0)
    glow_strength(0.0)
    w = build_world()

    if "preview" in ARGS:
        kit.dome(0.6, "#eaf0e6")
        shot("planet", (0, -6.2, 1.5), (0, 0, 0))
        shot("top", (0, -2.4, 1.75), (0, 0, 1.0), fov=34)
        for name, lon in SITES:
            c = surface(lon, 0, 1.12)
            up = surface(lon, 0)
            shot(f"site-{name}", c + Vector((0.0, -1.25, 0)) + up * 0.42, c, fov=26, size=(520, 520), samples=32)
        return

    solids = w["unique"]
    lit = w["glows"] + [w["water"], bpy.data.objects["bubbles_body"]]
    unwrap(solids)
    unwrap([w["ground"]], margin=0.004, angle=89)

    bpy.data.objects["bubbles_body"].hide_render = True
    size = 1024 if QUICK else 2048
    buried = (w["ground"], w["water"])
    movers = [o for o in bpy.data.objects if o.type == "MESH" and o.name.split(".")[0] in ("car", "car_glow")]
    day_props = bake(solids, "world-props", size, 192, buried, movers)
    day_ground = bake([w["ground"]], "world-ground", size, 192, movers=movers)

    # night: the only light is the town's own
    kit.dome(0.0)
    glow_strength(26.0)
    bake(solids, "world-props-night", size // 2, 384, buried, movers)
    bake([w["ground"]], "world-ground-night", size // 2, 384, movers=movers)
    glow_strength(0.0)

    swap(solids, baked_material("props", day_props, 0.85))
    swap([w["ground"]], baked_material("ground_baked", day_ground, 0.95))
    del lit, scene
    bpy.data.objects["bubbles_body"].hide_render = False
    export(os.path.join(OUT, "world.glb"))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "world.blend"))


def job_clouds():
    kit.reset()
    setup_materials()
    out = []
    for i in (0, 1):
        ob = join(lm.cloud(i), f"cloud_{i}")
        # melt the overlapping balls into one soft body
        mod = ob.modifiers.new("remesh", "REMESH")
        mod.mode = "VOXEL"
        mod.voxel_size = 0.035
        mod.use_smooth_shade = True
        s = ob.modifiers.new("smooth", "SMOOTH")
        s.factor, s.iterations = 0.6, 8
        d = ob.modifiers.new("decimate", "DECIMATE")
        d.ratio = 0.28
        kit.apply_modifiers(ob)
        out.append(ob)
    export(os.path.join(OUT, "clouds.glb"), out)


def job_robot():
    kit.reset()
    setup_materials()
    kit.dome(1.0)
    root = empty("robot", Matrix.Identity(4))
    solids = []
    for name, part in robot.parts().items():
        joint = empty(f"{name}_joint", Matrix.Translation(part["at"]), root)
        for kind in ("solid", "glass", "bulb"):
            if kind not in part:
                continue
            ob = join(part[kind], name if kind == "solid" else kind)
            ob.parent = joint
            if kind == "solid":
                solids.append(ob)
    if "preview" in ARGS:
        kit.dome(0.6, "#eaf0e6")
        shot("robot", (2.6, -8.2, 2.6), (0, 0, 1.45), fov=26, size=(700, 800))
        return
    unwrap(solids, margin=0.005)
    img = bake(solids, "robot", 1024, 256)
    swap(solids, baked_material("robot_baked", img, 0.5))
    export(os.path.join(OUT, "robot.glb"))


def job_devices():
    kit.reset()
    setup_materials()
    roots = []
    for name, build in (("tablet", devices.tablet), ("phone", devices.phone), ("laptop_base", devices.laptop_base), ("laptop_lid", devices.laptop_lid)):
        for kind, objs in build().items():
            roots.append(join(objs, f"{name}_{kind}"))
    if "preview" in ARGS:
        kit.dome(0.8, "#eaf0e6")
        for o in roots:
            o.location.x = {"tablet": -2.6, "phone": 0.2, "laptop": 3.2}[o.name.split("_")[0]]
            if o.name.startswith("laptop"):
                o.location.z = -1.0
        shot("devices", (0.5, -13, 3.2), (0.3, 0, 0), fov=32, size=(1300, 620))
        return
    export(os.path.join(OUT, "devices.glb"))


def light_up(lights, dim=1.0):
    """Area lights instead of glowing meshes: the same look with far less noise in the bake."""
    out = []
    colors = {"day": "#fff9ef", "point": "#ffdcae", "lamp": "#fff1dc", "cove": "#ffe3bd", "sky": "#dcecff", "screen": "#e6f1ff"}
    for i, (kind, loc, rot, w, h, power) in enumerate(lights):
        if kind == "sun":
            lamp = bpy.data.lights.new("daylight", "SUN")
            lamp.energy, lamp.angle, lamp.color = power * dim, math.radians(1.1), linear(w)[:3]
            ob = bpy.data.objects.new("daylight", lamp)
            ob.rotation_euler = Vector(loc).to_track_quat("-Z", "Y").to_euler()
            bpy.context.scene.collection.objects.link(ob)
            out.append(ob)
            continue
        lamp = bpy.data.lights.new(f"light_{i}", "POINT" if kind == "point" else "AREA")
        if kind == "point":
            lamp.shadow_soft_size = w
        else:
            lamp.shape, lamp.size, lamp.size_y = "RECTANGLE", w, h
        lamp.energy = power * dim
        lamp.color = linear(colors[kind])[:3]
        ob = bpy.data.objects.new(f"light_{i}", lamp)
        ob.location, ob.rotation_euler = loc, rot
        bpy.context.scene.collection.objects.link(ob)
        out.append(ob)
    return out


def job_rooms():
    """The halls inside the buildings. Only the light is baked; the paint stays plain colour, so its edges stay sharp."""
    only = [a.split("=")[1] for a in ARGS if a.startswith("room=")]
    plan = {}
    for name, build in rooms.ROOMS.items():
        kit.reset()
        setup_materials()
        rooms.materials()
        kit.dome(0.0)
        r = build()
        plan[name] = r.data()
        if only and name not in only or "plan" in ARGS:
            continue
        solid, glow = join(r.solid, name), join(r.glow, f"{name}_glow")
        # The bake can only store up to 1, so it is made darker and three.js turns it back up.
        lights = light_up(r.lights, 1.0 if "preview" in ARGS else rooms.DIM)
        glow.visible_shadow = False
        # The sun only comes in through the windows, not the doors.
        for y in (-0.5, rooms.L + 0.5):
            kit.box((4, 0.05, 5), "dark", loc=(0, y, 2.2), bevel=0).name = "shutter"
        if "preview" in ARGS:
            for m, v in (("lamp", 3.0),):
                bsdf = next(n for n in mat(m).node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                bsdf.inputs["Emission Color"].default_value = bsdf.inputs["Base Color"].default_value
                bsdf.inputs["Emission Strength"].default_value = v
            shot(f"room-{name}", (0, 0.5, 2.5), (0, 12, 1.5), fov=74, size=(1000, 600), samples=64, sun=False)
            continue
        glow.hide_render = True
        unwrap([solid], margin=0.002, angle=60)
        # Two pictures: what comes in from outside, and what the lamps do. The browser mixes them by the hour.
        for part, wanted in (("day", True), ("lamps", False)):
            for (kind, *_), ob in zip(r.lights, lights):
                ob.hide_render = (kind in rooms.OUTSIDE) != wanted
            bake([solid], f"room-{name}-{part}", 1024 if QUICK else 2048, 512, light_only=True)
        for m in solid.data.materials:
            m.use_backface_culling = True
        export(os.path.join(OUT, f"room-{name}.glb"), [solid, glow])
        for part in ("day", "lamps"):
            smooth_out(os.path.join(OUT, f"room-{name}-{part}.png"))
        print(f"[models] room {name} done", flush=True)
    if not only:
        with open(os.path.join(HERE, "../lib/planet/rooms.json"), "w") as f:
            json.dump({"size": [rooms.W, rooms.L, rooms.H], "door": rooms.DOOR, "dim": rooms.DIM, "rooms": plan}, f, indent=1)
            f.write("\n")


def job_smooth():
    """Only the last step of the rooms: for bakes that are already there."""
    for name in rooms.ROOMS:
        if f"room={name}" in ARGS or not any(a.startswith("room=") for a in ARGS):
            for part in ("day", "lamps"):
                smooth_out(os.path.join(OUT, f"room-{name}-{part}.png"))


def job_sky():
    """Clouds, balloons, an airship and birds for the walkable planet, painted in their vertices."""
    kit.reset()
    setup_materials()
    kit.dome(1.0)
    export(os.path.join(OUT, "sky.glb"), sky.build(), export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True)
    if "preview" in ARGS:
        sky.show()
        kit.dome(0.9, "#a9d3e2")
        shot("sky", (0, -14, 0.6), (0, 0, 0.6), fov=34, size=(1500, 700), samples=48)


def job_egg():
    """The easter egg over the planet: a flying saucer and its cow, painted in their vertices."""
    kit.reset()
    setup_materials()
    kit.dome(1.0)
    export(os.path.join(OUT, "egg.glb"), egg.build(), export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True)
    if "preview" in ARGS:
        egg.show()
        glow_strength(1.5)
        kit.dome(0.9, "#a9d3e2")
        shot("egg", (0, -11, 0.2), (0, 0, 0.2), fov=26, size=(1500, 1100), samples=48)


def job_garden():
    """Trees, bushes, stones and street furniture for the walkable planet, painted in their vertices."""
    kit.reset()
    setup_materials()
    kit.dome(1.0)
    export(os.path.join(OUT, "garden.glb"), garden.build(), export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True)
    if "preview" in ARGS:
        garden.show()
        kit.dome(0.8, "#dfeaf0")
        ground = kit.box((8, 8, 0.02), "grass", (0, 0, -0.012))
        ground.name = "floor"
        shot("garden", (0, -5.6, 3.3), (0, 0, 0.18), fov=33, size=(1600, 1000), samples=48)


JOBS = {"world": job_world, "clouds": job_clouds, "robot": job_robot, "devices": job_devices, "rooms": job_rooms, "smooth": job_smooth, "sky": job_sky, "garden": job_garden, "egg": job_egg}
for job in [a for a in ARGS if a in JOBS] or JOBS:
    JOBS[job]()
    print(f"[models] {job} done", flush=True)
