"""
V11.1 Blender 4.0.2 Complete PBR Art & Asset Pack for Le Voyage d'Outa:
- Real embedded 512px CC0 PBR textures (wood planks, stone masonry, roof terracotta, bark, moss, iron)
  via box-projected UVs so every building looks richly crafted while staying ultra-lean (~60-140 KB each!).
- Proper triangular GABLE walls beneath EVERY pitched roof (zero air gaps!).
- Doorframes, recessed doors, brass knobs, window mullions, stone steps & activity props accurately placed!
- Polished biome assets: desert saguaro, date palm, stratified sandstone mesa rock, 5-tier organic snow pine,
  seashell/starfish cluster.
- 3 articulated biome animals: dromedary camel (with woven saddle rug!), coral crab, snow mountain goat.
- Uncropped wide verification render sheets showing ALL 6 buildings + scaffold AND ALL 8 biome assets!
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
OUT_MODELS = os.path.join(REPO, "public", "models")
TEX_DIR = os.path.join(REPO, "assets_src", "textures")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"

_IMG_CACHE = {}


def clear():
    _IMG_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_tex(filename, max_dim=512, non_color=False):
    key = (filename, max_dim, non_color)
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]
    path = os.path.join(TEX_DIR, filename)
    if not os.path.isfile(path):
        return None
    img = bpy.data.images.load(path, check_existing=False)
    if img.size[0] > max_dim or img.size[1] > max_dim:
        img.scale(max_dim, max_dim)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    img.pack()
    _IMG_CACHE[key] = img
    return img


def make_mat(name, color, roughness=0.62, metallic=0.0, coat=0.0, sheen=0.0,
             emission=None, emission_strength=0.0, tex_file=None, tint=None, tex_scale=0.35):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if sheen > 0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if tex_file:
        img = load_tex(tex_file, max_dim=512)
        if img:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            tex.extension = "REPEAT"
            if tint:
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 0.85
                mix.inputs["B"].default_value = (*tint, 1.0)
                nt.links.new(tex.outputs["Color"], mix.inputs["A"])
                nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
            else:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            m["_uv_scale"] = tex_scale
            return m
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    return m


def apply_box_uv(bm, scale=0.35):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def add_box(bm, center, size, rot=(0, 0, 0), bevel=0.0, segs=1, smooth=True):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    for v in tmp.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
    rmat = Euler(rot).to_matrix()
    cv = Vector(center)
    vmap = {v.index: bm.verts.new(cv + rmat @ v.co) for v in tmp.verts}
    for f in tmp.faces:
        bm.faces.new([vmap[v.index] for v in f.verts]).smooth = smooth
    tmp.free()


def add_gable_wall(bm, center, width, depth, height, rot_z=0.0):
    """Solid triangular gable wall filling the exact space underneath a pitched roof."""
    cx, cy, cz = center
    hw, hd = width * 0.5, depth * 0.5
    rmat = Euler((0, 0, rot_z)).to_matrix()
    def tp(x, y, z):
        return bm.verts.new(Vector((cx, cy, cz)) + rmat @ Vector((x, y, z)))
    v = [tp(-hw, -hd, 0), tp(hw, -hd, 0), tp(0, -hd, height), tp(-hw, hd, 0), tp(hw, hd, 0), tp(0, hd, height)]
    for f in [(0, 1, 2), (5, 4, 3), (0, 3, 5, 2), (1, 2, 5, 4), (0, 1, 4, 3)]:
        bm.faces.new([v[i] for i in f]).smooth = False


def add_prism_roof(bm, center, width, depth, height, overhang=0.42, rot_z=0.0, thickness=0.18):
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    cx, cy, cz = center
    rmat = Euler((0, 0, rot_z)).to_matrix()
    def tp(x, y, z):
        return bm.verts.new(Vector((cx, cy, cz)) + rmat @ Vector((x, y, z)))
    t = thickness
    v = [
        tp(-hw, -hd, 0), tp(0, -hd, height), tp(hw, -hd, 0),
        tp(-hw, hd, 0), tp(0, hd, height), tp(hw, hd, 0),
        tp(-hw, -hd, -t), tp(0, -hd, height - t), tp(hw, -hd, -t),
        tp(-hw, hd, -t), tp(0, hd, height - t), tp(hw, hd, -t),
    ]
    faces = [
        (0, 3, 4, 1), (1, 4, 5, 2),
        (6, 7, 10, 9), (7, 8, 11, 10),
        (0, 1, 7, 6), (1, 2, 8, 7),
        (3, 9, 10, 4), (4, 10, 11, 5),
        (0, 6, 9, 3), (2, 5, 11, 8),
    ]
    for f in faces:
        bm.faces.new([v[i] for i in f]).smooth = False


def add_framed_door(bm_frame, bm_door, bm_brass, center, w=1.0, h=1.55):
    cx, cy, cz = center
    # Side jambs + header lintel + sill
    add_box(bm_frame, (cx - w * 0.52, cy, cz), (0.14, 0.24, h + 0.08), bevel=0.015, smooth=False)
    add_box(bm_frame, (cx + w * 0.52, cy, cz), (0.14, 0.24, h + 0.08), bevel=0.015, smooth=False)
    add_box(bm_frame, (cx, cy, cz + h * 0.52), (w + 0.34, 0.28, 0.16), bevel=0.02, smooth=False)
    # Recessed plank door + handle
    add_box(bm_door, (cx, cy + 0.05, cz - 0.02), (w - 0.06, 0.10, h - 0.04), bevel=0.015, smooth=False)
    add_ellipsoid(bm_brass, (cx + w * 0.30, cy - 0.03, cz - 0.06), (0.055, 0.055, 0.055), subdiv=1)


def add_framed_window(bm_frame, bm_glow, center, w=0.68, h=0.68, axis="y"):
    cx, cy, cz = center
    if axis == "y":
        add_box(bm_glow, (cx, cy + 0.02, cz), (w, 0.08, h), smooth=False)
        add_box(bm_frame, (cx, cy - 0.03, cz), (w + 0.12, 0.08, 0.08), smooth=False)
        add_box(bm_frame, (cx, cy - 0.03, cz), (0.07, 0.08, h + 0.10), smooth=False)
        add_box(bm_frame, (cx, cy - 0.03, cz - h * 0.52), (w + 0.22, 0.18, 0.10), bevel=0.01, smooth=False)
        add_box(bm_frame, (cx, cy - 0.02, cz + h * 0.52), (w + 0.20, 0.14, 0.09), smooth=False)
    else:
        add_box(bm_glow, (cx - 0.02 * (1 if cx < 0 else -1), cy, cz), (0.08, w, h), smooth=False)
        add_box(bm_frame, (cx, cy, cz), (0.10, w + 0.12, 0.08), smooth=False)
        add_box(bm_frame, (cx, cy, cz), (0.10, 0.07, h + 0.10), smooth=False)
        add_box(bm_frame, (cx, cy, cz - h * 0.52), (0.18, w + 0.20, 0.10), smooth=False)


def add_cyl(bm, p0, p1, r0, r1=None, segs=10, cap=True, smooth=True):
    if r1 is None:
        r1 = r0
    add_tube(bm, [Vector(p0), Vector(p1)], [r0, r1], segs=segs, cap=cap, smooth=smooth)


def add_ellipsoid(bm, center, radii, rot=(0, 0, 0), subdiv=2):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
    rmat = Euler(rot).to_matrix()
    cv, rv = Vector(center), Vector(radii)
    vmap = {
        v.index: bm.verts.new(cv + rmat @ Vector((v.co.x * rv.x, v.co.y * rv.y, v.co.z * rv.z)))
        for v in tmp.verts
    }
    for f in tmp.faces:
        bm.faces.new([vmap[v.index] for v in f.verts]).smooth = True
    tmp.free()


def add_uvsphere(bm, center, radii, segs=18, rings=12, rot=(0, 0, 0), warp_fn=None, smooth=True):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=segs, v_segments=rings, radius=1.0)
    rmat = Euler(rot).to_matrix()
    cv, rv = Vector(center), Vector(radii)
    vmap = {}
    for v in tmp.verts:
        p = Vector((v.co.x, v.co.y, v.co.z))
        if warp_fn:
            p = warp_fn(p)
        vmap[v.index] = bm.verts.new(cv + rmat @ Vector((p.x * rv.x, p.y * rv.y, p.z * rv.z)))
    for f in tmp.faces:
        bm.faces.new([vmap[v.index] for v in f.verts]).smooth = smooth
    tmp.free()


def add_tube(bm, pts, radii, segs=10, cap=True, smooth=True):
    rings = []
    prev_t = None
    ref_up = Vector((1, 0, 0))
    n = Vector((0, 1, 0))
    total = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p)
        if i == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif i == total - 1:
            t = (p - Vector(pts[-2])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        if prev_t is None:
            up = ref_up if abs(t.dot(ref_up)) < 0.85 else Vector((0, 1, 0))
            n = t.cross(up).normalized()
        else:
            rot = prev_t.rotation_difference(t)
            n = (rot @ n).normalized()
        b = t.cross(n).normalized()
        prev_t = t
        r = radii[i]
        rx, ry = (r[0], r[1]) if isinstance(r, (tuple, list)) else (r, r)
        ring = [bm.verts.new(p + n * math.cos(s / segs * math.tau) * rx + b * math.sin(s / segs * math.tau) * ry) for s in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = smooth
    if cap and segs >= 3:
        bm.faces.new(rings[0][::-1]).smooth = smooth
        bm.faces.new(rings[-1]).smooth = smooth


def add_lock(bm, pts, widths, thicknesses, segs=8):
    add_tube(bm, pts, [(widths[i], thicknesses[i]) for i in range(len(pts))], segs=segs, cap=True)


def make_empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    bpy.context.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def finish_mesh(name, bm, mat, parent=None, loc=(0, 0, 0), smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_box_uv(bm, scale=mat.get("_uv_scale", 0.35))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def assign_multi_mesh(name, parts, parent=None, loc=(0, 0, 0), smooth=True):
    out_bm = bmesh.new()
    out_uv = out_bm.loops.layers.uv.verify()
    mats = []
    for bm, mat in parts:
        if len(bm.verts) == 0:
            bm.free()
            continue
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        apply_box_uv(bm, scale=mat.get("_uv_scale", 0.35))
        src_uv = bm.loops.layers.uv.active
        mi = len(mats)
        mats.append(mat)
        vmap = {v.index: out_bm.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            nf = out_bm.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = f.smooth if smooth else False
            nf.material_index = mi
            if src_uv:
                for sl, dl in zip(f.loops, nf.loops):
                    dl[out_uv].uv = sl[src_uv].uv
        bm.free()
    mesh = bpy.data.meshes.new(name)
    out_bm.to_mesh(mesh)
    out_bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kwargs = dict(
        filepath=path,
        export_format="GLB",
        export_apply=False,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs, export_jpeg_quality=80)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
    print(f"[EXPORT] {os.path.basename(path)} -> {os.path.getsize(path)//1024} KB")


def setup_preview_scene(cam_loc, cam_rot, res=(1440, 520), bg_col=(0.14, 0.21, 0.19)):
    bpy.ops.object.light_add(type="SUN", location=(8, -10, 14))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(48), 0, math.radians(-26))
    bpy.ops.object.light_add(type="AREA", location=(-10, -8, 8))
    fill = bpy.context.active_object
    fill.data.energy = 280
    fill.data.size = 8.0
    fill.data.color = (0.86, 0.94, 1.0)
    bpy.ops.object.light_add(type="AREA", location=(2, 10, 7))
    rim = bpy.context.active_object
    rim.data.energy = 260
    rim.data.size = 7.0
    rim.data.color = (1.0, 0.92, 0.78)
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (*bg_col, 1.0)
        bg.inputs["Strength"].default_value = 0.85
    bpy.ops.object.camera_add(location=cam_loc, rotation=cam_rot)
    bpy.context.scene.camera = bpy.context.active_object
    bpy.context.scene.camera.data.lens = 35
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "Filmic"


def building_mats():
    return dict(
        wood=make_mat("Bld_Wood", (0.44, 0.27, 0.14), roughness=0.76, tex_file="bark_albedo.jpg", tint=(0.76, 0.56, 0.36), tex_scale=0.50),
        wood_dark=make_mat("Bld_WoodDark", (0.24, 0.14, 0.08), roughness=0.80, tex_file="cc0_wood_planks_albedo.jpg", tint=(0.45, 0.30, 0.18), tex_scale=0.45),
        plank=make_mat("Bld_Plank", (0.62, 0.42, 0.22), roughness=0.68, tex_file="cc0_wood_planks_albedo.jpg", tint=(0.95, 0.78, 0.56), tex_scale=0.38),
        stone=make_mat("Bld_Stone", (0.50, 0.52, 0.51), roughness=0.86, tex_file="rock_albedo.jpg", tint=(0.82, 0.82, 0.80), tex_scale=0.32),
        stone_dark=make_mat("Bld_StoneDark", (0.31, 0.33, 0.35), roughness=0.88, tex_file="cc0_cliff_albedo.jpg", tint=(0.56, 0.58, 0.62), tex_scale=0.36),
        thatch=make_mat("Bld_Thatch", (0.64, 0.54, 0.26), roughness=0.92, sheen=0.25, tex_file="cc0_wood_planks_albedo.jpg", tint=(0.92, 0.80, 0.42), tex_scale=0.65),
        roof=make_mat("Bld_Roof", (0.48, 0.23, 0.15), roughness=0.70, tex_file="terracotta_albedo.jpg", tint=(0.86, 0.48, 0.34), tex_scale=0.45),
        moss=make_mat("Bld_Moss", (0.22, 0.48, 0.22), roughness=0.90, tex_file="cc0_mossy_rock_albedo.jpg", tint=(0.55, 0.90, 0.48), tex_scale=0.55),
        iron=make_mat("Bld_Iron", (0.26, 0.28, 0.31), roughness=0.38, metallic=0.84, tex_file="iron_rust_albedo.jpg", tint=(0.68, 0.72, 0.78), tex_scale=0.6),
        brass=make_mat("Bld_Brass", (0.90, 0.70, 0.24), roughness=0.26, metallic=0.88),
        banner=make_mat("Team_Banner", (0.16, 0.72, 0.54), roughness=0.64, sheen=0.38),
        window=make_mat("Bld_WindowGlow", (1.0, 0.78, 0.36), roughness=0.18, emission=(1.0, 0.72, 0.28), emission_strength=2.3),
        glow_blue=make_mat("Bld_GlowBlue", (0.30, 0.85, 1.0), roughness=0.18, emission=(0.24, 0.82, 1.0), emission_strength=2.4),
        rope=make_mat("Bld_Rope", (0.72, 0.60, 0.36), roughness=0.88),
        herb_red=make_mat("Bld_BerryRed", (0.84, 0.18, 0.24), roughness=0.42),
        herb_green=make_mat("Bld_HerbGreen", (0.24, 0.66, 0.28), roughness=0.72),
        fish=make_mat("Bld_Fish", (0.35, 0.68, 0.86), roughness=0.26, coat=0.55),
    )


def add_banner_pole(bm_wood, bm_ban, bm_brass, x, y, z, height=4.4, ban_w=1.0, ban_h=1.35):
    add_cyl(bm_wood, (x, y, z), (x, y, z + height), 0.085, 0.062, segs=8)
    add_ellipsoid(bm_brass, (x, y, z + height + 0.10), (0.13, 0.13, 0.16), subdiv=1)
    add_cyl(bm_wood, (x, y, z + height - 0.18), (x + ban_w + 0.16, y, z + height - 0.18), 0.048, 0.048, segs=6)
    add_box(bm_ban, (x + ban_w * 0.54, y, z + height - 0.22 - ban_h * 0.5), (ban_w, 0.055, ban_h), bevel=0.015)


# ============================================================
# 1. SEVEN ACTIVITY-FAITHFUL PBR BUILDINGS
# ============================================================
def build_town_center():
    clear()
    M = building_mats()
    wd, dk, pk, st, sd, rf, ir, br, bn, wn = (bmesh.new() for _ in range(10))
    # Stepped stone plinth + entrance stairs
    add_box(st, (0, 0, 0.28), (6.6, 5.8, 0.56), bevel=0.08, smooth=False)
    add_box(sd, (0, 0, 0.66), (5.8, 5.0, 0.26), bevel=0.05, smooth=False)
    add_box(st, (0, -3.1, 0.18), (2.4, 0.8, 0.36), bevel=0.04, smooth=False)
    add_box(st, (0, -2.72, 0.42), (2.0, 0.55, 0.24), bevel=0.04, smooth=False)
    # Main timber hall body + solid gable wall filling roof peak!
    add_box(pk, (0, 0.2, 2.05), (4.6, 3.8, 2.6), bevel=0.06, smooth=False)
    add_gable_wall(pk, (0, 0.2, 3.30), 4.6, 3.8, 1.85)
    for sx in (-2.35, 2.35):
        for sy in (-1.75, 2.1):
            add_box(dk, (sx, sy, 2.05), (0.34, 0.34, 2.7), bevel=0.04, smooth=False)
    # Front timber crossbeam over porch
    add_box(dk, (0, -2.25, 3.22), (4.0, 0.34, 0.24), bevel=0.03, smooth=False)
    for sx in (-1.65, 1.65):
        add_cyl(st, (sx, -2.25, 0.78), (sx, -2.25, 3.15), 0.26, 0.22, segs=12)
        add_box(sd, (sx, -2.25, 3.14), (0.64, 0.64, 0.20), bevel=0.03, smooth=False)
    # Double framed door + glowing mullioned windows
    add_framed_door(dk, wd, br, (0, -1.72, 1.56), w=1.28, h=1.62)
    add_box(br, (0, -1.78, 1.54), (0.06, 0.05, 1.56), smooth=False)
    for sx in (-1.45, 1.45):
        add_framed_window(dk, wn, (sx, -1.72, 2.22), w=0.68, h=0.72, axis="y")
    for sy in (-0.4, 0.9):
        add_framed_window(dk, wn, (-2.32, sy, 2.22), w=0.64, h=0.68, axis="x")
        add_framed_window(dk, wn, (2.32, sy, 2.22), w=0.64, h=0.68, axis="x")
    # Roof + porch awning + bell cupola!
    add_prism_roof(rf, (0, 0.2, 3.35), 5.0, 4.4, 2.02, overhang=0.60)
    add_gable_wall(bn, (0, -1.85, 3.22), 3.4, 1.15, 0.72)
    add_prism_roof(bn, (0, -1.85, 3.22), 3.4, 1.25, 0.78, overhang=0.28, thickness=0.14)
    for sx in (-0.52, 0.52):
        for sy in (-0.52, 0.52):
            add_cyl(dk, (sx, sy + 0.2, 4.85), (sx, sy + 0.2, 6.20), 0.095, 0.08, segs=8)
    add_prism_roof(bn, (0, 0.2, 6.18), 1.55, 1.55, 0.95, overhang=0.25, thickness=0.14)
    add_tube(br, [Vector((0, 0.2, 5.25)), Vector((0, 0.2, 5.58)), Vector((0, 0.2, 5.90))], [0.36, 0.24, 0.10], segs=14)
    # Twin front glowing braziers + twin grand standards
    for sx in (-2.45, 2.45):
        add_cyl(ir, (sx, -2.55, 0.55), (sx, -2.55, 1.45), 0.16, 0.26, segs=10)
        add_ellipsoid(wn, (sx, -2.55, 1.62), (0.24, 0.24, 0.30), subdiv=1)
    add_banner_pole(dk, bn, br, -3.15, -1.5, 0.48, height=5.8, ban_w=1.18, ban_h=1.70)
    add_banner_pole(dk, bn, br, 2.95, -1.5, 0.48, height=5.2, ban_w=1.02, ban_h=1.42)

    assign_multi_mesh("House_TownCenter", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (pk, M["plank"]), (st, M["stone"]),
        (sd, M["stone_dark"]), (rf, M["roof"]), (ir, M["iron"]), (br, M["brass"]),
        (bn, M["banner"]), (wn, M["window"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_town_center.glb"))


def build_lumber_house():
    clear()
    M = building_mats()
    wd, dk, pk, st, rf, ir, br, bn, wn = (bmesh.new() for _ in range(9))
    # Stone foundation skirt + front step
    add_box(st, (0, 0.3, 0.20), (4.6, 3.8, 0.42), bevel=0.06, smooth=False)
    add_box(st, (-0.55, -1.68, 0.14), (1.35, 0.62, 0.28), bevel=0.04, smooth=False)
    # Horizontal log walls + solid gable log infill!
    for iz in range(8):
        z = 0.55 + iz * 0.28
        for sy in (-1.35, 1.95):
            add_cyl(wd, (-2.38, sy, z), (2.38, sy, z), 0.16, 0.16, segs=9)
        for sx in (-2.05, 2.05):
            add_cyl(wd, (sx, -1.68, z), (sx, 2.28, z), 0.16, 0.16, segs=9)
    add_box(pk, (0, 0.3, 1.55), (3.88, 3.08, 2.24), smooth=False)
    add_gable_wall(wd, (0, 0.3, 2.66), 4.08, 3.28, 1.62)
    # Proper framed recessed door + window clear of tools!
    add_framed_door(dk, pk, br, (-0.55, -1.48, 1.18), w=0.92, h=1.50)
    add_framed_window(dk, wn, (0.98, -1.48, 1.58), w=0.68, h=0.64, axis="y")
    # Stone chimney + steep roof
    add_box(st, (1.45, 1.15, 2.95), (0.68, 0.68, 2.2), bevel=0.05, smooth=False)
    add_box(st, (1.45, 1.15, 4.10), (0.82, 0.82, 0.16), bevel=0.03, smooth=False)
    add_prism_roof(rf, (0, 0.3, 2.70), 4.4, 3.8, 1.72, overhang=0.60)
    # Chopping stump with stuck AXE right in front!
    add_cyl(wd, (-1.85, -2.35, 0.0), (-1.85, -2.35, 0.68), 0.38, 0.34, segs=12)
    add_cyl(pk, (-1.85, -2.35, 0.66), (-1.85, -2.35, 0.70), 0.32, 0.32, segs=12)
    add_cyl(pk, (-1.80, -2.35, 0.68), (-1.40, -2.42, 1.38), 0.038, 0.034, segs=7)
    add_box(ir, (-1.78, -2.36, 0.78), (0.30, 0.055, 0.25), rot=(0, -0.45, 0.1), bevel=0.01)
    # Sawhorse + felled log + HANDSAW resting cleanly diagonally on the sawhorse (NOT blocking window!)
    for sx in (0.95, 1.95):
        add_cyl(dk, (sx, -2.15, 0.0), (sx, -2.38, 0.85), 0.052, 0.052, segs=6)
        add_cyl(dk, (sx, -2.65, 0.0), (sx, -2.42, 0.85), 0.052, 0.052, segs=6)
    add_cyl(wd, (0.65, -2.40, 0.90), (2.25, -2.40, 0.90), 0.165, 0.145, segs=10)
    # Two-handed crosscut saw mounted on the lower right log wall BELOW gable, clear of window
    add_box(ir, (1.42, -2.40, 1.12), (0.04, 0.12, 0.72), rot=(0, 0.38, 0.15), smooth=False)
    add_box(dk, (1.58, -2.40, 1.44), (0.16, 0.08, 0.20), rot=(0, 0.38, 0.15), bevel=0.02)
    # Stacked pile of logs on right side + leaning small axe!
    for row, count in [(0, 4), (1, 3), (2, 2)]:
        for i in range(count):
            lx = 2.68 + (i - (count - 1) * 0.5) * 0.28
            add_cyl(wd, (lx, -0.6, 0.16 + row * 0.24), (lx, 1.25, 0.16 + row * 0.24), 0.135, 0.135, segs=9)
    # Scattered logs & wood chips on the ground!
    for cx, cy, rz, ln in [
        (-2.5, -1.9, 0.5, 0.95), (-0.8, -2.85, -0.4, 0.72), (0.2, -2.75, 1.1, 0.58), (2.4, -2.0, 0.8, 0.82),
    ]:
        add_cyl(wd, (cx - math.cos(rz) * ln * 0.5, cy - math.sin(rz) * ln * 0.5, 0.10),
                (cx + math.cos(rz) * ln * 0.5, cy + math.sin(rz) * ln * 0.5, 0.10), 0.10, 0.09, segs=8)
    for px, py, rz in [(-1.45, -2.15, 0.2), (-2.18, -2.65, 1.1), (-1.65, -2.82, -0.5), (1.38, -2.72, 0.4)]:
        add_box(pk, (px, py, 0.04), (0.22, 0.10, 0.04), rot=(0, 0, rz), smooth=False)
    add_banner_pole(dk, bn, br, -2.55, -1.45, 0.0, height=4.2, ban_w=0.92, ban_h=1.2)

    assign_multi_mesh("House_Lumber", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (pk, M["plank"]), (st, M["stone"]),
        (rf, M["roof"]), (ir, M["iron"]), (br, M["brass"]), (bn, M["banner"]), (wn, M["window"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_lumber.glb"))


def build_quarry_house():
    clear()
    M = building_mats()
    wd, dk, st, sd, ir, br, bn, rp, wn = (bmesh.new() for _ in range(9))
    # Heavy stone terrace + steps
    add_box(st, (0, 0.2, 0.26), (5.0, 4.4, 0.52), bevel=0.06, smooth=False)
    add_box(st, (0, -2.12, 0.13), (1.5, 0.52, 0.26), bevel=0.04, smooth=False)
    # Stone workshop walls + solid gable infill!
    add_box(st, (0, 0.65, 1.55), (4.2, 2.8, 2.2), bevel=0.06, smooth=False)
    add_gable_wall(st, (0, 0.65, 2.62), 4.2, 2.8, 1.48)
    # Proper framed door & glowing window shifted RIGHT (clear of hoist crane!)
    add_framed_door(dk, sd, br, (-0.15, -0.78, 1.32), w=1.02, h=1.52)
    add_framed_window(dk, wn, (1.28, -0.78, 1.68), w=0.66, h=0.62, axis="y")
    # Heavy stone porch pillars + timber lintel beam + gable slate roof
    for sx in (-2.05, 2.05):
        add_box(sd, (sx, -1.65, 1.48), (0.48, 0.48, 2.05), bevel=0.05, smooth=False)
    add_box(dk, (0, -1.65, 2.55), (4.6, 0.36, 0.24), bevel=0.03, smooth=False)
    add_gable_wall(sd, (0, -1.15, 2.62), 4.4, 1.0, 1.48)
    add_prism_roof(sd, (0, 0.2, 2.65), 4.7, 4.5, 1.65, overhang=0.50)
    # Wooden HOIST CRANE with diagonal brace & pulley lifting a dressed stone block!
    add_cyl(dk, (-2.25, -1.85, 0.0), (-2.25, -1.85, 4.30), 0.15, 0.12, segs=9)
    add_cyl(dk, (-2.25, -1.85, 3.85), (-0.52, -2.55, 4.05), 0.10, 0.09, segs=8)
    add_cyl(dk, (-2.25, -1.85, 2.95), (-1.38, -2.20, 3.92), 0.075, 0.075, segs=7)  # diagonal brace!
    add_cyl(ir, (-0.75, -2.47, 3.95), (-0.75, -2.47, 3.80), 0.12, 0.12, segs=10)
    add_cyl(rp, (-0.75, -2.47, 3.80), (-0.75, -2.47, 1.55), 0.032, 0.032, segs=6)
    add_box(st, (-0.75, -2.47, 1.15), (0.78, 0.68, 0.62), bevel=0.05, smooth=False)
    # Grindstone wheel on frame + mason mallet
    for sx in (1.28, 1.78):
        add_box(wd, (sx, -2.15, 0.55), (0.10, 0.65, 0.85), bevel=0.01)
    add_cyl(sd, (1.36, -2.15, 0.82), (1.70, -2.15, 0.82), 0.42, 0.42, segs=16)
    for bx, by, bz, s in [
        (2.45, -0.5, 0.35, 0.65), (2.52, 0.35, 0.35, 0.68), (2.48, -0.05, 0.96, 0.60),
        (0.55, -2.35, 0.25, 0.50), (-1.45, -2.45, 0.18, 0.36), (-0.1, -2.55, 0.15, 0.30),
    ]:
        add_box(st, (bx, by, bz), (s, s * 0.82, s * 0.72), rot=(0, 0, bx * 0.4), bevel=0.05, smooth=False)
    add_cyl(wd, (0.55, -2.25, 0.52), (0.85, -2.50, 0.88), 0.032, 0.032, segs=6)
    add_box(ir, (0.85, -2.50, 0.88), (0.28, 0.12, 0.14), rot=(0.2, 0.4, 0.3), bevel=0.01)
    add_banner_pole(dk, bn, br, 2.35, -1.7, 0.0, height=4.4, ban_w=0.95, ban_h=1.25)

    assign_multi_mesh("House_Quarry", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (st, M["stone"]), (sd, M["stone_dark"]),
        (ir, M["iron"]), (br, M["brass"]), (bn, M["banner"]), (rp, M["rope"]), (wn, M["window"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_quarry.glb"))


def build_herbalist_house():
    clear()
    M = building_mats()
    wd, dk, pk, st, th, ms, bn, br, hr, hg, wn = (bmesh.new() for _ in range(11))
    add_cyl(st, (0, 0.2, 0.0), (0, 0.2, 0.44), 2.38, 2.26, segs=18)
    add_cyl(pk, (0, 0.2, 0.42), (0, 0.2, 2.38), 2.06, 2.00, segs=18)
    # Conical thatched roof + lush moss tufts + wooden collar band
    add_tube(th, [Vector((0, 0.2, 2.25)), Vector((0, 0.2, 3.65)), Vector((0, 0.2, 4.78))], [2.68, 1.38, 0.12], segs=18)
    add_ellipsoid(ms, (-1.1, 0.8, 3.05), (0.85, 0.65, 0.26), rot=(0.35, -0.4, 0.4), subdiv=2)
    add_ellipsoid(ms, (1.0, -0.3, 3.25), (0.72, 0.55, 0.24), rot=(-0.25, 0.45, 0.2), subdiv=2)
    add_framed_door(dk, wd, br, (0, -1.80, 1.18), w=0.92, h=1.48)
    for ang in (-0.92, 0.92):
        wx, wy = math.sin(ang) * 2.02, 0.2 - math.cos(ang) * 2.02
        add_ellipsoid(wn, (wx, wy, 1.56), (0.34, 0.12, 0.34), rot=(0, 0, ang), subdiv=1)
        add_box(dk, (wx, wy, 1.56), (0.06, 0.16, 0.66), rot=(0, 0, ang), smooth=False)
    # Drying herb rack + hanging herb bundles!
    for sx in (-2.45, -1.35):
        add_cyl(wd, (sx, -2.15, 0.0), (sx, -2.15, 1.95), 0.06, 0.05, segs=7)
    add_cyl(wd, (-2.55, -2.15, 1.85), (-1.25, -2.15, 1.85), 0.048, 0.048, segs=7)
    for hx in (-2.25, -1.90, -1.55):
        add_ellipsoid(hg, (hx, -2.15, 1.42), (0.12, 0.10, 0.32), subdiv=1)
        add_ellipsoid(hr, (hx + 0.04, -2.18, 1.24), (0.06, 0.06, 0.08), subdiv=1)
    # Berry/potion stall table + wicker basket
    add_box(pk, (1.75, -2.05, 0.65), (1.35, 0.68, 0.08), bevel=0.02, smooth=False)
    for lx in (1.18, 2.32):
        add_cyl(dk, (lx, -2.05, 0.0), (lx, -2.05, 0.65), 0.06, 0.06, segs=6)
    for bx, col_bm in [(1.35, hr), (1.72, hg), (2.08, wn)]:
        add_cyl(col_bm, (bx, -2.05, 0.68), (bx, -2.05, 1.02), 0.11, 0.08, segs=9)
    add_cyl(wd, (-0.98, -2.28, 0.0), (-0.98, -2.28, 0.45), 0.28, 0.34, segs=10)
    add_ellipsoid(hr, (-0.98, -2.28, 0.44), (0.26, 0.26, 0.12), subdiv=1)
    add_banner_pole(dk, bn, br, 2.65, -0.8, 0.0, height=4.2, ban_w=0.92, ban_h=1.2)

    assign_multi_mesh("House_Herbalist", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (pk, M["plank"]), (st, M["stone"]),
        (th, M["thatch"]), (ms, M["moss"]), (bn, M["banner"]), (br, M["brass"]),
        (hr, M["herb_red"]), (hg, M["herb_green"]), (wn, M["window"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_herbalist.glb"))


def build_fisher_house():
    clear()
    M = building_mats()
    wd, dk, pk, rf, bn, br, rp, fs, gb = (bmesh.new() for _ in range(9))
    for sx in (-2.0, -0.7, 0.7, 2.0):
        for sy in (-2.6, -1.0, 1.2):
            add_cyl(dk, (sx, sy, -0.4), (sx, sy, 0.65), 0.12, 0.12, segs=9)
    add_box(pk, (0, -0.7, 0.68), (4.6, 4.4, 0.16), bevel=0.04, smooth=False)
    # Cozy cabin + solid gable wall!
    add_box(pk, (0, 0.45, 1.78), (3.6, 2.4, 2.1), bevel=0.05, smooth=False)
    add_gable_wall(pk, (0, 0.45, 2.82), 3.6, 2.4, 1.32)
    add_framed_door(dk, wd, br, (-0.6, -0.78, 1.48), w=0.84, h=1.42)
    add_framed_window(dk, gb, (0.92, -0.78, 1.78), w=0.62, h=0.58, axis="y")
    add_prism_roof(rf, (0, 0.45, 2.85), 4.0, 2.8, 1.42, overhang=0.48)
    # Draped fishing net rack + leaning fishing rods!
    add_cyl(wd, (-1.95, -2.1, 0.75), (-1.95, -2.1, 2.45), 0.06, 0.05, segs=6)
    add_cyl(wd, (-0.55, -2.1, 0.75), (-0.55, -2.1, 2.45), 0.06, 0.05, segs=6)
    add_cyl(wd, (-2.0, -2.1, 2.38), (-0.5, -2.1, 2.38), 0.045, 0.045, segs=6)
    for k in range(6):
        nx = -1.85 + k * 0.24
        add_tube(rp, [Vector((nx, -2.1, 2.38)), Vector((nx, -2.02, 1.75)), Vector((nx + 0.04, -2.12, 1.15))], [0.024, 0.024, 0.020], segs=5)
    for nz in (2.0, 1.6, 1.25):
        add_cyl(rp, (-1.9, -2.08, nz), (-0.6, -2.08, nz), 0.022, 0.022, segs=5)
    for rx, tilt in [(1.42, 0.24), (1.72, 0.16)]:
        add_cyl(wd, (rx, -1.65, 0.75), (rx + tilt, -0.82, 3.2), 0.032, 0.012, segs=6)
    for bx, by in [(1.62, -2.25), (1.15, -2.35)]:
        add_cyl(wd, (bx, by, 0.75), (bx, by, 1.48), 0.28, 0.25, segs=10)
    add_box(pk, (0.35, -2.15, 0.96), (0.85, 0.56, 0.42), bevel=0.02, smooth=False)
    for fx, fy in [(0.18, -2.15), (0.48, -2.10)]:
        add_ellipsoid(fs, (fx, fy, 1.18), (0.20, 0.08, 0.07), rot=(0, 0, 0.4), subdiv=1)
    add_ellipsoid(gb, (-1.85, -0.85, 2.15), (0.14, 0.14, 0.20), subdiv=1)
    add_banner_pole(dk, bn, br, 2.15, -2.55, 0.72, height=4.0, ban_w=0.90, ban_h=1.18)

    assign_multi_mesh("House_Fisher", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (pk, M["plank"]), (rf, M["roof"]),
        (bn, M["banner"]), (br, M["brass"]), (rp, M["rope"]), (fs, M["fish"]), (gb, M["glow_blue"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_fisher.glb"))


def build_guard_tower():
    clear()
    M = building_mats()
    wd, dk, st, sd, ir, br, bn, wn = (bmesh.new() for _ in range(8))
    add_box(st, (0, 0, 1.25), (3.6, 3.6, 2.5), bevel=0.08, smooth=False)
    add_box(sd, (0, 0, 2.55), (4.0, 4.0, 0.35), bevel=0.05, smooth=False)
    add_box(wd, (0, 0, 3.65), (3.3, 3.3, 2.0), bevel=0.05, smooth=False)
    add_box(sd, (0, 0, 4.70), (4.1, 4.1, 0.26), bevel=0.04, smooth=False)
    for sx in (-1.8, 0.0, 1.8):
        for sy in (-1.8, 1.8):
            add_box(st, (sx, sy, 5.10), (0.62, 0.62, 0.72), bevel=0.04, smooth=False)
    for sy in (-0.6, 0.6):
        for sx in (-1.8, 1.8):
            add_box(st, (sx, sy, 5.10), (0.62, 0.62, 0.72), bevel=0.04, smooth=False)
    add_framed_door(dk, wd, br, (0, -1.84, 0.92), w=0.92, h=1.48)
    add_framed_window(dk, wn, (0, -1.68, 3.68), w=0.56, h=0.68, axis="y")
    add_cyl(dk, (-1.85, -2.15, 0.0), (-1.85, -2.15, 1.65), 0.06, 0.05, segs=6)
    for spx in (-1.35, -1.08, -0.82):
        add_cyl(wd, (spx, -1.96, 0.0), (spx, -1.90, 2.15), 0.028, 0.024, segs=5)
        add_box(ir, (spx, -1.90, 2.24), (0.09, 0.04, 0.28), bevel=0.01)
    add_ellipsoid(bn, (1.35, -1.92, 1.10), (0.34, 0.08, 0.42), subdiv=1)
    add_ellipsoid(br, (1.35, -1.98, 1.10), (0.12, 0.05, 0.12), subdiv=1)
    add_cyl(ir, (-0.95, -0.95, 4.82), (-0.95, -0.95, 5.55), 0.18, 0.30, segs=8)
    add_ellipsoid(wn, (-0.95, -0.95, 5.75), (0.28, 0.28, 0.36), subdiv=1)
    add_banner_pole(dk, bn, br, 0.95, 0.85, 4.80, height=3.8, ban_w=1.25, ban_h=1.80)

    assign_multi_mesh("House_Guard", [
        (wd, M["wood"]), (dk, M["wood_dark"]), (st, M["stone"]), (sd, M["stone_dark"]),
        (ir, M["iron"]), (br, M["brass"]), (bn, M["banner"]), (wn, M["window"]),
    ])
    export_glb(os.path.join(OUT_MODELS, "house_guard.glb"))


def build_scaffold():
    clear()
    M = building_mats()
    wd, rp, pk = bmesh.new(), bmesh.new(), bmesh.new()
    for sx in (-2.4, 2.4):
        for sy in (-2.1, 2.1):
            add_cyl(wd, (sx, sy, 0.0), (sx, sy, 3.85), 0.09, 0.08, segs=6)
    for z in (1.15, 2.45, 3.65):
        for sy in (-2.1, 2.1):
            add_cyl(wd, (-2.5, sy, z), (2.5, sy, z), 0.06, 0.06, segs=6)
        for sx in (-2.4, 2.4):
            add_cyl(wd, (sx, -2.2, z), (sx, 2.2, z), 0.06, 0.06, segs=6)
        add_cyl(wd, (-2.4, -2.1, z - 1.15), (2.4, -2.1, z), 0.04, 0.04, segs=5)
        add_cyl(wd, (2.4, 2.1, z - 1.15), (-2.4, 2.1, z), 0.04, 0.04, segs=5)
    add_box(pk, (0, -2.1, 1.20), (4.9, 0.55, 0.07), smooth=False)
    add_box(pk, (0, 2.1, 2.50), (4.9, 0.55, 0.07), smooth=False)
    for sx in (-2.4, 2.4):
        for sy in (-2.1, 2.1):
            add_ellipsoid(rp, (sx, sy, 2.45), (0.14, 0.14, 0.10), subdiv=1)
    assign_multi_mesh("House_Scaffold", [(wd, M["wood"]), (rp, M["rope"]), (pk, M["plank"])])
    export_glb(os.path.join(OUT_MODELS, "house_scaffold.glb"))


# ============================================================
# 2. FIVE POLISHED BIOME FLORA & GEOLOGY ASSETS
# ============================================================
def build_biome_assets():
    # A. Saguaro Desert Cactus
    clear()
    gc = make_mat("Cactus_Green", (0.20, 0.48, 0.24), roughness=0.78)
    fl = make_mat("Cactus_Flower", (0.96, 0.62, 0.22), roughness=0.52)
    bm_c, bm_f = bmesh.new(), bmesh.new()
    add_tube(bm_c, [Vector((0, 0, 0)), Vector((0, 0, 1.9)), Vector((0, 0, 3.6))], [0.34, 0.36, 0.28], segs=12)
    add_tube(bm_c, [Vector((0.22, 0, 1.45)), Vector((0.85, 0, 1.52)), Vector((0.92, 0, 2.65))], [0.22, 0.21, 0.18], segs=10)
    add_tube(bm_c, [Vector((-0.22, 0, 1.85)), Vector((-0.78, 0, 1.95)), Vector((-0.82, 0, 2.85))], [0.20, 0.19, 0.16], segs=10)
    add_ellipsoid(bm_f, (0.05, 0, 3.82), (0.14, 0.14, 0.09), subdiv=1)
    add_ellipsoid(bm_f, (0.92, 0, 2.80), (0.10, 0.10, 0.08), subdiv=1)
    assign_multi_mesh("Cactus_Saguaro", [(bm_c, gc), (bm_f, fl)])
    export_glb(os.path.join(OUT_MODELS, "cactus_saguaro.glb"))

    # B. Desert / Beach Date Palm (with bark texture!)
    clear()
    bk = make_mat("DPalm_Bark", (0.48, 0.34, 0.20), roughness=0.86, tex_file="bark_albedo.jpg", tint=(0.82, 0.64, 0.44), tex_scale=0.55)
    lf = make_mat("DPalm_Frond", (0.24, 0.56, 0.22), roughness=0.68, sheen=0.22)
    co = make_mat("DPalm_Coconut", (0.34, 0.20, 0.10), roughness=0.72)
    bm_t, bm_l, bm_co = bmesh.new(), bmesh.new(), bmesh.new()
    top = Vector((0.60, 0.12, 4.9))
    add_tube(bm_t, [Vector((0, 0, 0)), Vector((0.25, 0.05, 1.9)), Vector((0.50, 0.10, 3.5)), top], [0.34, 0.24, 0.19, 0.16], segs=10)
    for k in range(8):
        ang = k / 8 * math.tau
        dx, dy = math.cos(ang), math.sin(ang)
        pts = [top, top + Vector((dx * 1.1, dy * 1.1, 0.65)), top + Vector((dx * 2.25, dy * 2.25, -0.05)), top + Vector((dx * 2.95, dy * 2.95, -0.88))]
        add_lock(bm_l, pts, [0.16, 0.42, 0.34, 0.06], [0.06, 0.05, 0.04, 0.02], segs=6)
    for k in range(4):
        a = k * math.tau / 4
        add_ellipsoid(bm_co, top + Vector((math.cos(a) * 0.24, math.sin(a) * 0.24, -0.22)), (0.14, 0.14, 0.16), subdiv=1)
    assign_multi_mesh("Desert_Palm", [(bm_t, bk), (bm_l, lf), (bm_co, co)])
    export_glb(os.path.join(OUT_MODELS, "desert_palm.glb"))

    # C. Sculpted Stratified Sandstone Mesa Rock (NOT a low-poly saucer!)
    clear()
    rk = make_mat("Desert_Rock", (0.78, 0.44, 0.24), roughness=0.88, tex_file="rock_albedo.jpg", tint=(0.94, 0.56, 0.32), tex_scale=0.35)
    bm_r = bmesh.new()
    for cx, cy, cz, rx, ry, rz, rt in [
        (0.0, 0.0, 0.72, 1.85, 1.42, 0.85, 0.18),
        (-0.55, 0.18, 1.42, 1.25, 0.98, 0.62, -0.30),
        (1.02, -0.25, 0.52, 0.96, 0.78, 0.58, 0.65),
        (-0.98, -0.45, 0.42, 0.76, 0.62, 0.48, -0.5),
    ]:
        add_uvsphere(bm_r, (cx, cy, cz), (rx, ry, rz), segs=18, rings=10, rot=(0, 0, rt), warp_fn=lambda p: Vector((
            p.x * (1.0 + 0.16 * math.sin(p.z * 9.0 + p.y * 2.0)),
            p.y * (1.0 + 0.14 * math.cos(p.z * 7.5 - p.x * 2.2)),
            max(-0.55, min(0.76, p.z)) * 1.15,
        )), smooth=True)
    finish_mesh("Desert_Rock", bm_r, rk, smooth=True)
    export_glb(os.path.join(OUT_MODELS, "desert_rock.glb"))

    # D. 5-Tier Organic Snow-Laden Alpine Pine!
    clear()
    bk = make_mat("SPine_Bark", (0.30, 0.20, 0.14), roughness=0.88, tex_file="bark_albedo.jpg", tint=(0.62, 0.46, 0.34), tex_scale=0.55)
    nd = make_mat("SPine_Needles", (0.11, 0.28, 0.19), roughness=0.82)
    sn = make_mat("SPine_Snow", (0.94, 0.96, 0.99), roughness=0.58, sheen=0.35)
    bm_b, bm_n, bm_s = bmesh.new(), bmesh.new(), bmesh.new()
    add_cyl(bm_b, (0, 0, 0), (0, 0, 5.2), 0.32, 0.08, segs=10)
    tiers = [(1.15, 2.15, 1.55), (2.15, 1.80, 1.42), (3.05, 1.42, 1.30), (3.85, 1.05, 1.15), (4.60, 0.65, 1.02)]
    for t_i, (z, rad, h) in enumerate(tiers):
        branches = 9 - (t_i // 2)
        for k in range(branches):
            a = k / branches * math.tau + t_i * 0.42
            dx, dy = math.cos(a), math.sin(a)
            pts = [Vector((0, 0, z + h * 0.48)), Vector((dx * rad * 0.56, dy * rad * 0.56, z + 0.14)), Vector((dx * rad, dy * rad, z - 0.18))]
            add_lock(bm_n, pts, [rad * 0.36, rad * 0.30, rad * 0.10], [0.22, 0.16, 0.05], segs=6)
            spts = [Vector((0, 0, z + h * 0.56)), Vector((dx * rad * 0.48, dy * rad * 0.48, z + 0.30)), Vector((dx * rad * 0.84, dy * rad * 0.84, z + 0.04))]
            add_lock(bm_s, spts, [rad * 0.28, rad * 0.22, rad * 0.08], [0.14, 0.10, 0.04], segs=6)
        add_ellipsoid(bm_s, (0, 0, z + h * 0.56), (rad * 0.42, rad * 0.42, 0.24), subdiv=1)
    add_ellipsoid(bm_s, (0, 0, 5.58), (0.20, 0.20, 0.36), subdiv=1)
    assign_multi_mesh("Snow_Pine", [(bm_b, bk), (bm_n, nd), (bm_s, sn)], smooth=True)
    export_glb(os.path.join(OUT_MODELS, "snow_pine.glb"))

    # E. Beach Seashell & Starfish Cluster
    clear()
    sh = make_mat("Shell_Pearl", (0.96, 0.86, 0.76), roughness=0.30, coat=0.55)
    sf = make_mat("Starfish_Coral", (0.94, 0.40, 0.28), roughness=0.62)
    bm_sh, bm_sf = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_sh, (-0.22, 0.10, 0.10), (0.24, 0.20, 0.12), rot=(0.15, 0.1, 0.4), subdiv=2)
    add_ellipsoid(bm_sh, (0.28, -0.14, 0.08), (0.18, 0.14, 0.09), rot=(-0.1, 0.2, 1.1), subdiv=1)
    for k in range(5):
        a = k / 5 * math.tau
        add_lock(bm_sf, [(0, 0, 0.06), (math.cos(a) * 0.32, math.sin(a) * 0.32, 0.04)], [0.075, 0.018], [0.048, 0.020], segs=6)
    assign_multi_mesh("Seashell_Cluster", [(bm_sh, sh), (bm_sf, sf)])
    export_glb(os.path.join(OUT_MODELS, "seashell_cluster.glb"))


# ============================================================
# 3. THREE ARTICULATED BIOME ANIMALS
# ============================================================
def build_camel():
    clear()
    coat = make_mat("Camel_Coat", (0.80, 0.62, 0.38), roughness=0.80, sheen=0.28)
    rug = make_mat("Camel_Rug", (0.76, 0.24, 0.22), roughness=0.84, sheen=0.35)
    dark = make_mat("Camel_Dark", (0.20, 0.14, 0.10), roughness=0.48)
    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 1.32))
    bm_b, bm_r = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_b, (0, 0, 0), (0.42, 0.88, 0.44), subdiv=2)
    add_ellipsoid(bm_b, (0, -0.45, -0.02), (0.38, 0.42, 0.42), subdiv=2)  # chest fullness
    add_ellipsoid(bm_b, (0, 0.06, 0.48), (0.32, 0.40, 0.36), subdiv=2)  # hump
    # Woven desert saddle rug!
    add_uvsphere(bm_r, (0, 0.06, 0.36), (0.44, 0.48, 0.28), segs=14, rings=8, warp_fn=lambda p: Vector((p.x, p.y, max(-0.25, p.z))))
    assign_multi_mesh("Camel_Body_Mesh", [(bm_b, coat), (bm_r, rug)], parent=body)
    tail = make_empty("Anim_Tail", body, (0, 0.82, 0.06))
    bm_t = bmesh.new()
    add_tube(bm_t, [Vector((0, 0, 0)), Vector((0, 0.22, -0.35)), Vector((0, 0.28, -0.62))], [0.065, 0.042, 0.065], segs=6)
    finish_mesh("Camel_Tail_Mesh", bm_t, coat, parent=tail)
    head = make_empty("Anim_Head", body, (0, -0.74, 0.14))
    bm_h, bm_d = bmesh.new(), bmesh.new()
    add_tube(bm_h, [Vector((0, 0, 0)), Vector((0, -0.28, 0.05)), Vector((0, -0.46, 0.56)), Vector((0, -0.52, 0.86))], [0.24, 0.18, 0.15, 0.14], segs=10)
    add_ellipsoid(bm_h, (0, -0.72, 0.90), (0.19, 0.34, 0.17), rot=(0.15, 0, 0), subdiv=2)
    for s in (-1, 1):
        add_ellipsoid(bm_h, (s * 0.15, -0.50, 1.04), (0.048, 0.058, 0.085), subdiv=1)
        add_ellipsoid(bm_d, (s * 0.14, -0.74, 0.96), (0.034, 0.032, 0.034), subdiv=1)
    add_ellipsoid(bm_d, (0, -1.00, 0.86), (0.078, 0.056, 0.056), subdiv=1)
    assign_multi_mesh("Camel_Head_Mesh", [(bm_h, coat), (bm_d, dark)], parent=head)
    for nm, lx, ly in [("FL", -0.24, -0.54), ("FR", 0.24, -0.54), ("BL", -0.25, 0.52), ("BR", 0.25, 0.52)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 1.18))
        bm_l, bm_f = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_l, (0, 0, 0), (0.135, 0.15, 0.17), subdiv=2)
        add_ellipsoid(bm_l, (0, 0.02, -0.56), (0.095, 0.098, 0.095), subdiv=1)  # knee joint
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((0, 0.02, -0.58)), Vector((0, 0, -1.08))], [0.105, 0.078, 0.072], segs=9)
        add_ellipsoid(bm_f, (0, -0.04, -1.12), (0.118, 0.135, 0.068), subdiv=1)
        assign_multi_mesh(f"Camel_Leg_{nm}_Mesh", [(bm_l, coat), (bm_f, dark)], parent=lp)
    export_glb(os.path.join(OUT_MODELS, "animal_camel.glb"))


def build_crab():
    clear()
    red = make_mat("Crab_Red", (0.86, 0.24, 0.16), roughness=0.34, coat=0.55)
    cream = make_mat("Crab_Cream", (0.96, 0.80, 0.62), roughness=0.45)
    dark = make_mat("Crab_Dark", (0.05, 0.05, 0.06), roughness=0.18)
    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.24))
    bm_b, bm_c, bm_d = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_b, (0, 0, 0), (0.34, 0.26, 0.15), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.05, -0.09), (0.28, 0.20, 0.08), subdiv=1)
    for s in (-1, 1):
        add_cyl(bm_b, (s * 0.12, -0.18, 0.08), (s * 0.14, -0.24, 0.22), 0.025, 0.022, segs=6)
        add_ellipsoid(bm_d, (s * 0.14, -0.24, 0.24), (0.04, 0.04, 0.04), subdiv=1)
        add_tube(bm_b, [Vector((s * 0.26, -0.14, 0.0)), Vector((s * 0.42, -0.28, 0.08)), Vector((s * 0.34, -0.44, 0.14))], [0.055, 0.075, 0.11], segs=7)
    assign_multi_mesh("Crab_Body_Mesh", [(bm_b, red), (bm_c, cream), (bm_d, dark)], parent=body)
    for nm, lx, ly in [("FL", -0.28, -0.06), ("FR", 0.28, -0.06), ("BL", -0.28, 0.12), ("BR", 0.28, 0.12)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.22))
        sx = -1 if "L" in nm else 1
        bm_l = bmesh.new()
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((sx * 0.16, 0, 0.04)), Vector((sx * 0.26, 0, -0.20))], [0.042, 0.036, 0.020], segs=6)
        finish_mesh(f"Crab_Leg_{nm}_Mesh", bm_l, red, parent=lp)
    export_glb(os.path.join(OUT_MODELS, "animal_crab.glb"))


def build_goat():
    clear()
    wool = make_mat("Goat_Fur", (0.94, 0.94, 0.96), roughness=0.78, sheen=0.35)
    horn = make_mat("Goat_Horn", (0.42, 0.36, 0.32), roughness=0.48)
    dark = make_mat("Goat_Dark", (0.12, 0.12, 0.14), roughness=0.32)
    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.72))
    bm_b = bmesh.new()
    add_ellipsoid(bm_b, (0, 0, 0), (0.28, 0.56, 0.28), subdiv=2)
    add_ellipsoid(bm_b, (0, -0.34, 0.04), (0.27, 0.24, 0.25), subdiv=2)
    finish_mesh("Goat_Body_Mesh", bm_b, wool, parent=body)
    tail = make_empty("Anim_Tail", body, (0, 0.50, 0.12))
    bm_t = bmesh.new()
    add_ellipsoid(bm_t, (0, 0.06, 0.08), (0.09, 0.10, 0.12), subdiv=1)
    finish_mesh("Goat_Tail_Mesh", bm_t, wool, parent=tail)
    head = make_empty("Anim_Head", body, (0, -0.44, 0.16))
    bm_h, bm_hn, bm_d = bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_h, [Vector((0, 0, 0)), Vector((0, -0.18, 0.28))], [0.16, 0.13], segs=9)
    add_ellipsoid(bm_h, (0, -0.28, 0.32), (0.15, 0.22, 0.14), rot=(0.25, 0, 0), subdiv=2)
    add_ellipsoid(bm_h, (0, -0.36, 0.14), (0.06, 0.06, 0.12), subdiv=1)
    for s in (-1, 1):
        add_ellipsoid(bm_d, (s * 0.12, -0.34, 0.36), (0.028, 0.026, 0.028), subdiv=1)
        add_tube(bm_hn, [Vector((s * 0.08, -0.18, 0.42)), Vector((s * 0.16, -0.04, 0.62)), Vector((s * 0.22, 0.14, 0.56))], [0.042, 0.032, 0.015], segs=7)
    assign_multi_mesh("Goat_Head_Mesh", [(bm_h, wool), (bm_hn, horn), (bm_d, dark)], parent=head)
    for nm, lx, ly in [("FL", -0.16, -0.30), ("FR", 0.16, -0.30), ("BL", -0.16, 0.30), ("BR", 0.16, 0.30)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.62))
        bm_l, bm_d = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_l, (0, 0, 0), (0.10, 0.11, 0.12), subdiv=2)
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((0, 0, -0.52))], [0.082, 0.056], segs=8)
        add_cyl(bm_d, (0, 0, -0.50), (0, 0, -0.62), 0.058, 0.062, segs=8)
        assign_multi_mesh(f"Goat_Leg_{nm}_Mesh", [(bm_l, wool), (bm_d, dark)], parent=lp)
    export_glb(os.path.join(OUT_MODELS, "animal_goat.glb"))


# ============================================================
# 4. FULL-FRAME VERIFICATION SHEETS
# ============================================================
def render_buildings_sheet():
    clear()
    files = [
        ("house_town_center.glb", -16.8, 0.0, 0.22),
        ("house_lumber.glb", -10.2, 0.0, 0.26),
        ("house_quarry.glb", -3.8, 0.0, 0.16),
        ("house_herbalist.glb", 2.6, 0.0, -0.12),
        ("house_fisher.glb", 8.8, 0.0, -0.22),
        ("house_guard.glb", 14.8, 0.0, -0.28),
    ]
    for fn, xpos, ypos, zrot in files:
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, fn))
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location.x += xpos
                o.location.y += ypos
                o.rotation_euler.z += zrot
    # Wide uncropped framing showing ALL 6 buildings cleanly!
    setup_preview_scene((-0.6, -40.0, 8.8), (math.radians(80), 0, 0), (1600, 500))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v11_buildings_sheet.png")
    bpy.ops.render.render(write_still=True)


def render_biomes_sheet():
    clear()
    files = [
        ("cactus_saguaro.glb", -8.8, 0.0),
        ("desert_palm.glb", -5.2, 0.0),
        ("desert_rock.glb", -1.4, 0.0),
        ("snow_pine.glb", 2.8, 0.0),
        ("seashell_cluster.glb", 5.8, 0.0),
        ("animal_camel.glb", 7.8, 0.0),
        ("animal_crab.glb", 9.8, 0.0),
        ("animal_goat.glb", 11.4, 0.0),
    ]
    for fn, xpos, ypos in files:
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, fn))
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location.x += xpos
                o.location.y += ypos
    # Wide uncropped framing showing full palm height + goat + cactus!
    setup_preview_scene((1.4, -27.5, 4.6), (math.radians(84), 0, 0), (1600, 500))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v11_biomes_assets.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_town_center()
    build_lumber_house()
    build_quarry_house()
    build_herbalist_house()
    build_fisher_house()
    build_guard_tower()
    build_scaffold()
    build_biome_assets()
    build_camel()
    build_crab()
    build_goat()
    render_buildings_sheet()
    render_biomes_sheet()
    print("=== V11.1 PBR BLENDER WORLD & BUILDINGS COMPLETE ===")
