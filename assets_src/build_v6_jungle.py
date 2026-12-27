import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO = "/home/antigravity/le_voyage_douta"
TEX = os.path.join(REPO, "assets_src", "textures_v6")
OUT_GLB = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"
os.makedirs(OUT_GLB, exist_ok=True)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(name, colorspace="sRGB"):
    path = os.path.join(TEX, name)
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_pbr_mat(name, albedo=None, normal=None, rough=None, base_color=(0.5, 0.5, 0.5),
                 roughness=0.75, metallic=0.0, alpha_clip=False, emissive=None, normal_str=1.0,
                 coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat

    if albedo:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = load_img(albedo, "sRGB")
        nt.links.new(tex_n.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_clip:
            nt.links.new(tex_n.outputs["Alpha"], bsdf.inputs["Alpha"])
            m.blend_method = "CLIP"
            m.alpha_threshold = 0.42
            m.use_backface_culling = False
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)

    if rough:
        r_n = nt.nodes.new("ShaderNodeTexImage")
        r_n.image = load_img(rough, "Non-Color")
        nt.links.new(r_n.outputs["Color"], bsdf.inputs["Roughness"])

    if normal:
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = load_img(normal, "Non-Color")
        n_map = nt.nodes.new("ShaderNodeNormalMap")
        n_map.inputs["Strength"].default_value = normal_str
        nt.links.new(n_tex.outputs["Color"], n_map.inputs["Color"])
        nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive:
        col, strength = emissive
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*col, 1.0)
            bsdf.inputs["Emission Strength"].default_value = strength
    return m


def add_mesh(name, bm, mat, parent=None, uv_mode=None, uv_scale=1.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if uv_mode == "box":
        uv_l = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    uv_l.data[li].uv = (v.x * uv_scale, v.y * uv_scale)
                elif ax >= ay:
                    uv_l.data[li].uv = (v.y * uv_scale, v.z * uv_scale)
                else:
                    uv_l.data[li].uv = (v.x * uv_scale, v.z * uv_scale)
    elif uv_mode == "cyl":
        uv_l = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            us = []
            vs = []
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                u = (math.atan2(v.x, -v.y) / math.tau + 0.5) * uv_scale
                vv = v.z * uv_scale
                us.append(u); vs.append(vv)
            # Fix seam wrap
            if max(us) - min(us) > uv_scale * 0.5:
                us = [u + uv_scale if u < uv_scale * 0.5 else u for u in us]
            for idx, li in enumerate(poly.loop_indices):
                uv_l.data[li].uv = (us[idx], vs[idx])

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_tube(bm, pts, radii, segs=8, cap=True, smooth=True, uv_layer=None, v_scale=1.0):
    rings = []
    cum_v = 0.0
    prev_t = None
    ref_up = Vector((1, 0, 0))
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
            cum_v += (pts[i] - pts[i - 1]).length * v_scale
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
            cum_v += (pts[i] - pts[i - 1]).length * v_scale
        if prev_t is None:
            up = ref_up if abs(t.dot(ref_up)) < 0.85 else Vector((0, 1, 0))
            n = t.cross(up).normalized()
            b = t.cross(n).normalized()
        else:
            rot = prev_t.rotation_difference(t)
            n = (rot @ n).normalized()
            b = t.cross(n).normalized()
        prev_t = t
        r = radii[i]
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * r))
        rings.append((ring, cum_v))

    for i in range(len(rings) - 1):
        r0, v0 = rings[i]
        r1, v1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
            f.smooth = smooth
            if uv_layer is not None:
                u0 = s / segs
                u1 = (s + 1) / segs
                uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                for lp, uv in zip(f.loops, uvs):
                    lp[uv_layer].uv = uv
    if cap:
        f0 = bm.faces.new(rings[0][0][::-1]); f0.smooth = smooth
        f1 = bm.faces.new(rings[-1][0]); f1.smooth = smooth


def add_ellipsoid_bm(bm, center, radii, rot=(0, 0, 0), subdiv=2, smooth=True):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
    rmat = Euler(rot).to_matrix()
    cv = Vector(center)
    rv = Vector(radii)
    vmap = {}
    for v in tmp.verts:
        p = Vector((v.co.x * rv.x, v.co.y * rv.y, v.co.z * rv.z))
        vmap[v.index] = bm.verts.new(cv + rmat @ p)
    for f in tmp.faces:
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        nf.smooth = smooth
    tmp.free()


def add_curved_card(bm, uv_l, origin, forward, side, width, length, arch=0.15, droop=0.12, segs_u=2, segs_v=5, flip_v=False):
    grid = []
    up = side.cross(forward).normalized()
    for j in range(segs_v + 1):
        tv = j / segs_v
        row = []
        # Natural graceful curve: arch up then droop down at tip
        bend = math.sin(tv * math.pi) * arch - (tv * tv) * droop
        w_cur = width * (1.0 - 0.12 * (tv * tv))
        for i in range(segs_u + 1):
            tu = i / segs_u - 0.5
            cup = abs(tu) * 0.08 * width  # subtle V-trough for depth
            pos = origin + forward * (tv * length) + side * (tu * w_cur) + up * (bend - cup)
            row.append((bm.verts.new(pos), i / segs_u, (1.0 - tv) if flip_v else tv))
        grid.append(row)
    for j in range(segs_v):
        for i in range(segs_u):
            a, ua, va = grid[j][i]
            b, ub, vb = grid[j][i + 1]
            c, uc, vc = grid[j + 1][i + 1]
            d, ud, vd = grid[j + 1][i]
            f = bm.faces.new([a, b, c, d])
            f.smooth = True
            for lp, uv in zip(f.loops, [(ua, va), (ub, vb), (uc, vc), (ud, vd)]):
                lp[uv_l].uv = uv


def export_glb(fname):
    out = os.path.join(OUT_GLB, fname)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_apply=False,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    print(f"[GLB] {fname} ({os.path.getsize(out) // 1024} KB)")


# ============================================================
# 1. V6 HERO OUTA (Rich Layered Hand-Painted Fur Cards + Faithful Pixar Proportions!)
# ============================================================
def build_hero_outa_v6(render_preview=True):
    clear()
    rng = random.Random(42)

    fur_body_m = make_pbr_mat(
        "Outa_Fur_Body", albedo="outa_fur_body_albedo.jpg", normal="outa_fur_body_normal.jpg",
        roughness=0.80, normal_str=1.25
    )
    fur_card_m = make_pbr_mat(
        "Outa_Fur_Card", albedo="outa_fur_card_rgba.png", roughness=0.76, alpha_clip=True
    )
    skin_m = make_pbr_mat("Outa_Skin", base_color=(0.74, 0.45, 0.31), roughness=0.58)
    nose_m = make_pbr_mat("Outa_Nose", base_color=(0.72, 0.25, 0.20), roughness=0.28, coat=0.35)
    eye_w_m = make_pbr_mat("Outa_EyeWhite", base_color=(0.98, 0.97, 0.95), roughness=0.08, coat=0.85)
    iris_m = make_pbr_mat("Outa_Iris", base_color=(0.24, 0.11, 0.05), roughness=0.08)
    pupil_m = make_pbr_mat("Outa_Pupil", base_color=(0.02, 0.02, 0.02), roughness=0.05)
    brow_m = make_pbr_mat("Outa_Brow", albedo="outa_fur_body_albedo.jpg", roughness=0.82)
    mouth_m = make_pbr_mat("Outa_Mouth", base_color=(0.14, 0.03, 0.03), roughness=0.70)
    tongue_m = make_pbr_mat("Outa_Tongue", base_color=(0.78, 0.28, 0.28), roughness=0.45)
    teeth_m = make_pbr_mat("Outa_Teeth", base_color=(0.96, 0.93, 0.87), roughness=0.22)
    leather_m = make_pbr_mat("Outa_Leather", base_color=(0.18, 0.095, 0.058), roughness=0.68)

    root = bpy.data.objects.new("Outa_Root", None)
    bpy.context.collection.objects.link(root)

    torso = bpy.data.objects.new("Outa_Torso", None)
    torso.parent = root
    torso.location = (0, 0, 0.95)
    bpy.context.collection.objects.link(torso)

    # Sculpted plump ovoid inner fur body (cylindrical UV mapped with rich layered chestnut fur!)
    bm_b = bmesh.new()
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=3, radius=1.0)
    for v in tmp.verts:
        # Taper slightly toward top head crest & widen softly at chest/hips
        tz = v.co.z
        w_prof = 1.0 + 0.14 * math.sin((tz + 0.45) * 1.65) - 0.18 * max(0.0, tz)
        x = v.co.x * 0.46 * w_prof
        y = v.co.y * 0.40 * w_prof
        z = tz * 0.72 + 0.26
        # Slight organic ruffling
        ruff = 0.025 * math.sin(v.co.x * 11 + tz * 9) * math.cos(v.co.y * 10 - tz * 7)
        if v.co.y < -0.25 and tz > 0.05 and tz < 0.72:
            ruff *= 0.15  # smooth around face opening
        v.co = Vector((x + ruff, y + ruff * 0.4, z))
    vmap = {v.index: bm_b.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        nf = bm_b.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
    tmp.free()
    add_mesh("Outa_BodyFur", bm_b, fur_body_m, parent=torso, uv_mode="cyl", uv_scale=1.6)

    # 3 lush tiers of overlapping alpha-clip fur skirt cards wrapping all around Outa!
    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    # Tier 1: Bottom shaggy hem skirt hanging over upper thighs (just like target image!)
    for i in range(14):
        a = (i / 14) * math.tau + rng.uniform(-0.08, 0.08)
        r = 0.37
        ox, oy, oz = math.sin(a) * r, -math.cos(a) * r * 0.90, -0.05 + rng.uniform(-0.04, 0.04)
        out_dir = Vector((math.sin(a), -math.cos(a), 0)).normalized()
        fwd = Vector((out_dir.x * 0.34, out_dir.y * 0.34, -0.94)).normalized()
        side = Vector((math.cos(a), math.sin(a), 0)).normalized()
        add_curved_card(bm_c, uv_c, Vector((ox, oy, oz)), fwd, side, width=0.40, length=0.44, arch=0.04, droop=0.04, segs_u=2, segs_v=3, flip_v=True)

    # Tier 2: Mid-back/sides shaggy mantle (avoid covering face front!)
    for i in range(12):
        a = (i / 12) * math.tau
        if abs(a) < 0.72 or abs(a - math.tau) < 0.72:
            continue
        r = 0.43
        ox, oy, oz = math.sin(a) * r, -math.cos(a) * r * 0.88, 0.32 + rng.uniform(-0.05, 0.05)
        out_dir = Vector((math.sin(a), -math.cos(a), 0)).normalized()
        fwd = Vector((out_dir.x * 0.36, out_dir.y * 0.36, -0.93)).normalized()
        side = Vector((math.cos(a), math.sin(a), 0)).normalized()
        add_curved_card(bm_c, uv_c, Vector((ox, oy, oz)), fwd, side, width=0.44, length=0.52, arch=0.06, droop=0.05, segs_u=2, segs_v=3, flip_v=True)

    # Tier 3: Iconic wild spiky swept-up crown hair tuft fan!
    for i in range(11):
        a = (i / 11) * math.tau
        ox, oy, oz = math.sin(a) * 0.16, -math.cos(a) * 0.12 + 0.08, 0.78
        tilt = 0.55 + rng.uniform(-0.18, 0.25)
        # Bias crown tufts slightly swept upward & backward like reference!
        out_dir = Vector((math.sin(a) * tilt, -math.cos(a) * tilt * 0.6 + 0.38, 0.92)).normalized()
        side = Vector((math.cos(a), math.sin(a), 0)).normalized()
        add_curved_card(bm_c, uv_c, Vector((ox, oy, oz)), out_dir, side, width=0.36, length=0.46 + rng.uniform(0, 0.16), arch=0.05, droop=0.14, segs_u=2, segs_v=3, flip_v=True)

    add_mesh("Outa_FurCards", bm_c, fur_card_m, parent=torso)

    # Face patch cleanly recessed into upper front!
    bm_f = bmesh.new()
    add_ellipsoid_bm(bm_f, (0, -0.34, 0.42), (0.28, 0.14, 0.29), subdiv=3)
    add_mesh("Outa_FaceSkin", bm_f, skin_m, parent=torso)

    # Cheek fur beard ring tucked right around chin/smile
    bm_ck = bmesh.new()
    uv_ck = bm_ck.loops.layers.uv.new("UVMap")
    for s in (-1, 1):
        side = Vector((0.35 * s, 0.92, 0)).normalized()
        fwd = Vector((0.18 * s, -0.25, -0.95)).normalized()
        add_curved_card(bm_ck, uv_ck, Vector((s * 0.24, -0.33, 0.48)), fwd, side, width=0.32, length=0.36, arch=0.04, droop=0.03, segs_u=2, segs_v=2, flip_v=True)
    add_mesh("Outa_CheekFur", bm_ck, fur_card_m, parent=torso)

    # Big glossy white oval eyes side-by-side!
    bm_ew = bmesh.new()
    bm_ir = bmesh.new()
    bm_pu = bmesh.new()
    for sx in (-0.088, 0.088):
        add_ellipsoid_bm(bm_ew, (sx, -0.455, 0.56), (0.086, 0.064, 0.105), subdiv=2)
        add_ellipsoid_bm(bm_ir, (sx * 0.92, -0.512, 0.555), (0.038, 0.018, 0.046), subdiv=2)
        add_ellipsoid_bm(bm_pu, (sx * 0.90, -0.528, 0.555), (0.022, 0.010, 0.026), subdiv=1)
    add_mesh("Outa_EyesWhite", bm_ew, eye_w_m, parent=torso)
    add_mesh("Outa_Irises", bm_ir, iris_m, parent=torso)
    add_mesh("Outa_Pupils", bm_pu, pupil_m, parent=torso)

    # Thick expressive bushy auburn eyebrows
    bm_br = bmesh.new()
    for s in (-1, 1):
        pts = [
            Vector((s * 0.018, -0.47, 0.675)),
            Vector((s * 0.095, -0.465, 0.698)),
            Vector((s * 0.175, -0.44, 0.665)),
        ]
        add_tube(bm_br, pts, [0.038, 0.042, 0.024], segs=7)
    add_mesh("Outa_Brows", bm_br, brow_m, parent=torso, uv_mode="box", uv_scale=2.2)

    # Iconic prominent rosy-coral bulbous nose!
    bm_n = bmesh.new()
    add_ellipsoid_bm(bm_n, (0, -0.535, 0.445), (0.142, 0.118, 0.096), subdiv=3)
    add_mesh("Outa_Nose", bm_n, nose_m, parent=torso)

    # Joyful wide open toothy smile!
    bm_m = bmesh.new()
    add_ellipsoid_bm(bm_m, (0, -0.445, 0.275), (0.175, 0.075, 0.105), subdiv=2)
    add_mesh("Outa_MouthCavity", bm_m, mouth_m, parent=torso)

    bm_tg = bmesh.new()
    add_ellipsoid_bm(bm_tg, (0, -0.478, 0.228), (0.095, 0.042, 0.035), subdiv=2)
    add_mesh("Outa_Tongue", bm_tg, tongue_m, parent=torso)

    bm_th = bmesh.new()
    for i in range(-2, 3):
        tx = i * 0.052
        add_ellipsoid_bm(bm_th, (tx, -0.502, 0.332 - abs(i) * 0.008), (0.026, 0.018, 0.026), subdiv=1)
        add_ellipsoid_bm(bm_th, (tx * 0.85, -0.495, 0.205 + abs(i) * 0.005), (0.022, 0.016, 0.018), subdiv=1)
    add_mesh("Outa_Teeth", bm_th, teeth_m, parent=torso)

    # Articulated thinner/spindlier arms (matching target image & character sheet!)
    for side, name in [(-1, "Outa_Arm_L"), (1, "Outa_Arm_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.39, 0.0, 1.24)
        bpy.context.collection.objects.link(piv)

        bm_a = bmesh.new()
        pts = [
            Vector((0, 0, 0)),
            Vector((side * 0.08, -0.02, -0.22)),
            Vector((side * 0.14, -0.08, -0.42)),
        ]
        add_tube(bm_a, pts, [0.072, 0.052, 0.056], segs=9)
        # Expressive chunky 5-fingered hand!
        hc = Vector((side * 0.16, -0.11, -0.49))
        add_ellipsoid_bm(bm_a, hc, (0.072, 0.052, 0.078), subdiv=2)
        for fi in range(4):
            fx = side * (0.045 - fi * 0.032)
            add_tube(bm_a, [hc + Vector((fx, -0.02, -0.05)), hc + Vector((fx * 1.15, -0.05, -0.13))], [0.020, 0.016], segs=6)
        add_tube(bm_a, [hc + Vector((-side * 0.055, -0.025, 0.01)), hc + Vector((-side * 0.095, -0.06, -0.05))], [0.023, 0.018], segs=6)
        add_mesh(f"{name}_Mesh", bm_a, skin_m, parent=piv)

    # Articulated thinner legs + oversized 5-toed feet + tall gladiator leather ankle wraps!
    for side, name in [(-1, "Outa_Leg_L"), (1, "Outa_Leg_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.18, 0.0, 0.72)
        bpy.context.collection.objects.link(piv)

        bm_l = bmesh.new()
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((0, 0.02, -0.22)), Vector((0, -0.01, -0.50))], [0.062, 0.052, 0.048], segs=9)
        # Chunky big bare foot with 5 sculpted toes!
        add_ellipsoid_bm(bm_l, (0, -0.115, -0.56), (0.125, 0.215, 0.078), subdiv=2)
        for ti in range(5):
            tx = side * (0.078 - ti * 0.037)
            tr = 0.038 if ti == 0 else 0.026
            add_tube(bm_l, [Vector((tx, -0.25, -0.585)), Vector((tx, -0.325 if ti == 0 else -0.305, -0.595))], [tr, tr * 0.85], segs=7)
        add_mesh(f"{name}_Skin", bm_l, skin_m, parent=piv)

        # Tall leather gladiator sandal wraps climbing halfway up the shin!
        bm_s = bmesh.new()
        add_ellipsoid_bm(bm_s, (0, -0.12, -0.632), (0.132, 0.225, 0.028), subdiv=2)
        for rz, rr in [(-0.50, 0.066), (-0.43, 0.067), (-0.36, 0.069), (-0.29, 0.071)]:
            ring_pts = [Vector((math.cos((k / 10) * math.tau) * rr, math.sin((k / 10) * math.tau) * rr, rz + 0.015 * math.sin(k * 1.2))) for k in range(11)]
            add_tube(bm_s, ring_pts, [0.016] * 11, segs=5, cap=False)
        # Forefoot strap + instep strap + rear heel tie knots!
        add_tube(bm_s, [Vector((-0.12, -0.18, -0.61)), Vector((0, -0.19, -0.495)), Vector((0.12, -0.18, -0.61))], [0.018, 0.019, 0.018], segs=6)
        add_tube(bm_s, [Vector((side * 0.02, 0.07, -0.36)), Vector((side * 0.11, 0.15, -0.46))], [0.012, 0.008], segs=5)
        add_tube(bm_s, [Vector((-side * 0.01, 0.075, -0.39)), Vector((-side * 0.09, 0.14, -0.50))], [0.011, 0.007], segs=5)
        add_mesh(f"{name}_Sandals", bm_s, leather_m, parent=piv)

    export_glb("hero_outa.glb")

    if render_preview:
        bpy.ops.object.light_add(type="SUN", location=(3, -5, 5))
        sun = bpy.context.active_object; sun.data.energy = 3.2; sun.rotation_euler = (math.radians(52), 0, math.radians(-22))
        bpy.ops.object.light_add(type="AREA", location=(-3.5, -2.5, 2.5))
        fill = bpy.context.active_object; fill.data.energy = 110; fill.data.size = 3.0
        bpy.ops.object.light_add(type="AREA", location=(0, 3.8, 3.0))
        rim = bpy.context.active_object; rim.data.energy = 130; rim.data.size = 2.5
        world = bpy.context.scene.world or bpy.data.worlds.new("W")
        bpy.context.scene.world = world; world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg: bg.inputs["Color"].default_value = (0.35, 0.45, 0.38, 1.0); bg.inputs["Strength"].default_value = 0.65
        bpy.ops.object.camera_add(); cam = bpy.context.active_object; bpy.context.scene.camera = cam
        sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"
        sc.render.resolution_x = 512; sc.render.resolution_y = 640
        for fname, loc, rot in [
            ("outa_v6_front.png", (0.0, -3.65, 1.08), (math.radians(86), 0, 0)),
            ("outa_v6_3q.png", (2.25, -2.85, 1.15), (math.radians(84), 0, math.radians(38))),
            ("outa_v6_back.png", (0.0, 3.65, 1.12), (math.radians(86), 0, math.radians(180))),
        ]:
            cam.location = loc; cam.rotation_euler = rot
            sc.render.filepath = os.path.join(VERIFY_DIR, fname)
            bpy.ops.render.render(write_still=True)
            print(f"[Preview] {fname}")


# ============================================================
# 2. V6 FLINT SPEAR (bark shaft, faceted flint blade, thick vine lash)
# ============================================================
def build_spear_v6():
    clear()
    bark_m = make_pbr_mat("Spear_Bark", albedo="bark_jungle_albedo.jpg", normal="bark_jungle_normal.jpg", roughness=0.82)
    flint_m = make_pbr_mat("Spear_Flint", albedo="mossy_stone_albedo.jpg", base_color=(0.45, 0.50, 0.56), roughness=0.38, metallic=0.18)
    rope_m = make_pbr_mat("Spear_Rope", base_color=(0.56, 0.42, 0.25), roughness=0.90)

    bm_w = bmesh.new()
    pts = [Vector((0, 0, -0.68)), Vector((0.025, -0.015, -0.15)), Vector((-0.01, 0.02, 0.40)), Vector((0.0, 0.0, 0.85))]
    add_tube(bm_w, pts, [0.032, 0.038, 0.040, 0.036], segs=9)
    add_mesh("Spear_Shaft", bm_w, bark_m, uv_mode="cyl", uv_scale=2.0)

    bm_f = bmesh.new()
    bmesh.ops.create_cone(bm_f, cap_ends=True, cap_tris=True, segments=6, radius1=0.14, radius2=0.01, depth=0.52)
    for v in bm_f.verts:
        v.co = Vector((v.co.x * 1.18, v.co.y * 0.44, v.co.z + 1.08))
    for f in bm_f.faces: f.smooth = False
    add_mesh("Spear_Flint", bm_f, flint_m, uv_mode="box", uv_scale=2.5)

    bm_r = bmesh.new()
    for lz in (0.76, 0.81, 0.86, 0.91):
        ring = [Vector((math.cos((k / 10) * math.tau) * 0.056, math.sin((k / 10) * math.tau) * 0.056, lz + 0.012 * k / 10)) for k in range(11)]
        add_tube(bm_r, ring, [0.016] * 11, segs=5, cap=False)
    add_tube(bm_r, [Vector((-0.06, 0, 0.80)), Vector((-0.17, -0.05, 0.60))], [0.011, 0.007], segs=5)
    add_tube(bm_r, [Vector((-0.05, 0.02, 0.83)), Vector((-0.13, 0.08, 0.64))], [0.010, 0.007], segs=5)
    add_mesh("Spear_Rope", bm_r, rope_m)
    export_glb("tool_spear.glb")


# ============================================================
# 3. MONUMENTAL ANCIENT JUNGLE TREE (Buttress Roots + Shelf Fungi + Canopy + Hanging Vines!)
# ============================================================
def build_ancient_jungle_tree():
    clear()
    rng = random.Random(101)
    bark_m = make_pbr_mat("Jungle_Bark", albedo="bark_jungle_albedo.jpg", normal="bark_jungle_normal.jpg", rough="bark_jungle_roughness.jpg", normal_str=1.5)
    canopy_m = make_pbr_mat("Jungle_Canopy", albedo="jungle_canopy_rgba.png", roughness=0.72, alpha_clip=True)
    vine_m = make_pbr_mat("Jungle_Vines", albedo="jungle_vines_rgba.png", roughness=0.76, alpha_clip=True)
    shroom_m = make_pbr_mat("Tree_ShelfShroom", base_color=(0.76, 0.56, 0.30), roughness=0.68)

    bm_t = bmesh.new()
    # Main monumental fluted trunk
    t_pts = [Vector((0, 0, -0.4)), Vector((0.1, 0.05, 2.2)), Vector((-0.15, 0.1, 5.2)), Vector((-0.05, -0.05, 8.2)), Vector((0.1, 0.0, 10.6))]
    add_tube(bm_t, t_pts, [1.55, 1.15, 0.96, 0.84, 0.68], segs=12)

    # 6 dramatic flaring mossy buttress roots hugging the ground!
    for i in range(6):
        a = (i / 6) * math.tau + rng.uniform(-0.2, 0.2)
        dir_v = Vector((math.cos(a), math.sin(a), 0))
        r_pts = [
            Vector((0, 0, 2.3 + rng.uniform(-0.3, 0.4))) + dir_v * 0.72,
            dir_v * 1.9 + Vector((0, 0, 0.95)),
            dir_v * 3.15 + Vector((0, 0, 0.15)),
            dir_v * 4.2 + Vector((0, 0, -0.25)),
        ]
        add_tube(bm_t, r_pts, [0.58, 0.44, 0.28, 0.14], segs=8)

    # Sweeping overhead canopy branches
    branch_tips = []
    for i in range(5):
        a = (i / 5) * math.tau + rng.uniform(-0.22, 0.22)
        dv = Vector((math.cos(a), math.sin(a), 0))
        bp = [
            Vector((0, 0, 7.6 + rng.uniform(-0.6, 0.8))) + dv * 0.4,
            dv * 2.6 + Vector((0, 0, 9.1 + rng.uniform(-0.4, 0.8))),
            dv * 5.2 + Vector((0, 0, 9.6 + rng.uniform(-0.4, 1.0))),
        ]
        add_tube(bm_t, bp, [0.52, 0.34, 0.18], segs=7)
        branch_tips.append(bp[-1])
        branch_tips.append(bp[1] + Vector((0, 0, 1.1)))
    add_mesh("JungleTree_Trunk", bm_t, bark_m, uv_mode="cyl", uv_scale=0.55)

    # Lush broad canopy cards radiating across upper branches!
    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    for idx, tip in enumerate(branch_tips + [Vector((0, 0, 11.4))]):
        for k in range(3):
            ca = idx * 1.2 + k * (math.tau / 3) + rng.uniform(-0.3, 0.3)
            fwd = Vector((math.cos(ca), math.sin(ca), 0.18 + rng.uniform(-0.15, 0.25))).normalized()
            side = Vector((-math.sin(ca), math.cos(ca), 0)).normalized()
            add_curved_card(bm_l, uv_l, tip + Vector((0, 0, rng.uniform(-0.3, 0.5))), fwd, side, width=4.6, length=4.2, arch=0.45, droop=0.55, segs_u=2, segs_v=3)
    add_mesh("JungleTree_Canopy", bm_l, canopy_m)

    # Hanging lush liana vines dangling down from outer branches!
    bm_v = bmesh.new()
    uv_v = bm_v.loops.layers.uv.new("UVMap")
    for i, tip in enumerate(branch_tips[:5]):
        side = Vector((math.cos(i * 1.7), math.sin(i * 1.7), 0)).normalized()
        add_curved_card(bm_v, uv_v, tip + Vector((0, 0, -0.3)), Vector((0, 0, -1)), side, width=3.2, length=4.8 + rng.uniform(0, 1.6), arch=0.12, droop=0.0, segs_u=2, segs_v=3, flip_v=True)
    add_mesh("JungleTree_Vines", bm_v, vine_m)

    # Shelf mushroom clusters along trunk!
    bm_m = bmesh.new()
    for sz, sa, sr in [(1.8, 0.4, 0.38), (2.05, 0.58, 0.28), (2.4, 2.2, 0.35), (2.9, -1.2, 0.32), (3.1, -1.0, 0.24)]:
        ox, oy = math.cos(sa) * 1.08, math.sin(sa) * 1.08
        add_ellipsoid_bm(bm_m, (ox, oy, sz), (sr, sr * 0.85, 0.085), rot=(0, 0, sa), subdiv=2)
    add_mesh("JungleTree_ShelfFungi", bm_m, shroom_m)

    export_glb("ancient_jungle_tree.glb")


# ============================================================
# 4. TROPICAL JUNGLE PALM
# ============================================================
def build_jungle_palm():
    clear()
    rng = random.Random(202)
    bark_m = make_pbr_mat("Palm_Bark", albedo="bark_jungle_albedo.jpg", normal="bark_jungle_normal.jpg", roughness=0.84)
    frond_m = make_pbr_mat("Palm_Frond", albedo="palm_frond_rgba.png", roughness=0.62, alpha_clip=True)

    bm_t = bmesh.new()
    pts = [Vector((0, 0, -0.25)), Vector((0.18, 0.10, 1.8)), Vector((0.42, 0.15, 3.8)), Vector((0.55, 0.10, 5.8))]
    add_tube(bm_t, pts, [0.34, 0.25, 0.21, 0.19], segs=9)
    add_mesh("Palm_Trunk", bm_t, bark_m, uv_mode="cyl", uv_scale=1.2)

    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    crown = pts[-1]
    for tier, (cnt, z_off, elev, lng) in enumerate([(7, 0.0, 0.12, 3.4), (5, 0.22, 0.45, 2.7)]):
        for i in range(cnt):
            a = (i / cnt) * math.tau + tier * 0.45 + rng.uniform(-0.1, 0.1)
            fwd = Vector((math.cos(a), math.sin(a), elev)).normalized()
            side = Vector((-math.sin(a), math.cos(a), 0)).normalized()
            add_curved_card(bm_f, uv_f, crown + Vector((0, 0, z_off)), fwd, side, width=1.65, length=lng, arch=0.52, droop=1.18, segs_u=2, segs_v=5)
    add_mesh("Palm_Fronds", bm_f, frond_m)
    export_glb("jungle_palm.glb")


# ============================================================
# 5. CARVED ANCIENT TEMPLE RUIN (Megalithic Gateway + Spiral Reliefs + Moss + Vines!)
# ============================================================
def build_temple_ruin():
    clear()
    stone_m = make_pbr_mat("Temple_Stone", albedo="temple_relief_albedo.jpg", normal="temple_relief_normal.jpg", rough="temple_relief_roughness.jpg", normal_str=1.6)
    moss_m = make_pbr_mat("Temple_Moss", base_color=(0.24, 0.44, 0.16), roughness=0.92)
    vine_m = make_pbr_mat("Temple_Vines", albedo="jungle_vines_rgba.png", roughness=0.74, alpha_clip=True)

    bm = bmesh.new()
    # Wide stepped plinth base
    for bx, by, bz, sx, sy, sz in [
        (0, 0, 0.18, 9.6, 4.4, 0.6),
        (0, 0.2, 0.62, 7.6, 3.6, 0.38),
        # Twin monumental carved pillars
        (-2.65, 0, 3.6, 1.55, 1.55, 5.8),
        (2.65, 0, 3.6, 1.55, 1.55, 5.8),
        # Massive overhanging carved lintel beam
        (0, 0, 6.85, 7.8, 2.0, 1.35),
        # Stepped crowning cap blocks
        (0, 0, 7.85, 5.2, 1.75, 0.85),
        # Broken side monolith column & fallen temple stones!
        (-4.7, 0.4, 2.1, 1.15, 1.15, 3.6),
        (4.6, -0.5, 1.45, 1.25, 1.1, 2.3),
        (4.3, 1.4, 0.52, 1.3, 0.95, 0.65),
        (-3.6, 1.8, 0.42, 1.1, 0.9, 0.55),
    ]:
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((bx, by, bz)) @ Matrix.Diagonal((sx, sy, sz, 1)))
    # Crisp edge bevel so raking golden sunlight catches every carved corner!
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.09, segments=2, affect="EDGES", clamp_overlap=True)
    for f in bm.faces: f.smooth = False
    add_mesh("Temple_Masonry", bm, stone_m, uv_mode="box", uv_scale=0.34)

    # Thick cushions of emerald jungle moss crowning lintel & broken pillars!
    bm_ms = bmesh.new()
    for mx, my, mz, rx, ry, rz in [
        (-1.4, -0.1, 7.55, 1.8, 1.05, 0.30),
        (1.6, 0.15, 7.58, 1.5, 0.95, 0.28),
        (0.0, 0.0, 8.32, 2.0, 0.85, 0.26),
        (-4.7, 0.4, 3.92, 0.65, 0.62, 0.22),
        (4.6, -0.5, 2.62, 0.68, 0.58, 0.20),
    ]:
        add_ellipsoid_bm(bm_ms, (mx, my, mz), (rx, ry, rz), subdiv=2)
    add_mesh("Temple_MossCaps", bm_ms, moss_m)

    # Lush hanging vines draping straight over the carved lintel!
    bm_v = bmesh.new()
    uv_v = bm_v.loops.layers.uv.new("UVMap")
    for vx, vy, vz, vw, vl, rot_z in [
        (-2.0, -1.04, 7.2, 2.2, 3.4, 0.0),
        (1.8, -1.04, 7.2, 2.4, 3.9, 0.0),
        (0.2, 1.04, 7.2, 2.6, 3.2, math.pi),
    ]:
        side = Vector((math.cos(rot_z), math.sin(rot_z), 0))
        add_curved_card(bm_v, uv_v, Vector((vx, vy, vz)), Vector((0, 0, -1)), side, width=vw, length=vl, arch=0.06, droop=0.0, segs_u=2, segs_v=2, flip_v=True)
    add_mesh("Temple_Vines", bm_v, vine_m)

    export_glb("temple_ruin.glb")


# ============================================================
# 6. SAGGING ROPE & PLANK SUSPENSION BRIDGE
# ============================================================
def build_rope_bridge():
    clear()
    plank_m = make_pbr_mat("Bridge_Plank", albedo="bridge_plank_albedo.jpg", normal="bridge_plank_normal.jpg", rough="bridge_plank_roughness.jpg", normal_str=1.35)
    rope_m = make_pbr_mat("Bridge_Rope", base_color=(0.60, 0.46, 0.27), roughness=0.92)
    stone_m = make_pbr_mat("Bridge_PadStone", albedo="mossy_stone_albedo.jpg", normal="mossy_stone_normal.jpg", roughness=0.88)

    span = 12.6
    width = 2.4
    sag = 0.68
    n_planks = 28

    bm_p = bmesh.new()
    for i in range(n_planks):
        t = i / (n_planks - 1) - 0.5
        y = t * span
        z = -sag * (1.0 - (t * 2.0) ** 2)
        pitch = math.atan(-sag * (-8.0 * t) / span)
        rng_z = math.sin(i * 3.1) * 0.02
        rmat = Matrix.Translation((0, y, z + rng_z)) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Diagonal((width, 0.36, 0.11, 1))
        bmesh.ops.create_cube(bm_p, size=1.0, matrix=rmat)
    bmesh.ops.bevel(bm_p, geom=list(bm_p.edges), offset=0.02, segments=1, affect="EDGES", clamp_overlap=True)
    for f in bm_p.faces: f.smooth = False
    add_mesh("RopeBridge_Planks", bm_p, plank_m, uv_mode="box", uv_scale=0.6)

    bm_r = bmesh.new()
    # Twin side support cables + twin catenary handrails + stanchion vertical ropes
    for sx in (-1.18, 1.18):
        low_pts = []
        high_pts = []
        for k in range(17):
            t = k / 16 - 0.5
            y = t * span
            zs = -sag * (1.0 - (t * 2.0) ** 2)
            zh = zs + 1.18 - 0.22 * (1.0 - (t * 2.0) ** 2)
            low_pts.append(Vector((sx, y, zs - 0.05)))
            high_pts.append(Vector((sx, y, zh)))
        add_tube(bm_r, low_pts, [0.065] * 17, segs=6)
        add_tube(bm_r, high_pts, [0.062] * 17, segs=6)
        # Vertical stanchion ropes linking rail to deck
        for k in range(1, 16, 2):
            add_tube(bm_r, [low_pts[k], high_pts[k]], [0.028, 0.028], segs=5)
    add_mesh("RopeBridge_Ropes", bm_r, rope_m)

    # Sturdy lashed timber end posts
    bm_post = bmesh.new()
    for sx in (-1.22, 1.22):
        for sy in (-span * 0.5, span * 0.5):
            add_tube(bm_post, [Vector((sx, sy, -0.8)), Vector((sx, sy, 1.48))], [0.16, 0.13], segs=8)
    add_mesh("RopeBridge_Posts", bm_post, plank_m, uv_mode="cyl", uv_scale=0.8)

    bm_st = bmesh.new()
    for sx in (-1.22, 1.22):
        for sy in (-span * 0.5, span * 0.5):
            bmesh.ops.create_cube(bm_st, size=1.0, matrix=Matrix.Translation((sx, sy, -0.22)) @ Matrix.Diagonal((0.72, 0.72, 0.55, 1)))
    add_mesh("RopeBridge_StonePads", bm_st, stone_m, uv_mode="box", uv_scale=0.7)
    export_glb("rope_bridge.glb")


# ============================================================
# 7. HANGING VINES CURTAIN (reusable arch/canopy drape)
# ============================================================
def build_hanging_vines():
    clear()
    vine_m = make_pbr_mat("Hanging_Vines", albedo="jungle_vines_rgba.png", roughness=0.76, alpha_clip=True)
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    add_curved_card(bm, uv_l, Vector((0, 0, 0)), Vector((0, 0, -1)), Vector((1, 0, 0)), width=5.6, length=4.6, arch=0.14, droop=0.0, segs_u=3, segs_v=3, flip_v=True)
    add_mesh("Vines_Curtain", bm, vine_m)
    export_glb("hanging_vines.glb")


# ============================================================
# 8. V6 ELECTRIC AZURE-CYAN CRYSTAL NODE (matching target image!)
# ============================================================
def build_crystal_node_v6():
    clear()
    rock_m = make_pbr_mat("Crystal_BaseRock", albedo="mossy_stone_albedo.jpg", normal="mossy_stone_normal.jpg", roughness=0.88)
    cry_m = make_pbr_mat("Crystal_Azure", base_color=(0.14, 0.78, 1.0), roughness=0.10, metallic=0.1,
                         emissive=((0.22, 0.84, 1.0), 2.4), coat=0.9)

    bm_r = bmesh.new()
    add_ellipsoid_bm(bm_r, (0, 0, 0.14), (0.85, 0.78, 0.34), subdiv=2, smooth=False)
    add_mesh("Crystal_Rock", bm_r, rock_m, uv_mode="box", uv_scale=0.8)

    bm_c = bmesh.new()
    spires = [
        ((0, 0, 0.72), (0, 0, 0), 0.24, 1.45),
        ((0.36, 0.12, 0.56), (0.28, 0.42, 0.2), 0.18, 1.08),
        ((-0.34, -0.08, 0.52), (-0.22, -0.45, 0.4), 0.17, 1.02),
        ((0.12, -0.34, 0.44), (-0.42, 0.18, 0.9), 0.15, 0.88),
        ((-0.18, 0.32, 0.48), (0.38, -0.22, 1.2), 0.16, 0.92),
        ((0.52, -0.24, 0.32), (0.15, 0.62, 0.3), 0.12, 0.68),
    ]
    for loc, rot, rad, h in spires:
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=True, segments=6, radius1=rad, radius2=rad * 0.08, depth=h)
        m = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(tmp, matrix=m, verts=tmp.verts)
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = False
        tmp.free()
    add_mesh("Crystal_Shards", bm_c, cry_m)
    export_glb("crystal_node.glb")


# ============================================================
# 9. GOLDEN-CREAM GLOWING MUSHROOM CLUSTER + BLUE ACCENT TOADSTOOL
# ============================================================
def build_glow_mushrooms():
    clear()
    stem_m = make_pbr_mat("GlowMush_Stem", base_color=(0.88, 0.80, 0.64), roughness=0.72)
    cap_gold_m = make_pbr_mat("GlowMush_Gold", base_color=(0.94, 0.68, 0.24), roughness=0.45, emissive=((1.0, 0.72, 0.26), 0.65))
    cap_blue_m = make_pbr_mat("GlowMush_Blue", base_color=(0.28, 0.62, 0.95), roughness=0.40, emissive=((0.26, 0.68, 1.0), 0.95))

    bm_s = bmesh.new()
    bm_g = bmesh.new()
    bm_b = bmesh.new()
    specs = [
        (0, 0, 0.92, 0.42, False),
        (0.45, 0.22, 0.64, 0.30, False),
        (-0.38, 0.28, 0.48, 0.24, False),
        (0.18, -0.35, 0.56, 0.28, True),
    ]
    for x, y, h, r, is_blue in specs:
        add_tube(bm_s, [Vector((x, y, 0)), Vector((x * 1.15, y * 1.1, h * 0.55)), Vector((x, y, h))], [r * 0.22, r * 0.16, r * 0.14], segs=8)
        target = bm_b if is_blue else bm_g
        add_ellipsoid_bm(target, (x, y, h), (r, r, r * 0.52), subdiv=2)
    add_mesh("GlowMush_Stems", bm_s, stem_m)
    add_mesh("GlowMush_CapsGold", bm_g, cap_gold_m)
    add_mesh("GlowMush_CapBlue", bm_b, cap_blue_m)
    export_glb("glow_mushroom.glb")


# ============================================================
# 10. EXPOSED TWISTING TREE ROOTS (for jungle dirt path)
# ============================================================
def build_exposed_roots():
    clear()
    bark_m = make_pbr_mat("Root_Bark", albedo="bark_jungle_albedo.jpg", normal="bark_jungle_normal.jpg", rough="bark_jungle_roughness.jpg", normal_str=1.4)
    bm = bmesh.new()
    add_tube(bm, [Vector((-2.6, -0.3, -0.1)), Vector((-1.2, 0.25, 0.18)), Vector((0.3, -0.15, 0.16)), Vector((1.9, 0.35, 0.14)), Vector((2.9, 0.1, -0.12))], [0.09, 0.18, 0.22, 0.15, 0.08], segs=8)
    add_tube(bm, [Vector((-0.4, 0.05, 0.15)), Vector((0.2, 0.9, 0.12)), Vector((1.1, 1.35, -0.12))], [0.14, 0.10, 0.06], segs=7)
    add_mesh("Exposed_Roots", bm, bark_m, uv_mode="cyl", uv_scale=0.8)
    export_glb("exposed_roots.glb")


def main():
    build_hero_outa_v6(render_preview=True)
    build_spear_v6()
    build_ancient_jungle_tree()
    build_jungle_palm()
    build_temple_ruin()
    build_rope_bridge()
    build_hanging_vines()
    build_crystal_node_v6()
    build_glow_mushrooms()
    build_exposed_roots()
    print("=== ALL V6 JUNGLE MASTER ASSETS & HERO OUTA EXPORTED ===")


if __name__ == "__main__":
    main()
