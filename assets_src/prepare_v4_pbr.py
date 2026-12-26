import io
import json
import os
import urllib.request
import numpy as np
from PIL import Image

ASSET_TEX = "/home/antigravity/le_voyage_douta/assets_src/textures"
WORLD_TEX = "/home/antigravity/le_voyage_douta/public/textures"
os.makedirs(ASSET_TEX, exist_ok=True)
os.makedirs(WORLD_TEX, exist_ok=True)

HEADERS = {"User-Agent": "LeVoyageDOuta/4.0 (CC0 PBR upgrade)"}

# Attempt to grab authentic 1k Poly Haven CC0 Roughness/Diffuse/Normal maps where available.
PH_SETS = {
    "leafy_grass": ("cc0_grass", WORLD_TEX, 1024),
    "forest_ground_04": ("cc0_forest", WORLD_TEX, 1024),
    "river_small_rocks": ("cc0_pebbles", WORLD_TEX, 1024),
    "cliff_side": ("cc0_cliff", WORLD_TEX, 1024),
    "mossy_rock": ("cc0_mossy_rock", ASSET_TEX, 1024),
    "bark_willow": ("cc0_willow_bark", ASSET_TEX, 1024),
    "wood_planks_dirt": ("cc0_wood_planks", ASSET_TEX, 1024),
}


def try_fetch_polyhaven():
    fetched = set()
    for ph_id, (prefix, out_dir, size) in PH_SETS.items():
        try:
            req = urllib.request.Request(f"https://api.polyhaven.com/files/{ph_id}", headers=HEADERS)
            with urllib.request.urlopen(req, timeout=12) as r:
                info = json.loads(r.read().decode())
            for channel, suffix in [("Diffuse", "albedo"), ("nor_gl", "normal"), ("Rough", "roughness")]:
                if channel not in info or "1k" not in info[channel]:
                    continue
                img_info = info[channel]["1k"].get("jpg") or info[channel]["1k"].get("png")
                if not img_info:
                    continue
                ireq = urllib.request.Request(img_info["url"], headers=HEADERS)
                with urllib.request.urlopen(ireq, timeout=18) as ir:
                    raw = ir.read()
                img = Image.open(io.BytesIO(raw)).convert("RGB" if channel != "Rough" else "L")
                if img.width != size or img.height != size:
                    img = img.resize((size, size), Image.Resampling.LANCZOS)
                out_path = os.path.join(out_dir, f"{prefix}_{suffix}.jpg")
                img.save(out_path, "JPEG", quality=84 if channel == "Diffuse" else 80, optimize=True)
                fetched.add(f"{prefix}_{suffix}")
                print(f"[PolyHaven CC0] {prefix}_{suffix}.jpg ({os.path.getsize(out_path)//1024} KB)")
        except Exception as e:
            print(f"[Fallback] {ph_id}: {e}")
    return fetched


def tileable_fbm(res, octaves=5, seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((res, res), dtype=np.float32)
    amp = 0.5
    freq = 4
    norm = 0.0
    for _ in range(octaves):
        grid = rng.random((freq, freq), dtype=np.float32)
        # Tileable bilinear/bicubic upsample
        tile = Image.fromarray((grid * 255).astype(np.uint8), mode="L").resize((res, res), Image.Resampling.BICUBIC)
        acc += (np.asarray(tile, dtype=np.float32) / 255.0) * amp
        norm += amp
        amp *= 0.5
        freq = min(res, freq * 2)
    return np.clip(acc / norm, 0.0, 1.0)


def normal_from_height(h, strength=3.0):
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    nx = -gx
    ny = gy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv_len * 0.5 + 0.5), (ny * inv_len * 0.5 + 0.5), (nz * inv_len * 0.5 + 0.5)], axis=-1)
    return Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8), mode="RGB")


def ensure_roughness_from_albedo(albedo_path, out_path, r_min, r_max, seed, moss_boost=False, wet_bias=0.0):
    """Synthesizes rich variable PBR roughness map combining luminance cavities, moss matte zones & procedural wear."""
    img = Image.open(albedo_path).convert("RGB")
    res = img.size[0]
    arr = np.asarray(img, dtype=np.float32) / 255.0
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    fbm = tileable_fbm(res, octaves=5, seed=seed)
    # Dark crevices hold dust/moss -> rougher; worn exposed ridges -> slightly smoother specular catch
    rough = r_max - lum * (r_max - r_min) * 0.65 + (fbm - 0.5) * 0.26
    if moss_boost:
        greenness = np.clip((arr[..., 1] - np.maximum(arr[..., 0], arr[..., 2]) * 0.92) * 3.5, 0.0, 1.0)
        rough = rough * (1.0 - greenness * 0.55) + 0.93 * (greenness * 0.55)
    if wet_bias > 0.0:
        damp = np.clip((fbm - 0.52) * 3.0, 0.0, 1.0) * wet_bias
        rough = rough * (1.0 - damp) + 0.24 * damp
    rough = np.clip(rough, 0.14, 0.98)
    Image.fromarray((rough * 255.0).astype(np.uint8), mode="L").save(out_path, "JPEG", quality=82, optimize=True)
    print(f"[Baked Roughness] {os.path.basename(out_path)} ({os.path.getsize(out_path)//1024} KB)")


def generate_weathered_iron_pbr(res=512):
    """Creates weathered forged iron with brushed metal micro-scratches & subtle rust oxidation."""
    f1 = tileable_fbm(res, octaves=5, seed=701)
    f2 = tileable_fbm(res, octaves=4, seed=702)
    rust_mask = np.clip((f1 - 0.56) * 3.4, 0.0, 1.0)
    base_iron = np.array([0.22, 0.24, 0.26], dtype=np.float32)
    rust_col = np.array([0.46, 0.22, 0.11], dtype=np.float32)
    alb = base_iron * (0.8 + 0.4 * f2[..., None]) * (1.0 - rust_mask[..., None]) + rust_col * rust_mask[..., None]
    rough = np.clip(0.32 + f2 * 0.18 + rust_mask * 0.48, 0.20, 0.94)
    metal = np.clip(0.90 * (1.0 - rust_mask * 0.85), 0.05, 0.96)
    Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(os.path.join(ASSET_TEX, "iron_rust_albedo.jpg"), "JPEG", quality=84)
    Image.fromarray((rough * 255).astype(np.uint8), mode="L").save(os.path.join(ASSET_TEX, "iron_rust_roughness.jpg"), "JPEG", quality=82)
    Image.fromarray((metal * 255).astype(np.uint8), mode="L").save(os.path.join(ASSET_TEX, "iron_rust_metallic.jpg"), "JPEG", quality=82)
    normal_from_height(f1 * 0.65 + f2 * 0.35, strength=3.2).save(os.path.join(ASSET_TEX, "iron_rust_normal.jpg"), "JPEG", quality=82)
    print("[Baked PBR] iron_rust_* (albedo, normal, roughness, metallic)")


def generate_stucco_pbr(res=512):
    """Creates warm tactile lime-plaster stucco PBR for the Valley Villa with dust/weathering variation."""
    f1 = tileable_fbm(res, octaves=5, seed=801)
    f2 = tileable_fbm(res, octaves=4, seed=802)
    base = np.array([0.93, 0.85, 0.72], dtype=np.float32)
    dust = np.array([0.74, 0.66, 0.54], dtype=np.float32)
    m = np.clip((f1 - 0.35) * 0.8, 0.0, 1.0)
    alb = base * (1.0 - m[..., None] * 0.35) + dust * (m[..., None] * 0.35)
    alb *= (0.94 + 0.12 * f2[..., None])
    rough = np.clip(0.76 + f1 * 0.18, 0.65, 0.96)
    Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(os.path.join(ASSET_TEX, "stucco_albedo.jpg"), "JPEG", quality=84)
    Image.fromarray((rough * 255).astype(np.uint8), mode="L").save(os.path.join(ASSET_TEX, "stucco_roughness.jpg"), "JPEG", quality=82)
    normal_from_height(f1 * 0.45 + f2 * 0.55, strength=2.6).save(os.path.join(ASSET_TEX, "stucco_normal.jpg"), "JPEG", quality=82)
    print("[Baked PBR] stucco_* (albedo, normal, roughness)")


def generate_terracotta_roof_pbr(res=512):
    """Creates realistic overlapping roof shingle / terracotta tile PBR maps with subtle moss & soot variation."""
    y, x = np.mgrid[0:res, 0:res].astype(np.float32) / res
    rows = 8.0
    cols = 10.0
    ry = (y * rows) % 1.0
    row_idx = np.floor(y * rows)
    rx = ((x * cols) + (row_idx % 2) * 0.5) % 1.0
    tile_h = (1.0 - ry * 0.42) * np.clip(np.sin(rx * np.pi) * 1.4, 0.35, 1.0)
    edge = np.clip((0.08 - np.minimum(rx, 1.0 - rx)) * 12.0, 0.0, 1.0)
    f = tileable_fbm(res, octaves=5, seed=901)
    tile_h = np.clip(tile_h - edge * 0.45 + f * 0.16, 0.0, 1.0)

    moss = np.clip((f - 0.62) * 3.0 * (1.0 - tile_h * 0.6), 0.0, 1.0)
    clay = np.array([0.64, 0.25, 0.14], dtype=np.float32)
    dark = np.array([0.36, 0.14, 0.09], dtype=np.float32)
    moss_c = np.array([0.24, 0.36, 0.16], dtype=np.float32)
    alb = dark * (1.0 - tile_h[..., None]) + clay * tile_h[..., None]
    alb = alb * (0.85 + 0.3 * f[..., None])
    alb = alb * (1.0 - moss[..., None] * 0.72) + moss_c * (moss[..., None] * 0.72)
    rough = np.clip(0.62 + (1.0 - tile_h) * 0.22 + moss * 0.20, 0.50, 0.96)

    Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(os.path.join(ASSET_TEX, "terracotta_albedo.jpg"), "JPEG", quality=84)
    Image.fromarray((rough * 255).astype(np.uint8), mode="L").save(os.path.join(ASSET_TEX, "terracotta_roughness.jpg"), "JPEG", quality=82)
    normal_from_height(tile_h, strength=5.0).save(os.path.join(ASSET_TEX, "terracotta_normal.jpg"), "JPEG", quality=82)
    print("[Baked PBR] terracotta_* (albedo, normal, roughness)")


def main():
    fetched = try_fetch_polyhaven()

    # Copy shared cliff maps into ASSET_TEX so Blender & Three.js stay 100% synced
    for ch in ("albedo", "normal", "roughness"):
        src = os.path.join(WORLD_TEX, f"cc0_cliff_{ch}.jpg")
        dst = os.path.join(ASSET_TEX, f"cc0_cliff_{ch}.jpg")
        if os.path.exists(src):
            Image.open(src).save(dst, "JPEG", quality=82, optimize=True)

    # Guarantee every key material has a rich variable roughness map (whether from Poly Haven or baked procedurally)
    fallback_specs = [
        ("cc0_grass", WORLD_TEX, 0.72, 0.96, 11, True, 0.0),
        ("cc0_forest", WORLD_TEX, 0.68, 0.96, 22, True, 0.18),
        ("cc0_pebbles", WORLD_TEX, 0.24, 0.78, 33, False, 0.45),
        ("cc0_cliff", WORLD_TEX, 0.55, 0.92, 44, True, 0.12),
        ("cc0_mossy_rock", ASSET_TEX, 0.52, 0.92, 55, True, 0.22),
        ("cc0_willow_bark", ASSET_TEX, 0.68, 0.94, 66, True, 0.0),
        ("cc0_wood_planks", ASSET_TEX, 0.54, 0.90, 77, False, 0.14),
    ]
    for prefix, folder, rmin, rmax, seed, moss, wet in fallback_specs:
        rpath = os.path.join(folder, f"{prefix}_roughness.jpg")
        apath = os.path.join(folder, f"{prefix}_albedo.jpg")
        if f"{prefix}_roughness" not in fetched or not os.path.exists(rpath):
            ensure_roughness_from_albedo(apath, rpath, rmin, rmax, seed, moss_boost=moss, wet_bias=wet)
        if prefix == "cc0_cliff" and os.path.exists(rpath):
            Image.open(rpath).save(os.path.join(ASSET_TEX, "cc0_cliff_roughness.jpg"), "JPEG", quality=82, optimize=True)
        # Keep Blender rock_albedo/normal/roughness synced with mossy_rock
        if prefix == "cc0_mossy_rock":
            for ch in ("albedo", "normal", "roughness"):
                src = os.path.join(ASSET_TEX, f"cc0_mossy_rock_{ch}.jpg")
                if os.path.exists(src):
                    Image.open(src).save(os.path.join(ASSET_TEX, f"rock_{ch}.jpg"), "JPEG", quality=82, optimize=True)

    # Generate missing PBR normal map for forest ground if not fetched
    forest_n = os.path.join(WORLD_TEX, "cc0_forest_normal.jpg")
    if not os.path.exists(forest_n):
        f_arr = np.asarray(Image.open(os.path.join(WORLD_TEX, "cc0_forest_albedo.jpg")).convert("L"), dtype=np.float32) / 255.0
        normal_from_height(f_arr, strength=3.4).save(forest_n, "JPEG", quality=80, optimize=True)

    # Generate dedicated architectural & metal PBR maps (weathered iron, lime stucco, terracotta roof tiles!)
    generate_weathered_iron_pbr(512)
    generate_stucco_pbr(512)
    generate_terracotta_roof_pbr(512)
    print("=== V4 PBR MAPS READY ===")


if __name__ == "__main__":
    main()
