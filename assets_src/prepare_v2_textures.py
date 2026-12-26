import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"
OUT_ASSET = "/home/antigravity/le_voyage_douta/assets_src/textures"
OUT_WORLD = "/home/antigravity/le_voyage_douta/public/textures"


def dilate_rgb(rgb_u8, mask, iters=20):
    rgb = rgb_u8.astype(np.float32)
    m = mask > 160
    for _ in range(iters):
        if np.all(m):
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]:
            ms = np.roll(np.roll(m, dy, 0), dx, 1)
            rs = np.roll(np.roll(rgb, dy, 0), dx, 1)
            if dy > 0: ms[:dy, :] = False
            elif dy < 0: ms[dy:, :] = False
            if dx > 0: ms[:, :dx] = False
            elif dx < 0: ms[:, dx:] = False
            acc += rs * ms[..., None]
            cnt += ms.astype(np.float32)
        fill = (~m) & (cnt > 0)
        if not np.any(fill):
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        m[fill] = True
    return np.clip(rgb, 0, 255).astype(np.uint8)


def height_to_normal(h, strength=4.5):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(h)
    n = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    return np.clip(np.stack([(nx / n) * 0.5 + 0.5, (ny / n) * 0.5 + 0.5, (nz / n) * 0.5 + 0.5], -1) * 255.0, 0, 255).astype(np.uint8)


def make_maple():
    src = Image.open(os.path.join(ART, "maple_foliage_tile_1798296794021.jpg")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    arr = np.array(src, dtype=np.float32)
    # Soft seamless border wrap
    for axis in (0, 1):
        n = arr.shape[axis]
        sh = np.roll(arr, n // 2, axis=axis)
        m = int(n * 0.08)
        t = np.zeros(n, dtype=np.float32)
        for i in range(m):
            v = 0.5 * (1 + math.cos(math.pi * i / m))
            t[i] = t[n - 1 - i] = v
        sp = [1, 1, 1]
        sp[axis] = n
        arr = arr * (1 - t.reshape(sp)) + sh * t.reshape(sp)
    arr_u8 = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(arr_u8).save(os.path.join(OUT_ASSET, "maple_foliage.jpg"), quality=84, optimize=True)
    lum = (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]) / 255.0
    Image.fromarray(height_to_normal(lum, 4.2)).save(os.path.join(OUT_ASSET, "maple_normal.jpg"), quality=82, optimize=True)
    print("Saved maple_foliage.jpg & normal")


def make_willow():
    src = Image.open(os.path.join(ART, "willow_frond_alpha_1798296854664.jpg")).convert("RGB").resize((512, 768), Image.Resampling.LANCZOS)
    arr = np.array(src, dtype=np.float32)
    min_c = arr.min(axis=-1)
    sat = arr.max(axis=-1) - min_c
    white_score = (min_c - 196.0) / 34.0 - (sat / 36.0)
    alpha = np.clip(1.0 - np.clip(white_score, 0.0, 1.0), 0.0, 1.0)
    alpha = np.clip((alpha - 0.30) / 0.58, 0.0, 1.0)
    a_u8 = (alpha * 255).astype(np.uint8)
    a_eroded = np.array(Image.fromarray(a_u8).filter(ImageFilter.MinFilter(3)))
    a_final = np.array(Image.fromarray(a_eroded).filter(ImageFilter.GaussianBlur(radius=0.45)))
    a_final = np.where(a_final < 28, 0, a_final).astype(np.uint8)
    rgb_clean = dilate_rgb(arr.astype(np.uint8), a_eroded, iters=22)
    rgba = Image.fromarray(np.dstack([rgb_clean, a_final]), mode="RGBA")
    rgba.save(os.path.join(OUT_ASSET, "willow_curtain.png"), optimize=True)
    print("Saved willow_curtain.png, opaque:", float((a_final > 128).mean()))


def make_grass_tuft_texture():
    """Soft painterly Pixar meadow grass blade texture with root-to-tip sunlit gradient."""
    w, h = 256, 256
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    rng = np.random.default_rng(77)
    for b in range(9):
        bx = int(w * (0.12 + 0.76 * (b / 8.0)) + rng.integers(-10, 10))
        lean = int(rng.integers(-34, 34))
        bw = int(rng.integers(14, 24))
        top_y = int(rng.integers(16, 86))
        shade = float(rng.uniform(0.82, 1.15))
        steps = 16
        for s in range(steps):
            t0 = s / steps
            t1 = (s + 1) / steps
            y0 = int(h - (h - top_y) * t0)
            y1 = int(h - (h - top_y) * t1)
            cx0 = bx + int(lean * (t0 ** 1.6))
            cx1 = bx + int(lean * (t1 ** 1.6))
            hw0 = max(1, int(bw * 0.5 * (1 - t0 * 0.92)))
            hw1 = max(1, int(bw * 0.5 * (1 - t1 * 0.96)))
            r = int(np.clip((48 + 102 * t0) * shade, 0, 255))
            g = int(np.clip((98 + 114 * t0) * shade, 0, 255))
            bl = int(np.clip((26 + 44 * t0) * shade, 0, 255))
            dr.polygon([(cx0 - hw0, y0), (cx0 + hw0, y0), (cx1 + hw1, y1), (cx1 - hw1, y1)], fill=(r, g, bl, 255))
    arr = np.array(img)
    # Slight RGB bleed for crisp mipmaps
    rgb_c = dilate_rgb(arr[..., :3], arr[..., 3], iters=12)
    out = Image.fromarray(np.dstack([rgb_c, arr[..., 3]]), mode="RGBA")
    out.save(os.path.join(OUT_ASSET, "grass_tuft.png"), optimize=True)
    print("Saved grass_tuft.png")


def make_water_caustics():
    """Seamless tileable animated Voronoi caustic network (256px)."""
    sz = 256
    rng = np.random.default_rng(123)
    pts = rng.random((28, 2)).astype(np.float32)
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    d1 = np.full((sz, sz), 10.0, dtype=np.float32)
    d2 = np.full((sz, sz), 10.0, dtype=np.float32)
    for px, py in pts:
        dx = np.abs(xx - px)
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(yy - py)
        dy = np.minimum(dy, 1.0 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        swap = d < d1
        d2 = np.where(swap, d1, np.minimum(d2, d))
        d1 = np.where(swap, d, d1)
    edge = np.clip(1.0 - (d2 - d1) * 16.0, 0.0, 1.0) ** 2.2
    Image.fromarray(np.clip(edge * 255.0, 0, 255).astype(np.uint8)).save(os.path.join(OUT_WORLD, "water_caustics.jpg"), quality=82, optimize=True)
    print("Saved water_caustics.jpg")


def make_water_normal_v2():
    sz = 512
    rng = np.random.default_rng(321)
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    h = np.zeros((sz, sz), dtype=np.float32)
    # Periodic multi-wave Gerstner-like harmonic spectrum for organic river & lake ripples!
    for _ in range(34):
        fx = int(rng.integers(-14, 15))
        fy = int(rng.integers(-14, 15))
        if fx == 0 and fy == 0:
            continue
        freq = math.hypot(fx, fy)
        amp = 1.0 / (freq ** 1.35)
        phase = float(rng.uniform(0, math.tau))
        h += np.sin((xx * fx + yy * fy) * math.tau + phase) * amp
    h = (h - h.min()) / (h.max() - h.min() + 1e-6)
    Image.fromarray(height_to_normal(h, 6.2)).save(os.path.join(OUT_WORLD, "water_normal.png"), optimize=True)
    print("Saved upgraded water_normal.png")


if __name__ == "__main__":
    make_maple()
    make_willow()
    make_grass_tuft_texture()
    make_water_caustics()
    make_water_normal_v2()
