import io
import json
import os
import urllib.request
from PIL import Image

OUT_ASSET_TEX = "/home/antigravity/le_voyage_douta/assets_src/textures"
OUT_WORLD_TEX = "/home/antigravity/le_voyage_douta/public/textures"
os.makedirs(OUT_ASSET_TEX, exist_ok=True)
os.makedirs(OUT_WORLD_TEX, exist_ok=True)

HEADERS = {"User-Agent": "LeVoyageDOuta/2.0 (CC0 asset fetch)"}

# Selected Poly Haven CC0 PBR sets -> optimized 512px mobile JPEG
SETS = {
    "leafy_grass": (["diffuse", "normal"], 512, OUT_WORLD_TEX, "cc0_grass"),
    "forest_ground_04": (["diffuse"], 512, OUT_WORLD_TEX, "cc0_forest"),
    "river_small_rocks": (["diffuse", "normal"], 512, OUT_WORLD_TEX, "cc0_pebbles"),
    "mossy_rock": (["diffuse", "normal"], 512, OUT_ASSET_TEX, "cc0_mossy_rock"),
    "cliff_side": (["diffuse", "normal"], 512, OUT_WORLD_TEX, "cc0_cliff"),
    "bark_willow": (["diffuse", "normal"], 512, OUT_ASSET_TEX, "cc0_willow_bark"),
    "wood_planks_dirt": (["diffuse", "normal"], 512, OUT_ASSET_TEX, "cc0_wood_planks"),
}


def fetch_json(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())


def download_and_resize(url, out_path, size, quality=80):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    if img.width != size or img.height != size:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
    img.save(out_path, "JPEG", quality=quality, optimize=True)
    return os.path.getsize(out_path)


def main():
    for tid, (channels, size, out_dir, prefix) in SETS.items():
        info = fetch_json(f"https://api.polyhaven.com/files/{tid}")
        if "diffuse" in channels:
            url = info["Diffuse"]["1k"]["jpg"]["url"]
            sz = download_and_resize(url, os.path.join(out_dir, f"{prefix}_albedo.jpg"), size, quality=80)
            print(f"Downloaded {prefix}_albedo.jpg ({sz // 1024} KB)")
        if "normal" in channels:
            url = info["nor_gl"]["1k"]["jpg"]["url"]
            sz = download_and_resize(url, os.path.join(out_dir, f"{prefix}_normal.jpg"), size, quality=80)
            print(f"Downloaded {prefix}_normal.jpg ({sz // 1024} KB)")
    # Copy mossy_rock & cliff for Blender reuse
    for k in ("cc0_mossy_rock_albedo.jpg", "cc0_mossy_rock_normal.jpg"):
        src = os.path.join(OUT_ASSET_TEX, k)
        if os.path.exists(src):
            Image.open(src).save(os.path.join(OUT_ASSET_TEX, k.replace("cc0_mossy_rock", "rock")), "JPEG", quality=82, optimize=True)
    Image.open(os.path.join(OUT_WORLD_TEX, "cc0_cliff_albedo.jpg")).save(os.path.join(OUT_ASSET_TEX, "cc0_cliff_albedo.jpg"), "JPEG", quality=82, optimize=True)
    Image.open(os.path.join(OUT_WORLD_TEX, "cc0_cliff_normal.jpg")).save(os.path.join(OUT_ASSET_TEX, "cc0_cliff_normal.jpg"), "JPEG", quality=82, optimize=True)
    print("ALL CC0 POLY HAVEN PBR TEXTURES READY!")


if __name__ == "__main__":
    main()
