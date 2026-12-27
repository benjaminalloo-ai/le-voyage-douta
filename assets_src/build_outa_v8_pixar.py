"""
Builds Outa V8 Real-Time Pixar-Grade Hero GLB (public/models/hero_outa.glb):
- Preserves exact articulated rig pivots for playerController.ts:
  Outa_Root -> Outa_Torso (0,0,0.95), Outa_Arm_L (-0.43,0,1.24), Outa_Arm_R (0.43,0,1.24),
  Outa_Leg_L (-0.175,0,0.72), Outa_Leg_R (0.175,0,0.72).
- Continuous Gaussian-sculpted plump face + soft peach blush albedo + micro-pore skin normal.
- Sculpted nostrils, deep oral cavity, tapered smile lips, pink tongue & touching warm ivory tooth arcs.
- Double-sphere Pixar eyes: Sclera + curved conforming HD Iris cap (outa_iris_hd.png, zero clipping!)
  + transparent glossy Cornea dome (upgraded to MeshPhysicalMaterial clearcoat/IOR 1.45 in Three.js)
  + tight dark LashLine + delicate glossy Tearline.
- Outa_FurBody smooth ovoid underfur base (receives live 20-layer Three.js Shell Fur!).
- Organic deeply-rooted wispy Cycles-baked chestnut Hair Cards (zero horizontal shingle stripes,
  no chest bib block): shaggy skirt hem, back/side breakup tufts, wild swept-up crown crest,
  face-framing beard & sculpted arching eyebrows!
- Worn leather PBR gladiator sandals tightly wrapped around ankles.
Target budget: ~20,000-26,000 tris, ~1.2-2.0 MB GLB.
"""
import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
TEX_V8 = os.path.join(REPO, "assets_src", "textures_v8")
TEX_V6 = os.path.join(REPO, "assets_src", "textures_v6")
OUT_GLB = os.path.join(REPO, "public", "models", "hero_outa.glb")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(path, colorspace="sRGB"):
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_pbr_mat(
    name,
    albedo=None,
    normal=None,
    base_color=(0.5, 0.5, 0.5),
    roughness=0.55,
    normal_str=0.85,
    coat=0.0,
    alpha_clip=False,
    alpha_cut=0.32,
    alpha_blend=False,
    alpha_val=1.0,
):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if albedo:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = load_img(albedo, "sRGB")
        if alpha_clip:
            t.extension = "CLIP"
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_clip:
            nt.links.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
            m.blend_method = "CLIP"
            m.alpha_threshold = alpha_cut
            m.use_backface_culling = False
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    if alpha_blend:
        bsdf.inputs["Alpha"].default_value = alpha_val
        m.blend_method = "BLEND"
        m.shadow_method = "NONE"
    if normal:
        ntx = nt.nodes.new("ShaderNodeTexImage")
        ntx.image = load_img(normal, "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(ntx.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def gaussian_3d(p, center, sigma):
    dx = (p.x - center[0]) / sigma[0]
    dy = (p.y - center[1]) / sigma[1]
    dz = (p.z - center[2]) / sigma[2]
    return math.exp(-0.5 * (dx * dx + dy * dy + dz * dz))


def finish_mesh(name, bm, mat, parent=None, uv_mode=None, uv_scale=1.0, loc=(0, 0, 0)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if uv_mode == "cyl":
        uv_l = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            us, vs = [], []
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                u = (math.atan2(v.x, -v.y) / math.tau + 0.5) * uv_scale
                us.append(u)
                vs.append((v.z + 0.5) * uv_scale)
            if max(us) - min(us) > uv_scale * 0.5:
                us = [u + uv_scale if u < uv_scale * 0.5 else u for u in us]
            for idx, li in enumerate(poly.loop_indices):
                uv_l.data[li].uv = (us[idx], vs[idx])
    elif uv_mode == "box":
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
    elif uv_mode == "face_front":
        uv_l = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                u = max(0.02, min(0.98, 0.5 + v.x / 0.62))
                vv = max(0.02, min(0.98, 0.5 + (v.z - 0.48) / 0.66))
                uv_l.data[li].uv = (u, vv)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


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
        rings.append([
            bm.verts.new(p + (n * math.cos((s / segs) * math.tau) + b * math.sin((s / segs) * math.tau)) * r)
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


def add_ellipsoid(bm, center, radii, rot=(0, 0, 0), subdiv=2):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
    rmat = Euler(rot).to_matrix()
    cv, rv = Vector(center), Vector(radii)
    vmap = {v.index: bm.verts.new(cv + rmat @ Vector((v.co.x * rv.x, v.co.y * rv.y, v.co.z * rv.z))) for v in tmp.verts}
    for f in tmp.faces:
        bm.faces.new([vmap[v.index] for v in f.verts]).smooth = True
    tmp.free()


def fur_body_point(a, tz, inset=0.0):
    """Exact parametric point & outward normal on Outa_FurBody torso ovoid (torso-local coords)."""
    w_prof = 1.0 + 0.14 * math.sin((tz + 0.35) * 1.45) - 0.07 * max(0.0, tz)
    r_lat = math.sqrt(max(0.0, 1.0 - tz * tz))
    rx = 0.44 * w_prof - inset
    ry = 0.38 * w_prof - inset
    x = math.sin(a) * r_lat * rx
    y = -math.cos(a) * r_lat * ry
    if -math.cos(a) < -0.45 and 0.0 < tz < 0.75:
        y *= 0.88
    z = tz * 0.72 + (1.24 - 0.95)
    nrm = Vector((math.sin(a) * r_lat / max(0.12, rx), -math.cos(a) * r_lat / max(0.12, ry), tz / 0.72)).normalized()
    return Vector((x, y, z)), nrm


def add_hair_card(bm, uv_l, root, fwd_dir, out_normal, width, length, droop=0.08, curl_arch=0.04, twist=0.0):
    """Curved cupped tapered alpha Hair Card mapped to chestnut Cycles outa_hair_card.png (v=0 root, v=1 tip)."""
    fwd = fwd_dir.normalized()
    side = fwd.cross(out_normal)
    if side.length < 1e-4:
        side = fwd.cross(Vector((1, 0, 0)))
    side.normalize()
    nrm = side.cross(fwd).normalized()
    if nrm.dot(out_normal) < 0:
        nrm = -nrm
        side = -side

    segs_v = 5
    segs_u = 2
    grid = []
    for iv in range(segs_v + 1):
        t = iv / segs_v
        ang = twist * t
        ca, sa = math.cos(ang), math.sin(ang)
        s_rot = side * ca + nrm * sa
        n_rot = -side * sa + nrm * ca
        # Gently tuck root (t=0) slightly inside the fur coat so it emerges like real hair parting out of Shell Fur!
        root_tuck = -0.048 * (1.0 - min(1.0, t / 0.28)) ** 2
        center = (
            root
            + fwd * (t * length)
            + nrm * (math.sin(t * math.pi) * curl_arch + root_tuck)
            + Vector((0, 0, -droop * t * t))
        )
        w = width * (0.72 + 0.28 * min(1.0, t / 0.22)) * (1.0 - 0.26 * t * t)
        row = []
        for iu in range(segs_u + 1):
            u = iu / segs_u
            lat = (u - 0.5) * w
            cup = -0.055 * width * ((u - 0.5) * 2.0) ** 2
            row.append(bm.verts.new(center + s_rot * lat + n_rot * cup))
        grid.append(row)
    for iv in range(segs_v):
        for iu in range(segs_u):
            f = bm.faces.new([grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]])
            f.smooth = True
            f.loops[0][uv_l].uv = (iu / segs_u, iv / segs_v)
            f.loops[1][uv_l].uv = ((iu + 1) / segs_u, iv / segs_v)
            f.loops[2][uv_l].uv = ((iu + 1) / segs_u, (iv + 1) / segs_v)
            f.loops[3][uv_l].uv = (iu / segs_u, (iv + 1) / segs_v)


def count_tris():
    return sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")


def build_outa_v8():
    clear()
    rng = random.Random(20269)

    underfur_m = make_pbr_mat(
        "Outa_Underfur",
        albedo=os.path.join(TEX_V8, "outa_underfur_albedo.jpg"),
        normal=os.path.join(TEX_V8, "outa_underfur_normal.jpg"),
        roughness=0.86,
        normal_str=0.95,
    )
    hair_card_m = make_pbr_mat(
        "Outa_HairCard_Mat",
        albedo=os.path.join(TEX_V8, "outa_hair_card.png"),
        normal=os.path.join(TEX_V8, "outa_hair_card_normal.jpg"),
        roughness=0.52,
        normal_str=1.05,
        alpha_clip=True,
        alpha_cut=0.30,
    )
    brow_core_m = make_pbr_mat("Outa_BrowCore_Mat", base_color=(0.14, 0.068, 0.032), roughness=0.72)
    face_m = make_pbr_mat(
        "Outa_FaceSkin_Mat",
        albedo=os.path.join(TEX_V8, "outa_face_albedo.jpg"),
        normal=os.path.join(TEX_V8, "outa_skin_normal.jpg"),
        roughness=0.48,
        normal_str=0.42,
    )
    skin_m = make_pbr_mat(
        "Outa_Skin_Mat",
        normal=os.path.join(TEX_V8, "outa_skin_normal.jpg"),
        base_color=(0.82, 0.56, 0.42),
        roughness=0.50,
        normal_str=0.40,
    )
    nose_m = make_pbr_mat(
        "Outa_Nose_Mat",
        normal=os.path.join(TEX_V8, "outa_skin_normal.jpg"),
        base_color=(0.84, 0.34, 0.27),
        roughness=0.34,
        normal_str=0.34,
        coat=0.22,
    )
    lip_m = make_pbr_mat("Outa_Lip_Mat", base_color=(0.72, 0.38, 0.30), roughness=0.42, coat=0.18)
    sclera_m = make_pbr_mat("Outa_Sclera_Mat", base_color=(0.98, 0.96, 0.93), roughness=0.10, coat=0.50)
    iris_m = make_pbr_mat("Outa_Iris_Mat", albedo=os.path.join(TEX_V6, "outa_iris_hd.png"), roughness=0.12, coat=0.35)
    # Keep cornea transparently blended in Blender/glTF (never milky grey!) and upgrade to IOR 1.45 clearcoat in Three.js!
    cornea_m = make_pbr_mat(
        "Outa_Cornea_Mat",
        base_color=(1.0, 1.0, 1.0),
        roughness=0.03,
        coat=1.0,
        alpha_blend=True,
        alpha_val=0.04,
    )
    lash_m = make_pbr_mat("Outa_LashLine_Mat", base_color=(0.045, 0.024, 0.018), roughness=0.38)
    tear_m = make_pbr_mat("Outa_Tearline_Mat", base_color=(1.0, 1.0, 1.0), roughness=0.05, coat=1.0)
    mouth_m = make_pbr_mat("Outa_Mouth_Mat", base_color=(0.045, 0.008, 0.010), roughness=0.72)
    tongue_m = make_pbr_mat("Outa_Tongue_Mat", base_color=(0.82, 0.30, 0.30), roughness=0.34, coat=0.32)
    teeth_m = make_pbr_mat("Outa_Teeth_Mat", base_color=(0.98, 0.95, 0.90), roughness=0.20, coat=0.35)
    leather_m = make_pbr_mat(
        "Outa_Leather_Mat",
        albedo=os.path.join(TEX_V8, "outa_leather_albedo.jpg"),
        normal=os.path.join(TEX_V8, "outa_leather_normal.jpg"),
        roughness=0.62,
        normal_str=1.05,
    )

    root = bpy.data.objects.new("Outa_Root", None)
    bpy.context.collection.objects.link(root)

    torso_z = 0.95
    torso = bpy.data.objects.new("Outa_Torso", None)
    torso.parent = root
    torso.location = (0, 0, torso_z)
    bpy.context.collection.objects.link(torso)

    # 1. Smooth ovoid underfur body core (`Outa_FurBody` — targeted by live 20-layer Three.js Shell Fur!)
    bm_core = bmesh.new()
    bmesh.ops.create_uvsphere(bm_core, u_segments=42, v_segments=32, radius=1.0)
    for v in bm_core.verts:
        tz = v.co.z
        w_prof = 1.0 + 0.14 * math.sin((tz + 0.35) * 1.45) - 0.07 * max(0.0, tz)
        x = v.co.x * 0.44 * w_prof
        y = v.co.y * 0.38 * w_prof
        z = tz * 0.72 + (1.24 - torso_z)
        if v.co.y < -0.45 and 0.0 < tz < 0.75:
            y *= 0.88
        v.co = Vector((x, y, z))
    finish_mesh("Outa_FurBody", bm_core, underfur_m, parent=torso, uv_mode="cyl", uv_scale=1.0)

    # 2. Organic deeply-rooted wispy Cycles-baked chestnut Hair Cards (`Outa_HairCards`)
    #    Zero horizontal shingle stripes & zero square chest bib block!
    bm_hc = bmesh.new()
    uv_hc = bm_hc.loops.layers.uv.new("UVMap")

    # (a) Wild shaggy skirt hem — heavily staggered around bottom hip so silhouette is wildly furry!
    for i in range(44):
        a = (i / 44) * math.tau + rng.uniform(-0.10, 0.10)
        tz = rng.uniform(-0.76, -0.34)
        pos, nrm = fur_body_point(a, tz, inset=0.055)
        fwd = Vector((math.sin(a) * rng.uniform(0.18, 0.34), -math.cos(a) * rng.uniform(0.14, 0.28), -0.94)).normalized()
        add_hair_card(
            bm_hc, uv_hc, pos, fwd, nrm,
            width=rng.uniform(0.14, 0.22),
            length=rng.uniform(0.32, 0.48),
            droop=rng.uniform(0.04, 0.08),
            curl_arch=rng.uniform(0.03, 0.065),
            twist=rng.uniform(-0.22, 0.22),
        )

    # (b) Organic staggered mid-body, back & shoulder breakup locks (covers upper back & shoulders evenly!)
    for _ in range(118):
        a = rng.uniform(0.0, math.tau)
        tz = rng.uniform(-0.34, 0.86)
        # Keep face opening clean (front angle around a=0/tau)
        ad = abs(math.atan2(math.sin(a), math.cos(a)))
        if tz > -0.18 and ad < (0.72 + max(0.0, tz) * 0.26):
            continue
        pos, nrm = fur_body_point(a, tz, inset=0.052)
        fwd = Vector((
            math.sin(a) * rng.uniform(0.14, 0.30) + rng.uniform(-0.07, 0.07),
            -math.cos(a) * rng.uniform(0.10, 0.24) + rng.uniform(-0.06, 0.06),
            -0.95,
        )).normalized()
        add_hair_card(
            bm_hc, uv_hc, pos, fwd, nrm,
            width=rng.uniform(0.13, 0.20),
            length=rng.uniform(0.30, 0.46),
            droop=rng.uniform(0.03, 0.07),
            curl_arch=rng.uniform(0.02, 0.055),
            twist=rng.uniform(-0.24, 0.24),
        )

    # (c) Natural face-framing temple/cheek locks curving gently inward along the face oval (no ladder rows!)
    for side in (-1.0, 1.0):
        for k in range(12):
            u = k / 11.0
            a = side * (0.70 + (1.0 - math.sin(u * math.pi)) * 0.08) + rng.uniform(-0.05, 0.05)
            tz = 0.70 - u * 0.90 + rng.uniform(-0.04, 0.04)
            pos, nrm = fur_body_point(a, tz, inset=0.045)
            pos.y = min(pos.y, -0.32 + (1.0 - u) * 0.05)
            fwd = Vector((side * rng.uniform(0.08, 0.26), rng.uniform(-0.18, -0.04), -0.96)).normalized()
            add_hair_card(
                bm_hc, uv_hc, pos, fwd, Vector((side * 0.45, -0.89, 0.08)).normalized(),
                width=rng.uniform(0.10, 0.16),
                length=rng.uniform(0.22, 0.36),
                droop=0.03,
                curl_arch=rng.uniform(0.02, 0.045),
                twist=rng.uniform(-0.18, 0.18),
            )

    # (d) Soft curved chin/chest beard flowing naturally down from jaw (NO flat square bib block!)
    for i in range(16):
        u = (i / 15.0) * 2.0 - 1.0
        bx = u * 0.25 + rng.uniform(-0.02, 0.02)
        bz = 0.18 + (u * u) * 0.08 + rng.uniform(-0.04, 0.04)
        by = -0.375 + (u * u) * 0.045
        fwd = Vector((u * 0.26, -0.18 + rng.uniform(-0.06, 0.06), -0.95)).normalized()
        nrm = Vector((u * 0.35, -0.93, 0.06)).normalized()
        add_hair_card(
            bm_hc, uv_hc, Vector((bx, by, bz)), fwd, nrm,
            width=rng.uniform(0.10, 0.15),
            length=rng.uniform(0.24, 0.38) * (1.08 - abs(u) * 0.22),
            droop=0.035,
            curl_arch=rng.uniform(0.02, 0.045),
            twist=rng.uniform(-0.20, 0.20),
        )

    # (e) Soft forehead hair fringe blending crown cleanly down above the brows!
    for i in range(10):
        u = (i / 9.0) * 2.0 - 1.0
        fx = u * 0.24 + rng.uniform(-0.02, 0.02)
        fz = 0.87 - (u * u) * 0.08 + rng.uniform(-0.02, 0.02)
        fy = -0.255 + (u * u) * 0.08
        fwd = Vector((u * 0.55 + 0.08, -0.36, 0.72)).normalized()
        add_hair_card(
            bm_hc, uv_hc, Vector((fx, fy, fz)), fwd, Vector((u * 0.3, -0.85, 0.4)).normalized(),
            width=rng.uniform(0.11, 0.16),
            length=rng.uniform(0.22, 0.34),
            droop=0.06,
            curl_arch=0.035,
            twist=rng.uniform(-0.15, 0.15),
        )

    # (f) Wild Asymmetric Swept-Up Crown Crest (38 narrow spiky locks matching Cycles portrait!)
    for i in range(38):
        a = rng.uniform(0.0, math.tau)
        rr = rng.uniform(0.02, 0.22)
        ox = math.sin(a) * rr
        oy = -math.cos(a) * rr * 0.84 - 0.02
        oz = 0.84 + rng.uniform(-0.04, 0.06)
        spread = rng.uniform(0.18, 0.78)
        fwd = Vector((
            math.sin(a) * spread + rng.uniform(-0.05, 0.18),
            -math.cos(a) * spread * 0.35 + rng.uniform(0.04, 0.26),
            rng.uniform(0.75, 1.0),
        )).normalized()
        nrm = Vector((math.sin(a), -math.cos(a), 0.35)).normalized()
        add_hair_card(
            bm_hc, uv_hc, Vector((ox, oy, oz)), fwd, nrm,
            width=rng.uniform(0.095, 0.155),
            length=rng.uniform(0.26, 0.50),
            droop=rng.uniform(0.03, 0.09),
            curl_arch=rng.uniform(0.025, 0.055),
            twist=rng.uniform(-0.28, 0.28),
        )

    finish_mesh("Outa_HairCards", bm_hc, hair_card_m, parent=torso)

    # Thick expressive sculpted chestnut eyebrows (textured organic fur arcs — zero scalloped tabs!)
    bm_bc = bmesh.new()
    for s in (-1.0, 1.0):
        pts, rads = [], []
        for k in range(11):
            u = k / 10.0
            bx = s * (0.018 + u * 0.136)
            bz = 0.742 + math.sin(u * math.pi) * 0.028 - u * 0.010
            by = -0.456 + u * u * 0.044
            pts.append(Vector((bx, by, bz)))
            rads.append(0.022 + 0.016 * math.sin(u * math.pi) - u * 0.008)
        add_tube(bm_bc, pts, rads, segs=10)
    finish_mesh("Outa_BrowCore", bm_bc, underfur_m, parent=torso, uv_mode="box", uv_scale=3.2)

    # 3. Continuous Gaussian-Sculpted Expressive Face (zero separate cheek balls!)
    bm_face = bmesh.new()
    bmesh.ops.create_uvsphere(bm_face, u_segments=44, v_segments=34, radius=1.0)
    for v in bm_face.verts:
        p = Vector((v.co.x * 0.31, v.co.y * 0.18 - 0.295, v.co.z * 0.33 + (1.43 - torso_z)))
        if p.y < -0.26:
            for s in (-1.0, 1.0):
                ch = gaussian_3d(p, (s * 0.165, -0.44, 1.38 - torso_z), (0.11, 0.12, 0.095))
                p.y -= ch * 0.052
                p.x += s * ch * 0.026
                orb = gaussian_3d(p, (s * 0.086, -0.44, 1.575 - torso_z), (0.094, 0.12, 0.11))
                p.y += orb * 0.045
            brow = gaussian_3d(p, (0.0, -0.45, 1.71 - torso_z), (0.20, 0.14, 0.055))
            p.y -= brow * 0.040
            m_rec = gaussian_3d(p, (0.0, -0.45, 1.285 - torso_z), (0.165, 0.12, 0.092))
            p.y += m_rec * 0.070
            chin = gaussian_3d(p, (0.0, -0.44, 1.155 - torso_z), (0.125, 0.10, 0.06))
            p.y -= chin * 0.034
        v.co = p
    finish_mesh("Outa_FaceSkin", bm_face, face_m, parent=torso, uv_mode="face_front")

    # Tucked softly rounded ears peeking gently for warm fake-SSS rim backlight!
    for s, side in [(-1, "L"), (1, "R")]:
        bm_e = bmesh.new()
        add_ellipsoid(bm_e, (s * 0.382, -0.04, 1.48 - torso_z), (0.050, 0.070, 0.088), rot=(0, 0, s * -0.18), subdiv=2)
        finish_mesh(f"Outa_Ear_{side}", bm_e, skin_m, parent=torso, uv_mode="box", uv_scale=2.0)

    # Prominent bulbous rosy-coral Pixar nose with nostrils!
    bm_n = bmesh.new()
    bmesh.ops.create_uvsphere(bm_n, u_segments=32, v_segments=24, radius=1.0)
    for v in bm_n.verts:
        p = Vector((v.co.x * 0.142, v.co.y * 0.126 - 0.525, v.co.z * 0.094 + (1.466 - torso_z)))
        for s in (-1.0, 1.0):
            nost = gaussian_3d(p, (s * 0.055, -0.545, 1.392 - torso_z), (0.028, 0.028, 0.022))
            p.z += nost * 0.018
            p.y += nost * 0.014
        v.co = p
    finish_mesh("Outa_Nose", bm_n, nose_m, parent=torso, uv_mode="box", uv_scale=2.5)

    # Joyful deep smile: dark cavity + tapered lips + pink tongue + touching warm ivory tooth arcs!
    bm_mc = bmesh.new()
    add_ellipsoid(bm_mc, (0, -0.402, 1.276 - torso_z), (0.168, 0.048, 0.094), subdiv=2)
    finish_mesh("Outa_MouthCavity", bm_mc, mouth_m, parent=torso)

    bm_lp = bmesh.new()
    l_pts, l_rads = [], []
    for k in range(25):
        a = (k / 24) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        l_pts.append(Vector((ca * 0.178, -0.468 + 0.050 * (ca * ca), 1.280 - torso_z + sa * 0.098 + 0.022 * (ca * ca))))
        l_rads.append(0.015 + 0.011 * abs(sa))
    add_tube(bm_lp, l_pts, l_rads, segs=8, cap=False)
    finish_mesh("Outa_Lips", bm_lp, lip_m, parent=torso)

    bm_tg = bmesh.new()
    add_ellipsoid(bm_tg, (0, -0.448, 1.224 - torso_z), (0.096, 0.048, 0.032), subdiv=2)
    finish_mesh("Outa_Tongue", bm_tg, tongue_m, parent=torso)

    bm_th = bmesh.new()
    for i in range(6):
        u = (i - 2.5) / 2.5
        ang = u * 0.58
        add_ellipsoid(bm_th, (math.sin(ang) * 0.165, -0.468 + (1.0 - math.cos(ang)) * 0.095, 1.345 - torso_z + u * u * 0.010), (0.025 if abs(u) < 0.7 else 0.021, 0.014, 0.024), rot=(0, 0, -ang * 0.75), subdiv=2)
        add_ellipsoid(bm_th, (math.sin(ang * 0.9) * 0.140, -0.466 + (1.0 - math.cos(ang * 0.9)) * 0.085, 1.205 - torso_z + u * u * 0.012), (0.019, 0.013, 0.018), rot=(0, 0, -ang * 0.7), subdiv=2)
    finish_mesh("Outa_Teeth", bm_th, teeth_m, parent=torso)

    # 4. Double-Sphere Pixar Eyes:
    #    Curved spherical-cap Iris conforms directly to sclera radius * 1.028 -> ZERO clipping from any angle!
    for s, side in [(-1, "L"), (1, "R")]:
        ex, ey, ez = s * 0.082, -0.432, 1.575 - torso_z
        srx, sry, srz = 0.088 * 0.98, 0.088 * 0.78, 0.088 * 1.24

        bm_sc = bmesh.new()
        bmesh.ops.create_uvsphere(bm_sc, u_segments=30, v_segments=22, radius=1.0)
        for v in bm_sc.verts:
            v.co = Vector((v.co.x * srx, v.co.y * sry, v.co.z * srz))
        finish_mesh(f"Outa_Sclera_{side}", bm_sc, sclera_m, parent=torso, loc=(ex, ey, ez))

        # Curved front dome cap spanning iris + limbal ring + seamless sclera blend border
        bm_ir = bmesh.new()
        uv_i = bm_ir.loops.layers.uv.new("UVMap")
        nu, nv = 24, 10
        gaze_x = -s * 0.16  # gentle joyful forward-inward focus matching Cycles portrait
        gaze_z = -0.06
        rings = []
        # Center vertex
        cx_ang, cz_ang = gaze_x, gaze_z
        center_v = bm_ir.verts.new(Vector((
            math.sin(cx_ang) * math.cos(cz_ang) * srx * 1.028,
            -math.cos(cx_ang) * math.cos(cz_ang) * sry * 1.028,
            math.sin(cz_ang) * srz * 1.028,
        )))
        max_theta = 0.62  # crisp large expressive chestnut iris!
        for ir in range(1, nv + 1):
            frac = ir / nv
            rad = frac * max_theta
            ring = []
            for iu in range(nu):
                phi = (iu / nu) * math.tau
                ax = gaze_x + math.cos(phi) * rad
                az = gaze_z + math.sin(phi) * rad * 0.86
                vx = math.sin(ax) * math.cos(az) * srx * 1.028
                vy = -math.cos(ax) * math.cos(az) * sry * 1.028
                vz = math.sin(az) * srz * 1.028
                ring.append(bm_ir.verts.new(Vector((vx, vy, vz))))
            rings.append((frac, ring))
        # Center fan
        frac1, r1 = rings[0]
        for iu in range(nu):
            inxt = (iu + 1) % nu
            p0 = (iu / nu) * math.tau
            p1 = (inxt / nu) * math.tau
            f = bm_ir.faces.new([center_v, r1[iu], r1[inxt]])
            f.smooth = True
            f.loops[0][uv_i].uv = (0.5, 0.5)
            f.loops[1][uv_i].uv = (0.5 + math.cos(p0) * frac1 * 0.49, 0.5 + math.sin(p0) * frac1 * 0.49)
            f.loops[2][uv_i].uv = (0.5 + math.cos(p1) * frac1 * 0.49, 0.5 + math.sin(p1) * frac1 * 0.49)
        for ir in range(nv - 1):
            f0, r0 = rings[ir]
            f1, r1 = rings[ir + 1]
            for iu in range(nu):
                inxt = (iu + 1) % nu
                p0 = (iu / nu) * math.tau
                p1 = (inxt / nu) * math.tau
                f = bm_ir.faces.new([r0[iu], r1[iu], r1[inxt], r0[inxt]])
                f.smooth = True
                f.loops[0][uv_i].uv = (0.5 + math.cos(p0) * f0 * 0.49, 0.5 + math.sin(p0) * f0 * 0.49)
                f.loops[1][uv_i].uv = (0.5 + math.cos(p0) * f1 * 0.49, 0.5 + math.sin(p0) * f1 * 0.49)
                f.loops[2][uv_i].uv = (0.5 + math.cos(p1) * f1 * 0.49, 0.5 + math.sin(p1) * f1 * 0.49)
                f.loops[3][uv_i].uv = (0.5 + math.cos(p1) * f0 * 0.49, 0.5 + math.sin(p1) * f0 * 0.49)
        finish_mesh(f"Outa_Iris_{side}", bm_ir, iris_m, parent=torso, loc=(ex, ey, ez))

        # Slightly bulged clear Cornea dome (transparent glossy in glTF; upgraded to IOR 1.45 clearcoat in Three.js!)
        bm_co = bmesh.new()
        bmesh.ops.create_uvsphere(bm_co, u_segments=28, v_segments=20, radius=1.0)
        for v in bm_co.verts:
            v.co = Vector((v.co.x * srx * 1.045, v.co.y * sry * 1.095, v.co.z * srz * 1.040))
        finish_mesh(f"Outa_Cornea_{side}", bm_co, cornea_m, parent=torso, loc=(ex, ey - 0.002, ez))

        # Tight upper lash rim conforming directly to sclera ellipsoid!
        bm_lh = bmesh.new()
        lash_pts = []
        for k in range(15):
            a = math.pi * (0.08 + 0.84 * k / 14)
            lash_pts.append(Vector((
                ex + math.cos(a) * srx * 1.03,
                ey - sry * (0.76 + 0.24 * math.sin(a)) * 1.02,
                ez + 0.008 + math.sin(a) * srz * 0.96,
            )))
        add_tube(bm_lh, lash_pts, [0.0045 + 0.0038 * math.sin((k / 14) * math.pi) for k in range(15)], segs=6)
        finish_mesh(f"Outa_LashLine_{side}", bm_lh, lash_m, parent=torso)

        # Delicate glossy lower wet tearline hugging sclera tightly!
        bm_tl = bmesh.new()
        tl_pts = []
        for k in range(11):
            a = math.pi * (0.16 + 0.68 * k / 10)
            tl_pts.append(Vector((
                ex + math.cos(a) * srx * 0.96,
                ey - sry * (0.72 + 0.26 * math.sin(a)) * 1.02,
                ez - 0.012 - math.sin(a) * srz * 0.84,
            )))
        add_tube(bm_tl, tl_pts, [0.0026] * 11, segs=5)
        finish_mesh(f"Outa_Tearline_{side}", bm_tl, tear_m, parent=torso)

    # 5. Seamless Spindly Arms & 5-Fingered Hands
    #    Keep exact pivot (±0.43, 0, 1.24) for playerController.ts toolSocket, bury shoulder deep inside torso!
    for side, name in [(-1, "Outa_Arm_L"), (1, "Outa_Arm_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.43, 0.0, 1.24)
        bpy.context.collection.objects.link(piv)

        bm_a = bmesh.new()
        hc = Vector((side * 0.18, -0.10, -0.49))
        pts = [
            Vector((-side * 0.16, 0.02, 0.05)),
            Vector((-side * 0.03, 0.0, -0.02)),
            Vector((side * 0.09, -0.02, -0.20)),
            Vector((side * 0.15, -0.06, -0.38)),
            hc,
        ]
        add_tube(bm_a, pts, [0.072, 0.062, 0.050, 0.046, 0.052], segs=12)
        add_ellipsoid(bm_a, hc + Vector((0, -0.005, -0.022)), (0.062, 0.044, 0.070), subdiv=2)
        for fi in range(4):
            u = (fi - 1.5) / 1.5
            fx = side * (-u * 0.036)
            fl = 0.086 - abs(u) * 0.012
            add_tube(bm_a, [
                hc + Vector((fx, -0.008, -0.058)),
                hc + Vector((fx * 0.92, -0.042, -0.058 - fl * 0.55)),
                hc + Vector((fx * 0.72, -0.055, -0.058 - fl)),
            ], [0.016, 0.014, 0.011], segs=7)
        add_tube(bm_a, [
            hc + Vector((-side * 0.046, -0.018, -0.016)),
            hc + Vector((-side * 0.078, -0.050, -0.062)),
        ], [0.020, 0.015], segs=7)
        finish_mesh(f"{name}_Mesh", bm_a, skin_m, parent=piv, uv_mode="box", uv_scale=2.0)

    # 6. Articulated Legs, 5-Toed Feet & Snug Worn-Leather Gladiator Sandals!
    for side, name in [(-1, "Outa_Leg_L"), (1, "Outa_Leg_R")]:
        piv = bpy.data.objects.new(name, None)
        piv.parent = root
        piv.location = (side * 0.175, 0.0, 0.72)
        bpy.context.collection.objects.link(piv)

        bm_l = bmesh.new()
        add_tube(bm_l, [Vector((0, 0, 0)), Vector((0, 0.015, -0.24)), Vector((0, -0.01, -0.54))], [0.066, 0.051, 0.046], segs=12)
        add_ellipsoid(bm_l, (0, -0.115, -0.565), (0.122, 0.215, 0.076), subdiv=2)
        for ti in range(5):
            tx = -side * (0.074 - ti * 0.036)
            tr = 0.035 if ti == 0 else (0.026 - ti * 0.002)
            tlen = -0.326 if ti == 0 else (-0.312 + ti * 0.008)
            add_tube(bm_l, [Vector((tx, -0.220, -0.585)), Vector((tx, tlen, -0.595))], [tr * 1.05, tr * 0.88], segs=8)
        finish_mesh(f"{name}_Skin", bm_l, skin_m, parent=piv, uv_mode="box", uv_scale=2.0)

        bm_s = bmesh.new()
        add_ellipsoid(bm_s, (0, -0.120, -0.635), (0.130, 0.226, 0.026), subdiv=2)
        for rz, rr, tilt in [(-0.56, 0.050, 0.014), (-0.50, 0.051, -0.016), (-0.44, 0.053, 0.015), (-0.38, 0.054, -0.014)]:
            ring_pts = [
                Vector((math.cos((k / 14) * math.tau) * rr, math.sin((k / 14) * math.tau) * rr - 0.002, rz + tilt * math.sin(k / 14 * math.tau)))
                for k in range(15)
            ]
            add_tube(bm_s, ring_pts, [0.014] * 15, segs=6, cap=False)
        add_tube(bm_s, [Vector((-0.118, -0.175, -0.618)), Vector((0, -0.188, -0.508)), Vector((0.118, -0.175, -0.618))], [0.017, 0.019, 0.017], segs=7)
        add_tube(bm_s, [Vector((side * 0.018, 0.052, -0.44)), Vector((side * 0.095, 0.125, -0.54))], [0.011, 0.007], segs=5)
        add_tube(bm_s, [Vector((-side * 0.012, 0.054, -0.47)), Vector((-side * 0.082, 0.115, -0.57))], [0.010, 0.006], segs=5)
        finish_mesh(f"{name}_Sandals", bm_s, leather_m, parent=piv, uv_mode="box", uv_scale=3.0)

    total_tris = count_tris()
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    kwargs = dict(
        filepath=OUT_GLB,
        export_format="GLB",
        export_apply=False,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs, export_jpeg_quality=82)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
    print(f"[OUTA V8 GLB] tris={total_tris} | size={os.path.getsize(OUT_GLB)//1024} KB -> {OUT_GLB}")

    # Eevee verification renders (front, close, back) before Three.js Shell Fur!
    bpy.ops.object.light_add(type="SUN", location=(3, -5, 5))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(52), 0, math.radians(-22))
    bpy.ops.object.light_add(type="AREA", location=(-3.5, -2.5, 2.5))
    fill = bpy.context.active_object
    fill.data.energy = 110
    fill.data.size = 3.0
    bpy.ops.object.light_add(type="AREA", location=(0, 3.8, 3.0))
    rim = bpy.context.active_object
    rim.data.energy = 150
    rim.data.size = 2.5
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.18, 0.25, 0.22, 1.0)
        bg.inputs["Strength"].default_value = 0.65
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    bpy.context.scene.camera = cam
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512
    sc.render.resolution_y = 640
    for fname, loc, rot in [
        ("outa_v8_eevee_front.png", (0.0, -3.55, 1.16), (math.radians(87), 0, 0)),
        ("outa_v8_eevee_close.png", (0.34, -1.78, 1.50), (math.radians(88), 0, math.radians(11))),
        ("outa_v8_eevee_back.png", (0.45, 3.25, 1.25), (math.radians(85), 0, math.radians(172))),
    ]:
        cam.location = loc
        cam.rotation_euler = rot
        sc.render.filepath = os.path.join(VERIFY_DIR, fname)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_outa_v8()
