"""
PASS 1 — Geometry, Subdivision Surface (2 viewport / 3 render), Pixar Stylized Proportions,
Continuous Sculpted Face/Cheeks/Nostrils/Smile (no separate cheek balls!), Lush Eyelid Folds,
Double-Sphere Transparent Cornea Eyes + Tearline Wetness + Upper Lash Line,
Seamless Tapered Hands/Fingers & Snug Gladiator Leather Sandals, Clean Named Collections.

Saves: assets_src/outa_pass1.blend
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
OUT_BLEND = os.path.join(REPO, "assets_src", "outa_pass1.blend")


def make_col(name, parent=None):
    col = bpy.data.collections.new(name)
    if parent:
        parent.children.link(col)
    else:
        bpy.context.scene.collection.children.link(col)
    return col


def link_to_col(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def apply_subsurf_and_smooth(obj, vp_lvl=2, ren_lvl=3):
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = True
    mod = obj.modifiers.new("Subsurf_Pixar", type="SUBSURF")
    mod.levels = vp_lvl
    mod.render_levels = ren_lvl
    mod.quality = 3


def create_obj_from_bm(name, bm, col, parent=None, subsurf=True, vp_lvl=2, ren_lvl=3):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_to_col(obj, col)
    if parent:
        obj.parent = parent
    if subsurf:
        apply_subsurf_and_smooth(obj, vp_lvl, ren_lvl)
    else:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj


def add_tube(bm, pts, radii, segs=12, cap=True):
    rings = []
    prev_t = None
    ref_up = Vector((1, 0, 0))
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
            b = t.cross(n).normalized()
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
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
            f.smooth = True
    if cap:
        bm.faces.new(rings[0][::-1]).smooth = True
        bm.faces.new(rings[-1]).smooth = True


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


def build_uv_sphere(name, radius, scale_vec, loc, col, parent, segs=36, rings=26, vp_lvl=1, ren_lvl=2):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale_vec[0], v.co.y * scale_vec[1], v.co.z * scale_vec[2]))
    obj = create_obj_from_bm(name, bm, col, parent=parent, subsurf=True, vp_lvl=vp_lvl, ren_lvl=ren_lvl)
    obj.location = loc
    return obj


def gaussian_3d(p, center, sigma):
    dx = (p.x - center[0]) / sigma[0]
    dy = (p.y - center[1]) / sigma[1]
    dz = (p.z - center[2]) / sigma[2]
    return math.exp(-0.5 * (dx * dx + dy * dy + dz * dz))


def build_pass1():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    col_body = make_col("Outa_Body")
    col_eyes = make_col("Outa_Eyes")
    col_props = make_col("Outa_Props")
    col_emit = make_col("Outa_Hair_Emitters")

    # Root Hierarchy
    root = bpy.data.objects.new("Outa_Hero_Root", None)
    link_to_col(root, col_body)

    # Focus Target empty right on Outa's front corneal plane between irises (for 85mm f/2.8 DoF)
    focus = bpy.data.objects.new("Outa_Focus_Target", None)
    focus.location = (0.0, -0.52, 1.565)
    focus.parent = root
    link_to_col(focus, col_eyes)

    # 1. Plump stylized ovoid body/head core (larger expressive upper head, cozy torso!)
    bm_core = bmesh.new()
    bmesh.ops.create_uvsphere(bm_core, u_segments=36, v_segments=28, radius=1.0)
    for v in bm_core.verts:
        tz = v.co.z
        w_prof = 1.0 + 0.14 * math.sin((tz + 0.35) * 1.45) - 0.07 * max(0.0, tz)
        x = v.co.x * 0.44 * w_prof
        y = v.co.y * 0.38 * w_prof
        z = tz * 0.72 + 1.24
        if v.co.y < -0.45 and 0.0 < tz < 0.75:
            y *= 0.88
        v.co = Vector((x, y, z))
    create_obj_from_bm("Outa_Body_Core", bm_core, col_body, parent=root)

    # 2. Separate Grooming Emitter Meshes (kept hidden in final Cycles render, used for viewport/reference)
    bm_fe = bmesh.new()
    bmesh.ops.create_uvsphere(bm_fe, u_segments=32, v_segments=24, radius=1.0)
    for v in bm_fe.verts:
        tz = v.co.z
        w_prof = 1.0 + 0.14 * math.sin((tz + 0.35) * 1.45) - 0.07 * max(0.0, tz)
        v.co = Vector((v.co.x * 0.445 * w_prof, v.co.y * 0.385 * w_prof, tz * 0.72 + 1.24))
    del_faces = [
        f for f in bm_fe.faces
        if f.calc_center_median().y < -0.25 and 1.18 < f.calc_center_median().z < 1.69 and abs(f.calc_center_median().x) < 0.255
    ]
    bmesh.ops.delete(bm_fe, geom=del_faces, context="FACES")
    create_obj_from_bm("Outa_Fur_Emitter", bm_fe, col_emit, parent=root, subsurf=False)

    bm_ce = bmesh.new()
    bmesh.ops.create_uvsphere(bm_ce, u_segments=20, v_segments=14, radius=1.0)
    for v in bm_ce.verts:
        v.co = Vector((v.co.x * 0.27, v.co.y * 0.25 - 0.02, v.co.z * 0.22 + 1.80))
    del_c = [f for f in bm_ce.faces if f.calc_center_median().z < 1.80]
    bmesh.ops.delete(bm_ce, geom=del_c, context="FACES")
    create_obj_from_bm("Outa_Crown_Emitter", bm_ce, col_emit, parent=root, subsurf=False)

    # 3. CONTINUOUS SCULPTED EXPRESSIVE FACE (zero separate cheek ball seams!)
    bm_face = bmesh.new()
    bmesh.ops.create_uvsphere(bm_face, u_segments=48, v_segments=38, radius=1.0)
    for v in bm_face.verts:
        # Start from smooth Pixar oval head-front mask
        p = Vector((v.co.x * 0.33, v.co.y * 0.19 - 0.295, v.co.z * 0.34 + 1.43))
        if p.y < -0.26:
            # Smooth plump rosy cheeks integrated seamlessly into skin volume!
            for s in (-1.0, 1.0):
                ch = gaussian_3d(p, (s * 0.17, -0.44, 1.38), (0.115, 0.12, 0.095))
                p.y -= ch * 0.055
                p.x += s * ch * 0.028
                # Gentle soft orbital recess so large oval eyes nestle organically
                orb = gaussian_3d(p, (s * 0.088, -0.44, 1.575), (0.095, 0.12, 0.11))
                p.y += orb * 0.048
            # Warm raised brow ridge framing thick eyebrows
            brow = gaussian_3d(p, (0.0, -0.45, 1.71), (0.20, 0.14, 0.055))
            p.y -= brow * 0.042
            # Subtle mouth opening recess behind lips & teeth so grin has deep cozy cavity!
            m_rec = gaussian_3d(p, (0.0, -0.45, 1.285), (0.165, 0.12, 0.092))
            p.y += m_rec * 0.072
            # Soft rounded chin cushion below lower lip
            chin = gaussian_3d(p, (0.0, -0.44, 1.155), (0.125, 0.10, 0.06))
            p.y -= chin * 0.036
        v.co = p
    create_obj_from_bm("Outa_Face_Mask", bm_face, col_body, parent=root)

    # Rounded sculpted ears peeking softly through side fur (for warm SSS rim backlight!)
    for s, side in [(-1, "L"), (1, "R")]:
        bm_e = bmesh.new()
        add_ellipsoid(bm_e, (s * 0.425, -0.05, 1.48), (0.065, 0.085, 0.110), rot=(0, 0, s * -0.16), subdiv=3)
        for v in bm_e.verts:
            # Soft inner ear concha hollow facing slightly forward
            concha = gaussian_3d(v.co, (s * 0.445, -0.095, 1.48), (0.035, 0.038, 0.058))
            v.co.y += concha * 0.018
        create_obj_from_bm(f"Outa_Ear_{side}", bm_e, col_body, parent=root)

    # Prominent bulbous rosy-coral Pixar nose with cute subtle nostrils underneath!
    bm_n = bmesh.new()
    bmesh.ops.create_uvsphere(bm_n, u_segments=40, v_segments=30, radius=1.0)
    for v in bm_n.verts:
        p = Vector((v.co.x * 0.146, v.co.y * 0.132 - 0.525, v.co.z * 0.098 + 1.466))
        # Slight soft widening at nostrils + cute gentle droop forward
        p.z -= gaussian_3d(p, (0.0, -0.62, 1.468), (0.10, 0.08, 0.07)) * 0.010
        for s in (-1.0, 1.0):
            nost = gaussian_3d(p, (s * 0.056, -0.545, 1.390), (0.028, 0.028, 0.022))
            p.z += nost * 0.018
            p.y += nost * 0.014
        v.co = p
    create_obj_from_bm("Outa_Nose", bm_n, col_body, parent=root)

    # Wide joyful open smile: dark inner cavity, smoothly sculpted tapered lips, pink tongue & touching tooth arcs!
    bm_mc = bmesh.new()
    add_ellipsoid(bm_mc, (0, -0.400, 1.276), (0.168, 0.048, 0.094), subdiv=2)
    create_obj_from_bm("Outa_Mouth_Cavity", bm_mc, col_body, parent=root)

    bm_lp = bmesh.new()
    l_pts = []
    l_rads = []
    n_lp = 28
    for k in range(n_lp + 1):
        a = (k / n_lp) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        x = ca * 0.178
        # Slight joyful upward smile curve at corners, flush into face mask!
        z = 1.280 + sa * 0.098 + 0.022 * (ca * ca)
        y = -0.468 + 0.050 * (ca * ca)
        # Taper lip thickness naturally at mouth corners so no hard sausage ends!
        r = 0.016 + 0.011 * abs(sa)
        l_pts.append(Vector((x, y, z)))
        l_rads.append(r)
    add_tube(bm_lp, l_pts, l_rads, segs=10, cap=False)
    create_obj_from_bm("Outa_Lips", bm_lp, col_body, parent=root)

    bm_tg = bmesh.new()
    add_ellipsoid(bm_tg, (0, -0.448, 1.224), (0.096, 0.048, 0.032), subdiv=2)
    create_obj_from_bm("Outa_Tongue", bm_tg, col_body, parent=root)

    # Neat rounded Pixar dental arcs (touching gently, curved back along smile!)
    bm_tu = bmesh.new()
    for i in range(6):
        u = (i - 2.5) / 2.5  # -1..1
        ang = u * 0.58
        tx = math.sin(ang) * 0.165
        ty = -0.468 + (1.0 - math.cos(ang)) * 0.095
        tz = 1.345 + (u * u) * 0.010
        tw = 0.024 if abs(u) < 0.7 else 0.020
        add_ellipsoid(bm_tu, (tx, ty, tz), (tw, 0.014, 0.024), rot=(0, 0, -ang * 0.75), subdiv=2)
    create_obj_from_bm("Outa_Teeth_Upper", bm_tu, col_body, parent=root)

    bm_tl = bmesh.new()
    for i in range(6):
        u = (i - 2.5) / 2.5
        ang = u * 0.52
        tx = math.sin(ang) * 0.140
        ty = -0.466 + (1.0 - math.cos(ang)) * 0.085
        tz = 1.205 + (u * u) * 0.012
        add_ellipsoid(bm_tl, (tx, ty, tz), (0.019, 0.013, 0.018), rot=(0, 0, -ang * 0.7), subdiv=2)
    create_obj_from_bm("Outa_Teeth_Lower", bm_tl, col_body, parent=root)

    # 4. PIXAR DOUBLE-SPHERE EYES + FLUSH EYELID FOLDS + LASH LINE + WET TEARLINE MENISCUS!
    for s, side in [(-1, "L"), (1, "R")]:
        ex, ey, ez = s * 0.084, -0.432, 1.575

        # Soft upper & lower eyelid folds hugging eyeball snugly (tapered at corners!)
        bm_el = bmesh.new()
        lid_u = []
        lid_ur = []
        for k in range(15):
            u = k / 14.0
            a = math.pi * (0.06 + 0.88 * u)
            lid_u.append(Vector((
                ex + math.cos(a) * 0.091,
                ey - 0.042 + math.cos(a) * math.cos(a) * 0.020,
                ez + 0.018 + math.sin(a) * 0.106,
            )))
            lid_ur.append(0.008 + 0.011 * math.sin(u * math.pi))
        add_tube(bm_el, lid_u, lid_ur, segs=8)
        lid_d = []
        lid_dr = []
        for k in range(13):
            u = k / 12.0
            a = math.pi * (0.10 + 0.80 * u)
            lid_d.append(Vector((
                ex + math.cos(a) * 0.089,
                ey - 0.044 + math.cos(a) * math.cos(a) * 0.018,
                ez - 0.016 - math.sin(a) * 0.090,
            )))
            lid_dr.append(0.006 + 0.009 * math.sin(u * math.pi))
        add_tube(bm_el, lid_d, lid_dr, segs=8)
        create_obj_from_bm(f"Outa_Eyelid_{side}", bm_el, col_body, parent=root)

        # Crisp dark upper lash/shadow crease right under upper lid edge = instant Pixar eye framing!
        bm_lh = bmesh.new()
        lash_pts = [
            Vector((ex + math.cos(math.pi * (0.10 + 0.80 * k / 12)) * 0.087,
                    ey - 0.064 + math.cos(math.pi * (0.10 + 0.80 * k / 12)) ** 2 * 0.016,
                    ez + 0.016 + math.sin(math.pi * (0.10 + 0.80 * k / 12)) * 0.098))
            for k in range(13)
        ]
        add_tube(bm_lh, lash_pts, [0.0045 + 0.003 * math.sin((k / 12) * math.pi) for k in range(13)], segs=6)
        create_obj_from_bm(f"Outa_LashLine_{side}", bm_lh, col_eyes, parent=root, subsurf=True, vp_lvl=1, ren_lvl=2)

        # Ultra-thin glossy wet tearline meniscus tucked right along lower lid crease!
        bm_tl_m = bmesh.new()
        tl_pts = [
            Vector((ex + math.cos(a) * 0.086, ey - 0.063, ez - 0.014 - math.sin(a) * 0.084))
            for a in [math.pi * (0.14 + 0.72 * k / 10) for k in range(11)]
        ]
        add_tube(bm_tl_m, tl_pts, [0.0048] * 11, segs=6)
        create_obj_from_bm(f"Outa_Tearline_{side}", bm_tl_m, col_eyes, parent=root, subsurf=True, vp_lvl=1, ren_lvl=2)

        # Inner eyeball sclera (oval Pixar silhouette!)
        build_uv_sphere(f"Outa_Sclera_{side}", 0.088, (0.98, 0.78, 1.24), (ex, ey, ez), col_eyes, root)

        # Enlarged expressive inner textured Iris dish oriented forward (-Y) with planar UV!
        bm_ir = bmesh.new()
        bmesh.ops.create_uvsphere(bm_ir, u_segments=32, v_segments=18, radius=0.052)
        uv_l = bm_ir.loops.layers.uv.new("UVMap")
        for v in bm_ir.verts:
            v.co = Vector((v.co.x * 0.96, v.co.y * 0.25, v.co.z * 1.12))
        for f in bm_ir.faces:
            f.smooth = True
            for lp in f.loops:
                vc = lp.vert.co
                lp[uv_l].uv = (0.5 + vc.x / 0.100, 0.5 + vc.z / 0.116)
        iris_obj = create_obj_from_bm(f"Outa_Iris_{side}", bm_ir, col_eyes, parent=root, subsurf=True, vp_lvl=1, ren_lvl=2)
        # Slightly convergent cross-eyed charm (~4% inward) for lively Pixar focus!
        iris_obj.location = (ex * 0.90, ey - 0.068, ez - 0.006)

        # Outer transparent bulged Cornea sphere (Transmission = 1.0, IOR = 1.45 -> razor-sharp catchlights!)
        build_uv_sphere(f"Outa_Cornea_{side}", 0.093, (0.99, 0.87, 1.25), (ex, ey - 0.005, ez), col_eyes, root, segs=40, rings=28)

    # 5. Seamless Spindly Arms & Expressive Sculpted 5-Fingered Hands (matching reference!)
    for s, side in [(-1, "L"), (1, "R")]:
        bm_a = bmesh.new()
        if s == -1:
            # Outa's right arm (screen-left) raised heroically holding gnarled flint spear!
            pts = [
                Vector((-0.34, 0.0, 1.24)),
                Vector((-0.55, -0.09, 1.14)),
                Vector((-0.65, -0.24, 1.28)),
                Vector((-0.64, -0.32, 1.38)),
            ]
            hc = pts[-1]
            add_tube(bm_a, pts, [0.066, 0.050, 0.045, 0.052], segs=12)
            add_ellipsoid(bm_a, hc, (0.062, 0.052, 0.072), rot=(0, math.radians(-12), 0), subdiv=2)
            for fi in range(4):
                fz = 0.042 - fi * 0.027
                add_tube(bm_a, [
                    hc + Vector((-0.036, -0.022, fz)),
                    hc + Vector((0.020, -0.082, fz)),
                    hc + Vector((0.052, -0.042, fz)),
                ], [0.017, 0.015, 0.013], segs=8)
            add_tube(bm_a, [
                hc + Vector((0.044, -0.016, 0.028)),
                hc + Vector((0.036, -0.080, -0.010)),
            ], [0.020, 0.016], segs=8)
        else:
            # Relaxed natural left arm with gently cupped fingers!
            pts = [
                Vector((0.34, 0.0, 1.24)),
                Vector((0.50, -0.02, 1.01)),
                Vector((0.57, -0.08, 0.82)),
                Vector((0.585, -0.10, 0.72)),
            ]
            hc = pts[-1]
            add_tube(bm_a, pts, [0.066, 0.050, 0.044, 0.048], segs=12)
            # Tapered natural palm flowing seamlessly out of wrist!
            add_ellipsoid(bm_a, hc + Vector((0.0, -0.008, -0.032)), (0.058, 0.038, 0.068), rot=(0.12, 0.14, 0), subdiv=2)
            for fi in range(4):
                u = (fi - 1.5) / 1.5
                fx = -u * 0.036
                fl = 0.085 - abs(u) * 0.014
                add_tube(bm_a, [
                    hc + Vector((fx, -0.005, -0.062)),
                    hc + Vector((fx * 0.92, -0.042, -0.062 - fl * 0.55)),
                    hc + Vector((fx * 0.72, -0.058, -0.062 - fl)),
                ], [0.016, 0.014, 0.011], segs=8)
            add_tube(bm_a, [
                hc + Vector((-0.044, -0.018, -0.020)),
                hc + Vector((-0.072, -0.050, -0.065)),
                hc + Vector((-0.066, -0.064, -0.098)),
            ], [0.019, 0.016, 0.013], segs=8)
        create_obj_from_bm(f"Outa_Arm_{side}", bm_a, col_body, parent=root)

    # 6. Articulated Legs, Oversized 5-Toed Feet & SNUG Gladiator Leather Straps!
    for s, side in [(-1, "L"), (1, "R")]:
        x0 = s * 0.172
        bm_l = bmesh.new()
        add_tube(bm_l, [Vector((x0, 0.0, 0.74)), Vector((x0, 0.015, 0.44)), Vector((x0, -0.01, 0.15))], [0.066, 0.051, 0.046], segs=14)
        # Smooth instep flowing into wide Pixar foot!
        add_ellipsoid(bm_l, (x0, -0.115, 0.090), (0.120, 0.215, 0.076), subdiv=2)
        for ti in range(5):
            # Big toe inside (closest to x=0)!
            tx = x0 - s * (0.074 - ti * 0.036)
            tr = 0.035 if ti == 0 else (0.026 - ti * 0.002)
            tlen = -0.326 if ti == 0 else (-0.312 + ti * 0.008)
            add_tube(bm_l, [Vector((tx, -0.220, 0.072)), Vector((tx, tlen, 0.058))], [tr * 1.05, tr * 0.88], segs=9)
        create_obj_from_bm(f"Outa_Leg_{side}", bm_l, col_body, parent=root)

        # Snug gladiator leather sandals hugging ankle & criss-crossing naturally!
        bm_s = bmesh.new()
        add_ellipsoid(bm_s, (x0, -0.120, 0.022), (0.130, 0.226, 0.024), subdiv=2)
        # Tight wrapped ankle bands (radius tightly matches leg thickness ~0.048-0.052!)
        for rz, rr, tilt in [(0.155, 0.050, 0.014), (0.215, 0.051, -0.016), (0.275, 0.053, 0.015), (0.335, 0.054, -0.014)]:
            ring_pts = [
                Vector((x0 + math.cos((k / 16) * math.tau) * rr, math.sin((k / 16) * math.tau) * rr - 0.002, rz + tilt * math.sin(k / 16 * math.tau)))
                for k in range(17)
            ]
            add_tube(bm_s, ring_pts, [0.014] * 17, segs=7, cap=False)
        # Instep bridge strap + loose knotted leather tails on the back of the calf
        add_tube(bm_s, [Vector((x0 - 0.118, -0.175, 0.036)), Vector((x0, -0.188, 0.148)), Vector((x0 + 0.118, -0.175, 0.036))], [0.017, 0.019, 0.017], segs=8)
        add_tube(bm_s, [Vector((x0 + s * 0.018, 0.052, 0.28)), Vector((x0 + s * 0.095, 0.125, 0.18))], [0.011, 0.007], segs=6)
        add_tube(bm_s, [Vector((x0 - s * 0.012, 0.054, 0.25)), Vector((x0 - s * 0.082, 0.115, 0.15))], [0.010, 0.006], segs=6)
        create_obj_from_bm(f"Outa_Sandals_{side}", bm_s, col_props, parent=root)

    # 7. Signature Gnarled Flint Spear held heroically in Outa's right hand (screen-left)!
    spear_piv = bpy.data.objects.new("Outa_Spear_Pivot", None)
    spear_piv.parent = root
    spear_piv.location = (-0.64, -0.34, 1.36)
    spear_piv.rotation_euler = (math.radians(-5), math.radians(8), 0)
    link_to_col(spear_piv, col_props)

    bm_sp = bmesh.new()
    add_tube(bm_sp, [
        Vector((0, 0, -0.84)), Vector((0.02, -0.01, -0.20)),
        Vector((-0.015, 0.02, 0.36)), Vector((0, 0, 0.66)),
    ], [0.032, 0.038, 0.040, 0.034], segs=12)
    create_obj_from_bm("Outa_Spear_Shaft", bm_sp, col_props, parent=spear_piv)

    bm_fl = bmesh.new()
    bmesh.ops.create_cone(bm_fl, cap_ends=True, cap_tris=True, segments=6, radius1=0.135, radius2=0.012, depth=0.48)
    for v in bm_fl.verts:
        v.co = Vector((v.co.x * 1.16, v.co.y * 0.42, v.co.z + 0.87))
    bmesh.ops.bevel(bm_fl, geom=list(bm_fl.edges), offset=0.009, segments=1, affect="EDGES", clamp_overlap=True)
    create_obj_from_bm("Outa_Spear_Flint", bm_fl, col_props, parent=spear_piv, subsurf=False)

    bm_rp = bmesh.new()
    for lz in (0.56, 0.60, 0.64, 0.68):
        ring = [
            Vector((math.cos((k / 14) * math.tau) * 0.055, math.sin((k / 14) * math.tau) * 0.055, lz + 0.010 * k / 14))
            for k in range(15)
        ]
        add_tube(bm_rp, ring, [0.014] * 15, segs=7, cap=False)
    add_tube(bm_rp, [Vector((-0.058, 0, 0.60)), Vector((-0.165, -0.045, 0.43))], [0.011, 0.006], segs=6)
    add_tube(bm_rp, [Vector((-0.048, 0.02, 0.63)), Vector((-0.125, 0.075, 0.47))], [0.010, 0.006], segs=6)
    create_obj_from_bm("Outa_Spear_Rope", bm_rp, col_props, parent=spear_piv)

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"[PASS 1 REFINED COMPLETE] Saved {OUT_BLEND}")


if __name__ == "__main__":
    build_pass1()
