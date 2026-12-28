"""
V13 CC0 Photogrammetry Nature Expansion Pipeline (Blender 4.0.2):
Imports, normalizes (bottom-center origin, real-world meter scale), decimates to lean
mobile-friendly triangle budgets, downscales PBR maps to 512px (JPEG/AUTO), embeds textures,
and exports 14 additional CC0 Poly Haven models into public/models/ph_*.glb.
Also renders an Eevee contact sheet (v13_polyhaven_sheet.png) for visual verification!
"""
import os
import math
import bpy
from mathutils import Vector

REPO = "/home/antigravity/le_voyage_douta"
PH_ROOT = os.path.join(REPO, "assets_src", "polyhaven_models")
OUT_MODELS = os.path.join(REPO, "public", "models")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"

# (ph_folder, out_name, target_dim_m, dim_axis ('h' or 'w'), max_tris, tex_size, force_alpha_clip)
PH_V13_SPECS = [
    ("quiver_tree_01", "ph_quiver_tree", 5.80, "h", 3400, 512, True),
    ("namaqualand_boulder_02", "ph_desert_boulder", 3.20, "w", 1500, 512, False),
    ("crystalline_iceplant", "ph_desert_succulent", 0.72, "w", 2400, 512, True),
    ("wild_rooibos_bush", "ph_desert_bush", 1.15, "h", 2600, 512, True),
    ("lambis_shell", "ph_lambis_shell", 0.58, "w", 1200, 512, False),
    ("sand_rocks_small_01", "ph_beach_stones", 1.65, "w", 1200, 512, False),
    ("coast_rocks_01", "ph_coast_rocks", 4.80, "w", 1800, 512, False),
    ("grass_bermuda_01", "ph_beach_grass", 0.65, "h", 1800, 512, True),
    ("jacaranda_tree", "ph_jacaranda_tree", 7.40, "h", 4800, 512, True),
    ("pine_sapling_medium", "ph_pine_sapling", 2.90, "h", 3400, 512, True),
    ("root_cluster_01", "ph_root_cluster", 2.80, "w", 2000, 512, False),
    ("periwinkle_plant", "ph_periwinkle", 0.56, "h", 2600, 512, True),
    ("shrub_01", "ph_flowering_shrub", 1.65, "h", 3600, 512, True),
    ("tree_stump_02", "ph_stump_alt", 1.15, "h", 2200, 512, False),
]


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mesh_objs():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def world_bbox(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return (
        Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
        Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))),
    )


def count_tris(objs):
    return sum(max(0, len(p.vertices) - 2) for o in objs for p in o.data.polygons)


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


def process_asset(ph_folder, out_name, target_dim, dim_axis, max_tris, tex_size, force_alpha):
    reset_scene()
    gltf_path = os.path.join(PH_ROOT, ph_folder, f"{ph_folder}_1k.gltf")
    if not os.path.exists(gltf_path):
        print(f"[SKIP] Missing {gltf_path}")
        return False

    bpy.ops.import_scene.gltf(filepath=gltf_path)
    objs = get_mesh_objs()
    if not objs:
        print(f"[SKIP] No mesh in {ph_folder}")
        return False

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw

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

    tris_before = count_tris([obj])
    if tris_before > max_tris:
        ratio = max(0.04, min(0.95, max_tris / float(tris_before)))
        mod = obj.modifiers.new("Decimate_Game", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = False
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    for p in obj.data.polygons:
        p.use_smooth = True

    for mat in obj.data.materials:
        if not mat:
            continue
        mat.name = f"{out_name}_{mat.name}"
        if force_alpha or mat.blend_method in ("CLIP", "BLEND"):
            mat.blend_method = "CLIP"
            mat.alpha_threshold = 0.42
            mat.use_backface_culling = False
        if mat.use_nodes and "Principled BSDF" in mat.node_tree.nodes:
            bsdf = mat.node_tree.nodes["Principled BSDF"]
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.35 if force_alpha else 0.42

    optimize_textures(tex_size)
    out_path = export_glb(out_name)
    tris_after = count_tris([obj])
    kb = os.path.getsize(out_path) // 1024
    print(f"[PH13 OK] {out_name:22s} | tris: {tris_before:6d} -> {tris_after:5d} | {kb:4d} KB")
    return True


def render_contact_sheet(exported_names):
    reset_scene()
    cols = 5
    spacing_x = 3.2
    spacing_y = 3.0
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
        fit = 2.0 / span
        r = idx // cols
        c = idx % cols
        for o in roots:
            o.scale = (o.scale.x * fit, o.scale.y * fit, o.scale.z * fit)
            o.location = (
                (c - 2.0) * spacing_x,
                (1.0 - r) * spacing_y,
                -bmin.z * fit,
            )

    bpy.ops.object.light_add(type="SUN", location=(6, -6, 10))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(48), 0, math.radians(-28))
    bpy.ops.object.light_add(type="AREA", location=(-6, -3, 6))
    fill = bpy.context.active_object
    fill.data.energy = 260
    fill.data.size = 6.0
    fill.data.color = (0.85, 0.94, 1.0)
    world = bpy.context.scene.world or bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.20, 0.30, 0.34, 1.0)
        bg.inputs["Strength"].default_value = 0.95

    bpy.ops.object.camera_add(location=(0.0, -14.5, 6.2), rotation=(math.radians(67), 0, 0))
    bpy.context.scene.camera = bpy.context.active_object
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.view_settings.view_transform = "Filmic"
    os.makedirs(VERIFY_DIR, exist_ok=True)
    sc.render.filepath = os.path.join(VERIFY_DIR, "v13_polyhaven_sheet.png")
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {sc.render.filepath}")


def main():
    done = []
    for spec in PH_V13_SPECS:
        if process_asset(*spec):
            done.append(spec[1])
    render_contact_sheet(done)
    print(f"=== Exported {len(done)}/{len(PH_V13_SPECS)} V13 CC0 Poly Haven models ===")


if __name__ == "__main__":
    main()
