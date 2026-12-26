import math
import os
import numpy as np
from PIL import Image, ImageDraw

TEX_DIR = "/home/antigravity/le_voyage_douta/assets_src/textures"
SCALED = os.path.join(TEX_DIR, "_v4_scaled")
os.makedirs(SCALED, exist_ok=True)


def pre_scale(name, max_size):
    src = os.path.join(TEX_DIR, name)
    if not os.path.exists(src):
        return
    dst = os.path.join(SCALED, f"{max_size}_{name}")
    im = Image.open(src)
    if im.width > max_size or im.height > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    if name.lower().endswith((".jpg", ".jpeg")):
        im.save(dst, "JPEG", quality=82, optimize=True)
    else:
        im.save(dst, optimize=True)
    print(f"Scaled {os.path.basename(dst)} ({os.path.getsize(dst)//1024} KB)")


def generate_fern_alpha_texture():
    out_alb = os.path.join(TEX_DIR, "fern_frond_rgba.png")
    out_nrm = os.path.join(TEX_DIR, "fern_frond_normal.jpg")
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.line([(S // 2, S - 10), (S // 2, 24)], fill=(54, 96, 36, 255), width=8)
    num_pairs = 15
    for i in range(num_pairs):
        t = i / (num_pairs - 1)
        y = int((S - 38) - t * (S - 96))
        span = int((1.0 - t * 0.80) * (0.44 * S) * (0.72 + 0.28 * math.sin(min(1.0, t * 2.2) * math.pi * 0.5)))
        hw = max(6, int((1.0 - t * 0.55) * 18))
        for side in (-1, 1):
            tx = S // 2 + side * span
            ty = y - int(span * 0.28)
            g = int(112 + (1.0 - t) * 28 + (i % 2) * 10)
            r = int(42 + t * 26)
            b = int(28 + (i % 2) * 6)
            poly = [
                (S // 2, y + hw // 2),
                (S // 2 + side * int(span * 0.48), y - int(span * 0.08) - hw // 2),
                (tx, ty),
                (S // 2 + side * int(span * 0.52), y - int(span * 0.04) + hw),
            ]
            draw.polygon(poly, fill=(r, g, b, 255))
            draw.line([(S // 2, y), (tx, ty)], fill=(r + 22, min(255, g + 26), b + 10, 255), width=2)
    img.save(out_alb, "PNG")

    arr = np.asarray(img, dtype=np.float32) / 255.0
    h = arr[..., 1] * arr[..., 3]
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 2.4
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 2.4
    nx, ny, nz = -gx, gy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nrgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    Image.fromarray(np.clip(nrgb * 255, 0, 255).astype(np.uint8)).save(out_nrm, "JPEG", quality=82)
    print("Generated fern_frond_rgba.png + fern_frond_normal.jpg")


def main():
    for name in ("cc0_cliff_albedo.jpg", "cc0_cliff_normal.jpg", "cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg"):
        pre_scale(name, 768)
    for name in (
        "cc0_cliff_roughness.jpg", "cc0_mossy_rock_roughness.jpg",
        "cc0_wood_planks_albedo.jpg", "cc0_wood_planks_normal.jpg", "cc0_wood_planks_roughness.jpg",
        "cc0_willow_bark_albedo.jpg", "cc0_willow_bark_normal.jpg", "cc0_willow_bark_roughness.jpg",
    ):
        pre_scale(name, 512)
    generate_fern_alpha_texture()


if __name__ == "__main__":
    main()
