import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_DIR = "/home/antigravity/le_voyage_douta/public/models"
TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(303)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(name, non_color=False):
    img = bpy.data.images.load(os.path.join(TEX_DIR, name), check_existing=True)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    img.pack()
    return img


def make_mat(name, albedo, normal=None, roughness_val=0.80, metallic=0.0, emissive=None, normal_str=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if isinstance(albedo, str):
        ta = nt.nodes.new("ShaderNodeTexImage")
        ta.image = load_img(albedo, False)
        nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*albedo, 1.0)

    bsdf.inputs["Roughness"].default_value = roughness_val
    bsdf.inputs["Metallic"].default_value = metallic

    if normal:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_img(normal, True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive:
        bsdf.inputs["Emission Color"].default_value = (*emissive[0], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive[1]

    return mat


def box_uv(face, uv_layer, scale=0.55):
    face.normal_update()
    n = face.normal
    ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
    for lp in face.loops:
        co = lp.vert.co
        if az >= ax and az >= ay:
            lp[uv_layer].uv = (co.x * scale, co.y * scale)
        elif ax >= ay:
            lp[uv_layer].uv = (co.y * scale, co.z * scale)
        else:
            lp[uv_layer].uv = (co.x * scale, co.z * scale)


def add_box(bm, uv, center, size, rot=None, uv_scale=0.55):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    r = Euler(rot) if rot else None
    for v in tmp.verts:
        p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if r:
            p.rotate(r)
        v.co = Vector(center) + p
    vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        box_uv(nf, uv, uv_scale)
    tmp.free()


def make_mesh_obj(name, bm, mat):
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    return o


def add_gable_roof(name, w, d, wall_top_z, ridge_h, overhang, mat, uv_scale=0.45):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    hw = w * 0.5 + overhang
    hd = d * 0.5 + overhang
    # Left & right thick roof slopes
    slope_len = math.hypot(hw, ridge_h) + 0.14
    angle = math.atan2(ridge_h, hw)
    for side in (-1, 1):
        cx = side * hw * 0.5
        cz = wall_top_z + ridge_h * 0.5 + 0.04
        add_box(bm, uv, (cx, 0, cz), (slope_len, hd * 2.0, 0.22), rot=(0, side * angle, 0), uv_scale=uv_scale)
    # Ridge cap beam
    add_box(bm, uv, (0, 0, wall_top_z + ridge_h + 0.14), (0.28, hd * 2.05, 0.24), uv_scale=0.8)
    return make_mesh_obj(name, bm, mat)


def add_gable_triangles(bm, uv, w, d, wall_top_z, ridge_h, uv_scale=0.5):
    hw = w * 0.5
    hd = d * 0.5
    for sy in (-1, 1):
        y = sy * hd
        v0 = bm.verts.new(Vector((-hw, y, wall_top_z)))
        v1 = bm.verts.new(Vector((hw, y, wall_top_z)))
        v2 = bm.verts.new(Vector((0, y, wall_top_z + ridge_h)))
        f = bm.faces.new((v0, v1, v2) if sy < 0 else (v1, v0, v2))
        box_uv(f, uv, uv_scale)


def export_objs(objs, filename):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_yup=True, export_apply=True, export_texcoords=True,
        export_normals=True, export_materials="EXPORT", export_image_format="AUTO"
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f"Exported {filename}: {tris} tris, {os.path.getsize(path)/1024:.0f} KB")


def add_window(bm_glass, bm_trim, uv_t, center, w, h, axis='y', thick=0.10):
    """Adds a cozy framed window with sill, lintel and slender cross mullions (no flat sticker look)."""
    cx, cy, cz = center
    if axis == 'y':
        add_box(bm_glass, bm_glass.loops.layers.uv.active or bm_glass.loops.layers.uv.new("UVMap"), (cx, cy, cz), (w, thick, h))
        # Outer frame + sill + mullions
        ft = 0.08
        fd = thick + 0.06
        add_box(bm_trim, uv_t, (cx, cy, cz + h * 0.5 + ft * 0.4), (w + ft * 2.2, fd, ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy, cz - h * 0.5 - ft * 0.45), (w + ft * 2.8, fd + 0.06, ft * 1.15), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx - w * 0.5 - ft * 0.4, cy, cz), (ft, fd, h + ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx + w * 0.5 + ft * 0.4, cy, cz), (ft, fd, h + ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy, cz), (0.045, fd - 0.01, h), uv_scale=0.9)
        add_box(bm_trim, uv_t, (cx, cy, cz), (w, fd - 0.01, 0.045), uv_scale=0.9)
    else:
        add_box(bm_glass, bm_glass.loops.layers.uv.active or bm_glass.loops.layers.uv.new("UVMap"), (cx, cy, cz), (thick, w, h))
        ft = 0.08
        fd = thick + 0.06
        add_box(bm_trim, uv_t, (cx, cy, cz + h * 0.5 + ft * 0.4), (fd, w + ft * 2.2, ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy, cz - h * 0.5 - ft * 0.45), (fd + 0.06, w + ft * 2.8, ft * 1.15), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy - w * 0.5 - ft * 0.4, cz), (fd, ft, h + ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy + w * 0.5 + ft * 0.4, cz), (fd, ft, h + ft), uv_scale=0.8)
        add_box(bm_trim, uv_t, (cx, cy, cz), (fd - 0.01, 0.045, h), uv_scale=0.9)
        add_box(bm_trim, uv_t, (cx, cy, cz), (fd - 0.01, w, 0.045), uv_scale=0.9)


def build_crystal_node():
    clear()
    stone = make_mat("Crystal_Base", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.86)
    gem = make_mat("Crystal_Emerald", (0.06, 0.68, 0.48), roughness_val=0.14, metallic=0.18, emissive=((0.04, 0.52, 0.36), 0.72))
    objs = []
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.68, location=(0, 0, 0.16))
    base = bpy.context.active_object
    base.scale = (1.22, 1.08, 0.58)
    for p in base.data.polygons: p.use_smooth = True
    base.data.materials.append(stone)
    objs.append(base)
    specs = [
        ((0, 0, 0.85), (0.23, 0.23, 0.66), (0.08, 0.05, 0.2)),
        ((0.36, 0.16, 0.62), (0.16, 0.16, 0.46), (0.22, -0.35, 0.5)),
        ((-0.32, 0.20, 0.58), (0.17, 0.17, 0.43), (-0.18, 0.38, -0.4)),
        ((0.08, -0.36, 0.54), (0.14, 0.14, 0.37), (-0.42, 0.1, 0.8)),
        ((-0.24, -0.22, 0.48), (0.13, 0.13, 0.33), (-0.28, -0.28, 1.2)),
    ]
    for loc, sc, rot in specs:
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=1.0, depth=2.0, location=loc)
        c = bpy.context.active_object
        c.scale = sc
        c.rotation_euler = Euler(rot)
        for p in c.data.polygons: p.use_smooth = False
        c.data.materials.append(gem)
        objs.append(c)
    export_objs(objs, "crystal_node.glb")


def build_crate():
    clear()
    wood = make_mat("Crate_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.78)
    trim = make_mat("Crate_Trim", (0.36, 0.22, 0.12), roughness_val=0.78)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    add_box(bm, uv, (0, 0, 0.44), (0.86, 0.86, 0.84), uv_scale=0.85)
    o1 = make_mesh_obj("Crate_Body", bm, wood)
    bm2 = bmesh.new(); uv2 = bm2.loops.layers.uv.new("UVMap")
    for sx in (-0.42, 0.42):
        for sy in (-0.42, 0.42):
            add_box(bm2, uv2, (sx, sy, 0.44), (0.10, 0.10, 0.90), uv_scale=1.0)
    for sz in (0.06, 0.84):
        add_box(bm2, uv2, (0, 0, sz), (0.94, 0.94, 0.08), uv_scale=1.0)
    o2 = make_mesh_obj("Crate_Frame", bm2, trim)
    export_objs([o1, o2], "craft_crate.glb")


def build_lantern_post():
    clear()
    wood = make_mat("Lantern_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.82)
    iron = make_mat("Lantern_Iron", (0.20, 0.22, 0.24), roughness_val=0.45, metallic=0.65)
    glow = make_mat("Lantern_Glow", (1.0, 0.78, 0.30), roughness_val=0.2, emissive=((1.0, 0.62, 0.14), 1.35))
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    add_box(bm, uv, (0, 0, 1.35), (0.19, 0.19, 3.15), uv_scale=0.7)
    add_box(bm, uv, (0.42, 0, 2.75), (0.92, 0.15, 0.15), uv_scale=0.7)
    add_box(bm, uv, (0.28, 0, 2.48), (0.48, 0.11, 0.11), rot=(0, -0.78, 0), uv_scale=0.7)
    o_w = make_mesh_obj("Lantern_Post", bm, wood)

    bm_i = bmesh.new(); uv_i = bm_i.loops.layers.uv.new("UVMap")
    add_box(bm_i, uv_i, (0.78, 0, 2.66), (0.04, 0.04, 0.22))
    add_box(bm_i, uv_i, (0.78, 0, 2.52), (0.44, 0.44, 0.08))
    add_box(bm_i, uv_i, (0.78, 0, 2.12), (0.36, 0.36, 0.07))
    o_i = make_mesh_obj("Lantern_Cap", bm_i, iron)

    bm_g = bmesh.new(); uv_g = bm_g.loops.layers.uv.new("UVMap")
    add_box(bm_g, uv_g, (0.78, 0, 2.32), (0.26, 0.26, 0.34))
    o_g = make_mesh_obj("Lantern_Bulb", bm_g, glow)
    export_objs([o_w, o_i, o_g], "craft_lantern_post.glb")


def build_fence():
    clear()
    wood = make_mat("Fence_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.82)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    for sx in (-1.3, 0.0, 1.3):
        add_box(bm, uv, (sx, 0, 0.46), (0.16, 0.16, 1.38), uv_scale=0.7)
    for sz in (0.38, 0.82):
        add_box(bm, uv, (0, 0, sz), (2.92, 0.09, 0.13), uv_scale=0.5)
    o = make_mesh_obj("Fence", bm, wood)
    export_objs([o], "craft_fence.glb")


def build_well():
    clear()
    stone = make_mat("Well_Stone", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.86)
    wood = make_mat("Well_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.82)
    roof = make_mat("Well_Roof", (0.62, 0.25, 0.15), roughness_val=0.74)
    water = make_mat("Well_Water", (0.14, 0.58, 0.66), roughness_val=0.12)
    objs = []
    # Circular stone wall ring made of 10 fitted blocks sunk deep into terrain
    bm_s = bmesh.new(); uv_s = bm_s.loops.layers.uv.new("UVMap")
    for k in range(10):
        a = (k / 10.0) * math.tau
        add_box(bm_s, uv_s, (math.cos(a) * 0.95, math.sin(a) * 0.95, 0.25), (0.68, 0.36, 1.48), rot=(0, 0, a + math.pi / 2), uv_scale=0.7)
    objs.append(make_mesh_obj("Well_Stone_Ring", bm_s, stone))

    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.88, depth=0.06, location=(0, 0, 0.62))
    wa = bpy.context.active_object
    wa.data.materials.append(water)
    objs.append(wa)

    bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
    for sx in (-1.02, 1.02):
        add_box(bm_w, uv_w, (sx, 0, 1.38), (0.16, 0.16, 2.18), uv_scale=0.7)
    add_box(bm_w, uv_w, (0, 0, 1.88), (2.25, 0.09, 0.09), uv_scale=0.8)
    objs.append(make_mesh_obj("Well_Posts", bm_w, wood))

    objs.append(add_gable_roof("Well_Roof", 2.35, 1.55, 2.38, 0.92, 0.25, roof, uv_scale=0.6))
    export_objs(objs, "craft_well.glb")


def build_workbench():
    clear()
    plank = make_mat("Bench_Plank", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.76)
    bark = make_mat("Bench_Frame", (0.36, 0.23, 0.13), roughness_val=0.80)
    iron = make_mat("Bench_Tool", (0.32, 0.36, 0.40), roughness_val=0.36, metallic=0.78)
    bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_box(bm_t, uv_t, (0, 0, 0.88), (2.2, 1.02, 0.14), uv_scale=0.55)
    add_box(bm_t, uv_t, (0, 0, 0.32), (1.92, 0.78, 0.08), uv_scale=0.55)
    o_t = make_mesh_obj("Workbench_Top", bm_t, plank)

    bm_l = bmesh.new(); uv_l = bm_l.loops.layers.uv.new("UVMap")
    for sx in (-0.92, 0.92):
        for sy in (-0.36, 0.36):
            add_box(bm_l, uv_l, (sx, sy, 0.32), (0.14, 0.14, 1.08), uv_scale=0.7)
    o_l = make_mesh_obj("Workbench_Legs", bm_l, bark)

    bm_i = bmesh.new(); uv_i = bm_i.loops.layers.uv.new("UVMap")
    add_box(bm_i, uv_i, (-0.52, -0.1, 1.0), (0.36, 0.18, 0.12))
    add_box(bm_i, uv_i, (0.58, 0.12, 0.99), (0.48, 0.06, 0.04), rot=(0, 0, 0.45))
    o_i = make_mesh_obj("Workbench_Tools", bm_i, iron)
    export_objs([o_t, o_l, o_i], "craft_workbench.glb")


def build_house_cabin():
    """Cozy Pixar Forest Timber Cabin with warm oak trim, framed mullioned windows, porch overhang & stone chimney."""
    clear()
    wall_m = make_mat("Cabin_Logs", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.80)
    trim_m = make_mat("Cabin_Trim", (0.35, 0.21, 0.12), roughness_val=0.78)
    stone_m = make_mat("Cabin_Stone", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.88)
    roof_m = make_mat("Cabin_Roof", (0.58, 0.25, 0.14), roughness_val=0.74)
    win_m = make_mat("Cabin_Window", (0.24, 0.32, 0.38), roughness_val=0.16, metallic=0.32, emissive=((1.0, 0.62, 0.16), 0.18))

    objs = []
    # Stone foundation plinth rooted deeply underground for hillside stability
    bm_f = bmesh.new(); uv_f = bm_f.loops.layers.uv.new("UVMap")
    add_box(bm_f, uv_f, (0, 0, -0.25), (4.85, 4.45, 1.7), uv_scale=0.5)
    # Cozy stone chimney
    add_box(bm_f, uv_f, (1.65, -0.8, 2.7), (0.85, 0.85, 5.2), uv_scale=0.5)
    objs.append(make_mesh_obj("Cabin_Stone_Base", bm_f, stone_m))

    # Timber walls + gable triangles
    bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
    add_box(bm_w, uv_w, (0, 0, 1.85), (4.4, 3.9, 2.6), uv_scale=0.45)
    add_gable_triangles(bm_w, uv_w, 4.4, 3.9, 3.15, 1.85, uv_scale=0.45)
    objs.append(make_mesh_obj("Cabin_Walls", bm_w, wall_m))

    # Corner beams, wooden door, porch deck, pillars & framed mullioned windows
    bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
    for sx in (-2.2, 2.2):
        for sy in (-1.95, 1.95):
            add_box(bm_t, uv_t, (sx, sy, 1.85), (0.28, 0.28, 2.75), uv_scale=0.6)
    add_box(bm_t, uv_t, (0, 2.0, 1.48), (1.06, 0.16, 1.86), uv_scale=0.6)
    add_box(bm_t, uv_t, (0, 2.55, -0.18), (2.45, 1.3, 1.32), uv_scale=0.5)
    for sx in (-1.02, 1.02):
        add_box(bm_t, uv_t, (sx, 3.0, 1.45), (0.18, 0.18, 2.15), uv_scale=0.7)
    add_box(bm_t, uv_t, (0, 2.58, 2.52), (2.55, 1.45, 0.18), rot=(0.24, 0, 0), uv_scale=0.5)

    bm_g = bmesh.new(); bm_g.loops.layers.uv.new("UVMap")
    for sx in (-1.28, 1.28):
        add_window(bm_g, bm_t, uv_t, (sx, 1.99, 1.92), 0.68, 0.72, axis='y')
    for sx in (-2.24, 2.24):
        add_window(bm_g, bm_t, uv_t, (sx, 0.2, 1.92), 0.85, 0.74, axis='x')
    add_window(bm_g, bm_t, uv_t, (0, -1.99, 1.92), 0.95, 0.74, axis='y')
    add_window(bm_g, bm_t, uv_t, (0, 1.99, 3.85), 0.58, 0.58, axis='y')

    objs.append(make_mesh_obj("Cabin_Trim", bm_t, trim_m))
    objs.append(make_mesh_obj("Cabin_Windows", bm_g, win_m))
    objs.append(add_gable_roof("Cabin_Roof", 4.4, 3.9, 3.12, 1.85, 0.52, roof_m, uv_scale=0.42))
    export_objs(objs, "house_cabin.glb")


def build_house_stone():
    """Sturdy Mossy Stone Cottage with warm oak door, framed mullioned windows & slate roof."""
    clear()
    stone_m = make_mat("StoneHouse_Walls", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.86)
    wood_m = make_mat("StoneHouse_Wood", (0.37, 0.23, 0.13), roughness_val=0.78)
    roof_m = make_mat("StoneHouse_Roof", (0.28, 0.40, 0.46), roughness_val=0.70)
    win_m = make_mat("StoneHouse_Window", (0.24, 0.32, 0.38), roughness_val=0.16, metallic=0.32, emissive=((1.0, 0.62, 0.16), 0.18))

    objs = []
    bm_s = bmesh.new(); uv_s = bm_s.loops.layers.uv.new("UVMap")
    add_box(bm_s, uv_s, (0, 0, 1.40), (5.2, 4.6, 5.0), uv_scale=0.42)
    add_gable_triangles(bm_s, uv_s, 5.2, 4.6, 3.9, 2.0, uv_scale=0.42)
    add_box(bm_s, uv_s, (-2.1, -1.2, 2.8), (0.95, 0.95, 6.2), uv_scale=0.45)
    objs.append(make_mesh_obj("StoneHouse_Body", bm_s, stone_m))

    bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
    add_box(bm_w, uv_w, (0, 2.34, 1.38), (1.28, 0.18, 2.15), uv_scale=0.6)

    bm_g = bmesh.new(); bm_g.loops.layers.uv.new("UVMap")
    for sx in (-1.45, 1.45):
        add_window(bm_g, bm_w, uv_w, (sx, 2.33, 2.34), 0.72, 0.72, axis='y')
    for sx in (-2.63, 2.63):
        add_window(bm_g, bm_w, uv_w, (sx, 0.4, 2.3), 0.92, 0.76, axis='x')
    add_window(bm_g, bm_w, uv_w, (0, -2.33, 2.3), 1.1, 0.8, axis='y')
    add_window(bm_g, bm_w, uv_w, (0, 2.33, 4.5), 0.65, 0.65, axis='y')

    objs.append(make_mesh_obj("StoneHouse_Wood", bm_w, wood_m))
    objs.append(make_mesh_obj("StoneHouse_Windows", bm_g, win_m))
    objs.append(add_gable_roof("StoneHouse_Roof", 5.2, 4.6, 3.88, 2.0, 0.56, roof_m, uv_scale=0.45))
    export_objs(objs, "house_stone.glb")


def build_house_villa():
    """Grand 2-Story Pixar Valley Villa with deep stone foundation, warm cream stucco, chestnut half-timber & framed windows."""
    clear()
    stone_m = make_mat("Villa_Stone", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.86)
    plaster_m = make_mat("Villa_Plaster", (0.94, 0.86, 0.72), roughness_val=0.82)
    wood_m = make_mat("Villa_Wood", (0.38, 0.23, 0.13), roughness_val=0.78)
    roof_m = make_mat("Villa_Roof", (0.68, 0.27, 0.15), roughness_val=0.70)
    win_m = make_mat("Villa_Window", (0.24, 0.32, 0.38), roughness_val=0.16, metallic=0.32, emissive=((1.0, 0.62, 0.16), 0.18))
    leaf_m = make_mat("Villa_Plants", "foliage_albedo.jpg", roughness_val=0.6)

    objs = []
    # Stone ground floor rooted deep underground (-1.2m) + porch deck + tall stone chimney
    bm_s = bmesh.new(); uv_s = bm_s.loops.layers.uv.new("UVMap")
    add_box(bm_s, uv_s, (0, 0, 0.85), (6.6, 5.4, 4.2), uv_scale=0.42)
    add_box(bm_s, uv_s, (0, 3.45, -0.35), (6.6, 1.9, 1.7), uv_scale=0.45)
    add_box(bm_s, uv_s, (3.1, -0.6, 3.6), (1.05, 1.05, 8.6), uv_scale=0.45)
    objs.append(make_mesh_obj("Villa_Stone", bm_s, stone_m))

    # Warm cream plaster second story overhanging slightly!
    bm_p = bmesh.new(); uv_p = bm_p.loops.layers.uv.new("UVMap")
    add_box(bm_p, uv_p, (0, 0, 4.15), (7.1, 5.8, 2.5), uv_scale=0.45)
    add_gable_triangles(bm_p, uv_p, 7.1, 5.8, 5.4, 2.4, uv_scale=0.45)
    objs.append(make_mesh_obj("Villa_Upper", bm_p, plaster_m))

    # Chestnut half-timber framing (back wall posts flank the window cleanly — no bisecting post!)
    bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
    add_box(bm_w, uv_w, (0, 2.75, 1.48), (1.42, 0.22, 2.15), uv_scale=0.6)
    for sx in (-3.0, -1.35, 1.35, 3.0):
        add_box(bm_w, uv_w, (sx, 4.15, 1.65), (0.22, 0.22, 2.55), uv_scale=0.7)
    add_box(bm_w, uv_w, (0, 3.65, 2.95), (7.0, 2.15, 0.20), rot=(0.20, 0, 0), uv_scale=0.48)
    for sx in (-3.55, 3.55):
        for sy in (-2.9, 2.9):
            add_box(bm_w, uv_w, (sx, sy, 4.15), (0.24, 0.24, 2.65), uv_scale=0.6)
    # Front center post & flanking rear posts + horizontal timber band!
    add_box(bm_w, uv_w, (0, 2.9, 4.15), (0.22, 0.22, 2.65), uv_scale=0.6)
    for sx in (-1.65, 1.65):
        add_box(bm_w, uv_w, (sx, -2.9, 4.15), (0.22, 0.22, 2.65), uv_scale=0.6)
    for sy in (-2.9, 2.9):
        add_box(bm_w, uv_w, (0, sy, 2.95), (7.28, 0.22, 0.22), uv_scale=0.5)
        add_box(bm_w, uv_w, (0, sy, 5.38), (7.28, 0.22, 0.22), uv_scale=0.5)
    for sx in (-3.55, 3.55):
        add_box(bm_w, uv_w, (sx, 0, 2.95), (0.22, 5.95, 0.22), uv_scale=0.5)
        add_box(bm_w, uv_w, (sx, 0, 5.38), (0.22, 5.95, 0.22), uv_scale=0.5)

    # Lush green flowerboxes under upper windows
    bm_l = bmesh.new(); uv_l = bm_l.loops.layers.uv.new("UVMap")
    for sx in (-1.9, 1.9):
        add_box(bm_l, uv_l, (sx, 3.05, 3.65), (1.15, 0.45, 0.35), uv_scale=0.8)
    objs.append(make_mesh_obj("Villa_Flowerboxes", bm_l, leaf_m))

    # Warm framed mullioned windows across both levels
    bm_g = bmesh.new(); bm_g.loops.layers.uv.new("UVMap")
    for sx in (-1.9, 1.9):
        add_window(bm_g, bm_w, uv_w, (sx, 2.73, 1.68), 0.95, 0.92, axis='y', thick=0.12)
        add_window(bm_g, bm_w, uv_w, (sx, 2.93, 4.25), 0.98, 0.96, axis='y', thick=0.12)
    for sx in (-3.58, 3.58):
        add_window(bm_g, bm_w, uv_w, (sx, 0.0, 4.25), 1.2, 0.96, axis='x', thick=0.12)
        add_window(bm_g, bm_w, uv_w, (sx * 0.93, 0.5, 1.72), 1.1, 0.92, axis='x', thick=0.12)
    add_window(bm_g, bm_w, uv_w, (0, -2.93, 4.25), 1.4, 0.96, axis='y', thick=0.12)
    add_window(bm_g, bm_w, uv_w, (0, 2.93, 6.2), 0.78, 0.78, axis='y', thick=0.12)

    objs.append(make_mesh_obj("Villa_Timber", bm_w, wood_m))
    objs.append(make_mesh_obj("Villa_Windows", bm_g, win_m))
    objs.append(add_gable_roof("Villa_Roof", 7.1, 5.8, 5.38, 2.4, 0.65, roof_m, uv_scale=0.40))
    export_objs(objs, "house_villa.glb")


def main():
    build_crystal_node()
    build_crate()
    build_lantern_post()
    build_fence()
    build_well()
    build_workbench()
    build_house_cabin()
    build_house_stone()
    build_house_villa()
    print("=== ALL V3 CRAFT & HOUSE GLBS EXPORTED ===")


if __name__ == "__main__":
    main()
