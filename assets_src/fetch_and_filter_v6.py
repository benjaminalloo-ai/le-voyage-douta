import io
import json
import os
import urllib.request
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw

REPO = "/home/antigravity/le_voyage_douta"
ART = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c9cd217e-f065-439a-880c-732c5e100e2b"
TEX_SRC = os.path.join(REPO, "assets_src", "textures_v6")
TEX_PUB = os.path.join(REPO, "public", "textures")
ICONS_PUB = os.path.join(REPO, "public", "icons")
os.makedirs(TEX_SRC, exist_ok=True)
os.makedirs(TEX_PUB, exist_ok=True)
os.makedirs(ICONS_PUB, exist_ok=True)

HEADERS = {"User-Agent": "LeVoyageDOuta/6.0 (CC0 jungle PBR fetch)"}

POLY_SETS = {
    "bark_brown_02": ("bark_jungle", TEX_SRC, 1024),
    "brown_mud_leaves_01": ("cc0_dirt_trail", TEX_PUB, 1024),
    "oak_wood_planks": ("bridge_plank", TEX_SRC, 1024),
    "mossy_sandstone": ("mossy_stone", TEX_SRC, 1024),
}


def fetch_json(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode())


def download_img(url, size=1024):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=35) as r:
        raw = r.read()
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    return im


def height_to_normal(gray_arr, strength=2.6):
    # Sobel wrapped gradient for seamless tangent-space normal map (OpenGL +Y up)
    g = gray_arr.astype(np.float32) / 255.0
    dx = (
        np.roll(g, -1, axis=1) - np.roll(g, 1, axis=1)
        + 0.5 * (np.roll(np.roll(g, -1, axis=1), -1, axis=0) - np.roll(np.roll(g, 1, axis=1), -1, axis=0))
        + 0.5 * (np.roll(np.roll(g, -1, axis=1), 1, axis=0) - np.roll(np.roll(g, 1, axis=1), 1, axis=0))
    ) * strength
    dy = (
        np.roll(g, -1, axis=0) - np.roll(g, 1, axis=0)
        + 0.5 * (np.roll(np.roll(g, -1, axis=1), -1, axis=0) - np.roll(np.roll(g, -1, axis=1), 1, axis=0))
        + 0.5 * (np.roll(np.roll(g, 1, axis=1), -1, axis=0) - np.roll(np.roll(g, 1, axis=1), 1, axis=0))
    ) * strength
    nz = np.ones_like(g)
    nx = -dx
    ny = dy  # OpenGL +Y up
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    n_rgb = np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1)
    return Image.fromarray(np.clip(n_rgb * 255.0, 0, 255).astype(np.uint8), "RGB")


def filter_warm_jungle(img, warm=(1.06, 1.02, 0.90), sat=1.16, sharp=1.25):
    im = ImageEnhance.Color(img).enhance(sat)
    im = ImageEnhance.Contrast(im).enhance(1.08)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=int((sharp - 1.0) * 140), threshold=3))
    arr = np.asarray(im, dtype=np.float32) * np.array(warm, dtype=np.float32)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def extract_alpha_from_black(src_path, out_path, size=1024, low=12, high=42, gamma=0.92, bleed_fix=True):
    im = Image.open(src_path).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    lum = np.max(arr, axis=-1)
    # Soft matte ramp eliminating black fringes cleanly!
    a = np.clip((lum - low) / max(1.0, high - low), 0.0, 1.0) ** gamma
    if bleed_fix:
        # Un-premultiply dark edge pixels toward local color so alpha-clip leaves zero black outline
        denom = np.maximum(a[..., None], 0.18)
        rgb = np.clip(arr / denom, 0.0, 255.0)
        # Keep interior color faithful
        rgb = np.where(a[..., None] > 0.65, arr, rgb)
    else:
        rgb = arr
    rgba = np.dstack([rgb.astype(np.uint8), np.clip(a * 255.0, 0, 255).astype(np.uint8)])
    out = Image.fromarray(rgba, "RGBA")
    out.save(out_path, "PNG", optimize=True)
    return out_path


def download_poly_haven():
    for tid, (prefix, out_dir, sz) in POLY_SETS.items():
        try:
            info = fetch_json(f"https://api.polyhaven.com/files/{tid}")
            diff_url = info["Diffuse"]["1k"]["jpg"]["url"]
            diff = download_img(diff_url, sz)
            if prefix == "cc0_dirt_trail":
                # Grade forest dirt trail warmer golden-ochre to match reference sunlit path!
                diff = filter_warm_jungle(diff, warm=(1.22, 1.06, 0.78), sat=1.24, sharp=1.3)
            elif prefix == "bark_jungle":
                # Warm golden bark with subtle mossy tinting in darker crevices
                arr = np.asarray(filter_warm_jungle(diff, warm=(1.12, 1.02, 0.84), sat=1.18, sharp=1.35), dtype=np.float32)
                lum = arr.mean(axis=-1) / 255.0
                moss = np.clip((0.36 - lum) / 0.25, 0.0, 1.0)[..., None] * 0.42
                moss_col = np.array([62.0, 118.0, 38.0], dtype=np.float32)
                diff = Image.fromarray(np.clip(arr * (1.0 - moss) + moss_col * moss, 0, 255).astype(np.uint8), "RGB")
            else:
                diff = filter_warm_jungle(diff, warm=(1.06, 1.04, 0.92), sat=1.15, sharp=1.25)

            diff.save(os.path.join(out_dir, f"{prefix}_albedo.jpg"), "JPEG", quality=86, optimize=True)

            if "nor_gl" in info:
                nor = download_img(info["nor_gl"]["1k"]["jpg"]["url"], sz)
                nor.save(os.path.join(out_dir, f"{prefix}_normal.jpg"), "JPEG", quality=84, optimize=True)
            else:
                gray = np.asarray(diff.convert("L"))
                height_to_normal(gray, 2.4).save(os.path.join(out_dir, f"{prefix}_normal.jpg"), "JPEG", quality=84, optimize=True)

            if "Rough" in info:
                rgh = download_img(info["Rough"]["1k"]["jpg"]["url"], sz).convert("L")
                # Keep matte organic materials free of plastic glare
                r_arr = np.clip(np.asarray(rgh, dtype=np.float32) * 0.82 + 42.0, 115.0, 245.0).astype(np.uint8)
                Image.fromarray(r_arr, "L").save(os.path.join(out_dir, f"{prefix}_roughness.jpg"), "JPEG", quality=82, optimize=True)
            print(f"[Poly Haven] {prefix} ready -> {out_dir}")
        except Exception as e:
            print(f"[WARN] Failed {tid}: {e}")


def process_generated():
    # 1. Palm frond alpha card
    palm = os.path.join(ART, "palm_frond_v6_1798336725990.jpg")
    extract_alpha_from_black(palm, os.path.join(TEX_SRC, "palm_frond_rgba.png"), 512, low=10, high=34)
    print("[GEN] palm_frond_rgba.png ready")

    # 2. Hanging jungle vines alpha curtain
    vines = os.path.join(ART, "jungle_vines_v6_1798336726899.jpg")
    extract_alpha_from_black(vines, os.path.join(TEX_SRC, "jungle_vines_rgba.png"), 512, low=10, high=34)
    print("[GEN] jungle_vines_rgba.png ready")

    # 3. Layered jungle canopy leaf cluster alpha card
    canopy = os.path.join(ART, "jungle_canopy_v6_1798336767072.jpg")
    extract_alpha_from_black(canopy, os.path.join(TEX_SRC, "jungle_canopy_rgba.png"), 512, low=10, high=36)
    print("[GEN] jungle_canopy_rgba.png ready")

    # 4. Seamless carved ancient mossy temple relief PBR set (albedo + Sobel normal + roughness!)
    temple_src = os.path.join(ART, "temple_relief_v6_1798336725750.jpg")
    t_img = Image.open(temple_src).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    t_img = filter_warm_jungle(t_img, warm=(1.04, 1.04, 0.94), sat=1.18, sharp=1.35)
    t_img.save(os.path.join(TEX_SRC, "temple_relief_albedo.jpg"), "JPEG", quality=88, optimize=True)
    t_gray = np.asarray(t_img.convert("L").filter(ImageFilter.GaussianBlur(radius=0.6)))
    height_to_normal(t_gray, strength=3.4).save(os.path.join(TEX_SRC, "temple_relief_normal.jpg"), "JPEG", quality=86, optimize=True)
    # Moss crevices rougher, carved dry stone slightly smoother so raking sunlight pops reliefs!
    t_arr = np.asarray(t_img, dtype=np.float32)
    green_mask = np.clip((t_arr[..., 1] - t_arr[..., 2]) / 40.0, 0.0, 1.0)
    t_rough = np.clip(175.0 + green_mask * 65.0 + (128.0 - t_gray) * 0.25, 130.0, 248.0).astype(np.uint8)
    Image.fromarray(t_rough, "L").save(os.path.join(TEX_SRC, "temple_relief_roughness.jpg"), "JPEG", quality=84, optimize=True)
    print("[GEN] temple_relief PBR set ready")

    # 5. Outa layered hand-painted fur texture (opaque wrap + alpha skirt tuft card + normal!)
    fur_src = os.path.join(ART, "outa_fur_tuft_v6_1798336765476.jpg")
    fur_im = Image.open(fur_src).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    fur_im = ImageEnhance.Color(fur_im).enhance(1.16)
    fur_im = ImageEnhance.Contrast(fur_im).enhance(1.10)
    fur_im = fur_im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=85, threshold=2))
    # Save alpha-cutout fur skirt card directly from black bottom edge
    extract_alpha_from_black(fur_src, os.path.join(TEX_SRC, "outa_fur_card_rgba.png"), 512, low=12, high=38, bleed_fix=True)
    # Save opaque tiled upper region (top 72%) for seamless fur body shell!
    f_crop = fur_im.crop((0, 0, 512, 368)).resize((512, 512), Image.Resampling.LANCZOS)
    f_crop.save(os.path.join(TEX_SRC, "outa_fur_body_albedo.jpg"), "JPEG", quality=90, optimize=True)
    f_gray = np.asarray(f_crop.convert("L"))
    height_to_normal(f_gray, strength=3.0).save(os.path.join(TEX_SRC, "outa_fur_body_normal.jpg"), "JPEG", quality=86, optimize=True)
    print("[GEN] outa_fur body + card + normal ready")

    # 6. Outa HUD Portrait circular transparent PNG
    port_src = os.path.join(ART, "outa_portrait_v6_1798336781719.jpg")
    p_im = Image.open(port_src).convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
    # Clean crisp circular alpha mask matching the outer rim of the wooden wreath!
    mask = Image.new("L", (256, 256), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse((10, 10, 246, 246), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.2))
    p_im.putalpha(mask)
    p_im.save(os.path.join(ICONS_PUB, "outa_portrait.png"), "PNG", optimize=True)
    print("[GEN] public/icons/outa_portrait.png ready")

    # 7. Antique parchment compass UI frame -> punch pure white interior circle AND outer background transparent!
    comp_src = os.path.join(ART, "compass_parchment_v6_1798336771066.png")
    c_im = Image.open(comp_src).convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    c_arr = np.asarray(c_im, dtype=np.float32)
    yy, xx = np.mgrid[0:512, 0:512]
    dist_center = np.hypot(xx - 256.0, yy - 256.0)
    lum_c = c_arr[..., :3].mean(axis=-1)
    # Transparent center window inside inner compass dial radius (~174px)
    inner_alpha = np.clip((dist_center - 170.0) / 6.0, 0.0, 1.0)
    # Also knock out pure white corner margin outside square frame
    outer_white = (lum_c > 246) & ((xx < 30) | (xx > 482) | (yy < 30) | (yy > 482))
    a = np.where(outer_white, 0.0, c_arr[..., 3] / 255.0)
    # Keep subtle dark crosshair lines faint over map center while clearing pure white inside!
    keep_cross = (dist_center <= 170.0) & (lum_c < 220.0)
    a = np.where(dist_center <= 170.0, np.where(keep_cross, 0.25, 0.0), a)
    a = np.minimum(a, np.where(dist_center > 170.0, 1.0, a))
    # Soft inner bezel feathering
    ring_blend = (dist_center > 168.0) & (dist_center < 176.0)
    a = np.where(ring_blend, np.maximum(a, inner_alpha), a)
    c_arr[..., 3] = np.clip(a * 255.0, 0.0, 255.0)
    Image.fromarray(c_arr.astype(np.uint8), "RGBA").save(os.path.join(ICONS_PUB, "compass_frame.png"), "PNG", optimize=True)
    print("[GEN] public/icons/compass_frame.png ready")


if __name__ == "__main__":
    download_poly_haven()
    process_generated()
    print("=== V6 TEXTURES, NORMAL MAPS, ALPHA CARDS & UI FRAMES READY ===")
