import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
TEX = os.path.join(REPO, "assets_src", "textures_v6")
OUT_GLB = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"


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


def make_pbr_mat(name, albedo=None, normal=None, base_color=(0.5, 0.5, 0.5), roughness=0.75, normal_str=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if albedo:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = load_img(albedo, "sRGB")
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    if normal:
        ntx = nt.nodes.new("ShaderNodeTexImage")
        ntx.image = load_img(normal, "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(ntx.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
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
            us, vs = [], []
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                u = (math.atan2(v.x, -v.y) / math.tau + 0.5) * uv_scale
                us.append(u); vs.append(v.z * uv_scale)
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


def add_tube(bm, pts, radii, segs=8, cap=True, smooth=True):
    rings = []
    prev_t = None
    ref_up = Vector((1, 0, 0))
    for i, p in enumerate(pts):
        if i == 0: t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1: t = (pts[-1] - pts[-2]).normalized()
        else: t = (pts[i + 1] - pts[i - 1]).normalized()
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
        rings.append([bm.verts.new(p + (n * math.cos((s / segs) * math.tau) + b * math.sin((s / segs) * math.tau)) * r) for s in range(segs)])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]); f.smooth = smooth
    if cap:
        f0 = bm.faces.new(rings[0][::-1]); f0.smooth = smooth
        f1 = bm.faces.new(rings[-1]); f1.smooth = smooth


def add_curved_lock(bm, origin, out_dir, width, thick, length, droop=0.14, segs=6):
    """Smooth sculpted curved tapered hair lock (zero flat edges, zero alpha fringes!)."""
    fwd = out_dir.normalized()
    ref = Vector((0, 0, 1)) if abs(fwd.z) < 0.85 else Vector((1, 0, 0))
    side = fwd.cross(ref).normalized()
    norm = side.cross(fwd).normalized()
    rings = []
    for k in range(segs):
        t = k / (segs - 1)
        pos = origin + fwd * (t * length) + Vector((0, 0, -droop * t * t))
        # Rounded fuller mid-body tapering smoothly to fine pointed tip
        prof = math.sin(min(1.0, t * 0.88 + 0.12) * math.pi)
        w = max(0.005, width * (1.0 - t) ** 0.72 * (0.72 + 0.45 * prof))
        th = max(0.005, thick * (1.0 - t) ** 0.80)
        ring = []
        for s in range(6):
            a = (s / 6) * math.tau
            ring.append(bm.verts.new(pos + side * (math.cos(a) * w) + norm * (math.sin(a) * th)))
        rings.append(ring)
    for k in range(segs - 1):
        for s in range(6):
            sn = (s + 1) % 6
            f = bm.faces.new([rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]])
            f.smooth = True
    f0 = bm.faces.new(rings[0][::-1]); f0.smooth = True
    f1 = bm.faces.new(rings[-1]); f1.smooth = True


def add_ellipsoid_bm(bm, center, radii, rot=(0, 0, 0), subdiv=2):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
    rmat = Euler(rot).to_matrix()
    cv = Vector(center); rv = Vector(radii)
    vmap = {v.index: bm.verts.new(cv + rmat @ Vector((v.co.x * rv.x, v.co.y * rv.y, v.co.z * rv.z))) for v in tmp.verts}
    for f in tmp.faces:
        nf = bm.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
    tmp.free()


def build_hero_outa_v6_refined():
    clear()
    rng = random.Random(77)

    # Rich painterly fur texture + normal map applied to BOTH ovoid body AND sculpted tapered hair locks!
    fur_m = make_pbr_mat("Outa_Fur", albedo="outa_fur_body_albedo.jpg", normal="outa_fur_body_normal.jpg", roughness=0.80, normal_str=1.35)
    skin_m = make_pbr_mat("Outa_Skin", base_color=(0.74, 0.45, 0.31), roughness=0.56)
    lip_m = make_pbr_mat("Outa_Lip", base_color=(0.66, 0.34, 0.25), roughness=0.45)
    nose_m = make_pbr_mat("Outa_Nose", base_color=(0.76, 0.27, 0.21), roughness=0.26, coat=0.45)
    eye_w_m = make_pbr_mat("Outa_EyeWhite", base_color=(0.98, 0.97, 0.95), roughness=0.06, coat=0.9)
    iris_m = make_pbr_mat("Outa_Iris", base_color=(0.24, 0.11, 0.045), roughness=0.06)
    pupil_m = make_pbr_mat("Outa_Pupil", base_color=(0.02, 0.02, 0.02), roughness=0.04)
    mouth_m = make_pbr_mat("Outa_Mouth", base_color=(0.14, 0.028, 0.028), roughness=0.70)
    tongue_m = make_pbr_mat("Outa_Tongue", base_color=(0.80, 0.30, 0.30), roughness=0.42)
    teeth_m = make_pbr_mat("Outa_Teeth", base_color=(0.97, 0.94, 0.88), roughness=0.20)
    leather_m = make_pbr_mat("Outa_Leather", base_color=(0.18, 0.095, 0.055), roughness=0.66)

    root = bpy.data.objects.new("Outa_Root", None)
    bpy.context.collection.objects.link(root)

    torso = bpy.data.objects.new("Outa_Torso", None)
    torso.parent = root
    torso.location = (0, 0, 0.95)
    bpy.context.collection.objects.link(torso)

    bm_fur = bmesh.new()
    # Sculpted plump ovoid inner fur body
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=3, radius=1.0)
    for v in tmp.verts:
        tz = v.co.z
        w_prof = 1.0 + 0.12 * math.sin((tz + 0.5) * 1.6) - 0.16 * max(0.0, tz)
        ruff = 0.02 * math.sin(v.co.x * 12 + tz * 10) * math.cos(v.co.y * 11 - tz * 8)
        if v.co.y < -0.25 and 0.05 < tz < 0.72:
            ruff *= 0.1
        v.co = Vector((v.co.x * 0.44 * w_prof + ruff, v.co.y * 0.39 * w_prof, tz * 0.68 + 0.25))
    vmap = {v.index: bm_fur.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        nf = bm_fur.faces.new([vmap[v.index] for v in f.verts]); nf.smooth = True
    tmp.free()

    # Lush layered sculpted tapered hair locks wrapping shoulders, back, belly & ragged skirt!
    layers = [
        (-0.20, 20, 0.31, 0.088, 0.042, 0.24, 0.04, 0.0),
        (-0.02, 22, 0.36, 0.092, 0.044, 0.26, 0.05, 0.0),
        (0.18,  22, 0.39, 0.088, 0.042, 0.28, 0.05, 0.65),
        (0.38,  20, 0.38, 0.082, 0.040, 0.26, 0.05, 0.86),
        (0.58,  18, 0.33, 0.076, 0.038, 0.24, 0.04, 0.94),
    ]
    for z_l, cnt, rad, wid, thk, lng, drp, face_skip in layers:
        for i in range(cnt):
            a = (i / cnt) * math.tau + rng.uniform(-0.08, 0.08)
            if face_skip > 0 and (a < face_skip or a > math.tau - face_skip):
                continue
            ox = math.sin(a) * rad
            oy = -math.cos(a) * rad * 0.89
            out_v = Vector((math.sin(a) * 0.16, -math.cos(a) * 0.15, -0.97)).normalized()
            add_curved_lock(bm_fur, Vector((ox, oy, z_l + rng.uniform(-0.03, 0.03))), out_v,
                            width=wid * rng.uniform(0.90, 1.15), thick=thk,
                            length=lng * rng.uniform(0.86, 1.22), droop=drp)

    # Wild iconic swept-up spiky crown hair crest (faithful to target image!)
    for i in range(15):
        a = (i / 15) * math.tau + rng.uniform(-0.12, 0.12)
        ox = math.sin(a) * 0.18
        oy = -math.cos(a) * 0.14 + 0.06
        oz = 0.78 + rng.uniform(-0.04, 0.06)
        spread = rng.uniform(0.32, 0.65)
        out_v = Vector((math.sin(a) * spread, -math.cos(a) * spread * 0.48 + 0.46, 0.88)).normalized()
        add_curved_lock(bm_fur, Vector((ox, oy, oz)), out_v,
                        width=rng.uniform(0.055, 0.082), thick=0.036,
                        length=rng.uniform(0.28, 0.50), droop=rng.uniform(0.10, 0.22))

    # Central hero crown cowlick spikes leaning back-right just like reference!
    for dx, dy, lx, ly, lng in [(-0.05, 0.02, -0.22, 0.42, 0.56), (0.04, 0.04, 0.25, 0.48, 0.62), (0.0, 0.08, 0.05, 0.56, 0.54)]:
        add_curved_lock(bm_fur, Vector((dx, dy, 0.84)), Vector((lx, ly, 0.88)), width=0.078, thick=0.042, length=lng, droop=0.18)

    # Thick expressive bushy eyebrows sculpted right into fur mesh
    for s in (-1, 1):
        add_tube(bm_fur, [
            Vector((s * 0.015, -0.455, 0.662)),
            Vector((s * 0.095, -0.458, 0.692)),
            Vector((s * 0.178, -0.425, 0.652)),
        ], [0.038, 0.046, 0.026], segs=7)

    add_mesh("Outa_FurAll", bm_fur, fur_m, parent=torso, uv_mode="cyl", uv_scale=1.9)

    # Warm tanned peach face recess cleanly framed by fur!
    bm_f = bmesh.new()
    add_ellipsoid_bm(bm_f, (0, -0.33, 0.415), (0.275, 0.135, 0.29), subdiv=3)
    add_mesh("Outa_FaceSkin", bm_f, skin_m, parent=torso)

    # Big glossy oval eyes side-by-side!
    bm_ew = bmesh.new(); bm_ir = bmesh.new(); bm_pu = bmesh.new()
    for sx in (-0.086, 0.086):
        add_ellipsoid_bm(bm_ew, (sx, -0.445, 0.555), (0.085, 0.062, 0.105), subdiv=2)
        add_ellipsoid_bm(bm_ir, (sx * 0.90, -0.500, 0.550), (0.038, 0.018, 0.046), subdiv=2)
        add_ellipsoid_bm(bm_pu, (sx * 0.88, -0.515, 0.550), (0.022, 0.010, 0.026), subdiv=1)
    add_mesh("Outa_EyesWhite", bm_ew, eye_w_m, parent=torso)
    add_mesh("Outa_Irises", bm_ir, iris_m, parent=torso)
    add_mesh("Outa_Pupils", bm_pu, pupil_m, parent=torso)

    # Iconic prominent rosy-coral bulbous nose with glossy coat!
    bm_n = bmesh.new()
    add_ellipsoid_bm(bm_n, (0, -0.525, 0.442), (0.140, 0.118, 0.095), subdiv=3)
    add_mesh("Outa_Nose", bm_n, nose_m, parent=torso)

    # Joyful wide open toothy grin with sculpted lip border & neat rounded teeth!
    bm_m = bmesh.new()
    add_ellipsoid_bm(bm_m, (0, -0.435, 0.275), (0.165, 0.065, 0.098), subdiv=2)
    add_mesh("Outa_MouthCavity", bm_m, mouth_m, parent=torso)

    bm_lp = bmesh.new()
    l_pts = [Vector((math.cos(a) * 0.175, -0.465, 0.278 + math.sin(a) * 0.102)) for a in [k / 16 * math.tau for k in range(17)]]
    add_tube(bm_lp, l_pts, [0.022] * 17, segs=6, cap=False)
    add_mesh("Outa_Lips", bm_lp, lip_m, parent=torso)

    bm_tg = bmesh.new()
    add_ellipsoid_bm(bm_tg, (0, -0.468, 0.228), (0.095, 0.042, 0.036), subdiv=2)
    add_mesh("Outa_Tongue", bm_tg, tongue_m, parent=torso)

    bm_th = bmesh.new()
    for i in range(-2, 3):
        tx = i * 0.048
        add_ellipsoid_bm(bm_th, (tx, -0.488, 0.340 - abs(i) * 0.008), (0.026, 0.015, 0.024), subdiv=1)
        add_ellipsoid_bm(bm_th, (tx * 0.85, -0.484, 0.205 + abs(i) * 0.006), (0.022, 0.015, 0.018), subdiv=1)
    add_mesh("Outa_Teeth", bm_th, teeth_m, parent=torso)

    # Seamless thinner spindly arms connected cleanly into chunky 5-fingered hands!
    for side, name in [(-1, "Outa_Arm_L"), (1, "Outa_Arm_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.43, 0.0, 1.24)
        bpy.context.collection.objects.link(piv)

        bm_a = bmesh.new()
        hc = Vector((side * 0.18, -0.10, -0.49))
        pts = [
            Vector((0, 0, 0)),
            Vector((side * 0.09, -0.02, -0.20)),
            Vector((side * 0.15, -0.06, -0.38)),
            hc,
        ]
        add_tube(bm_a, pts, [0.066, 0.050, 0.048, 0.056], segs=9)
        add_ellipsoid_bm(bm_a, hc, (0.072, 0.052, 0.076), subdiv=2)
        for fi in range(4):
            fx = side * (0.046 - fi * 0.032)
            add_tube(bm_a, [hc + Vector((fx, -0.02, -0.04)), hc + Vector((fx * 1.15, -0.05, -0.125))], [0.020, 0.016], segs=6)
        add_tube(bm_a, [hc + Vector((-side * 0.055, -0.025, 0.01)), hc + Vector((-side * 0.095, -0.06, -0.05))], [0.023, 0.018], segs=6)
        add_mesh(f"{name}_Mesh", bm_a, skin_m, parent=piv)

    # Thinner legs + big 5-toed feet + tall gladiator leather ankle wraps!
    for side, name in [(-1, "Outa_Leg_L"), (1, "Outa_Leg_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.175, 0.0, 0.72)
        bpy.context.collection.objects.link(piv)

        bm_l = bmesh.new()
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((0, 0.02, -0.22)), Vector((0, -0.01, -0.53))], [0.062, 0.052, 0.048], segs=9)
        add_ellipsoid_bm(bm_l, (0, -0.115, -0.56), (0.125, 0.215, 0.078), subdiv=2)
        for ti in range(5):
            tx = side * (0.078 - ti * 0.037)
            tr = 0.038 if ti == 0 else 0.026
            add_tube(bm_l, [Vector((tx, -0.25, -0.585)), Vector((tx, -0.325 if ti == 0 else -0.305, -0.595))], [tr, tr * 0.85], segs=7)
        add_mesh(f"{name}_Skin", bm_l, skin_m, parent=piv)

        bm_s = bmesh.new()
        add_ellipsoid_bm(bm_s, (0, -0.12, -0.632), (0.132, 0.225, 0.028), subdiv=2)
        for rz, rr in [(-0.50, 0.065), (-0.43, 0.066), (-0.36, 0.068), (-0.29, 0.070)]:
            ring_pts = [Vector((math.cos((k / 10) * math.tau) * rr, math.sin((k / 10) * math.tau) * rr, rz + 0.014 * math.sin(k * 1.2))) for k in range(11)]
            add_tube(bm_s, ring_pts, [0.016] * 11, segs=5, cap=False)
        add_tube(bm_s, [Vector((-0.12, -0.18, -0.61)), Vector((0, -0.19, -0.495)), Vector((0.12, -0.18, -0.61))], [0.018, 0.019, 0.018], segs=6)
        add_tube(bm_s, [Vector((side * 0.02, 0.07, -0.36)), Vector((side * 0.11, 0.15, -0.46))], [0.012, 0.008], segs=5)
        add_tube(bm_s, [Vector((-side * 0.01, 0.075, -0.39)), Vector((-side * 0.09, 0.14, -0.50))], [0.011, 0.007], segs=5)
        add_mesh(f"{name}_Sandals", bm_s, leather_m, parent=piv)

    out = os.path.join(OUT_GLB, "hero_outa.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=False, export_yup=True, export_normals=True, export_texcoords=True, export_materials="EXPORT")
    print(f"[GLB] hero_outa.glb ({os.path.getsize(out) // 1024} KB)")

    # Render front, 3/4 & back views!
    bpy.ops.object.light_add(type="SUN", location=(3, -5, 5))
    sun = bpy.context.active_object; sun.data.energy = 3.2; sun.rotation_euler = (math.radians(52), 0, math.radians(-22))
    bpy.ops.object.light_add(type="AREA", location=(-3.5, -2.5, 2.5))
    fill = bpy.context.active_object; fill.data.energy = 115; fill.data.size = 3.0
    bpy.ops.object.light_add(type="AREA", location=(0, 3.8, 3.0))
    rim = bpy.context.active_object; rim.data.energy = 140; rim.data.size = 2.5
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world; world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg: bg.inputs["Color"].default_value = (0.35, 0.45, 0.38, 1.0); bg.inputs["Strength"].default_value = 0.65
    bpy.ops.object.camera_add(); cam = bpy.context.active_object; bpy.context.scene.camera = cam
    sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512; sc.render.resolution_y = 640
    for fname, loc, rot in [
        ("outa_v6_front.png", (0.0, -3.75, 1.08), (math.radians(86), 0, 0)),
        ("outa_v6_3q.png", (2.35, -2.95, 1.15), (math.radians(84), 0, math.radians(38))),
        ("outa_v6_back.png", (0.0, 3.75, 1.12), (math.radians(86), 0, math.radians(180))),
    ]:
        cam.location = loc; cam.rotation_euler = rot
        sc.render.filepath = os.path.join(VERIFY_DIR, fname)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_hero_outa_v6_refined()
