import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath("public/models")
PREVIEW_PATH = os.path.abspath(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b/v18_buildings_sheet.png"
)
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, rough=0.72, metal=0.0, emit=None, emit_str=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    return m


def make_palette():
    return {
        "wood": make_mat("v18_wood", (0.34, 0.17, 0.08), rough=0.78),
        "wood_dark": make_mat("v18_wood_dark", (0.16, 0.08, 0.04), rough=0.82),
        "plank": make_mat("v18_plank", (0.50, 0.29, 0.12), rough=0.72),
        "stone": make_mat("v18_stone", (0.36, 0.35, 0.33), rough=0.86),
        "stone_light": make_mat("v18_stone_light", (0.50, 0.47, 0.43), rough=0.80),
        "stone_dark": make_mat("v18_stone_dark", (0.21, 0.22, 0.24), rough=0.88),
        "roof_thatch": make_mat("v18_roof_thatch", (0.62, 0.42, 0.14), rough=0.90),
        "roof_terra": make_mat("v18_roof_terra", (0.58, 0.16, 0.09), rough=0.74),
        "roof_slate": make_mat("v18_roof_slate", (0.13, 0.21, 0.34), rough=0.66),
        "roof_moss": make_mat("v18_roof_moss", (0.15, 0.36, 0.17), rough=0.82),
        "plaster": make_mat("v18_plaster", (0.76, 0.68, 0.54), rough=0.84),
        "iron": make_mat("v18_iron", (0.20, 0.23, 0.27), rough=0.40, metal=0.84),
        "brass": make_mat("v18_brass", (0.80, 0.56, 0.14), rough=0.32, metal=0.88),
        "sail": make_mat("v18_sail", (0.90, 0.84, 0.70), rough=0.86),
        "rope": make_mat("v18_rope", (0.52, 0.40, 0.20), rough=0.92),
        "herb": make_mat("v18_herb", (0.16, 0.48, 0.19), rough=0.84),
        "window": make_mat("house_window", (0.16, 0.22, 0.28), rough=0.22, metal=0.35, emit=(1.0, 0.66, 0.24), emit_str=0.85),
        "glow": make_mat("lantern_glow", (1.0, 0.78, 0.30), rough=0.2, emit=(1.0, 0.62, 0.18), emit_str=3.5),
        "banner": make_mat("team_banner", (0.12, 0.66, 0.48), rough=0.72),
    }


def add_box(bm, center, size, rot=(0, 0, 0), bevel=0.0):
    m = Matrix.Translation(center)
    if any(rot):
        m = m @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = res["verts"]
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
    return verts


def add_cyl(bm, center, r1, r2, h, segs=10, rot=(0, 0, 0)):
    m = Matrix.Translation(center)
    if any(rot):
        m = m @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h, matrix=m)
    return res["verts"]


def add_gable_roof(bm, center, width, depth, height, overhang=0.35):
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    cx, cy, cz = center
    pts = [
        (cx - hw, cy - hd, cz),
        (cx + hw, cy - hd, cz),
        (cx + hw, cy + hd, cz),
        (cx - hw, cy + hd, cz),
        (cx - hw, cy, cz + height),
        (cx + hw, cy, cz + height),
    ]
    vs = [bm.verts.new(p) for p in pts]
    faces = [
        (vs[0], vs[1], vs[5], vs[4]),
        (vs[2], vs[3], vs[4], vs[5]),
        (vs[0], vs[4], vs[3]),
        (vs[1], vs[2], vs[5]),
        (vs[0], vs[3], vs[2], vs[1]),
    ]
    for f in faces:
        bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def finish_group(name, parts_dict, pal):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    objs = []
    for mat_key, bm in parts_dict.items():
        if len(bm.verts) == 0:
            bm.free()
            continue
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"{name}_{mat_key}")
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = mat_key in ("rope", "glow", "herb")
        obj = bpy.data.objects.new(f"{name}_{mat_key}", mesh)
        obj.data.materials.append(pal[mat_key])
        col.objects.link(obj)
        objs.append(obj)
    return objs


def make_parts(pal):
    return {k: bmesh.new() for k in pal.keys()}


def export_model(name, builder):
    clear_scene()
    pal = make_palette()
    p = make_parts(pal)
    builder(p)
    objs = finish_group(name, p, pal)
    out_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in objs)
    sz = os.path.getsize(out_path) // 1024
    print(f"Exported {name}.glb ({sz} KB, {tris} faces)")


def add_banner_pole(p, x, y, z, h=2.8, flag_w=0.95, flag_h=0.55):
    add_cyl(p["wood_dark"], (x, y, z + h * 0.5), 0.06, 0.045, h, 8)
    add_cyl(p["brass"], (x, y, z + h + 0.06), 0.08, 0.02, 0.14, 8)
    add_box(p["banner"], (x + flag_w * 0.5 + 0.02, y, z + h - flag_h * 0.55), (flag_w, 0.05, flag_h), bevel=0.01)


def add_lantern(p, x, y, z):
    add_box(p["iron"], (x, y, z + 0.16), (0.18, 0.18, 0.06))
    add_cyl(p["glow"], (x, y, z), 0.10, 0.10, 0.24, 8)
    add_box(p["iron"], (x, y, z - 0.14), (0.16, 0.16, 0.05))


# ---------------- 1. TOWN CENTER (Lv1 Wood Hall / Lv2 Timber Manor / Lv3 Stone Keep) ----------------
def build_tc_lv1(p):
    add_box(p["stone"], (0, 0, 0.28), (5.2, 4.4, 0.56), bevel=0.06)
    add_box(p["wood"], (0, 0.15, 1.55), (4.5, 3.6, 2.05), bevel=0.05)
    for cx in (-2.2, 2.2):
        for cy in (-1.6, 1.9):
            add_cyl(p["wood_dark"], (cx, cy, 1.6), 0.18, 0.16, 2.2, 8)
    # Front porch
    add_box(p["plank"], (0, -2.1, 0.22), (2.6, 1.1, 0.35), bevel=0.04)
    for px in (-1.15, 1.15):
        add_cyl(p["wood_dark"], (px, -2.45, 1.15), 0.11, 0.10, 1.75, 8)
    add_gable_roof(p["roof_thatch"], (0, -2.05, 1.95), 2.5, 1.0, 0.72, 0.18)
    add_gable_roof(p["roof_thatch"], (0, 0.15, 2.55), 4.7, 3.8, 1.85, 0.55)
    add_box(p["wood_dark"], (0, -1.66, 1.12), (1.1, 0.14, 1.55), bevel=0.02)
    add_box(p["brass"], (0.34, -1.75, 1.12), (0.09, 0.09, 0.09))
    for wx in (-1.35, 1.35):
        add_box(p["window"], (wx, -1.67, 1.52), (0.68, 0.10, 0.68))
        add_box(p["wood_dark"], (wx, -1.72, 1.52), (0.76, 0.08, 0.09))
    add_box(p["stone_dark"], (1.45, 0.65, 3.65), (0.72, 0.72, 1.6), bevel=0.04)
    add_lantern(p, -1.18, -2.45, 1.68)
    add_banner_pole(p, 2.15, -2.05, 0.25, 3.7, 1.15, 0.68)


def build_tc_lv2(p):
    add_box(p["stone_dark"], (0, 0, 0.42), (5.8, 4.9, 0.84), bevel=0.07)
    add_box(p["plaster"], (0, 0.15, 2.15), (4.8, 3.9, 2.65), bevel=0.04)
    # Exposed half-timber framing
    for cx in (-2.38, -0.8, 0.8, 2.38):
        add_box(p["wood_dark"], (cx, -1.82, 2.15), (0.18, 0.12, 2.65))
        add_box(p["wood_dark"], (cx, 2.12, 2.15), (0.18, 0.12, 2.65))
    add_box(p["wood_dark"], (0, -1.82, 2.15), (4.95, 0.12, 0.16))
    add_gable_roof(p["roof_terra"], (0, 0.15, 3.45), 5.0, 4.1, 2.1, 0.62)
    # Central bell gable
    add_box(p["stone_light"], (0, -0.9, 4.95), (1.35, 1.35, 1.5), bevel=0.05)
    add_gable_roof(p["roof_terra"], (0, -0.9, 5.65), 1.5, 1.5, 0.95, 0.25)
    add_box(p["wood_dark"], (0, -1.84, 1.35), (1.28, 0.18, 1.85), bevel=0.03)
    for wx in (-1.55, 1.55):
        add_box(p["window"], (wx, -1.84, 2.62), (0.72, 0.12, 0.72))
        add_box(p["window"], (wx, -1.84, 1.48), (0.68, 0.12, 0.68))
    add_box(p["stone"], (0, -2.4, 0.28), (3.0, 1.3, 0.56), bevel=0.05)
    add_lantern(p, -1.1, -2.45, 2.0)
    add_lantern(p, 1.1, -2.45, 2.0)
    add_banner_pole(p, 0, -0.9, 6.45, 1.65, 1.25, 0.70)


def build_tc_lv3(p):
    # Fortified Stone Keep / Citadel!
    add_box(p["stone_dark"], (0, 0, 0.45), (6.8, 5.8, 0.90), bevel=0.08)
    add_box(p["stone_light"], (0, 0.1, 2.75), (5.5, 4.4, 3.85), bevel=0.07)
    # 4 corner crenelated stone turrets
    for tx in (-2.75, 2.75):
        for ty in (-2.1, 2.3):
            add_cyl(p["stone"], (tx, ty, 2.95), 0.92, 0.86, 5.1, 10)
            add_cyl(p["stone_dark"], (tx, ty, 5.55), 1.06, 1.06, 0.35, 10)
            add_cyl(p["roof_slate"], (tx, ty, 6.55), 1.08, 0.06, 1.85, 10)
    # Central stone keep tower
    add_box(p["stone"], (0, 0.3, 5.55), (2.7, 2.5, 2.65), bevel=0.06)
    add_gable_roof(p["roof_slate"], (0, 0.3, 6.85), 2.9, 2.7, 1.55, 0.32)
    # Battlements across front parapet
    for bx in (-1.4, -0.5, 0.5, 1.4):
        add_box(p["stone_dark"], (bx, -2.05, 4.82), (0.48, 0.42, 0.46), bevel=0.03)
    # Grand arched gate & windows
    add_box(p["stone_dark"], (0, -2.12, 1.45), (1.85, 0.36, 2.15), bevel=0.05)
    add_box(p["wood_dark"], (0, -2.18, 1.32), (1.35, 0.24, 1.85), bevel=0.02)
    add_box(p["brass"], (-0.28, -2.32, 1.25), (0.10, 0.08, 0.12))
    add_box(p["brass"], (0.28, -2.32, 1.25), (0.10, 0.08, 0.12))
    for wx in (-1.4, 1.4):
        add_box(p["window"], (wx, -2.13, 3.25), (0.72, 0.12, 0.92))
    add_box(p["window"], (0, -0.98, 5.65), (0.82, 0.12, 1.05))
    add_lantern(p, -1.25, -2.42, 2.1)
    add_lantern(p, 1.25, -2.42, 2.1)
    add_box(p["banner"], (-2.75, -2.98, 3.65), (0.78, 0.06, 1.85), bevel=0.01)
    add_box(p["banner"], (2.75, -2.98, 3.65), (0.78, 0.06, 1.85), bevel=0.01)
    add_banner_pole(p, 0, 0.3, 8.2, 1.8, 1.4, 0.78)


# ---------------- 2. LUMBERJACK CABIN (Lv1 Wood / Lv3 Stone Lodge) ----------------
def build_lumber_lv1(p):
    add_box(p["stone"], (0, 0, 0.18), (4.4, 3.6, 0.36), bevel=0.05)
    add_box(p["wood"], (-0.3, 0.2, 1.25), (3.4, 2.8, 1.85), bevel=0.05)
    add_gable_roof(p["roof_thatch"], (-0.3, 0.2, 2.18), 3.6, 3.0, 1.45, 0.45)
    add_box(p["wood_dark"], (-0.3, -1.22, 0.96), (0.92, 0.14, 1.38))
    add_box(p["window"], (0.65, -1.22, 1.28), (0.58, 0.10, 0.56))
    # Stacked logs + chopping stump + axe
    for row in range(3):
        for col in range(3 - row):
            add_cyl(p["wood_dark"], (1.85 + col * 0.24 + row * 0.12, 0.0, 0.28 + row * 0.22), 0.11, 0.11, 1.45, 8, (math.pi / 2, 0, 0))
    add_cyl(p["wood"], (-1.55, -1.55, 0.32), 0.34, 0.30, 0.64, 10)
    add_box(p["iron"], (-1.55, -1.55, 0.76), (0.06, 0.32, 0.24), rot=(0, 0.3, 0))
    add_cyl(p["plank"], (-1.35, -1.55, 0.98), 0.035, 0.03, 0.72, 6, (0, 0.45, 0))
    add_lantern(p, 0.35, -1.35, 1.55)
    add_banner_pole(p, -2.15, -1.35, 0.1, 2.9, 0.9, 0.52)


def build_lumber_lv3(p):
    add_box(p["stone_dark"], (0, 0, 0.35), (4.9, 4.0, 0.70), bevel=0.06)
    add_box(p["stone_light"], (-0.25, 0.18, 1.65), (3.9, 3.2, 1.95), bevel=0.06)
    add_box(p["wood_dark"], (-0.25, -1.45, 1.65), (4.05, 0.12, 0.18))
    add_gable_roof(p["roof_slate"], (-0.25, 0.18, 2.62), 4.1, 3.4, 1.65, 0.5)
    add_box(p["stone_dark"], (1.1, 0.65, 3.25), (0.68, 0.68, 1.85), bevel=0.04)
    add_box(p["wood_dark"], (-0.25, -1.45, 1.15), (1.05, 0.18, 1.62))
    add_box(p["window"], (0.78, -1.45, 1.65), (0.66, 0.12, 0.66))
    add_box(p["window"], (-1.28, -1.45, 1.65), (0.66, 0.12, 0.66))
    # Covered log rack
    for col in range(3):
        add_cyl(p["plank"], (2.05, 0.0, 0.45 + col * 0.24), 0.12, 0.12, 1.8, 8, (math.pi / 2, 0, 0))
    add_lantern(p, -0.95, -1.56, 1.85)
    add_banner_pole(p, 2.25, -1.55, 0.15, 3.5, 1.05, 0.58)


# ---------------- 3. QUARRY / STONEMASON (Lv1 / Lv3) ----------------
def build_quarry_lv1(p):
    add_box(p["stone_dark"], (0, 0, 0.24), (4.8, 3.9, 0.48), bevel=0.06)
    add_box(p["stone"], (-0.4, 0.2, 1.38), (3.4, 2.9, 1.85), bevel=0.06)
    add_gable_roof(p["roof_terra"], (-0.4, 0.2, 2.30), 3.6, 3.1, 1.38, 0.42)
    add_box(p["wood_dark"], (-0.4, -1.27, 1.06), (0.98, 0.15, 1.48))
    add_box(p["window"], (0.65, -1.27, 1.42), (0.56, 0.10, 0.56))
    # Jib crane & cut stone blocks
    add_cyl(p["wood_dark"], (1.8, 0.1, 1.65), 0.14, 0.12, 3.0, 8)
    add_box(p["wood"], (1.55, -0.45, 2.95), (1.85, 0.18, 0.18), rot=(0, 0.25, -0.45))
    add_box(p["stone_light"], (1.75, -1.15, 0.55), (0.85, 0.65, 0.55), bevel=0.04)
    add_box(p["stone_light"], (1.45, -1.15, 1.02), (0.68, 0.55, 0.45), bevel=0.04)
    add_lantern(p, -1.15, -1.42, 1.58)
    add_banner_pole(p, -2.1, -1.5, 0.15, 3.1, 0.92, 0.54)


def build_quarry_lv3(p):
    add_box(p["stone_dark"], (0, 0, 0.42), (5.4, 4.4, 0.84), bevel=0.07)
    add_box(p["stone_light"], (-0.25, 0.15, 1.98), (4.2, 3.4, 2.35), bevel=0.07)
    add_gable_roof(p["roof_slate"], (-0.25, 0.15, 3.15), 4.4, 3.6, 1.55, 0.45)
    add_box(p["stone_dark"], (-0.25, -1.58, 1.35), (1.35, 0.28, 1.9), bevel=0.05)
    add_box(p["wood_dark"], (-0.25, -1.62, 1.25), (0.98, 0.18, 1.62))
    add_box(p["window"], (1.05, -1.58, 2.05), (0.68, 0.12, 0.68))
    add_box(p["window"], (-1.55, -1.58, 2.05), (0.68, 0.12, 0.68))
    add_box(p["stone_dark"], (1.4, 0.8, 3.9), (0.85, 0.85, 2.1), bevel=0.05)
    add_cyl(p["iron"], (2.15, -0.5, 2.2), 0.14, 0.12, 3.8, 8)
    add_box(p["iron"], (1.85, -1.1, 3.7), (1.9, 0.18, 0.18), rot=(0, 0.2, -0.4))
    add_lantern(p, -1.1, -1.78, 2.0)
    add_banner_pole(p, -2.3, -1.6, 0.25, 3.7, 1.05, 0.6)


# ---------------- 4. HERBALIST (Lv1 / Lv3) ----------------
def build_herb_lv1(p):
    add_box(p["stone"], (0, 0, 0.16), (3.8, 3.4, 0.32), bevel=0.05)
    add_cyl(p["plaster"], (0, 0.1, 1.22), 1.65, 1.58, 1.85, 12)
    add_cyl(p["roof_moss"], (0, 0.1, 2.9), 2.15, 0.12, 1.85, 12)
    add_box(p["wood_dark"], (0, -1.48, 0.96), (0.86, 0.18, 1.38))
    add_box(p["window"], (1.05, -1.15, 1.32), (0.48, 0.12, 0.48), rot=(0, 0, -0.65))
    # Herb planter beds
    add_box(p["wood"], (-1.5, -1.3, 0.28), (0.95, 0.65, 0.36), bevel=0.03)
    add_cyl(p["herb"], (-1.5, -1.3, 0.56), 0.36, 0.22, 0.32, 8)
    add_box(p["wood"], (1.5, -1.3, 0.28), (0.95, 0.65, 0.36), bevel=0.03)
    add_cyl(p["herb"], (1.5, -1.3, 0.56), 0.36, 0.22, 0.32, 8)
    add_lantern(p, 0.62, -1.58, 1.52)
    add_banner_pole(p, -1.85, -0.6, 0.15, 2.8, 0.85, 0.5)


def build_herb_lv3(p):
    add_box(p["stone_dark"], (0, 0, 0.3), (4.6, 4.0, 0.6), bevel=0.06)
    add_cyl(p["stone_light"], (0, 0.1, 1.65), 1.95, 1.88, 2.15, 12)
    add_cyl(p["roof_moss"], (0, 0.1, 3.6), 2.45, 0.22, 2.05, 12)
    # Conservatory skylight panes
    add_box(p["window"], (0, -1.25, 3.15), (0.92, 0.18, 0.72), rot=(0.68, 0, 0))
    add_box(p["wood_dark"], (0, -1.78, 1.12), (1.05, 0.20, 1.58))
    add_box(p["stone"], (-1.75, -1.5, 0.42), (1.05, 0.75, 0.52), bevel=0.04)
    add_cyl(p["herb"], (-1.75, -1.5, 0.78), 0.42, 0.26, 0.38, 8)
    add_box(p["stone"], (1.75, -1.5, 0.42), (1.05, 0.75, 0.52), bevel=0.04)
    add_cyl(p["herb"], (1.75, -1.5, 0.78), 0.42, 0.26, 0.38, 8)
    add_lantern(p, 0.78, -1.88, 1.75)
    add_banner_pole(p, 0, 0.1, 4.6, 1.5, 0.95, 0.55)


# ---------------- 5. FISHER HUT (Lv1 / Lv3) ----------------
def build_fisher_lv1(p):
    # Timber stilts & deck
    for sx in (-1.75, 1.75):
        for sy in (-1.65, 1.45):
            add_cyl(p["wood_dark"], (sx, sy, 0.48), 0.13, 0.12, 0.96, 8)
    add_box(p["plank"], (0, -0.1, 0.92), (4.1, 3.6, 0.20), bevel=0.03)
    add_box(p["wood"], (0, 0.25, 1.88), (3.1, 2.5, 1.75), bevel=0.04)
    add_gable_roof(p["roof_slate"], (0, 0.25, 2.75), 3.3, 2.7, 1.32, 0.42)
    add_box(p["wood_dark"], (0, -1.02, 1.62), (0.88, 0.14, 1.28))
    add_box(p["window"], (0.95, -1.02, 1.92), (0.52, 0.10, 0.52))
    # Net drying frame
    add_cyl(p["wood_dark"], (1.55, -1.35, 1.65), 0.05, 0.05, 1.45, 6)
    add_cyl(p["wood_dark"], (2.0, -0.75, 1.65), 0.05, 0.05, 1.45, 6)
    add_box(p["rope"], (1.78, -1.05, 1.82), (0.65, 0.04, 0.85), rot=(0, 0, 0.9))
    add_lantern(p, -0.95, -1.55, 1.65)
    add_banner_pole(p, -1.78, -1.55, 0.98, 2.3, 0.85, 0.48)


def build_fisher_lv3(p):
    add_box(p["stone_dark"], (0, -0.1, 0.5), (4.8, 4.2, 1.0), bevel=0.06)
    add_box(p["stone_light"], (-0.4, 0.15, 1.95), (3.3, 2.9, 1.95), bevel=0.06)
    add_gable_roof(p["roof_slate"], (-0.4, 0.15, 2.92), 3.5, 3.1, 1.35, 0.42)
    # Mini beacon lighthouse tower on right
    add_cyl(p["stone_light"], (1.55, 0.15, 2.65), 0.78, 0.58, 3.4, 10)
    add_cyl(p["glow"], (1.55, 0.15, 4.55), 0.42, 0.42, 0.55, 10)
    add_cyl(p["roof_slate"], (1.55, 0.15, 5.15), 0.68, 0.06, 0.78, 10)
    add_box(p["wood_dark"], (-0.4, -1.32, 1.65), (0.98, 0.18, 1.45))
    add_box(p["window"], (-1.3, -1.32, 1.95), (0.58, 0.10, 0.58))
    add_banner_pole(p, -2.05, -1.55, 0.95, 2.9, 0.95, 0.54)


# ---------------- 6. SAWMILL (Scierie: Bois -> Planches!) ----------------
def build_sawmill(p):
    add_box(p["stone"], (0, 0, 0.18), (5.6, 4.0, 0.36), bevel=0.05)
    # 6 heavy timber posts supporting open-air mill roof
    for px in (-2.4, 0, 2.4):
        for py in (-1.65, 1.65):
            add_cyl(p["wood_dark"], (px, py, 1.65), 0.15, 0.14, 2.75, 8)
    add_gable_roof(p["roof_terra"], (0, 0, 2.98), 5.4, 3.8, 1.55, 0.48)
    # Central saw table + shiny iron circular blade + log on rollers
    add_box(p["wood"], (0, 0, 0.88), (3.4, 1.15, 0.24), bevel=0.03)
    for lx in (-1.4, 1.4):
        for ly in (-0.42, 0.42):
            add_box(p["wood_dark"], (lx, ly, 0.52), (0.20, 0.20, 0.52))
    # Iron circular saw blade
    add_cyl(p["iron"], (0.05, 0.0, 1.18), 0.58, 0.58, 0.06, 18, (math.pi / 2, 0, 0))
    add_cyl(p["brass"], (0.05, 0.0, 1.18), 0.14, 0.14, 0.10, 10, (math.pi / 2, 0, 0))
    # Log being cut + neat plank stack
    add_cyl(p["wood_dark"], (-1.0, 0.0, 1.18), 0.24, 0.22, 1.4, 10, (0, math.pi / 2, 0))
    for i in range(4):
        add_box(p["plank"], (1.55, -1.15, 0.46 + i * 0.13), (1.75, 0.72, 0.10), bevel=0.015)
    add_lantern(p, -2.4, -1.65, 2.25)
    add_banner_pole(p, 2.55, -1.7, 0.18, 3.3, 1.05, 0.58)


# ---------------- 7. CARPENTER WORKSHOP (Menuiserie: Planches -> Tables, Bancs, Matériaux!) ----------------
def build_workshop(p):
    add_box(p["stone"], (0, 0, 0.22), (5.0, 4.2, 0.44), bevel=0.05)
    add_box(p["plaster"], (-0.3, 0.35, 1.48), (3.8, 2.8, 2.08), bevel=0.04)
    for tx in (-2.2, 1.6):
        add_box(p["wood_dark"], (tx, -1.07, 1.48), (0.18, 0.12, 2.1))
    add_gable_roof(p["roof_terra"], (-0.3, 0.35, 2.52), 4.1, 3.1, 1.55, 0.48)
    add_box(p["wood_dark"], (-0.3, -1.08, 1.12), (1.02, 0.15, 1.52))
    add_box(p["window"], (0.78, -1.08, 1.52), (0.68, 0.10, 0.62))
    # Outdoor covered carpentry bench + vise + lumber rack
    add_box(p["plank"], (-0.2, -1.75, 0.92), (2.2, 0.78, 0.14), bevel=0.02)
    for bx in (-1.1, 0.7):
        add_box(p["wood_dark"], (bx, -1.75, 0.56), (0.18, 0.62, 0.62))
    add_box(p["iron"], (-1.1, -2.18, 0.88), (0.26, 0.16, 0.20))
    # Stacked finished planks leaning on right wall
    for i in range(4):
        add_box(p["plank"], (1.88, 0.0, 0.92), (0.12, 0.68, 1.65), rot=(0, -0.32 + i * 0.04, 0), bevel=0.01)
    add_lantern(p, -1.15, -1.25, 1.92)
    add_banner_pole(p, 2.15, -1.65, 0.2, 3.3, 1.0, 0.56)


# ---------------- 8. ARCHER WATCHTOWER (Lv1 Timber / Lv3 Fortified Stone Bastion) ----------------
def build_guard_lv1(p):
    add_box(p["stone_dark"], (0, 0, 0.35), (3.1, 3.1, 0.70), bevel=0.06)
    for lx in (-1.12, 1.12):
        for ly in (-1.12, 1.12):
            add_cyl(p["wood_dark"], (lx, ly, 2.35), 0.18, 0.15, 3.85, 8)
    # Cross braces
    add_box(p["wood"], (0, -1.12, 1.85), (2.4, 0.12, 0.16), rot=(0, 0.55, 0))
    add_box(p["wood"], (0, 1.12, 1.85), (2.4, 0.12, 0.16), rot=(0, -0.55, 0))
    # Archer balcony deck & crenelated timber parapets
    add_box(p["plank"], (0, 0, 4.18), (3.3, 3.3, 0.24), bevel=0.04)
    for side in (-1.52, 1.52):
        add_box(p["wood"], (0, side, 4.78), (3.2, 0.20, 0.96), bevel=0.03)
        add_box(p["wood"], (side, 0, 4.78), (0.20, 3.2, 0.96), bevel=0.03)
    # Roof posts & peaked roof
    for lx in (-1.25, 1.25):
        for ly in (-1.25, 1.25):
            add_cyl(p["wood_dark"], (lx, ly, 5.65), 0.10, 0.09, 2.1, 6)
    add_cyl(p["roof_terra"], (0, 0, 7.15), 2.35, 0.08, 1.38, 4, (0, 0, math.pi / 4))
    # Brazier + ladder + front banner
    add_cyl(p["iron"], (0, -1.68, 4.85), 0.26, 0.18, 0.34, 8)
    add_cyl(p["glow"], (0, -1.68, 5.14), 0.20, 0.08, 0.36, 8)
    add_box(p["banner"], (0, -1.66, 3.55), (0.92, 0.06, 1.45), bevel=0.01)
    add_banner_pole(p, 1.25, -1.25, 4.3, 2.8, 0.95, 0.55)


def build_guard_lv3(p):
    add_box(p["stone_dark"], (0, 0, 0.45), (3.6, 3.6, 0.90), bevel=0.07)
    add_box(p["stone_light"], (0, 0, 2.75), (2.75, 2.75, 3.95), bevel=0.06)
    add_box(p["stone_dark"], (0, 0, 4.85), (3.45, 3.45, 0.45), bevel=0.06)
    for cx in (-1.45, -0.45, 0.45, 1.45):
        add_box(p["stone"], (cx, -1.52, 5.38), (0.54, 0.34, 0.62), bevel=0.03)
        add_box(p["stone"], (cx, 1.52, 5.38), (0.54, 0.34, 0.62), bevel=0.03)
    for cy in (-0.45, 0.45):
        add_box(p["stone"], (-1.52, cy, 5.38), (0.34, 0.54, 0.62), bevel=0.03)
        add_box(p["stone"], (1.52, cy, 5.38), (0.34, 0.54, 0.62), bevel=0.03)
    add_cyl(p["roof_slate"], (0, 0, 6.85), 2.15, 0.08, 1.75, 8)
    add_box(p["window"], (0, -1.40, 3.1), (0.42, 0.10, 0.85))
    add_cyl(p["glow"], (0, -1.78, 5.15), 0.22, 0.08, 0.42, 8)
    add_box(p["banner"], (-0.95, -1.42, 3.2), (0.75, 0.06, 1.85), bevel=0.01)
    add_box(p["banner"], (0.95, -1.42, 3.2), (0.75, 0.06, 1.85), bevel=0.01)
    add_banner_pole(p, 0, 0, 7.6, 1.6, 1.2, 0.68)


# ---------------- 9. RAMPARTS & FORTIFIED GATE ----------------
def build_rampart_wood(p):
    add_box(p["stone_dark"], (0, 0, 0.18), (4.2, 1.15, 0.36), bevel=0.04)
    # Sharpened palisade logs
    for i in range(9):
        x = -1.8 + i * 0.45
        h = 2.65 + (0.28 if i % 2 == 0 else 0.0)
        add_cyl(p["wood"], (x, -0.22, 0.2 + h * 0.5), 0.21, 0.18, h, 8)
        add_cyl(p["wood_dark"], (x, -0.22, 0.2 + h + 0.18), 0.18, 0.02, 0.36, 8)
    # Inner archer walkway deck
    add_box(p["plank"], (0, 0.42, 1.82), (4.1, 0.92, 0.16), bevel=0.02)
    add_box(p["wood_dark"], (0, -0.22, 1.15), (4.18, 0.14, 0.20))
    add_banner_pole(p, 1.85, -0.22, 2.75, 1.55, 0.72, 0.42)


def build_rampart_stone(p):
    add_box(p["stone_dark"], (0, 0, 0.32), (4.3, 1.65, 0.64), bevel=0.05)
    add_box(p["stone_light"], (0, 0, 1.82), (4.2, 1.32, 2.62), bevel=0.05)
    add_box(p["stone_dark"], (0, 0, 3.22), (4.32, 1.52, 0.32), bevel=0.04)
    for bx in (-1.6, -0.55, 0.55, 1.6):
        add_box(p["stone"], (bx, -0.56, 3.68), (0.62, 0.36, 0.62), bevel=0.03)
    add_box(p["banner"], (0, -0.70, 2.05), (0.85, 0.06, 1.42), bevel=0.01)


def build_rampart_gate(p):
    # Twin flanking stone towers with open passable archway center (width ~2.6m)
    for tx in (-2.45, 2.45):
        add_box(p["stone_dark"], (tx, 0, 0.38), (1.95, 2.25, 0.76), bevel=0.06)
        add_box(p["stone_light"], (tx, 0, 2.35), (1.65, 1.85, 3.45), bevel=0.06)
        add_box(p["stone_dark"], (tx, 0, 4.18), (1.95, 2.15, 0.36), bevel=0.05)
        add_cyl(p["roof_slate"], (tx, 0, 5.25), 1.32, 0.06, 1.65, 4, (0, 0, math.pi / 4))
        add_box(p["banner"], (tx, -0.96, 2.65), (0.72, 0.06, 1.52), bevel=0.01)
    # Overhead stone bridge lintel + raised iron portcullis teeth
    add_box(p["stone"], (0, 0, 3.78), (3.45, 1.65, 0.92), bevel=0.05)
    for ix in (-0.9, -0.45, 0, 0.45, 0.9):
        add_cyl(p["iron"], (ix, -0.45, 3.05), 0.045, 0.02, 0.72, 6)
    add_lantern(p, -1.52, -0.98, 2.35)
    add_lantern(p, 1.52, -0.98, 2.35)


# ---------------- 10. FURNITURE (Table, Bench, Crate) ----------------
def build_table(p):
    add_box(p["plank"], (0, 0, 0.84), (2.25, 1.15, 0.14), bevel=0.03)
    for lx in (-0.88, 0.88):
        add_box(p["wood_dark"], (lx, 0, 0.42), (0.18, 0.95, 0.78), bevel=0.02)
    add_box(p["wood"], (0, 0, 0.28), (1.75, 0.16, 0.16))
    # Table lantern + wooden tankard mug
    add_lantern(p, -0.58, 0.05, 1.08)
    add_cyl(p["brass"], (0.55, -0.18, 1.00), 0.10, 0.08, 0.18, 10)
    add_box(p["wood_dark"], (0.68, -0.18, 1.00), (0.06, 0.04, 0.11))


def build_bench(p):
    add_box(p["plank"], (0, 0, 0.52), (1.85, 0.52, 0.12), bevel=0.03)
    add_box(p["wood_dark"], (0, 0.22, 0.92), (1.82, 0.10, 0.26), bevel=0.02, rot=(-0.18, 0, 0))
    for lx in (-0.72, 0.72):
        add_box(p["wood_dark"], (lx, 0, 0.26), (0.16, 0.46, 0.52), bevel=0.02)
        add_box(p["wood_dark"], (lx, 0.20, 0.68), (0.12, 0.10, 0.55))


def build_crate(p):
    add_box(p["plank"], (0, 0, 0.42), (1.05, 0.82, 0.68), bevel=0.04)
    add_box(p["wood"], (0, 0, 0.82), (1.10, 0.86, 0.20), bevel=0.04)
    for bx in (-0.42, 0.42):
        add_box(p["iron"], (bx, 0, 0.44), (0.10, 0.88, 0.72))
    add_box(p["brass"], (0, -0.45, 0.72), (0.18, 0.08, 0.18), bevel=0.02)


# ---------------- 11. HARBOR DOCK & FISHING BOAT ----------------
def build_harbor(p):
    # Long wooden pier extending forward along -Y (which maps to +Z in glTF!)
    add_box(p["plank"], (0, -2.6, 0.95), (3.4, 7.6, 0.24), bevel=0.04)
    # Cross plank seams / side curbs
    for sx in (-1.62, 1.62):
        add_box(p["wood_dark"], (sx, -2.6, 1.12), (0.18, 7.5, 0.14), bevel=0.02)
    # Heavy pilings descending well below waterline
    for sx in (-1.52, 1.52):
        for sy in (0.7, -1.8, -4.3, -6.1):
            add_cyl(p["wood_dark"], (sx, sy, 0.25), 0.20, 0.18, 2.55, 8)
            add_cyl(p["rope"], (sx, sy, 1.25), 0.22, 0.22, 0.16, 8)
    # Cargo crate + coiled rope + harbor lantern + team banner!
    add_box(p["plank"], (-0.95, 0.25, 1.42), (0.85, 0.72, 0.70), bevel=0.03)
    add_cyl(p["rope"], (0.92, -3.1, 1.14), 0.34, 0.32, 0.14, 12)
    add_cyl(p["wood_dark"], (1.42, -5.9, 2.15), 0.09, 0.08, 2.1, 8)
    add_lantern(p, 1.42, -5.55, 2.95)
    add_banner_pole(p, -1.42, -5.9, 1.25, 2.8, 0.95, 0.56)


def build_fishing_boat(p):
    # Sleek rounded boat hull along Y (prow at -Y -> +Z in glTF)
    # Outer hull sides + bottom using curved lofted profile
    stations = [
        (-2.25, 0.08, 0.25, 0.85),
        (-1.45, 0.68, 0.05, 0.68),
        (-0.45, 0.92, 0.0, 0.60),
        (0.65, 0.90, 0.0, 0.60),
        (1.65, 0.70, 0.08, 0.68),
        (2.10, 0.35, 0.20, 0.74),
    ]
    bm = p["wood"]
    rings = []
    for y, w, zb, zt in stations:
        pts = [
            (-w, y, zt),
            (-w * 0.72, y, zb + 0.12),
            (0.0, y, zb),
            (w * 0.72, y, zb + 0.12),
            (w, y, zt),
        ]
        rings.append([bm.verts.new(pt) for pt in pts])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(len(r0) - 1):
            bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
    # Deck gunwale caps + transom + interior floor
    add_box(p["plank"], (0, 0.1, 0.18), (1.35, 3.0, 0.10), bevel=0.02)
    add_box(p["wood_dark"], (0, 2.08, 0.46), (0.72, 0.14, 0.56), bevel=0.02)
    # Thwart benches
    add_box(p["plank"], (0, -0.75, 0.48), (1.58, 0.34, 0.08), bevel=0.02)
    add_box(p["plank"], (0, 0.55, 0.48), (1.66, 0.36, 0.08), bevel=0.02)
    # Short mast, curved boom & cream lateen/square sail + team pennant
    add_cyl(p["wood_dark"], (0, -0.35, 1.55), 0.09, 0.06, 2.85, 8)
    add_box(p["wood_dark"], (0, -0.45, 2.55), (1.85, 0.08, 0.08))
    add_box(p["sail"], (0, -0.58, 1.85), (1.62, 0.06, 1.32), rot=(0.14, 0, 0), bevel=0.02)
    add_box(p["banner"], (0.36, -0.35, 3.02), (0.68, 0.05, 0.32), bevel=0.01)
    # Side oars + lantern at prow
    for side in (-1, 1):
        add_cyl(p["plank"], (side * 0.98, 0.5, 0.58), 0.035, 0.03, 1.95, 6, (math.pi / 2, 0, side * 0.25))
        add_box(p["wood_dark"], (side * 1.18, 1.45, 0.52), (0.20, 0.52, 0.05), bevel=0.01)
    add_lantern(p, 0, -1.95, 0.98)


BUILDERS = [
    ("house_town_center", build_tc_lv1),
    ("house_town_center_lv2", build_tc_lv2),
    ("house_town_center_lv3", build_tc_lv3),
    ("house_lumber", build_lumber_lv1),
    ("house_lumber_lv3", build_lumber_lv3),
    ("house_quarry", build_quarry_lv1),
    ("house_quarry_lv3", build_quarry_lv3),
    ("house_herbalist", build_herb_lv1),
    ("house_herbalist_lv3", build_herb_lv3),
    ("house_fisher", build_fisher_lv1),
    ("house_fisher_lv3", build_fisher_lv3),
    ("house_sawmill", build_sawmill),
    ("house_workshop", build_workshop),
    ("house_guard", build_guard_lv1),
    ("house_guard_lv3", build_guard_lv3),
    ("rampart_wood", build_rampart_wood),
    ("rampart_stone", build_rampart_stone),
    ("rampart_gate", build_rampart_gate),
    ("craft_table", build_table),
    ("bench_log", build_bench),
    ("craft_crate", build_crate),
    ("craft_harbor", build_harbor),
    ("fishing_boat", build_fishing_boat),
]

for name, fn in BUILDERS:
    export_model(name, fn)

# Render crisp Cycles contact sheet of key buildings, upgrades, tower, ramparts, harbor & boat!
clear_scene()
pal = make_palette()
showcase = [
    ("TC Lv1", build_tc_lv1, (-13, 8, 0)),
    ("TC Lv3", build_tc_lv3, (-5, 8, 0)),
    ("Scierie", build_sawmill, (3, 8, 0)),
    ("Menuiserie", build_workshop, (11, 8, 0)),
    ("Tour Lv1", build_guard_lv1, (-13, -1, 0)),
    ("Tour Lv3", build_guard_lv3, (-7, -1, 0)),
    ("Rempart", build_rampart_stone, (-1, -1, 0)),
    ("Porte", build_rampart_gate, (6, -1, 0)),
    ("Port", build_harbor, (13, 1, 0)),
    ("Bateau", build_fishing_boat, (0, -8, 0)),
    ("Table", build_table, (-5, -8, 0)),
    ("Banc", build_bench, (4.5, -8, 0)),
]
for label, fn, pos in showcase:
    p = make_parts(pal)
    fn(p)
    objs = finish_group(label, p, pal)
    for o in objs:
        o.location = pos

# Ground plane + sunny Cycles lighting
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.05))
gobj = bpy.context.active_object
gmat = make_mat("ground", (0.34, 0.54, 0.28), rough=0.92)
gobj.data.materials.append(gmat)

bpy.ops.object.light_add(type="SUN", location=(16, -18, 22))
sun = bpy.context.active_object
sun.data.energy = 3.6
sun.rotation_euler = (0.78, 0.2, 0.65)

world = bpy.data.worlds.new("W")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.48, 0.72, 0.96, 1.0)
bg.inputs["Strength"].default_value = 0.9

bpy.ops.object.camera_add(location=(0.5, -28.0, 17.5))
cam = bpy.context.active_object
cam.rotation_euler = (math.radians(57), 0, 0)
cam.data.lens = 30
bpy.context.scene.camera = cam

sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = 24
sc.cycles.use_denoising = False
sc.render.resolution_x = 1280
sc.render.resolution_y = 720
sc.render.filepath = PREVIEW_PATH
bpy.ops.render.render(write_still=True)
print("Rendered contact sheet:", PREVIEW_PATH)
