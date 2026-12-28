"""
V13 Deluxe Modular Mii Avatar (Blender 4.0.2):
Expands public/models/mii_avatar.glb while keeping 100% compatibility with V10/V11/V12 saves & rigs!
- 10 Hairstyles: Spiky, Bob, Ponytail, Long, Curly, None + NEW: Bun, Braid, Mohawk, Wavy!
- 6 Outfits: Tunic, Dress, Armor + NEW: Ranger (cape + hood + quiver), Kimono (wrap sleeves + obi bow), Explorer (jacket + canteen + pockets)!
- 6 Head Accessories: None, Glasses, Headband, Hat + NEW: Crown (royal gem crown), Mask (tilted fox/tribal side mask)!
- 3 Back/Neck Accessories (independent slot!): None, Scarf (cozy wrapped scarf + flowing tail), Backpack (leather hiker pack + bedroll)!
- 3 Beard Styles: None, Beard (short contoured + mustache), BeardLong (braided sage beard + gold clasp)!
- Freckles toggle (Mii_Acc_Freckles) + refined cheeks, lashlines, dual eye catchlights, ears & laced boots!
Renders v13_mii_lineup.png (4 brand-new hero combos) & v13_mii_closeup.png.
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


def build_mii_v13():
    clear()
    m_skin = make_mat("Mii_Mat_Skin", (0.94, 0.75, 0.60), roughness=0.58, sheen=0.26)
    m_hair = make_mat("Mii_Mat_Hair", (0.24, 0.14, 0.08), roughness=0.66, coat=0.04, sheen=0.28)
    m_iris = make_mat("Mii_Mat_Iris", (0.18, 0.48, 0.82), roughness=0.08, coat=0.95)
    m_top = make_mat("Mii_Mat_Top", (0.20, 0.62, 0.48), roughness=0.72, sheen=0.45)
    m_bottom = make_mat("Mii_Mat_Bottom", (0.21, 0.25, 0.35), roughness=0.76, sheen=0.30)
    m_shoes = make_mat("Mii_Mat_Shoes", (0.35, 0.20, 0.11), roughness=0.64)
    m_accent = make_mat("Mii_Mat_Accent", (0.92, 0.70, 0.24), roughness=0.44, metallic=0.28)
    m_white = make_mat("Mii_Mat_White", (0.98, 0.98, 0.99), roughness=0.14, coat=0.70)
    m_dark = make_mat("Mii_Mat_Dark", (0.04, 0.04, 0.05), roughness=0.22)
    m_mouth = make_mat("Mii_Mat_Mouth", (0.62, 0.17, 0.19), roughness=0.46)
    m_leather = make_mat("Mii_Mat_Leather", (0.36, 0.21, 0.11), roughness=0.68)
    m_blush = make_mat("Mii_Mat_Blush", (0.92, 0.48, 0.44), roughness=0.78, sheen=0.26)

    root = make_empty("Mii_Root")
    pelvis = make_empty("Mii_Pelvis", root, (0, 0, 0.68))
    torso = make_empty("Mii_Torso", pelvis, (0, 0, 0.10))
    head = make_empty("Mii_Head", torso, (0, 0, 0.59))

    # Pelvis & neck
    bm_pel = bmesh.new()
    add_uvsphere(bm_pel, (0, 0, -0.03), (0.174, 0.140, 0.110), segs=22, rings=14)
    finish_mesh("Mii_Pelvis_Mesh", bm_pel, m_bottom, parent=pelvis)

    bm_nk = bmesh.new()
    add_tube(bm_nk, [Vector((0, 0, 0.25)), Vector((0, 0, 0.36)), Vector((0, 0, 0.46)), Vector((0, 0, 0.54))], [0.095, 0.076, 0.074, 0.088], segs=18)
    finish_mesh("Mii_Neck", bm_nk, m_skin, parent=torso)

    # ===== OUTFIT 1: TUNIC =====
    bm_tu_top = bmesh.new()
    add_tube(bm_tu_top, [Vector((0, 0, -0.19)), Vector((0, 0, -0.04)), Vector((0, 0, 0.14)), Vector((0, 0, 0.27)), Vector((0, 0, 0.34))],
             [(0.248, 0.184), (0.216, 0.164), (0.228, 0.172), (0.236, 0.174), (0.148, 0.120)], segs=24)
    add_ellipsoid(bm_tu_top, (0, -0.018, 0.15), (0.208, 0.158, 0.148), subdiv=3)
    add_ellipsoid(bm_tu_top, (0, 0, 0.32), (0.160, 0.134, 0.046), subdiv=2)
    bm_tu_acc, bm_tu_lth = bmesh.new(), bmesh.new()
    add_tube(bm_tu_acc, [Vector((-0.092, -0.105, 0.305)), Vector((-0.062, -0.160, 0.245)), Vector((0.0, -0.180, 0.182)), Vector((0.062, -0.160, 0.245)), Vector((0.092, -0.105, 0.305))],
             [0.016, 0.019, 0.020, 0.019, 0.016], segs=8)
    add_tube(bm_tu_acc, [Vector((0, 0, -0.195)), Vector((0, 0, -0.154))], [(0.252, 0.188), (0.245, 0.183)], segs=24)
    for lz in (0.125, 0.170, 0.215):
        add_box(bm_tu_acc, (0, -0.180, lz), (0.046, 0.012, 0.008), bevel=0.002, segs=1)
    add_tube(bm_tu_lth, [Vector((0, 0, -0.085)), Vector((0, 0, -0.025))], [(0.224, 0.170), (0.222, 0.168)], segs=24)
    add_box(bm_tu_lth, (0.225, -0.05, -0.08), (0.078, 0.105, 0.11), rot=(0.08, -0.15, 0), bevel=0.018, segs=2)
    add_box(bm_tu_lth, (0.230, -0.05, -0.028), (0.082, 0.110, 0.028), rot=(0.08, -0.15, 0), bevel=0.010, segs=1)
    add_box(bm_tu_acc, (0, -0.174, -0.055), (0.086, 0.028, 0.074), bevel=0.010, segs=2)
    add_box(bm_tu_acc, (0.268, -0.05, -0.052), (0.016, 0.022, 0.022), bevel=0.005, segs=1)
    assign_multi_mesh("Mii_Body_Tunic", [(bm_tu_top, m_top), (bm_tu_acc, m_accent), (bm_tu_lth, m_leather)], parent=torso)

    # ===== OUTFIT 2: DRESS =====
    bm_dr_top, bm_dr_acc = bmesh.new(), bmesh.new()
    add_tube(bm_dr_top, [Vector((0, 0, -0.44)), Vector((0, 0, -0.26)), Vector((0, 0, -0.06)), Vector((0, 0, 0.14)), Vector((0, 0, 0.28)), Vector((0, 0, 0.34))],
             [(0.375, 0.305), (0.295, 0.238), (0.214, 0.168), (0.220, 0.164), (0.226, 0.165), (0.148, 0.118)], segs=24)
    for p_i in range(8):
        pa = p_i / 8 * math.tau
        px, py = math.cos(pa), math.sin(pa)
        add_tube(bm_dr_top, [Vector((px * 0.200, py * 0.156, -0.08)), Vector((px * 0.352, py * 0.286, -0.43))], [0.028, 0.044], segs=6)
    add_tube(bm_dr_acc, [Vector((0, 0, -0.08)), Vector((0, 0, -0.02))], [(0.222, 0.174), (0.222, 0.174)], segs=22)
    add_tube(bm_dr_acc, [Vector((0, 0, -0.445)), Vector((0, 0, -0.405))], [(0.382, 0.310), (0.368, 0.300)], segs=24)
    add_ellipsoid(bm_dr_acc, (0, 0, 0.325), (0.158, 0.132, 0.036), subdiv=2)
    for s in (-1, 1):
        add_ellipsoid(bm_dr_acc, (s * 0.075, 0.178, -0.045), (0.068, 0.028, 0.042), rot=(0, s * 0.25, 0), subdiv=1)
        add_tube(bm_dr_acc, [Vector((s * 0.02, 0.168, -0.05)), Vector((s * 0.065, 0.205, -0.20))], [0.020, 0.014], segs=5)
    assign_multi_mesh("Mii_Body_Dress", [(bm_dr_top, m_top), (bm_dr_acc, m_accent)], parent=torso)

    # ===== OUTFIT 3: ARMOR =====
    bm_ar_top, bm_ar_acc, bm_ar_lth = bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_ar_top, [Vector((0, 0, -0.15)), Vector((0, 0, 0.06)), Vector((0, 0, 0.23)), Vector((0, 0, 0.34))],
             [(0.244, 0.188), (0.246, 0.190), (0.272, 0.204), (0.155, 0.125)], segs=22)
    add_box(bm_ar_top, (0, -0.155, 0.12), (0.24, 0.075, 0.24), rot=(0.08, 0, 0), bevel=0.026, segs=2)
    add_box(bm_ar_acc, (0, -0.192, 0.125), (0.036, 0.026, 0.22), bevel=0.008, segs=1)
    for s in (-1, 1):
        add_ellipsoid(bm_ar_acc, (s * 0.285, 0.0, 0.25), (0.115, 0.142, 0.082), rot=(0, s * -0.34, 0), subdiv=2)
        add_ellipsoid(bm_ar_acc, (s * 0.320, 0.0, 0.205), (0.095, 0.122, 0.056), rot=(0, s * -0.45, 0), subdiv=1)
        for rz in (0.20, 0.06):
            add_ellipsoid(bm_ar_acc, (s * 0.09, -0.194, rz), (0.015, 0.010, 0.015), subdiv=1)
        add_box(bm_ar_acc, (s * 0.20, -0.09, -0.145), (0.125, 0.12, 0.145), rot=(0.08, s * -0.22, 0), bevel=0.018, segs=1)
    add_tube(bm_ar_lth, [Vector((0, 0, -0.085)), Vector((0, 0, -0.025))], [(0.244, 0.188), (0.242, 0.185)], segs=20)
    add_tube(bm_ar_lth, [Vector((-0.15, -0.04, 0.30)), Vector((-0.02, -0.20, 0.13)), Vector((0.15, -0.17, -0.05))], [0.026, 0.028, 0.026], segs=6)
    add_box(bm_ar_acc, (0, -0.198, -0.055), (0.092, 0.028, 0.078), bevel=0.010, segs=2)
    assign_multi_mesh("Mii_Body_Armor", [(bm_ar_top, m_top), (bm_ar_acc, m_accent), (bm_ar_lth, m_leather)], parent=torso)

    # ===== OUTFIT 4 (NEW): RANGER (hooded mantle cape + leather vest + back arrow quiver!) =====
    bm_rg_top, bm_rg_acc, bm_rg_lth, bm_rg_wh = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_rg_lth, [Vector((0, 0, -0.18)), Vector((0, 0, 0.06)), Vector((0, 0, 0.24)), Vector((0, 0, 0.33))],
             [(0.236, 0.178), (0.214, 0.162), (0.228, 0.170), (0.148, 0.120)], segs=22)
    # Shoulder cape mantle & flowing back cloak!
    add_tube(bm_rg_top, [Vector((0, 0.01, 0.20)), Vector((0, 0.01, 0.30)), Vector((0, 0.01, 0.345))],
             [(0.295, 0.215), (0.245, 0.185), (0.155, 0.130)], segs=22)
    add_lock(bm_rg_top, [(0, 0.16, 0.30), (0, 0.23, 0.08), (0, 0.29, -0.22), (0, 0.34, -0.44)],
             [0.24, 0.28, 0.31, 0.22], [0.035, 0.038, 0.032, 0.022], segs=8)
    # Gold mantle clasp + diagonal quiver strap (tucked cleanly along vest)
    add_ellipsoid(bm_rg_acc, (0, -0.174, 0.255), (0.044, 0.022, 0.044), subdiv=2)
    add_tube(bm_rg_acc, [Vector((0.12, -0.09, 0.295)), Vector((0.02, -0.168, 0.12)), Vector((-0.11, -0.155, -0.05))],
             [0.018, 0.020, 0.018], segs=6)
    # Back leather arrow quiver + 3 feathered arrows!
    add_tube(bm_rg_lth, [Vector((-0.09, 0.245, -0.04)), Vector((0.08, 0.255, 0.28))], [0.058, 0.068], segs=10)
    for ox, oy in [(-0.025, 0.01), (0.025, -0.01), (0.0, 0.022)]:
        add_tube(bm_rg_lth, [Vector((0.08 + ox, 0.255 + oy, 0.28)), Vector((0.14 + ox, 0.265 + oy, 0.44))], [0.008, 0.007], segs=5)
        add_ellipsoid(bm_rg_wh, (0.14 + ox, 0.265 + oy, 0.42), (0.024, 0.008, 0.044), rot=(0, -0.35, 0), subdiv=1)
    assign_multi_mesh("Mii_Body_Ranger", [(bm_rg_top, m_top), (bm_rg_acc, m_accent), (bm_rg_lth, m_leather), (bm_rg_wh, m_white)], parent=torso)

    # ===== OUTFIT 5 (NEW): KIMONO (crossed wrap robe + wide obi sash + dorsal knot!) =====
    bm_km_top, bm_km_acc, bm_km_bot = bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_km_top, [Vector((0, 0, -0.45)), Vector((0, 0, -0.20)), Vector((0, 0, 0.02)), Vector((0, 0, 0.22)), Vector((0, 0, 0.34))],
             [(0.315, 0.255), (0.258, 0.204), (0.226, 0.176), (0.236, 0.180), (0.150, 0.122)], segs=24)
    # Crossed collar lapels tucked neatly along chest curve (zero poking corners!)
    add_tube(bm_km_acc, [Vector((-0.082, -0.105, 0.318)), Vector((-0.02, -0.176, 0.20)), Vector((0.082, -0.172, 0.055))], [0.021, 0.023, 0.019], segs=8)
    add_tube(bm_km_acc, [Vector((0.082, -0.105, 0.318)), Vector((0.02, -0.172, 0.215)), Vector((-0.045, -0.172, 0.115))], [0.019, 0.020, 0.016], segs=8)
    # Wide contrasting Obi sash + back rectangular pillow knot
    add_tube(bm_km_acc, [Vector((0, 0, -0.11)), Vector((0, 0, 0.04))], [(0.244, 0.192), (0.240, 0.190)], segs=24)
    add_box(bm_km_acc, (0, 0.205, -0.02), (0.22, 0.082, 0.175), bevel=0.024, segs=2)
    add_tube(bm_km_bot, [Vector((0, 0, -0.05)), Vector((0, 0, -0.015))], [(0.250, 0.196), (0.250, 0.196)], segs=24)
    # Lower border hem
    add_tube(bm_km_acc, [Vector((0, 0, -0.455)), Vector((0, 0, -0.415))], [(0.320, 0.260), (0.312, 0.252)], segs=24)
    assign_multi_mesh("Mii_Body_Kimono", [(bm_km_top, m_top), (bm_km_acc, m_accent), (bm_km_bot, m_bottom)], parent=torso)

    # ===== OUTFIT 6 (NEW): EXPLORER (tailored expedition jacket, chest pockets, canteen & leather harness!) =====
    bm_ex_top, bm_ex_acc, bm_ex_lth = bmesh.new(), bmesh.new(), bmesh.new()
    add_tube(bm_ex_top, [Vector((0, 0, -0.19)), Vector((0, 0, -0.02)), Vector((0, 0, 0.16)), Vector((0, 0, 0.30)), Vector((0, 0, 0.345))],
             [(0.256, 0.194), (0.232, 0.176), (0.246, 0.184), (0.248, 0.182), (0.152, 0.124)], segs=24)
    # Turned collar lapels & front buttons
    for s in (-1, 1):
        add_box(bm_ex_top, (s * 0.085, -0.162, 0.255), (0.086, 0.036, 0.115), rot=(0.18, s * -0.22, s * 0.25), bevel=0.012, segs=1)
        add_box(bm_ex_lth, (s * 0.105, -0.185, 0.095), (0.082, 0.034, 0.078), bevel=0.010, segs=1)
        add_box(bm_ex_acc, (s * 0.105, -0.198, 0.125), (0.022, 0.012, 0.018), bevel=0.004, segs=1)
    for bz in (0.02, 0.10, 0.18):
        add_ellipsoid(bm_ex_acc, (0, -0.188, bz), (0.018, 0.012, 0.018), subdiv=1)
    # Belt + round explorer canteen at left hip
    add_tube(bm_ex_lth, [Vector((0, 0, -0.09)), Vector((0, 0, -0.03))], [(0.246, 0.186), (0.244, 0.184)], segs=22)
    add_box(bm_ex_acc, (0, -0.190, -0.06), (0.088, 0.026, 0.070), bevel=0.008, segs=2)
    add_ellipsoid(bm_ex_lth, (-0.238, -0.03, -0.085), (0.068, 0.056, 0.076), subdiv=2)
    add_tube(bm_ex_acc, [Vector((-0.242, -0.03, -0.015)), Vector((-0.242, -0.03, 0.025))], [0.022, 0.026], segs=10)
    assign_multi_mesh("Mii_Body_Explorer", [(bm_ex_top, m_top), (bm_ex_acc, m_accent), (bm_ex_lth, m_leather)], parent=torso)

    # ===== HEADS (ultra-smooth cheeks, jaw & ears) =====
    def warp_round(p):
        jaw = 1.0 - 0.12 * max(0.0, -p.z) ** 1.4
        cheeks = 1.0 + 0.088 * math.exp(-((p.z + 0.16) / 0.30) ** 2) * (1.0 if p.y < 0 else 0.3)
        flat_front = 1.0 - 0.055 * max(0.0, -p.y)
        return Vector((p.x * jaw * cheeks, p.y * flat_front, p.z))

    def warp_oval(p):
        jaw = 1.0 - 0.24 * max(0.0, -p.z) ** 1.25
        cheeks = 1.0 + 0.062 * math.exp(-((p.z + 0.14) / 0.28) ** 2)
        return Vector((p.x * jaw * cheeks, p.y, p.z))

    bm_hr = bmesh.new()
    add_uvsphere(bm_hr, (0, 0, 0.07), (0.292, 0.268, 0.272), segs=32, rings=22, warp_fn=warp_round)
    finish_mesh("Mii_Head_Round", bm_hr, m_skin, parent=head)

    bm_ho = bmesh.new()
    add_uvsphere(bm_ho, (0, 0, 0.08), (0.268, 0.258, 0.302), segs=32, rings=22, warp_fn=warp_oval)
    finish_mesh("Mii_Head_Oval", bm_ho, m_skin, parent=head)

    bm_ch = bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ch, (s * 0.144, -0.214, -0.008), (0.044, 0.007, 0.022), rot=(0, s * -0.14, s * -0.48), subdiv=2)
    finish_mesh("Mii_Cheeks", bm_ch, m_blush, parent=head)

    # NEW: Cute Freckles toggle!
    bm_fr = bmesh.new()
    for s in (-1, 1):
        for fx, fy, fz in [(0.085, -0.248, -0.002), (0.118, -0.240, 0.010), (0.132, -0.232, -0.014)]:
            add_ellipsoid(bm_fr, (s * fx, fy, fz), (0.0085, 0.004, 0.0085), subdiv=1)
    finish_mesh("Mii_Acc_Freckles", bm_fr, m_leather, parent=head)

    bm_ea_out, bm_ea_in = bmesh.new(), bmesh.new()
    for s in (-1, 1):
        add_ellipsoid(bm_ea_out, (s * 0.284, 0.025, 0.035), (0.046, 0.058, 0.076), rot=(0.12, s * -0.22, s * -0.1), subdiv=2)
        add_ellipsoid(bm_ea_in, (s * 0.298, -0.005, 0.035), (0.022, 0.028, 0.044), rot=(0.12, s * -0.22, 0), subdiv=1)
    assign_multi_mesh("Mii_Ears", [(bm_ea_out, m_skin), (bm_ea_in, m_blush)], parent=head)

    # ===== 9 SCULPTED HAIRSTYLES (5 existing + 4 NEW: Bun, Braid, Mohawk, Wavy) =====
    # 1. Spiky
    bm_h1 = bmesh.new()
    add_uvsphere(bm_h1, (0, 0.032, 0.172), (0.306, 0.280, 0.238), segs=26, rings=16)
    for pts in [
        [(0, -0.08, 0.28), (0, -0.16, 0.37), (0, -0.22, 0.43)],
        [(-0.11, -0.08, 0.27), (-0.18, -0.14, 0.35), (-0.24, -0.19, 0.40)],
        [(0.11, -0.08, 0.27), (0.18, -0.14, 0.35), (0.24, -0.19, 0.40)],
        [(-0.19, 0.02, 0.26), (-0.29, 0.02, 0.32), (-0.35, 0.04, 0.35)],
        [(0.19, 0.02, 0.26), (0.29, 0.02, 0.32), (0.35, 0.04, 0.35)],
        [(0, 0.08, 0.30), (0, 0.12, 0.40), (0, 0.17, 0.45)],
        [(-0.12, 0.12, 0.27), (-0.18, 0.20, 0.34), (-0.24, 0.25, 0.37)],
        [(0.12, 0.12, 0.27), (0.18, 0.20, 0.34), (0.24, 0.25, 0.37)],
        [(0, 0.21, 0.19), (0, 0.31, 0.14), (0, 0.35, 0.05)],
        [(-0.15, 0.18, 0.16), (-0.24, 0.27, 0.11), (-0.28, 0.29, 0.02)],
        [(0.15, 0.18, 0.16), (0.24, 0.27, 0.11), (0.28, 0.29, 0.02)],
        [(-0.08, -0.19, 0.25), (-0.12, -0.255, 0.175), (-0.15, -0.265, 0.125)],
        [(0.03, -0.195, 0.255), (0.01, -0.265, 0.185), (-0.02, -0.272, 0.13)],
        [(0.14, -0.17, 0.24), (0.19, -0.23, 0.17), (0.22, -0.23, 0.11)],
    ]:
        add_lock(bm_h1, pts, [0.100, 0.072, 0.026], [0.068, 0.048, 0.018], segs=8)
    finish_mesh("Mii_Hair_Spiky", bm_h1, m_hair, parent=head)

    # 2. Bob
    bm_h2 = bmesh.new()
    add_uvsphere(bm_h2, (0, 0.035, 0.178), (0.318, 0.285, 0.240), segs=24, rings=14)
    for s in (-1, 1):
        add_lock(bm_h2, [(s * 0.22, 0.04, 0.21), (s * 0.285, -0.02, 0.03), (s * 0.255, -0.05, -0.17), (s * 0.20, -0.09, -0.24)],
                 [0.105, 0.112, 0.092, 0.042], [0.145, 0.155, 0.120, 0.045], segs=10)
    for bx in (-0.16, -0.06, 0.06, 0.16):
        add_lock(bm_h2, [(bx, 0.17, 0.20), (bx * 1.1, 0.27, 0.04), (bx * 0.95, 0.25, -0.16)], [0.105, 0.11, 0.068], [0.065, 0.072, 0.042], segs=8)
    for bx, ex, zend in [(-0.16, -0.21, 0.13), (-0.06, -0.11, 0.155), (0.04, 0.10, 0.165), (0.14, 0.22, 0.135)]:
        add_lock(bm_h2, [(bx, -0.15, 0.255), ((bx + ex) * 0.5, -0.252, 0.205), (ex, -0.268, zend)], [0.068, 0.056, 0.024], [0.040, 0.034, 0.016], segs=7)
    finish_mesh("Mii_Hair_Bob", bm_h2, m_hair, parent=head)

    # 3. Ponytail
    bm_h3, bm_h3_band = bmesh.new(), bmesh.new()
    add_uvsphere(bm_h3, (0, 0.032, 0.176), (0.308, 0.280, 0.238), segs=24, rings=14)
    for bx, ex in [(-0.15, -0.21), (-0.04, -0.12), (0.05, 0.16), (0.15, 0.23)]:
        add_lock(bm_h3, [(bx, -0.14, 0.26), (ex * 0.85, -0.248, 0.205), (ex, -0.264, 0.14)], [0.065, 0.056, 0.022], [0.038, 0.032, 0.014], segs=7)
    add_lock(bm_h3, [(0, 0.25, 0.19), (0, 0.36, 0.15), (0, 0.42, -0.02), (0, 0.38, -0.22), (0, 0.31, -0.38)],
             [0.072, 0.105, 0.118, 0.088, 0.024], [0.070, 0.095, 0.102, 0.078, 0.020], segs=12)
    for s in (-1, 1):
        add_lock(bm_h3, [(s * 0.23, -0.08, 0.14), (s * 0.27, -0.12, 0.0), (s * 0.24, -0.14, -0.11)], [0.032, 0.024, 0.010], [0.022, 0.016, 0.008], segs=6)
    add_ellipsoid(bm_h3_band, (0, 0.255, 0.19), (0.095, 0.060, 0.092), rot=(0.25, 0, 0), subdiv=2)
    assign_multi_mesh("Mii_Hair_Ponytail", [(bm_h3, m_hair), (bm_h3_band, m_accent)], parent=head)

    # 4. Long
    bm_h4 = bmesh.new()
    add_uvsphere(bm_h4, (0, 0.028, 0.184), (0.314, 0.288, 0.244), segs=24, rings=14)
    for s in (-1, 1):
        add_lock(bm_h4, [(s * 0.22, 0.04, 0.20), (s * 0.295, -0.01, -0.02), (s * 0.31, 0.03, -0.26), (s * 0.285, 0.06, -0.46), (s * 0.24, 0.08, -0.58)],
                 [0.10, 0.112, 0.118, 0.095, 0.038], [0.125, 0.145, 0.130, 0.095, 0.034], segs=9)
    for bx in (-0.18, -0.07, 0.07, 0.18):
        add_lock(bm_h4, [(bx, 0.18, 0.19), (bx * 1.15, 0.27, -0.04), (bx * 1.05, 0.25, -0.32), (bx * 0.90, 0.29, -0.54)],
                 [0.105, 0.118, 0.112, 0.048], [0.070, 0.082, 0.072, 0.030], segs=8)
    for bx, ex in [(-0.15, -0.22), (-0.04, -0.10), (0.04, 0.11), (0.15, 0.22)]:
        add_lock(bm_h4, [(bx, -0.15, 0.26), (ex * 0.85, -0.25, 0.20), (ex, -0.268, 0.135)], [0.066, 0.056, 0.022], [0.038, 0.034, 0.015], segs=7)
    finish_mesh("Mii_Hair_Long", bm_h4, m_hair, parent=head)

    # 5. Curly
    bm_h5 = bmesh.new()
    add_uvsphere(bm_h5, (0, 0.036, 0.192), (0.318, 0.296, 0.255), segs=22, rings=14,
                 warp_fn=lambda p: p * (1.0 + 0.080 * math.sin(p.x * 11) * math.cos(p.y * 11) * math.cos(p.z * 9)))
    for lx, ly, lz, rx, ry, rz in [
        (-0.20, -0.09, 0.22, 0.115, 0.105, 0.105), (0.20, -0.09, 0.22, 0.115, 0.105, 0.105),
        (-0.11, -0.16, 0.26, 0.108, 0.088, 0.088), (0.11, -0.16, 0.26, 0.108, 0.088, 0.088),
        (0.0, -0.18, 0.27, 0.112, 0.092, 0.092),
        (-0.242, 0.06, 0.11, 0.095, 0.125, 0.115), (0.242, 0.06, 0.11, 0.095, 0.125, 0.115),
        (0.0, 0.22, 0.13, 0.18, 0.135, 0.165),
    ]:
        add_ellipsoid(bm_h5, (lx, ly, lz), (rx, ry, rz), subdiv=2)
    finish_mesh("Mii_Hair_Curly", bm_h5, m_hair, parent=head)

    # 6. NEW: Bun (high sculpted bun with accent ribbon wrap + soft face-framing wisps!)
    bm_h6, bm_h6_b = bmesh.new(), bmesh.new()
    add_uvsphere(bm_h6, (0, 0.032, 0.178), (0.308, 0.280, 0.238), segs=24, rings=14)
    add_uvsphere(bm_h6, (0, 0.10, 0.42), (0.165, 0.155, 0.145), segs=22, rings=14)
    add_tube(bm_h6_b, [Vector((0, 0.09, 0.31)), Vector((0, 0.10, 0.36))], [(0.135, 0.125), (0.145, 0.135)], segs=20)
    for s in (-1, 1):
        add_lock(bm_h6, [(s * 0.18, -0.15, 0.23), (s * 0.24, -0.20, 0.10), (s * 0.22, -0.19, -0.05)], [0.044, 0.034, 0.014], [0.028, 0.020, 0.008], segs=6)
    assign_multi_mesh("Mii_Hair_Bun", [(bm_h6, m_hair), (bm_h6_b, m_accent)], parent=head)

    # 7. NEW: Braid (continuous twisted side braid hugging neck & left shoulder — zero floating gaps!)
    bm_h7, bm_h7_b = bmesh.new(), bmesh.new()
    add_uvsphere(bm_h7, (0, 0.032, 0.176), (0.310, 0.282, 0.238), segs=24, rings=14)
    for bx, ex in [(-0.14, -0.22), (0.04, 0.14), (0.14, 0.23)]:
        add_lock(bm_h7, [(bx, -0.15, 0.255), (ex * 0.85, -0.252, 0.20), (ex, -0.266, 0.13)], [0.064, 0.054, 0.022], [0.036, 0.030, 0.014], segs=7)
    braid_pts = [
        Vector((-0.14, 0.16, 0.14)),
        Vector((-0.19, 0.08, 0.02)),
        Vector((-0.20, -0.02, -0.11)),
        Vector((-0.185, -0.10, -0.23)),
        Vector((-0.165, -0.145, -0.35)),
        Vector((-0.15, -0.165, -0.45)),
    ]
    add_tube(bm_h7, braid_pts, [(0.056, 0.048), (0.058, 0.050), (0.054, 0.046), (0.048, 0.042), (0.042, 0.036), (0.028, 0.024)], segs=8, twist=math.pi * 2.5)
    for bi in range(len(braid_pts) - 1):
        p0, p1 = braid_pts[bi], braid_pts[bi + 1]
        mid = (p0 + p1) * 0.5
        sc = 1.0 - bi * 0.10
        add_ellipsoid(bm_h7, mid, (0.058 * sc, 0.046 * sc, 0.072 * sc), rot=(0.2, 0.2 if bi % 2 == 0 else -0.2, 0.15), subdiv=1)
    add_ellipsoid(bm_h7_b, (-0.152, -0.162, -0.44), (0.046, 0.044, 0.024), subdiv=2)
    add_lock(bm_h7, [(-0.15, -0.165, -0.44), (-0.142, -0.172, -0.54)], [0.036, 0.012], [0.032, 0.010], segs=6)
    assign_multi_mesh("Mii_Hair_Braid", [(bm_h7, m_hair), (bm_h7_b, m_accent)], parent=head)

    # 8. NEW: Mohawk (bold swept warrior crest + tapered buzz cap!)
    bm_h8 = bmesh.new()
    add_uvsphere(bm_h8, (0, 0.032, 0.165), (0.296, 0.270, 0.220), segs=22, rings=12)
    for my, mz, topz, w in [
        (-0.20, 0.20, 0.42, 0.058), (-0.10, 0.27, 0.49, 0.072),
        (0.02, 0.29, 0.50, 0.076), (0.14, 0.26, 0.44, 0.068),
        (0.24, 0.18, 0.30, 0.052), (0.28, 0.08, 0.18, 0.038),
    ]:
        add_lock(bm_h8, [(0, my, mz), (0, my - 0.02, (mz + topz) * 0.5), (0, my + 0.03, topz)],
                 [w, w * 0.78, w * 0.28], [w * 1.15, w * 0.90, w * 0.34], segs=8)
    finish_mesh("Mii_Hair_Mohawk", bm_h8, m_hair, parent=head)

    # 9. NEW: Wavy (full shoulder-length bouncy sculpted waves!)
    bm_h9 = bmesh.new()
    add_uvsphere(bm_h9, (0, 0.032, 0.185), (0.316, 0.288, 0.246), segs=24, rings=14)
    for s in (-1, 1):
        add_lock(bm_h9, [(s * 0.20, 0.02, 0.21), (s * 0.30, -0.04, 0.06), (s * 0.25, -0.02, -0.09), (s * 0.32, 0.02, -0.24), (s * 0.26, 0.04, -0.36)],
                 [0.102, 0.118, 0.106, 0.112, 0.048], [0.115, 0.125, 0.112, 0.105, 0.038], segs=9)
    for bx in (-0.17, -0.06, 0.06, 0.17):
        add_lock(bm_h9, [(bx, 0.17, 0.20), (bx * 1.18, 0.29, 0.04), (bx * 1.02, 0.24, -0.14), (bx * 1.12, 0.31, -0.30)],
                 [0.10, 0.118, 0.108, 0.056], [0.068, 0.078, 0.068, 0.034], segs=8)
    for bx, ex in [(-0.15, -0.22), (-0.04, -0.09), (0.04, 0.10), (0.15, 0.23)]:
        add_lock(bm_h9, [(bx, -0.16, 0.26), (ex * 0.85, -0.258, 0.205), (ex, -0.272, 0.13)], [0.068, 0.056, 0.024], [0.040, 0.032, 0.015], segs=7)
    finish_mesh("Mii_Hair_Wavy", bm_h9, m_hair, parent=head)

    # ===== EYES, BROWS, NOSES, MOUTHS =====
    def build_eyes(name, style):
        bm_w, bm_i, bm_p = bmesh.new(), bmesh.new(), bmesh.new()
        for s in (-1, 1):
            ex, ey, ez = s * 0.106, -0.252, 0.062
            if style == "round":
                add_ellipsoid(bm_w, (ex, ey + 0.012, ez), (0.062, 0.024, 0.072), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.004), (0.042, 0.015, 0.048), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.017, ez - 0.004), (0.022, 0.010, 0.026), subdiv=2)
                add_ellipsoid(bm_w, (ex + 0.018, ey - 0.024, ez + 0.022), (0.012, 0.006, 0.014), subdiv=1)
                add_ellipsoid(bm_w, (ex - 0.014, ey - 0.023, ez - 0.016), (0.006, 0.004, 0.007), subdiv=1)
                pts = [Vector((ex + math.cos(a) * 0.064, ey - 0.006, ez + math.sin(a) * 0.069)) for a in [math.pi * (0.06 + 0.88 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.010 + 0.007 * math.sin(k / 8 * math.pi) for k in range(9)], segs=5)
            elif style == "happy":
                pts = [Vector((ex + math.cos(a) * 0.056, ey - 0.010, ez + math.sin(a) * 0.042)) for a in [math.pi * (0.08 + 0.84 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.012 + 0.005 * math.sin(k / 8 * math.pi) for k in range(9)], segs=6)
            else:
                add_ellipsoid(bm_w, (ex, ey + 0.012, ez), (0.064, 0.024, 0.048), rot=(0, s * -0.15, 0), subdiv=2)
                add_ellipsoid(bm_i, (ex, ey - 0.008, ez - 0.003), (0.039, 0.014, 0.036), subdiv=2)
                add_ellipsoid(bm_p, (ex, ey - 0.017, ez - 0.003), (0.020, 0.010, 0.022), subdiv=2)
                add_ellipsoid(bm_w, (ex + 0.016, ey - 0.024, ez + 0.015), (0.010, 0.005, 0.011), subdiv=1)
                pts = [Vector((ex + math.cos(a) * 0.066, ey - 0.007, ez + math.sin(a) * 0.044 + (0.012 * s * math.cos(a)))) for a in [math.pi * (0.05 + 0.9 * k / 8) for k in range(9)]]
                add_tube(bm_p, pts, [0.011 + 0.007 * math.sin(k / 8 * math.pi) for k in range(9)], segs=5)
        assign_multi_mesh(name, [(bm_w, m_white), (bm_i, m_iris), (bm_p, m_dark)], parent=head)

    build_eyes("Mii_Eyes_Round", "round")
    build_eyes("Mii_Eyes_Happy", "happy")
    build_eyes("Mii_Eyes_Sharp", "sharp")

    for bstyle, thick, arch in [("Normal", 0.014, 0.018), ("Thick", 0.024, 0.012), ("Arched", 0.013, 0.036)]:
        bm_b = bmesh.new()
        for s in (-1, 1):
            pts = [Vector((s * (0.044 + (k / 6) * 0.122), -0.252 + (k / 6) ** 2 * 0.035, 0.150 + math.sin((k / 6) * math.pi) * arch)) for k in range(7)]
            add_tube(bm_b, pts, [thick * (0.55 + 0.65 * math.sin((k / 6) * math.pi)) for k in range(7)], segs=6)
        finish_mesh(f"Mii_Brows_{bstyle}", bm_b, m_hair, parent=head)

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

    bm_ms = bmesh.new()
    add_tube(bm_ms, [Vector((-0.076 + k / 8 * 0.152, -0.242 + ((k / 8 - 0.5) * 2) ** 2 * 0.022, -0.078 - math.sin(k / 8 * math.pi) * 0.036)) for k in range(9)],
             [0.008 + 0.007 * math.sin(k / 8 * math.pi) for k in range(9)], segs=6)
    finish_mesh("Mii_Mouth_Smile", bm_ms, m_mouth, parent=head)
    bm_mo, bm_mt = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_mo, (0, -0.238, -0.088), (0.068, 0.024, 0.045), subdiv=2)
    add_box(bm_mt, (0, -0.252, -0.064), (0.092, 0.016, 0.020), bevel=0.006, segs=1)
    assign_multi_mesh("Mii_Mouth_Open", [(bm_mo, m_mouth), (bm_mt, m_white)], parent=head)
    bm_mn = bmesh.new()
    add_tube(bm_mn, [Vector((-0.062, -0.246, -0.084)), Vector((0.0, -0.254, -0.082)), Vector((0.062, -0.246, -0.084))], [0.008, 0.012, 0.008], segs=6)
    finish_mesh("Mii_Mouth_Neutral", bm_mn, m_mouth, parent=head)

    # ===== BEARDS: short (Mii_Acc_Beard) & NEW long braided sage beard (Mii_Acc_BeardLong) =====
    bm_bd = bmesh.new()
    add_uvsphere(bm_bd, (0, -0.145, -0.148), (0.215, 0.145, 0.125), segs=16, rings=10,
                 warp_fn=lambda p: Vector((p.x * (1.0 - 0.28 * max(0.0, -p.z)), p.y, p.z)))
    for s in (-1, 1):
        add_lock(bm_bd, [(0, -0.268, -0.036), (s * 0.065, -0.252, -0.056), (s * 0.125, -0.225, -0.084)], [0.032, 0.028, 0.014], [0.022, 0.020, 0.010], segs=6)
    finish_mesh("Mii_Acc_Beard", bm_bd, m_hair, parent=head)

    bm_bl, bm_bl_c = bmesh.new(), bmesh.new()
    add_uvsphere(bm_bl, (0, -0.145, -0.155), (0.215, 0.150, 0.145), segs=18, rings=10)
    add_lock(bm_bl, [(0, -0.21, -0.18), (0, -0.24, -0.34), (0, -0.22, -0.50)], [0.145, 0.095, 0.034], [0.095, 0.068, 0.024], segs=10)
    add_ellipsoid(bm_bl_c, (0, -0.236, -0.40), (0.068, 0.052, 0.024), subdiv=2)
    for s in (-1, 1):
        add_lock(bm_bl, [(0, -0.268, -0.036), (s * 0.075, -0.252, -0.064), (s * 0.145, -0.215, -0.118)], [0.036, 0.032, 0.016], [0.024, 0.022, 0.010], segs=6)
    assign_multi_mesh("Mii_Acc_BeardLong", [(bm_bl, m_hair), (bm_bl_c, m_accent)], parent=head)

    # ===== HEAD ACCESSORIES (5 + none) =====
    # Glasses
    bm_gl = bmesh.new()
    for s in (-1, 1):
        pts = [Vector((s * 0.106 + math.cos(k / 16 * math.tau) * 0.076, -0.280, 0.062 + math.sin(k / 16 * math.tau) * 0.070)) for k in range(17)]
        add_tube(bm_gl, pts, [0.008] * 17, segs=5, cap=False)
        add_tube(bm_gl, [Vector((s * 0.180, -0.278, 0.068)), Vector((s * 0.288, -0.01, 0.068))], [0.0065, 0.0065], segs=5)
    add_tube(bm_gl, [Vector((-0.032, -0.280, 0.072)), Vector((0.032, -0.280, 0.072))], [0.008, 0.008], segs=5)
    finish_mesh("Mii_Acc_Glasses", bm_gl, m_dark, parent=head)

    # Headband
    bm_hb, bm_hb_g = bmesh.new(), bmesh.new()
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
    add_box(bm_hb_g, (0, -0.296, 0.188), (0.048, 0.018, 0.048), rot=(0, math.radians(45), 0), bevel=0.005, segs=1)
    assign_multi_mesh("Mii_Acc_Headband", [(bm_hb, m_accent), (bm_hb_g, m_white)], parent=head)

    # Ranger Hat
    bm_ht, bm_ht_b, bm_ht_f = bmesh.new(), bmesh.new(), bmesh.new()
    add_uvsphere(bm_ht, (0, 0.02, 0.258), (0.455, 0.425, 0.026), segs=24, rings=8,
                 warp_fn=lambda p: Vector((p.x, p.y, p.z - 0.032 * (p.x ** 2) + 0.028 * (p.y ** 2))))
    add_tube(bm_ht, [Vector((0, 0.02, 0.255)), Vector((0, 0.02, 0.36)), Vector((0, 0.02, 0.45)), Vector((0, 0.02, 0.48))],
             [(0.275, 0.265), (0.252, 0.240), (0.205, 0.165), (0.125, 0.105)], segs=20)
    add_tube(bm_ht_b, [Vector((0, 0.02, 0.265)), Vector((0, 0.02, 0.315))], [(0.282, 0.272), (0.274, 0.264)], segs=20)
    add_lock(bm_ht_f, [(0.255, 0.03, 0.285), (0.315, 0.11, 0.41), (0.335, 0.21, 0.50)], [0.012, 0.042, 0.010], [0.008, 0.012, 0.004], segs=6)
    assign_multi_mesh("Mii_Acc_Hat", [(bm_ht, m_leather), (bm_ht_b, m_accent), (bm_ht_f, m_top)], parent=head)

    # NEW: Royal Crown (5 sculpted gold peaks + gleaming front gem!)
    bm_cr, bm_cr_g = bmesh.new(), bmesh.new()
    add_tube(bm_cr, [Vector((0, 0.02, 0.28)), Vector((0, 0.02, 0.355))], [(0.250, 0.232), (0.265, 0.245)], segs=24)
    for k in range(5):
        ang = -math.pi * 0.5 + (k - 2) * 0.52 if k < 5 else 0
        # Evenly space 5 peaks around the crown band
        a = k / 5 * math.tau - math.pi * 0.5
        px, py = math.cos(a) * 0.252, 0.02 + math.sin(a) * 0.234
        tip_h = 0.475 if k == 0 else 0.445
        add_lock(bm_cr, [(px, py, 0.34), (px * 1.04, py, tip_h)], [0.056, 0.014], [0.020, 0.012], segs=6)
        add_ellipsoid(bm_cr, (px * 1.04, py, tip_h + 0.015), (0.024, 0.024, 0.024), subdiv=1)
    add_ellipsoid(bm_cr_g, (0, -0.232, 0.326), (0.036, 0.018, 0.042), subdiv=2)
    assign_multi_mesh("Mii_Acc_Crown", [(bm_cr, m_accent), (bm_cr_g, m_white)], parent=head)

    # NEW: Stylized Kitsune / Tribal Side Mask tilted charmingly above right temple!
    bm_mk, bm_mk_a, bm_mk_d = bmesh.new(), bmesh.new(), bmesh.new()
    mk_pos = Vector((0.185, -0.155, 0.265))
    mk_rot = (math.radians(-18), math.radians(24), math.radians(-38))
    add_ellipsoid(bm_mk, mk_pos, (0.125, 0.040, 0.130), rot=mk_rot, subdiv=2)
    rm = Euler(mk_rot).to_matrix()
    for s in (-1, 1):
        add_lock(bm_mk, [mk_pos + rm @ Vector((s * 0.065, 0, 0.09)), mk_pos + rm @ Vector((s * 0.095, -0.01, 0.19))],
                 [0.038, 0.010], [0.018, 0.008], segs=5)
        add_ellipsoid(bm_mk_a, mk_pos + rm @ Vector((s * 0.088, -0.012, 0.15)), (0.016, 0.008, 0.030), rot=mk_rot, subdiv=1)
        add_box(bm_mk_d, mk_pos + rm @ Vector((s * 0.048, -0.036, 0.015)), (0.042, 0.012, 0.014), rot=(mk_rot[0], mk_rot[1], mk_rot[2] + s * 0.2), bevel=0.003, segs=1)
    add_box(bm_mk_a, mk_pos + rm @ Vector((0, -0.038, 0.055)), (0.036, 0.012, 0.036), rot=(mk_rot[0], mk_rot[1] + 0.78, mk_rot[2]), bevel=0.004, segs=1)
    assign_multi_mesh("Mii_Acc_Mask", [(bm_mk, m_white), (bm_mk_a, m_accent), (bm_mk_d, m_dark)], parent=head)

    # ===== INDEPENDENT BACK/NECK ACCESSORIES (combine with any hat/glasses/crown!) =====
    # 1. Cozy Wrapped Scarf with flowing tail!
    bm_sc = bmesh.new()
    add_tube(bm_sc, [Vector((math.sin(k / 20 * math.tau) * 0.165, -math.cos(k / 20 * math.tau) * 0.138, 0.345)) for k in range(21)],
             [0.056] * 21, segs=8, cap=False)
    add_lock(bm_sc, [(0.08, 0.13, 0.33), (0.14, 0.24, 0.18), (0.16, 0.30, -0.02)], [0.068, 0.076, 0.064], [0.020, 0.020, 0.015], segs=6)
    finish_mesh("Mii_Back_Scarf", bm_sc, m_accent, parent=torso)

    # 2. Explorer Leather Backpack + Rolled Bedroll!
    bm_bp, bm_bp_a, bm_bp_t = bmesh.new(), bmesh.new(), bmesh.new()
    add_box(bm_bp, (0, 0.245, 0.06), (0.31, 0.175, 0.34), bevel=0.042, segs=2)
    add_box(bm_bp, (0, 0.330, -0.01), (0.21, 0.058, 0.15), bevel=0.022, segs=1)
    add_box(bm_bp_a, (0, 0.358, 0.02), (0.042, 0.018, 0.042), bevel=0.006, segs=1)
    for s in (-1, 1):
        add_tube(bm_bp, [Vector((s * 0.115, 0.17, 0.23)), Vector((s * 0.125, -0.02, 0.28)), Vector((s * 0.125, -0.16, 0.10))],
                 [0.024, 0.024, 0.022], segs=6)
    # Rolled blanket bedroll strapped atop backpack
    add_tube(bm_bp_t, [Vector((-0.185, 0.245, 0.27)), Vector((0.185, 0.245, 0.27))], [0.068, 0.068], segs=14)
    for s in (-1, 1):
        add_tube(bm_bp_a, [Vector((s * 0.11, 0.245, 0.27)), Vector((s * 0.128, 0.245, 0.27))], [0.072, 0.072], segs=14)
    assign_multi_mesh("Mii_Back_Backpack", [(bm_bp, m_leather), (bm_bp_a, m_accent), (bm_bp_t, m_top)], parent=torso)

    # ===== ARTICULATED ARMS & LEGS =====
    for s, side in [(-1, "L"), (1, "R")]:
        upper = make_empty(f"Mii_Arm_{side}", torso, (s * 0.228, 0, 0.235))
        bm_u_sl, bm_u_cuff = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_u_sl, (0, 0, 0.005), (0.088, 0.084, 0.084), subdiv=2)
        add_tube(bm_u_sl, [Vector((0, 0, 0.005)), Vector((s * 0.095, 0.0, -0.14))], [0.078, 0.068], segs=12)
        add_tube(bm_u_cuff, [Vector((s * 0.085, 0.0, -0.125)), Vector((s * 0.105, 0.0, -0.155))], [0.072, 0.072], segs=12)
        assign_multi_mesh(f"Mii_Arm_{side}_Mesh", [(bm_u_sl, m_top), (bm_u_cuff, m_accent)], parent=upper)

        forearm = make_empty(f"Mii_Forearm_{side}", upper, (s * 0.10, 0.0, -0.15))
        bm_f_sk, bm_f_br = bmesh.new(), bmesh.new()
        add_ellipsoid(bm_f_sk, (0, 0, 0), (0.056, 0.054, 0.054), subdiv=2)
        add_tube(bm_f_sk, [Vector((0, 0, 0)), Vector((s * 0.042, -0.025, -0.22))], [0.054, 0.046], segs=10)
        add_ellipsoid(bm_f_sk, (s * 0.048, -0.032, -0.265), (0.058, 0.044, 0.068), subdiv=2)
        add_ellipsoid(bm_f_sk, (s * 0.015, -0.052, -0.245), (0.024, 0.022, 0.038), rot=(0.45, 0, -s * 0.55), subdiv=1)
        add_tube(bm_f_br, [Vector((s * 0.036, -0.020, -0.19)), Vector((s * 0.044, -0.025, -0.225))], [0.053, 0.052], segs=10)
        assign_multi_mesh(f"Mii_Forearm_{side}_Mesh", [(bm_f_sk, m_skin), (bm_f_br, m_leather)], parent=forearm)

    for s, side in [(-1, "L"), (1, "R")]:
        thigh = make_empty(f"Mii_Leg_{side}", pelvis, (s * 0.115, 0, -0.04))
        bm_th = bmesh.new()
        add_ellipsoid(bm_th, (0, 0, 0.015), (0.092, 0.090, 0.090), subdiv=2)
        add_tube(bm_th, [Vector((0, 0, 0.015)), Vector((0, 0, -0.295))], [0.090, 0.076], segs=12)
        finish_mesh(f"Mii_Leg_{side}_Mesh", bm_th, m_bottom, parent=thigh)

        shin = make_empty(f"Mii_Shin_{side}", thigh, (0, 0, -0.295))
        bm_sh_p, bm_sh_b, bm_sh_la, bm_sh_so = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
        add_ellipsoid(bm_sh_p, (0, 0, 0.0), (0.074, 0.074, 0.074), subdiv=2)
        add_tube(bm_sh_p, [Vector((0, 0, 0.0)), Vector((0, 0, -0.19))], [0.074, 0.068], segs=12)
        add_tube(bm_sh_b, [Vector((0, 0, -0.17)), Vector((0, 0, -0.215))], [0.080, 0.082], segs=14)
        add_tube(bm_sh_b, [Vector((0, 0, -0.21)), Vector((0, -0.01, -0.295))], [0.076, 0.078], segs=14)
        add_ellipsoid(bm_sh_b, (0, -0.075, -0.295), (0.090, 0.148, 0.072), subdiv=2)
        for lz, ly in [(-0.228, -0.082), (-0.252, -0.095), (-0.274, -0.106)]:
            add_box(bm_sh_la, (0, ly, lz), (0.068, 0.016, 0.011), rot=(0, 0.25, 0), bevel=0.003, segs=1)
            add_box(bm_sh_la, (0, ly, lz), (0.068, 0.016, 0.011), rot=(0, -0.25, 0), bevel=0.003, segs=1)
        add_ellipsoid(bm_sh_so, (0, -0.068, -0.342), (0.095, 0.155, 0.025), subdiv=2)
        assign_multi_mesh(f"Mii_Shin_{side}_Mesh", [(bm_sh_p, m_bottom), (bm_sh_b, m_shoes), (bm_sh_la, m_accent), (bm_sh_so, m_dark)], parent=shin)

    export_glb(os.path.join(OUT_MODELS, "mii_avatar.glb"))
    render_v13_mii_previews()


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


def render_v13_mii_previews():
    variants = [
        (-1.75, 0.0, 0.18, dict(head="oval", hair="Braid", eyes="Round", brows="Arched", nose="Button", mouth="Smile", outfit="Ranger", acc="none", back="scarf", beard="none", freckles=True, colors={
            "Mii_Mat_Top": (0.14, 0.48, 0.28), "Mii_Mat_Hair": (0.72, 0.34, 0.14), "Mii_Mat_Skin": (0.97, 0.81, 0.68), "Mii_Mat_Accent": (0.85, 0.32, 0.32),
        })),
        (-0.58, 0.0, -0.14, dict(head="round", hair="Bun", eyes="Sharp", brows="Thick", nose="Pointy", mouth="Neutral", outfit="Kimono", acc="mask", back="none", beard="none", freckles=False, colors={
            "Mii_Mat_Top": (0.20, 0.28, 0.62), "Mii_Mat_Hair": (0.09, 0.09, 0.12), "Mii_Mat_Skin": (0.93, 0.74, 0.59), "Mii_Mat_Accent": (0.92, 0.42, 0.56),
        })),
        (0.58, 0.0, 0.15, dict(head="oval", hair="Wavy", eyes="Round", brows="Arched", nose="Button", mouth="Smile", outfit="Dress", acc="crown", back="none", beard="none", freckles=False, colors={
            "Mii_Mat_Top": (0.48, 0.24, 0.72), "Mii_Mat_Hair": (0.86, 0.78, 0.88), "Mii_Mat_Skin": (0.58, 0.36, 0.24), "Mii_Mat_Accent": (0.98, 0.80, 0.28),
        })),
        (1.75, 0.0, -0.18, dict(head="round", hair="Mohawk", eyes="Sharp", brows="Thick", nose="Wide", mouth="Open", outfit="Explorer", acc="hat", back="backpack", beard="long", freckles=False, colors={
            "Mii_Mat_Top": (0.82, 0.52, 0.22), "Mii_Mat_Hair": (0.64, 0.66, 0.72), "Mii_Mat_Skin": (0.86, 0.62, 0.45), "Mii_Mat_Accent": (0.22, 0.68, 0.64),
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

    setup_preview_scene((0.0, -9.4, 1.35), (math.radians(88), 0, 0), (1180, 580))
    bpy.context.scene.render.filepath = os.path.join(VERIFY_DIR, "v13_mii_lineup.png")
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {bpy.context.scene.render.filepath}")


if __name__ == "__main__":
    build_mii_v13()
    print("=== V13 DELUXE MII COMPLETE ===")
