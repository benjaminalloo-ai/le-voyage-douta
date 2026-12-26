import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ICON_SRC = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b/outa_app_icon_1798272556111.jpg"
TREE_TEX = "/home/antigravity/pixar_tree/textures"
OUT_ICONS = "/home/antigravity/le_voyage_douta/public/icons"
OUT_ASSET_TEX = "/home/antigravity/le_voyage_douta/assets_src/textures"
OUT_WORLD_TEX = "/home/antigravity/le_voyage_douta/public/textures"

for d in (OUT_ICONS, OUT_ASSET_TEX, OUT_WORLD_TEX):
    os.makedirs(d, exist_ok=True)


def make_icons():
    img = Image.open(ICON_SRC).convert("RGB")
    img.resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(OUT_ICONS, "icon-512.png"), optimize=True)
    img.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(OUT_ICONS, "icon-192.png"), optimize=True)
    print("Saved PWA icons (192, 512)")


def tileable_fbm(size, octaves=5, seed=0, freq_x=4, freq_y=4):
    """Exact seamless periodic FBM noise using Fourier/harmonic grid sums."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        fx = freq_x * (2 ** o)
        fy = freq_y * (2 ** o)
        # Interpolate random periodic lattice via bilinear upsampling
        grid = rng.random((fy, fx)).astype(np.float32)
        gy = yy * fy
        gx = xx * fx
        y0 = np.floor(gy).astype(np.int32) % fy
        x0 = np.floor(gx).astype(np.int32) % fx
        y1 = (y0 + 1) % fy
        x1 = (x0 + 1) % fx
        ty = gy - np.floor(gy)
        tx = gx - np.floor(gx)
        # Smoothstep
        sy = ty * ty * (3.0 - 2.0 * ty)
        sx = tx * tx * (3.0 - 2.0 * tx)
        v00 = grid[y0, x0]
        v10 = grid[y0, x1]
        v01 = grid[y1, x0]
        v11 = grid[y1, x1]
        layer = (v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy
        acc += layer * amp
        norm += amp
        amp *= 0.5
    return acc / max(norm, 1e-6)


def height_to_normal(h, strength=4.0):
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(h)
    n = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    return np.clip(np.stack([(nx / n) * 0.5 + 0.5, (ny / n) * 0.5 + 0.5, (nz / n) * 0.5 + 0.5], axis=-1) * 255.0, 0, 255).astype(np.uint8)


def optimize_existing_tree_textures():
    """Compress validated Pixar tree textures to crisp mobile sizes (512px JPEG / 512px RGBA PNG)."""
    for name in ("bark", "foliage"):
        alb = Image.open(os.path.join(TREE_TEX, f"{name}_albedo.png")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        alb.save(os.path.join(OUT_ASSET_TEX, f"{name}_albedo.jpg"), quality=82, optimize=True)
        nrm = Image.open(os.path.join(TREE_TEX, f"{name}_normal.png")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        nrm.save(os.path.join(OUT_ASSET_TEX, f"{name}_normal.jpg"), quality=84, optimize=True)
        rgh = Image.open(os.path.join(TREE_TEX, f"{name}_roughness.png")).convert("L").resize((256, 256), Image.Resampling.LANCZOS)
        rgh.save(os.path.join(OUT_ASSET_TEX, f"{name}_roughness.jpg"), quality=78, optimize=True)

    # Leaf sprig keeps crisp RGBA alpha at 512px (zero white halo already baked!)
    sp = Image.open(os.path.join(TREE_TEX, "leaf_sprig_albedo.png")).convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    sp.save(os.path.join(OUT_ASSET_TEX, "leaf_sprig_albedo.png"), optimize=True)
    sp_n = Image.open(os.path.join(TREE_TEX, "leaf_sprig_normal.png")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    sp_n.save(os.path.join(OUT_ASSET_TEX, "leaf_sprig_normal.jpg"), quality=82, optimize=True)
    print("Optimized oak tree PBR maps for mobile")


def make_companion_asset_textures():
    sz = 512
    # 1. Birch bark (silvery cream with horizontal dark lenticels)
    n1 = tileable_fbm(sz, octaves=5, seed=11, freq_x=6, freq_y=6)
    streaks = tileable_fbm(sz, octaves=4, seed=12, freq_x=4, freq_y=28)
    spots = tileable_fbm(sz, octaves=3, seed=13, freq_x=8, freq_y=20)
    dark_mask = np.clip((streaks - 0.62) * 8.0, 0.0, 1.0)
    knot_mask = np.clip((spots - 0.72) * 7.5, 0.0, 1.0)
    base = np.stack([0.86 + 0.09 * n1, 0.84 + 0.08 * n1, 0.78 + 0.07 * n1], axis=-1)
    dark = np.array([0.20, 0.17, 0.14], dtype=np.float32)
    m = np.clip(dark_mask + 0.85 * knot_mask, 0.0, 1.0)[..., None]
    birch = np.clip((base * (1 - m) + dark * m) * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(birch).save(os.path.join(OUT_ASSET_TEX, "birch_bark.jpg"), quality=84, optimize=True)

    # 2. Pine needles (deep blue-emerald stylized clusters)
    p1 = tileable_fbm(sz, octaves=5, seed=21, freq_x=10, freq_y=10)
    p2 = tileable_fbm(sz, octaves=4, seed=22, freq_x=22, freq_y=22)
    pf = 0.55 * p1 + 0.45 * p2
    pine_rgb = np.stack([
        0.10 + 0.18 * pf,
        0.26 + 0.28 * pf,
        0.15 + 0.14 * pf,
    ], axis=-1)
    Image.fromarray(np.clip(pine_rgb * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_ASSET_TEX, "pine_needles.jpg"), quality=84, optimize=True)

    # 3. Mossy granite rock
    r1 = tileable_fbm(sz, octaves=5, seed=31, freq_x=6, freq_y=6)
    r2 = tileable_fbm(sz, octaves=4, seed=32, freq_x=16, freq_y=16)
    rh = 0.65 * r1 + 0.35 * r2
    moss = np.clip((tileable_fbm(sz, octaves=4, seed=33, freq_x=5, freq_y=5) - 0.58) * 5.0, 0.0, 1.0)
    rock = np.stack([0.42 + 0.24 * rh, 0.43 + 0.22 * rh, 0.41 + 0.21 * rh], axis=-1)
    moss_c = np.array([0.27, 0.42, 0.19], dtype=np.float32)
    rock_m = rock * (1 - 0.72 * moss[..., None]) + moss_c * (0.72 * moss[..., None])
    Image.fromarray(np.clip(rock_m * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_ASSET_TEX, "rock_albedo.jpg"), quality=84, optimize=True)
    Image.fromarray(height_to_normal(rh, strength=5.5)).save(os.path.join(OUT_ASSET_TEX, "rock_normal.jpg"), quality=84, optimize=True)

    # 4. Heartwood rings (for tree stump top!)
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz - 0.5
    dist = np.sqrt(xx * xx + yy * yy) * 2.0
    warp = tileable_fbm(sz, octaves=4, seed=41, freq_x=4, freq_y=4) * 0.06
    rings = 0.5 + 0.5 * np.sin((dist + warp) * 72.0)
    cracks = np.clip((tileable_fbm(sz, octaves=4, seed=42, freq_x=10, freq_y=10) - 0.74) * 5.0, 0.0, 1.0)
    wood = np.stack([
        0.58 + 0.22 * rings - 0.25 * cracks,
        0.41 + 0.19 * rings - 0.20 * cracks,
        0.24 + 0.12 * rings - 0.14 * cracks,
    ], axis=-1)
    Image.fromarray(np.clip(wood * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_ASSET_TEX, "heartwood.jpg"), quality=84, optimize=True)

    # 5. Red Pixar mushroom cap with cream spots
    m_img = Image.new("RGB", (256, 256), (204, 46, 36))
    dr = ImageDraw.Draw(m_img)
    rng = np.random.default_rng(51)
    for _ in range(34):
        cx = int(rng.integers(12, 244))
        cy = int(rng.integers(16, 210))
        rad = int(rng.integers(7, 20))
        dr.ellipse((cx - rad, cy - rad * 0.85, cx + rad, cy + rad * 0.85), fill=(250, 242, 224))
    m_img = m_img.filter(ImageFilter.GaussianBlur(radius=0.8))
    m_img.save(os.path.join(OUT_ASSET_TEX, "mushroom_cap.jpg"), quality=85, optimize=True)

    print("Saved companion asset PBR textures")


def make_world_textures():
    sz = 512
    # 1. Seamless realistic multi-octave Water Normal Map (used twice in GLSL with different scroll!)
    w1 = tileable_fbm(sz, octaves=5, seed=71, freq_x=6, freq_y=6)
    w2 = tileable_fbm(sz, octaves=5, seed=72, freq_x=10, freq_y=12)
    wh = 0.55 * w1 + 0.45 * w2
    # Add gentle rolling wave swells
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    swells = 0.12 * np.sin((xx * 3.0 + yy * 2.0) * math.tau) + 0.08 * np.cos((xx * 2.0 - yy * 4.0) * math.tau)
    Image.fromarray(height_to_normal(wh + swells, strength=5.0)).save(os.path.join(OUT_WORLD_TEX, "water_normal.png"), optimize=True)

    # 2. Meadow grass detail texture (used as repeating micro-detail blended with biome vertex colors)
    g1 = tileable_fbm(sz, octaves=5, seed=81, freq_x=8, freq_y=8)
    g2 = tileable_fbm(sz, octaves=4, seed=82, freq_x=24, freq_y=24)
    gh = 0.5 * g1 + 0.5 * g2
    grass = np.stack([0.62 + 0.30 * gh, 0.72 + 0.24 * gh, 0.54 + 0.24 * gh], axis=-1)
    Image.fromarray(np.clip(grass * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_WORLD_TEX, "terrain_detail.jpg"), quality=82, optimize=True)

    # 3. Rock cliff detail + normal (for steep slopes in terrain shader!)
    rk = Image.open(os.path.join(OUT_ASSET_TEX, "rock_albedo.jpg")).convert("RGB")
    rk.save(os.path.join(OUT_WORLD_TEX, "rock_albedo.jpg"), quality=82, optimize=True)
    # 4. Waterfall foam streak texture (seamless vertically!)
    f1 = tileable_fbm(sz, octaves=5, seed=91, freq_x=14, freq_y=4)
    f2 = tileable_fbm(sz, octaves=4, seed=92, freq_x=28, freq_y=6)
    streaks = np.clip((0.58 * f1 + 0.42 * f2 - 0.34) * 2.2, 0.0, 1.0)
    Image.fromarray(np.clip(streaks * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_WORLD_TEX, "waterfall_foam.jpg"), quality=82, optimize=True)
    print("Saved world water/terrain/waterfall textures")


if __name__ == "__main__":
    make_icons()
    optimize_existing_tree_textures()
    make_companion_asset_textures()
    make_world_textures()
