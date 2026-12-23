#!/usr/bin/env python3
"""
build-sprites.py — Sawit Tycoon PWA Asset Cleaner & Atlas Packer

Reads raw square PNG images from --raw-dir (default: ./raw_art), removes solid
magenta (#FF00FF) backgrounds with configurable tolerance, downscales using
nearest-neighbor interpolation to exact dimensions defined in sprite-manifest.json,
snaps every opaque pixel to the locked 32-color tropical palette, and exports:
  - spritesheet.png
  - atlas.json

Usage:
  python3 build-sprites.py --raw-dir ./raw_art --manifest ./sprite-manifest.json --out-dir ./public/assets
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image

# Locked 32-color Tropical Oil Palm (Sawit) Palette (synced with terrainRenderer.ts)
TROPICAL_PALETTE_32_HEX: List[str] = [
    # Outlines / Shadows (2)
    "#0c1410", "#1a241e",
    # Laterite Mineral Soil (4)
    "#c97a4a", "#a85d34", "#824223", "#592c17",
    # Deep Peat / Gambut Soil (4)
    "#6b4f3a", "#4f3626", "#382419", "#241610",
    # Water & Parit Ripples (4)
    "#bae6fd", "#38bdf8", "#0284c7", "#0c4a6e",
    # Foliage & Oil Palm Fronds (5)
    "#a3e635", "#65a30d", "#22c55e", "#15803d", "#14532d",
    # TBS Fruit / Rust / Senescent (4)
    "#fb923c", "#ea580c", "#7c2d12", "#facc15",
    # Industrial / Trucks / PKS Mill (5)
    "#f8fafc", "#cbd5e1", "#64748b", "#334155", "#0ea5e9",
    # Bark / Contractor Amber / Audit Red (4)
    "#d97706", "#92400e", "#573619", "#ef4444",
]


def hex_to_rgb(hx: str) -> Tuple[int, int, int]:
    hx = hx.lstrip("#")
    return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))


PALETTE_RGB: List[Tuple[int, int, int]] = [hex_to_rgb(h) for h in TROPICAL_PALETTE_32_HEX]


def nearest_palette_color(r: int, g: int, b: int) -> Tuple[int, int, int]:
    best = PALETTE_RGB[0]
    best_dist = 10**9
    for pr, pg, pb in PALETTE_RGB:
        # Weighted perceptual Euclidean distance
        dr = r - pr
        dg = g - pg
        db = b - pb
        dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db
        if dist < best_dist:
            best_dist = dist
            best = (pr, pg, pb)
    return best


def strip_magenta_bg(img: Image.Image, tolerance: int = 42) -> Image.Image:
    """Removes solid magenta (#FF00FF) background pixels within Euclidean tolerance."""
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    tol_sq = tolerance * tolerance

    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            dr = r - 255
            dg = g - 0
            db = b - 255
            if dr * dr + dg * dg + db * db <= tol_sq:
                pixels[x, y] = (0, 0, 0, 0)
    return rgba


def snap_to_palette(img: Image.Image) -> Image.Image:
    """Snaps all non-transparent pixels to the locked 32-color palette."""
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    cache: Dict[Tuple[int, int, int], Tuple[int, int, int]] = {}

    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a < 128:
                pixels[x, y] = (0, 0, 0, 0)
                continue
            key = (r, g, b)
            mapped = cache.get(key)
            if mapped is None:
                mapped = nearest_palette_color(r, g, b)
                cache[key] = mapped
            pixels[x, y] = (mapped[0], mapped[1], mapped[2], 255)
    return rgba


def trim_and_fit(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Fits image into exact (target_w, target_h) canvas using nearest-neighbor scaling."""
    resized = img.resize((target_w, target_h), Image.Resampling.NEAREST)
    return resized


def pack_shelf_atlas(
    sprites: List[Tuple[str, Image.Image, dict]], padding: int = 2
) -> Tuple[Image.Image, dict]:
    """Packs sprites onto a power-of-two friendly shelf atlas PNG + atlas.json metadata."""
    # Sort tallest first for compact shelf packing
    ordered = sorted(sprites, key=lambda item: item[1].height, reverse=True)
    total_area = sum((im.width + padding) * (im.height + padding) for _, im, _ in ordered)
    est_width = max(256, int(math.ceil(math.sqrt(total_area) / 64.0) * 64))

    placements = []
    cur_x = padding
    cur_y = padding
    row_h = 0
    max_x = 0

    for key, im, meta in ordered:
        if cur_x + im.width + padding > est_width:
            cur_x = padding
            cur_y += row_h + padding
            row_h = 0
        placements.append((key, im, meta, cur_x, cur_y))
        cur_x += im.width + padding
        max_x = max(max_x, cur_x)
        row_h = max(row_h, im.height)

    atlas_w = max_x
    atlas_h = cur_y + row_h + padding

    # Round canvas up to next multiple of 64 for crisp GPU textures
    atlas_w = int(math.ceil(atlas_w / 64.0) * 64)
    atlas_h = int(math.ceil(atlas_h / 64.0) * 64)

    sheet = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    frames = {}

    for key, im, meta, x, y in placements:
        sheet.paste(im, (x, y), im)
        frames[key] = {
            "x": x,
            "y": y,
            "w": im.width,
            "h": im.height,
            "anchorX": meta.get("anchorX", im.width // 2),
            "anchorY": meta.get("anchorY", im.height // 2),
            "layer": meta.get("layer", "entity"),
        }

    atlas = {
        "meta": {
            "image": "spritesheet.png",
            "size": {"w": atlas_w, "h": atlas_h},
            "paletteSize": len(TROPICAL_PALETTE_32_HEX),
            "palette": TROPICAL_PALETTE_32_HEX,
            "spriteCount": len(frames),
        },
        "frames": frames,
    }
    return sheet, atlas


def build_sprites(
    raw_dir: Path,
    manifest_path: Path,
    out_dir: Path,
    tolerance: int = 42,
    padding: int = 2,
) -> None:
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifest not found: {manifest_path}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    sprite_defs: dict = manifest["sprites"]

    processed: List[Tuple[str, Image.Image, dict]] = []
    missing: List[str] = []

    for key, meta in sprite_defs.items():
        candidate = raw_dir / f"{key}.png"
        if not candidate.exists():
            missing.append(key)
            continue
        raw_img = Image.open(candidate)
        cleaned = strip_magenta_bg(raw_img, tolerance=tolerance)
        scaled = trim_and_fit(cleaned, int(meta["width"]), int(meta["height"]))
        snapped = snap_to_palette(scaled)
        processed.append((key, snapped, meta))

    if not processed:
        raise RuntimeError(f"No matching PNGs found in {raw_dir} for manifest keys.")

    out_dir.mkdir(parents=True, exist_ok=True)
    sheet, atlas = pack_shelf_atlas(processed, padding=padding)

    sheet_path = out_dir / "spritesheet.png"
    atlas_path = out_dir / "atlas.json"

    sheet.save(sheet_path, format="PNG")
    atlas_path.write_text(json.dumps(atlas, indent=2), encoding="utf-8")

    print(f"Packed {len(processed)} sprite(s) -> {sheet_path} ({sheet.width}x{sheet.height})")
    print(f"Wrote atlas metadata -> {atlas_path}")
    if missing:
        print(f"Skipped {len(missing)} missing raw sprite(s) (first 5): {missing[:5]}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean #FF00FF raw art and pack isometric atlas.")
    parser.add_argument("--raw-dir", type=Path, default=Path("./raw_art"), help="Folder of raw square PNGs")
    parser.add_argument("--manifest", type=Path, default=Path("./sprite-manifest.json"), help="Path to sprite-manifest.json")
    parser.add_argument("--out-dir", type=Path, default=Path("./public/assets"), help="Output directory")
    parser.add_argument("--tolerance", type=int, default=42, help="Magenta #FF00FF chroma key tolerance")
    parser.add_argument("--padding", type=int, default=2, help="Pixels of padding between packed sprites")
    args = parser.parse_args()

    build_sprites(args.raw_dir, args.manifest, args.out_dir, args.tolerance, args.padding)


if __name__ == "__main__":
    main()
