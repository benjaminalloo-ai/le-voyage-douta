"""
V13 CC0 Nature Expansion Fetcher:
Downloads 14 additional 1K glTF photogrammetric nature models from Poly Haven's public API
into assets_src/polyhaven_models/<asset_id>/ for Blender decimation & WebGL optimization.
License: CC0 1.0 Universal (Public Domain) — https://polyhaven.com/
"""
import json
import os
import urllib.request

REPO = "/home/antigravity/le_voyage_douta"
OUT_ROOT = os.path.join(REPO, "assets_src", "polyhaven_models")
UA = "LeVoyageDOuta-AssetFetcher/1.1 (CC0 game nature pack v13)"

ASSETS = [
    # Desert & Oasis
    ("quiver_tree_01", "ph_quiver_tree"),
    ("namaqualand_boulder_02", "ph_desert_boulder"),
    ("crystalline_iceplant", "ph_desert_succulent"),
    ("wild_rooibos_bush", "ph_desert_bush"),
    # Beaches & Tropical Islands
    ("lambis_shell", "ph_lambis_shell"),
    ("sand_rocks_small_01", "ph_beach_stones"),
    ("coast_rocks_01", "ph_coast_rocks"),
    ("grass_bermuda_01", "ph_beach_grass"),
    # Forests, Meadows & Highlands
    ("jacaranda_tree", "ph_jacaranda_tree"),
    ("pine_sapling_medium", "ph_pine_sapling"),
    ("root_cluster_01", "ph_root_cluster"),
    ("periwinkle_plant", "ph_periwinkle"),
    ("shrub_01", "ph_flowering_shrub"),
    ("tree_stump_02", "ph_stump_alt"),
]


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def download_asset(ph_id: str, local_name: str) -> bool:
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

    print(f"[OK] {ph_id:24s} -> {local_name:22s} | {total_kb:6d} KB | {main_fname}")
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
    print(f"=== Downloaded {ok}/{len(ASSETS)} Poly Haven V13 CC0 nature models ===")


if __name__ == "__main__":
    main()
