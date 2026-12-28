"""
Finishes the 4 remaining lean CC0 Poly Haven V13 assets (skipping the 209MB/261MB raw trees)
and sculpts lightweight mobile-friendly Blender versions of:
- jacaranda_tree.glb (spreading violet-lavender flowering tree)
- alpine_pine_sapling.glb (lush young pine sapling)
Then renders v13_polyhaven_sheet.png showcasing ALL 14 new V13 assets!
"""
import os
import sys
import math
import random
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, "/home/antigravity/le_voyage_douta/assets_src")
from build_v13_polyhaven_and_details import (
    OUT_MODELS, VERIFY_DIR, reset_scene, process_asset, render_contact_sheet, export_glb
)

TEX_V6 = "/home/antigravity/le_voyage_douta/assets_src/textures_v6"
TEX_V7 = "/home/antigravity/le_voyage_douta/assets_src/textures_v7"

REMAINING_PH = [
    ("root_cluster_01", "ph_root_cluster", 2.80, "w", 2000, 512, False),
    ("periwinkle_plant", "ph_periwinkle", 0.56, "h", 2600, 512, True),
    ("shrub_01", "ph_flowering_shrub", 1.65, "h", 3600, 512, True),
    ("tree_stump_02", "ph_stump_alt", 1.15, "h", 2200, 512, False),
]


def add_branch(bm, uv_layer, pts, radii, segs=7):
    rings = []
    prev_t = None
    n = Vector((1, 0, 0))
    for i, p in enumerate(pts):
        p = Vector(p)
        t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        if t.length < 1e-5:
            t = Vector((0, 0, 1))
        if prev_t is None:
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
            n = t.cross(ref).normalized()
        else:
            n = (prev_t.rotation_difference(t) @ n).normalized()
        b = t.cross(n).normalized()
        prev_t = t
        r = radii[i]
        ring = [bm.verts.new(p + (n * math.cos(s / segs * math.tau) + b * math.sin(s / segs * math.tau)) * r) for s in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        v0, v1 = i * 0.5, (i + 1) * 0.5
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
            f.smooth = True
            for lp, uv in zip(f.loops, [(s / segs, v0), ((s + 1) / segs, v0), ((s + 1) / segs, v1), (s / segs, v1)]):
                lp[uv_layer].uv = uv


def add_card_cluster(bm, uv_layer, center, count, radius, card_w, card_h, rng):
    for _ in range(count):
        ang = rng.uniform(0, math.tau)
        elev = rng.uniform(-0.25, 0.72)
        dist = rng.uniform(0.15, radius)
        c = Vector(center) + Vector((math.cos(ang) * math.cos(elev) * dist, math.sin(ang) * math.cos(elev) * dist, math.sin(elev) * dist * 0.65))
        rm = Euler((rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, math.tau))).to_matrix()
        v0 = bm.verts.new(c + rm @ Vector((-card_w * 0.5, -card_h * 0.5, 0)))
        v1 = bm.verts.new(c + rm @ Vector((card_w * 0.5, -card_h * 0.5, 0)))
        v2 = bm.verts.new(c + rm @ Vector((card_w * 0.5, card_h * 0.5, 0.14 * card_h)))
        v3 = bm.verts.new(c + rm @ Vector((-card_w * 0.5, card_h * 0.5, 0.14 * card_h)))
        f = bm.faces.new([v0, v1, v2, v3])
        f.smooth = True
        for lp, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            lp[uv_layer].uv = uv


def tint_rgba_texture(src_path, dst_path, mult_rgb, size=512):
    if os.path.exists(dst_path):
        return dst_path
    from PIL import Image
    import numpy as np
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    im = Image.open(src_path).convert("RGBA")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    arr[..., 0] = np.clip(arr[..., 0] * mult_rgb[0] + (1.0 - mult_rgb[0]) * 18.0, 0, 255)
    arr[..., 1] = np.clip(arr[..., 1] * mult_rgb[1], 0, 255)
    arr[..., 2] = np.clip(arr[..., 2] * mult_rgb[2], 0, 255)
    arr[..., 3] = np.clip(arr[..., 3] * 1.15, 0, 255)
    out = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    if dst_path.lower().endswith((".jpg", ".jpeg")):
        out = out.convert("RGB")
    out.save(dst_path, optimize=True)
    return dst_path


def make_jacaranda_texture():
    dst = "/home/antigravity/le_voyage_douta/assets_src/textures_v13/jacaranda_blossom.png"
    if os.path.exists(dst):
        return dst
    from PIL import Image
    import numpy as np
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    src = os.path.join(TEX_V7, "sakura_blossom.png")
    im = Image.open(src).convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    arr[..., 0] = np.clip(0.32 + lum * 0.56, 0.0, 1.0)
    arr[..., 1] = np.clip(0.18 + lum * 0.44, 0.0, 1.0)
    arr[..., 2] = np.clip(0.62 + lum * 0.36, 0.0, 1.0)
    arr[..., 3] = np.clip(arr[..., 3] * 1.12, 0.0, 1.0)
    Image.fromarray((arr * 255.0).astype(np.uint8), mode="RGBA").save(dst, optimize=True)
    return dst


def make_pine_sapling_texture():
    dst = "/home/antigravity/le_voyage_douta/assets_src/textures_v13/pine_sapling_needles.png"
    if os.path.exists(dst):
        return dst
    from PIL import Image
    import numpy as np
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    src = os.path.join(TEX_V7, "bamboo_leaf.png")
    im = Image.open(src).convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    arr[..., 0] = np.clip(0.08 + lum * 0.30, 0.0, 1.0)
    arr[..., 1] = np.clip(0.24 + lum * 0.52, 0.0, 1.0)
    arr[..., 2] = np.clip(0.10 + lum * 0.24, 0.0, 1.0)
    arr[..., 3] = np.clip(arr[..., 3] * 1.15, 0.0, 1.0)
    Image.fromarray((arr * 255.0).astype(np.uint8), mode="RGBA").save(dst, optimize=True)
    return dst


def build_tex_mat(name, img_path, rough=0.70, alpha_clip=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.32
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(img_path, check_existing=False)
    if img.size[0] > 512:
        img.scale(512, 512)
    try:
        img.pack()
    except Exception:
        pass
    tex.image = img
    # Direct link so glTF 2.0 preserves BaseColor + Alpha cutout cleanly!
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        m.blend_method = "CLIP"
        m.alpha_threshold = 0.38
        m.use_backface_culling = False
    return m


def build_jacaranda_tree():
    reset_scene()
    rng = random.Random(1301)
    bm_tr = bmesh.new()
    uv_tr = bm_tr.loops.layers.uv.new()
    add_branch(bm_tr, uv_tr, [(0, 0, -0.1), (0.05, 0.04, 1.2), (-0.1, 0.08, 2.5), (0.06, -0.05, 3.8), (0.12, 0.06, 4.9)],
               [0.44, 0.34, 0.28, 0.22, 0.14], segs=9)
    crowns = []
    for k in range(5):
        a = k / 5 * math.tau + 0.3
        p1 = Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, 5.1))
        p2 = Vector((math.cos(a) * 2.9, math.sin(a) * 2.9, 5.8 + (k % 2) * 0.45))
        add_branch(bm_tr, uv_tr, [(0.05, 0.02, 3.7), p1, p2], [0.18, 0.12, 0.06], segs=6)
        crowns.append((p2, 1.75))
    crowns.append((Vector((0.0, 0.0, 6.45)), 1.95))

    bark_tex = tint_rgba_texture(
        os.path.join(TEX_V6, "bark_jungle_albedo.jpg"),
        "/home/antigravity/le_voyage_douta/assets_src/textures_v13/jacaranda_bark.jpg",
        (0.76, 0.66, 0.60),
    )
    m_bark = build_tex_mat("Jacaranda_Bark", bark_tex, rough=0.80)
    me_tr = bpy.data.meshes.new("Jacaranda_Trunk")
    bm_tr.to_mesh(me_tr)
    bm_tr.free()
    o_tr = bpy.data.objects.new("Jacaranda_Trunk", me_tr)
    o_tr.data.materials.append(m_bark)
    bpy.context.collection.objects.link(o_tr)

    bm_bl = bmesh.new()
    uv_bl = bm_bl.loops.layers.uv.new()
    for cpos, rad in crowns:
        add_card_cluster(bm_bl, uv_bl, cpos, 32, rad, 1.68, 1.68, rng)
    blossom_tex = make_jacaranda_texture()
    m_bl = build_tex_mat("Jacaranda_Blossom_Canopy", blossom_tex, rough=0.64, alpha_clip=True)
    me_bl = bpy.data.meshes.new("Jacaranda_Blossoms")
    bm_bl.to_mesh(me_bl)
    bm_bl.free()
    o_bl = bpy.data.objects.new("Jacaranda_Blossoms", me_bl)
    o_bl.data.materials.append(m_bl)
    bpy.context.collection.objects.link(o_bl)

    p = export_glb("jacaranda_tree")
    print(f"[BESPOKE OK] jacaranda_tree.glb -> {os.path.getsize(p)//1024} KB")


def build_alpine_pine_sapling():
    reset_scene()
    rng = random.Random(1302)
    bm_tr = bmesh.new()
    uv_tr = bm_tr.loops.layers.uv.new()
    add_branch(bm_tr, uv_tr, [(0, 0, -0.1), (0.02, 0.01, 1.1), (-0.01, 0.02, 2.2), (0, 0, 3.0)],
               [0.14, 0.10, 0.06, 0.025], segs=7)
    bark_tex = tint_rgba_texture(
        os.path.join(TEX_V6, "bark_jungle_albedo.jpg"),
        "/home/antigravity/le_voyage_douta/assets_src/textures_v13/sapling_bark.jpg",
        (0.68, 0.50, 0.36),
    )
    m_bark = build_tex_mat("Sapling_Bark", bark_tex, rough=0.80)
    me_tr = bpy.data.meshes.new("Sapling_Trunk")
    bm_tr.to_mesh(me_tr)
    bm_tr.free()
    o_tr = bpy.data.objects.new("Sapling_Trunk", me_tr)
    o_tr.data.materials.append(m_bark)
    bpy.context.collection.objects.link(o_tr)

    bm_nd = bmesh.new()
    uv_nd = bm_nd.loops.layers.uv.new()
    for tier, z, rad, cnt in [(0, 1.0, 1.05, 18), (1, 1.65, 0.84, 16), (2, 2.25, 0.58, 12), (3, 2.75, 0.34, 8)]:
        add_card_cluster(bm_nd, uv_nd, Vector((0, 0, z)), cnt, rad, 1.05, 0.86, rng)
    needle_tex = make_pine_sapling_texture()
    m_nd = build_tex_mat("PineSapling_Needles", needle_tex, rough=0.68, alpha_clip=True)
    me_nd = bpy.data.meshes.new("Sapling_Needles")
    bm_nd.to_mesh(me_nd)
    bm_nd.free()
    o_nd = bpy.data.objects.new("Sapling_Needles", me_nd)
    o_nd.data.materials.append(m_nd)
    bpy.context.collection.objects.link(o_nd)

    p = export_glb("alpine_pine_sapling")
    print(f"[BESPOKE OK] alpine_pine_sapling.glb -> {os.path.getsize(p)//1024} KB")


def render_v13_sheet(exported_names):
    from build_v13_polyhaven_and_details import world_bbox
    reset_scene()
    cols = 5
    spacing_x = 2.85
    spacing_y = 2.85
    for idx, name in enumerate(exported_names):
        path = os.path.join(OUT_MODELS, f"{name}.glb")
        if not os.path.exists(path):
            continue
        bpy.ops.import_scene.gltf(filepath=path)
        roots = [o for o in bpy.context.selected_objects if o.parent is None]
        meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]
        if not meshes:
            continue
        bpy.context.view_layer.update()
        bmin, bmax = world_bbox(meshes)
        span = max(bmax.x - bmin.x, bmax.y - bmin.y, bmax.z - bmin.z, 0.01)
        fit = 2.05 / span
        r = idx // cols
        c = idx % cols
        cx = (bmin.x + bmax.x) * 0.5
        cy = (bmin.y + bmax.y) * 0.5
        for o in roots:
            o.scale = (o.scale.x * fit, o.scale.y * fit, o.scale.z * fit)
            o.location = (
                (c - 2.0) * spacing_x - cx * fit,
                (1.0 - r) * spacing_y - cy * fit,
                -bmin.z * fit,
            )

    bpy.ops.object.light_add(type="SUN", location=(6, -6, 10))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(48), 0, math.radians(-28))
    bpy.ops.object.light_add(type="AREA", location=(-6, -3, 6))
    fill = bpy.context.active_object
    fill.data.energy = 320
    fill.data.size = 7.0
    fill.data.color = (0.86, 0.94, 1.0)
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.20, 0.30, 0.36, 1.0)
        bg.inputs["Strength"].default_value = 0.95

    bpy.ops.object.camera_add(location=(0.0, -17.0, 9.2), rotation=(math.radians(60), 0, 0))
    cam = bpy.context.active_object
    cam.data.lens = 34
    bpy.context.scene.camera = cam
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.view_settings.view_transform = "Filmic"
    os.makedirs(VERIFY_DIR, exist_ok=True)
    sc.render.filepath = os.path.join(VERIFY_DIR, "v13_polyhaven_sheet.png")
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {sc.render.filepath}")


def main():
    done = [
        "ph_quiver_tree", "ph_desert_boulder", "ph_desert_succulent", "ph_desert_bush",
        "ph_lambis_shell", "ph_beach_stones", "ph_coast_rocks", "ph_beach_grass",
        "ph_root_cluster", "ph_periwinkle", "ph_flowering_shrub", "ph_stump_alt",
    ]
    only_bespoke = "--bespoke-only" in sys.argv
    if not only_bespoke:
        for spec in REMAINING_PH:
            process_asset(*spec)
    build_jacaranda_tree()
    done.append("jacaranda_tree")
    build_alpine_pine_sapling()
    done.append("alpine_pine_sapling")
    render_v13_sheet(done)
    print(f"=== V13 NATURE PACK COMPLETE: {len(done)} models ready ===")


if __name__ == "__main__":
    main()
