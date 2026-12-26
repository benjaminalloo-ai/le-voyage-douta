import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_DIR = "/home/antigravity/le_voyage_douta/public/models"
TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(108)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hash_noise(v, seed=0.0):
    x, y, z = v.x, v.y, v.z
    return (
        0.52 * math.sin(x * 1.9 + y * 1.3 + z * 1.7 + seed)
        + 0.30 * math.cos(x * 3.1 - z * 2.4 + y * 2.1 + seed * 1.7)
        + 0.18 * math.sin(y * 4.3 + z * 3.7 - x * 2.9 + seed * 2.3)
    )


def load_img(name, non_color=False):
    img = bpy.data.images.load(os.path.join(TEX_DIR, name), check_existing=True)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    img.pack()
    return img


def make_mat(name, albedo, normal=None, roughness_val=0.78, alpha_clip=False, double_sided=False, emissive=None, normal_str=1.0):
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
        if alpha_clip:
            nt.links.new(ta.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.blend_method = "CLIP"
            mat.alpha_threshold = 0.38
    else:
        bsdf.inputs["Base Color"].default_value = (*albedo, 1.0)

    bsdf.inputs["Roughness"].default_value = roughness_val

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

    mat.use_backface_culling = not double_sided
    return mat


def catmull_rom(pts, samples=4):
    if len(pts) < 2:
        return list(pts)
    p = [pts[0] + (pts[0] - pts[1])] + list(pts) + [pts[-1] + (pts[-1] - pts[-2])]
    res = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        steps = samples if i < len(p) - 3 else samples + 1
        for s in range(steps):
            t = s / float(samples)
            t2, t3 = t * t, t * t * t
            res.append(0.5 * (
                2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
            ))
    return res


def add_tube(bm, uv_layer, ctrl_pts, ctrl_rads, segs=10, samples=4, flute=0.0, freq=5, twist=0.3, uv_v=0.5):
    pts = catmull_rom(ctrl_pts, samples=samples)
    n = len(pts)
    rads = []
    for i in range(n):
        f = i / max(1, n - 1) * (len(ctrl_rads) - 1)
        idx = min(int(f), len(ctrl_rads) - 2)
        frac = f - idx
        rads.append(ctrl_rads[idx] * (1 - frac) + ctrl_rads[idx + 1] * frac)
    arc = [0.0]
    for i in range(1, n):
        arc.append(arc[-1] + (pts[i] - pts[i - 1]).length)

    t0 = (pts[1] - pts[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.92 else Vector((1, 0, 0))
    normal = t0.cross(ref).normalized()
    rings = []
    for i, pos in enumerate(pts):
        frac = i / max(1, n - 1)
        tan = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        normal = normal - tan * normal.dot(tan)
        if normal.length < 1e-6:
            ref = Vector((0, 0, 1)) if abs(tan.z) < 0.92 else Vector((1, 0, 0))
            normal = tan.cross(ref)
        normal.normalize()
        binorm = tan.cross(normal).normalized()
        ring = []
        for j in range(segs + 1):
            th = (j / segs) * math.tau + twist * frac
            fl = 1.0 + flute * max(0.0, 1.0 - frac * 1.6) * math.sin(freq * th)
            dv = normal * math.cos(th) + binorm * math.sin(th)
            r = max(0.008, rads[i] * fl)
            ring.append(bm.verts.new(pos + dv * r))
        rings.append(ring)

    u_rep = max(1.0, round(math.tau * (sum(rads) / len(rads)) * 0.7))
    for i in range(n - 1):
        for j in range(segs):
            try:
                f = bm.faces.new((rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]))
                f.smooth = True
                for lp, u in zip(f.loops, [(j / segs * u_rep, arc[i] * uv_v), ((j + 1) / segs * u_rep, arc[i] * uv_v),
                                           ((j + 1) / segs * u_rep, arc[i + 1] * uv_v), (j / segs * u_rep, arc[i + 1] * uv_v)]):
                    lp[uv_layer].uv = u
            except ValueError:
                pass


def box_uv(face, uv_layer, scale=0.65):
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


def build_grass_clump(idx, width, height, planes=3):
    """Sculpted curved velvety grass clump with upward spherical normals for Pixar softness!"""
    clear()
    gm = make_mat("Grass_Clump_Mat", "grass_tuft.png", roughness_val=0.72, alpha_clip=True, double_sided=True)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for k in range(planes):
        ang = (k / planes) * math.pi + random.uniform(-0.15, 0.15)
        dx, dy = math.cos(ang), math.sin(ang)
        nx, ny = -dy, dx
        prev = None
        for s in range(4):
            t = s / 3.0
            hw = width * 0.5 * (1.0 - t * 0.08)
            arch = (t ** 1.8) * 0.18 * (1 if k % 2 == 0 else -1)
            z = t * height
            v0 = bm.verts.new(Vector((-dx * hw + nx * arch, -dy * hw + ny * arch, z - 0.03)))
            v1 = bm.verts.new(Vector((dx * hw + nx * arch, dy * hw + ny * arch, z - 0.03)))
            if prev:
                f = bm.faces.new((prev[0], prev[1], v1, v0))
                f.smooth = True
                for lp, u in zip(f.loops, [(0, t - 1/3), (1, t - 1/3), (1, t), (0, t)]):
                    lp[uv].uv = u
            prev = (v0, v1)
    m = bpy.data.meshes.new(f"Grass_Clump_{idx}")
    bm.to_mesh(m)
    bm.free()
    # Soft upward shading normals so grass blends seamlessly with the meadow terrain!
    m.use_auto_smooth = True
    lnorms = [Vector((0.0, 0.0, 1.0)) for _ in m.loops]
    m.normals_split_custom_set(lnorms)
    o = bpy.data.objects.new(f"Grass_Clump_{idx}", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(gm)
    export_objs([o], f"grass_clump_{idx}.glb")


def build_willow():
    """Graceful Weeping Willow with CC0 Poly Haven bark + draped willow leaf curtains!"""
    clear()
    bark = make_mat("Willow_Bark", "cc0_willow_bark_albedo.jpg", "cc0_willow_bark_normal.jpg", roughness_val=0.88, normal_str=1.25)
    curtain = make_mat("Willow_Curtain", "willow_curtain_mob.png", roughness_val=0.52, alpha_clip=True, double_sided=True)
    crown = make_mat("Willow_Canopy", "foliage_albedo.jpg", roughness_val=0.6)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_tube(bm_t, uv_t, [Vector((0, 0, -0.08)), Vector((0.35, -0.1, 1.4)), Vector((0.65, 0.08, 3.0)), Vector((0.35, 0.25, 4.6))],
             [0.62, 0.44, 0.34, 0.22], segs=12, samples=4, flute=0.14, freq=5)
    anchors = []
    for ang, reach, z_top in [(0.1, 3.1, 5.2), (1.35, 2.9, 5.5), (2.6, 3.2, 5.0), (3.85, 2.8, 5.4), (5.05, 3.0, 5.1)]:
        dx, dy = math.cos(ang), math.sin(ang)
        pts = [Vector((0.4, 0.15, 4.1)), Vector((0.4 + dx * reach * 0.52, 0.15 + dy * reach * 0.52, z_top)),
               Vector((0.4 + dx * reach, 0.15 + dy * reach, z_top - 0.85))]
        add_tube(bm_t, uv_t, pts, [0.22, 0.13, 0.05], segs=8, samples=3)
        anchors.append((pts[1], dx, dy))
        anchors.append((pts[2], dx, dy))
    mt = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new("Trunk", mt)
    bpy.context.collection.objects.link(ot)
    ot.data.materials.append(bark)

    # Soft leafy crown dome so top silhouette is full
    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    for c, rx, rz in [(Vector((0.4, 0.15, 5.25)), 2.55, 1.35), (Vector((1.9, 0.6, 4.65)), 1.55, 0.95), (Vector((-1.2, -0.4, 4.7)), 1.65, 0.95)]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            v.co = c + Vector((d.x * rx, d.y * rx, d.z * rz))
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.65)
        tmp.free()
    mc = bpy.data.meshes.new("Willow_Canopy")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new("Willow_Canopy", mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(crown)

    # Draped hanging leaf curtain planes around every arching limb!
    bm_w = bmesh.new()
    uv_w = bm_w.loops.layers.uv.new("UVMap")
    for anc, dx, dy in anchors:
        for side in (-0.45, 0.45):
            ang = math.atan2(dy, dx) + side
            w = random.uniform(1.6, 2.2)
            h = random.uniform(3.2, 4.4)
            cx = anc.x + math.cos(ang) * 0.45
            cy = anc.y + math.sin(ang) * 0.45
            rx, ry = -math.sin(ang) * w * 0.5, math.cos(ang) * w * 0.5
            v0 = bm_w.verts.new(Vector((cx - rx, cy - ry, anc.z + 0.15)))
            v1 = bm_w.verts.new(Vector((cx + rx, cy + ry, anc.z + 0.15)))
            v2 = bm_w.verts.new(Vector((cx + rx + math.cos(ang) * 0.22, cy + ry + math.sin(ang) * 0.22, anc.z - h)))
            v3 = bm_w.verts.new(Vector((cx - rx + math.cos(ang) * 0.22, cy - ry + math.sin(ang) * 0.22, anc.z - h)))
            f = bm_w.faces.new((v3, v2, v1, v0))
            f.smooth = True
            for lp, u in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                lp[uv_w].uv = u
    mw = bpy.data.meshes.new("Canopy_Willow")
    bm_w.to_mesh(mw)
    bm_w.free()
    ow = bpy.data.objects.new("Canopy_Willow", mw)
    bpy.context.collection.objects.link(ow)
    ow.data.materials.append(curtain)
    export_objs([ot, oc, ow], "willow.glb")


def build_maple():
    clear()
    bark = make_mat("Maple_Bark", "cc0_willow_bark_albedo.jpg", "cc0_willow_bark_normal.jpg", roughness_val=0.86)
    fol = make_mat("Maple_Foliage", "maple_foliage.jpg", "maple_normal.jpg", roughness_val=0.52)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_tube(bm_t, uv_t, [Vector((0, 0, -0.06)), Vector((-0.08, 0.04, 1.5)), Vector((0.06, -0.05, 3.2)), Vector((0, 0, 4.9))],
             [0.52, 0.36, 0.26, 0.14], segs=12, samples=3, flute=0.12, freq=5)
    for ang in (0.3, 1.85, 3.45, 5.0):
        dx, dy = math.cos(ang), math.sin(ang)
        add_tube(bm_t, uv_t, [Vector((0, 0, 2.75)), Vector((dx * 1.15, dy * 1.15, 3.65)), Vector((dx * 2.1, dy * 2.1, 4.45))],
                 [0.20, 0.12, 0.06], segs=8, samples=2)
    mt = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new("Trunk", mt)
    bpy.context.collection.objects.link(ot)
    ot.data.materials.append(bark)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    for c, rx, ry, rz, sd in [
        (Vector((0, 0, 5.65)), 1.95, 1.82, 1.32, 1.1),
        (Vector((1.85, 0.55, 4.65)), 1.48, 1.36, 1.05, 2.4),
        (Vector((-0.65, 1.75, 4.75)), 1.42, 1.38, 1.02, 3.6),
        (Vector((-1.75, -0.65, 4.7)), 1.50, 1.34, 1.04, 4.8),
        (Vector((0.68, -1.78, 4.68)), 1.38, 1.32, 0.98, 6.2),
    ]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            p = 1.0 + 0.15 * hash_noise(d * 1.6, sd)
            v.co = c + Vector((d.x * rx * p, d.y * ry * p, d.z * rz * p))
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.65)
        tmp.free()
    mc = bpy.data.meshes.new("Maple_Canopy")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new("Maple_Canopy", mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(fol)
    export_objs([ot, oc], "autumn_maple.glb")


def build_cypress():
    clear()
    bark = make_mat("Cypress_Bark", "bark_albedo.jpg", roughness_val=0.88)
    fol = make_mat("Pine_Cypress_Needles", "pine_needles.jpg", roughness_val=0.68)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_tube(bm_t, uv_t, [Vector((0, 0, -0.05)), Vector((0, 0, 2.2)), Vector((0, 0, 6.8))], [0.28, 0.18, 0.06], segs=8, samples=2)
    mt = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new("Trunk", mt)
    bpy.context.collection.objects.link(ot)
    ot.data.materials.append(bark)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    for c, rx, rz, sd in [(Vector((0, 0, 3.0)), 1.05, 1.95, 1.0), (Vector((0, 0, 5.2)), 0.92, 2.15, 2.2), (Vector((0, 0, 7.3)), 0.62, 1.65, 3.4)]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            p = 1.0 + 0.14 * hash_noise(d * 2.0, sd)
            taper = 1.0 - max(0.0, d.z) * 0.42
            v.co = c + Vector((d.x * rx * p * taper, d.y * rx * p * taper, d.z * rz))
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.85)
        tmp.free()
    mc = bpy.data.meshes.new("Pine_Needles")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new("Pine_Needles", mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(fol)
    export_objs([ot, oc], "cypress.glb")


def build_berry_bush():
    clear()
    fol = make_mat("Bush_Foliage", "foliage_albedo.jpg", "foliage_normal.jpg", roughness_val=0.6)
    berry = make_mat("Berry_Red", (0.86, 0.12, 0.18), roughness_val=0.25)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for c, rx, ry, rz, sd in [(Vector((0, 0, 0.56)), 0.88, 0.82, 0.58, 1.0), (Vector((0.55, 0.25, 0.44)), 0.62, 0.56, 0.46, 2.2), (Vector((-0.52, -0.18, 0.46)), 0.65, 0.58, 0.48, 3.4)]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            p = 1.0 + 0.15 * hash_noise(d * 1.9, sd)
            v.co = Vector((c.x + d.x * rx * p, c.y + d.y * ry * p, max(-0.02, c.z + d.z * rz * p)))
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv, 0.95)
        tmp.free()
    m = bpy.data.meshes.new("Bush_Canopy")
    bm.to_mesh(m)
    bm.free()
    ob = bpy.data.objects.new("Bush_Canopy", m)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(fol)

    objs = [ob]
    for _ in range(14):
        ang = random.uniform(0, math.tau)
        elev = random.uniform(0.15, 1.15)
        r = random.uniform(0.68, 0.92)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=random.uniform(0.055, 0.085),
                                              location=(math.cos(ang) * math.cos(elev) * r, math.sin(ang) * math.cos(elev) * r, 0.48 + math.sin(elev) * 0.48))
        b = bpy.context.active_object
        b.data.materials.append(berry)
        objs.append(b)
    export_objs(objs, "berry_bush.glb")


def build_reeds():
    clear()
    stalk = make_mat("Reeds_Stalk", (0.28, 0.50, 0.18), roughness_val=0.68, double_sided=True)
    head = make_mat("Cattail_Head", (0.34, 0.17, 0.08), roughness_val=0.92)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    objs = []
    for i in range(9):
        ox = random.uniform(-0.35, 0.35)
        oy = random.uniform(-0.35, 0.35)
        h = random.uniform(1.15, 1.95)
        lx = random.uniform(-0.22, 0.22)
        ly = random.uniform(-0.22, 0.22)
        add_tube(bm, uv, [Vector((ox, oy, -0.05)), Vector((ox + lx * 0.4, oy + ly * 0.4, h * 0.5)), Vector((ox + lx, oy + ly, h))],
                 [0.025, 0.019, 0.012], segs=5, samples=2)
        if i % 2 == 0:
            bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.048, depth=0.30, location=(ox + lx * 0.85, oy + ly * 0.85, h * 0.78))
            ch = bpy.context.active_object
            ch.rotation_euler = Euler((ly * 0.25, -lx * 0.25, 0))
            ch.data.materials.append(head)
            for p in ch.data.polygons: p.use_smooth = True
            objs.append(ch)
    m = bpy.data.meshes.new("Reeds_Stalks")
    bm.to_mesh(m)
    bm.free()
    os_o = bpy.data.objects.new("Reeds_Stalks", m)
    bpy.context.collection.objects.link(os_o)
    os_o.data.materials.append(stalk)
    objs.insert(0, os_o)
    export_objs(objs, "reeds.glb")


def build_flower_patch(idx):
    clear()
    stem = make_mat("Stem_Green", (0.24, 0.52, 0.18), roughness_val=0.72)
    petal = make_mat(f"Flower_Petal_{idx}", (0.98, 0.96, 0.88) if idx == 1 else (0.58, 0.42, 0.92), roughness_val=0.52)
    center = make_mat(f"Flower_Center_{idx}", (0.98, 0.78, 0.14) if idx == 1 else (0.92, 0.82, 0.35), roughness_val=0.45)
    objs = []
    for k in range(7):
        ox = random.uniform(-0.42, 0.42)
        oy = random.uniform(-0.42, 0.42)
        h = random.uniform(0.32, 0.62)
        bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.016, depth=h, location=(ox, oy, h * 0.5))
        st = bpy.context.active_object
        st.data.materials.append(stem)
        objs.append(st)
        if idx == 1:
            for p_i in range(6):
                pa = (p_i / 6) * math.tau
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.075, location=(ox + math.cos(pa) * 0.08, oy + math.sin(pa) * 0.08, h + 0.02))
                pt = bpy.context.active_object
                pt.scale = (1.2, 0.7, 0.25)
                pt.rotation_euler = Euler((0, 0, pa))
                pt.data.materials.append(petal)
                objs.append(pt)
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.055, location=(ox, oy, h + 0.04))
            ct = bpy.context.active_object
            ct.scale = (1, 1, 0.5)
            ct.data.materials.append(center)
            objs.append(ct)
        else:
            for lv in range(3):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.068 - lv * 0.012, location=(ox + random.uniform(-0.02, 0.02), oy + random.uniform(-0.02, 0.02), h - 0.08 + lv * 0.09))
                bl = bpy.context.active_object
                bl.scale = (0.85, 0.85, 1.3)
                bl.data.materials.append(petal)
                objs.append(bl)
    export_objs(objs, f"flower_patch_{idx}.glb")


def build_water_lily_flower():
    clear()
    pad_m = make_mat("Lily_Pad", (0.18, 0.48, 0.22), roughness_val=0.40)
    pet_m = make_mat("Lotus_Pink", (0.98, 0.72, 0.82), roughness_val=0.38)
    ctr_m = make_mat("Lotus_Gold", (0.98, 0.82, 0.22), roughness_val=0.45)
    bm = bmesh.new()
    verts = [bm.verts.new(Vector((0, 0, 0.02)))]
    segs = 14
    for i in range(segs + 1):
        a = 0.28 + (i / segs) * (math.tau - 0.56)
        verts.append(bm.verts.new(Vector((math.cos(a) * 0.72, math.sin(a) * 0.72, 0.03))))
    for i in range(1, segs + 1):
        f = bm.faces.new((verts[0], verts[i], verts[i + 1]))
        f.smooth = True
    mp = bpy.data.meshes.new("Lily_Pad")
    bm.to_mesh(mp)
    bm.free()
    op = bpy.data.objects.new("Lily_Pad", mp)
    bpy.context.collection.objects.link(op)
    op.data.materials.append(pad_m)
    objs = [op]
    for p_i in range(8):
        a = (p_i / 8) * math.tau
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.14, location=(math.cos(a) * 0.16, math.sin(a) * 0.16, 0.11))
        pt = bpy.context.active_object
        pt.scale = (1.1, 0.45, 0.35)
        pt.rotation_euler = Euler((0, -0.45, a))
        pt.data.materials.append(pet_m)
        objs.append(pt)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.09, location=(0, 0, 0.12))
    ct = bpy.context.active_object
    ct.scale = (1, 1, 0.5)
    ct.data.materials.append(ctr_m)
    objs.append(ct)
    export_objs(objs, "water_lily_flower.glb")


def build_cliff_rock():
    clear()
    rmat = make_mat("Cliff_Granite", "cc0_cliff_albedo.jpg", "cc0_cliff_normal.jpg", roughness_val=0.90, normal_str=1.35)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    for v in bm.verts:
        d = v.co.normalized()
        strata = 0.12 * math.sin(d.z * 11.0 + d.x * 2.0)
        n = hash_noise(d * 1.8, 4.2)
        sx, sy, sz = 4.6, 3.2, 5.2
        v.co = Vector((d.x * sx * (1 + 0.24 * n + strata), d.y * sy * (1 + 0.22 * n), max(-0.4, d.z * sz * (1 + 0.14 * n) + sz * 0.48)))
    for f in bm.faces:
        f.smooth = True
        box_uv(f, uv, 0.28)
    m = bpy.data.meshes.new("Cliff_Rock")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Cliff_Rock", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(rmat)
    export_objs([o], "cliff_rock.glb")


def build_river_pebbles():
    clear()
    rmat = make_mat("Mossy_Rock", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.45, normal_str=1.1)
    objs = []
    for i in range(6):
        rx = random.uniform(0.28, 0.62)
        ry = random.uniform(0.22, 0.50)
        rz = random.uniform(0.12, 0.26)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(random.uniform(-0.85, 0.85), random.uniform(-0.75, 0.75), rz * 0.45))
        s = bpy.context.active_object
        s.scale = (rx, ry, rz)
        s.rotation_euler = Euler((0, 0, i * 0.9))
        for p in s.data.polygons: p.use_smooth = True
        s.data.materials.append(rmat)
        objs.append(s)
    export_objs(objs, "river_pebbles.glb")


def build_shelf_mushrooms():
    clear()
    gold = make_mat("Chanterelle_Gold", (0.94, 0.62, 0.14), roughness_val=0.48)
    objs = []
    for i, (cx, cy, h, cr) in enumerate([(0, 0, 0.34, 0.22), (0.24, 0.12, 0.25, 0.17), (-0.18, 0.18, 0.28, 0.18), (0.06, -0.22, 0.22, 0.14)]):
        bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=cr * 0.26, radius2=cr, depth=h, location=(cx, cy, h * 0.5))
        c = bpy.context.active_object
        c.rotation_euler = Euler((random.uniform(-0.18, 0.18), random.uniform(-0.18, 0.18), i))
        for p in c.data.polygons: p.use_smooth = True
        c.data.materials.append(gold)
        objs.append(c)
    export_objs(objs, "shelf_mushrooms.glb")


def build_wooden_signpost():
    clear()
    wood = make_mat("Sign_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.84)
    objs = []
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.09, depth=2.15, location=(0, 0, 1.05))
    post = bpy.context.active_object
    post.data.materials.append(wood)
    objs.append(post)
    for z, rot_z, sx in [(1.78, 0.2, 0.62), (1.42, -0.45, 0.52)]:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.25 * math.cos(rot_z), 0.25 * math.sin(rot_z), z))
        pl = bpy.context.active_object
        pl.scale = (sx, 0.04, 0.13)
        pl.rotation_euler = Euler((0, 0, rot_z))
        pl.data.materials.append(wood)
        objs.append(pl)
    export_objs(objs, "wooden_signpost.glb")


def build_ancient_arch():
    clear()
    rmat = make_mat("Arch_Stone", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg", roughness_val=0.86, normal_str=1.2)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # 13 wedge voussoir stones forming a smooth, majestic 6.5m tall mossy stone archway!
    num = 13
    R = 3.2
    for i in range(num):
        t = i / (num - 1)
        ang = t * math.pi
        cx = math.cos(ang) * R
        cz = math.sin(ang) * R + 1.85
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        for v in tmp.verts:
            # Slightly trapezoidal wedge oriented radially toward arch center!
            wedge = 0.86 + (v.co.z + 0.5) * 0.28
            p = Vector((v.co.x * 1.02 * wedge, v.co.y * 1.24, v.co.z * 0.92))
            p.rotate(Euler((0, math.pi / 2 - ang, 0)))
            v.co = Vector((cx + p.x, p.y, cz + p.z))
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            box_uv(nf, uv, 0.45)
        tmp.free()
    # Two stout pillar bases rooted solidly into terrain
    for sx in (-R, R):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        for v in tmp.verts:
            v.co = Vector((sx + v.co.x * 1.32, v.co.y * 1.42, v.co.z * 2.4 + 0.85))
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            box_uv(nf, uv, 0.42)
        tmp.free()
    m = bpy.data.meshes.new("Ancient_Arch")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Ancient_Arch", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(rmat)
    export_objs([o], "ancient_arch.glb")


def build_bench_log():
    clear()
    bark = make_mat("Bench_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_val=0.88)
    wood = make_mat("Bench_Wood", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.76)
    objs = []
    for sx in (-0.95, 0.95):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.28, depth=0.52, location=(sx, 0, 0.25))
        st = bpy.context.active_object
        st.data.materials.append(bark)
        for p in st.data.polygons: p.use_smooth = True
        objs.append(st)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.56))
    seat = bpy.context.active_object
    seat.scale = (1.35, 0.26, 0.08)
    seat.data.materials.append(wood)
    objs.append(seat)
    export_objs(objs, "bench_log.glb")


def build_campfire():
    clear()
    rmat = make_mat("Fire_Stone", "cc0_mossy_rock_albedo.jpg", roughness_val=0.90)
    wood = make_mat("Fire_Wood", "bark_albedo.jpg", roughness_val=0.90)
    ember = make_mat("Fire_Ember", (1.0, 0.45, 0.08), roughness_val=0.4, emissive=((1.0, 0.48, 0.08), 4.5))
    objs = []
    for i in range(9):
        a = (i / 9) * math.tau
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.22, location=(math.cos(a) * 0.82, math.sin(a) * 0.82, 0.14))
        s = bpy.context.active_object
        s.scale = (1.2, 0.95, 0.72)
        s.rotation_euler = Euler((0, 0, a))
        s.data.materials.append(rmat)
        objs.append(s)
    for i in range(4):
        a = (i / 4) * math.pi + 0.3
        bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.075, depth=1.1, location=(0, 0, 0.24))
        lg = bpy.context.active_object
        lg.rotation_euler = Euler((0.68, 0, a))
        lg.data.materials.append(wood)
        objs.append(lg)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.28, location=(0, 0, 0.18))
    em = bpy.context.active_object
    em.scale = (1.1, 1.1, 0.45)
    em.data.materials.append(ember)
    objs.append(em)
    export_objs(objs, "campfire_ring.glb")


def build_upgraded_bridge():
    """Upgraded solid thick rustic arched bridge using CC0 Poly Haven wood planks & anchored stone abutments (ZERO gaps!)."""
    clear()
    bark = make_mat("Bridge_Bark", "cc0_willow_bark_albedo.jpg", "cc0_willow_bark_normal.jpg", roughness_val=0.86)
    wood = make_mat("Bridge_Plank", "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", roughness_val=0.78)
    stone = make_mat("Bridge_Stone", "cc0_mossy_rock_albedo.jpg", roughness_val=0.88)
    objs = []
    span = 11.4
    width = 3.2
    arch_h = 0.90

    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    for sx in (-width * 0.45, width * 0.45):
        pts = [Vector((sx, -span * 0.5 + span * t, math.sin(t * math.pi) * arch_h - 0.12)) for t in (0, 0.25, 0.5, 0.75, 1.0)]
        add_tube(bm_s, uv_s, pts, [0.24, 0.22, 0.22, 0.22, 0.24], segs=8, samples=3)
    for sx in (-width * 0.46, width * 0.46):
        rail = []
        for t in (0.06, 0.28, 0.50, 0.72, 0.94):
            yy = -span * 0.5 + span * t
            zz = math.sin(t * math.pi) * arch_h
            add_tube(bm_s, uv_s, [Vector((sx, yy, zz - 0.05)), Vector((sx, yy, zz + 1.08))], [0.095, 0.08], segs=7, samples=1)
            rail.append(Vector((sx, yy, zz + 1.02)))
        add_tube(bm_s, uv_s, rail, [0.07] * 5, segs=7, samples=2)
    ms = bpy.data.meshes.new("Bridge_Frame")
    bm_s.to_mesh(ms)
    bm_s.free()
    os_o = bpy.data.objects.new("Bridge_Frame", ms)
    bpy.context.collection.objects.link(os_o)
    os_o.data.materials.append(bark)
    objs.append(os_o)

    # Solid tightly-packed weathered deck planks built via explicit bmesh (EXACT width & depth -> ZERO gaps!)
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.new("UVMap")
    num_planks = 30
    plank_depth = (span / num_planks) * 0.96
    for i in range(num_planks):
        t = (i + 0.5) / num_planks
        yy = -span * 0.5 + span * t
        zz = math.sin(t * math.pi) * arch_h + 0.06
        slope = math.atan2(math.cos(t * math.pi) * math.pi * arch_h, span)
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        rot = Euler((slope, 0, random.uniform(-0.012, 0.012)))
        for v in tmp.verts:
            p = Vector((v.co.x * width * 0.98, v.co.y * plank_depth, v.co.z * 0.11))
            p.rotate(rot)
            v.co = Vector((p.x, yy + p.y, zz + p.z))
        vmap = {v.index: bm_p.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_p.faces.new([vmap[v.index] for v in f.verts])
            box_uv(nf, uv_p, 0.45)
        tmp.free()
    mp = bpy.data.meshes.new("Bridge_Planks")
    bm_p.to_mesh(mp)
    bm_p.free()
    op = bpy.data.objects.new("Bridge_Planks", mp)
    bpy.context.collection.objects.link(op)
    op.data.materials.append(wood)
    objs.append(op)

    # Low wide stone abutments anchoring bridge ends cleanly into riverbanks without blocking deck
    bm_a = bmesh.new()
    uv_a = bm_a.loops.layers.uv.new("UVMap")
    for sy in (-span * 0.5 - 0.15, span * 0.5 + 0.15):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        for v in tmp.verts:
            v.co = Vector((v.co.x * width * 1.06, sy + v.co.y * 0.85, v.co.z * 1.15 - 0.62))
        vmap = {v.index: bm_a.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_a.faces.new([vmap[v.index] for v in f.verts])
            box_uv(nf, uv_a, 0.5)
        tmp.free()
    ma = bpy.data.meshes.new("Bridge_Abutments")
    bm_a.to_mesh(ma)
    bm_a.free()
    oa = bpy.data.objects.new("Bridge_Abutments", ma)
    bpy.context.collection.objects.link(oa)
    oa.data.materials.append(stone)
    objs.append(oa)

    export_objs(objs, "wood_bridge.glb")


def main():
    build_grass_clump(1, 0.85, 0.68, planes=3)
    build_grass_clump(2, 1.05, 0.52, planes=3)
    build_willow()
    build_maple()
    build_cypress()
    build_berry_bush()
    build_reeds()
    build_flower_patch(1)
    build_flower_patch(2)
    build_water_lily_flower()
    build_cliff_rock()
    build_river_pebbles()
    build_shelf_mushrooms()
    build_wooden_signpost()
    build_ancient_arch()
    build_bench_log()
    build_campfire()
    build_upgraded_bridge()
    print("=== ALL V2 BLENDER ASSETS GENERATED ===")


if __name__ == "__main__":
    main()
