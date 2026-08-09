#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Slice the ChatGPT 4x4 cat sheet into the 16 preview asset filenames."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
PREVIEWS = ROOT / "public" / "assets" / "art" / "previews"
SOURCE_DIR = PREVIEWS / "_source"
SIZE = 256
# Source cells frame cats very tightly (ears/hats at the edge). Letterbox generously.
PAD_RATIO = 0.12

# Rows: style × hat
ROWS = [
    ("plain", "no-hat"),
    ("plain", "hat"),
    ("fairytale", "no-hat"),
    ("fairytale", "hat"),
]

# Columns: composition × sharpness
COLS = [
    ("offset", "soft"),
    ("center", "soft"),
    ("offset", "sharp"),
    ("center", "sharp"),
]


def find_sheet() -> Path:
    matches = sorted(PREVIEWS.glob("ChatGPT*.png")) + sorted(SOURCE_DIR.glob("ChatGPT*.png"))
    if not matches:
        raise FileNotFoundError("ChatGPT sheet PNG not found in previews/")
    return matches[0]


def trim_near_white(
    im: Image.Image,
    threshold: int = 242,
    mostly: float = 0.985,
) -> Image.Image:
    """Crop outer near-white gutters/frames (mostly-white rows/cols, not only 100%)."""
    rgb = im.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    assert px is not None

    def is_border(x: int, y: int) -> bool:
        r, g, b = px[x, y]
        return r >= threshold and g >= threshold and b >= threshold

    def col_mostly_white(x: int) -> bool:
        return sum(1 for y in range(h) if is_border(x, y)) >= h * mostly

    def row_mostly_white(y: int) -> bool:
        return sum(1 for x in range(w) if is_border(x, y)) >= w * mostly

    left = 0
    while left < w and col_mostly_white(left):
        left += 1
    right = w - 1
    while right > left and col_mostly_white(right):
        right -= 1
    top = 0
    while top < h and row_mostly_white(top):
        top += 1
    bottom = h - 1
    while bottom > top and row_mostly_white(bottom):
        bottom -= 1

    if right <= left or bottom <= top:
        return rgb
    return rgb.crop((left, top, right + 1, bottom + 1))


def sample_bg(im: Image.Image) -> tuple[int, int, int]:
    """Median of edge samples so padded margins match the scene, not pure white."""
    w, h = im.size
    px = im.load()
    assert px is not None
    pts = [
        (2, 2),
        (w - 3, 2),
        (2, h - 3),
        (w - 3, h - 3),
        (w // 2, 2),
        (2, h // 2),
        (w - 3, h // 2),
        (w // 2, h - 3),
    ]
    colors = [px[x, y] for x, y in pts if 0 <= x < w and 0 <= y < h]
    rs, gs, bs = zip(*colors)
    mid = len(colors) // 2
    return (sorted(rs)[mid], sorted(gs)[mid], sorted(bs)[mid])


def fit_with_margin(im: Image.Image, size: int = SIZE, pad_ratio: float = PAD_RATIO) -> Image.Image:
    """Letterbox into a square with breathing room so ears/hats are not edge-clipped."""
    bg = sample_bg(im)
    canvas = Image.new("RGB", (size, size), bg)
    inner = max(1, int(round(size * (1 - 2 * pad_ratio))))
    fitted = im.copy()
    fitted.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    x = (size - fitted.width) // 2
    y = (size - fitted.height) // 2
    canvas.paste(fitted, (x, y))
    return canvas


def process_cell(cell: Image.Image, sharpness: str) -> Image.Image:
    trimmed = trim_near_white(cell)
    # Blur before letterbox so soft/sharp stays on the art, not the padded margin.
    if sharpness == "soft":
        trimmed = trimmed.filter(ImageFilter.GaussianBlur(0.9))
    return fit_with_margin(trimmed)


def main() -> None:
    sheet_path = find_sheet()
    SOURCE_DIR.mkdir(parents=True, exist_ok=True)
    archived = SOURCE_DIR / sheet_path.name
    if sheet_path.parent != SOURCE_DIR:
        shutil.copy2(sheet_path, archived)
        sheet_path.unlink()
        sheet_path = archived

    sheet = Image.open(sheet_path).convert("RGB")
    w, h = sheet.size
    cw, ch = w // 4, h // 4
    # Larger inset avoids shared white gutters / seam artifacts between tiles.
    inset = max(3, min(cw, ch) // 36)
    print(f"sheet {sheet_path.name} {w}x{h} cell {cw}x{ch} inset {inset} pad {PAD_RATIO}")

    # Remove previous mapped assets (keep README/manifest/source).
    for old in PREVIEWS.glob("cat-*.png"):
        old.unlink()

    assets = []
    for r, (style, hat) in enumerate(ROWS):
        for c, (composition, sharpness) in enumerate(COLS):
            key = f"cat-{style}-{hat}-{composition}-{sharpness}"
            box = (
                c * cw + inset,
                r * ch + inset,
                (c + 1) * cw - inset,
                (r + 1) * ch - inset,
            )
            cell = sheet.crop(box)
            out = process_cell(cell, sharpness)
            dest = PREVIEWS / f"{key}.png"
            out.save(dest, "PNG")
            assets.append({"key": key, "file": dest.name, "row": r, "col": c})
            print("wrote", dest.relative_to(ROOT))

    manifest = {
        "count": 16,
        "size": SIZE,
        "padRatio": PAD_RATIO,
        "source": str(sheet_path.relative_to(ROOT)),
        "mapping": {
            "rows": [{"index": i, "style": s, "hat": h} for i, (s, h) in enumerate(ROWS)],
            "cols": [{"index": i, "composition": c, "sharpness": sh} for i, (c, sh) in enumerate(COLS)],
        },
        "note": "QC stamp + quality band remain CSS overlays. Cells are letterboxed with margin so subjects are not edge-clipped.",
        "assets": assets,
    }
    (PREVIEWS / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("done", len(assets))


if __name__ == "__main__":
    main()
