"""
PASS 2 (Refined) — Pixar/Disney Studio Look-Dev under Cycles:
- Physically realistic Skin/Nose/Ear SSS (Subsurface Weight 0.22-0.34, warm red radius,
  subtle procedural cheek blush) + micro-pore Noise Roughness (0.35-0.55) + Bump
- Transparent bulged Cornea (Transmission=1.0, IOR=1.45, Coat=1.0 + shadow bypass)
  + enlarged radial HD Iris + Tearline wetness + dark Upper Lash Line
- Sheen (0.68-0.72) + procedural worn leather / woven rope Bump on sandals & spear lashings
- Groomed Blender 4.0.2 Hair Curves (35,000+ Fibonacci-distributed, silky, tapered strands —
  ZERO bald forehead/back spots!) with rich chestnut Principled Hair BSDF
- 3-Point Cinema Lighting (Warm Key 45°, Cool Blue Fill, Controlled Warm Rim Backlight
  + glossy-only eye sparkle catchlight)
- 85mm Portrait Camera with Depth of Field f/2.8 focused squarely on Outa's eyes
- Saves master scene: assets_src/outa_pixar_cycles.blend
- Renders Cycles shots: outa_cycles_portrait.png, outa_cycles_full_3q.png, outa_cycles_back.png
"""
import os
import math
import numpy as np
import bpy
from mathutils import Vector

REPO = "/home/antigravity/le_voyage_douta"
IN_BLEND = os.path.join(REPO, "assets_src", "outa_pass1.blend")
OUT_BLEND = os.path.join(REPO, "assets_src", "outa_pixar_cycles.blend")
TEX = os.path.join(REPO, "assets_src", "textures_v6")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"


def make_col(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    return col


def assign_mat(obj_name, mat):
    obj = bpy.data.objects.get(obj_name)
    if not obj or obj.type != "MESH":
        return
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def build_skin_sss_mat(name, base_col, sss_weight=0.22, sss_scale=0.032, rough_min=0.35, rough_max=0.55, coat=0.0, bump_str=0.035, face_blush=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_col, 1.0)
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = sss_weight
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = sss_scale
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.36, 0.16)
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.24

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Optional subtle Disney/Pixar warm rosy blush on plump cheeks!
    if face_blush:
        def dist_node(cx, cy, cz):
            sub = nt.nodes.new("ShaderNodeVectorMath")
            sub.operation = "DISTANCE"
            sub.inputs[1].default_value = (cx, cy, cz)
            nt.links.new(tc.outputs["Object"], sub.inputs[0])
            mr_b = nt.nodes.new("ShaderNodeMapRange")
            mr_b.clamp = True
            mr_b.inputs["From Min"].default_value = 0.0
            mr_b.inputs["From Max"].default_value = 0.155
            mr_b.inputs["To Min"].default_value = 0.48
            mr_b.inputs["To Max"].default_value = 0.0
            nt.links.new(sub.outputs["Value"], mr_b.inputs["Value"])
            return mr_b.outputs["Result"]

        bl_l = dist_node(-0.175, -0.455, 1.385)
        bl_r = dist_node(0.175, -0.455, 1.385)
        m_add = nt.nodes.new("ShaderNodeMath")
        m_add.operation = "MAXIMUM"
        nt.links.new(bl_l, m_add.inputs[0])
        nt.links.new(bl_r, m_add.inputs[1])

        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = "RGBA"
        mix_c.inputs["A"].default_value = (*base_col, 1.0)
        mix_c.inputs["B"].default_value = (0.82, 0.31, 0.24, 1.0)
        nt.links.new(m_add.outputs["Value"], mix_c.inputs["Factor"])
        nt.links.new(mix_c.outputs["Result"], bsdf.inputs["Base Color"])

    # Fine micro-pore Noise Texture -> variable Roughness + micro Bump!
    ns = nt.nodes.new("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = 210.0
    ns.inputs["Detail"].default_value = 8.0
    ns.inputs["Roughness"].default_value = 0.62
    nt.links.new(tc.outputs["Object"], ns.inputs["Vector"])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.30
    mr.inputs["From Max"].default_value = 0.72
    mr.inputs["To Min"].default_value = rough_min
    mr.inputs["To Max"].default_value = rough_max
    nt.links.new(ns.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

    bmp = nt.nodes.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = bump_str
    bmp.inputs["Distance"].default_value = 0.0018
    nt.links.new(ns.outputs["Fac"], bmp.inputs["Height"])
    nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def build_leather_sheen_mat(name, base_col, sheen_w=0.68, noise_scale=72.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_col, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.62
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_w
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.42
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = (0.95, 0.85, 0.72, 1.0)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    ns = nt.nodes.new("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = noise_scale
    ns.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], ns.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = noise_scale * 0.65
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMath")
    mix.operation = "MULTIPLY_ADD"
    mix.inputs[1].default_value = 0.55
    nt.links.new(ns.outputs["Fac"], mix.inputs[0])
    nt.links.new(vor.outputs["Distance"], mix.inputs[2])

    bmp = nt.nodes.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = 0.14
    bmp.inputs["Distance"].default_value = 0.004
    nt.links.new(mix.outputs["Value"], bmp.inputs["Height"])
    nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def build_cornea_mat():
    m = bpy.data.materials.new("Mat_Outa_Cornea")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.010
    bsdf.inputs["IOR"].default_value = 1.45
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 1.0
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.008

    # Shadow ray bypass so outer cornea sphere NEVER casts a black shadow over the iris!
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs["Fac"])
    nt.links.new(bsdf.outputs["BSDF"], mix.inputs[1])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return m


def build_iris_mat():
    m = bpy.data.materials.new("Mat_Outa_Iris")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.14
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX, "outa_iris_hd.png"), check_existing=True)
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def build_hair_bsdf_mat(name="Mat_Outa_Hair_Principled", melanin=0.64, redness=0.72, rough=0.34, radial=0.48, coat=0.14):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    hair = nt.nodes.new("ShaderNodeBsdfHairPrincipled")
    hair.parametrization = "MELANIN"
    hair.inputs["Melanin"].default_value = melanin
    hair.inputs["Melanin Redness"].default_value = redness
    hair.inputs["Roughness"].default_value = rough
    hair.inputs["Radial Roughness"].default_value = radial
    hair.inputs["Coat"].default_value = coat
    hair.inputs["IOR"].default_value = 1.55
    hair.inputs["Random Color"].default_value = 0.28
    hair.inputs["Random Roughness"].default_value = 0.18
    nt.links.new(hair.outputs["BSDF"], out.inputs["Surface"])
    return m


def build_bark_mat():
    m = bpy.data.materials.new("Mat_Outa_Spear_Bark")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.78
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.35
    tc = nt.nodes.new("ShaderNodeTexCoord")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX, "bark_jungle_albedo.jpg"), check_existing=True)
    t.projection = "BOX"
    t.projection_blend = 0.25
    nt.links.new(tc.outputs["Object"], t.inputs["Vector"])
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(os.path.join(TEX, "bark_jungle_normal.jpg"), check_existing=True)
    tn.image.colorspace_settings.name = "Non-Color"
    tn.projection = "BOX"
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 1.15
    nt.links.new(tc.outputs["Object"], tn.inputs["Vector"])
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def build_flint_mat():
    m = bpy.data.materials.new("Mat_Outa_Spear_Flint")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.42, 0.46, 0.52, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.36
    bsdf.inputs["Metallic"].default_value = 0.16
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 24.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    bmp = nt.nodes.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = 0.24
    nt.links.new(vor.outputs["Distance"], bmp.inputs["Height"])
    nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def create_groomed_hair_curves(name, col, mat, all_pts_list, all_rad_list):
    hc = bpy.data.hair_curves.new(name)
    sizes = [len(p) for p in all_pts_list]
    hc.add_curves(sizes)
    flat_pos = np.concatenate(all_pts_list, axis=0).astype(np.float32).ravel()
    flat_rad = np.concatenate(all_rad_list, axis=0).astype(np.float32).ravel()
    if "position" not in hc.attributes:
        hc.attributes.new("position", "FLOAT_VECTOR", "POINT")
    if "radius" not in hc.attributes:
        hc.attributes.new("radius", "FLOAT", "POINT")
    hc.attributes["position"].data.foreach_set("vector", flat_pos)
    hc.attributes["radius"].data.foreach_set("value", flat_rad)
    hc.materials.append(mat)
    obj = bpy.data.objects.new(name, hc)
    col.objects.link(obj)
    return obj


def build_outa_hair_groom(col_hair, hair_mat, brow_mat):
    rng = np.random.default_rng(2026)

    # 1. Body Fur — EVEN Fibonacci sphere lattice (ZERO bald spots on back, crown or forehead!)
    pts_list, rad_list = [], []
    n_fib = 520
    strands_per_clump = 56
    n_seg = 7
    t_vals = np.linspace(0.0, 1.0, n_seg)
    golden = math.pi * (3.0 - math.sqrt(5.0))

    for i in range(n_fib):
        tz = 1.0 - (i + 0.5) / n_fib * 1.90  # -0.90..+1.00 (rich top dome coverage!)
        if tz < -0.90:
            continue
        r_lat = math.sqrt(max(0.0, 1.0 - tz * tz))
        theta = golden * i + rng.uniform(-0.08, 0.08)
        nx = r_lat * math.cos(theta)
        ny = r_lat * math.sin(theta)
        w_prof = 1.0 + 0.14 * math.sin((tz + 0.35) * 1.45) - 0.07 * max(0.0, tz)
        rx, ry, rz = nx * 0.435 * w_prof, ny * 0.375 * w_prof, tz * 0.72 + 1.24

        # Organic elliptical face opening ending RIGHT above thick eyebrows (NO straight scissor edge!)
        if ry < -0.18:
            ex_n = rx / (0.262 + rng.uniform(-0.018, 0.018))
            ez_n = (rz - 1.425) / (0.278 + rng.uniform(-0.020, 0.020))
            if (ex_n * ex_n + ez_n * ez_n) < 1.0:
                continue
        # Tiny side window so ear tips peek out softly for warm SSS rim backlight
        if 1.43 < rz < 1.54 and abs(rx) > 0.39 and -0.11 < ry < 0.04:
            continue

        clump_len = rng.uniform(0.19, 0.29) if rz < 1.72 else rng.uniform(0.15, 0.24)
        if rz < 0.94:
            clump_len = rng.uniform(0.22, 0.34)  # shaggy lower skirt hem over thighs!
        # Bangs just above brows curve softly downward & outward around eyes
        if ry < -0.18 and 1.695 <= rz <= 1.83 and abs(rx) < 0.28:
            clump_len = rng.uniform(0.08, 0.14)

        out_horiz = np.array([nx, ny, 0.0])
        hnorm = np.linalg.norm(out_horiz)
        if hnorm > 1e-4:
            out_horiz /= hnorm
        flow_dir = out_horiz * rng.uniform(0.24, 0.40) + np.array([0.0, 0.0, -0.92])
        flow_dir /= np.linalg.norm(flow_dir)
        swirl = rng.uniform(-0.16, 0.16)
        phase = rng.uniform(0, math.tau)

        for _ in range(strands_per_clump):
            jitter = rng.normal(0, 0.032, size=3)
            # Bury strand root slightly inside body core for smooth skin emergence
            root = np.array([rx, ry, rz]) - out_horiz * 0.015 + jitter
            tip_spread = rng.normal(0, 0.018, size=3)
            s_len = clump_len * rng.uniform(0.76, 1.18)
            strand = np.zeros((n_seg, 3), dtype=np.float32)
            for k, t in enumerate(t_vals):
                arch = np.array([out_horiz[0], out_horiz[1], 0.0]) * math.sin(t * math.pi) * 0.032
                wave = np.sin(t * 5.0 + phase) * 0.010 * t
                strand[k] = (
                    root
                    + flow_dir * (t * s_len)
                    + arch
                    + tip_spread * (t ** 1.35)
                    + np.array([wave + swirl * t * t * 0.05, wave * 0.45, 0.0])
                )
            # Taper BOTH root and tip so no blunt cut-off edge shows around the face!
            rad = np.array([0.0008, 0.0050, 0.0044, 0.0034, 0.0023, 0.0012, 0.00045], dtype=np.float32)
            pts_list.append(strand)
            rad_list.append(rad)

    create_groomed_hair_curves("Outa_Body_HairCurves", col_hair, hair_mat, pts_list, rad_list)

    # 2. Wild Swept-Up Asymmetric Crown Hair Crest (anchored forward & deeply nested inside skull!)
    c_pts, c_rad = [], []
    n_c_clumps = 74
    for ci in range(n_c_clumps):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(0.0, 0.24)
        cx = math.sin(a) * rr
        cy = -math.cos(a) * rr * 0.90 - 0.05
        cz = 1.79 + rng.uniform(-0.04, 0.09)
        spread = rng.uniform(0.28, 0.78)
        dir_v = np.array([math.sin(a) * spread + 0.12, -math.cos(a) * spread * 0.35 + 0.26, 0.90])
        dir_v /= np.linalg.norm(dir_v)
        c_len = rng.uniform(0.24, 0.48)
        for _ in range(60):
            root = np.array([cx, cy, cz]) + rng.normal(0, 0.025, size=3)
            tip_j = rng.normal(0, 0.012, size=3)
            s_len = c_len * rng.uniform(0.75, 1.18)
            strand = np.zeros((n_seg, 3), dtype=np.float32)
            for k, t in enumerate(t_vals):
                strand[k] = root + dir_v * (t * s_len) + np.array([0.04 * t * t, 0.04 * t * t, -0.17 * t * t]) + tip_j * t
            c_pts.append(strand)
            c_rad.append(np.array([0.0012, 0.0052, 0.0044, 0.0034, 0.0022, 0.0011, 0.0004], dtype=np.float32))

    create_groomed_hair_curves("Outa_Crown_HairCurves", col_hair, hair_mat, c_pts, c_rad)

    # 3. Soft Cheek/Chin Beard Transition Fuzz (buried & root-tapered — NO blunt scissor-cut edge!)
    f_pts, f_rad = [], []
    for _ in range(3000):
        mode = rng.random()
        if mode < 0.72:
            side = -1.0 if rng.random() < 0.5 else 1.0
            fz = rng.uniform(1.16, 1.72)
            fx = side * rng.uniform(0.23, 0.33)
            # Push root subtly inside sculpted cheek curve so strands emerge organically from skin
            fy = -0.395 + (abs(fx) - 0.23) * 0.95 + rng.uniform(-0.018, 0.025)
            dir_v = np.array([side * 0.30, -0.18, -0.94])
            fl = rng.uniform(0.11, 0.21)
        else:
            fx = rng.uniform(-0.23, 0.23)
            fz = rng.uniform(1.09, 1.17)
            fy = -0.392 + abs(fx) * 0.24 + rng.uniform(-0.015, 0.022)
            dir_v = np.array([fx * 0.65, -0.16, -0.97])
            fl = rng.uniform(0.12, 0.24)
        dir_v /= np.linalg.norm(dir_v)
        # Start slightly back, arc gently forward & taper BOTH root and tip!
        root = np.array([fx, fy, fz])
        t5 = np.linspace(0.0, 1.0, 5)
        strand = np.array([root + dir_v * (t * fl) + np.array([0.0, -0.024 * math.sin(t * math.pi), 0.0]) for t in t5], dtype=np.float32)
        f_pts.append(strand)
        f_rad.append(np.array([0.0005, 0.0032, 0.0026, 0.0014, 0.00035], dtype=np.float32))

    create_groomed_hair_curves("Outa_FaceFuzz_HairCurves", col_hair, hair_mat, f_pts, f_rad)

    # 4. Thick Bushy Combed Eyebrows (buried root-tapered auburn hairs hugging brow ridge!)
    b_pts, b_rad = [], []
    for s in (-1.0, 1.0):
        for _ in range(520):
            u = rng.uniform(0.0, 1.0)
            bx = s * (0.014 + u * 0.162)
            bz = 1.690 + math.sin(u * math.pi) * 0.036 + rng.uniform(-0.022, 0.022)
            # Bury roots inside forehead skin so outer ends feather seamlessly into temple fur
            by = -0.468 - math.sin(u * math.pi) * 0.020 + (u * u) * 0.055 + rng.uniform(-0.008, 0.012)
            dir_v = np.array([s * 0.85, -0.26, 0.22 - u * 0.56])
            dir_v /= np.linalg.norm(dir_v)
            bl = rng.uniform(0.042, 0.072)
            t5 = np.linspace(0.0, 1.0, 5)
            strand = np.array([np.array([bx, by, bz]) + dir_v * (t * bl) for t in t5], dtype=np.float32)
            b_pts.append(strand)
            b_rad.append(np.array([0.0006, 0.0034, 0.0028, 0.0016, 0.0004], dtype=np.float32))

    create_groomed_hair_curves("Outa_Brows_HairCurves", col_hair, brow_mat, b_pts, b_rad)
    print(f"[GROOM] Total silky Hair Curves generated: {len(pts_list)+len(c_pts)+len(f_pts)+len(b_pts)}")


def setup_3point_lighting_and_camera():
    col_l = make_col("Studio_Lighting")
    col_c = make_col("Studio_Camera")

    # Warm-slate matte studio cyclorama backdrop behind Outa
    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 3.6, 2.2), rotation=(math.radians(90), 0, 0))
    bg_plane = bpy.context.active_object
    bg_plane.name = "Studio_Backdrop"
    for c in list(bg_plane.users_collection):
        c.objects.unlink(bg_plane)
    col_l.objects.link(bg_plane)
    bg_m = bpy.data.materials.new("Mat_Studio_Backdrop")
    bg_m.use_nodes = True
    bg_m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.055, 0.068, 0.064, 1.0)
    bg_m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.94
    bg_plane.data.materials.append(bg_m)

    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 0, 0.0))
    fl = bpy.context.active_object
    fl.name = "Studio_Floor"
    for c in list(fl.users_collection):
        c.objects.unlink(fl)
    col_l.objects.link(fl)
    fl.data.materials.append(bg_m)

    def add_area(name, loc, target, energy, size, color, glossy_only=False):
        bpy.ops.object.light_add(type="AREA", location=loc)
        l = bpy.context.active_object
        l.name = name
        l.data.energy = energy
        l.data.size = size
        l.data.color = color
        l.visible_camera = False
        if glossy_only:
            l.visible_diffuse = False
            l.visible_glossy = True
            l.visible_transmission = True
        direction = Vector(target) - Vector(loc)
        l.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        for c in list(l.users_collection):
            c.objects.unlink(l)
        col_l.objects.link(l)
        return l

    # 1. KEY LIGHT: large warm soft Area Light at 45° front-right
    add_area("Key_Warm_Area", (2.2, -2.5, 2.65), (0, -0.2, 1.45), 165.0, 2.3, (1.0, 0.89, 0.74))
    # 2. FILL LIGHT: soft cool-blue Area Light opposite side lifting shadows gently
    add_area("Fill_Cool_Area", (-3.0, -2.2, 1.75), (0, -0.2, 1.35), 48.0, 3.4, (0.62, 0.79, 1.0))
    # 3. RIM LIGHT: balanced warm-amber backlight detaching fur tips, ears & shoulders without clipping
    add_area("Rim_Gold_Area", (-0.9, 2.2, 2.85), (0, 0.0, 1.48), 185.0, 1.9, (1.0, 0.82, 0.62))
    add_area("Rim_Edge_R", (1.8, 1.9, 2.35), (0, 0.0, 1.40), 115.0, 1.6, (0.94, 0.87, 1.0))
    # 4. Crisp jewel eye catchlight (glossy/specular only — does not flatten skin shadows!)
    add_area("Eye_Catchlight_Specular", (0.48, -2.35, 1.88), (0, -0.52, 1.575), 24.0, 0.24, (1.0, 0.98, 0.95), glossy_only=True)

    world = bpy.context.scene.world or bpy.data.worlds.new("Studio_World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.055, 0.072, 0.078, 1.0)
        bg.inputs["Strength"].default_value = 0.42

    # Portrait 85mm Camera with f/2.8 Depth of Field focused squarely on Outa's eyes!
    bpy.ops.object.camera_add(location=(0.50, -3.55, 1.58))
    cam = bpy.context.active_object
    cam.name = "Camera_Portrait_85mm"
    cam.data.lens = 85.0
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 2.8
    focus_obj = bpy.data.objects.get("Outa_Focus_Target")
    if focus_obj:
        cam.data.dof.focus_object = focus_obj
    direction = Vector((0.0, -0.35, 1.54)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    for c in list(cam.users_collection):
        c.objects.unlink(cam)
    col_c.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def configure_cycles():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.samples = 96
    sc.cycles.sample_clamp_direct = 10.0
    sc.cycles.sample_clamp_indirect = 4.0
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 3
    sc.cycles.glossy_bounces = 4
    sc.cycles.transmission_bounces = 6
    sc.cycles.transparent_max_bounces = 6
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False

    has_denoiser = len(sc.cycles.bl_rna.properties["denoiser"].enum_items) > 0
    sc.cycles.use_denoising = has_denoiser
    if not has_denoiser:
        print("[CYCLES] No built-in denoiser compiled in this Blender build; using 96/68 samples + adaptive sampling + indirect clamp.")

    sc.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast" if sc.view_settings.view_transform == "AgX" else "Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = 0.12
    sc.render.image_settings.file_format = "PNG"


def run_pass2():
    bpy.ops.wm.open_mainfile(filepath=IN_BLEND)
    col_hair = make_col("Outa_Hair_Groom")

    emit_col = bpy.data.collections.get("Outa_Hair_Emitters")
    if emit_col:
        for obj in emit_col.objects:
            obj.hide_render = True
            obj.hide_viewport = True

    # Pixar physically realistic shaders
    skin_mat = build_skin_sss_mat("Mat_Outa_Skin_SSS", (0.79, 0.50, 0.35), sss_weight=0.22, sss_scale=0.030, rough_min=0.35, rough_max=0.55, bump_str=0.032)
    face_skin_mat = build_skin_sss_mat("Mat_Outa_FaceSkin_SSS", (0.79, 0.50, 0.35), sss_weight=0.22, sss_scale=0.030, rough_min=0.35, rough_max=0.54, bump_str=0.030, face_blush=True)
    nose_mat = build_skin_sss_mat("Mat_Outa_Nose_SSS", (0.80, 0.25, 0.20), sss_weight=0.34, sss_scale=0.045, rough_min=0.26, rough_max=0.40, coat=0.22, bump_str=0.028)
    lip_mat = build_skin_sss_mat("Mat_Outa_Lips_SSS", (0.68, 0.34, 0.26), sss_weight=0.26, sss_scale=0.032, rough_min=0.30, rough_max=0.44, coat=0.20, bump_str=0.020)
    body_dark_mat = build_skin_sss_mat("Mat_Outa_BodyUnderfur", (0.075, 0.032, 0.016), sss_weight=0.02, sss_scale=0.02, rough_min=0.80, rough_max=0.92, bump_str=0.06)

    sclera_mat = build_skin_sss_mat("Mat_Outa_Sclera", (0.98, 0.96, 0.93), sss_weight=0.08, sss_scale=0.015, rough_min=0.10, rough_max=0.16, coat=0.45, bump_str=0.004)
    iris_mat = build_iris_mat()
    cornea_mat = build_cornea_mat()
    tear_mat = build_cornea_mat()
    lash_mat = build_skin_sss_mat("Mat_Outa_LashLine", (0.045, 0.024, 0.018), sss_weight=0.0, sss_scale=0.01, rough_min=0.32, rough_max=0.45, bump_str=0.005)

    mouth_mat = build_skin_sss_mat("Mat_Outa_MouthInterior", (0.042, 0.007, 0.009), sss_weight=0.08, sss_scale=0.020, rough_min=0.58, rough_max=0.72)
    tongue_mat = build_skin_sss_mat("Mat_Outa_Tongue_SSS", (0.82, 0.27, 0.27), sss_weight=0.35, sss_scale=0.040, rough_min=0.20, rough_max=0.36, coat=0.42)
    teeth_mat = build_skin_sss_mat("Mat_Outa_Teeth", (0.96, 0.93, 0.87), sss_weight=0.12, sss_scale=0.018, rough_min=0.16, rough_max=0.26, coat=0.38, bump_str=0.008)

    leather_mat = build_leather_sheen_mat("Mat_Outa_Leather_Sheen", (0.20, 0.10, 0.058), sheen_w=0.68, noise_scale=75.0)
    rope_mat = build_leather_sheen_mat("Mat_Outa_Rope_Sheen", (0.58, 0.44, 0.26), sheen_w=0.72, noise_scale=110.0)
    bark_mat = build_bark_mat()
    flint_mat = build_flint_mat()

    hair_mat = build_hair_bsdf_mat("Mat_Outa_Hair_Principled", melanin=0.64, redness=0.72, rough=0.34, radial=0.48, coat=0.14)
    brow_mat = build_hair_bsdf_mat("Mat_Outa_Brow_Hair", melanin=0.72, redness=0.66, rough=0.38, radial=0.50, coat=0.10)

    assign_mat("Outa_Body_Core", body_dark_mat)
    assign_mat("Outa_Face_Mask", face_skin_mat)
    assign_mat("Outa_Ear_L", skin_mat)
    assign_mat("Outa_Ear_R", skin_mat)
    assign_mat("Outa_Eyelid_L", skin_mat)
    assign_mat("Outa_Eyelid_R", skin_mat)
    assign_mat("Outa_Arm_L", skin_mat)
    assign_mat("Outa_Arm_R", skin_mat)
    assign_mat("Outa_Leg_L", skin_mat)
    assign_mat("Outa_Leg_R", skin_mat)
    assign_mat("Outa_Nose", nose_mat)
    assign_mat("Outa_Lips", lip_mat)
    assign_mat("Outa_Mouth_Cavity", mouth_mat)
    assign_mat("Outa_Tongue", tongue_mat)
    assign_mat("Outa_Teeth_Upper", teeth_mat)
    assign_mat("Outa_Teeth_Lower", teeth_mat)
    assign_mat("Outa_Sclera_L", sclera_mat)
    assign_mat("Outa_Sclera_R", sclera_mat)
    assign_mat("Outa_Iris_L", iris_mat)
    assign_mat("Outa_Iris_R", iris_mat)
    assign_mat("Outa_Cornea_L", cornea_mat)
    assign_mat("Outa_Cornea_R", cornea_mat)
    assign_mat("Outa_Tearline_L", tear_mat)
    assign_mat("Outa_Tearline_R", tear_mat)
    assign_mat("Outa_LashLine_L", lash_mat)
    assign_mat("Outa_LashLine_R", lash_mat)
    assign_mat("Outa_Sandals_L", leather_mat)
    assign_mat("Outa_Sandals_R", leather_mat)
    assign_mat("Outa_Spear_Shaft", bark_mat)
    assign_mat("Outa_Spear_Flint", flint_mat)
    assign_mat("Outa_Spear_Rope", rope_mat)

    build_outa_hair_groom(col_hair, hair_mat, brow_mat)

    cam = setup_3point_lighting_and_camera()
    configure_cycles()

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"[PASS 2 COMPLETE] Saved master Cycles file: {OUT_BLEND}")

    sc = bpy.context.scene

    # Render 1: 85mm f/2.8 Pixar Portrait Close-Up (whole crown tuft + shoulders, razor-sharp eyes!)
    sc.cycles.samples = 96
    sc.render.resolution_x = 640
    sc.render.resolution_y = 800
    cam.data.lens = 85.0
    cam.data.dof.aperture_fstop = 2.8
    cam.location = Vector((0.48, -3.65, 1.56))
    cam.rotation_euler = (Vector((0.0, -0.35, 1.54)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(VERIFY_DIR, "outa_cycles_portrait.png")
    bpy.ops.render.render(write_still=True)

    # Render 2: Full-Body 3/4 Turnaround (full flint spear tip + hands + snug gladiator sandals!)
    sc.cycles.samples = 68
    sc.render.resolution_x = 640
    sc.render.resolution_y = 800
    cam.data.lens = 50.0
    cam.data.dof.aperture_fstop = 4.0
    cam.location = Vector((1.65, -4.95, 1.32))
    cam.rotation_euler = (Vector((-0.08, -0.05, 1.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(VERIFY_DIR, "outa_cycles_full_3q.png")
    bpy.ops.render.render(write_still=True)

    # Render 3: Back View showcasing Rim-lit Spiky Crown & Even Chestnut Fur!
    bg_plane = bpy.data.objects.get("Studio_Backdrop")
    if bg_plane:
        bg_plane.location.y = -4.2
    cam.location = Vector((0.0, 4.95, 1.38))
    cam.rotation_euler = (Vector((0.0, 0.0, 1.16)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(VERIFY_DIR, "outa_cycles_back.png")
    bpy.ops.render.render(write_still=True)
    if bg_plane:
        bg_plane.location.y = 3.6

    print("=== ALL 3 REFINED CYCLES PIXAR RENDERS COMPLETE ===")


if __name__ == "__main__":
    run_pass2()
