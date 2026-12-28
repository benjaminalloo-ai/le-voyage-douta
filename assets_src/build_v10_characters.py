"""
V10 Precision Blender 4.0.2 Sculpting & Articulated Rigging:
1. public/models/mii_avatar.glb — High-precision Nintendo Switch Deluxe / Pixar-style modular avatar!
   Articulated hierarchy for REAL elbow/knee/spine/head animations:
     Mii_Root
       -> Mii_Pelvis (hips/shorts bridge)
            -> Mii_Torso (spine — leans/twists/breathes)
                 -> Mii_Head (nods/turns/looks around)
                 -> Mii_Arm_L -> Mii_Forearm_L (elbow bend! hand tool socket!)
                 -> Mii_Arm_R -> Mii_Forearm_R (elbow bend!)
            -> Mii_Leg_L -> Mii_Shin_L (knee bend! laced boot!)
            -> Mii_Leg_R -> Mii_Shin_R (knee bend! laced boot!)
   Refined sculpted hair locks (NO floating marbles!), contoured jaw/cheeks/ears, glossy recessed eyes
   with lashline & dual catchlights, tailored outfits (V-collar tunic + pouch, pleated dress + bow,
   riveted armor cuirass + tassets + leather strap), sculpted hands with thumbs, laced boots,
   ranger hat with feather, diamond-crest headband, slim glasses, contoured jaw beard.

2. 5 Articulated Forest Animals (Anim_Body, Anim_Head, Anim_Tail, Anim_Leg_FL/FR/BL/BR):
   - public/models/animal_deer.glb
   - public/models/animal_fox.glb
   - public/models/animal_wolf.glb
   - public/models/animal_bear.glb
   - public/models/animal_sheep.glb

Renders Eevee verification previews:
  - v10_mii_lineup.png (4 distinct characters: Aventurier, Exploratrice, Guerrier, Druidesse)
  - v10_mii_closeup.png (portrait closeup showing sculpted face, eyes, hair locks, collar & ears)
  - v10_animals_preview.png (refined articulated wildlife lineup)
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

REPO = "/home/antigravity/le_voyage_douta"
OUT_MODELS = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.52, metallic=0.0, coat=0.0, sheen=0.0):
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
    if sheen > 0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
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


def add_uvsphere(bm, center, radii, segs=18, rings=12, rot=(0, 0, 0), warp_fn=None):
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
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        nf.smooth = True
    tmp.free()


def add_tube(bm, pts, radii, segs=10, cap=True, twist=0.0):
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
        ang_off = (i / max(1, total - 1)) * twist
        ring = []
        for s in range(segs):
            a = s / segs * math.tau + ang_off
            ring.append(bm.verts.new(p + n * math.cos(a) * rx + b * math.sin(a) * ry))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    if cap and segs >= 3:
        bm.faces.new(rings[0][::-1]).smooth = True
        bm.faces.new(rings[-1]).smooth = True


def add_lock(bm, pts, widths, thicknesses, segs=7):
    """Sculpted tapered ribbon hair lock with soft cross-section ridge (no floating spheres!)."""
    radii = [(widths[i], thicknesses[i]) for i in range(len(pts))]
    add_tube(bm, pts, radii, segs=segs, cap=True)


def add_box(bm, center, size, rot=(0, 0, 0), bevel=0.0, segs=2):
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
    out_bm = bmesh.new()
    mats = []
    for bm, mat in parts:
        if len(bm.verts) == 0:
            bm.free()
            continue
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
        bpy.ops.export_scene.gltf(**kwargs, export_jpeg_quality=84)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
    print(f"[EXPORT] {os.path.basename(path)} -> {os.path.getsize(path)//1024} KB")


def setup_preview_scene(cam_loc, cam_rot, res=(800, 480)):
    bpy.ops.object.light_add(type="SUN", location=(3.5, -5, 6.5))
    sun = bpy.context.active_object
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(52), 0, math.radians(-26))
    bpy.ops.object.light_add(type="AREA", location=(-4.2, -2.5, 3.0))
    fill = bpy.context.active_object
    fill.data.energy = 115
    fill.data.size = 3.8
    fill.data.color = (0.86, 0.94, 1.0)
    bpy.ops.object.light_add(type="AREA", location=(0.2, 3.8, 3.4))
    rim = bpy.context.active_object
    rim.data.energy = 165
    rim.data.size = 3.0
    rim.data.color = (1.0, 0.94, 0.80)
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.21, 0.19, 1.0)
        bg.inputs["Strength"].default_value = 0.85
    bpy.ops.object.camera_add(location=cam_loc, rotation=cam_rot)
    bpy.context.scene.camera = bpy.context.active_object
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "Filmic"


def make_empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    bpy.context.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


# ============================================================
# 1. V10 HIGH-PRECISION ARTICULATED MII AVATAR
# ============================================================
def build_mii_avatar():
    clear()
    m_skin = make_mat("Mii_Mat_Skin", (0.94, 0.75, 0.60), roughness=0.50, sheen=0.22)
    m_hair = make_mat("Mii_Mat_Hair", (0.24, 0.14, 0.08), roughness=0.64, coat=0.04, sheen=0.26)
    m_iris = make_mat("Mii_Mat_Iris", (0.18, 0.48, 0.82), roughness=0.08, coat=0.95)
    m_top = make_mat("Mii_Mat_Top", (0.20, 0.62, 0.48), roughness=0.72, sheen=0.45)
    m_bottom = make_mat("Mii_Mat_Bottom", (0.21, 0.25, 0.35), roughness=0.76, sheen=0.28)
    m_shoes = make_mat("Mii_Mat_Shoes", (0.35, 0.20, 0.11), roughness=0.56)
    m_accent = make_mat("Mii_Mat_Accent", (0.92, 0.70, 0.24), roughness=0.42, metallic=0.24)
    m_white = make_mat("Mii_Mat_White", (0.98, 0.98, 0.99), roughness=0.14, coat=0.70)
    m_dark = make_mat("Mii_Mat_Dark", (0.04, 0.04, 0.05), roughness=0.22)
    m_mouth = make_mat("Mii_Mat_Mouth", (0.62, 0.17, 0.19), roughness=0.46)
    m_leather = make_mat("Mii_Mat_Leather", (0.36, 0.21, 0.11), roughness=0.64)
    m_blush = make_mat("Mii_Mat_Blush", (0.92, 0.48, 0.44), roughness=0.78, sheen=0.25)

    # Articulated Skeleton Pivots (Blender Z-up, -Y forward -> glTF Y-up, +Z forward)
    root = make_empty("Mii_Root")
    pelvis = make_empty("Mii_Pelvis", root, (0, 0, 0.68))
    torso = make_empty("Mii_Torso", pelvis, (0, 0, 0.10))
    head = make_empty("Mii_Head", torso, (0, 0, 0.59))

    # --- PELVIS (tailored hip shorts bridge so legs never show gaps) ---
    bm_pel = bmesh.new()
    add_uvsphere(bm_pel, (0, 0, -0.03), (0.172, 0.138, 0.108), segs=20, rings=12)
    finish_mesh("Mii_Pelvis_Mesh", bm_pel, m_bottom, parent=pelvis)

    # --- NECK (tapered organic cylinder smoothly seated inside head jaw & collar) ---
    bm_nk = bmesh.new()
    add_tube(bm_nk, [Vector((0, 0, 0.25)), Vector((0, 0, 0.36)), Vector((0, 0, 0.46)), Vector((0, 0, 0.54))], [0.095, 0.076, 0.074, 0.088], segs=16)
    finish_mesh("Mii_Neck", bm_nk, m_skin, parent=torso)

    # --- OUTFIT 1: TAILORED EXPLORER TUNIC (+ clean V-collar, lacing, stitched hem, belt buckle, hip pouch!) ---
    bm_tu_top = bmesh.new()
    add_tube(bm_tu_top, [
        Vector((0, 0, -0.19)),
        Vector((0, 0, -0.04)),
        Vector((0, 0, 0.14)),
        Vector((0, 0, 0.27)),
        Vector((0, 0, 0.34)),
    ], [(0.248, 0.184), (0.216, 0.164), (0.228, 0.172), (0.236, 0.174), (0.148, 0.120)], segs=24)
    # Soft chest contour & rolled collar wrap
    add_ellipsoid(bm_tu_top, (0, -0.018, 0.15), (0.208, 0.158, 0.148), subdiv=3)
    add_ellipsoid(bm_tu_top, (0, 0, 0.32), (0.160, 0.134, 0.046), subdiv=2)

    bm_tu_acc = bmesh.new()
    # V-neck collar lapel trim tucked cleanly along chest curve (zero poking nibs!)
    add_tube(bm_tu_acc, [
        Vector((-0.092, -0.105, 0.305)),
        Vector((-0.062, -0.160, 0.245)),
        Vector((0.0, -0.180, 0.182)),
        Vector((0.062, -0.160, 0.245)),
        Vector((0.092, -0.105, 0.305)),
    ], [0.016, 0.019, 0.020, 0.019, 0.016], segs=8)
    add_tube(bm_tu_acc, [Vector((0, 0, -0.195)), Vector((0, 0, -0.154))], [(0.252, 0.188), (0.245, 0.183)], segs=24)
    for lz in (0.125, 0.170, 0.215):
        add_box(bm_tu_acc, (0, -0.180, lz), (0.046, 0.012, 0.008), bevel=0.002, segs=1)
    # Cross-body belt & beveled gold buckle
    bm_tu_lth = bmesh.new()
    add_tube(bm_tu_lth, [Vector((0, 0, -0.085)), Vector((0, 0, -0.025))], [(0.224, 0.170), (0.222, 0.168)], segs=24)
    add_box(bm_tu_lth, (0.225, -0.05, -0.08), (0.078, 0.105, 0.11), rot=(0.08, -0.15, 0), bevel=0.018, segs=2)  # pouch!
    add_box(bm_tu_lth, (0.230, -0.05, -0.028), (0.082, 0.110, 0.028), rot=(0.08, -0.15, 0), bevel=0.010, segs=1)
    add_box(bm_tu_acc, (0, -0.174, -0.055), (0.086, 0.028, 0.074), bevel=0.010, segs=2)  # buckle
    add_box(bm_tu_acc, (0.268, -0.05, -0.052), (0.016, 0.022, 0.022), bevel=0.005, segs=1)  # pouch clasp
    assign_multi_mesh("Mii_Body_Tunic", [(bm_tu_top, m_top), (bm_tu_acc, m_accent), (bm_tu_lth, m_leather)], parent=torso)

    # --- OUTFIT 2: PLEATED FOREST DRESS (+ sash bow, ruffled collar, lower border!) ---
    bm_dr_top = bmesh.new()
    add_tube(bm_dr_top, [
        Vector((0, 0, -0.44)),
        Vector((0, 0, -0.26)),
        Vector((0, 0, -0.06)),
        Vector((0, 0, 0.14)),
        Vector((0, 0, 0.28)),
        Vector((0, 0, 0.34)),
    ], [(0.375, 0.305), (0.295, 0.238), (0.214, 0.168), (0.220, 0.164), (0.226, 0.165), (0.148, 0.118)], segs=22)
    # Soft pleat ridges around skirt
    for p_i in range(8):
        pa = p_i / 8 * math.tau
        px, py = math.cos(pa), math.sin(pa)
        add_tube(bm_dr_top, [
            Vector((px * 0.200, py * 0.156, -0.08)),
            Vector((px * 0.352, py * 0.286, -0.43)),
        ], [0.028, 0.044], segs=6)
    bm_dr_acc = bmesh.new()
    add_tube(bm_dr_acc, [Vector((0, 0, -0.08)), Vector((0, 0, -0.02))], [(0.222, 0.174), (0.222, 0.174)], segs=20)
    add_tube(bm_dr_acc, [Vector((0, 0, -0.445)), Vector((0, 0, -0.405))], [(0.382, 0.310), (0.368, 0.300)], segs=22)
    add_ellipsoid(bm_dr_acc, (0, 0, 0.325), (0.158, 0.132, 0.036), subdiv=2)
    # Back ribbon bow
    for s in (-1, 1):
        add_ellipsoid(bm_dr_acc, (s * 0.075, 0.178, -0.045), (0.068, 0.028, 0.042), rot=(0, s * 0.25, 0), subdiv=1)
        add_tube(bm_dr_acc, [Vector((s * 0.02, 0.168, -0.05)), Vector((s * 0.065, 0.205, -0.20))], [0.020, 0.014], segs=5)
    assign_multi_mesh("Mii_Body_Dress", [(bm_dr_top, m_top), (bm_dr_acc, m_accent)], parent=torso)

    # --- OUTFIT 3: RIVETED GUARDIAN ARMOR (+ chest ridge, gold pauldrons, diagonal strap, tassets!) ---
    bm_ar_top = bmesh.new()
    add_tube(bm_ar_top, [
        Vector((0, 0, -0.15)),
        Vector((0, 0, 0.06)),
        Vector((0, 0, 0.23)),
        Vector((0, 0, 0.34)),
    ], [(0.244, 0.188), (0.246, 0.190), (0.272, 0.204), (0.155, 0.125)], segs=20)
    add_box(bm_ar_top, (0, -0.155, 0.12), (0.24, 0.075, 0.24), rot=(0.08, 0, 0), bevel=0.026, segs=2)  # cuirass
    bm_ar_acc = bmesh.new()
    # Center chest crest & shoulder pauldrons with rim
    add_box(bm_ar_acc, (0, -0.192, 0.125), (0.036, 0.026, 0.22), bevel=0.008, segs=1)
    for s in (-1, 1):
        add_ellipsoid(bm_ar_acc, (s * 0.285, 0.0, 0.25), (0.115, 0.142, 0.082), rot=(0, s * -0.34, 0), subdiv=2)
        add_ellipsoid(bm_ar_acc, (s * 0.320, 0.0, 0.205), (0.095, 0.122, 0.056), rot=(0, s * -0.45, 0), subdiv=1)
        # Rivets on chestplate
        for rz in (0.20, 0.06):
            add_ellipsoid(bm_ar_acc, (s * 0.09, -0.194, rz), (0.015, 0.010, 0.015), subdiv=1)
        # Hip tasset plates
        add_box(bm_ar_acc, (s * 0.20, -0.09, -0.145), (0.125, 0.12, 0.145), rot=(0.08, s * -0.22, 0), bevel=0.018, segs=1)
    # Waist belt & diagonal leather strap
    bm_ar_lth = bmesh.new()
    add_tube(bm_ar_lth, [Vector((0, 0, -0.085)), Vector((0, 0, -0.025))], [(0.244, 0.188), (0.242, 0.185)], segs=18)
    add_tube(bm_ar_lth, [
        Vector((-0.15, -0.04, 0.30)),
        Vector((-0.02, -0.20, 0.13)),
        Vector((0.15, -0.17, -0.05)),
    ], [0.026, 0.028, 0.026], segs=6)
    add_box(bm_ar_acc, (0, -0.198, -0.055), (0.092, 0.028, 0.078), bevel=0.010, segs=2)
    assign_multi_mesh("Mii_Body_Armor", [(bm_ar_top, m_top), (bm_ar_acc, m_accent), (bm_ar_lth, m_leather)], parent=torso)

    # --- HEAD (sculpted cheeks, soft jawline, chin & brow!) ---
    def warp_round(p):
        jaw = 1.0 - 0.12 * max(0.0, -p.z) ** 1.4
        cheeks = 1.0 + 0.085 * math.exp(-((p.z + 0.16) / 0.30) ** 2) * (1.0 if p.y < 0 else 0.3)
        flat_front = 1.0 - 0.055 * max(0.0, -p.y)
        return Vector((p.x * jaw * cheeks, p.y * flat_front, p.z))

    def warp_oval(p):
        jaw = 1.0 - 0.24 * max(0.0, -p.z) ** 1.25
        cheeks = 1.0 + 0.06 * math.exp(-((p.z + 0.14) / 0.28) ** 2)
        return Vector((p.x * jaw * cheeks, p.y, p.z))

    bm_hr = bmesh.new()
    add_uvsphere(bm_hr, (0, 0, 0.07), (0.292, 0.268, 0.272), segs=30, rings=20, warp_fn=warp_round)
    finish_mesh("Mii_Head_Round", bm_hr, m_skin, parent=head)

    bm_ho = bmesh.new()
    add_uvsphere(bm_ho, (0, 0, 0.08), (0.268, 0.258, 0.302), segs=30, rings=20, warp_fn=warp_oval)
    finish_mesh("Mii_Head_Oval", bm_ho, m_skin, parent=head)

    # Soft rosy cheek blush patches tucked seamlessly along cheek contour
    bm_ch = bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ch, (s * 0.144, -0.214, -0.008), (0.044, 0.007, 0.022), rot=(0, s * -0.14, s * -0.48), subdiv=2)
    finish_mesh("Mii_Cheeks", bm_ch, m_blush, parent=head)

    # Sculpted ears with inner cup pocket
    bm_ea_out, bm_ea_in = bmesh.new(), bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ea_out, (s * 0.284, 0.025, 0.035), (0.046, 0.058, 0.076), rot=(0.12, s * -0.22, s * -0.1), subdiv=2)
        add_ellipsoid(bm_ea_in, (s * 0.298, -0.005, 0.035), (0.022, 0.028, 0.044), rot=(0.12, s * -0.22, 0), subdiv=1)
    assign_multi_mesh("Mii_Ears", [(bm_ea_out, m_skin), (bm_ea_in, m_blush)], parent=head)

    # --- 5 SCULPTED LAYERED HAIRSTYLES (real tapered ribbons & locks, ZERO spaced marbles!) ---
    # 1. Spiky (hero swept-back layered spikes!)
    bm_h1 = bmesh.new()
    add_uvsphere(bm_h1, (0, 0.032, 0.172), (0.306, 0.280, 0.238), segs=26, rings=16)
    spiky_locks = [
        # Crown hero spikes
        [(0, -0.08, 0.28), (0, -0.16, 0.37), (0, -0.22, 0.43)],
        [(-0.11, -0.08, 0.27), (-0.18, -0.14, 0.35), (-0.24, -0.19, 0.40)],
        [(0.11, -0.08, 0.27), (0.18, -0.14, 0.35), (0.24, -0.19, 0.40)],
        [(-0.19, 0.02, 0.26), (-0.29, 0.02, 0.32), (-0.35, 0.04, 0.35)],
        [(0.19, 0.02, 0.26), (0.29, 0.02, 0.32), (0.35, 0.04, 0.35)],
        [(0, 0.08, 0.30), (0, 0.12, 0.40), (0, 0.17, 0.45)],
        [(-0.12, 0.12, 0.27), (-0.18, 0.20, 0.34), (-0.24, 0.25, 0.37)],
        [(0.12, 0.12, 0.27), (0.18, 0.20, 0.34), (0.24, 0.25, 0.37)],
        # Back nape feathering
        [(0, 0.21, 0.19), (0, 0.31, 0.14), (0, 0.35, 0.05)],
        [(-0.15, 0.18, 0.16), (-0.24, 0.27, 0.11), (-0.28, 0.29, 0.02)],
        [(0.15, 0.18, 0.16), (0.24, 0.27, 0.11), (0.28, 0.29, 0.02)],
        # Forehead framing bangs
        [(-0.08, -0.19, 0.25), (-0.12, -0.255, 0.175), (-0.15, -0.265, 0.125)],
        [(0.03, -0.195, 0.255), (0.01, -0.265, 0.185), (-0.02, -0.272, 0.13)],
        [(0.14, -0.17, 0.24), (0.19, -0.23, 0.17), (0.22, -0.23, 0.11)],
    ]
    for pts in spiky_locks:
        add_lock(bm_h1, pts, [0.100, 0.072, 0.026], [0.068, 0.048, 0.018], segs=8)
    finish_mesh("Mii_Hair_Spiky", bm_h1, m_hair, parent=head)

    # 2. Sleek Layered Bob
    bm_h2 = bmesh.new()
    add_uvsphere(bm_h2, (0, 0.035, 0.178), (0.318, 0.285, 0.240), segs=22, rings=14)
    for s in (-1, 1):
        add_lock(bm_h2, [
            (s * 0.22, 0.04, 0.21), (s * 0.285, -0.02, 0.03), (s * 0.255, -0.05, -0.17), (s * 0.20, -0.09, -0.24),
        ], [0.105, 0.112, 0.092, 0.042], [0.145, 0.155, 0.120, 0.045], segs=10)
    # Feathered back drape
    for bx in (-0.16, -0.06, 0.06, 0.16):
        add_lock(bm_h2, [
            (bx, 0.17, 0.20), (bx * 1.1, 0.27, 0.04), (bx * 0.95, 0.25, -0.16),
        ], [0.105, 0.11, 0.068], [0.065, 0.072, 0.042], segs=8)
    # Swept parted bangs
    for bx, ex, zend in [(-0.16, -0.21, 0.13), (-0.06, -0.11, 0.155), (0.04, 0.10, 0.165), (0.14, 0.22, 0.135)]:
        add_lock(bm_h2, [(bx, -0.15, 0.255), ((bx + ex) * 0.5, -0.252, 0.205), (ex, -0.268, zend)], [0.068, 0.056, 0.024], [0.040, 0.034, 0.016], segs=7)
    finish_mesh("Mii_Hair_Bob", bm_h2, m_hair, parent=head)

    # 3. Ponytail (smooth crown + sweeping bangs + scrunchie + lush S-curved lock!)
    bm_h3 = bmesh.new()
    add_uvsphere(bm_h3, (0, 0.032, 0.176), (0.308, 0.280, 0.238), segs=22, rings=14)
    for bx, ex in [(-0.15, -0.21), (-0.04, -0.12), (0.05, 0.16), (0.15, 0.23)]:
        add_lock(bm_h3, [(bx, -0.14, 0.26), (ex * 0.85, -0.248, 0.205), (ex, -0.264, 0.14)], [0.065, 0.056, 0.022], [0.038, 0.032, 0.014], segs=7)
    add_lock(bm_h3, [
        (0, 0.25, 0.19),
        (0, 0.36, 0.15),
        (0, 0.42, -0.02),
        (0, 0.38, -0.22),
        (0, 0.31, -0.38),
    ], [0.072, 0.105, 0.118, 0.088, 0.024], [0.070, 0.095, 0.102, 0.078, 0.020], segs=12)
    # Side wispy strands
    for s in (-1, 1):
        add_lock(bm_h3, [(s * 0.23, -0.08, 0.14), (s * 0.27, -0.12, 0.0), (s * 0.24, -0.14, -0.11)], [0.032, 0.024, 0.010], [0.022, 0.016, 0.008], segs=6)
    bm_h3_band = bmesh.new()
    add_ellipsoid(bm_h3_band, (0, 0.255, 0.19), (0.095, 0.060, 0.092), rot=(0.25, 0, 0), subdiv=2)
    assign_multi_mesh("Mii_Hair_Ponytail", [(bm_h3, m_hair), (bm_h3_band, m_accent)], parent=head)

    # 4. Long Flowing Waves
    bm_h4 = bmesh.new()
    add_uvsphere(bm_h4, (0, 0.028, 0.184), (0.314, 0.288, 0.244), segs=24, rings=14)
    for s in (-1, 1):
        add_lock(bm_h4, [
            (s * 0.22, 0.04, 0.20),
            (s * 0.295, -0.01, -0.02),
            (s * 0.31, 0.03, -0.26),
            (s * 0.285, 0.06, -0.46),
            (s * 0.24, 0.08, -0.58),
        ], [0.10, 0.112, 0.118, 0.095, 0.038], [0.125, 0.145, 0.130, 0.095, 0.034], segs=9)
    for bx in (-0.18, -0.07, 0.07, 0.18):
        add_lock(bm_h4, [
            (bx, 0.18, 0.19),
            (bx * 1.15, 0.27, -0.04),
            (bx * 1.05, 0.25, -0.32),
            (bx * 0.90, 0.29, -0.54),
        ], [0.105, 0.118, 0.112, 0.048], [0.070, 0.082, 0.072, 0.030], segs=8)
    for bx, ex in [(-0.15, -0.22), (-0.04, -0.10), (0.04, 0.11), (0.15, 0.22)]:
        add_lock(bm_h4, [(bx, -0.15, 0.26), (ex * 0.85, -0.25, 0.20), (ex, -0.268, 0.135)], [0.066, 0.056, 0.022], [0.038, 0.034, 0.015], segs=7)
    finish_mesh("Mii_Hair_Long", bm_h4, m_hair, parent=head)

    # 5. Cohesive Sculpted Curly Volume (overlapping organic curls fused into full silhouette!)
    bm_h5 = bmesh.new()
    add_uvsphere(bm_h5, (0, 0.036, 0.192), (0.318, 0.296, 0.255), segs=22, rings=14, warp_fn=lambda p: p * (1.0 + 0.080 * math.sin(p.x * 11) * math.cos(p.y * 11) * math.cos(p.z * 9)))
    for lx, ly, lz, rx, ry, rz in [
        (-0.20, -0.09, 0.22, 0.115, 0.105, 0.105),
        (0.20, -0.09, 0.22, 0.115, 0.105, 0.105),
        (-0.11, -0.16, 0.26, 0.108, 0.088, 0.088),
        (0.11, -0.16, 0.26, 0.108, 0.088, 0.088),
        (0.0, -0.18, 0.27, 0.112, 0.092, 0.092),
        (-0.242, 0.06, 0.11, 0.095, 0.125, 0.115),
        (0.242, 0.06, 0.11, 0.095, 0.125, 0.115),
        (0.0, 0.22, 0.13, 0.18, 0.135, 0.165),
    ]:
        add_ellipsoid(bm_h5, (lx, ly, lz), (rx, ry, rz), subdiv=2)
    finish_mesh("Mii_Hair_Curly", bm_h5, m_hair, parent=head)

    # --- 3 EXPRESSIVE EYE STYLES (conforming sclera + iris ring + pupil + dual catchlight + lashline!) ---
    def build_eyes(name, style):
        bm_w, bm_i, bm_p = bmesh.new(), bmesh.new(), bmesh.new()
        for s in (-1, 1):
            ex, ey, ez = s * 0.106, -0.252, 0.062
            if style == "round":
                add_ellipsoid(bm_w, (ex, ey + 0.012, ez), (0.062, 0.024, 0.072), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.004), (0.042, 0.015, 0.048), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.017, ez - 0.004), (0.022, 0.010, 0.026), subdiv=2)
                # Dual Pixar catchlights!
                add_ellipsoid(bm_w, (ex + 0.018, ey - 0.024, ez + 0.022), (0.012, 0.006, 0.014), subdiv=1)
                add_ellipsoid(bm_w, (ex - 0.014, ey - 0.023, ez - 0.016), (0.006, 0.004, 0.007), subdiv=1)
                # Crisp upper eyelid lash arc
                pts = [Vector((ex + math.cos(a) * 0.063, ey - 0.006, ez + math.sin(a) * 0.068)) for a in [math.pi * (0.08 + 0.84 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.009 + 0.006 * math.sin(k / 8 * math.pi) for k in range(9)], segs=5)
            elif style == "happy":
                pts = [Vector((ex + math.cos(a) * 0.056, ey - 0.010, ez + math.sin(a) * 0.042)) for a in [math.pi * (0.08 + 0.84 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.011 + 0.005 * math.sin(k / 8 * math.pi) for k in range(9)], segs=6)
            else:  # sharp
                add_ellipsoid(bm_w, (ex, ey + 0.012, ez), (0.064, 0.024, 0.048), rot=(0, s * -0.15, 0), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.003), (0.039, 0.014, 0.036), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.017, ez - 0.003), (0.020, 0.010, 0.022), subdiv=2)
                add_ellipsoid(bm_w, (ex + 0.016, ey - 0.024, ez + 0.015), (0.010, 0.005, 0.011), subdiv=1)
                pts = [Vector((ex + math.cos(a) * 0.066, ey - 0.007, ez + math.sin(a) * 0.044 + (0.012 * s * math.cos(a)))) for a in [math.pi * (0.05 + 0.9 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.010 + 0.006 * math.sin(k / 8 * math.pi) for k in range(9)], segs=5)
        assign_multi_mesh(name, [(bm_w, m_white), (bm_i, m_iris), (bm_p, m_dark)], parent=head)

    build_eyes("Mii_Eyes_Round", "round")
    build_eyes("Mii_Eyes_Happy", "happy")
    build_eyes("Mii_Eyes_Sharp", "sharp")

    # --- 3 TAPERED EYEBROWS ---
    for bstyle, thick, arch in [("Normal", 0.014, 0.018), ("Thick", 0.024, 0.012), ("Arched", 0.013, 0.036)]:
        bm_b = bmesh.new()
        for s in (-1, 1):
            pts = [
                Vector((s * (0.044 + (k / 6) * 0.122), -0.252 + (k / 6) ** 2 * 0.035, 0.150 + math.sin((k / 6) * math.pi) * arch))
                for k in range(7)
            ]
            add_tube(bm_b, pts, [thick * (0.55 + 0.65 * math.sin((k / 6) * math.pi)) for k in range(7)], segs=6)
        finish_mesh(f"Mii_Brows_{bstyle}", bm_b, m_hair, parent=head)

    # --- 3 SCULPTED NOSES ---
    bm_nb = bmesh.new()
    add_ellipsoid(bm_nb, (0, -0.276, 0.006), (0.036, 0.036, 0.030), subdiv=2)
    finish_mesh("Mii_Nose_Button", bm_nb, m_skin, parent=head)

    bm_np = bmesh.new()
    add_tube(bm_np, [Vector((0, -0.245, 0.052)), Vector((0, -0.296, 0.002)), Vector((0, -0.270, -0.015))], [0.024, 0.026, 0.020], segs=8)
    finish_mesh("Mii_Nose_Pointy", bm_np, m_skin, parent=head)

    bm_nw = bmesh.new()
    add_ellipsoid(bm_nw, (0, -0.278, 0.006), (0.054, 0.042, 0.034), subdiv=2)
    for s in (-1, 1):
        add_ellipsoid(bm_nw, (s * 0.032, -0.268, -0.002), (0.024, 0.026, 0.022), subdiv=1)
    finish_mesh("Mii_Nose_Wide", bm_nw, m_skin, parent=head)

    # --- 3 REFINED MOUTHS ---
    bm_ms = bmesh.new()
    add_tube(bm_ms, [
        Vector((-0.076 + k / 8 * 0.152, -0.242 + ((k / 8 - 0.5) * 2) ** 2 * 0.022, -0.078 - math.sin(k / 8 * math.pi) * 0.036))
        for k in range(9)
    ], [0.008 + 0.007 * math.sin(k / 8 * math.pi) for k in range(9)], segs=6)
    finish_mesh("Mii_Mouth_Smile", bm_ms, m_mouth, parent=head)

    bm_mo, bm_mt = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_mo, (0, -0.238, -0.088), (0.068, 0.024, 0.045), subdiv=2)
    add_box(bm_mt, (0, -0.252, -0.064), (0.092, 0.016, 0.020), bevel=0.006, segs=1)  # crisp upper teeth!
    assign_multi_mesh("Mii_Mouth_Open", [(bm_mo, m_mouth), (bm_mt, m_white)], parent=head)

    bm_mn = bmesh.new()
    add_tube(bm_mn, [Vector((-0.062, -0.246, -0.084)), Vector((0.0, -0.254, -0.082)), Vector((0.062, -0.246, -0.084))], [0.008, 0.012, 0.008], segs=6)
    finish_mesh("Mii_Mouth_Neutral", bm_mn, m_mouth, parent=head)

    # --- CONTOURED BEARD + MUSTACHE ---
    bm_bd = bmesh.new()
    add_uvsphere(bm_bd, (0, -0.145, -0.148), (0.215, 0.145, 0.125), segs=16, rings=10, warp_fn=lambda p: Vector((p.x * (1.0 - 0.28 * max(0.0, -p.z)), p.y, p.z)))
    for s in (-1, 1):
        add_lock(bm_bd, [(0, -0.268, -0.036), (s * 0.065, -0.252, -0.056), (s * 0.125, -0.225, -0.084)], [0.032, 0.028, 0.014], [0.022, 0.020, 0.010], segs=6)
    finish_mesh("Mii_Acc_Beard", bm_bd, m_hair, parent=head)

    # --- 3 ACCESSORIES ---
    # 1. Slim Glasses
    bm_gl = bmesh.new()
    for s in (-1, 1):
        pts = [Vector((s * 0.106 + math.cos(k / 16 * math.tau) * 0.076, -0.280, 0.062 + math.sin(k / 16 * math.tau) * 0.070)) for k in range(17)]
        add_tube(bm_gl, pts, [0.008] * 17, segs=5, cap=False)
        add_tube(bm_gl, [Vector((s * 0.180, -0.278, 0.068)), Vector((s * 0.288, -0.01, 0.068))], [0.0065, 0.0065], segs=5)
    add_tube(bm_gl, [Vector((-0.032, -0.280, 0.072)), Vector((0.032, -0.280, 0.072))], [0.008, 0.008], segs=5)
    finish_mesh("Mii_Acc_Glasses", bm_gl, m_dark, parent=head)

    # 2. Explorer Headband with Diamond Crest & Twin Back Ribbons
    bm_hb = bmesh.new()
    hb_segs = 26
    hb_pts = [Vector((math.sin(k / hb_segs * math.tau) * 0.308, -math.cos(k / hb_segs * math.tau) * 0.282, 0.188)) for k in range(hb_segs)]
    hb_rings = []
    for i, p in enumerate(hb_pts):
        nxt, prv = hb_pts[(i + 1) % hb_segs], hb_pts[(i - 1) % hb_segs]
        t = (nxt - prv).normalized()
        n = Vector((p.x, p.y, 0)).normalized()
        b = t.cross(n).normalized()
        hb_rings.append([bm_hb.verts.new(p + n * math.cos(s / 6 * math.tau) * 0.022 + b * math.sin(s / 6 * math.tau) * 0.034) for s in range(6)])
    for i in range(hb_segs):
        r0, r1 = hb_rings[i], hb_rings[(i + 1) % hb_segs]
        for s in range(6):
            sn = (s + 1) % 6
            bm_hb.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    add_lock(bm_hb, [(0.03, 0.275, 0.188), (0.11, 0.36, 0.11), (0.15, 0.42, -0.02)], [0.026, 0.022, 0.010], [0.009, 0.008, 0.005], segs=5)
    add_lock(bm_hb, [(-0.03, 0.275, 0.188), (-0.09, 0.35, 0.08), (-0.13, 0.39, -0.06)], [0.026, 0.022, 0.010], [0.009, 0.008, 0.005], segs=5)
    bm_hb_g = bmesh.new()
    add_box(bm_hb_g, (0, -0.296, 0.188), (0.048, 0.018, 0.048), rot=(0, math.radians(45), 0), bevel=0.005, segs=1)
    assign_multi_mesh("Mii_Acc_Headband", [(bm_hb, m_accent), (bm_hb_g, m_white)], parent=head)

    # 3. Pinched Ranger Adventure Hat (+ curved brim, stitched band & feather!)
    bm_ht = bmesh.new()
    def warp_brim(p):
        dip = -0.032 * (p.x ** 2) + 0.028 * (p.y ** 2)
        return Vector((p.x, p.y, p.z + dip))
    add_uvsphere(bm_ht, (0, 0.02, 0.258), (0.455, 0.425, 0.026), segs=22, rings=8, warp_fn=warp_brim)
    add_tube(bm_ht, [
        Vector((0, 0.02, 0.255)),
        Vector((0, 0.02, 0.36)),
        Vector((0, 0.02, 0.45)),
        Vector((0, 0.02, 0.48)),
    ], [(0.275, 0.265), (0.252, 0.240), (0.205, 0.165), (0.125, 0.105)], segs=20)
    bm_ht_b = bmesh.new()
    add_tube(bm_ht_b, [Vector((0, 0.02, 0.265)), Vector((0, 0.02, 0.315))], [(0.282, 0.272), (0.274, 0.264)], segs=20)
    bm_ht_f = bmesh.new()
    add_lock(bm_ht_f, [(0.255, 0.03, 0.285), (0.315, 0.11, 0.41), (0.335, 0.21, 0.50)], [0.012, 0.042, 0.010], [0.008, 0.012, 0.004], segs=6)
    assign_multi_mesh("Mii_Acc_Hat", [(bm_ht, m_leather), (bm_ht_b, m_accent), (bm_ht_f, m_top)], parent=head)

    # --- ARTICULATED ARMS (Shoulder -> Elbow/Forearm -> Sculpted Mitten Hand with Thumb!) ---
    for s, side in [(-1, "L"), (1, "R")]:
        upper = make_empty(f"Mii_Arm_{side}", torso, (s * 0.228, 0, 0.235))
        bm_u_sl = bmesh.new()
        add_ellipsoid(bm_u_sl, (0, 0, 0.005), (0.088, 0.084, 0.084), subdiv=2)
        add_tube(bm_u_sl, [Vector((0, 0, 0.005)), Vector((s * 0.095, 0.0, -0.14))], [0.078, 0.068], segs=12)
        # Rolled sleeve cuff trim!
        bm_u_cuff = bmesh.new()
        add_tube(bm_u_cuff, [Vector((s * 0.085, 0.0, -0.125)), Vector((s * 0.105, 0.0, -0.155))], [0.072, 0.072], segs=12)
        assign_multi_mesh(f"Mii_Arm_{side}_Mesh", [(bm_u_sl, m_top), (bm_u_cuff, m_accent)], parent=upper)

        forearm = make_empty(f"Mii_Forearm_{side}", upper, (s * 0.10, 0.0, -0.15))
        bm_f_sk = bmesh.new()
        add_ellipsoid(bm_f_sk, (0, 0, 0), (0.056, 0.054, 0.054), subdiv=2)
        add_tube(bm_f_sk, [Vector((0, 0, 0)), Vector((s * 0.042, -0.025, -0.22))], [0.054, 0.046], segs=10)
        # Sculpted wrist & hand (palm + distinct fingers + thumb!)
        add_ellipsoid(bm_f_sk, (s * 0.048, -0.032, -0.265), (0.058, 0.044, 0.068), subdiv=2)
        add_ellipsoid(bm_f_sk, (s * 0.015, -0.052, -0.245), (0.024, 0.022, 0.038), rot=(0.45, 0, -s * 0.55), subdiv=1)
        bm_f_br = bmesh.new()
        add_tube(bm_f_br, [Vector((s * 0.036, -0.020, -0.19)), Vector((s * 0.044, -0.025, -0.225))], [0.053, 0.052], segs=10)
        assign_multi_mesh(f"Mii_Forearm_{side}_Mesh", [(bm_f_sk, m_skin), (bm_f_br, m_leather)], parent=forearm)

    # --- ARTICULATED LEGS (Hip -> Knee/Shin -> Laced Explorer Boots!) ---
    for s, side in [(-1, "L"), (1, "R")]:
        thigh = make_empty(f"Mii_Leg_{side}", pelvis, (s * 0.115, 0, -0.04))
        bm_th = bmesh.new()
        add_ellipsoid(bm_th, (0, 0, 0.015), (0.092, 0.090, 0.090), subdiv=2)
        add_tube(bm_th, [Vector((0, 0, 0.015)), Vector((0, 0, -0.295))], [0.090, 0.076], segs=12)
        finish_mesh(f"Mii_Leg_{side}_Mesh", bm_th, m_bottom, parent=thigh)

        shin = make_empty(f"Mii_Shin_{side}", thigh, (0, 0, -0.295))
        bm_sh_p = bmesh.new()
        add_ellipsoid(bm_sh_p, (0, 0, 0.0), (0.074, 0.074, 0.074), subdiv=2)
        add_tube(bm_sh_p, [Vector((0, 0, 0.0)), Vector((0, 0, -0.19))], [0.074, 0.068], segs=12)
        # Rolled cuff collar + detailed explorer boot + crossed laces + rubber sole!
        bm_sh_b = bmesh.new()
        add_tube(bm_sh_b, [Vector((0, 0, -0.17)), Vector((0, 0, -0.215))], [0.080, 0.082], segs=14)  # boot collar
        add_tube(bm_sh_b, [Vector((0, 0, -0.21)), Vector((0, -0.01, -0.295))], [0.076, 0.078], segs=14)
        add_ellipsoid(bm_sh_b, (0, -0.075, -0.295), (0.090, 0.148, 0.072), subdiv=2)  # rounded toe box
        bm_sh_la = bmesh.new()
        for lz, ly in [(-0.228, -0.082), (-0.252, -0.095), (-0.274, -0.106)]:
            add_box(bm_sh_la, (0, ly, lz), (0.068, 0.016, 0.011), rot=(0, 0.25, 0), bevel=0.003, segs=1)
            add_box(bm_sh_la, (0, ly, lz), (0.068, 0.016, 0.011), rot=(0, -0.25, 0), bevel=0.003, segs=1)
        bm_sh_so = bmesh.new()
        add_ellipsoid(bm_sh_so, (0, -0.068, -0.342), (0.095, 0.155, 0.025), subdiv=2)  # thick sole
        assign_multi_mesh(f"Mii_Shin_{side}_Mesh", [(bm_sh_p, m_bottom), (bm_sh_b, m_shoes), (bm_sh_la, m_accent), (bm_sh_so, m_dark)], parent=shin)

    export_glb(os.path.join(OUT_MODELS, "mii_avatar.glb"))
    render_mii_verification_sheets()


def set_mii_preview_variant(root_copy, cfg):
    """Toggle modular parts and tint cloned materials for the Eevee lineup preview."""
    def match(base, tgt):
        return base == tgt

    # Iterate children safely
    for o in list(root_copy.children_recursive):
        nm = o.name.split(".")[0]
        vis = True
        if nm == "Mii_Head_Round":
            vis = cfg["head"] == "round"
        elif nm == "Mii_Head_Oval":
            vis = cfg["head"] == "oval"
        elif nm.startswith("Mii_Hair_"):
            vis = nm == f"Mii_Hair_{cfg['hair']}"
        elif nm.startswith("Mii_Eyes_"):
            vis = nm == f"Mii_Eyes_{cfg['eyes']}"
        elif nm.startswith("Mii_Brows_"):
            vis = nm == f"Mii_Brows_{cfg['brows']}"
        elif nm.startswith("Mii_Nose_"):
            vis = nm == f"Mii_Nose_{cfg['nose']}"
        elif nm.startswith("Mii_Mouth_"):
            vis = nm == f"Mii_Mouth_{cfg['mouth']}"
        elif nm.startswith("Mii_Body_"):
            vis = nm == f"Mii_Body_{cfg['outfit']}"
        elif nm == "Mii_Acc_Glasses":
            vis = cfg["acc"] == "glasses"
        elif nm == "Mii_Acc_Headband":
            vis = cfg["acc"] == "headband"
        elif nm == "Mii_Acc_Hat":
            vis = cfg["acc"] == "hat"
        elif nm == "Mii_Acc_Beard":
            vis = cfg.get("beard", False)
        o.hide_render = not vis
        o.hide_viewport = not vis
        if o.type == "MESH":
            for i, mat in enumerate(o.data.materials):
                if not mat:
                    continue
                mbase = mat.name.split(".")[0]
                if mbase in cfg["colors"]:
                    nm_mat = mat.copy()
                    nm_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*cfg["colors"][mbase], 1.0)
                    o.data.materials[i] = nm_mat


def render_mii_verification_sheets():
    # Lineup of 4 distinct posed characters + portrait closeup!
    variants = [
        (-1.65, 0.0, 0.14, dict(head="round", hair="Spiky", eyes="Round", brows="Thick", nose="Button", mouth="Smile", outfit="Tunic", acc="headband", beard=False, colors={
            "Mii_Mat_Top": (0.16, 0.56, 0.42), "Mii_Mat_Hair": (0.24, 0.14, 0.08), "Mii_Mat_Skin": (0.94, 0.74, 0.58), "Mii_Mat_Accent": (0.92, 0.70, 0.22),
        })),
        (-0.55, 0.0, -0.10, dict(head="oval", hair="Ponytail", eyes="Happy", brows="Arched", nose="Button", mouth="Smile", outfit="Tunic", acc="hat", beard=False, colors={
            "Mii_Mat_Top": (0.20, 0.46, 0.80), "Mii_Mat_Hair": (0.48, 0.24, 0.10), "Mii_Mat_Skin": (0.98, 0.84, 0.72), "Mii_Mat_Accent": (0.92, 0.68, 0.20),
        })),
        (0.55, 0.0, 0.16, dict(head="round", hair="Curly", eyes="Sharp", brows="Thick", nose="Wide", mouth="Neutral", outfit="Armor", acc="headband", beard=True, colors={
            "Mii_Mat_Top": (0.76, 0.22, 0.26), "Mii_Mat_Hair": (0.10, 0.08, 0.08), "Mii_Mat_Skin": (0.52, 0.31, 0.18), "Mii_Mat_Accent": (0.95, 0.76, 0.28),
        })),
        (1.65, 0.0, -0.18, dict(head="oval", hair="Long", eyes="Round", brows="Normal", nose="Pointy", mouth="Open", outfit="Dress", acc="glasses", beard=False, colors={
            "Mii_Mat_Top": (0.32, 0.62, 0.26), "Mii_Mat_Hair": (0.80, 0.56, 0.22), "Mii_Mat_Skin": (0.86, 0.62, 0.44), "Mii_Mat_Accent": (0.94, 0.88, 0.72),
        })),
    ]
    clear()
    for idx, (xpos, ypos, zrot, cfg) in enumerate(variants):
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, "mii_avatar.glb"))
        root_objs = [o for o in bpy.context.selected_objects if o.parent is None]
        if not root_objs:
            continue
        r = root_objs[0]
        r.location = (xpos, ypos, 0)
        r.rotation_euler.z = zrot
        # Dynamic hero pose using articulated elbows & knees!
        for ch in r.children_recursive:
            nm = ch.name.split(".")[0]
            if idx == 0 and nm == "Mii_Arm_L":
                ch.rotation_euler.x = math.radians(-30)
            elif idx == 0 and nm == "Mii_Forearm_L":
                ch.rotation_euler.x = math.radians(-42)
            elif idx == 2 and nm == "Mii_Arm_R":
                ch.rotation_euler.x = math.radians(-26)
            elif idx == 2 and nm == "Mii_Forearm_R":
                ch.rotation_euler.x = math.radians(-48)
            elif idx == 3 and nm == "Mii_Arm_L":
                ch.rotation_euler.y = math.radians(38)
            elif idx == 3 and nm == "Mii_Forearm_L":
                ch.rotation_euler.x = math.radians(-35)
        set_mii_preview_variant(r, cfg)

    setup_preview_scene((0.0, -5.8, 1.38), (math.radians(84), 0, 0), (1120, 520))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v10_mii_lineup.png")
    bpy.ops.render.render(write_still=True)

    # Portrait closeup of Hero #0 (Aventurier)
    bpy.context.scene.camera.location = (-1.40, -1.85, 1.56)
    bpy.context.scene.camera.rotation_euler = (math.radians(86), 0, math.radians(-8))
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = (560, 560)
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v10_mii_closeup.png")
    bpy.ops.render.render(write_still=True)


# ============================================================
# 2. 5 ARTICULATED FOREST ANIMALS (real head/tail/leg pivots!)
# ============================================================
def build_deer():
    clear()
    fur = make_mat("Deer_Fur", (0.66, 0.41, 0.22), roughness=0.68, sheen=0.25)
    belly = make_mat("Deer_Belly", (0.94, 0.88, 0.78), roughness=0.76)
    antler = make_mat("Deer_Antler", (0.50, 0.37, 0.24), roughness=0.58)
    dark = make_mat("Deer_Dark", (0.06, 0.05, 0.04), roughness=0.22)
    white = make_mat("Deer_White", (0.98, 0.98, 0.98), roughness=0.14)

    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.96))
    bm_f, bm_b = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_f, (0, 0, 0), (0.29, 0.68, 0.30), subdiv=2)
    add_ellipsoid(bm_f, (0, -0.40, 0.06), (0.26, 0.24, 0.24), subdiv=2)
    add_ellipsoid(bm_b, (0, -0.06, -0.17), (0.22, 0.56, 0.14), subdiv=2)
    assign_multi_mesh("Deer_Body_Mesh", [(bm_f, fur), (bm_b, belly)], parent=body)

    tail = make_empty("Anim_Tail", body, (0, 0.64, 0.08))
    bm_t = bmesh.new()
    add_ellipsoid(bm_t, (0, 0.08, 0.02), (0.12, 0.16, 0.14), subdiv=2)
    finish_mesh("Deer_Tail_Mesh", bm_t, belly, parent=tail)

    head = make_empty("Anim_Head", body, (0, -0.46, 0.14))
    bm_hf, bm_hb, bm_ha, bm_hd, bm_hw = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_hf, [Vector((0, 0, 0)), Vector((0, -0.22, 0.42)), Vector((0, -0.30, 0.60))], [0.165, 0.115, 0.105], segs=10)
    add_ellipsoid(bm_hf, (0, -0.38, 0.65), (0.155, 0.25, 0.135), rot=(0.2, 0, 0), subdiv=2)
    add_ellipsoid(bm_hb, (0, -0.59, 0.59), (0.078, 0.092, 0.072), subdiv=2)
    add_ellipsoid(bm_hd, (0, -0.66, 0.60), (0.045, 0.036, 0.036), subdiv=1)
    for s in (-1, 1):
        add_ellipsoid(bm_hf, (s * 0.15, -0.24, 0.77), (0.045, 0.082, 0.125), rot=(-0.25, s * 0.65, 0), subdiv=2)
        add_ellipsoid(bm_hd, (s * 0.125, -0.44, 0.69), (0.032, 0.030, 0.035), subdiv=1)
        add_ellipsoid(bm_hw, (s * 0.136, -0.46, 0.706), (0.010, 0.008, 0.010), subdiv=1)
        add_tube(bm_ha, [Vector((s * 0.07, -0.28, 0.77)), Vector((s * 0.22, -0.18, 1.02)), Vector((s * 0.34, -0.08, 1.28))], [0.028, 0.022, 0.012], segs=7)
        add_tube(bm_ha, [Vector((s * 0.20, -0.20, 0.98)), Vector((s * 0.28, -0.36, 1.16))], [0.018, 0.010], segs=6)
        add_tube(bm_ha, [Vector((s * 0.28, -0.14, 1.14)), Vector((s * 0.16, -0.12, 1.32))], [0.016, 0.009], segs=6)
    assign_multi_mesh("Deer_Head_Mesh", [(bm_hf, fur), (bm_hb, belly), (bm_ha, antler), (bm_hd, dark), (bm_hw, white)], parent=head)

    for nm, lx, ly in [("FL", -0.18, -0.42), ("FR", 0.18, -0.42), ("BL", -0.19, 0.42), ("BR", 0.19, 0.42)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.88))
        bm_lf, bm_ld = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_lf, (0, 0, 0), (0.105, 0.118, 0.125), subdiv=2)
        add_tube(bm_lf, [Vector((0, 0, 0)), Vector((0, 0.03, -0.44)), Vector((0, 0, -0.77))], [0.082, 0.050, 0.042], segs=8)
        add_tube(bm_ld, [Vector((0, 0, -0.75)), Vector((0, -0.015, -0.88))], [0.046, 0.050], segs=8)
        assign_multi_mesh(f"Deer_Leg_{nm}_Mesh", [(bm_lf, fur), (bm_ld, dark)], parent=lp)

    export_glb(os.path.join(OUT_MODELS, "animal_deer.glb"))


def build_fox():
    clear()
    fur = make_mat("Fox_Fur", (0.88, 0.37, 0.12), roughness=0.66, sheen=0.30)
    cream = make_mat("Fox_Cream", (0.96, 0.92, 0.84), roughness=0.74)
    dark = make_mat("Fox_Dark", (0.09, 0.08, 0.07), roughness=0.32)

    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.42))
    bm_f, bm_c = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_f, (0, 0, 0), (0.18, 0.38, 0.18), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.22, -0.04), (0.15, 0.18, 0.15), subdiv=2)
    assign_multi_mesh("Fox_Body_Mesh", [(bm_f, fur), (bm_c, cream)], parent=body)

    tail = make_empty("Anim_Tail", body, (0, 0.33, 0.04))
    bm_tf, bm_tc = bmesh.new(), bmesh.new()
    add_tube(bm_tf, [Vector((0, 0, 0)), Vector((0, 0.27, 0.06)), Vector((0, 0.46, 0.02))], [0.085, 0.148, 0.108], segs=10)
    add_ellipsoid(bm_tc, (0, 0.53, 0.01), (0.085, 0.125, 0.085), subdiv=2)
    assign_multi_mesh("Fox_Tail_Mesh", [(bm_tf, fur), (bm_tc, cream)], parent=tail)

    head = make_empty("Anim_Head", body, (0, -0.34, 0.10))
    bm_hf, bm_hc, bm_hd = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_hf, (0, -0.10, 0.05), (0.16, 0.18, 0.14), subdiv=2)
    add_ellipsoid(bm_hc, (0, -0.16, -0.01), (0.13, 0.14, 0.08), subdiv=2)
    add_tube(bm_hf, [Vector((0, -0.18, 0.03)), Vector((0, -0.34, 0.01))], [0.075, 0.036], segs=8)
    add_ellipsoid(bm_hd, (0, -0.36, 0.01), (0.028, 0.024, 0.024), subdiv=1)
    for s in (-1, 1):
        add_tube(bm_hf, [Vector((s * 0.10, -0.06, 0.14)), Vector((s * 0.15, -0.04, 0.34))], [0.056, 0.014], segs=7)
        add_ellipsoid(bm_hd, (s * 0.105, -0.22, 0.09), (0.022, 0.022, 0.024), subdiv=1)
    assign_multi_mesh("Fox_Head_Mesh", [(bm_hf, fur), (bm_hc, cream), (bm_hd, dark)], parent=head)

    for nm, lx, ly in [("FL", -0.10, -0.23), ("FR", 0.10, -0.23), ("BL", -0.10, 0.23), ("BR", 0.10, 0.23)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.36))
        bm_lf, bm_ld = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_lf, (0, 0, 0), (0.062, 0.068, 0.072), subdiv=2)
        add_tube(bm_lf, [Vector((0, 0, 0)), Vector((0, 0, -0.18))], [0.052, 0.042], segs=8)
        add_tube(bm_ld, [Vector((0, 0, -0.18)), Vector((0, 0, -0.36))], [0.042, 0.045], segs=8)
        assign_multi_mesh(f"Fox_Leg_{nm}_Mesh", [(bm_lf, fur), (bm_ld, dark)], parent=lp)

    export_glb(os.path.join(OUT_MODELS, "animal_fox.glb"))


def build_wolf():
    clear()
    fur = make_mat("Wolf_Fur", (0.36, 0.39, 0.45), roughness=0.70, sheen=0.25)
    chest = make_mat("Wolf_Chest", (0.74, 0.75, 0.78), roughness=0.74)
    eye = make_mat("Wolf_Eye", (0.98, 0.74, 0.14), roughness=0.16)
    dark = make_mat("Wolf_Dark", (0.07, 0.07, 0.08), roughness=0.30)

    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.66))
    bm_f, bm_c = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_f, (0, 0, 0), (0.25, 0.56, 0.26), subdiv=2)
    add_ellipsoid(bm_c, (0, -0.34, 0.02), (0.25, 0.26, 0.25), subdiv=2)
    assign_multi_mesh("Wolf_Body_Mesh", [(bm_f, fur), (bm_c, chest)], parent=body)

    tail = make_empty("Anim_Tail", body, (0, 0.48, 0.04))
    bm_t = bmesh.new()
    add_tube(bm_t, [Vector((0, 0, 0)), Vector((0, 0.34, -0.06)), Vector((0, 0.54, -0.16))], [0.095, 0.125, 0.056], segs=9)
    finish_mesh("Wolf_Tail_Mesh", bm_t, fur, parent=tail)

    head = make_empty("Anim_Head", body, (0, -0.48, 0.12))
    bm_hf, bm_he, bm_hd = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_hf, (0, -0.12, 0.06), (0.20, 0.24, 0.18), subdiv=2)
    add_tube(bm_hf, [Vector((0, -0.24, 0.02)), Vector((0, -0.48, -0.01))], [0.095, 0.055], segs=8)
    add_ellipsoid(bm_hd, (0, -0.50, 0.0), (0.042, 0.032, 0.030), subdiv=1)
    for s in (-1, 1):
        add_tube(bm_hf, [Vector((s * 0.12, -0.08, 0.18)), Vector((s * 0.17, -0.07, 0.38))], [0.056, 0.018], segs=7)
        add_ellipsoid(bm_he, (s * 0.125, -0.28, 0.12), (0.028, 0.026, 0.024), subdiv=1)
        add_ellipsoid(bm_hd, (s * 0.125, -0.30, 0.12), (0.013, 0.012, 0.013), subdiv=1)
    assign_multi_mesh("Wolf_Head_Mesh", [(bm_hf, fur), (bm_he, eye), (bm_hd, dark)], parent=head)

    for nm, lx, ly in [("FL", -0.145, -0.34), ("FR", 0.145, -0.34), ("BL", -0.145, 0.34), ("BR", 0.145, 0.34)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.58))
        bm_lf, bm_ld = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_lf, (0, 0, 0), (0.096, 0.105, 0.118), subdiv=2)
        add_tube(bm_lf, [Vector((0, 0, 0)), Vector((0, 0, -0.53))], [0.080, 0.050], segs=8)
        add_ellipsoid(bm_ld, (0, -0.03, -0.53), (0.056, 0.076, 0.050), subdiv=1)
        assign_multi_mesh(f"Wolf_Leg_{nm}_Mesh", [(bm_lf, fur), (bm_ld, dark)], parent=lp)

    export_glb(os.path.join(OUT_MODELS, "animal_wolf.glb"))


def build_bear():
    clear()
    fur = make_mat("Bear_Fur", (0.28, 0.17, 0.10), roughness=0.76, sheen=0.25)
    snout = make_mat("Bear_Snout", (0.58, 0.42, 0.28), roughness=0.66)
    dark = make_mat("Bear_Dark", (0.06, 0.05, 0.04), roughness=0.28)

    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0.04, 0.94))
    bm_f = bmesh.new()
    add_ellipsoid(bm_f, (0, 0, 0), (0.56, 0.86, 0.52), subdiv=2)
    add_ellipsoid(bm_f, (0, -0.40, 0.24), (0.50, 0.44, 0.38), subdiv=2)
    finish_mesh("Bear_Body_Mesh", bm_f, fur, parent=body)

    tail = make_empty("Anim_Tail", body, (0, 0.80, 0.0))
    bm_t = bmesh.new()
    add_ellipsoid(bm_t, (0, 0.06, 0.0), (0.14, 0.14, 0.12), subdiv=1)
    finish_mesh("Bear_Tail_Mesh", bm_t, fur, parent=tail)

    head = make_empty("Anim_Head", body, (0, -0.74, 0.20))
    bm_hf, bm_hs, bm_hd = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_hf, (0, -0.18, 0.02), (0.34, 0.36, 0.30), subdiv=2)
    add_ellipsoid(bm_hs, (0, -0.44, -0.08), (0.18, 0.22, 0.15), subdiv=2)
    add_ellipsoid(bm_hd, (0, -0.62, -0.04), (0.075, 0.052, 0.052), subdiv=1)
    for s in (-1, 1):
        add_ellipsoid(bm_hf, (s * 0.28, -0.08, 0.28), (0.095, 0.075, 0.095), subdiv=2)
        add_ellipsoid(bm_hd, (s * 0.19, -0.44, 0.08), (0.036, 0.032, 0.036), subdiv=1)
    assign_multi_mesh("Bear_Head_Mesh", [(bm_hf, fur), (bm_hs, snout), (bm_hd, dark)], parent=head)

    for nm, lx, ly in [("FL", -0.31, -0.44), ("FR", 0.31, -0.44), ("BL", -0.33, 0.46), ("BR", 0.33, 0.46)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.78))
        bm_lf, bm_ld = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_lf, (0, 0, 0.02), (0.225, 0.235, 0.255), subdiv=2)
        add_tube(bm_lf, [Vector((0, 0, 0.02)), Vector((0, 0, -0.66))], [0.195, 0.145], segs=10)
        add_ellipsoid(bm_ld, (0, -0.08, -0.70), (0.155, 0.185, 0.08), subdiv=2)
        assign_multi_mesh(f"Bear_Leg_{nm}_Mesh", [(bm_lf, fur), (bm_ld, dark)], parent=lp)

    export_glb(os.path.join(OUT_MODELS, "animal_bear.glb"))


def build_sheep():
    clear()
    wool = make_mat("Sheep_Wool", (0.95, 0.93, 0.88), roughness=0.90, sheen=0.45)
    face = make_mat("Sheep_Face", (0.20, 0.19, 0.20), roughness=0.66)
    white = make_mat("Sheep_White", (0.98, 0.98, 0.99), roughness=0.18)

    root = make_empty("Animal_Root")
    body = make_empty("Anim_Body", root, (0, 0, 0.62))
    bm_w = bmesh.new()
    for x, y, z, r in [
        (0, 0.0, 0.0, 0.34), (0, -0.22, 0.02, 0.28), (0, 0.22, 0.0, 0.30),
        (-0.20, 0.0, -0.02, 0.24), (0.20, 0.0, -0.02, 0.24), (0, 0.0, 0.14, 0.26),
    ]:
        add_ellipsoid(bm_w, (x, y, z), (r, r * 1.08, r * 0.94), subdiv=2)
    finish_mesh("Sheep_Body_Mesh", bm_w, wool, parent=body)

    tail = make_empty("Anim_Tail", body, (0, 0.42, -0.02))
    bm_t = bmesh.new()
    add_ellipsoid(bm_t, (0, 0.06, -0.02), (0.14, 0.15, 0.14), subdiv=1)
    finish_mesh("Sheep_Tail_Mesh", bm_t, wool, parent=tail)

    head = make_empty("Anim_Head", body, (0, -0.40, 0.12))
    bm_hf, bm_hw, bm_he = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(bm_hw, (0, -0.02, 0.12), (0.16, 0.15, 0.12), subdiv=1)
    add_ellipsoid(bm_hf, (0, -0.14, -0.01), (0.155, 0.22, 0.155), rot=(0.25, 0, 0), subdiv=2)
    for s in (-1, 1):
        add_ellipsoid(bm_hf, (s * 0.18, -0.06, 0.02), (0.095, 0.045, 0.042), rot=(0, s * -0.45, 0), subdiv=1)
        add_ellipsoid(bm_he, (s * 0.088, -0.295, 0.035), (0.024, 0.018, 0.024), subdiv=1)
    assign_multi_mesh("Sheep_Head_Mesh", [(bm_hf, face), (bm_hw, wool), (bm_he, white)], parent=head)

    for nm, lx, ly in [("FL", -0.14, -0.20), ("FR", 0.14, -0.20), ("BL", -0.14, 0.20), ("BR", 0.14, 0.20)]:
        lp = make_empty(f"Anim_Leg_{nm}", root, (lx, ly, 0.46))
        bm_lf = bmesh.new()
        add_ellipsoid(bm_lf, (0, 0, 0), (0.068, 0.072, 0.080), subdiv=1)
        add_tube(bm_lf, [Vector((0, 0, 0)), Vector((0, 0, -0.46))], [0.056, 0.046], segs=8)
        finish_mesh(f"Sheep_Leg_{nm}_Mesh", bm_lf, face, parent=lp)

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
            if o.parent is None:
                o.location.x += xpos
    setup_preview_scene((0.2, -16.2, 2.5), (math.radians(84), 0, 0), (1120, 420))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v10_animals_preview.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_mii_avatar()
    build_deer()
    build_fox()
    build_wolf()
    build_bear()
    build_sheep()
    render_animals_lineup()
    print("=== V10 PRECISION BLENDER ASSETS COMPLETE ===")
