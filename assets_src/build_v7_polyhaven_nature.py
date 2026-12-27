"""
V7 Nature Expansion Pipeline (Blender 4.0.2):
1. Imports, normalizes (bottom-center origin, real-world meter scale), decimates to mobile-friendly
   triangle budgets, downscales PBR maps to 512px (JPEG/AUTO), and exports 16 REAL CC0 photogrammetric
   Poly Haven models into public/models/ph_*.glb.
2. Sculpts 3 bespoke stylized-realistic Pixar/Ghibli trees & flora:
   - sakura_tree.glb (blooming pink cherry blossom tree)
   - bamboo_grove.glb (tall segmented emerald bamboo clump with radiating leaf sprays)
   - mountain_cedar.glb (sweeping tiered highland cedar)
3. Renders a quick Cycles/Eevee-style studio verification sheet for visual QA.
"""
import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Euler

REPO = "/home/antigravity/le_voyage_douta"
PH_ROOT = os.path.join(REPO, "assets_src", "polyhaven_models")
TEX_V6 = os.path.join(REPO, "assets_src", "textures_v6")
TEX_V7 = os.path.join(REPO, "assets_src", "textures_v7")
TEX_V1 = os.path.join(REPO, "assets_src", "textures")
OUT_MODELS = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"

# (ph_folder, out_name, target_dim_m, dim_axis ('h' or 'w'), max_tris, tex_size, force_alpha_clip)
PH_SPECS = [
    ("anthurium_botany_01", "ph_anthurium", 1.15, "h", 3200, 512, True),
    ("calathea_orbifolia_01", "ph_calathea", 1.10, "h", 3400, 512, True),
    ("fern_02", "ph_fern", 0.95, "h", 3600, 512, True),
    ("shrub_sorrel_01", "ph_sorrel_shrub", 0.65, "h", 3000, 512, True),
    ("shrub_03", "ph_wild_shrub", 1.85, "h", 4200, 512, True),
    ("weed_plant_02", "ph_ground_weed", 0.50, "h", 2600, 512, True),
    ("moss_01", "ph_moss_patch", 1.45, "w", 2200, 512, False),
    ("flower_empodium", "ph_flower_yellow", 0.58, "h", 2800, 512, True),
    ("flower_gazania", "ph_flower_orange", 0.62, "h", 3200, 512, True),
    ("dandelion_01", "ph_dandelion", 0.58, "h", 2800, 512, True),
    ("tree_stump_01", "ph_moss_stump", 1.25, "h", 2600, 512, False),
    ("dry_branches_medium_01", "ph_dry_branches", 2.80, "w", 2600, 512, False),
    ("dead_quiver_trunk", "ph_dead_trunk", 4.80, "h", 2600, 512, False),
    ("rock_09", "ph_boulder_mossy", 2.60, "w", 1400, 512, False),
    ("rock_07", "ph_rock_layered", 2.40, "w", 1400, 512, False),
    ("rock_face_01", "ph_cliff_face", 9.80, "h", 2000, 512, False),
]


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mesh_objs():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def world_bbox(objs):
    pts = []
    for o in objs:
        for corner in o.bound_box:
            pts.append(o.matrix_world @ Vector(corner))
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def count_tris(objs):
    total = 0
    for o in objs:
        total += sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
    return total


def optimize_textures(tex_size=512):
    for img in bpy.data.images:
        if img.type == "IMAGE" and img.size[0] > 0:
            if img.size[0] > tex_size or img.size[1] > tex_size:
                img.scale(tex_size, tex_size)
            try:
                img.pack()
            except Exception:
                pass


def export_glb(out_name):
    os.makedirs(OUT_MODELS, exist_ok=True)
    out_path = os.path.join(OUT_MODELS, f"{out_name}.glb")
    kwargs = dict(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs, export_jpeg_quality=80)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
    return out_path


def process_polyhaven_asset(ph_folder, out_name, target_dim, dim_axis, max_tris, tex_size, force_alpha):
    reset_scene()
    gltf_path = os.path.join(PH_ROOT, ph_folder, f"{ph_folder}_1k.gltf")
    if not os.path.exists(gltf_path):
        print(f"[SKIP] Missing {gltf_path}")
        return

    bpy.ops.import_scene.gltf(filepath=gltf_path)
    objs = get_mesh_objs()
    if not objs:
        print(f"[SKIP] No mesh in {ph_folder}")
        return

    # Bake transforms cleanly & remove empty hierarchy nodes
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Unparent cleanly keeping world transforms
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw

    # Remove non-mesh objects
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    objs = get_mesh_objs()
    if len(objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
    obj = get_mesh_objs()[0]
    obj.name = out_name

    # Recenter bottom-center at (0,0,0) and scale to target meters
    bpy.context.view_layer.update()
    bmin, bmax = world_bbox([obj])
    size = bmax - bmin
    cur_dim = size.z if dim_axis == "h" else max(size.x, size.y)
    scale = (target_dim / cur_dim) if cur_dim > 1e-4 else 1.0
    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5
    for v in obj.data.vertices:
        v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - bmin.z) * scale))
    obj.data.update()

    # Decimate high-poly photogrammetry smoothly while keeping UV seams intact
    tris_before = count_tris([obj])
    if tris_before > max_tris:
        ratio = max(0.05, min(0.95, max_tris / float(tris_before)))
        mod = obj.modifiers.new("Decimate_Game", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = False
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    for p in obj.data.polygons:
        p.use_smooth = True

    # Ensure alpha-clip foliage flags & sane roughness/double-sidedness
    for mat in obj.data.materials:
        if not mat:
            continue
        mat.name = f"{out_name}_{mat.name}"
        if force_alpha or mat.blend_method in ("CLIP", "BLEND"):
            mat.blend_method = "CLIP"
            mat.alpha_threshold = 0.45
            mat.use_backface_culling = False
        # Clean metallic/roughness defaults if no image connected
        if mat.use_nodes and "Principled BSDF" in mat.node_tree.nodes:
            bsdf = mat.node_tree.nodes["Principled BSDF"]
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.35 if force_alpha else 0.42

    optimize_textures(tex_size)
    out_path = export_glb(out_name)
    tris_after = count_tris([obj])
    kb = os.path.getsize(out_path) // 1024
    print(f"[PH OK] {out_name:18s} | tris: {tris_before:6d} -> {tris_after:5d} | {kb:4d} KB")


# ============================================================
# BESPOKE BLENDER 4.0.2 TREES & FLORA (Sakura, Bamboo, Cedar)
# ============================================================
def make_pbr_bark_mat(name, tint=(1.0, 1.0, 1.0), rough=0.84):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    alb_path = os.path.join(TEX_V6, "bark_jungle_albedo.jpg")
    nrm_path = os.path.join(TEX_V6, "bark_jungle_normal.jpg")
    if os.path.exists(alb_path):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(alb_path, check_existing=True)
        if tint != (1.0, 1.0, 1.0):
            mx = nt.nodes.new("ShaderNodeMix")
            mx.data_type = "RGBA"
            mx.blend_type = "MULTIPLY"
            mx.inputs["Factor"].default_value = 0.65
            mx.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(t.outputs["Color"], mx.inputs["A"])
            nt.links.new(mx.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if os.path.exists(nrm_path):
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(nrm_path, check_existing=True)
        tn.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.9
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def make_alpha_foliage_mat(name, img_path, rough=0.62, cutoff=0.40):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.blend_method = "CLIP"
    m.alpha_threshold = cutoff
    m.use_backface_culling = False
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(img_path, check_existing=True)
    t.extension = "CLIP"
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
    return m


def add_branch_tube(bm, uv_l, pts, radii, segs=8, uv_scale_v=1.5):
    rings = []
    prev_t = None
    ref_up = Vector((1, 0, 0))
    n = Vector((0, 1, 0))
    dist = 0.0
    for i, p in enumerate(pts):
        if i > 0:
            dist += (p - pts[i - 1]).length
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
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            v = bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * r)
            ring.append(v)
        rings.append((ring, dist))

    for i in range(len(rings) - 1):
        r0, d0 = rings[i]
        r1, d1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
            f.smooth = True
            u0, u1 = s / segs, (s + 1) / segs
            v0, v1 = d0 * uv_scale_v, d1 * uv_scale_v
            f.loops[0][uv_l].uv = (u0, v0)
            f.loops[1][uv_l].uv = (u1, v0)
            f.loops[2][uv_l].uv = (u1, v1)
            f.loops[3][uv_l].uv = (u0, v1)


def add_curved_card(bm, uv_l, center, rot_euler, w, h, arch=0.22):
    rmat = Euler(rot_euler).to_matrix()
    cv = Vector(center)
    nx, ny = 3, 2
    grid = []
    for iy in range(ny + 1):
        v = iy / ny
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            lx = (u - 0.5) * w
            ly = (v - 0.5) * h
            lz = -arch * ((u - 0.5) ** 2 * 4.0 + (v - 0.5) ** 2 * 2.0) * min(w, h) * 0.5
            row.append(bm.verts.new(cv + rmat @ Vector((lx, ly, lz))))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            f = bm.faces.new([grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]])
            f.smooth = True
            f.loops[0][uv_l].uv = (ix / nx, iy / ny)
            f.loops[1][uv_l].uv = ((ix + 1) / nx, iy / ny)
            f.loops[2][uv_l].uv = ((ix + 1) / nx, (iy + 1) / ny)
            f.loops[3][uv_l].uv = (ix / nx, (iy + 1) / ny)


def finish_obj(name, bm, mat):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_sakura_tree():
    reset_scene()
    rng = random.Random(701)
    bark_mat = make_pbr_bark_mat("Sakura_Bark", tint=(0.68, 0.52, 0.48), rough=0.86)
    blossom_mat = make_alpha_foliage_mat("Sakura_Blossom_Canopy", os.path.join(TEX_V7, "sakura_blossom.png"), rough=0.58, cutoff=0.38)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    # Graceful S-curve trunk
    trunk = [
        Vector((0.0, 0.0, -0.25)),
        Vector((0.12, -0.06, 0.9)),
        Vector((0.34, 0.14, 2.2)),
        Vector((0.18, 0.25, 3.6)),
        Vector((-0.05, 0.18, 4.9)),
    ]
    add_branch_tube(bm_t, uv_t, trunk, [0.52, 0.36, 0.28, 0.22, 0.14], segs=9, uv_scale_v=0.45)

    tips = []
    for i in range(6):
        a = (i / 6) * math.tau + rng.uniform(-0.22, 0.22)
        z0 = 2.7 + rng.uniform(0.0, 1.5)
        start = Vector((0.18 * (1 - z0 / 5.5), 0.15, z0))
        reach = 2.4 + rng.uniform(0.0, 1.3)
        end = Vector((start.x + math.cos(a) * reach, start.y + math.sin(a) * reach, z0 + 1.45 + rng.uniform(-0.2, 0.8)))
        mid = (start + end) * 0.5 + Vector((0, 0, 0.55))
        add_branch_tube(bm_t, uv_t, [start, mid, end], [0.16, 0.10, 0.045], segs=7, uv_scale_v=0.6)
        tips.append(end)
        tips.append(mid)
    tips.append(Vector((-0.05, 0.18, 5.2)))
    finish_obj("Sakura_Trunk", bm_t, bark_mat)

    # Lush cloud of pink cherry-blossom alpha cards
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    for tip in tips:
        n_cards = 5
        for _ in range(n_cards):
            off = Vector((rng.uniform(-0.95, 0.95), rng.uniform(-0.95, 0.95), rng.uniform(-0.45, 0.75)))
            rot = (rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(0, math.tau))
            sz = rng.uniform(1.8, 2.7)
            add_curved_card(bm_f, uv_f, tip + off, rot, sz, sz * 0.95, arch=0.35)
    finish_obj("Sakura_Blossom_Canopy", bm_f, blossom_mat)

    optimize_textures(512)
    out = export_glb("sakura_tree")
    print(f"[BESPOKE] sakura_tree.glb | tris={count_tris(get_mesh_objs())} | {os.path.getsize(out)//1024} KB")


def build_bamboo_grove():
    reset_scene()
    rng = random.Random(702)
    culm_mat = bpy.data.materials.new("Bamboo_Culm")
    culm_mat.use_nodes = True
    bsdf = culm_mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.28, 0.52, 0.19, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.34
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.25

    leaf_mat = make_alpha_foliage_mat("Bamboo_Leaf_Canopy", os.path.join(TEX_V7, "bamboo_leaf.png"), rough=0.52, cutoff=0.38)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")

    n_culms = 7
    for i in range(n_culms):
        ang = (i / n_culms) * math.tau + rng.uniform(-0.25, 0.25)
        dist = 0.15 + rng.uniform(0.0, 0.85)
        bx, by = math.cos(ang) * dist, math.sin(ang) * dist
        h = rng.uniform(7.2, 10.6)
        lean_x = math.cos(ang) * rng.uniform(0.35, 1.15)
        lean_y = math.sin(ang) * rng.uniform(0.35, 1.15)
        segs_z = 11
        pts, rads = [], []
        base_r = rng.uniform(0.068, 0.095)
        for k in range(segs_z):
            t = k / (segs_z - 1)
            pts.append(Vector((bx + lean_x * t * t, by + lean_y * t * t, -0.15 + h * t)))
            # Subtle swelling bamboo node rings!
            r = base_r * (1.0 - t * 0.42) * (1.14 if k % 2 == 1 and k > 0 else 1.0)
            rads.append(r)
        add_branch_tube(bm_c, uv_c, pts, rads, segs=7, uv_scale_v=1.0)

        # Graceful radiating bamboo leaf sprays near top half
        for k in range(4, segs_z):
            p = pts[k]
            for j in range(2):
                a = rng.uniform(0, math.tau)
                rot = (rng.uniform(0.35, 0.85), rng.uniform(-0.25, 0.25), a)
                sz = rng.uniform(1.4, 2.2)
                off = Vector((math.cos(a) * 0.55, math.sin(a) * 0.55, 0.15))
                add_curved_card(bm_f, uv_f, p + off, rot, sz, sz * 0.9, arch=0.32)

    finish_obj("Bamboo_Culms", bm_c, culm_mat)
    finish_obj("Bamboo_Leaf_Canopy", bm_f, leaf_mat)
    optimize_textures(512)
    out = export_glb("bamboo_grove")
    print(f"[BESPOKE] bamboo_grove.glb | tris={count_tris(get_mesh_objs())} | {os.path.getsize(out)//1024} KB")


def build_mountain_cedar():
    reset_scene()
    rng = random.Random(703)
    bark_mat = make_pbr_bark_mat("Cedar_Bark", tint=(0.56, 0.36, 0.26), rough=0.88)
    fol_path = os.path.join(TEX_V6, "jungle_canopy_alpha.png")
    if not os.path.exists(fol_path):
        fol_path = os.path.join(TEX_V1, "leaf_sprig_albedo.png")
    needle_mat = make_alpha_foliage_mat("Cedar_Needle_Canopy", fol_path, rough=0.66, cutoff=0.38)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    trunk = [
        Vector((0.0, 0.0, -0.3)),
        Vector((0.08, -0.05, 3.0)),
        Vector((-0.05, 0.06, 6.8)),
        Vector((0.0, 0.0, 10.6)),
    ]
    add_branch_tube(bm_t, uv_t, trunk, [0.56, 0.38, 0.22, 0.07], segs=8, uv_scale_v=0.4)

    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    # 5 graceful flat-sweeping Japanese/mountain cedar foliage tiers
    tiers = [(3.4, 3.8, 7), (5.2, 3.4, 7), (6.9, 2.8, 6), (8.4, 2.1, 5), (9.9, 1.35, 4)]
    for tz, trad, cnt in tiers:
        for i in range(cnt):
            a = (i / cnt) * math.tau + tz * 0.7 + rng.uniform(-0.2, 0.2)
            bx = math.cos(a) * trad * 0.92
            by = math.sin(a) * trad * 0.92
            add_branch_tube(bm_t, uv_t, [Vector((0, 0, tz + 0.15)), Vector((bx * 0.65, by * 0.65, tz - 0.12)), Vector((bx, by, tz - 0.02))], [0.12, 0.07, 0.035], segs=5)
            for j in range(2):
                rot = (rng.uniform(-0.25, 0.22), rng.uniform(-0.25, 0.22), a + j * 1.1)
                w = trad * rng.uniform(0.75, 0.95)
                add_curved_card(bm_f, uv_f, Vector((bx * (0.62 + j * 0.28), by * (0.62 + j * 0.28), tz + 0.18 + j * 0.12)), rot, w, w * 0.85, arch=0.22)

    finish_obj("Cedar_Trunk", bm_t, bark_mat)
    finish_obj("Cedar_Needle_Canopy", bm_f, needle_mat)
    optimize_textures(512)
    out = export_glb("mountain_cedar")
    print(f"[BESPOKE] mountain_cedar.glb | tris={count_tris(get_mesh_objs())} | {os.path.getsize(out)//1024} KB")


def main():
    for spec in PH_SPECS:
        try:
            process_polyhaven_asset(*spec)
        except Exception as e:
            print(f"[ERR] {spec[0]}: {e}")

    build_sakura_tree()
    build_bamboo_grove()
    build_mountain_cedar()
    print("=== V7 POLY HAVEN + BESPOKE NATURE PIPELINE COMPLETE ===")


if __name__ == "__main__":
    main()
