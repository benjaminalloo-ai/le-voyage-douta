"""
Downloads 16 high-quality CC0 1K glTF nature models from Poly Haven's public API
into assets_src/polyhaven_models/<asset_id>/ for Blender decimation & WebGL optimization.
License: CC0 1.0 Universal (Public Domain) — https://polyhaven.com/
"""
import json
import os
import urllib.request

REPO = "/home/antigravity/le_voyage_douta"
OUT_ROOT = os.path.join(REPO, "assets_src", "polyhaven_models")
UA = "LeVoyageDOuta-AssetFetcher/1.0 (CC0 game nature pack)"

ASSETS = [
    # Tropical & woodland plants / groundcover
    ("anthurium_botany_01", "ph_anthurium"),
    ("calathea_orbifolia_01", "ph_calathea"),
    ("fern_02", "ph_fern"),
    ("shrub_sorrel_01", "ph_sorrel_shrub"),
    ("shrub_03", "ph_wild_shrub"),
    ("weed_plant_02", "ph_ground_weed"),
    ("moss_01", "ph_moss_patch"),
    # Wildflowers
    ("flower_empodium", "ph_flower_yellow"),
    ("flower_gazania", "ph_flower_orange"),
    ("dandelion_01", "ph_dandelion"),
    # Deadwood, stumps & gnarled trunks
    ("tree_stump_01", "ph_moss_stump"),
    ("dry_branches_medium_01", "ph_dry_branches"),
    ("dead_quiver_trunk", "ph_dead_trunk"),
    # Photogrammetric rocks & cliff faces
    ("rock_09", "ph_boulder_mossy"),
    ("rock_07", "ph_rock_layered"),
    ("rock_face_01", "ph_cliff_face"),
]


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read()


def download_asset(ph_id: str, local_name: str):
    dest_dir = os.path.join(OUT_ROOT, ph_id)
    os.makedirs(dest_dir, exist_ok=True)
    meta_url = f"https://api.polyhaven.com/files/{ph_id}"
    data = json.loads(fetch_bytes(meta_url))
    g_info = data.get("gltf", {}).get("1k", {}).get("gltf")
    if not g_info:
        print(f"[SKIP] {ph_id}: no 1k gltf")
        return False

    main_url = g_info["url"]
    main_fname = os.path.basename(main_url)
    main_path = os.path.join(dest_dir, main_fname)
    if not os.path.exists(main_path):
        with open(main_path, "wb") as f:
            f.write(fetch_bytes(main_url))

    total_kb = os.path.getsize(main_path) // 1024
    for rel_path, info in g_info.get("include", {}).items():
        inc_path = os.path.join(dest_dir, rel_path)
        os.makedirs(os.path.dirname(inc_path), exist_ok=True)
        if not os.path.exists(inc_path):
            with open(inc_path, "wb") as f:
                f.write(fetch_bytes(info["url"]))
        total_kb += os.path.getsize(inc_path) // 1024

    print(f"[OK] {ph_id:24s} -> {local_name:18s} | {total_kb:5d} KB | {main_fname}")
    return True


def main():
    os.makedirs(OUT_ROOT, exist_ok=True)
    ok = 0
    for ph_id, local_name in ASSETS:
        try:
            if download_asset(ph_id, local_name):
                ok += 1
        except Exception as e:
            print(f"[ERR] {ph_id}: {e}")
    print(f"=== Downloaded {ok}/{len(ASSETS)} Poly Haven CC0 nature models ===")


if __name__ == "__main__":
    main()
