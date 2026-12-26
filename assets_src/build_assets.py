import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_DIR = "/home/antigravity/le_voyage_douta/public/models"
TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(42)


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


def make_mat(name, albedo, normal=None, roughness_val=0.78, roughness_img=None,
             alpha_clip=False, double_sided=False, emissive=None, normal_str=1.0):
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
            mat.alpha_threshold = 0.42
    else:
        bsdf.inputs["Base Color"].default_value = (*albedo, 1.0)

    if roughness_img:
        tr = nt.nodes.new("ShaderNodeTexImage")
        tr.image = load_img(roughness_img, True)
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    else:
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
                2.0 * p1 + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            ))
    return res


def add_tube(bm, uv_layer, ctrl_pts, ctrl_rads, segs=12, samples=4, flute=0.0, freq=5, twist=0.4, uv_v=0.5, is_root=False):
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
        ang_t = twist * frac
        ring = []
        for j in range(segs + 1):
            th = (j / segs) * math.tau + ang_t
            fade = max(0.0, 1.0 - frac * 1.6)
            fl = 1.0 + flute * fade * math.sin(freq * th)
            dv = normal * math.cos(th) + binorm * math.sin(th)
            r = max(0.008, rads[i] * fl * (1.0 + 0.04 * hash_noise(pos + dv * rads[i], 2.0)))
            vp = pos + dv * r
            if is_root and frac > 0.72 and vp.z < -0.05:
                vp.z = -0.05
            ring.append(bm.verts.new(vp))
        rings.append(ring)

    u_rep = max(1.0, round(math.tau * (sum(rads) / len(rads)) * 0.7))
    for i in range(n - 1):
        for j in range(segs):
            try:
                f = bm.faces.new((rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]))
                f.smooth = True
                uvs = [(j / segs * u_rep, arc[i] * uv_v), ((j + 1) / segs * u_rep, arc[i] * uv_v),
                       ((j + 1) / segs * u_rep, arc[i + 1] * uv_v), (j / segs * u_rep, arc[i + 1] * uv_v)]
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass


def box_uv(face, uv_layer, scale=0.72):
    face.normal_update()
    n = face.normal
    ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
    for loop in face.loops:
        co = loop.vert.co
        if az >= ax and az >= ay:
            loop[uv_layer].uv = (co.x * scale, co.y * scale)
        elif ax >= ay:
            loop[uv_layer].uv = (co.y * scale, co.z * scale)
        else:
            loop[uv_layer].uv = (co.x * scale, co.z * scale)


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


def build_oak(lod=0):
    """Build mobile-optimized hero Pixar oak (lod=0 with leaf sprig cards, lod=1 ultra-fast core)."""
    clear()
    bark_mat = make_mat("Oak_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_img="bark_roughness.jpg", normal_str=1.2)
    foliage_mat = make_mat("Oak_Foliage", "foliage_albedo.jpg", "foliage_normal.jpg", roughness_img="foliage_roughness.jpg", normal_str=0.95)
    sprig_mat = make_mat("Oak_Sprig", "leaf_sprig_albedo.png", "leaf_sprig_normal.jpg", roughness_val=0.45, alpha_clip=True, double_sided=True, normal_str=0.7)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    segs = 14 if lod == 0 else 8
    smp = 4 if lod == 0 else 2

    trunk_pts = [Vector((0, 0, -0.06)), Vector((0.04, -0.02, 0.72)), Vector((0.15, 0.05, 1.55)),
                 Vector((0.05, 0.10, 2.38)), Vector((-0.07, 0.04, 3.22)), Vector((0.04, 0.08, 4.10)),
                 Vector((-0.06, -0.02, 5.20))]
    add_tube(bm_t, uv_t, trunk_pts, [0.80, 0.55, 0.44, 0.38, 0.31, 0.22, 0.11], segs=segs, samples=smp, flute=0.15 if lod == 0 else 0.08, freq=6, twist=0.7, uv_v=0.45)

    for ang, reach, r0, wig in [(0.05, 1.48, 0.32, 0.14), (1.08, 1.34, 0.29, -0.16), (2.12, 1.58, 0.34, 0.18),
                                (3.18, 1.28, 0.27, -0.12), (4.15, 1.46, 0.32, 0.15), (5.22, 1.22, 0.26, -0.16)]:
        dx, dy = math.cos(ang), math.sin(ang)
        px, py = -dy, dx
        pts = [Vector((dx * 0.05, dy * 0.05, 0.76)), Vector((dx * 0.58 + px * wig * 0.3, dy * 0.58 + py * wig * 0.3, 0.34)),
               Vector((dx * reach * 0.75 + px * wig, dy * reach * 0.75 + py * wig, 0.12)),
               Vector((dx * reach + px * wig * 0.6, dy * reach + py * wig * 0.6, -0.03))]
        add_tube(bm_t, uv_t, pts, [r0, r0 * 0.7, r0 * 0.42, 0.05], segs=8 if lod == 0 else 5, samples=3 if lod == 0 else 2, uv_v=0.65, is_root=True)

    limbs = [
        ([Vector((-0.02, 0.08, 2.52)), Vector((-0.82, 0.24, 3.12)), Vector((-2.05, 0.38, 3.98))], [0.26, 0.19, 0.08]),
        ([Vector((0.02, 0.06, 2.66)), Vector((0.88, -0.32, 3.28)), Vector((1.98, -0.72, 4.15))], [0.25, 0.18, 0.08]),
        ([Vector((-0.02, 0.07, 2.86)), Vector((0.68, 0.92, 3.60)), Vector((1.50, 1.72, 4.66))], [0.23, 0.17, 0.07]),
        ([Vector((-0.04, 0.06, 2.98)), Vector((-0.68, -0.74, 3.68)), Vector((-1.48, -1.48, 4.70))], [0.22, 0.16, 0.07]),
    ]
    if lod == 0:
        limbs.append(([Vector((0.10, 0.02, 1.34)), Vector((0.68, -0.26, 1.62)), Vector((1.14, -0.38, 1.96))], [0.15, 0.09, 0.03]))
    for pts, rads in limbs:
        add_tube(bm_t, uv_t, pts, rads, segs=9 if lod == 0 else 5, samples=3 if lod == 0 else 2, uv_v=0.6)

    m_t = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(m_t)
    bm_t.free()
    o_t = bpy.data.objects.new("Trunk", m_t)
    bpy.context.collection.objects.link(o_t)
    o_t.data.materials.append(bark_mat)

    lobes = [
        (Vector((-2.15, 0.40, 4.18)), 1.32, 1.18, 0.88, 1.1),
        (Vector((-1.42, -0.92, 4.42)), 1.12, 1.04, 0.78, 2.3),
        (Vector((-1.95, 1.22, 4.55)), 1.04, 0.98, 0.76, 3.7),
        (Vector((2.08, -0.72, 4.32)), 1.28, 1.16, 0.86, 4.2),
        (Vector((1.78, 0.62, 4.52)), 1.14, 1.06, 0.80, 5.5),
        (Vector((1.05, -1.56, 4.58)), 1.04, 0.98, 0.74, 6.8),
        (Vector((1.48, 1.70, 4.82)), 1.16, 1.10, 0.84, 7.1),
        (Vector((-0.24, 1.62, 4.88)), 1.12, 1.04, 0.80, 8.4),
        (Vector((-1.40, -1.46, 4.85)), 1.12, 1.04, 0.78, 9.6),
        (Vector((0.96, 0.48, 5.38)), 1.26, 1.18, 0.88, 10.2),
        (Vector((-1.02, -0.25, 5.42)), 1.28, 1.18, 0.88, 11.7),
        (Vector((-0.05, 0.02, 6.06)), 1.52, 1.40, 1.02, 15.1),
    ]

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    sub = 2 if lod == 0 else 1
    for center, rx, ry, rz, sd in lobes:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=sub, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            puff = 1.0 + 0.14 * hash_noise(d * 1.4, sd)
            z_mod = d.z * (0.76 if d.z < 0 else 1.05)
            v.co = center + Vector((d.x * rx * puff, d.y * ry * puff, z_mod * rz * puff))
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.72)
        tmp.free()

    m_c = bpy.data.meshes.new("Canopy")
    bm_c.to_mesh(m_c)
    bm_c.free()
    o_c = bpy.data.objects.new("Canopy", m_c)
    bpy.context.collection.objects.link(o_c)
    o_c.data.materials.append(foliage_mat)
    objs = [o_t, o_c]

    if lod == 0:
        bm_s = bmesh.new()
        uv_s = bm_s.loops.layers.uv.new("UVMap")
        norms = []
        golden = math.pi * (3.0 - math.sqrt(5.0))
        crown_c = Vector((0, 0, 5.05))

        def add_card(anchor, out_dir, sz, lcenter, roll):
            out = out_dir.normalized()
            ref = Vector((0, 0, 1)) if abs(out.z) < 0.90 else Vector((1, 0, 0))
            right = out.cross(ref).normalized()
            up = right.cross(out).normalized()
            rot = Matrix.Rotation(roll, 3, out)
            right, up = rot @ right, rot @ up
            cup = (up * 0.85 + out * 0.52).normalized()
            cn = right.cross(cup).normalized()
            if cn.dot(out) < 0:
                right = -right
                cn = -cn
            hw = sz * 0.5
            pts_l = [(-hw, -sz * 0.14), (hw, -sz * 0.14), (hw, sz * 0.86), (-hw, sz * 0.86)]
            uvs_l = [(0, 0), (1, 0), (1, 1), (0, 1)]
            vs = []
            for lx, ly in pts_l:
                p = anchor + right * lx + cup * ly
                vs.append(bm_s.verts.new(p))
                norms.append(((p - lcenter).normalized() * 0.85 + out * 0.15).normalized())
            f = bm_s.faces.new(vs)
            f.smooth = True
            for lp, uv in zip(f.loops, uvs_l):
                lp[uv_s].uv = uv

        for center, rx, ry, rz, sd in lobes:
            cnt = int(16 + 8 * rx)
            for k in range(cnt):
                t = (k + 0.5) / cnt
                z = 1.0 - 2.0 * t
                rxy = math.sqrt(max(0.0, 1.0 - z * z))
                phi = golden * k + sd * 1.7 + random.uniform(-0.15, 0.15)
                d = Vector((math.cos(phi) * rxy, math.sin(phi) * rxy, z))
                puff = 1.02 + 0.12 * hash_noise(d * 1.4, sd)
                anc = center + Vector((d.x * rx * puff, d.y * ry * puff, d.z * (0.76 if d.z < 0 else 1.05) * rz * puff))
                if (anc - crown_c).length < 1.35:
                    continue
                add_card(anc, d, random.uniform(1.05, 1.45), center, random.uniform(0, math.tau))
        # Cute stub sprigs
        for anc, od, sz, rl in [
            (Vector((1.14, -0.38, 1.96)), Vector((0.6, -0.3, 0.8)), 0.55, 0.2),
            (Vector((1.15, -0.38, 1.98)), Vector((0.2, 0.6, 0.7)), 0.48, 1.4),
            (Vector((1.12, -0.40, 1.95)), Vector((-0.5, -0.5, 0.7)), 0.46, 2.5),
        ]:
            add_card(anc, od, sz, Vector((1.14, -0.38, 1.8)), rl)

        m_s = bpy.data.meshes.new("Canopy_Cards")
        bm_s.to_mesh(m_s)
        bm_s.free()
        m_s.use_auto_smooth = True
        lnorms = [norms[m_s.loops[li].vertex_index] for p in m_s.polygons for li in p.loop_indices]
        m_s.normals_split_custom_set(lnorms)
        o_s = bpy.data.objects.new("Canopy_Cards", m_s)
        bpy.context.collection.objects.link(o_s)
        o_s.data.materials.append(sprig_mat)
        objs.append(o_s)

    export_objs(objs, f"oak_lod{lod}.glb")


def build_pine():
    clear()
    bark = make_mat("Pine_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_val=0.90)
    needles = make_mat("Pine_Needles", "pine_needles.jpg", roughness_val=0.72)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_tube(bm_t, uv_t, [Vector((0, 0, -0.05)), Vector((0.04, 0.02, 2.8)), Vector((-0.04, 0.0, 5.8)), Vector((0, 0, 8.2))],
             [0.42, 0.28, 0.16, 0.04], segs=10, samples=3, flute=0.1, freq=5, uv_v=0.45)
    mt = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new("Trunk", mt)
    bpy.context.collection.objects.link(ot)
    ot.data.materials.append(bark)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    tiers = [(2.4, 2.5, 2.4), (3.9, 2.15, 2.25), (5.25, 1.75, 2.05), (6.45, 1.32, 1.85), (7.55, 0.85, 1.65)]
    for idx, (z_base, rad, ht) in enumerate(tiers):
        segs = 14
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=True, segments=segs, radius1=rad, radius2=0.06, depth=ht)
        for v in tmp.verts:
            if v.co.z < -ht * 0.25:
                ang = math.atan2(v.co.y, v.co.x)
                scallop = 1.0 + 0.18 * math.sin(7 * ang + idx * 1.1) + 0.08 * math.cos(5 * ang)
                v.co.x *= scallop
                v.co.y *= scallop
                v.co.z -= 0.22 * math.sin(7 * ang + idx * 1.1)
            v.co.z += z_base + ht * 0.45
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.65)
        tmp.free()
    mc = bpy.data.meshes.new("Pine_Needles")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new("Pine_Needles", mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(needles)
    export_objs([ot, oc], "pine.glb")


def build_birch():
    clear()
    bark = make_mat("Birch_Bark", "birch_bark.jpg", roughness_val=0.78)
    foliage = make_mat("Birch_Leaves", "foliage_albedo.jpg", "foliage_normal.jpg", roughness_val=0.55)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_tube(bm_t, uv_t, [Vector((0, 0, -0.05)), Vector((0.08, -0.04, 2.0)), Vector((-0.06, 0.08, 4.2)), Vector((0.04, 0.02, 6.2))],
             [0.24, 0.17, 0.11, 0.05], segs=10, samples=3, uv_v=0.4)
    add_tube(bm_t, uv_t, [Vector((0.0, 0.02, 3.2)), Vector((0.75, 0.32, 4.4)), Vector((1.15, 0.45, 5.2))], [0.09, 0.055, 0.03], segs=7, samples=2)
    add_tube(bm_t, uv_t, [Vector((-0.04, 0.06, 3.6)), Vector((-0.78, -0.25, 4.8)), Vector((-1.10, -0.35, 5.5))], [0.085, 0.05, 0.028], segs=7, samples=2)
    mt = bpy.data.meshes.new("Trunk")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new("Trunk", mt)
    bpy.context.collection.objects.link(ot)
    ot.data.materials.append(bark)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    for c, rx, ry, rz, sd in [
        (Vector((0.05, 0.04, 6.2)), 1.45, 1.35, 1.15, 1.2),
        (Vector((1.05, 0.42, 5.3)), 1.05, 0.98, 0.85, 2.6),
        (Vector((-1.02, -0.32, 5.55)), 1.08, 0.96, 0.86, 4.1),
        (Vector((-0.18, 0.85, 5.65)), 0.98, 0.92, 0.78, 5.3),
        (Vector((0.18, -0.78, 5.85)), 0.96, 0.90, 0.78, 6.7),
    ]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            p = 1.0 + 0.16 * hash_noise(d * 1.6, sd)
            v.co = c + Vector((d.x * rx * p, d.y * ry * p, d.z * rz * p))
        vmap = {v.index: bm_c.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm_c.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv_c, 0.92)
        tmp.free()
    mc = bpy.data.meshes.new("Canopy")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new("Canopy", mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(foliage)
    export_objs([ot, oc], "birch.glb")


def build_bush():
    clear()
    fol = make_mat("Bush_Foliage", "foliage_albedo.jpg", "foliage_normal.jpg", roughness_val=0.62)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for c, rx, ry, rz, sd in [
        (Vector((0, 0, 0.55)), 0.88, 0.82, 0.58, 1.0),
        (Vector((0.55, 0.25, 0.44)), 0.62, 0.56, 0.46, 2.2),
        (Vector((-0.52, -0.18, 0.46)), 0.65, 0.58, 0.48, 3.4),
        (Vector((0.12, -0.50, 0.40)), 0.54, 0.52, 0.42, 4.7),
    ]:
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
        for v in tmp.verts:
            d = v.co.normalized()
            p = 1.0 + 0.16 * hash_noise(d * 1.9, sd)
            z = max(-0.02, c.z + d.z * rz * p)
            v.co = Vector((c.x + d.x * rx * p, c.y + d.y * ry * p, z))
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = True
            box_uv(nf, uv, 0.95)
        tmp.free()
    m = bpy.data.meshes.new("Bush_Canopy")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Bush_Canopy", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(fol)
    export_objs([o], "bush.glb")


def build_boulder(idx, scale_vec, seed):
    clear()
    rmat = make_mat("Mossy_Rock", "rock_albedo.jpg", "rock_normal.jpg", roughness_val=0.88, normal_str=1.2)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        d = v.co.normalized()
        n = hash_noise(d * 1.5, seed)
        # Flatten bottom and slightly bevel top for stylized Pixar stone feel
        sx, sy, sz = scale_vec
        x = d.x * sx * (1.0 + 0.24 * n)
        y = d.y * sy * (1.0 + 0.22 * hash_noise(d * 1.8, seed + 2.0))
        z = d.z * sz * (1.0 + 0.20 * n)
        if z < -sz * 0.25:
            z = -sz * 0.25
        v.co = Vector((x, y, z + sz * 0.18))
    for f in bm.faces:
        f.smooth = True
        box_uv(f, uv, 0.45)
    m = bpy.data.meshes.new(f"Boulder_{idx}")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new(f"Boulder_{idx}", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(rmat)
    export_objs([o], f"boulder_{idx}.glb")


def build_stump():
    clear()
    bark = make_mat("Stump_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_val=0.88)
    wood = make_mat("Heartwood", "heartwood.jpg", roughness_val=0.76)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    segs = 18
    rings = []
    for zi, (z, r_b) in enumerate([(-0.04, 0.92), (0.28, 0.68), (0.68, 0.56), (0.92, 0.53)]):
        ring = []
        for j in range(segs + 1):
            th = (j / segs) * math.tau
            fl = 1.0 + (0.18 if zi == 0 else 0.08) * math.sin(6 * th)
            r = r_b * fl
            ring.append(bm.verts.new(Vector((math.cos(th) * r, math.sin(th) * r, z))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(segs):
            f = bm.faces.new((rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]))
            f.smooth = True
            f.material_index = 0
            for lp, u in zip(f.loops, [(j / segs * 2, i * 0.3), ((j + 1) / segs * 2, i * 0.3),
                                       ((j + 1) / segs * 2, (i + 1) * 0.3), (j / segs * 2, (i + 1) * 0.3)]):
                lp[uv].uv = u
    # Heartwood flat cut top
    top_c = bm.verts.new(Vector((0, 0, 0.93)))
    for j in range(segs):
        f = bm.faces.new((top_c, rings[-1][j], rings[-1][j + 1]))
        f.smooth = False
        f.material_index = 1
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x * 0.85 + 0.5, lp.vert.co.y * 0.85 + 0.5)

    m = bpy.data.meshes.new("Stump")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Stump", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(bark)
    o.data.materials.append(wood)
    export_objs([o], "stump.glb")


def build_fallen_log():
    clear()
    bark = make_mat("Log_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_val=0.88)
    wood = make_mat("Log_Wood", "heartwood.jpg", roughness_val=0.78)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    pts = [Vector((-2.2, 0.0, 0.32)), Vector((-0.7, 0.08, 0.34)), Vector((0.8, -0.06, 0.32)), Vector((2.2, 0.04, 0.28))]
    add_tube(bm, uv, pts, [0.36, 0.34, 0.31, 0.27], segs=12, samples=3, flute=0.06, freq=5, twist=0.25, uv_v=0.45)
    m = bpy.data.meshes.new("Fallen_Log")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Fallen_Log", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(bark)
    export_objs([o], "fallen_log.glb")


def build_fern():
    clear()
    fm = make_mat("Fern_Mat", (0.20, 0.48, 0.16), roughness_val=0.52, double_sided=True)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    num = 9
    for k in range(num):
        ang = (k / num) * math.tau + random.uniform(-0.18, 0.18)
        ln = random.uniform(0.68, 1.05)
        wd = random.uniform(0.18, 0.26)
        dx, dy = math.cos(ang), math.sin(ang)
        px, py = -dy, dx
        prev = None
        for s in range(5):
            t = s / 4.0
            r = t * ln
            z = math.sin(t * math.pi * 0.78) * 0.48
            w = wd * math.sin(t * math.pi) * (1.0 - 0.15 * t)
            v0 = bm.verts.new(Vector((dx * r - px * w, dy * r - py * w, z + 0.02)))
            v1 = bm.verts.new(Vector((dx * r + px * w, dy * r + py * w, z + 0.02)))
            if prev:
                f = bm.faces.new((prev[0], prev[1], v1, v0))
                f.smooth = True
                for lp, u in zip(f.loops, [(0, t - 0.25), (1, t - 0.25), (1, t), (0, t)]):
                    lp[uv].uv = u
            prev = (v0, v1)
    m = bpy.data.meshes.new("Fern_Foliage")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("Fern_Foliage", m)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(fm)
    export_objs([o], "fern.glb")


def build_mushrooms():
    clear()
    stem_m = make_mat("Shroom_Stem", (0.94, 0.89, 0.76), roughness_val=0.68)
    cap_m = make_mat("Shroom_Cap", "mushroom_cap.jpg", roughness_val=0.38)
    objs = []
    specs = [(0.0, 0.0, 0.46, 0.28, 0.08), (0.28, 0.14, 0.30, 0.18, -0.14),
             (-0.22, 0.18, 0.26, 0.16, 0.16), (0.12, -0.24, 0.20, 0.12, -0.06)]
    for i, (cx, cy, h, cr, tilt) in enumerate(specs):
        # Stem
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=cr * 0.30, depth=h, location=(cx, cy, h * 0.5))
        st = bpy.context.active_object
        st.rotation_euler = Euler((tilt, -tilt * 0.5, i * 1.1))
        st.data.materials.append(stem_m)
        for p in st.data.polygons:
            p.use_smooth = True
        # Cap (squashed dome)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=cr, location=(cx + math.sin(-tilt * 0.5) * h * 0.35, cy - math.sin(tilt) * h * 0.35, h * 0.94))
        cp = bpy.context.active_object
        cp.scale = (1.0, 1.0, 0.62)
        cp.rotation_euler = Euler((tilt, -tilt * 0.5, i * 0.9))
        cp.data.materials.append(cap_m)
        for p in cp.data.polygons:
            p.use_smooth = True
        objs.extend([st, cp])
    export_objs(objs, "mushroom_cluster.glb")


def build_wood_bridge():
    clear()
    bark = make_mat("Bridge_Bark", "bark_albedo.jpg", "bark_normal.jpg", roughness_val=0.86)
    wood = make_mat("Bridge_Plank", "heartwood.jpg", roughness_val=0.82)
    objs = []
    span = 11.0
    width = 3.0
    arch_h = 0.85

    # Two arched side stringer logs
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    for sx in (-width * 0.44, width * 0.44):
        pts = [Vector((sx, -span * 0.5 + span * t, math.sin(t * math.pi) * arch_h - 0.12)) for t in (0, 0.25, 0.5, 0.75, 1.0)]
        add_tube(bm_s, uv_s, pts, [0.22, 0.20, 0.20, 0.20, 0.22], segs=8, samples=3)
    # Posts + rope/handrail logs
    for sx in (-width * 0.46, width * 0.46):
        rail_pts = []
        for t in (0.08, 0.30, 0.50, 0.70, 0.92):
            yy = -span * 0.5 + span * t
            zz = math.sin(t * math.pi) * arch_h
            add_tube(bm_s, uv_s, [Vector((sx, yy, zz - 0.05)), Vector((sx, yy, zz + 1.05))], [0.09, 0.075], segs=7, samples=1)
            rail_pts.append(Vector((sx, yy, zz + 0.98)))
        add_tube(bm_s, uv_s, rail_pts, [0.065] * 5, segs=7, samples=2)
    ms = bpy.data.meshes.new("Bridge_Frame")
    bm_s.to_mesh(ms)
    bm_s.free()
    os_obj = bpy.data.objects.new("Bridge_Frame", ms)
    bpy.context.collection.objects.link(os_obj)
    os_obj.data.materials.append(bark)
    objs.append(os_obj)

    # Rustic deck planks along the arch
    num_planks = 24
    for i in range(num_planks):
        t = (i + 0.5) / num_planks
        yy = -span * 0.5 + span * t
        zz = math.sin(t * math.pi) * arch_h + 0.04
        slope = math.atan2(math.cos(t * math.pi) * math.pi * arch_h, span)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, yy, zz))
        pl = bpy.context.active_object
        pl.scale = (width * 0.52, 0.19, 0.055)
        pl.rotation_euler = Euler((slope, 0, random.uniform(-0.02, 0.02)))
        pl.data.materials.append(wood)
        objs.append(pl)

    export_objs(objs, "wood_bridge.glb")


def build_stone_cairn():
    clear()
    rmat = make_mat("Cairn_Rock", "rock_albedo.jpg", "rock_normal.jpg", roughness_val=0.86)
    gem = make_mat("Cairn_Glow", (0.25, 0.92, 0.86), roughness_val=0.18, emissive=((0.22, 0.96, 0.88), 3.0))
    objs = []
    z = 0.0
    for i, (rx, ry, rz) in enumerate([(0.68, 0.62, 0.24), (0.50, 0.46, 0.21), (0.36, 0.34, 0.18), (0.24, 0.22, 0.14)]):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(random.uniform(-0.03, 0.03), random.uniform(-0.03, 0.03), z + rz * 0.82))
        s = bpy.context.active_object
        s.scale = (rx, ry, rz)
        s.rotation_euler = Euler((0, 0, i * 0.8))
        for p in s.data.polygons:
            p.use_smooth = True
        s.data.materials.append(rmat)
        objs.append(s)
        z += rz * 1.48
    # Small glowing waystone crystal floating gently above cairn
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.16, location=(0, 0, z + 0.34))
    g = bpy.context.active_object
    g.scale = (0.85, 0.85, 1.45)
    g.data.materials.append(gem)
    objs.append(g)
    export_objs(objs, "stone_cairn.glb")


def main():
    build_oak(lod=0)
    build_oak(lod=1)
    build_pine()
    build_birch()
    build_bush()
    build_boulder(1, (1.45, 1.15, 0.95), 3.2)
    build_boulder(2, (2.25, 1.80, 1.45), 7.4)
    build_stump()
    build_fallen_log()
    build_fern()
    build_mushrooms()
    build_wood_bridge()
    build_stone_cairn()
    print("=== ALL FOREST ASSETS GENERATED ===")


if __name__ == "__main__":
    main()
