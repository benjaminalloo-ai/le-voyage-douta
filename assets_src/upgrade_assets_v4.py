import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_DIR = "/home/antigravity/le_voyage_douta/public/models"
TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(404)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_tex(filename, non_color=False, max_size=768):
    scaled_path = os.path.join(TEX_DIR, "_v4_scaled", f"{max_size}_{filename}")
    path = scaled_path if os.path.exists(scaled_path) else os.path.join(TEX_DIR, filename)
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    img.pack()
    return img


def make_pbr_mat(name, albedo, normal=None, roughness=None, metallic=None, normal_str=1.15,
                 tint=None, alpha_clip=False, rough_val=0.78, metal_val=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if isinstance(albedo, str):
        ta = nt.nodes.new("ShaderNodeTexImage")
        ta.image = load_tex(albedo, False, max_size=768 if "cliff" in albedo or "mossy" in albedo else 512)
        if tint:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(ta.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_clip:
            nt.links.new(ta.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.blend_method = "CLIP"
            mat.alpha_threshold = 0.42
            mat.use_backface_culling = False
    else:
        bsdf.inputs["Base Color"].default_value = (*albedo, 1.0)

    if isinstance(roughness, str):
        tr = nt.nodes.new("ShaderNodeTexImage")
        tr.image = load_tex(roughness, True, max_size=512)
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rough_val

    if isinstance(metallic, str):
        tm = nt.nodes.new("ShaderNodeTexImage")
        tm.image = load_tex(metallic, True, max_size=512)
        nt.links.new(tm.outputs["Color"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = metal_val

    if normal:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_tex(normal, True, max_size=768 if "cliff" in normal or "mossy" in normal else 512)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def box_uv_obj(obj, scale=0.45):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.normal_update()
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                lp[uv].uv = (co.y * scale, co.z * scale)
            else:
                lp[uv].uv = (co.x * scale, co.z * scale)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def recalc_normals(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def export_glb(objs, filename):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        if o.type == "MESH":
            recalc_normals(o)
            o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == "MESH")
    print(f"[V4 GLB] {filename}: {tris} tris, {os.path.getsize(path)/1024:.0f} KB")


def add_voronoi_displace(obj, tex_type="VORONOI", scale=0.85, strength=0.22, name="Disp"):
    tex = bpy.data.textures.new(name + "_Tex", type=tex_type)
    if tex_type == "VORONOI":
        tex.noise_scale = scale
        tex.distance_metric = "DISTANCE_SQUARED"
        tex.weight_1 = -1.0
        tex.weight_2 = 1.0
    elif tex_type == "CLOUDS":
        tex.noise_scale = scale
        tex.noise_depth = 3
        tex.noise_type = "HARD_NOISE"
    elif tex_type == "MUSGRAVE":
        tex.noise_scale = scale
        tex.musgrave_type = "RIDGED_MULTIFRACTAL"
        tex.octaves = 3
        tex.lacunarity = 2.05
    mod = obj.modifiers.new(name=name, type="DISPLACE")
    mod.texture = tex
    mod.texture_coords = "LOCAL"
    mod.strength = strength
    mod.mid_level = 0.5
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_bevel(obj, width=0.032, segments=2, angle_deg=32.0):
    mod = obj.modifiers.new(name="Bevel_V4", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def rebuild_sculpted_rock(filename, mat_name, albedo, normal, roughness, sx, sy, sz, seed,
                          subdiv=4, voronoi_str=0.28, strata_str=0.22, z_lift=0.22):
    """Creates weathered, stratified, Voronoi-displaced rock/cliff geometry with full 1024px-grade PBR maps."""
    clear()
    random.seed(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = mat_name
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)

    # Layer 1: Voronoi angular rock cleavage planes
    add_voronoi_displace(obj, "VORONOI", scale=1.1 + (seed % 3) * 0.25, strength=voronoi_str, name="VoronoiDisp")
    # Layer 2: Musgrave ridged multifractal weathered ledges
    add_voronoi_displace(obj, "MUSGRAVE", scale=1.6 + (seed % 5) * 0.22, strength=strata_str, name="MusgraveDisp")

    # Gentle horizontal sedimentary stratification & rooted flat bottom
    for v in obj.data.vertices:
        st = 0.08 * math.sin(v.co.z * 2.4 + v.co.x * 0.6 + seed) * sx * 0.22
        v.co.x += st
        v.co.z = max(-0.55, v.co.z + sz * z_lift)
    for p in obj.data.polygons:
        p.use_smooth = True

    box_uv_obj(obj, scale=0.34 if sx > 2.5 else 0.52)
    mat = make_pbr_mat(mat_name, albedo, normal, roughness, normal_str=1.35)
    obj.data.materials.append(mat)
    export_glb([obj], filename)


def rebuild_river_pebbles_v4():
    clear()
    mat = make_pbr_mat("Mossy_Pebbles", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg",
                       "cc0_mossy_rock_roughness.jpg", normal_str=1.2)
    objs = []
    for i in range(9):
        rx = random.uniform(0.24, 0.58)
        ry = random.uniform(0.20, 0.48)
        rz = random.uniform(0.11, 0.26)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2, radius=1.0,
            location=(random.uniform(-1.05, 1.05), random.uniform(-0.92, 0.92), rz * 0.35),
        )
        s = bpy.context.active_object
        s.scale = (rx, ry, rz)
        s.rotation_euler = Euler((0, 0, i * 0.95))
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        add_voronoi_displace(s, "CLOUDS", scale=0.75, strength=0.06, name="PebbleDisp")
        for p in s.data.polygons:
            p.use_smooth = True
        box_uv_obj(s, scale=0.9)
        s.data.materials.append(mat)
        objs.append(s)
    export_glb(objs, "river_pebbles.glb")


def rebuild_fern_v4():
    alb_name, nrm_name = "fern_frond_rgba.png", "fern_frond_normal.jpg"
    clear()
    mat = make_pbr_mat("Fern_Foliage", alb_name, nrm_name, normal_str=0.85, alpha_clip=True, rough_val=0.58)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    num_fronds = 7
    for i in range(num_fronds):
        ang = (i / num_fronds) * math.tau + random.uniform(-0.18, 0.18)
        length = random.uniform(0.95, 1.38)
        width = length * 0.56
        tilt = random.uniform(0.45, 0.85)
        segs = 4
        rows = []
        for s in range(segs + 1):
            t = s / segs
            rad = t * length * math.cos(tilt * 0.45)
            h = math.sin(t * math.pi * 0.72) * length * 0.46 + 0.04
            cx = math.cos(ang) * rad
            cy = math.sin(ang) * rad
            rx = -math.sin(ang) * width * 0.5
            ry = math.cos(ang) * width * 0.5
            v0 = bm.verts.new(Vector((cx - rx, cy - ry, h)))
            v1 = bm.verts.new(Vector((cx + rx, cy + ry, h)))
            rows.append((v0, v1, t))
        for s in range(segs):
            a0, a1, t0 = rows[s]
            b0, b1, t1 = rows[s + 1]
            f = bm.faces.new((a0, a1, b1, b0))
            f.smooth = True
            f.loops[0][uv].uv = (0.02, t0 * 0.96 + 0.02)
            f.loops[1][uv].uv = (0.98, t0 * 0.96 + 0.02)
            f.loops[2][uv].uv = (0.98, t1 * 0.96 + 0.02)
            f.loops[3][uv].uv = (0.02, t1 * 0.96 + 0.02)
    m = bpy.data.meshes.new("Fern_Rosette")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Fern_Rosette", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    export_glb([o], "fern.glb")


def weld_obj(obj, dist=0.002):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def upgrade_existing_glb_bevel_pbr(filename, bevel_width=0.028, bevel_segs=2, skip_bevel_names=()):
    """Imports existing GLB, welds glTF split seams, applies real Bevel chamfers to hard edges, upgrades materials to full PBR maps & re-exports."""
    path = os.path.join(OUT_DIR, filename)
    if not os.path.exists(path):
        return
    clear()
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not objs:
        return

    # Upgrade PBR textures while preserving window/lantern emissive names & warm tints
    mat_cache = {}
    for o in objs:
        oname = o.name.lower()
        is_glass_or_glow = any(k in oname for k in ("window", "bulb", "water", "flowerbox", "ember"))
        skip_b = is_glass_or_glow or any(k in oname for k in skip_bevel_names)
        if not skip_b and len(o.data.polygons) < 1200:
            try:
                weld_obj(o, dist=0.0025)
                add_bevel(o, width=bevel_width, segments=bevel_segs, angle_deg=34.0)
            except Exception as e:
                print(f"  (bevel skipped on {o.name}: {e})")

        if not o.data.materials:
            continue
        mat = o.data.materials[0]
        if not mat:
            continue
        mname = mat.name
        ml = mname.lower()
        if mname in mat_cache:
            o.data.materials[0] = mat_cache[mname]
            continue

        new_mat = None
        if "roof" in ml:
            # Slate roof for StoneHouse, rich terracotta tile PBR for Cabin / Villa / Well!
            if "stonehouse" in ml:
                new_mat = make_pbr_mat(mname, "terracotta_albedo.jpg", "terracotta_normal.jpg",
                                       "terracotta_roughness.jpg", normal_str=1.35, tint=(0.45, 0.72, 0.85))
            else:
                new_mat = make_pbr_mat(mname, "terracotta_albedo.jpg", "terracotta_normal.jpg",
                                       "terracotta_roughness.jpg", normal_str=1.40)
        elif "plaster" in ml or "upper" in oname:
            new_mat = make_pbr_mat(mname, "stucco_albedo.jpg", "stucco_normal.jpg",
                                   "stucco_roughness.jpg", normal_str=0.95)
        elif "iron" in ml or "tool" in ml:
            new_mat = make_pbr_mat(mname, "iron_rust_albedo.jpg", "iron_rust_normal.jpg",
                                   "iron_rust_roughness.jpg", metal_val=0.82, normal_str=1.0)
        elif any(k in ml for k in ("stone", "arch", "rock", "cliff")) and "window" not in ml:
            new_mat = make_pbr_mat(mname, "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg",
                                   "cc0_mossy_rock_roughness.jpg", normal_str=1.30)
        elif any(k in ml for k in ("wood", "plank", "log", "trim", "fence", "crate", "sign", "bench")) and "window" not in ml and "bark" not in ml:
            is_trim = any(k in ml for k in ("trim", "frame")) or ("villa_wood" in ml) or ("stonehouse_wood" in ml)
            tint = (0.58, 0.42, 0.28) if is_trim else None
            new_mat = make_pbr_mat(mname, "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg",
                                   "cc0_wood_planks_roughness.jpg", normal_str=1.18, tint=tint)
        elif "bridge_bark" in ml:
            new_mat = make_pbr_mat(mname, "cc0_willow_bark_albedo.jpg", "cc0_willow_bark_normal.jpg",
                                   "cc0_willow_bark_roughness.jpg", normal_str=1.25)

        if new_mat:
            mat_cache[mname] = new_mat
            o.data.materials[0] = new_mat

    export_glb(objs, filename)


def main():
    # 1. Sculpted Voronoi + Musgrave Displaced Rocks, Cliffs & Pebbles with 1024px-grade PBR
    rebuild_sculpted_rock(
        "boulder_1.glb", "Mossy_Boulder_1",
        "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", "cc0_mossy_rock_roughness.jpg",
        1.55, 1.28, 1.05, seed=101, subdiv=3, voronoi_str=0.22, strata_str=0.18, z_lift=0.25,
    )
    rebuild_sculpted_rock(
        "boulder_2.glb", "Mossy_Boulder_2",
        "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", "cc0_mossy_rock_roughness.jpg",
        1.88, 1.15, 0.92, seed=207, subdiv=3, voronoi_str=0.26, strata_str=0.20, z_lift=0.22,
    )
    rebuild_sculpted_rock(
        "cliff_rock.glb", "Cliff_Granite",
        "cc0_cliff_albedo.jpg", "cc0_cliff_normal.jpg", "cc0_cliff_roughness.jpg",
        4.7, 3.3, 5.2, seed=314, subdiv=4, voronoi_str=0.62, strata_str=0.45, z_lift=0.44,
    )
    rebuild_river_pebbles_v4()

    # 2. Upgraded crossed botanical alpha-clip fern rosette!
    rebuild_fern_v4()

    # 3. Real Bevel chamfers + full Principled BSDF PBR (terracotta, lime stucco, weathered iron, oak, mossy stone!)
    upgrade_existing_glb_bevel_pbr("wood_bridge.glb", bevel_width=0.022, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("ancient_arch.glb", bevel_width=0.042, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("wooden_signpost.glb", bevel_width=0.015, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("bench_log.glb", bevel_width=0.024, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("craft_crate.glb", bevel_width=0.018, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("craft_fence.glb", bevel_width=0.015, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("craft_lantern_post.glb", bevel_width=0.014, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("craft_well.glb", bevel_width=0.022, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("craft_workbench.glb", bevel_width=0.018, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("house_cabin.glb", bevel_width=0.022, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("house_stone.glb", bevel_width=0.026, bevel_segs=2)
    upgrade_existing_glb_bevel_pbr("house_villa.glb", bevel_width=0.024, bevel_segs=2)
    print("=== ALL V4 BLENDER DISPLACE + BEVEL + PBR ASSETS EXPORTED ===")


if __name__ == "__main__":
    main()
