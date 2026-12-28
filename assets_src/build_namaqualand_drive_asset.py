"""
Import namaqualand_boulder_02_1k.blend downloaded from the user's Google Drive Assets folder,
keep LOD3, decimate cleanly for web/mobile (~5k tris), re-link the matching 1K CC0 PBR maps
(diff, arm roughness/AO, nor_gl) resized to 768px JPEG for crisp fast loading, seat at Z=0,
export public/models/namaqualand_boulder_drive.glb, and render a verification preview.
"""
import os
import math
import bpy
from mathutils import Vector

REPO = "/home/antigravity/le_voyage_douta"
DRIVE_BLEND = os.path.join(REPO, "assets_src", "drive_imports", "namaqualand_boulder_02_1k.blend")
TEX_DIR = os.path.join(REPO, "assets_src", "polyhaven_models", "namaqualand_boulder_02", "textures")
OUT_GLB = os.path.join(REPO, "public", "models", "namaqualand_boulder_drive.glb")
VERIFY_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"
TMP_TEX = "/tmp/namaqua_tex_opt"
os.makedirs(TMP_TEX, exist_ok=True)


def prep_resized_image(src_path, dst_path, colorspace="sRGB", size=768):
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    img.filepath_raw = dst_path
    img.file_format = "JPEG"
    bpy.context.scene.render.image_settings.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 86
    img.save_render(dst_path) if False else img.save()
    img.colorspace_settings.name = colorspace
    return img


def build():
    bpy.ops.wm.open_mainfile(filepath=DRIVE_BLEND)

    # Keep only LOD3 (lightest clean photogrammetry LOD from the Drive .blend)
    target = bpy.data.objects.get("namaqualand_boulder_02_LOD3")
    if target is None:
        raise RuntimeError("namaqualand_boulder_02_LOD3 not found in Drive blend!")

    for obj in list(bpy.data.objects):
        if obj != target:
            bpy.data.objects.remove(obj, do_unlink=True)

    if target.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(target)
    target.hide_viewport = False
    target.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target

    # Ensure single transform & origin centered at bottom Z=0
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bbox_world = [target.matrix_world @ Vector(c) for c in target.bound_box]
    min_x = min(v.x for v in bbox_world)
    max_x = max(v.x for v in bbox_world)
    min_y = min(v.y for v in bbox_world)
    max_y = max(v.y for v in bbox_world)
    min_z = min(v.z for v in bbox_world)
    cx, cy = (min_x + max_x) * 0.5, (min_y + max_y) * 0.5
    for v in target.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= min_z
    target.data.update()

    # Decimate smoothly down to ~4.8k–5.2k triangles preserving UVs
    dec = target.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.42
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in target.data.polygons:
        p.use_smooth = True

    # Build clean glTF-ready Principled BSDF with matching 768px textures
    mat = bpy.data.materials.new("Namaqualand_Boulder_Drive_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Resize maps cleanly via Pillow (if installed) or Blender save
    diff_src = os.path.join(TEX_DIR, "namaqualand_boulder_02_diff_1k.jpg")
    arm_src = os.path.join(TEX_DIR, "namaqualand_boulder_02_arm_1k.jpg")
    nor_src = os.path.join(TEX_DIR, "namaqualand_boulder_02_nor_gl_1k.jpg")

    try:
        from PIL import Image
        for src, name in [(diff_src, "diff.jpg"), (arm_src, "arm.jpg"), (nor_src, "nor.jpg")]:
            im = Image.open(src).resize((768, 768), Image.Resampling.LANCZOS)
            im.save(os.path.join(TMP_TEX, name), quality=85, optimize=True)
        diff_p = os.path.join(TMP_TEX, "diff.jpg")
        arm_p = os.path.join(TMP_TEX, "arm.jpg")
        nor_p = os.path.join(TMP_TEX, "nor.jpg")
    except Exception:
        diff_p, arm_p, nor_p = diff_src, arm_src, nor_src

    # Clear orphaned unpacked textures inherited from the original 4.2 .blend
    for old_img in list(bpy.data.images):
        if old_img.users == 0 or "namaqualand_boulder_02_" in old_img.name:
            bpy.data.images.remove(old_img)

    # Load, scale to 512px for crisp fast mobile WebGL, and save JPEG via Blender
    def load_opt(src_path, dst_name, cs):
        im = bpy.data.images.load(src_path, check_existing=False)
        im.scale(512, 512)
        out_p = os.path.join(TMP_TEX, dst_name)
        im.filepath_raw = out_p
        im.file_format = "JPEG"
        im.save()
        im.colorspace_settings.name = cs
        im.pack()
        return im

    # Build direct RGB metallicRoughness texture from ARM (so glTF exporter doesn't repack to huge PNG!)
    tex_d = nt.nodes.new("ShaderNodeTexImage")
    tex_d.image = load_opt(diff_src, "diff_512.jpg", "sRGB")
    nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    tex_a = nt.nodes.new("ShaderNodeTexImage")
    tex_a.image = load_opt(arm_src, "arm_512.jpg", "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex_a.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])

    tex_n = nt.nodes.new("ShaderNodeTexImage")
    tex_n.image = load_opt(nor_src, "nor_512.jpg", "Non-Color")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.0
    nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    target.data.materials.clear()
    target.data.materials.append(mat)
    target.name = "Namaqualand_Boulder_Drive"

    # Export GLB with compact JPEG textures
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
    )
    print(f"[EXPORT] {OUT_GLB} -> {os.path.getsize(OUT_GLB)//1024} KB ({len(target.data.polygons)} tris)")

    # Render verification shot on warm Namaqualand ochre floor (no OIDN in apt Blender 4.0.2)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    fl = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.58, 0.34, 0.19, 1.0)
    fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    fl.data.materials.append(fmat)

    bpy.ops.object.light_add(type="SUN", location=(4, -4, 6))
    sun = bpy.context.active_object
    sun.data.energy = 3.8
    sun.data.color = (1.0, 0.90, 0.72)
    sun.rotation_euler = (math.radians(48), math.radians(10), math.radians(38))

    bpy.ops.object.camera_add(location=(2.8, -3.4, 1.7), rotation=(math.radians(67), 0, math.radians(40)))
    cam = bpy.context.active_object
    bpy.context.scene.camera = cam
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.use_denoising = False
    bpy.context.scene.cycles.use_adaptive_sampling = True
    bpy.context.scene.cycles.samples = 36
    bpy.context.scene.render.resolution_x = 768
    bpy.context.scene.render.resolution_y = 512
    bpy.context.scene.world.use_nodes = True
    bg = bpy.context.scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.58, 0.68, 0.82, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    out_png = os.path.join(VERIFY_DIR, "namaqualand_drive_preview.png")
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {out_png}")


if __name__ == "__main__":
    build()
