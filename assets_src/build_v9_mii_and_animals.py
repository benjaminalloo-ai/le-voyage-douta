"""
Builds V9 Blender 4.0.2 Assets:
1. public/models/mii_avatar.glb — Modular Nintendo-Switch-style Mii character rig!
   Exact pivots: Mii_Root -> Mii_Torso -> Mii_Head, Mii_Arm_L/R, Mii_Leg_L/R.
   Includes swappable:
   - Heads: Mii_Head_Round, Mii_Head_Oval (+ Ears)
   - 5 Hairstyles (+ none): Spiky, Bob, Ponytail, Long, Curly
   - 3 Eye styles (sclera + tintable Iris + jet-black pupil + catchlight): Round, Happy, Sharp
   - 3 Brow styles: Normal, Thick, Arched
   - 3 Nose styles: Button, Pointy, Wide
   - 3 Mouth styles: Smile, Open, Neutral
   - 3 Outfits: Tunic, Dress, Armor (+ Belt & Pants/Shorts)
   - 3 Accessories: Glasses, Headband, Hat (+ optional Beard)
   Named tintable PBR materials:
   Mii_Mat_Skin, Mii_Mat_Hair, Mii_Mat_Iris, Mii_Mat_Top, Mii_Mat_Bottom,
   Mii_Mat_Shoes, Mii_Mat_Accent, Mii_Mat_White, Mii_Mat_Dark, Mii_Mat_Mouth.

2. 5 Pixar-stylized PBR Forest Animals:
   - public/models/animal_deer.glb
   - public/models/animal_fox.glb
   - public/models/animal_wolf.glb
   - public/models/animal_bear.glb
   - public/models/animal_sheep.glb

Also renders Eevee verification previews to artifact dir!
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
OUT_MODELS = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.55, metallic=0.0, coat=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return m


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
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        nf.smooth = True
    tmp.free()


def add_tube(bm, pts, radii, segs=10, cap=True):
    rings = []
    prev_t = None
    ref_up = Vector((1, 0, 0))
    n = Vector((0, 1, 0))
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if prev_t is None:
            up = ref_up if abs(t.dot(ref_up)) < 0.85 else Vector((0, 1, 0))
            n = t.cross(up).normalized()
        else:
            rot = prev_t.rotation_difference(t)
            n = (rot @ n).normalized()
        b = t.cross(n).normalized()
        prev_t = t
        r = radii[i]
        if isinstance(r, (tuple, list)):
            rx, ry = r
        else:
            rx = ry = r
        rings.append([
            bm.verts.new(p + n * math.cos(s / segs * math.tau) * rx + b * math.sin(s / segs * math.tau) * ry)
            for s in range(segs)
        ])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    if cap:
        bm.faces.new(rings[0][::-1]).smooth = True
        bm.faces.new(rings[-1]).smooth = True


def add_box(bm, center, size, rot=(0, 0, 0), bevel=0.0):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    for v in tmp.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    rmat = Euler(rot).to_matrix()
    cv = Vector(center)
    vmap = {v.index: bm.verts.new(cv + rmat @ v.co) for v in tmp.verts}
    for f in tmp.faces:
        bm.faces.new([vmap[v.index] for v in f.verts]).smooth = True
    tmp.free()


def finish_mesh(name, bm, mat, parent=None, loc=(0, 0, 0), smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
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


def assign_multi_mesh(name, parts, parent=None, loc=(0, 0, 0)):
    """Merges list of (bmesh, material) tuples into a single multi-material object."""
    out_bm = bmesh.new()
    mats = []
    for bm, mat in parts:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mi = len(mats)
        mats.append(mat)
        vmap = {v.index: out_bm.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            nf = out_bm.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            nf.material_index = mi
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
        bpy.ops.export_scene.gltf(**kwargs, export_jpeg_quality=82)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
    print(f"[EXPORT] {os.path.basename(path)} -> {os.path.getsize(path)//1024} KB")


def setup_preview_scene(cam_loc, cam_rot, res=(640, 420)):
    bpy.ops.object.light_add(type="SUN", location=(3, -5, 6))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(52), 0, math.radians(-24))
    bpy.ops.object.light_add(type="AREA", location=(-4, -2.5, 3))
    fill = bpy.context.active_object
    fill.data.energy = 120
    fill.data.size = 3.5
    bpy.ops.object.light_add(type="AREA", location=(0, 4, 3.2))
    rim = bpy.context.active_object
    rim.data.energy = 140
    rim.data.size = 3.0
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.16, 0.24, 0.22, 1.0)
        bg.inputs["Strength"].default_value = 0.75
    bpy.ops.object.camera_add(location=cam_loc, rotation=cam_rot)
    bpy.context.scene.camera = bpy.context.active_object
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = res


# ============================================================
# 1. MODULAR NINTENDO-SWITCH-STYLE MII AVATAR
# ============================================================
def build_mii_avatar():
    clear()
    # Named tintable materials!
    m_skin = make_mat("Mii_Mat_Skin", (0.94, 0.75, 0.60), roughness=0.52)
    m_hair = make_mat("Mii_Mat_Hair", (0.24, 0.14, 0.08), roughness=0.50, coat=0.14)
    m_iris = make_mat("Mii_Mat_Iris", (0.18, 0.44, 0.78), roughness=0.14, coat=0.75)
    m_top = make_mat("Mii_Mat_Top", (0.22, 0.62, 0.48), roughness=0.68)
    m_bottom = make_mat("Mii_Mat_Bottom", (0.20, 0.24, 0.34), roughness=0.76)
    m_shoes = make_mat("Mii_Mat_Shoes", (0.34, 0.19, 0.10), roughness=0.60)
    m_accent = make_mat("Mii_Mat_Accent", (0.92, 0.72, 0.24), roughness=0.45)
    m_white = make_mat("Mii_Mat_White", (0.98, 0.98, 0.98), roughness=0.16, coat=0.55)
    m_dark = make_mat("Mii_Mat_Dark", (0.04, 0.04, 0.05), roughness=0.22)
    m_mouth = make_mat("Mii_Mat_Mouth", (0.58, 0.16, 0.18), roughness=0.48)

    root = bpy.data.objects.new("Mii_Root", None)
    bpy.context.collection.objects.link(root)

    torso = bpy.data.objects.new("Mii_Torso", None)
    torso.parent = root
    torso.location = (0, 0, 0.86)
    bpy.context.collection.objects.link(torso)

    # Neck
    bm_nk = bmesh.new()
    add_tube(bm_nk, [Vector((0, 0, 0.22)), Vector((0, 0, 0.40))], [0.075, 0.072], segs=12)
    finish_mesh("Mii_Neck", bm_nk, m_skin, parent=torso)

    # Outfit 1: Classic Tunic (rounded cheerful Switch Mii sweater/tunic)
    bm_tu = bmesh.new()
    add_tube(bm_tu, [
        Vector((0, 0, -0.26)),
        Vector((0, 0, -0.08)),
        Vector((0, 0, 0.12)),
        Vector((0, 0, 0.27)),
    ], [(0.23, 0.17), (0.215, 0.16), (0.22, 0.16), (0.15, 0.12)], segs=16)
    # Soft collar ring
    add_ellipsoid(bm_tu, (0, 0, 0.255), (0.14, 0.12, 0.036), subdiv=2)
    finish_mesh("Mii_Body_Tunic", bm_tu, m_top, parent=torso)

    # Outfit 2: Flared Dress / Robe
    bm_dr = bmesh.new()
    add_tube(bm_dr, [
        Vector((0, 0, -0.52)),
        Vector((0, 0, -0.28)),
        Vector((0, 0, -0.04)),
        Vector((0, 0, 0.14)),
        Vector((0, 0, 0.27)),
    ], [(0.36, 0.28), (0.27, 0.22), (0.20, 0.15), (0.21, 0.15), (0.15, 0.12)], segs=18)
    add_ellipsoid(bm_dr, (0, 0, 0.255), (0.14, 0.12, 0.036), subdiv=2)
    finish_mesh("Mii_Body_Dress", bm_dr, m_top, parent=torso)

    # Outfit 3: Tribal Warrior Armor / Tunic + Pauldrons
    bm_ar_top = bmesh.new()
    add_tube(bm_ar_top, [
        Vector((0, 0, -0.24)),
        Vector((0, 0, 0.0)),
        Vector((0, 0, 0.18)),
        Vector((0, 0, 0.28)),
    ], [(0.24, 0.18), (0.245, 0.19), (0.265, 0.195), (0.16, 0.13)], segs=16)
    bm_ar_acc = bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ar_acc, (s * 0.28, 0.0, 0.20), (0.10, 0.13, 0.075), rot=(0, s * -0.35, 0), subdiv=2)
    add_box(bm_ar_acc, (0, -0.175, 0.08), (0.18, 0.05, 0.22), bevel=0.015)
    assign_multi_mesh("Mii_Body_Armor", [(bm_ar_top, m_top), (bm_ar_acc, m_accent)], parent=torso)

    # Waist belt & accent buckle (visible on all outfits)
    bm_bl = bmesh.new()
    add_tube(bm_bl, [Vector((0, 0, -0.16)), Vector((0, 0, -0.10))], [(0.228, 0.172), (0.225, 0.168)], segs=16)
    add_box(bm_bl, (0, -0.174, -0.13), (0.09, 0.03, 0.075), bevel=0.008)
    finish_mesh("Mii_Belt", bm_bl, m_accent, parent=torso)

    # Head pivot (cute oversized Nintendo Mii proportions!)
    head = bpy.data.objects.new("Mii_Head", None)
    head.parent = torso
    head.location = (0, 0, 0.56)
    bpy.context.collection.objects.link(head)

    # Head Shape 1: Round
    bm_hr = bmesh.new()
    add_ellipsoid(bm_hr, (0, 0, 0.06), (0.295, 0.265, 0.275), subdiv=3)
    finish_mesh("Mii_Head_Round", bm_hr, m_skin, parent=head)

    # Head Shape 2: Oval (slightly taller & slimmer chin)
    bm_ho = bmesh.new()
    bmesh.ops.create_uvsphere(bm_ho, u_segments=28, v_segments=22, radius=1.0)
    for v in bm_ho.verts:
        chin = 1.0 - 0.18 * max(0.0, -v.co.z)
        v.co = Vector((v.co.x * 0.265 * chin, v.co.y * 0.252, v.co.z * 0.305 + 0.07))
    finish_mesh("Mii_Head_Oval", bm_ho, m_skin, parent=head)

    # Ears
    bm_ea = bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ea, (s * 0.285, 0.02, 0.03), (0.042, 0.052, 0.068), subdiv=2)
    finish_mesh("Mii_Ears", bm_ea, m_skin, parent=head)

    # --- 5 HAIRSTYLES ---
    # 1. Spiky
    bm_h1 = bmesh.new()
    add_ellipsoid(bm_h1, (0, 0.035, 0.16), (0.295, 0.265, 0.205), subdiv=2)
    for x, y, z, rx, ry, rz, rot in [
        (0.0, -0.14, 0.32, 0.08, 0.11, 0.14, (0.65, 0, 0)),
        (-0.14, -0.11, 0.30, 0.075, 0.09, 0.13, (0.5, 0.45, 0.2)),
        (0.14, -0.11, 0.30, 0.075, 0.09, 0.13, (0.5, -0.45, -0.2)),
        (-0.18, 0.05, 0.31, 0.08, 0.09, 0.14, (-0.1, 0.55, 0)),
        (0.18, 0.05, 0.31, 0.08, 0.09, 0.14, (-0.1, -0.55, 0)),
        (0.0, 0.08, 0.36, 0.09, 0.12, 0.16, (-0.25, 0, 0)),
        (0.0, 0.21, 0.24, 0.11, 0.12, 0.14, (-0.85, 0, 0)),
    ]:
        add_ellipsoid(bm_h1, (x, y, z), (rx, ry, rz), rot=rot, subdiv=2)
    finish_mesh("Mii_Hair_Spiky", bm_h1, m_hair, parent=head)

    # 2. Bob cut (classic Switch Mii sleek bob)
    bm_h2 = bmesh.new()
    add_ellipsoid(bm_h2, (0, 0.04, 0.165), (0.315, 0.278, 0.21), subdiv=3)
    # Side locks hugging cheeks
    for s in (-1, 1):
        add_tube(bm_h2, [
            Vector((s * 0.24, 0.04, 0.18)),
            Vector((s * 0.275, -0.02, 0.0)),
            Vector((s * 0.25, -0.03, -0.18)),
        ], [(0.085, 0.14), (0.09, 0.15), (0.068, 0.12)], segs=12)
    # Back curtain
    add_ellipsoid(bm_h2, (0, 0.18, -0.01), (0.29, 0.135, 0.22), subdiv=2)
    # Soft bangs
    add_ellipsoid(bm_h2, (0, -0.175, 0.215), (0.24, 0.085, 0.075), rot=(0.25, 0, 0), subdiv=2)
    finish_mesh("Mii_Hair_Bob", bm_h2, m_hair, parent=head)

    # 3. Ponytail
    bm_h3 = bmesh.new()
    add_ellipsoid(bm_h3, (0, 0.03, 0.16), (0.302, 0.272, 0.205), subdiv=3)
    add_ellipsoid(bm_h3, (0, -0.16, 0.22), (0.22, 0.078, 0.068), rot=(0.22, 0, 0), subdiv=2)
    add_tube(bm_h3, [
        Vector((0, 0.27, 0.17)),
        Vector((0, 0.37, 0.08)),
        Vector((0, 0.38, -0.12)),
        Vector((0, 0.32, -0.32)),
    ], [0.075, 0.095, 0.085, 0.035], segs=12)
    bm_h3_band = bmesh.new()
    add_ellipsoid(bm_h3_band, (0, 0.27, 0.17), (0.088, 0.055, 0.088), subdiv=2)
    assign_multi_mesh("Mii_Hair_Ponytail", [(bm_h3, m_hair), (bm_h3_band, m_accent)], parent=head)

    # 4. Long flowing hair
    bm_h4 = bmesh.new()
    add_ellipsoid(bm_h4, (0, 0.035, 0.165), (0.312, 0.278, 0.208), subdiv=3)
    for s in (-1, 1):
        add_tube(bm_h4, [
            Vector((s * 0.23, 0.05, 0.18)),
            Vector((s * 0.285, 0.0, -0.05)),
            Vector((s * 0.29, 0.02, -0.34)),
            Vector((s * 0.25, 0.04, -0.50)),
        ], [(0.085, 0.14), (0.095, 0.16), (0.105, 0.15), (0.075, 0.09)], segs=12)
    add_tube(bm_h4, [
        Vector((0, 0.19, 0.16)),
        Vector((0, 0.22, -0.10)),
        Vector((0, 0.21, -0.44)),
    ], [(0.26, 0.10), (0.28, 0.11), (0.24, 0.075)], segs=14)
    add_ellipsoid(bm_h4, (0, -0.17, 0.22), (0.23, 0.082, 0.07), rot=(0.25, 0, 0), subdiv=2)
    finish_mesh("Mii_Hair_Long", bm_h4, m_hair, parent=head)

    # 5. Curly puffs / afro
    bm_h5 = bmesh.new()
    for x, y, z, r in [
        (0, 0.03, 0.24, 0.22),
        (-0.18, 0.03, 0.21, 0.165),
        (0.18, 0.03, 0.21, 0.165),
        (-0.24, 0.09, 0.08, 0.145),
        (0.24, 0.09, 0.08, 0.145),
        (0, 0.19, 0.12, 0.195),
        (-0.13, 0.19, 0.02, 0.145),
        (0.13, 0.19, 0.02, 0.145),
        (-0.11, -0.10, 0.27, 0.135),
        (0.11, -0.10, 0.27, 0.135),
        (0.0, -0.12, 0.29, 0.135),
    ]:
        add_ellipsoid(bm_h5, (x, y, z), (r, r * 0.94, r * 0.94), subdiv=2)
    finish_mesh("Mii_Hair_Curly", bm_h5, m_hair, parent=head)

    # --- 3 EYE STYLES (Sclera + Tintable Iris + Pupil + Catchlight!) ---
    def build_eyes(name, eye_style):
        parts = []
        bm_w, bm_i, bm_p = bmesh.new(), bmesh.new(), bmesh.new()
        for s in (-1, 1):
            ex, ey, ez = s * 0.105, -0.252, 0.065
            if eye_style == "round":
                add_ellipsoid(bm_w, (ex, ey + 0.01, ez), (0.058, 0.022, 0.068), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.003), (0.038, 0.014, 0.044), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.016, ez - 0.003), (0.020, 0.010, 0.024), subdiv=2)
                add_ellipsoid(bm_w, (ex + 0.016, ey - 0.023, ez + 0.018), (0.011, 0.006, 0.012), subdiv=1)
            elif eye_style == "happy":
                # Cheerful closed curved smile-eyes!
                pts = [Vector((ex + math.cos(a) * 0.052, ey - 0.008, ez + math.sin(a) * 0.038)) for a in [math.pi * (0.1 + 0.8 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.013] * 9, segs=6)
            else:  # sharp / determined
                add_ellipsoid(bm_w, (ex, ey + 0.01, ez), (0.062, 0.022, 0.046), rot=(0, s * -0.14, 0), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.002), (0.036, 0.014, 0.034), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.016, ez - 0.002), (0.018, 0.010, 0.020), subdiv=2)
                add_ellipsoid(bm_w, (ex + 0.014, ey - 0.022, ez + 0.012), (0.009, 0.005, 0.010), subdiv=1)
        if len(bm_w.verts):
            parts.append((bm_w, m_white))
        else:
            bm_w.free()
        if len(bm_i.verts):
            parts.append((bm_i, m_iris))
        else:
            bm_i.free()
        parts.append((bm_p, m_dark))
        assign_multi_mesh(name, parts, parent=head)

    build_eyes("Mii_Eyes_Round", "round")
    build_eyes("Mii_Eyes_Happy", "happy")
    build_eyes("Mii_Eyes_Sharp", "sharp")

    # --- 3 EYEBROW STYLES ---
    for bstyle, thick, arch in [("Normal", 0.014, 0.016), ("Thick", 0.022, 0.012), ("Arched", 0.013, 0.032)]:
        bm_b = bmesh.new()
        for s in (-1, 1):
            pts = [
                Vector((s * (0.048 + (k / 6) * 0.115), -0.252 + (k / 6) ** 2 * 0.030, 0.148 + math.sin((k / 6) * math.pi) * arch))
                for k in range(7)
            ]
            add_tube(bm_b, pts, [thick * (0.8 + 0.3 * math.sin((k / 6) * math.pi)) for k in range(7)], segs=6)
        finish_mesh(f"Mii_Brows_{bstyle}", bm_b, m_hair, parent=head)

    # --- 3 NOSE STYLES ---
    for nstyle, nr in [("Button", (0.038, 0.038, 0.034)), ("Pointy", (0.028, 0.068, 0.036)), ("Wide", (0.056, 0.042, 0.036))]:
        bm_n = bmesh.new()
        add_ellipsoid(bm_n, (0, -0.278, 0.008), nr, subdiv=2)
        finish_mesh(f"Mii_Nose_{nstyle}", bm_n, m_skin, parent=head)

    # --- 3 MOUTH STYLES ---
    bm_ms = bmesh.new()
    add_tube(bm_ms, [
        Vector((-0.072 + k / 8 * 0.144, -0.244 + ((k / 8 - 0.5) * 2) ** 2 * 0.020, -0.078 - math.sin(k / 8 * math.pi) * 0.032))
        for k in range(9)
    ], [0.012] * 9, segs=6)
    finish_mesh("Mii_Mouth_Smile", bm_ms, m_mouth, parent=head)

    bm_mo = bmesh.new()
    add_ellipsoid(bm_mo, (0, -0.240, -0.088), (0.066, 0.024, 0.042), subdiv=2)
    finish_mesh("Mii_Mouth_Open", bm_mo, m_mouth, parent=head)

    bm_mn = bmesh.new()
    add_tube(bm_mn, [Vector((-0.062, -0.246, -0.084)), Vector((0.062, -0.246, -0.084))], [0.010, 0.010], segs=6)
    finish_mesh("Mii_Mouth_Neutral", bm_mn, m_mouth, parent=head)

    # --- OPTIONAL BEARD ---
    bm_bd = bmesh.new()
    add_ellipsoid(bm_bd, (0, -0.155, -0.155), (0.205, 0.135, 0.108), subdiv=2)
    add_ellipsoid(bm_bd, (0, -0.228, -0.042), (0.088, 0.035, 0.022), subdiv=2)
    finish_mesh("Mii_Acc_Beard", bm_bd, m_hair, parent=head)

    # --- 3 ACCESSORIES ---
    # 1. Glasses
    bm_gl = bmesh.new()
    for s in (-1, 1):
        pts = [Vector((s * 0.105 + math.cos(k / 14 * math.tau) * 0.072, -0.278, 0.065 + math.sin(k / 14 * math.tau) * 0.068)) for k in range(15)]
        add_tube(bm_gl, pts, [0.0085] * 15, segs=5, cap=False)
        add_tube(bm_gl, [Vector((s * 0.176, -0.276, 0.072)), Vector((s * 0.285, -0.02, 0.072))], [0.007, 0.007], segs=5)
    add_tube(bm_gl, [Vector((-0.035, -0.278, 0.074)), Vector((0.035, -0.278, 0.074))], [0.008, 0.008], segs=5)
    finish_mesh("Mii_Acc_Glasses", bm_gl, m_dark, parent=head)

    # 2. Explorer Headband (closed seamless ring!)
    bm_hb = bmesh.new()
    hb_segs = 24
    hb_pts = [Vector((math.sin(k / hb_segs * math.tau) * 0.305, -math.cos(k / hb_segs * math.tau) * 0.278, 0.185)) for k in range(hb_segs)]
    hb_r = 0.028
    hb_rings = []
    for i, p in enumerate(hb_pts):
        nxt = hb_pts[(i + 1) % hb_segs]
        prv = hb_pts[(i - 1) % hb_segs]
        t = (nxt - prv).normalized()
        n = Vector((p.x, p.y, 0)).normalized()
        b = t.cross(n).normalized()
        hb_rings.append([bm_hb.verts.new(p + (n * math.cos(s / 6 * math.tau) + b * math.sin(s / 6 * math.tau)) * hb_r) for s in range(6)])
    for i in range(hb_segs):
        r0, r1 = hb_rings[i], hb_rings[(i + 1) % hb_segs]
        for s in range(6):
            sn = (s + 1) % 6
            bm_hb.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    add_tube(bm_hb, [Vector((0.04, 0.27, 0.18)), Vector((0.12, 0.34, 0.08))], [0.024, 0.015], segs=5)
    add_tube(bm_hb, [Vector((-0.03, 0.27, 0.18)), Vector((-0.08, 0.33, 0.05))], [0.022, 0.014], segs=5)
    finish_mesh("Mii_Acc_Headband", bm_hb, m_accent, parent=head)

    # 3. Adventure Ranger Hat
    bm_ht = bmesh.new()
    add_ellipsoid(bm_ht, (0, 0.02, 0.25), (0.44, 0.41, 0.035), subdiv=2)
    add_tube(bm_ht, [Vector((0, 0.02, 0.25)), Vector((0, 0.02, 0.41)), Vector((0, 0.02, 0.46))], [0.275, 0.235, 0.155], segs=16)
    bm_ht_b = bmesh.new()
    add_tube(bm_ht_b, [Vector((0, 0.02, 0.26)), Vector((0, 0.02, 0.31))], [0.278, 0.268], segs=16)
    assign_multi_mesh("Mii_Acc_Hat", [(bm_ht, m_shoes), (bm_ht_b, m_accent)], parent=head)

    # Rounded pelvis bridge under outfits so legs never show hip gap
    bm_pel = bmesh.new()
    add_ellipsoid(bm_pel, (0, 0, -0.25), (0.215, 0.165, 0.105), subdiv=2)
    finish_mesh("Mii_Pelvis", bm_pel, m_bottom, parent=torso)

    # --- ARMS (seamless shoulder sphere + sleeve + forearm + hand) ---
    for s, side in [(-1, "L"), (1, "R")]:
        piv = bpy.data.objects.new(f"Mii_Arm_{side}", None)
        piv.parent = root
        piv.location = (s * 0.205, 0, 1.07)
        bpy.context.collection.objects.link(piv)

        bm_sl = bmesh.new()
        add_ellipsoid(bm_sl, (0, 0, 0.01), (0.088, 0.084, 0.084), subdiv=2)
        add_tube(bm_sl, [Vector((0, 0, 0.01)), Vector((s * 0.125, -0.02, -0.15))], [0.078, 0.066], segs=10)
        bm_sk = bmesh.new()
        add_ellipsoid(bm_sk, (s * 0.125, -0.02, -0.15), (0.056, 0.056, 0.056), subdiv=2)
        add_tube(bm_sk, [Vector((s * 0.125, -0.02, -0.15)), Vector((s * 0.175, -0.06, -0.37))], [0.054, 0.048], segs=10)
        add_ellipsoid(bm_sk, (s * 0.185, -0.07, -0.415), (0.062, 0.052, 0.072), subdiv=2)
        add_ellipsoid(bm_sk, (s * 0.135, -0.085, -0.395), (0.028, 0.026, 0.042), rot=(0.4, 0, -s * 0.5), subdiv=1)
        assign_multi_mesh(f"Mii_Arm_{side}_Mesh", [(bm_sl, m_top), (bm_sk, m_skin)], parent=piv)

    # --- LEGS (pants extending cleanly inside rounded shoes!) ---
    for s, side in [(-1, "L"), (1, "R")]:
        piv = bpy.data.objects.new(f"Mii_Leg_{side}", None)
        piv.parent = root
        piv.location = (s * 0.115, 0, 0.62)
        bpy.context.collection.objects.link(piv)

        bm_pt = bmesh.new()
        add_ellipsoid(bm_pt, (0, 0, 0.02), (0.090, 0.090, 0.090), subdiv=2)
        add_tube(bm_pt, [Vector((0, 0, 0.02)), Vector((0, 0, -0.28)), Vector((0, 0, -0.56))], [0.088, 0.078, 0.068], segs=12)
        bm_sh = bmesh.new()
        add_ellipsoid(bm_sh, (0, -0.065, -0.565), (0.092, 0.148, 0.070), subdiv=2)
        bm_so = bmesh.new()
        add_ellipsoid(bm_so, (0, -0.065, -0.612), (0.096, 0.152, 0.024), subdiv=2)
        assign_multi_mesh(f"Mii_Leg_{side}_Mesh", [(bm_pt, m_bottom), (bm_sh, m_shoes), (bm_so, m_white)], parent=piv)

    export_glb(os.path.join(OUT_MODELS, "mii_avatar.glb"))

    # Render clean verification preview showing default Switch Mii (Spiky + Tunic + Round Eyes + Glasses hidden)
    for nm in [
        "Mii_Head_Oval", "Mii_Hair_Bob", "Mii_Hair_Ponytail", "Mii_Hair_Long", "Mii_Hair_Curly",
        "Mii_Eyes_Happy", "Mii_Eyes_Sharp", "Mii_Brows_Thick", "Mii_Brows_Arched",
        "Mii_Nose_Pointy", "Mii_Nose_Wide", "Mii_Mouth_Open", "Mii_Mouth_Neutral",
        "Mii_Body_Dress", "Mii_Body_Armor", "Mii_Acc_Glasses", "Mii_Acc_Beard", "Mii_Acc_Hat",
    ]:
        o = bpy.data.objects.get(nm)
        if o:
            o.hide_render = True
    setup_preview_scene((0.62, -3.1, 1.12), (math.radians(85), 0, math.radians(12)), (512, 640))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v9_mii_preview.png")
    bpy.ops.render.render(write_still=True)


# ============================================================
# 2. 5 NEW PIXAR-STYLIZED BLENDER ANIMALS
# ============================================================
def build_deer():
    clear()
    fur = make_mat("Deer_Fur", (0.64, 0.40, 0.22), roughness=0.72)
    belly = make_mat("Deer_Belly", (0.93, 0.87, 0.76), roughness=0.78)
    antler = make_mat("Deer_Antler", (0.48, 0.36, 0.24), roughness=0.62)
    dark = make_mat("Deer_Dark", (0.06, 0.05, 0.04), roughness=0.25)

    bm_f, bm_b, bm_a, bm_d = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    # Body (+Z up, -Y forward in Blender -> +Z forward in Three.js)
    add_ellipsoid(bm_f, (0, 0.0, 0.96), (0.30, 0.68, 0.32), subdiv=2)
    add_ellipsoid(bm_b, (0, -0.10, 0.79), (0.23, 0.56, 0.16), subdiv=2)
    add_ellipsoid(bm_b, (0, 0.68, 1.04), (0.14, 0.18, 0.16), subdiv=2)  # fluffy white tail
    # Graceful neck & head
    add_tube(bm_f, [Vector((0, -0.45, 1.04)), Vector((0, -0.66, 1.48)), Vector((0, -0.74, 1.66))], [0.16, 0.115, 0.105], segs=10)
    add_ellipsoid(bm_f, (0, -0.82, 1.72), (0.16, 0.25, 0.14), rot=(0.2, 0, 0), subdiv=2)
    add_ellipsoid(bm_b, (0, -1.03, 1.66), (0.08, 0.09, 0.075), subdiv=2)
    add_ellipsoid(bm_d, (0, -1.10, 1.67), (0.048, 0.036, 0.036), subdiv=1)
    for s in (-1, 1):
        add_ellipsoid(bm_f, (s * 0.15, -0.68, 1.84), (0.045, 0.08, 0.12), rot=(-0.25, s * 0.65, 0), subdiv=2)
        add_ellipsoid(bm_d, (s * 0.125, -0.88, 1.76), (0.032, 0.032, 0.036), subdiv=1)
        # Branching antlers
        add_tube(bm_a, [Vector((s * 0.07, -0.72, 1.84)), Vector((s * 0.22, -0.62, 2.08)), Vector((s * 0.34, -0.52, 2.34))], [0.028, 0.022, 0.012], segs=7)
        add_tube(bm_a, [Vector((s * 0.20, -0.64, 2.04)), Vector((s * 0.28, -0.80, 2.22))], [0.018, 0.010], segs=6)
        add_tube(bm_a, [Vector((s * 0.28, -0.58, 2.20)), Vector((s * 0.16, -0.56, 2.38))], [0.016, 0.009], segs=6)
    # 4 slender legs + hooves + rounded shoulder/thigh joints
    for lx, ly in [(-0.18, -0.44), (0.18, -0.44), (-0.19, 0.44), (0.19, 0.44)]:
        add_ellipsoid(bm_f, (lx, ly, 0.88), (0.11, 0.125, 0.14), subdiv=2)
        add_tube(bm_f, [Vector((lx, ly, 0.90)), Vector((lx, ly + 0.03, 0.46)), Vector((lx, ly, 0.11))], [0.085, 0.052, 0.042], segs=8)
        add_tube(bm_d, [Vector((lx, ly, 0.13)), Vector((lx, ly - 0.015, 0.0))], [0.046, 0.050], segs=8)

    assign_multi_mesh("Animal_Deer", [(bm_f, fur), (bm_b, belly), (bm_a, antler), (bm_d, dark)])
    export_glb(os.path.join(OUT_MODELS, "animal_deer.glb"))


def build_fox():
    clear()
    fur = make_mat("Fox_Fur", (0.86, 0.36, 0.12), roughness=0.70)
    cream = make_mat("Fox_Cream", (0.96, 0.92, 0.84), roughness=0.76)
    dark = make_mat("Fox_Dark", (0.10, 0.08, 0.07), roughness=0.45)

    bm_f, bm_c, bm_d = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_f, (0, 0.0, 0.42), (0.18, 0.38, 0.18), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.22, 0.38), (0.15, 0.18, 0.15), subdiv=2)
    # Head + pointed snout + big ears
    add_ellipsoid(bm_f, (0, -0.44, 0.56), (0.16, 0.18, 0.14), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.50, 0.50), (0.13, 0.14, 0.08), subdiv=2)
    add_tube(bm_f, [Vector((0, -0.52, 0.54)), Vector((0, -0.68, 0.52))], [0.075, 0.036], segs=8)
    add_ellipsoid(bm_d, (0, -0.70, 0.52), (0.028, 0.024, 0.024), subdiv=1)
    for s in (-1, 1):
        add_tube(bm_f, [Vector((s * 0.10, -0.40, 0.65)), Vector((s * 0.15, -0.38, 0.84))], [0.056, 0.014], segs=7)
        add_ellipsoid(bm_d, (s * 0.105, -0.56, 0.60), (0.022, 0.022, 0.024), subdiv=1)
    # Big fluffy white-tipped tail!
    add_tube(bm_f, [Vector((0, 0.34, 0.46)), Vector((0, 0.60, 0.50)), Vector((0, 0.78, 0.46))], [0.09, 0.145, 0.11], segs=10)
    add_ellipsoid(bm_c, (0, 0.86, 0.45), (0.085, 0.125, 0.085), subdiv=2)
    # 4 legs with dark socks
    for lx, ly in [(-0.11, -0.24), (0.11, -0.24), (-0.11, 0.24), (0.11, 0.24)]:
        add_tube(bm_f, [Vector((lx, ly, 0.36)), Vector((lx, ly, 0.18))], [0.052, 0.042], segs=8)
        add_tube(bm_d, [Vector((lx, ly, 0.18)), Vector((lx, ly, 0.0))], [0.042, 0.045], segs=8)

    assign_multi_mesh("Animal_Fox", [(bm_f, fur), (bm_c, cream), (bm_d, dark)])
    export_glb(os.path.join(OUT_MODELS, "animal_fox.glb"))


def build_wolf():
    clear()
    fur = make_mat("Wolf_Fur", (0.36, 0.39, 0.44), roughness=0.72)
    chest = make_mat("Wolf_Chest", (0.72, 0.73, 0.75), roughness=0.76)
    eye = make_mat("Wolf_Eye", (0.98, 0.74, 0.14), roughness=0.18)
    dark = make_mat("Wolf_Dark", (0.07, 0.07, 0.08), roughness=0.35)

    bm_f, bm_c, bm_e, bm_d = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_f, (0, 0.0, 0.66), (0.25, 0.56, 0.26), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.34, 0.66), (0.24, 0.26, 0.24), subdiv=2)  # thick wolf ruff
    add_ellipsoid(bm_f, (0, -0.60, 0.84), (0.20, 0.24, 0.18), subdiv=2)
    add_tube(bm_f, [Vector((0, -0.72, 0.80)), Vector((0, -0.96, 0.77))], [0.095, 0.055], segs=8)
    add_ellipsoid(bm_d, (0, -0.98, 0.78), (0.042, 0.032, 0.030), subdiv=1)
    for s in (-1, 1):
        add_tube(bm_f, [Vector((s * 0.12, -0.56, 0.96)), Vector((s * 0.17, -0.55, 1.16))], [0.056, 0.018], segs=7)
        add_ellipsoid(bm_e, (s * 0.125, -0.76, 0.90), (0.028, 0.026, 0.024), subdiv=1)
        add_ellipsoid(bm_d, (s * 0.125, -0.78, 0.90), (0.013, 0.012, 0.013), subdiv=1)
    add_tube(bm_f, [Vector((0, 0.48, 0.70)), Vector((0, 0.82, 0.62)), Vector((0, 1.02, 0.52))], [0.095, 0.12, 0.06], segs=9)
    for lx, ly in [(-0.16, -0.36), (0.16, -0.36), (-0.16, 0.36), (0.16, 0.36)]:
        add_tube(bm_f, [Vector((lx, ly, 0.58)), Vector((lx, ly, 0.05))], [0.078, 0.050], segs=8)
        add_ellipsoid(bm_d, (lx, ly - 0.03, 0.05), (0.056, 0.076, 0.050), subdiv=1)

    assign_multi_mesh("Animal_Wolf", [(bm_f, fur), (bm_c, chest), (bm_e, eye), (bm_d, dark)])
    export_glb(os.path.join(OUT_MODELS, "animal_wolf.glb"))


def build_bear():
    clear()
    fur = make_mat("Bear_Fur", (0.28, 0.17, 0.10), roughness=0.80)
    snout = make_mat("Bear_Snout", (0.58, 0.42, 0.28), roughness=0.68)
    dark = make_mat("Bear_Dark", (0.06, 0.05, 0.04), roughness=0.30)

    bm_f, bm_s, bm_d = bmesh.new(), bmesh.new(), bmesh.new()
    # Massive bear torso + shoulder hump
    add_ellipsoid(bm_f, (0, 0.04, 0.94), (0.56, 0.86, 0.52), subdiv=3)
    add_ellipsoid(bm_f, (0, -0.36, 1.18), (0.48, 0.42, 0.36), subdiv=2)
    # Broad head + muzzle + round ears
    add_ellipsoid(bm_f, (0, -0.88, 1.16), (0.34, 0.36, 0.30), subdiv=2)
    add_ellipsoid(bm_s, (0, -1.14, 1.06), (0.18, 0.22, 0.15), subdiv=2)
    add_ellipsoid(bm_d, (0, -1.32, 1.10), (0.075, 0.052, 0.052), subdiv=1)
    for s in (-1, 1):
        add_ellipsoid(bm_f, (s * 0.28, -0.78, 1.42), (0.095, 0.075, 0.095), subdiv=2)
        add_ellipsoid(bm_d, (s * 0.19, -1.14, 1.22), (0.036, 0.032, 0.036), subdiv=1)
    add_ellipsoid(bm_f, (0, 0.86, 0.92), (0.14, 0.14, 0.12), subdiv=1)
    # 4 heavy pillar legs + paws
    for lx, ly in [(-0.36, -0.46), (0.36, -0.46), (-0.38, 0.50), (0.38, 0.50)]:
        add_tube(bm_f, [Vector((lx, ly, 0.78)), Vector((lx, ly, 0.14))], [0.19, 0.14], segs=10)
        add_ellipsoid(bm_d, (lx, ly - 0.08, 0.08), (0.15, 0.18, 0.08), subdiv=2)

    assign_multi_mesh("Animal_Bear", [(bm_f, fur), (bm_s, snout), (bm_d, dark)])
    export_glb(os.path.join(OUT_MODELS, "animal_bear.glb"))


def build_sheep():
    clear()
    wool = make_mat("Sheep_Wool", (0.95, 0.93, 0.88), roughness=0.92)
    face = make_mat("Sheep_Face", (0.20, 0.19, 0.20), roughness=0.68)

    bm_w, bm_f = bmesh.new(), bmesh.new()
    # Fluffy clustered wool body
    for x, y, z, r in [
        (0, 0.0, 0.62, 0.34),
        (0, -0.22, 0.64, 0.28),
        (0, 0.22, 0.62, 0.30),
        (-0.20, 0.0, 0.60, 0.24),
        (0.20, 0.0, 0.60, 0.24),
        (0, 0.0, 0.76, 0.26),
        (0, 0.44, 0.60, 0.14),  # fluffy tail
        (0, -0.42, 0.84, 0.16),  # top wool tuft
    ]:
        add_ellipsoid(bm_w, (x, y, z), (r, r * 1.08, r * 0.94), subdiv=2)
    add_ellipsoid(bm_f, (0, -0.52, 0.72), (0.16, 0.22, 0.16), rot=(0.25, 0, 0), subdiv=2)
    for s in (-1, 1):
        add_ellipsoid(bm_f, (s * 0.18, -0.46, 0.74), (0.095, 0.045, 0.042), rot=(0, s * -0.45, 0), subdiv=1)
    for lx, ly in [(-0.16, -0.22), (0.16, -0.22), (-0.16, 0.22), (0.16, 0.22)]:
        add_tube(bm_f, [Vector((lx, ly, 0.46)), Vector((lx, ly, 0.0))], [0.056, 0.046], segs=8)

    assign_multi_mesh("Animal_Sheep", [(bm_w, wool), (bm_f, face)])
    export_glb(os.path.join(OUT_MODELS, "animal_sheep.glb"))


def render_animals_lineup():
    clear()
    files = [
        ("animal_sheep.glb", -4.2),
        ("animal_fox.glb", -2.2),
        ("animal_wolf.glb", -0.2),
        ("animal_deer.glb", 2.0),
        ("animal_bear.glb", 4.6),
    ]
    for fn, xpos in files:
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, fn))
        for o in bpy.context.selected_objects:
            o.location.x += xpos
    setup_preview_scene((0.2, -16.5, 2.5), (math.radians(84), 0, 0), (1120, 420))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v9_animals_preview.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_mii_avatar()
    build_deer()
    build_fox()
    build_wolf()
    build_bear()
    build_sheep()
    render_animals_lineup()
    print("=== V9 BLENDER ASSETS COMPLETE ===")
