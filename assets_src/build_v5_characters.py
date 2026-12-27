import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/home/antigravity/le_voyage_douta/public/models"
TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(505)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.72, metallic=0.0, emissive=None, subsurf=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive:
        bsdf.inputs["Emission Color"].default_value = (*emissive[0], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive[1]
    return mat


def make_fur_mat(name, col_dark, col_mid, col_tip):
    """Rich layered procedural fur material baked to subtle vertex/shader variation via Blender noise."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 18.0
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.65
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (*col_dark, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.58)
    e_mid.color = (*col_mid, 1.0)
    ramp.color_ramp.elements[-1].position = 0.85
    ramp.color_ramp.elements[-1].color = (*col_tip, 1.0)
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    # For reliable glTF export (no procedural ramp drop!), set rich mid-chestnut directly as Base Color + subtle roughness
    bsdf.inputs["Base Color"].default_value = (*col_mid, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.86
    return mat


def add_tuft(bm, base_pos, direction, length, radius, curve_down=0.0):
    """Adds a sculpted tapering curved fur tuft cone directly into a bmesh for shaggy Pixar silhouette."""
    d = direction.normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    t1 = d.cross(up).normalized()
    t2 = d.cross(t1).normalized()
    segs = 6
    rings = 3
    ring_verts = []
    for r_i in range(rings):
        t = r_i / rings
        cur_r = radius * (1.0 - t * 0.68)
        center = base_pos + d * (length * t) + Vector((0, 0, -curve_down * (t * t)))
        vs = []
        for s in range(segs):
            a = (s / segs) * math.tau
            p = center + (t1 * math.cos(a) + t2 * math.sin(a)) * cur_r
            vs.append(bm.verts.new(p))
        ring_verts.append(vs)
    tip = bm.verts.new(base_pos + d * length + Vector((0, 0, -curve_down)))
    for r_i in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ring_verts[r_i][s], ring_verts[r_i][sn], ring_verts[r_i + 1][sn], ring_verts[r_i + 1][s]))
            f.smooth = True
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((ring_verts[-1][s], ring_verts[-1][sn], tip))
        f.smooth = True


def add_mesh_obj(name, bm, mat, parent=None, location=(0, 0, 0)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new(name, m)
    o.location = location
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    if parent:
        o.parent = parent
    return o


def add_ellipsoid(name, center, scale, mat, parent=None, subdiv=3, rot=(0, 0, 0), smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    r = Euler(rot)
    for v in bm.verts:
        p = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
        p.rotate(r)
        v.co = p + Vector(center)
    for f in bm.faces:
        f.smooth = smooth
    return add_mesh_obj(name, bm, mat, parent=parent)


def add_capsule_limb(bm, p0, p1, r0, r1, segs=10, rings=4):
    """Smooth tapered limb tube between p0 and p1 in bmesh."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = (v1 - v0)
    ln = axis.length
    if ln < 1e-4:
        return
    d = axis.normalized()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    t1 = d.cross(ref).normalized()
    t2 = d.cross(t1).normalized()
    ring_vs = []
    for i in range(rings + 1):
        t = i / rings
        r = r0 + (r1 - r0) * t
        c = v0.lerp(v1, t)
        vs = []
        for s in range(segs):
            a = (s / segs) * math.tau
            vs.append(bm.verts.new(c + (t1 * math.cos(a) + t2 * math.sin(a)) * r))
        ring_vs.append(vs)
    for i in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ring_vs[i][s], ring_vs[i][sn], ring_vs[i + 1][sn], ring_vs[i + 1][s]))
            f.smooth = True
    f_bot = bm.faces.new(list(reversed(ring_vs[0])))
    f_bot.smooth = True
    f_top = bm.faces.new(ring_vs[-1])
    f_top.smooth = True


def export_all_scene(filename):
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = bpy.context.scene.objects[0]
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"[V5 CHAR] {filename}: {tris} tris, {os.path.getsize(path)/1024:.0f} KB")


def build_hero_outa(render_preview=True):
    """
    Faithfully models OUTA from the reference turnaround sheet:
    - Compact pear-shaped shaggy chestnut-brown fur body covered in spiky layered locks & tall swept crown hair tuft
    - Bare peach-tan face frame, huge bulbous rosy coral nose, big closely-set white oval eyes + shaggy brows + dark irises + white catchlights
    - Wide joyful toothy grin showing rounded white upper teeth & pink tongue
    - Articulated bare arms (Outa_Arm_L, Outa_Arm_R) with 5-fingered stylized hands
    - Articulated bare legs (Outa_Leg_L, Outa_Leg_R) with oversized chunky bare feet + 5 toes + crisscrossed dark leather strap sandals!
    Local forward = -Y in Blender -> +Z in Three.js! (Wait: let's build face facing -Y in Blender so Three.js +Z matches player.yaw!)
    Wait: Blender (x, y, z) -> glTF (+x, +z, -y). So Blender -Y becomes glTF +Z (FORWARD in playerController.ts)!
    """
    clear()
    # Exact faithful warm colors matching reference sheet swatches!
    fur_m = make_mat("Outa_Fur", (0.20, 0.095, 0.042), roughness=0.86)
    fur_hi = make_mat("Outa_Fur_Highlight", (0.31, 0.145, 0.062), roughness=0.82)
    fur_dk = make_mat("Outa_Fur_Dark", (0.11, 0.048, 0.022), roughness=0.90)
    skin_m = make_mat("Outa_Skin", (0.72, 0.44, 0.31), roughness=0.56)
    nose_m = make_mat("Outa_Nose", (0.64, 0.24, 0.19), roughness=0.38)
    eye_w = make_mat("Outa_EyeWhite", (0.98, 0.97, 0.94), roughness=0.14)
    iris_m = make_mat("Outa_Iris", (0.22, 0.11, 0.05), roughness=0.18)
    pupil_m = make_mat("Outa_Pupil", (0.03, 0.02, 0.02), roughness=0.12)
    catch_m = make_mat("Outa_Catchlight", (1.0, 1.0, 1.0), roughness=0.05, emissive=((1, 1, 1), 0.9))
    mouth_in = make_mat("Outa_MouthIn", (0.26, 0.05, 0.05), roughness=0.85)
    tongue_m = make_mat("Outa_Tongue", (0.80, 0.30, 0.30), roughness=0.52)
    teeth_m = make_mat("Outa_Teeth", (0.96, 0.94, 0.86), roughness=0.20)
    leather_m = make_mat("Outa_Leather", (0.18, 0.10, 0.06), roughness=0.68)

    root = bpy.data.objects.new("Outa_Root", None)
    bpy.context.collection.objects.link(root)

    torso_piv = bpy.data.objects.new("Outa_Torso", None)
    torso_piv.location = (0, 0, 0)
    torso_piv.parent = root
    bpy.context.collection.objects.link(torso_piv)

    # 1. Core furry pear-shaped body & head silhouette
    bm_body = bmesh.new()
    bm_hi = bmesh.new()
    bmesh.ops.create_icosphere(bm_body, subdivisions=3, radius=1.0)
    for v in bm_body.verts:
        t = (v.co.z + 1.0) * 0.5
        w = 0.42 * (1.08 - 0.16 * math.sin(t * math.pi * 0.85) - 0.26 * (t * t))
        d = 0.33 * (1.0 - 0.16 * (t * t))
        v.co = Vector((v.co.x * w, v.co.y * d, 0.52 + t * 1.12))
    for f in bm_body.faces:
        f.smooth = True

    # Dense, sleeker, finer organic shaggy fur locks (2x denser, thinner -> true fur feel!)
    for ring in range(10):
        z = 0.57 + ring * 0.112
        t = (z - 0.52) / 1.12
        rx = 0.42 * (1.08 - 0.16 * math.sin(t * math.pi * 0.85) - 0.26 * (t * t))
        ry = 0.33 * (1.0 - 0.16 * (t * t))
        n = 24 if ring < 7 else 18
        for i in range(n):
            a = (i / n) * math.tau + (ring % 2) * (math.pi / n) + random.uniform(-0.08, 0.08)
            cx = math.cos(a) * rx * 0.90
            cy = math.sin(a) * ry * 0.90
            # Wide clean opening around face (eyes, thick brows, rosy nose & joyful grin!)
            if cy < -0.06 and abs(cx) < 0.265 and 0.99 < z < 1.54:
                continue
            out_dir = Vector((math.cos(a) * 0.65, math.sin(a) * 0.65, -0.88 + (0.35 if ring >= 9 else 0.0)))
            length = random.uniform(0.16, 0.26) if ring > 0 else random.uniform(0.19, 0.29)
            rad = random.uniform(0.032, 0.052)
            target_bm = bm_hi if (i + ring) % 3 == 0 else bm_body
            add_tuft(target_bm, Vector((cx, cy, z)), out_dir, length, rad, curve_down=0.045)

    # Shaggy hem fringe hanging around hips
    for i in range(24):
        a = (i / 24) * math.tau
        target_bm = bm_hi if i % 3 == 0 else bm_body
        add_tuft(
            target_bm,
            Vector((math.cos(a) * 0.33, math.sin(a) * 0.25, 0.57)),
            Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, -0.98)),
            random.uniform(0.15, 0.26), random.uniform(0.034, 0.052), curve_down=0.02,
        )

    # Sleek swept-up iconic HAIR CROWN clearing the brows completely!
    crown_specs = [
        (Vector((0.0, 0.0, 1.58)), Vector((0.20, 0.06, 1.0)), 0.39, 0.064),
        (Vector((-0.07, -0.01, 1.57)), Vector((-0.24, 0.02, 0.97)), 0.36, 0.058),
        (Vector((0.09, -0.02, 1.56)), Vector((0.48, 0.08, 0.87)), 0.34, 0.054),
        (Vector((-0.14, 0.02, 1.55)), Vector((-0.58, 0.14, 0.79)), 0.31, 0.050),
        (Vector((0.15, 0.06, 1.54)), Vector((0.55, 0.35, 0.76)), 0.32, 0.052),
        (Vector((0.0, 0.09, 1.56)), Vector((0.08, 0.42, 0.90)), 0.34, 0.056),
        (Vector((-0.11, 0.10, 1.55)), Vector((-0.38, 0.40, 0.84)), 0.30, 0.048),
        (Vector((0.05, -0.06, 1.58)), Vector((0.36, -0.35, 0.88)), 0.24, 0.044),
        (Vector((-0.07, -0.06, 1.58)), Vector((-0.38, -0.36, 0.87)), 0.23, 0.044),
        (Vector((0.0, 0.02, 1.61)), Vector((0.05, 0.14, 0.99)), 0.41, 0.052),
        (Vector((0.18, -0.04, 1.52)), Vector((0.68, -0.18, 0.72)), 0.24, 0.042),
        (Vector((-0.18, -0.04, 1.52)), Vector((-0.68, -0.18, 0.72)), 0.24, 0.042),
    ]
    for idx, (bp, dr, ln, rd) in enumerate(crown_specs):
        add_tuft(bm_hi if idx % 2 == 0 else bm_body, bp, dr, ln, rd, curve_down=0.04)

    add_mesh_obj("Outa_BodyFur", bm_body, fur_m, parent=torso_piv)
    add_mesh_obj("Outa_FurHighlights", bm_hi, fur_hi, parent=torso_piv)

    # 2. FACE (clean, open, joyful!)
    add_ellipsoid("Outa_FaceSkin", (0.0, -0.235, 1.19), (0.245, 0.128, 0.245), skin_m, parent=torso_piv, subdiv=3)
    add_ellipsoid("Outa_Nose", (0.0, -0.408, 1.232), (0.106, 0.092, 0.084), nose_m, parent=torso_piv, subdiv=3)

    for side in (-1, 1):
        ex = side * 0.068
        add_ellipsoid(f"Outa_Eye_{side}", (ex, -0.330, 1.372), (0.068, 0.052, 0.102), eye_w, parent=torso_piv, subdiv=3)
        add_ellipsoid(f"Outa_Iris_{side}", (ex * 0.88, -0.376, 1.358), (0.028, 0.017, 0.034), iris_m, parent=torso_piv, subdiv=2)
        add_ellipsoid(f"Outa_Pupil_{side}", (ex * 0.88, -0.388, 1.356), (0.017, 0.011, 0.021), pupil_m, parent=torso_piv, subdiv=2)
        add_ellipsoid(f"Outa_Catch_{side}", (ex * 0.88 + 0.011, -0.396, 1.372), (0.008, 0.005, 0.009), catch_m, parent=torso_piv, subdiv=1)

    bm_br = bmesh.new()
    for side in (-1, 1):
        add_capsule_limb(
            bm_br,
            Vector((side * 0.016, -0.362, 1.488)),
            Vector((side * 0.140, -0.332, 1.466)),
            0.032, 0.022, segs=8, rings=3,
        )
    add_mesh_obj("Outa_Brows", bm_br, fur_dk, parent=torso_piv)

    # Wide joyful toothy U-smile (corners lifted up!)
    add_ellipsoid("Outa_MouthIn", (0.0, -0.330, 1.080), (0.145, 0.048, 0.068), mouth_in, parent=torso_piv, subdiv=2)
    add_ellipsoid("Outa_Tongue", (0.0, -0.354, 1.044), (0.088, 0.030, 0.025), tongue_m, parent=torso_piv, subdiv=2)
    for ti in range(-3, 4):
        tx = ti * 0.034
        tz = 1.116 + 0.006 * (ti * ti * 0.25)
        add_ellipsoid(f"Outa_Tooth_{ti}", (tx, -0.368, tz), (0.019, 0.014, 0.019), teeth_m, parent=torso_piv, subdiv=1)

    # 3. Seamless Articulated ARMS with smooth rounded elbow & wrist spheres!
    for side, name in ((-1, "Outa_Arm_L"), (1, "Outa_Arm_R")):
        piv = bpy.data.objects.new(name, None)
        piv.location = (side * 0.35, 0.0, 1.12)
        piv.parent = root
        bpy.context.collection.objects.link(piv)

        bm_sf = bmesh.new()
        add_tuft(bm_sf, Vector((0, 0, 0.06)), Vector((side * 0.65, 0, -0.75)), 0.17, 0.072, curve_down=0.02)
        add_tuft(bm_sf, Vector((0, -0.04, 0.05)), Vector((side * 0.62, -0.25, -0.78)), 0.16, 0.060, curve_down=0.02)
        add_mesh_obj(f"{name}_Fur", bm_sf, fur_m, parent=piv)

        bm_a = bmesh.new()
        p_sh = Vector((0, 0, 0))
        p_el = Vector((side * 0.16, 0.02, -0.22))
        p_wr = Vector((side * 0.20, -0.07, -0.44))
        add_capsule_limb(bm_a, p_sh, p_el, 0.070, 0.055, segs=12, rings=4)
        add_capsule_limb(bm_a, p_el, p_wr, 0.055, 0.048, segs=12, rings=4)
        # Smooth spherical joints hiding elbow/wrist seams!
        for jc, jr in ((p_el, 0.056), (p_wr, 0.048)):
            tmp = bmesh.new(); bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=jr)
            for v in tmp.verts: v.co += jc
            vmap = {v.index: bm_a.verts.new(v.co) for v in tmp.verts}
            for f in tmp.faces: nf = bm_a.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
            tmp.free()

        palm_c = p_wr + Vector((side * 0.01, -0.02, -0.072))
        tmp = bmesh.new(); bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            v.co = palm_c + Vector((v.co.x * 0.066, v.co.y * 0.056, v.co.z * 0.078))
        vmap = {v.index: bm_a.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces: nf = bm_a.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
        tmp.free()
        for fi in range(4):
            fy = -0.036 + fi * 0.024
            fb = palm_c + Vector((side * 0.018, fy, -0.052))
            ft = fb + Vector((-side * 0.024, fy * 0.35, -0.082))
            add_capsule_limb(bm_a, fb, ft, 0.017, 0.013, segs=7, rings=2)
        tb = palm_c + Vector((-side * 0.042, -0.034, -0.012))
        tt = tb + Vector((-side * 0.036, -0.022, -0.062))
        add_capsule_limb(bm_a, tb, tt, 0.019, 0.014, segs=7, rings=2)
        add_mesh_obj(f"{name}_Mesh", bm_a, skin_m, parent=piv)

    # 4. Articulated LEGS with chunky bare feet & ROUNDED sculpted leather strap sandals!
    for side, name in ((-1, "Outa_Leg_L"), (1, "Outa_Leg_R")):
        piv = bpy.data.objects.new(name, None)
        piv.location = (side * 0.165, 0.0, 0.50)
        piv.parent = root
        bpy.context.collection.objects.link(piv)

        bm_l = bmesh.new()
        add_capsule_limb(bm_l, Vector((0, 0, 0.02)), Vector((0, 0.0, -0.37)), 0.076, 0.062, segs=12, rings=4)
        tmp = bmesh.new(); bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            z_cl = max(-0.072, v.co.z * 0.086)
            v.co = Vector((v.co.x * 0.118, -0.105 + v.co.y * 0.195, -0.415 + z_cl))
        vmap = {v.index: bm_l.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces: nf = bm_l.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
        tmp.free()
        for ti in range(5):
            tx = side * (0.075 - ti * 0.036)
            tr = 0.035 if ti == 0 else 0.025
            tb = Vector((tx, -0.242, -0.445))
            tt = Vector((tx, -0.308 if ti == 0 else -0.292, -0.455))
            add_capsule_limb(bm_l, tb, tt, tr, tr * 0.85, segs=7, rings=2)
        add_mesh_obj(f"{name}_Skin", bm_l, skin_m, parent=piv)

        # Rounded sculpted leather sole conforming tightly under foot!
        bm_s = bmesh.new()
        tmp = bmesh.new(); bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=14, radius1=1.0, radius2=1.0, depth=1.0)
        for v in tmp.verts:
            v.co = Vector((v.co.x * 0.125, -0.115 + v.co.y * 0.215, -0.486 + v.co.z * 0.024))
        vmap = {v.index: bm_s.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces: nf = bm_s.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
        tmp.free()
        for rz, rr in [(-0.34, 0.075), (-0.27, 0.077), (-0.20, 0.079)]:
            for k in range(10):
                a0 = (k / 10) * math.tau; a1 = ((k + 1) / 10) * math.tau
                add_capsule_limb(bm_s, Vector((math.cos(a0) * rr, math.sin(a0) * rr, rz)),
                                 Vector((math.cos(a1) * rr, math.sin(a1) * rr, rz + 0.010)), 0.016, 0.016, segs=5, rings=1)
        add_capsule_limb(bm_s, Vector((-0.11, -0.17, -0.468)), Vector((0.11, -0.17, -0.468)), 0.018, 0.018, segs=6, rings=2)
        add_capsule_limb(bm_s, Vector((0, -0.17, -0.37)), Vector((0, 0.04, -0.33)), 0.015, 0.015, segs=5, rings=1)
        add_capsule_limb(bm_s, Vector((side * 0.02, 0.08, -0.25)), Vector((side * 0.085, 0.14, -0.35)), 0.011, 0.007, segs=5, rings=1)
        add_mesh_obj(f"{name}_Sandals", bm_s, leather_m, parent=piv)

    export_all_scene("hero_outa.glb")

    if render_preview:
        bpy.ops.object.light_add(type="SUN", location=(3, -5, 5))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(52), 0, math.radians(-22))
        bpy.ops.object.light_add(type="AREA", location=(-3.5, -2.5, 2.5))
        fill = bpy.context.active_object
        fill.data.energy = 110; fill.data.size = 3.0
        bpy.ops.object.light_add(type="AREA", location=(0, 3.8, 3.0))
        rim = bpy.context.active_object
        rim.data.energy = 95; rim.data.size = 2.5

        world = bpy.context.scene.world or bpy.data.worlds.new("W")
        bpy.context.scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Color"].default_value = (0.88, 0.90, 0.92, 1.0)
            bg.inputs["Strength"].default_value = 0.55

        bpy.ops.object.camera_add()
        cam = bpy.context.active_object
        bpy.context.scene.camera = cam
        sc = bpy.context.scene
        sc.render.engine = "BLENDER_EEVEE"
        sc.render.resolution_x = 512
        sc.render.resolution_y = 640
        sc.render.image_settings.file_format = "PNG"

        for fname, loc, rot in [
            ("outa_hero_front.png", (0.0, -3.55, 1.08), (math.radians(86), 0, 0)),
            ("outa_hero_3q.png", (2.15, -2.85, 1.15), (math.radians(84), 0, math.radians(37))),
        ]:
            cam.location = loc; cam.rotation_euler = rot
            sc.render.filepath = os.path.join(VERIFY_DIR, fname)
            bpy.ops.render.render(write_still=True)
            print(f"[Preview] Rendered {fname}")


def _tool_mats():
    return (
        make_mat("Tool_Wood", (0.42, 0.27, 0.16), roughness=0.80),
        make_mat("Tool_Flint", (0.48, 0.52, 0.56), roughness=0.52, metallic=0.12),
        make_mat("Tool_Rope", (0.68, 0.53, 0.34), roughness=0.88),
        make_mat("Tool_Stone", (0.38, 0.42, 0.46), roughness=0.62, metallic=0.22),
    )


def build_tools():
    """Exports 5 detailed held Blender tools (materials recreated per clear()!)."""
    # 1. tool_stick.glb
    clear()
    wood_m, _, _, _ = _tool_mats()
    bm = bmesh.new()
    add_capsule_limb(bm, Vector((0, 0, -0.35)), Vector((0.02, 0.02, 0.65)), 0.032, 0.068, segs=8, rings=5)
    add_mesh_obj("Stick", bm, wood_m)
    export_all_scene("tool_stick.glb")

    # 2. tool_spear.glb (Iconic flint spear straight from Outa's reference sheet!)
    clear()
    wood_m, flint_m, rope_m, _ = _tool_mats()
    bm_w = bmesh.new()
    add_capsule_limb(bm_w, Vector((0, 0, -0.58)), Vector((0.02, -0.01, 0.0)), 0.028, 0.035, segs=8, rings=3)
    add_capsule_limb(bm_w, Vector((0.02, -0.01, 0.0)), Vector((0.0, 0.02, 0.72)), 0.035, 0.030, segs=8, rings=3)
    add_mesh_obj("Spear_Shaft", bm_w, wood_m)
    bm_f = bmesh.new()
    bmesh.ops.create_cone(bm_f, cap_ends=True, cap_tris=True, segments=6, radius1=0.11, radius2=0.008, depth=0.44)
    for v in bm_f.verts:
        v.co = Vector((v.co.x * 1.15, v.co.y * 0.42, v.co.z + 0.96))
    for f in bm_f.faces: f.smooth = False
    add_mesh_obj("Spear_Flint", bm_f, flint_m)
    bm_r = bmesh.new()
    for lz in (0.68, 0.72, 0.76, 0.80):
        for k in range(8):
            a0 = (k / 8) * math.tau; a1 = ((k + 1) / 8) * math.tau
            add_capsule_limb(bm_r, Vector((math.cos(a0) * 0.048, math.sin(a0) * 0.048, lz)),
                             Vector((math.cos(a1) * 0.048, math.sin(a1) * 0.048, lz + 0.01)), 0.012, 0.012, segs=4, rings=1)
    add_capsule_limb(bm_r, Vector((-0.05, 0, 0.72)), Vector((-0.14, -0.04, 0.56)), 0.009, 0.006, segs=4, rings=1)
    add_capsule_limb(bm_r, Vector((-0.04, 0.02, 0.74)), Vector((-0.11, 0.06, 0.60)), 0.008, 0.006, segs=4, rings=1)
    add_mesh_obj("Spear_Rope", bm_r, rope_m)
    export_all_scene("tool_spear.glb")

    # 3. tool_axe.glb
    clear()
    wood_m, _, rope_m, iron_m = _tool_mats()
    bm_w = bmesh.new()
    add_capsule_limb(bm_w, Vector((0, 0, -0.35)), Vector((0, 0, 0.58)), 0.028, 0.032, segs=7, rings=4)
    add_mesh_obj("Axe_Shaft", bm_w, wood_m)
    bm_h = bmesh.new()
    bmesh.ops.create_cube(bm_h, size=1.0)
    for v in bm_h.verts:
        blade = 1.65 if v.co.y < 0 else 0.75
        v.co = Vector((v.co.x * 0.08 * (0.45 if v.co.y < 0 else 1.0), v.co.y * 0.28, 0.50 + v.co.z * 0.16 * blade))
    add_mesh_obj("Axe_Head", bm_h, iron_m)
    bm_r = bmesh.new()
    for lz in (0.46, 0.52):
        for k in range(8):
            a0 = (k / 8) * math.tau; a1 = ((k + 1) / 8) * math.tau
            add_capsule_limb(bm_r, Vector((math.cos(a0) * 0.048, math.sin(a0) * 0.048, lz)),
                             Vector((math.cos(a1) * 0.048, math.sin(a1) * 0.048, lz)), 0.012, 0.012, segs=4, rings=1)
    add_mesh_obj("Axe_Rope", bm_r, rope_m)
    export_all_scene("tool_axe.glb")

    # 4. tool_pickaxe.glb
    clear()
    wood_m, flint_m, _, _ = _tool_mats()
    bm_w = bmesh.new()
    add_capsule_limb(bm_w, Vector((0, 0, -0.35)), Vector((0, 0, 0.58)), 0.028, 0.032, segs=7, rings=4)
    add_mesh_obj("Pick_Shaft", bm_w, wood_m)
    bm_p = bmesh.new()
    add_capsule_limb(bm_p, Vector((0, 0, 0.52)), Vector((0, -0.28, 0.42)), 0.048, 0.012, segs=6, rings=3)
    add_capsule_limb(bm_p, Vector((0, 0, 0.52)), Vector((0, 0.28, 0.42)), 0.048, 0.012, segs=6, rings=3)
    add_mesh_obj("Pick_Head", bm_p, flint_m)
    export_all_scene("tool_pickaxe.glb")

    # 5. tool_rod.glb
    clear()
    wood_m, _, rope_m, _ = _tool_mats()
    bm_w = bmesh.new()
    add_capsule_limb(bm_w, Vector((0, 0, -0.25)), Vector((0, -0.18, 0.65)), 0.026, 0.018, segs=7, rings=3)
    add_capsule_limb(bm_w, Vector((0, -0.18, 0.65)), Vector((0, -0.58, 1.38)), 0.018, 0.008, segs=6, rings=3)
    add_mesh_obj("Rod_Pole", bm_w, wood_m)
    bm_l = bmesh.new()
    add_capsule_limb(bm_l, Vector((0, -0.58, 1.38)), Vector((0, -0.58, 0.55)), 0.004, 0.004, segs=4, rings=1)
    add_mesh_obj("Rod_Line", bm_l, rope_m)
    export_all_scene("tool_rod.glb")


def build_villager_unit():
    """Cute compact prehistoric tribe villager (tinted cleanly by role/tribe banner in Three.js!)."""
    clear()
    fur_m = make_mat("Villager_Fur", (0.36, 0.22, 0.13), roughness=0.84)
    skin_m = make_mat("Villager_Skin", (0.85, 0.66, 0.53), roughness=0.60)
    band_m = make_mat("Tribe_Banner", (0.25, 0.72, 0.55), roughness=0.55)
    eye_m = make_mat("Villager_Eye", (0.08, 0.06, 0.05), roughness=0.2)
    nose_m = make_mat("Villager_Nose", (0.78, 0.42, 0.36), roughness=0.45)

    root = bpy.data.objects.new("Villager_Root", None)
    bpy.context.collection.objects.link(root)
    add_ellipsoid("Body", (0, 0, 0.85), (0.34, 0.29, 0.48), fur_m, parent=root, subdiv=2)
    add_ellipsoid("TunicBand", (0, 0, 0.90), (0.36, 0.31, 0.14), band_m, parent=root, subdiv=2)
    add_ellipsoid("Head", (0, -0.02, 1.42), (0.24, 0.22, 0.24), skin_m, parent=root, subdiv=2)
    add_ellipsoid("HairCap", (0, 0.04, 1.54), (0.27, 0.25, 0.16), fur_m, parent=root, subdiv=2)
    add_ellipsoid("Headband", (0, 0.0, 1.52), (0.265, 0.255, 0.055), band_m, parent=root, subdiv=2)
    add_ellipsoid("Nose", (0, -0.26, 1.40), (0.065, 0.055, 0.055), nose_m, parent=root, subdiv=2)
    for sx in (-0.08, 0.08):
        add_ellipsoid(f"Eye_{sx}", (sx, -0.22, 1.46), (0.03, 0.02, 0.038), eye_m, parent=root, subdiv=1)
        add_ellipsoid(f"Leg_{sx}", (sx * 1.4, -0.02, 0.24), (0.07, 0.10, 0.24), skin_m, parent=root, subdiv=1)
    export_all_scene("villager_unit.glb")


def build_tribe_totem():
    """Tall Tribal HQ Totem with carved stone base, timber pillar, skull/crystal crest & fluttering colored banner."""
    clear()
    stone_m = make_mat("Totem_Stone", (0.44, 0.46, 0.44), roughness=0.86)
    wood_m = make_mat("Totem_Wood", (0.42, 0.26, 0.14), roughness=0.78)
    ban_m = make_mat("Tribe_Banner", (0.85, 0.22, 0.24), roughness=0.55)
    glow_m = make_mat("Tribe_Glow", (1.0, 0.65, 0.20), roughness=0.2, emissive=((1.0, 0.48, 0.14), 1.6))

    bm_s = bmesh.new()
    bmesh.ops.create_cone(bm_s, cap_ends=True, segments=8, radius1=1.45, radius2=1.05, depth=0.95)
    for v in bm_s.verts: v.co.z += 0.35
    add_mesh_obj("Totem_Base", bm_s, stone_m)

    bm_w = bmesh.new()
    add_capsule_limb(bm_w, Vector((0, 0, 0.6)), Vector((0, 0, 4.9)), 0.42, 0.32, segs=8, rings=4)
    add_capsule_limb(bm_w, Vector((-1.35, 0, 3.6)), Vector((1.35, 0, 3.6)), 0.14, 0.14, segs=6, rings=2)
    add_mesh_obj("Totem_Pillar", bm_w, wood_m)

    bm_b = bmesh.new()
    for sx in (-1.05, 1.05):
        bmesh.ops.create_cube(bm_b, size=1.0, matrix=Matrix.Translation((sx, 0, 2.55)) @ Matrix.Diagonal((0.68, 0.08, 1.85, 1)))
    add_mesh_obj("Totem_Banner", bm_b, ban_m)

    add_ellipsoid("Totem_Orb", (0, 0, 5.25), (0.48, 0.48, 0.48), glow_m, subdiv=2)
    export_all_scene("tribe_totem.glb")


def build_animals():
    # 1. Forest Rabbit (animal_rabbit.glb)
    clear()
    fur_m = make_mat("Rabbit_Fur", (0.76, 0.70, 0.62), roughness=0.88)
    pink_m = make_mat("Rabbit_Ear", (0.88, 0.64, 0.62), roughness=0.72)
    eye_m = make_mat("Rabbit_Eye", (0.06, 0.05, 0.04), roughness=0.18)
    tail_m = make_mat("Rabbit_Tail", (0.96, 0.95, 0.92), roughness=0.92)
    add_ellipsoid("Body", (0, 0.04, 0.24), (0.18, 0.26, 0.17), fur_m, subdiv=2)
    add_ellipsoid("Head", (0, -0.22, 0.36), (0.14, 0.16, 0.13), fur_m, subdiv=2)
    add_ellipsoid("Tail", (0, 0.30, 0.24), (0.085, 0.085, 0.085), tail_m, subdiv=1)
    for sx in (-0.065, 0.065):
        add_ellipsoid(f"Ear_{sx}", (sx, -0.18, 0.56), (0.042, 0.025, 0.14), fur_m, rot=(0.22, sx * 1.4, 0), subdiv=1)
        add_ellipsoid(f"EarIn_{sx}", (sx, -0.20, 0.55), (0.022, 0.015, 0.10), pink_m, rot=(0.22, sx * 1.4, 0), subdiv=1)
        add_ellipsoid(f"Eye_{sx}", (sx * 1.45, -0.32, 0.39), (0.02, 0.02, 0.02), eye_m, subdiv=1)
        add_ellipsoid(f"Foot_{sx}", (sx * 1.5, -0.06, 0.07), (0.06, 0.12, 0.06), fur_m, subdiv=1)
    export_all_scene("animal_rabbit.glb")

    # 2. Wild Boar (animal_boar.glb)
    clear()
    boar_m = make_mat("Boar_Fur", (0.31, 0.21, 0.15), roughness=0.88)
    snout_m = make_mat("Boar_Snout", (0.58, 0.38, 0.32), roughness=0.68)
    tusk_m = make_mat("Boar_Tusk", (0.94, 0.90, 0.80), roughness=0.30)
    eye_m = make_mat("Boar_Eye", (0.06, 0.05, 0.04), roughness=0.2)
    add_ellipsoid("Body", (0, 0.04, 0.50), (0.38, 0.58, 0.34), boar_m, subdiv=2)
    add_ellipsoid("Head", (0, -0.52, 0.48), (0.26, 0.30, 0.24), boar_m, subdiv=2)
    add_ellipsoid("Snout", (0, -0.80, 0.42), (0.14, 0.10, 0.11), snout_m, subdiv=2)
    for sx in (-1, 1):
        add_ellipsoid(f"Tusk_{sx}", (sx * 0.14, -0.78, 0.46), (0.032, 0.04, 0.12), tusk_m, rot=(-0.45, sx * 0.5, 0), subdiv=1)
        add_ellipsoid(f"Eye_{sx}", (sx * 0.19, -0.66, 0.56), (0.025, 0.025, 0.025), eye_m, subdiv=1)
        for sy in (-0.28, 0.34):
            add_ellipsoid(f"Leg_{sx}_{sy}", (sx * 0.24, sy, 0.18), (0.085, 0.085, 0.20), boar_m, subdiv=1)
    export_all_scene("animal_boar.glb")


def main():
    build_hero_outa(render_preview=True)
    build_tools()
    build_villager_unit()
    build_tribe_totem()
    build_animals()
    print("=== ALL V5 CHARACTERS, TOOLS, TOTEM & ANIMALS EXPORTED ===")


if __name__ == "__main__":
    main()
