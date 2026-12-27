"""
Bakes authentic Pixar-quality V8 texture assets for real-time WebGL2 (hero_outa.glb + Shell Fur):
1. outa_hair_card.png (512x1024 RGBA) & outa_hair_card_normal.jpg — REAL Blender Cycles render of
   silky clumped tapered chestnut-auburn hair_curves (Principled Hair BSDF) on transparent alpha!
2. outa_fur_shell_noise.png (512x512 RGBA) — seamless tileable high-density strand clump height & AO map
   for Three.js volumetric Shell Fur layers.
3. outa_face_albedo.jpg (512x512) — warm peach-tan face skin with soft rosy cheek blush gradient.
4. outa_skin_normal.jpg (512x512) — subtle organic micro-pore normal map.
5. outa_leather_albedo.jpg & outa_leather_normal.jpg (512x512) — worn grain leather PBR maps.
"""
import sys
import os
import math
import numpy as np
try:
    from PIL import Image, ImageFilter
except ImportError:
    Image = None
    ImageFilter = None

REPO = "/home/antigravity/le_voyage_douta"
OUT_TEX = os.path.join(REPO, "assets_src", "textures_v8")
PUB_TEX = os.path.join(REPO, "public", "textures")


def sobel_normal(height_arr, strength=2.4):
    dx = np.roll(height_arr, -1, axis=1) - np.roll(height_arr, 1, axis=1)
    dy = np.roll(height_arr, -1, axis=0) - np.roll(height_arr, 1, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height_arr)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    rgb = np.stack([(nx / norm) * 0.5 + 0.5, (ny / norm) * 0.5 + 0.5, (nz / norm) * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def generate_procedural_maps():
    os.makedirs(OUT_TEX, exist_ok=True)
    os.makedirs(PUB_TEX, exist_ok=True)
    rng = np.random.default_rng(20268)

    # 1. Tileable Shell Fur Noise (R = strand height, G = tuft clump mask, B = strand shade, A = 255)
    S = 512
    # High-density individual hair follicles on tileable grid with soft clumping!
    height = np.zeros((S, S), dtype=np.float32)
    shade = np.full((S, S), 0.72, dtype=np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    # Low-frequency periodic clump variation
    clump = (
        0.5
        + 0.22 * np.sin(xx * math.tau * 7.0 + 0.6 * np.sin(yy * math.tau * 5.0))
        + 0.18 * np.cos(yy * math.tau * 9.0 + 0.5 * np.cos(xx * math.tau * 6.0))
    )
    clump = np.clip(clump, 0.22, 1.0)
    n_hairs = 18000
    hx = rng.integers(0, S, size=n_hairs)
    hy = rng.integers(0, S, size=n_hairs)
    hl = rng.uniform(0.32, 1.0, size=n_hairs)
    hs = rng.uniform(0.55, 1.08, size=n_hairs)
    for x, y, l, sh in zip(hx, hy, hl, hs):
        c_val = clump[y, x]
        val = min(1.0, l * (0.55 + 0.45 * c_val))
        # Paint 2x2 soft follicle with wrapped tiling
        for dy in (0, 1):
            for dx in (0, 1):
                py = (y + dy) % S
                px = (x + dx) % S
                w = 1.0 if (dx == 0 and dy == 0) else 0.76
                if val * w > height[py, px]:
                    height[py, px] = val * w
                    shade[py, px] = sh
    # Slight blur so mipmaps stay velvety instead of crunchy static!
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.55))
    h_arr = np.array(h_img, dtype=np.float32) / 255.0
    out_shell = np.stack([
        np.clip(h_arr * 255, 0, 255).astype(np.uint8),
        np.clip(clump * 255, 0, 255).astype(np.uint8),
        np.clip(shade * 255, 0, 255).astype(np.uint8),
        np.full((S, S), 255, dtype=np.uint8),
    ], axis=-1)
    shell_path = os.path.join(PUB_TEX, "outa_fur_shell_noise.png")
    Image.fromarray(out_shell, "RGBA").save(shell_path, optimize=True)
    # Mirror in assets_src for reference
    Image.fromarray(out_shell, "RGBA").save(os.path.join(OUT_TEX, "outa_fur_shell_noise.png"), optimize=True)
    print(f"[TEX] Saved {shell_path} ({os.path.getsize(shell_path)//1024} KB)")

    # 2. Micro-pore Skin Normal Map (512x512)
    pores = rng.normal(0.5, 0.16, size=(S, S)).astype(np.float32)
    p_blur = np.array(Image.fromarray(np.clip(pores * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.9)), dtype=np.float32) / 255.0
    skin_n = sobel_normal(p_blur, strength=1.2)
    Image.fromarray(skin_n, "RGB").save(os.path.join(OUT_TEX, "outa_skin_normal.jpg"), quality=86)

    # 3. Warm Peach Face Albedo with soft rosy cheek blush (planar front UV!)
    face = np.zeros((S, S, 3), dtype=np.float32)
    base = np.array([0.82, 0.56, 0.42], dtype=np.float32)
    blush = np.array([0.88, 0.34, 0.28], dtype=np.float32)
    brow_shadow = np.array([0.62, 0.38, 0.26], dtype=np.float32)
    face[:, :] = base
    # Cheek centers in planar UV space (u in [0,1], v=0 top -> v=1 bottom in PIL)
    dl = ((xx - 0.28) / 0.16) ** 2 + ((yy - 0.58) / 0.14) ** 2
    dr = ((xx - 0.72) / 0.16) ** 2 + ((yy - 0.58) / 0.14) ** 2
    bf = np.clip(np.maximum(np.exp(-dl * 1.4), np.exp(-dr * 1.4)) * 0.52, 0.0, 0.55)[..., None]
    face = face * (1.0 - bf) + blush * bf
    # Soft warm nose-bridge/under-brow shading
    br = np.exp(-((yy - 0.14) / 0.14) ** 2) * 0.25
    face = face * (1.0 - br[..., None]) + brow_shadow * br[..., None]
    # Subtle micro-freckle & warmth jitter
    grain = (p_blur - 0.5) * 0.045
    face = np.clip((face + grain[..., None]) * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(face, "RGB").save(os.path.join(OUT_TEX, "outa_face_albedo.jpg"), quality=88)

    # 4. Worn Leather Albedo & Normal for gladiator sandals
    l_noise = np.array(Image.fromarray(np.clip(rng.uniform(0, 255, (S, S)), 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.2)), dtype=np.float32) / 255.0
    l_fine = np.array(Image.fromarray(np.clip(rng.uniform(0, 255, (S, S)), 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    lh = 0.65 * l_noise + 0.35 * l_fine
    l_col = np.zeros((S, S, 3), dtype=np.float32)
    l_col[..., 0] = 0.22 + lh * 0.16
    l_col[..., 1] = 0.11 + lh * 0.08
    l_col[..., 2] = 0.06 + lh * 0.04
    Image.fromarray(np.clip(l_col * 255, 0, 255).astype(np.uint8), "RGB").save(os.path.join(OUT_TEX, "outa_leather_albedo.jpg"), quality=86)
    Image.fromarray(sobel_normal(lh, strength=2.6), "RGB").save(os.path.join(OUT_TEX, "outa_leather_normal.jpg"), quality=86)

    # 5. Seamless Underfur Albedo + Normal (rich dark espresso-chestnut base under Shell Fur)
    u_x = np.sin(xx * math.tau * 36.0 + 0.6 * np.sin(yy * math.tau * 5.0)) * 0.5 + 0.5
    uf_h = np.clip(0.58 * u_x + 0.42 * l_fine, 0.0, 1.0)
    uf_col = np.zeros((S, S, 3), dtype=np.float32)
    uf_col[..., 0] = 0.17 + uf_h * 0.22
    uf_col[..., 1] = 0.075 + uf_h * 0.10
    uf_col[..., 2] = 0.032 + uf_h * 0.045
    Image.fromarray(np.clip(uf_col * 255, 0, 255).astype(np.uint8), "RGB").save(os.path.join(OUT_TEX, "outa_underfur_albedo.jpg"), quality=88)
    Image.fromarray(sobel_normal(uf_h, strength=2.2), "RGB").save(os.path.join(OUT_TEX, "outa_underfur_normal.jpg"), quality=86)


def bake_cycles_hair_card():
    import bpy
    """Renders an authentic Cycles Hair Curves lock swatch onto RGBA transparent PNG + Normal map!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = np.random.default_rng(707)

    mat = bpy.data.materials.new("Card_Hair_Principled")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    hair = nt.nodes.new("ShaderNodeBsdfHairPrincipled")
    hair.parametrization = "MELANIN"
    hair.inputs["Melanin"].default_value = 0.56
    hair.inputs["Melanin Redness"].default_value = 0.72
    hair.inputs["Roughness"].default_value = 0.32
    hair.inputs["Radial Roughness"].default_value = 0.44
    hair.inputs["Coat"].default_value = 0.20
    hair.inputs["Random Color"].default_value = 0.32
    nt.links.new(hair.outputs["BSDF"], out.inputs["Surface"])

    # Generate a lush tapered clump of 1,800 silky strands spanning X=[-0.42..0.42], Z=[0.0..1.85]
    pts_list, rad_list = [], []
    n_seg = 9
    t_vals = np.linspace(0.0, 1.0, n_seg)
    for _ in range(1800):
        x0 = rng.uniform(-0.34, 0.34)
        y0 = rng.uniform(-0.08, 0.08)
        z0 = rng.uniform(0.0, 0.14)
        sub_c = rng.choice([-0.22, -0.06, 0.10, 0.24])
        length = rng.uniform(1.15, 1.78) * (1.0 - 0.32 * abs(x0) / 0.36)
        phase = rng.uniform(0, math.tau)
        strand = np.zeros((n_seg, 3), dtype=np.float32)
        for k, t in enumerate(t_vals):
            clump_x = x0 * (1.0 - t * 0.65) + sub_c * (t * 0.65) + math.sin(t * 4.5 + phase) * 0.025 * t
            strand[k] = [clump_x, y0 + math.sin(t * math.pi) * 0.03, z0 + t * length]
        rad = np.array([0.0085, 0.0095, 0.0090, 0.0080, 0.0068, 0.0052, 0.0036, 0.0018, 0.0004], dtype=np.float32)
        pts_list.append(strand)
        rad_list.append(rad)

    hc = bpy.data.hair_curves.new("BakedHairCard")
    hc.add_curves([len(p) for p in pts_list])
    hc.attributes.new("position", "FLOAT_VECTOR", "POINT")
    hc.attributes.new("radius", "FLOAT", "POINT")
    hc.attributes["position"].data.foreach_set("vector", np.concatenate(pts_list, axis=0).astype(np.float32).ravel())
    hc.attributes["radius"].data.foreach_set("value", np.concatenate(rad_list, axis=0).astype(np.float32).ravel())
    hc.materials.append(mat)
    obj = bpy.data.objects.new("BakedHairCard", hc)
    bpy.context.scene.collection.objects.link(obj)

    def add_area(loc, energy, size, color):
        bpy.ops.object.light_add(type="AREA", location=loc)
        l = bpy.context.active_object
        l.data.energy = energy
        l.data.size = size
        l.data.color = color
        l.visible_camera = False
        from mathutils import Vector
        l.rotation_euler = (Vector((0, 0, 0.9)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    add_area((1.5, -2.5, 2.2), 140.0, 2.6, (1.0, 0.93, 0.84))
    add_area((-1.8, -2.0, 1.4), 95.0, 2.8, (0.85, 0.90, 1.0))
    add_area((0.0, 1.8, 2.4), 160.0, 2.2, (1.0, 0.86, 0.66))

    bpy.ops.object.camera_add(location=(0.0, -3.2, 0.96))
    cam = bpy.context.active_object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.02
    cam.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.scene.camera = cam

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 28
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = len(sc.cycles.bl_rna.properties["denoiser"].enum_items) > 0
    sc.render.film_transparent = True
    sc.render.resolution_x = 512
    sc.render.resolution_y = 1024
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    card_path = os.path.join(OUT_TEX, "outa_hair_card.png")
    sc.render.filepath = card_path
    bpy.ops.render.render(write_still=True)
    print(f"[CYCLES RAW] Rendered {card_path}")


def postprocess_hair_card():
    card_path = os.path.join(OUT_TEX, "outa_hair_card.png")
    im = Image.open(card_path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    mask = arr[..., 3] > 60
    if mask.any():
        avg = arr[mask, :3].mean(axis=0).astype(np.uint8)
        arr[arr[..., 3] < 20, :3] = avg
    Image.fromarray(arr, "RGBA").save(card_path, optimize=True)

    lum = (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]).astype(np.float32) / 255.0
    lum_b = np.array(Image.fromarray(np.clip(lum * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    Image.fromarray(sobel_normal(lum_b, strength=2.6), "RGB").save(os.path.join(OUT_TEX, "outa_hair_card_normal.jpg"), quality=86)
    print(f"[CYCLES CARD] Processed {card_path} ({os.path.getsize(card_path)//1024} KB), cov={(mask.mean()*100):.1f}%")


if __name__ == "__main__":
    if "--bake-card" in sys.argv:
        os.makedirs(OUT_TEX, exist_ok=True)
        bake_cycles_hair_card()
    elif "--post" in sys.argv:
        postprocess_hair_card()
    else:
        generate_procedural_maps()
    print("=== V8 TEXTURE STEP COMPLETE ===")
