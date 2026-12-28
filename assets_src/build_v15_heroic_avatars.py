"""
V15 Pass 2 — Heroic Zelda: BotW x Pixar Modular Avatars (Blender 4.0.2):
Athletic young-adult ~1:4.8–1:5.0 proportions with seamless shoulders/hips/neck,
zero thigh-poke, lush sculpted hair locks, crisp almond eyes, visible expressive mouth,
closed scarf torus, flush ranger/kimono/explorer layering, and native triplanar UVs.
"""
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, "/home/antigravity/le_voyage_douta/assets_src")
from build_v10_characters import (
    OUT_MODELS, VERIFY_DIR, clear, make_mat, add_ellipsoid, add_uvsphere,
    add_tube, add_lock, add_box, finish_mesh, assign_multi_mesh,
    export_glb, setup_preview_scene, make_empty,
)


def make_heroic_eye(bm_w, bm_i, bm_d, s, shape="round"):
    """Recessed almond-oval Zelda/Pixar eye curved cleanly onto the face."""
    ex, ey, ez = s * 0.048, -0.114, 0.036
    tilt = s * (-0.11 if shape == "sharp" else 0.05 if shape == "happy" else -0.04)
    if shape == "happy":
        pts = [
            Vector((ex - s * 0.024, ey + 0.006, ez - 0.002)),
            Vector((ex, ey - 0.006, ez + 0.011)),
            Vector((ex + s * 0.024, ey + 0.010, ez - 0.002)),
        ]
        add_tube(bm_d, pts, [0.0040, 0.0062, 0.0040], segs=6)
        add_ellipsoid(bm_w, (ex, ey + 0.002, ez - 0.003), (0.022, 0.005, 0.008), rot=(0, tilt, s * 0.14), subdiv=1)
        return

    h_sc = 0.017 if shape == "sharp" else 0.022
    w_sc = 0.026 if shape == "sharp" else 0.027
    add_ellipsoid(bm_w, (ex, ey + 0.003, ez), (w_sc, 0.010, h_sc), rot=(0.04, tilt, s * 0.16), subdiv=2)
    add_ellipsoid(bm_i, (ex - s * 0.002, ey - 0.004, ez - 0.001), (0.0150, 0.006, h_sc * 0.72), rot=(0.04, tilt, s * 0.16), subdiv=2)
    add_ellipsoid(bm_d, (ex - s * 0.002, ey - 0.0075, ez - 0.001), (0.0082, 0.005, h_sc * 0.42), rot=(0.04, tilt, s * 0.16), subdiv=1)
    add_ellipsoid(bm_w, (ex + s * 0.0055, ey - 0.0105, ez + 0.006), (0.0046, 0.003, 0.0046), subdiv=1)
    add_ellipsoid(bm_w, (ex - s * 0.0065, ey - 0.0100, ez - 0.0055), (0.0026, 0.002, 0.0026), subdiv=1)
    lash_pts = [
        Vector((ex - s * 0.027, ey + 0.004, ez - 0.002 + (0.004 if shape == "sharp" else 0.0))),
        Vector((ex - s * 0.007, ey - 0.007, ez + h_sc * 0.90)),
        Vector((ex + s * 0.017, ey - 0.002, ez + h_sc * 0.64)),
        Vector((ex + s * 0.030, ey + 0.008, ez + (0.005 if shape == "sharp" else 0.001))),
    ]
    add_tube(bm_d, lash_pts, [0.0035, 0.0058, 0.0052, 0.0030], segs=6)


def add_hair_cap(bm, z_center=0.102, sx=0.140, sy=0.138, sz=0.134):
    add_uvsphere(bm, (0, 0.014, z_center), (sx, sy, sz), segs=26, rings=18,
                 warp_fn=lambda p: Vector((p.x, p.y, p.z * (0.90 if p.z > 0 else 1.04))))


def add_swept_bangs(bm, spread=1.0):
    """Lush overlapping side-parted locks anchored deep inside the hair cap (zero forehead gaps!)."""
    locks = [
        [(0.01, -0.055, 0.195), (-0.055 * spread, -0.122, 0.135), (-0.118 * spread, -0.106, 0.036)],
        [(0.00, -0.060, 0.198), (0.038 * spread, -0.128, 0.136), (0.095 * spread, -0.112, 0.052)],
        [(0.04, -0.055, 0.190), (0.098 * spread, -0.112, 0.120), (0.128 * spread, -0.082, 0.022)],
        [(-0.058, -0.045, 0.185), (-0.120 * spread, -0.084, 0.106), (-0.134 * spread, -0.048, 0.002)],
        [(-0.025, -0.072, 0.186), (-0.010, -0.136, 0.122), (0.018, -0.128, 0.066)],
        [(-0.042, -0.075, 0.180), (-0.072, -0.132, 0.118), (-0.062, -0.128, 0.068)],
    ]
    for pts in locks:
        add_lock(bm, pts, [0.046, 0.032, 0.008], [0.026, 0.018, 0.006], segs=8)


def add_closed_torus(bm, radius_x, radius_y, z, tube_r, segs_major=28, segs_minor=10):
    """Seamless closed torus ring with zero seam gap."""
    rings = []
    for i in range(segs_major):
        a = i / segs_major * math.tau
        cx, cy = math.sin(a) * radius_x, -math.cos(a) * radius_y
        nx, ny = math.sin(a), -math.cos(a)
        n = Vector((nx, ny, 0)).normalized()
        b = Vector((0, 0, 1))
        center = Vector((cx, cy, z))
        ring = [bm.verts.new(center + (n * math.cos(j / segs_minor * math.tau) + b * math.sin(j / segs_minor * math.tau)) * tube_r)
                for j in range(segs_minor)]
        rings.append(ring)
    for i in range(segs_major):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs_major]
        for j in range(segs_minor):
            jn = (j + 1) % segs_minor
            bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]]).smooth = True


def add_torso_tube(bm, pts, radii, segs=24, cap=True):
    """Vertical-aligned elliptical tube where (rx, ry) are strictly (X width, Y depth)."""
    rings = []
    for p, r in zip(pts, radii):
        pv = Vector(p)
        rx, ry = (r[0], r[1]) if isinstance(r, (tuple, list)) else (r, r)
        ring = [bm.verts.new(pv + Vector((math.cos(s / segs * math.tau) * rx, math.sin(s / segs * math.tau) * ry, 0.0)))
                for s in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    if cap and segs >= 3:
        bm.faces.new(rings[0][::-1]).smooth = True
        bm.faces.new(rings[-1]).smooth = True


def add_ribbon_lock(bm, pts, widths, thicknesses, segs=8):
    """Flat sculpted cape/ribbon/hair strand with width along left-right X and thickness along depth."""
    rings = []
    total = len(pts)
    for i, p in enumerate(pts):
        pv = Vector(p)
        if i == 0:
            t = (Vector(pts[1]) - pv).normalized()
        elif i == total - 1:
            t = (pv - Vector(pts[-2])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        ref = Vector((0, 1, 0)) if abs(t.dot(Vector((0, 1, 0)))) < 0.85 else Vector((0, 0, 1))
        w_ax = t.cross(ref).normalized()
        th_ax = t.cross(w_ax).normalized()
        rx, ry = widths[i], thicknesses[i]
        ring = [bm.verts.new(pv + w_ax * math.cos(s / segs * math.tau) * rx + th_ax * math.sin(s / segs * math.tau) * ry)
                for s in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]).smooth = True
    if segs >= 3:
        bm.faces.new(rings[0][::-1]).smooth = True
        bm.faces.new(rings[-1]).smooth = True


def add_box_uvs_to_all():
    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.data.polygons:
            continue
        me = obj.data
        if not me.uv_layers:
            uv_layer = me.uv_layers.new(name="UVMap")
            for poly in me.polygons:
                n = poly.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for li in poly.loop_indices:
                    v = me.vertices[me.loops[li].vertex_index].co
                    if az >= ax and az >= ay:
                        uv_layer.data[li].uv = (v.x * 2.4, v.y * 2.4)
                    elif ax >= ay:
                        uv_layer.data[li].uv = (v.y * 2.4, v.z * 2.4)
                    else:
                        uv_layer.data[li].uv = (v.x * 2.4, v.z * 2.4)


def build_heroic_v15():
    clear()
    m_skin = make_mat("Mii_Mat_Skin", (0.94, 0.76, 0.62), roughness=0.58, sheen=0.22)
    m_hair = make_mat("Mii_Mat_Hair", (0.26, 0.15, 0.09), roughness=0.46, coat=0.14, sheen=0.32)
    m_iris = make_mat("Mii_Mat_Iris", (0.18, 0.56, 0.44), roughness=0.06, coat=1.0)
    m_top = make_mat("Mii_Mat_Top", (0.16, 0.48, 0.34), roughness=0.76, sheen=0.42)
    m_bottom = make_mat("Mii_Mat_Bottom", (0.22, 0.24, 0.28), roughness=0.78, sheen=0.28)
    m_shoes = make_mat("Mii_Mat_Shoes", (0.30, 0.19, 0.12), roughness=0.56)
    m_accent = make_mat("Mii_Mat_Accent", (0.86, 0.66, 0.24), roughness=0.38, metallic=0.38)
    m_white = make_mat("Mii_Mat_White", (0.97, 0.97, 0.98), roughness=0.16, coat=0.68)
    m_dark = make_mat("Mii_Mat_Dark", (0.05, 0.05, 0.06), roughness=0.24)
    m_mouth = make_mat("Mii_Mat_Mouth", (0.64, 0.28, 0.25), roughness=0.48)
    m_leather = make_mat("Mii_Mat_Leather", (0.32, 0.20, 0.12), roughness=0.58)
    m_blush = make_mat("Mii_Mat_Blush", (0.92, 0.62, 0.54), roughness=0.86, sheen=0.18)

    # ===== ATHLETIC YOUNG-ADULT ~1:4.9 PROPORTIONS (Height ~ 1.72 m, Head ~ 0.32 m) =====
    root = make_empty("Mii_Root")
    pelvis = make_empty("Mii_Pelvis", root, (0, 0, 0.89))
    torso = make_empty("Mii_Torso", pelvis, (0, 0, 0.11))
    head = make_empty("Mii_Head", torso, (0, 0, 0.460))

    # Slimmer pelvis tucked cleanly inside tunic/dress/kimono skirts!
    bm_pel = bmesh.new()
    add_uvsphere(bm_pel, (0, 0, -0.02), (0.126, 0.094, 0.096), segs=22, rings=14)
    finish_mesh("Mii_Pelvis_Mesh", bm_pel, m_bottom, parent=pelvis)

    # Sculpted neck + broad trapezius collar blending seamlessly into shoulders
    bm_nk = bmesh.new()
    add_tube(bm_nk, [Vector((0, 0.008, 0.27)), Vector((0, 0.004, 0.37)), Vector((0, 0.0, 0.465))],
             [0.088, 0.056, 0.060], segs=18)
    finish_mesh("Mii_Neck", bm_nk, m_skin, parent=torso)

    # ===== OUTFIT 1: TUNIC =====
    bm_tu_top, bm_tu_acc, bm_tu_lth = bmesh.new(), bmesh.new(), bmesh.new()
    add_torso_tube(bm_tu_top,
             [Vector((0, 0, -0.29)), Vector((0, 0, -0.10)), Vector((0, 0, 0.02)), Vector((0, 0, 0.19)), Vector((0, 0, 0.295)), Vector((0, 0, 0.345))],
             [(0.214, 0.148), (0.172, 0.120), (0.150, 0.108), (0.190, 0.128), (0.212, 0.126), (0.102, 0.088)], segs=24)
    add_ellipsoid(bm_tu_top, (0, 0, 0.265), (0.208, 0.118, 0.068), subdiv=2)
    add_torso_tube(bm_tu_acc, [Vector((0, 0, -0.295)), Vector((0, 0, -0.262))], [(0.218, 0.152), (0.210, 0.146)], segs=24)
    add_torso_tube(bm_tu_acc, [Vector((0, 0, 0.320)), Vector((0, 0, 0.350))], [(0.116, 0.098), (0.104, 0.090)], segs=20)
    add_tube(bm_tu_acc, [Vector((-0.052, -0.094, 0.325)), Vector((0, -0.132, 0.205)), Vector((0.052, -0.094, 0.325))],
             [0.011, 0.012, 0.011], segs=7)
    for lz in (0.195, 0.230, 0.265):
        add_box(bm_tu_acc, (0, -0.134, lz), (0.036, 0.008, 0.007), bevel=0.002, segs=1)
    # Flush diagonal leather bandolier
    add_tube(bm_tu_lth, [Vector((-0.145, -0.062, 0.305)), Vector((-0.06, -0.132, 0.215)), Vector((0.035, -0.134, 0.11)), Vector((0.125, -0.102, -0.01))],
             [0.019, 0.020, 0.020, 0.019], segs=8)
    add_box(bm_tu_acc, (-0.01, -0.144, 0.165), (0.042, 0.014, 0.042), rot=(0, math.radians(45), 0), bevel=0.005, segs=1)
    add_torso_tube(bm_tu_lth, [Vector((0, 0, -0.045)), Vector((0, 0, 0.025))], [(0.162, 0.118), (0.158, 0.116)], segs=24)
    add_box(bm_tu_acc, (0, -0.124, -0.012), (0.064, 0.020, 0.054), bevel=0.008, segs=2)
    for px, rot_y in [(0.164, -0.18), (-0.160, 0.18)]:
        add_box(bm_tu_lth, (px, -0.035, -0.058), (0.054, 0.084, 0.088), rot=(0.06, rot_y, 0), bevel=0.015, segs=2)
        add_box(bm_tu_acc, (px * 1.18, -0.040, -0.048), (0.013, 0.017, 0.017), bevel=0.004, segs=1)
    assign_multi_mesh("Mii_Body_Tunic", [(bm_tu_top, m_top), (bm_tu_acc, m_accent), (bm_tu_lth, m_leather)], parent=torso)

    # ===== OUTFIT 2: DRESS / ROYAL GOWN =====
    bm_dr_top, bm_dr_acc = bmesh.new(), bmesh.new()
    add_torso_tube(bm_dr_top,
             [Vector((0, 0, -0.82)), Vector((0, 0, -0.50)), Vector((0, 0, -0.20)), Vector((0, 0, 0.0)), Vector((0, 0, 0.19)), Vector((0, 0, 0.295)), Vector((0, 0, 0.345))],
             [(0.345, 0.275), (0.285, 0.220), (0.220, 0.165), (0.154, 0.112), (0.186, 0.124), (0.204, 0.122), (0.100, 0.086)], segs=26)
    add_ellipsoid(bm_dr_top, (0, 0, 0.265), (0.204, 0.118, 0.062), subdiv=2)
    for p_i in range(10):
        pa = p_i / 10 * math.tau
        px, py = math.cos(pa), math.sin(pa)
        add_tube(bm_dr_top, [Vector((px * 0.152, py * 0.110, -0.04)), Vector((px * 0.328, py * 0.262, -0.81))], [0.022, 0.042], segs=6)
    add_torso_tube(bm_dr_acc, [Vector((0, 0, -0.045)), Vector((0, 0, 0.022))], [(0.162, 0.120), (0.158, 0.116)], segs=24)
    add_box(bm_dr_acc, (0, -0.126, -0.020), (0.064, 0.018, 0.064), rot=(0, math.radians(45), 0), bevel=0.006, segs=1)
    add_torso_tube(bm_dr_acc, [Vector((0, 0, -0.825)), Vector((0, 0, -0.785))], [(0.352, 0.280), (0.338, 0.270)], segs=26)
    add_torso_tube(bm_dr_acc, [Vector((0, 0, 0.325)), Vector((0, 0, 0.352))], [(0.114, 0.096), (0.102, 0.088)], segs=20)
    assign_multi_mesh("Mii_Body_Dress", [(bm_dr_top, m_top), (bm_dr_acc, m_accent)], parent=torso)

    # ===== OUTFIT 3: ARMOR =====
    bm_ar_top, bm_ar_acc, bm_ar_lth = bmesh.new(), bmesh.new(), bmesh.new()
    add_torso_tube(bm_ar_top, [Vector((0, 0, -0.24)), Vector((0, 0, 0.0)), Vector((0, 0, 0.20)), Vector((0, 0, 0.305)), Vector((0, 0, 0.348))],
             [(0.194, 0.144), (0.158, 0.118), (0.206, 0.138), (0.218, 0.134), (0.104, 0.092)], segs=24)
    add_ellipsoid(bm_ar_top, (0, 0, 0.265), (0.214, 0.126, 0.068), subdiv=2)
    add_box(bm_ar_top, (0, -0.118, 0.165), (0.218, 0.062, 0.232), rot=(0.08, 0, 0), bevel=0.024, segs=2)
    add_box(bm_ar_acc, (0, -0.150, 0.165), (0.028, 0.022, 0.218), bevel=0.006, segs=1)
    for s in (-1, 1):
        add_ellipsoid(bm_ar_acc, (s * 0.205, 0.0, 0.285), (0.088, 0.110, 0.068), rot=(0, s * -0.34, 0), subdiv=2)
        add_ellipsoid(bm_ar_acc, (s * 0.232, 0.0, 0.236), (0.075, 0.096, 0.048), rot=(0, s * -0.45, 0), subdiv=1)
        add_box(bm_ar_acc, (s * 0.168, -0.048, -0.155), (0.102, 0.098, 0.145), rot=(0.06, s * -0.22, 0), bevel=0.015, segs=1)
        for rz in (0.22, 0.10):
            add_ellipsoid(bm_ar_acc, (s * 0.078, -0.150, rz), (0.012, 0.009, 0.012), subdiv=1)
    add_torso_tube(bm_ar_lth, [Vector((0, 0, -0.045)), Vector((0, 0, 0.022))], [(0.172, 0.128), (0.168, 0.126)], segs=22)
    add_box(bm_ar_acc, (0, -0.136, -0.015), (0.076, 0.024, 0.066), bevel=0.008, segs=2)
    assign_multi_mesh("Mii_Body_Armor", [(bm_ar_top, m_top), (bm_ar_acc, m_accent), (bm_ar_lth, m_leather)], parent=torso)

    # ===== OUTFIT 4: RANGER (Flush layered emerald tunic + brown vest + gold clasp + curved wide cloak + quiver!) =====
    bm_rg_top, bm_rg_acc, bm_rg_lth, bm_rg_wh = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    add_torso_tube(bm_rg_top,
             [Vector((0, 0, -0.30)), Vector((0, 0, -0.10)), Vector((0, 0, 0.02)), Vector((0, 0, 0.19)), Vector((0, 0, 0.295)), Vector((0, 0, 0.345))],
             [(0.214, 0.150), (0.174, 0.122), (0.150, 0.108), (0.188, 0.126), (0.210, 0.124), (0.102, 0.088)], segs=24)
    add_ellipsoid(bm_rg_top, (0, 0, 0.265), (0.208, 0.120, 0.066), subdiv=2)
    # Brown leather vest hugs cleanly proud of tunic chest (razor-clean top edge!)
    add_torso_tube(bm_rg_lth,
             [Vector((0, 0, -0.02)), Vector((0, 0, 0.18)), Vector((0, 0, 0.285))],
             [(0.160, 0.118), (0.198, 0.136), (0.194, 0.131)], segs=24)
    # Asymmetric left shoulder leather guard seated cleanly on shoulder
    add_ellipsoid(bm_rg_lth, (-0.186, 0.0, 0.285), (0.074, 0.098, 0.056), rot=(0, 0.32, 0), subdiv=2)
    # Wide flowing back cape pinned behind shoulders
    add_ribbon_lock(bm_rg_top, [(0, 0.105, 0.29), (0, 0.148, 0.06), (0, 0.195, -0.26), (0, 0.230, -0.56)],
                    [0.200, 0.235, 0.260, 0.195], [0.022, 0.022, 0.018, 0.012], segs=8)
    # Flush diagonal strap sitting proudly on the vest front
    add_tube(bm_rg_lth,
             [Vector((0.128, -0.092, 0.286)), Vector((0.052, -0.140, 0.205)), Vector((-0.032, -0.138, 0.105)), Vector((-0.110, -0.108, -0.008))],
             [0.017, 0.019, 0.019, 0.017], segs=8)
    add_ellipsoid(bm_rg_acc, (0, -0.142, 0.268), (0.026, 0.014, 0.026), subdiv=2)
    add_box(bm_rg_acc, (0.010, -0.150, 0.162), (0.034, 0.014, 0.034), rot=(0, math.radians(45), 0), bevel=0.004, segs=1)
    add_torso_tube(bm_rg_lth, [Vector((0, 0, -0.05)), Vector((0, 0, 0.02))], [(0.166, 0.122), (0.162, 0.120)], segs=24)
    add_box(bm_rg_acc, (0, -0.130, -0.015), (0.062, 0.020, 0.050), bevel=0.007, segs=2)
    add_box(bm_rg_lth, (0.168, -0.032, -0.06), (0.052, 0.082, 0.088), rot=(0.06, -0.18, 0), bevel=0.014, segs=2)
    # Quiver + feathered arrows on back
    add_tube(bm_rg_lth, [Vector((-0.08, 0.165, -0.02)), Vector((0.10, 0.175, 0.35))], [0.046, 0.056], segs=10)
    for ox, oy in [(-0.02, 0.01), (0.02, -0.01), (0.0, 0.018)]:
        add_tube(bm_rg_lth, [Vector((0.10 + ox, 0.175 + oy, 0.35)), Vector((0.16 + ox, 0.185 + oy, 0.49))], [0.007, 0.006], segs=5)
        add_ellipsoid(bm_rg_wh, (0.16 + ox, 0.185 + oy, 0.47), (0.020, 0.007, 0.038), rot=(0, -0.35, 0), subdiv=1)
    assign_multi_mesh("Mii_Body_Ranger", [(bm_rg_top, m_top), (bm_rg_acc, m_accent), (bm_rg_lth, m_leather), (bm_rg_wh, m_white)], parent=torso)

    # ===== OUTFIT 5: KIMONO / SAMOURAÏ (Prominent crossed lapels, broad Obi, samurai lamellar plates!) =====
    bm_km_top, bm_km_acc, bm_km_bot = bmesh.new(), bmesh.new(), bmesh.new()
    add_torso_tube(bm_km_top,
             [Vector((0, 0, -0.68)), Vector((0, 0, -0.36)), Vector((0, 0, 0.0)), Vector((0, 0, 0.19)), Vector((0, 0, 0.295)), Vector((0, 0, 0.345))],
             [(0.288, 0.226), (0.238, 0.184), (0.160, 0.118), (0.192, 0.128), (0.210, 0.124), (0.102, 0.088)], segs=24)
    add_ellipsoid(bm_km_top, (0, 0, 0.265), (0.208, 0.120, 0.066), subdiv=2)
    # Crossed collar lapels seated cleanly proud of chest curve (-0.128)!
    add_tube(bm_km_acc, [Vector((-0.072, -0.098, 0.335)), Vector((-0.020, -0.138, 0.21)), Vector((0.062, -0.132, 0.048))], [0.020, 0.022, 0.018], segs=8)
    add_tube(bm_km_acc, [Vector((0.072, -0.098, 0.335)), Vector((0.018, -0.134, 0.22)), Vector((-0.036, -0.132, 0.125))], [0.019, 0.020, 0.016], segs=8)
    add_torso_tube(bm_km_acc, [Vector((0, 0, -0.085)), Vector((0, 0, 0.045))], [(0.174, 0.134), (0.170, 0.132)], segs=24)
    add_box(bm_km_acc, (0, 0.162, -0.015), (0.178, 0.068, 0.145), bevel=0.020, segs=2)
    add_torso_tube(bm_km_bot, [Vector((0, 0, -0.035)), Vector((0, 0, 0.0))], [(0.180, 0.138), (0.180, 0.138)], segs=24)
    add_torso_tube(bm_km_acc, [Vector((0, 0, -0.686)), Vector((0, 0, -0.646))], [(0.292, 0.230), (0.284, 0.222)], segs=24)
    # Samurai left lamellar shoulder plates attached flush
    for k, z_p in enumerate((0.295, 0.244, 0.194)):
        add_box(bm_km_bot, (-0.204 - k * 0.012, 0.0, z_p), (0.048, 0.142, 0.042), rot=(0, math.radians(16), 0), bevel=0.008, segs=1)
        add_box(bm_km_acc, (-0.224 - k * 0.012, 0.0, z_p), (0.010, 0.145, 0.010), rot=(0, math.radians(16), 0), bevel=0.002, segs=1)
    assign_multi_mesh("Mii_Body_Kimono", [(bm_km_top, m_top), (bm_km_acc, m_accent), (bm_km_bot, m_bottom)], parent=torso)

    # ===== OUTFIT 6: EXPLORER (Clean tailored jacket, crisp chest pockets, brass buttons & canteen!) =====
    bm_ex_top, bm_ex_acc, bm_ex_lth = bmesh.new(), bmesh.new(), bmesh.new()
    add_torso_tube(bm_ex_top,
             [Vector((0, 0, -0.29)), Vector((0, 0, -0.06)), Vector((0, 0, 0.15)), Vector((0, 0, 0.295)), Vector((0, 0, 0.345))],
             [(0.214, 0.148), (0.168, 0.120), (0.194, 0.132), (0.212, 0.126), (0.102, 0.088)], segs=24)
    add_ellipsoid(bm_ex_top, (0, 0, 0.265), (0.208, 0.120, 0.066), subdiv=2)
    for s in (-1, 1):
        add_box(bm_ex_top, (s * 0.062, -0.128, 0.282), (0.062, 0.018, 0.084), rot=(0.06, s * -0.10, s * 0.18), bevel=0.007, segs=1)
        add_box(bm_ex_lth, (s * 0.082, -0.132, 0.126), (0.066, 0.022, 0.064), rot=(0.04, s * -0.12, 0), bevel=0.006, segs=1)
        add_box(bm_ex_acc, (s * 0.082, -0.144, 0.148), (0.022, 0.008, 0.012), rot=(0.04, s * -0.12, 0), bevel=0.002, segs=1)
    for bz in (0.04, 0.12, 0.20):
        add_ellipsoid(bm_ex_acc, (0, -0.140, bz), (0.013, 0.009, 0.013), subdiv=1)
    add_torso_tube(bm_ex_lth, [Vector((0, 0, -0.05)), Vector((0, 0, 0.02))], [(0.174, 0.128), (0.172, 0.126)], segs=22)
    add_box(bm_ex_acc, (0, -0.140, -0.015), (0.064, 0.022, 0.052), bevel=0.007, segs=2)
    add_ellipsoid(bm_ex_lth, (-0.178, -0.025, -0.065), (0.050, 0.042, 0.058), subdiv=2)
    add_tube(bm_ex_acc, [Vector((-0.180, -0.025, -0.008)), Vector((-0.180, -0.025, 0.022))], [0.016, 0.018], segs=10)
    assign_multi_mesh("Mii_Body_Explorer", [(bm_ex_top, m_top), (bm_ex_acc, m_accent), (bm_ex_lth, m_leather)], parent=torso)

    # ===== SCULPTED YOUNG-ADULT HEADS (Defined gentle jaw, NO childish cheek sticker pills!) =====
    def warp_hero_round(p):
        taper = 1.0 - 0.18 * max(0.0, -p.z) ** 1.3
        chin = 1.0 - 0.14 * max(0.0, -p.z - 0.45) ** 1.4
        cheek = 1.0 + 0.065 * math.exp(-((p.z + 0.08) / 0.25) ** 2) * (1.0 if p.y < 0 else 0.2)
        return Vector((p.x * taper * chin * cheek, p.y, p.z))

    def warp_hero_oval(p):
        taper = 1.0 - 0.24 * max(0.0, -p.z) ** 1.25
        chin = 1.0 - 0.16 * max(0.0, -p.z - 0.42) ** 1.35
        cheek = 1.0 + 0.055 * math.exp(-((p.z + 0.06) / 0.24) ** 2) * (1.0 if p.y < 0 else 0.15)
        return Vector((p.x * taper * chin * cheek, p.y, p.z))

    bm_hr = bmesh.new()
    add_uvsphere(bm_hr, (0, 0, 0.072), (0.128, 0.126, 0.152), segs=32, rings=24, warp_fn=warp_hero_round)
    finish_mesh("Mii_Head_Round", bm_hr, m_skin, parent=head)

    bm_ho = bmesh.new()
    add_uvsphere(bm_ho, (0, 0, 0.072), (0.122, 0.124, 0.160), segs=32, rings=24, warp_fn=warp_hero_oval)
    finish_mesh("Mii_Head_Oval", bm_ho, m_skin, parent=head)

    # Clean empty placeholder keeps Mii_Cheeks node name without childish bright oval pills!
    bm_fr = bmesh.new()
    for s in (-1, 1):
        for fx, fy, fz in [(0.044, -0.114, 0.004), (0.058, -0.109, 0.008), (0.066, -0.104, -0.003)]:
            add_ellipsoid(bm_fr, (s * fx, fy, fz), (0.0032, 0.0018, 0.0032), subdiv=1)
    finish_mesh("Mii_Acc_Freckles", bm_fr, m_leather, parent=head)

    bm_ea_out, bm_ea_in = bmesh.new(), bmesh.new()
    for s in (-1, 1):
        add_lock(bm_ea_out, [(s * 0.116, 0.008, 0.030), (s * 0.152, 0.032, 0.048), (s * 0.174, 0.052, 0.064)],
                 [0.030, 0.020, 0.006], [0.016, 0.011, 0.004], segs=8)
        add_ellipsoid(bm_ea_in, (s * 0.130, 0.010, 0.038), (0.010, 0.014, 0.020), rot=(0.2, s * -0.45, 0), subdiv=1)
    assign_multi_mesh("Mii_Ears", [(bm_ea_out, m_skin), (bm_ea_in, m_blush)], parent=head)

    # ===== 10 LUSH SCULPTED HAIRSTYLES =====
    bm_h1 = bmesh.new()
    add_hair_cap(bm_h1, 0.110, 0.138, 0.136, 0.130)
    add_swept_bangs(bm_h1, 1.05)
    for pts in [
        [(0, -0.01, 0.17), (0, -0.05, 0.24), (0, -0.09, 0.27)],
        [(-0.06, -0.01, 0.16), (-0.11, -0.05, 0.22), (-0.15, -0.08, 0.24)],
        [(0.06, -0.01, 0.16), (0.11, -0.05, 0.22), (0.15, -0.08, 0.24)],
        [(-0.10, 0.04, 0.15), (-0.17, 0.06, 0.19), (-0.21, 0.10, 0.17)],
        [(0.10, 0.04, 0.15), (0.17, 0.06, 0.19), (0.21, 0.10, 0.17)],
        [(0, 0.08, 0.16), (0, 0.15, 0.18), (0, 0.21, 0.11)],
        [(-0.08, 0.10, 0.12), (-0.14, 0.17, 0.07), (-0.17, 0.19, -0.03)],
        [(0.08, 0.10, 0.12), (0.14, 0.17, 0.07), (0.17, 0.19, -0.03)],
        [(0, 0.11, 0.07), (0, 0.17, -0.02), (0, 0.16, -0.10)],
    ]:
        add_lock(bm_h1, pts, [0.054, 0.038, 0.009], [0.036, 0.025, 0.006], segs=8)
    finish_mesh("Mii_Hair_Spiky", bm_h1, m_hair, parent=head)

    bm_h2 = bmesh.new()
    add_hair_cap(bm_h2, 0.110, 0.140, 0.138, 0.132)
    add_swept_bangs(bm_h2, 0.96)
    for s in (-1, 1):
        add_lock(bm_h2, [(s * 0.105, 0.02, 0.14), (s * 0.145, -0.01, 0.03), (s * 0.126, -0.03, -0.075)],
                 [0.052, 0.050, 0.018], [0.068, 0.064, 0.022], segs=9)
    for bx in (-0.08, -0.03, 0.03, 0.08):
        add_ribbon_lock(bm_h2, [(bx, 0.085, 0.13), (bx * 1.08, 0.145, 0.01), (bx * 0.95, 0.132, -0.095)],
                        [0.052, 0.048, 0.024], [0.030, 0.028, 0.016], segs=8)
    finish_mesh("Mii_Hair_Bob", bm_h2, m_hair, parent=head)

    bm_h3, bm_h3_band = bmesh.new(), bmesh.new()
    add_hair_cap(bm_h3, 0.110, 0.138, 0.136, 0.130)
    add_swept_bangs(bm_h3, 1.0)
    add_ribbon_lock(bm_h3, [(0, 0.125, 0.125), (0, 0.195, 0.085), (0, 0.225, -0.05), (0, 0.195, -0.22), (0, 0.155, -0.34)],
                    [0.038, 0.056, 0.060, 0.040, 0.010], [0.036, 0.050, 0.054, 0.035, 0.008], segs=10)
    add_ellipsoid(bm_h3_band, (0, 0.132, 0.125), (0.048, 0.032, 0.044), rot=(0.25, 0, 0), subdiv=2)
    assign_multi_mesh("Mii_Hair_Ponytail", [(bm_h3, m_hair), (bm_h3_band, m_accent)], parent=head)

    bm_h4 = bmesh.new()
    add_hair_cap(bm_h4, 0.112, 0.140, 0.138, 0.132)
    add_swept_bangs(bm_h4, 1.0)
    for bx in (-0.11, -0.055, 0.0, 0.055, 0.11):
        add_ribbon_lock(bm_h4, [(bx, 0.075, 0.12), (bx * 1.15, 0.155, -0.06), (bx * 1.1, 0.185, -0.28), (bx * 0.95, 0.195, -0.44)],
                        [0.056, 0.058, 0.050, 0.018], [0.032, 0.036, 0.030, 0.012], segs=8)
    for s in (-1, 1):
        add_lock(bm_h4, [(s * 0.105, 0.01, 0.12), (s * 0.148, -0.02, -0.08), (s * 0.140, 0.0, -0.24)],
                 [0.044, 0.042, 0.012], [0.052, 0.048, 0.014], segs=8)
    finish_mesh("Mii_Hair_Long", bm_h4, m_hair, parent=head)

    bm_h5 = bmesh.new()
    add_hair_cap(bm_h5, 0.115, 0.144, 0.142, 0.136)
    for k in range(18):
        a = k / 18 * math.tau
        rad = 0.115 if k % 2 == 0 else 0.085
        cz = 0.14 + (0.06 if k % 3 == 0 else 0.0)
        cx, cy = math.cos(a) * rad, math.sin(a) * rad + 0.015
        if cy < -0.07 and cz < 0.17:
            continue
        add_uvsphere(bm_h5, (cx, cy, cz), (0.052, 0.050, 0.050), segs=12, rings=8)
    finish_mesh("Mii_Hair_Curly", bm_h5, m_hair, parent=head)

    bm_h6, bm_h6_b = bmesh.new(), bmesh.new()
    add_hair_cap(bm_h6, 0.108, 0.136, 0.134, 0.128)
    add_swept_bangs(bm_h6, 0.92)
    add_uvsphere(bm_h6, (0, 0.075, 0.232), (0.062, 0.066, 0.056), segs=18, rings=12)
    add_torso_tube(bm_h6_b, [Vector((0, 0.065, 0.192)), Vector((0, 0.072, 0.212))], [0.044, 0.048], segs=16)
    add_tube(bm_h6_b, [Vector((-0.075, 0.075, 0.236)), Vector((0.075, 0.075, 0.236))], [0.008, 0.008], segs=8)
    assign_multi_mesh("Mii_Hair_Bun", [(bm_h6, m_hair), (bm_h6_b, m_accent)], parent=head)

    bm_h7, bm_h7_b = bmesh.new(), bmesh.new()
    add_hair_cap(bm_h7, 0.110, 0.140, 0.138, 0.130)
    add_swept_bangs(bm_h7, 1.0)
    b_pts = [
        Vector((0.095, 0.105, 0.055)),
        Vector((0.132, 0.042, -0.025)),
        Vector((0.148, -0.042, -0.105)),
        Vector((0.144, -0.126, -0.205)),
        Vector((0.126, -0.156, -0.320)),
        Vector((0.118, -0.160, -0.395)),
    ]
    add_tube(bm_h7, b_pts, [0.040, 0.038, 0.035, 0.030, 0.023, 0.011], segs=10)
    for k in range(2):
        tw = []
        for idx, bp in enumerate(b_pts[:-1]):
            t = idx / (len(b_pts) - 2)
            ang = k * math.pi + t * math.pi * 5.0
            tw.append(bp + Vector((math.cos(ang) * 0.012, math.sin(ang) * 0.012, 0)))
        add_tube(bm_h7, tw, [0.025, 0.024, 0.022, 0.018, 0.013], segs=8)
    add_ellipsoid(bm_h7_b, (0.120, -0.158, -0.355), (0.024, 0.022, 0.018), subdiv=1)
    assign_multi_mesh("Mii_Hair_Braid", [(bm_h7, m_hair), (bm_h7_b, m_accent)], parent=head)

    bm_h8 = bmesh.new()
    add_hair_cap(bm_h8, 0.104, 0.128, 0.130, 0.120)
    for pts in [
        [(0, -0.075, 0.195), (0, -0.095, 0.275), (0, -0.065, 0.305)],
        [(0, 0.0, 0.205), (0, 0.005, 0.295), (0, 0.045, 0.320)],
        [(0, 0.075, 0.185), (0, 0.115, 0.255), (0, 0.165, 0.245)],
        [(0, 0.115, 0.115), (0, 0.185, 0.125), (0, 0.225, 0.055)],
    ]:
        add_lock(bm_h8, pts, [0.046, 0.036, 0.012], [0.062, 0.048, 0.014], segs=8)
    finish_mesh("Mii_Hair_Mohawk", bm_h8, m_hair, parent=head)

    bm_h9 = bmesh.new()
    add_hair_cap(bm_h9, 0.112, 0.142, 0.140, 0.134)
    add_swept_bangs(bm_h9, 1.05)
    for bx in (-0.125, -0.065, 0.0, 0.065, 0.125):
        s_off = 0.022 if bx >= 0 else -0.022
        add_ribbon_lock(bm_h9, [
            (bx, 0.068, 0.12),
            (bx * 1.18 + s_off, 0.145, -0.05),
            (bx * 1.06 - s_off, 0.185, -0.22),
            (bx * 1.15 + s_off, 0.195, -0.38),
            (bx * 0.96, 0.205, -0.49),
        ], [0.056, 0.062, 0.054, 0.042, 0.018], [0.034, 0.040, 0.034, 0.026, 0.012], segs=8)
    for s in (-1, 1):
        add_lock(bm_h9, [(s * 0.115, -0.01, 0.10), (s * 0.148, -0.04, -0.06), (s * 0.132, -0.06, -0.22)],
                 [0.042, 0.038, 0.015], [0.050, 0.046, 0.018], segs=8)
    finish_mesh("Mii_Hair_Wavy", bm_h9, m_hair, parent=head)

    # ===== FACIAL FEATURES (Expressive almond eyes + clear proud smile!) =====
    for name, shp in [("Mii_Eyes_Round", "round"), ("Mii_Eyes_Happy", "happy"), ("Mii_Eyes_Sharp", "sharp")]:
        bw, bi, bd = bmesh.new(), bmesh.new(), bmesh.new()
        for s in (-1, 1):
            make_heroic_eye(bw, bi, bd, s, shp)
        assign_multi_mesh(name, [(bw, m_white), (bi, m_iris), (bd, m_dark)], parent=head)

    for bname, thick, arch in [("Mii_Brows_Normal", 0.0080, 0.009), ("Mii_Brows_Thick", 0.0120, 0.006), ("Mii_Brows_Arched", 0.0072, 0.016)]:
        bm_b = bmesh.new()
        for s in (-1, 1):
            pts = [Vector((s * 0.022, -0.120, 0.076)), Vector((s * 0.054, -0.116, 0.076 + arch)), Vector((s * 0.086, -0.098, 0.070))]
            add_tube(bm_b, pts, [thick * 0.9, thick, thick * 0.6], segs=6)
        finish_mesh(bname, bm_b, m_hair, parent=head)

    for nname, nw, ny in [("Mii_Nose_Button", 0.011, -0.132), ("Mii_Nose_Pointy", 0.0095, -0.140), ("Mii_Nose_Wide", 0.015, -0.133)]:
        bm_n = bmesh.new()
        add_tube(bm_n, [Vector((0, -0.116, 0.044)), Vector((0, ny + 0.008, 0.014)), Vector((0, ny, -0.002))], [0.0085, nw * 0.8, nw], segs=10)
        finish_mesh(nname, bm_n, m_skin, parent=head)

    # Clear slim subtle mouths proud of the chin curve!
    bm_ms = bmesh.new()
    add_tube(bm_ms, [Vector((-0.025, -0.107, -0.027)), Vector((0, -0.119, -0.034)), Vector((0.025, -0.107, -0.027))], [0.0028, 0.0044, 0.0028], segs=7)
    finish_mesh("Mii_Mouth_Smile", bm_ms, m_mouth, parent=head)
    bm_mo = bmesh.new()
    add_ellipsoid(bm_mo, (0, -0.117, -0.033), (0.020, 0.007, 0.012), subdiv=2)
    finish_mesh("Mii_Mouth_Open", bm_mo, m_mouth, parent=head)
    bm_mn = bmesh.new()
    add_tube(bm_mn, [Vector((-0.022, -0.114, -0.031)), Vector((0.022, -0.114, -0.031))], [0.0034, 0.0034], segs=6)
    finish_mesh("Mii_Mouth_Neutral", bm_mn, m_mouth, parent=head)

    # ===== BEARDS (Tightly contoured along tapered young-adult jaw!) =====
    bm_bd = bmesh.new()
    add_tube(bm_bd, [Vector((-0.080, -0.014, -0.004)), Vector((-0.062, -0.068, -0.050)), Vector((0, -0.086, -0.064)),
                     Vector((0.062, -0.068, -0.050)), Vector((0.080, -0.014, -0.004))],
             [0.010, 0.016, 0.020, 0.016, 0.010], segs=8)
    add_tube(bm_bd, [Vector((-0.032, -0.104, -0.017)), Vector((0, -0.117, -0.013)), Vector((0.032, -0.104, -0.017))],
             [0.0068, 0.0085, 0.0068], segs=6)
    finish_mesh("Mii_Acc_Beard", bm_bd, m_hair, parent=head)

    bm_bl, bm_bl_c = bmesh.new(), bmesh.new()
    add_tube(bm_bl, [Vector((-0.080, -0.014, -0.004)), Vector((-0.062, -0.072, -0.052)), Vector((0, -0.090, -0.070)),
                     Vector((0.062, -0.072, -0.052)), Vector((0.080, -0.014, -0.004))],
             [0.014, 0.022, 0.026, 0.022, 0.014], segs=8)
    add_ribbon_lock(bm_bl, [(0, -0.088, -0.068), (0, -0.102, -0.180), (0, -0.094, -0.278)], [0.044, 0.034, 0.012], [0.032, 0.024, 0.010], segs=8)
    add_ellipsoid(bm_bl_c, (0, -0.098, -0.200), (0.028, 0.024, 0.018), subdiv=1)
    assign_multi_mesh("Mii_Acc_BeardLong", [(bm_bl, m_hair), (bm_bl_c, m_accent)], parent=head)

    # ===== 6 HEAD ACCESSORIES =====
    bm_gl = bmesh.new()
    for s in (-1, 1):
        pts = [Vector((s * 0.048 + math.cos(k / 16 * math.tau) * 0.032, -0.130, 0.036 + math.sin(k / 16 * math.tau) * 0.025)) for k in range(17)]
        add_tube(bm_gl, pts, [0.0042] * 17, segs=6, cap=False)
        add_tube(bm_gl, [Vector((s * 0.078, -0.128, 0.038)), Vector((s * 0.124, 0.010, 0.048))], [0.0038, 0.0038], segs=5)
    add_tube(bm_gl, [Vector((-0.016, -0.131, 0.038)), Vector((0.016, -0.131, 0.038))], [0.0038, 0.0038], segs=5)
    finish_mesh("Mii_Acc_Glasses", bm_gl, m_accent, parent=head)

    bm_hb, bm_hb_g = bmesh.new(), bmesh.new()
    add_closed_torus(bm_hb, 0.140, 0.138, 0.112, 0.015, segs_major=28, segs_minor=8)
    add_ribbon_lock(bm_hb, [(0.018, 0.145, 0.112), (0.068, 0.195, 0.05), (0.092, 0.225, -0.05)], [0.015, 0.013, 0.006], [0.005, 0.005, 0.003], segs=5)
    add_ribbon_lock(bm_hb, [(-0.018, 0.145, 0.112), (-0.056, 0.188, 0.04), (-0.075, 0.205, -0.06)], [0.015, 0.013, 0.006], [0.005, 0.005, 0.003], segs=5)
    add_box(bm_hb_g, (0, -0.138, 0.112), (0.028, 0.012, 0.028), rot=(0, math.radians(45), 0), bevel=0.004, segs=1)
    assign_multi_mesh("Mii_Acc_Headband", [(bm_hb, m_accent), (bm_hb_g, m_white)], parent=head)

    bm_ht, bm_ht_b, bm_ht_f = bmesh.new(), bmesh.new(), bmesh.new()
    add_uvsphere(bm_ht, (0, 0.012, 0.155), (0.265, 0.245, 0.016), segs=24, rings=8,
                 warp_fn=lambda p: Vector((p.x, p.y, p.z - 0.022 * (p.x ** 2) + 0.020 * (p.y ** 2))))
    add_torso_tube(bm_ht, [Vector((0, 0.012, 0.155)), Vector((0, 0.012, 0.23)), Vector((0, 0.012, 0.285)), Vector((0, 0.012, 0.30))],
                   [(0.144, 0.140), (0.130, 0.126), (0.104, 0.088), (0.060, 0.055)], segs=20)
    add_torso_tube(bm_ht_b, [Vector((0, 0.012, 0.16)), Vector((0, 0.012, 0.188))], [(0.148, 0.144), (0.144, 0.140)], segs=20)
    add_lock(bm_ht_f, [(0.132, 0.018, 0.175), (0.178, 0.065, 0.265), (0.192, 0.125, 0.325)], [0.009, 0.026, 0.007], [0.005, 0.008, 0.003], segs=6)
    assign_multi_mesh("Mii_Acc_Hat", [(bm_ht, m_leather), (bm_ht_b, m_accent), (bm_ht_f, m_top)], parent=head)

    bm_cr, bm_cr_g = bmesh.new(), bmesh.new()
    add_torso_tube(bm_cr, [Vector((0, 0.012, 0.156)), Vector((0, 0.012, 0.204))], [(0.136, 0.132), (0.145, 0.138)], segs=24)
    for k in range(5):
        a = k / 5 * math.tau - math.pi * 0.5
        px, py = math.cos(a) * 0.138, 0.012 + math.sin(a) * 0.130
        tip_h = 0.285 if k == 0 else 0.262
        add_lock(bm_cr, [(px, py, 0.196), (px * 1.04, py, tip_h)], [0.032, 0.008], [0.012, 0.007], segs=6)
        add_ellipsoid(bm_cr, (px * 1.04, py, tip_h + 0.010), (0.014, 0.014, 0.014), subdiv=1)
    add_ellipsoid(bm_cr_g, (0, -0.125, 0.186), (0.022, 0.012, 0.028), subdiv=2)
    assign_multi_mesh("Mii_Acc_Crown", [(bm_cr, m_accent), (bm_cr_g, m_white)], parent=head)

    bm_mk, bm_mk_a, bm_mk_d = bmesh.new(), bmesh.new(), bmesh.new()
    mk_pos = Vector((0.122, -0.072, 0.156))
    mk_rot = (math.radians(-18), math.radians(28), math.radians(-42))
    add_ellipsoid(bm_mk, mk_pos, (0.082, 0.026, 0.088), rot=mk_rot, subdiv=2)
    rm = Euler(mk_rot).to_matrix()
    for s in (-1, 1):
        add_lock(bm_mk, [mk_pos + rm @ Vector((s * 0.044, 0, 0.06)), mk_pos + rm @ Vector((s * 0.066, -0.008, 0.13))],
                 [0.025, 0.006], [0.012, 0.005], segs=5)
        add_ellipsoid(bm_mk_a, mk_pos + rm @ Vector((s * 0.058, -0.010, 0.10)), (0.011, 0.005, 0.020), rot=mk_rot, subdiv=1)
        add_box(bm_mk_d, mk_pos + rm @ Vector((s * 0.032, -0.024, 0.01)), (0.028, 0.008, 0.010), rot=(mk_rot[0], mk_rot[1], mk_rot[2] + s * 0.2), bevel=0.002, segs=1)
    add_box(bm_mk_a, mk_pos + rm @ Vector((0, -0.025, 0.036)), (0.024, 0.008, 0.024), rot=(mk_rot[0], mk_rot[1] + 0.78, mk_rot[2]), bevel=0.003, segs=1)
    assign_multi_mesh("Mii_Acc_Mask", [(bm_mk, m_white), (bm_mk_a, m_accent), (bm_mk_d, m_dark)], parent=head)

    # ===== INDEPENDENT BACK/NECK ACCESSORIES (Seamless closed scarf cowl!) =====
    bm_sc = bmesh.new()
    add_closed_torus(bm_sc, 0.104, 0.092, 0.332, 0.030, segs_major=28, segs_minor=12)
    add_ribbon_lock(bm_sc, [(0.052, 0.090, 0.32), (0.090, 0.168, 0.15), (0.110, 0.205, -0.05)], [0.046, 0.054, 0.042], [0.014, 0.014, 0.010], segs=6)
    finish_mesh("Mii_Back_Scarf", bm_sc, m_accent, parent=torso)

    bm_bp, bm_bp_a, bm_bp_t = bmesh.new(), bmesh.new(), bmesh.new()
    add_box(bm_bp, (0, 0.175, 0.12), (0.24, 0.135, 0.28), bevel=0.034, segs=2)
    add_box(bm_bp, (0, 0.242, 0.06), (0.165, 0.048, 0.12), bevel=0.018, segs=1)
    add_box(bm_bp_a, (0, 0.268, 0.085), (0.034, 0.014, 0.034), bevel=0.005, segs=1)
    for s in (-1, 1):
        add_tube(bm_bp, [Vector((s * 0.092, 0.13, 0.26)), Vector((s * 0.108, -0.01, 0.315)), Vector((s * 0.105, -0.13, 0.14))],
                 [0.020, 0.020, 0.018], segs=6)
    add_tube(bm_bp_t, [Vector((-0.145, 0.175, 0.29)), Vector((0.145, 0.175, 0.29))], [0.054, 0.054], segs=14)
    for s in (-1, 1):
        add_tube(bm_bp_a, [Vector((s * 0.085, 0.175, 0.29)), Vector((s * 0.100, 0.175, 0.29))], [0.058, 0.058], segs=14)
    assign_multi_mesh("Mii_Back_Backpack", [(bm_bp, m_leather), (bm_bp_a, m_accent), (bm_bp_t, m_top)], parent=torso)

    # ===== SEAMLESS ATHLETIC ARMS (Seated deeply inside broad X shoulders at x = ±0.186!) =====
    for s, side in [(-1, "L"), (1, "R")]:
        upper = make_empty(f"Mii_Arm_{side}", torso, (s * 0.186, 0, 0.280))
        bm_u_sl, bm_u_cuff = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_u_sl, (s * -0.012, 0, 0.004), (0.074, 0.070, 0.068), subdiv=2)
        add_tube(bm_u_sl, [Vector((0, 0, 0.005)), Vector((s * 0.026, 0.0, -0.225))], [0.064, 0.052], segs=14)
        add_tube(bm_u_cuff, [Vector((s * 0.020, 0.0, -0.186)), Vector((s * 0.029, 0.0, -0.224))], [0.056, 0.054], segs=14)
        assign_multi_mesh(f"Mii_Arm_{side}_Mesh", [(bm_u_sl, m_top), (bm_u_cuff, m_accent)], parent=upper)

        forearm = make_empty(f"Mii_Forearm_{side}", upper, (s * 0.028, 0.0, -0.236))
        bm_f_sk, bm_f_br, bm_f_ac = bmesh.new(), bmesh.new(), bmesh.new()
        add_ellipsoid(bm_f_sk, (0, 0, 0.008), (0.048, 0.046, 0.046), subdiv=2)
        add_tube(bm_f_sk, [Vector((0, 0, 0.006)), Vector((s * 0.012, -0.018, -0.245))], [0.047, 0.037], segs=12)
        add_tube(bm_f_br, [Vector((s * 0.006, -0.009, -0.132)), Vector((s * 0.014, -0.018, -0.242))], [0.048, 0.042], segs=14)
        add_tube(bm_f_ac, [Vector((s * 0.008, -0.012, -0.150)), Vector((s * 0.010, -0.015, -0.168))], [0.050, 0.049], segs=14)
        add_ellipsoid(bm_f_sk, (s * 0.014, -0.022, -0.290), (0.038, 0.027, 0.048), subdiv=2)
        add_ellipsoid(bm_f_sk, (s * -0.012, -0.038, -0.274), (0.015, 0.014, 0.026), rot=(0.45, 0, -s * 0.55), subdiv=1)
        for fi, fx in enumerate((-0.020, -0.006, 0.007, 0.020)):
            add_tube(bm_f_sk, [Vector((s * 0.014 + fx, -0.022, -0.320)), Vector((s * 0.014 + fx * 0.9, -0.036, -0.358 + (0.008 if fi == 3 else 0)))],
                     [0.009, 0.007], segs=6)
        assign_multi_mesh(f"Mii_Forearm_{side}_Mesh", [(bm_f_sk, m_skin), (bm_f_br, m_leather), (bm_f_ac, m_accent)], parent=forearm)

    # ===== TUCKED ATHLETIC LEGS & TALL CUFFED LACED BOOTS (Zero hip poke! Feet sit at z=0.000!) =====
    for s, side in [(-1, "L"), (1, "R")]:
        thigh = make_empty(f"Mii_Leg_{side}", pelvis, (s * 0.078, 0, -0.02))
        bm_th = bmesh.new()
        add_ellipsoid(bm_th, (0, 0, 0.015), (0.074, 0.074, 0.076), subdiv=2)
        add_tube(bm_th, [Vector((0, 0, 0.015)), Vector((0, 0, -0.410))], [0.072, 0.060], segs=12)
        finish_mesh(f"Mii_Leg_{side}_Mesh", bm_th, m_bottom, parent=thigh)

        shin = make_empty(f"Mii_Shin_{side}", thigh, (0, 0, -0.410))
        bm_sh_p, bm_sh_b, bm_sh_la, bm_sh_so = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
        add_ellipsoid(bm_sh_p, (0, 0, 0.0), (0.060, 0.060, 0.060), subdiv=2)
        add_tube(bm_sh_p, [Vector((0, 0, 0.0)), Vector((0, 0, -0.14))], [0.060, 0.054], segs=12)
        # Tall cuffed hero boot (0.89 - 0.02 - 0.410 - 0.460 = 0.000!)
        add_tube(bm_sh_b, [Vector((0, 0, -0.112)), Vector((0, 0, -0.162))], [0.070, 0.072], segs=14)
        add_tube(bm_sh_b, [Vector((0, 0, -0.158)), Vector((0, -0.008, -0.405))], [0.063, 0.056], segs=14)
        add_ellipsoid(bm_sh_b, (0, -0.065, -0.408), (0.062, 0.130, 0.048), subdiv=2)
        for lz, ly in [(-0.192, -0.062), (-0.232, -0.064), (-0.272, -0.063), (-0.312, -0.062), (-0.352, -0.070)]:
            add_box(bm_sh_la, (0, ly, lz), (0.050, 0.012, 0.009), rot=(0, 0.25, 0), bevel=0.002, segs=1)
            add_box(bm_sh_la, (0, ly, lz), (0.050, 0.012, 0.009), rot=(0, -0.25, 0), bevel=0.002, segs=1)
        add_ellipsoid(bm_sh_so, (0, -0.060, -0.445), (0.066, 0.136, 0.018), subdiv=2)
        assign_multi_mesh(f"Mii_Shin_{side}_Mesh", [(bm_sh_p, m_bottom), (bm_sh_b, m_shoes), (bm_sh_la, m_accent), (bm_sh_so, m_dark)], parent=shin)

    add_box_uvs_to_all()
    export_glb(os.path.join(OUT_MODELS, "mii_avatar.glb"))
    render_v15_previews()


def apply_cfg(root_copy, cfg):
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
        elif nm == "Mii_Acc_Crown":
            vis = cfg["acc"] == "crown"
        elif nm == "Mii_Acc_Mask":
            vis = cfg["acc"] == "mask"
        elif nm == "Mii_Back_Scarf":
            vis = cfg.get("back") == "scarf"
        elif nm == "Mii_Back_Backpack":
            vis = cfg.get("back") == "backpack"
        elif nm == "Mii_Acc_Beard":
            vis = cfg.get("beard") == "short"
        elif nm == "Mii_Acc_BeardLong":
            vis = cfg.get("beard") == "long"
        elif nm == "Mii_Acc_Freckles":
            vis = cfg.get("freckles", False)
        o.hide_render = not vis
        o.hide_viewport = not vis
        if o.type == "MESH":
            for i, mat in enumerate(o.data.materials):
                if not mat:
                    continue
                base = mat.name.split(".")[0]
                if base in cfg["colors"]:
                    cmat = mat.copy()
                    cmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*cfg["colors"][base], 1.0)
                    o.data.materials[i] = cmat


def render_v15_previews():
    variants = [
        (-1.62, 0.0, 0.16, dict(head="oval", hair="Braid", eyes="Round", brows="Arched", nose="Pointy", mouth="Smile", outfit="Ranger", acc="none", back="scarf", beard="none", freckles=True, colors={
            "Mii_Mat_Top": (0.14, 0.44, 0.28), "Mii_Mat_Hair": (0.68, 0.30, 0.12), "Mii_Mat_Skin": (0.95, 0.78, 0.64), "Mii_Mat_Accent": (0.78, 0.24, 0.26),
        })),
        (-0.54, 0.0, -0.14, dict(head="oval", hair="Bun", eyes="Sharp", brows="Thick", nose="Pointy", mouth="Neutral", outfit="Kimono", acc="mask", back="none", beard="none", freckles=False, colors={
            "Mii_Mat_Top": (0.14, 0.20, 0.42), "Mii_Mat_Hair": (0.08, 0.08, 0.10), "Mii_Mat_Skin": (0.92, 0.74, 0.58), "Mii_Mat_Accent": (0.86, 0.34, 0.42),
        })),
        (0.54, 0.0, 0.14, dict(head="oval", hair="Wavy", eyes="Round", brows="Arched", nose="Button", mouth="Smile", outfit="Dress", acc="crown", back="none", beard="none", freckles=False, colors={
            "Mii_Mat_Top": (0.44, 0.22, 0.64), "Mii_Mat_Hair": (0.88, 0.82, 0.88), "Mii_Mat_Skin": (0.62, 0.40, 0.28), "Mii_Mat_Accent": (0.96, 0.78, 0.26),
        })),
        (1.62, 0.0, -0.16, dict(head="round", hair="Spiky", eyes="Sharp", brows="Thick", nose="Wide", mouth="Smile", outfit="Explorer", acc="none", back="backpack", beard="short", freckles=False, colors={
            "Mii_Mat_Top": (0.72, 0.46, 0.20), "Mii_Mat_Hair": (0.34, 0.20, 0.10), "Mii_Mat_Skin": (0.86, 0.62, 0.45), "Mii_Mat_Accent": (0.20, 0.60, 0.56),
        })),
    ]
    clear()
    for xpos, ypos, zrot, cfg in variants:
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, "mii_avatar.glb"))
        roots = [o for o in bpy.context.selected_objects if o.parent is None]
        if not roots:
            continue
        r = roots[0]
        r.location = (xpos, ypos, 0)
        r.rotation_euler.z = zrot
        apply_cfg(r, cfg)

    setup_preview_scene((0.0, -8.5, 1.15), (math.radians(88), 0, 0), (1180, 580))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v15_heroic_lineup.png")
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {bpy.context.scene.render.filepath}")

    clear()
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS, "mii_avatar.glb"))
    roots = [o for o in bpy.context.selected_objects if o.parent is None]
    if roots:
        roots[0].rotation_euler.z = 0.18
        apply_cfg(roots[0], variants[0][3])
    setup_preview_scene((0.0, -1.85, 1.44), (math.radians(87), 0, 0), (720, 720))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v15_heroic_closeup.png")
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {bpy.context.scene.render.filepath}")


if __name__ == "__main__":
    build_heroic_v15()
    print("=== V15 PASS 4 HEROIC AVATARS COMPLETE ===")
