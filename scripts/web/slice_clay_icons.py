#!/usr/bin/env python3
"""Slice the generated soft-3D-clay icon sheet into transparent assets.

Source: one image-tool generation (4x3 grid on solid magenta #FF00FF,
vivid yellow + white, no faces — approved by Mohammad 2026-12-26),
mascot web/kiara-mascot.webp passed as palette reference.
Usage: python3 scripts/web/slice_clay_icons.py <sheet.webp>
Writes web/icons/clay-<name>.webp (256px) and
app/src/main/res/drawable-nodpi/clay_<name>.png (256px, Compose).
"""
import pathlib
import sys

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
NAMES = [
    "home", "book", "trophy", "profile",
    "bell", "flame", "calendar", "speaker",
    "play", "cards", "headphones", "search",
]
SIZE = 256
PAD = 0.06  # fraction of icon size kept as breathing room on every side


def key_out_magenta(rgb: np.ndarray) -> np.ndarray:
    """RGBA with alpha from magenta-ness: min(R,B)-G is ~200 on the
    background, <=0 on yellow/white/brown/orange clay."""
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    m = np.minimum(r, b) - g
    alpha = 255 - np.clip((m - 18) * 255 // 110, 0, 255)
    out = np.dstack([rgb, alpha.astype(np.uint8)]).astype(np.float32)
    # despill semi-transparent edge pixels: pull R/B down toward G
    semi = (alpha > 0) & (alpha < 255)
    for ch in (0, 2):
        out[..., ch] = np.where(
            semi, np.minimum(out[..., ch], out[..., 1] + 40), out[..., ch])
    return out.astype(np.uint8)


def main() -> int:
    sheet = Image.open(sys.argv[1]).convert("RGB")
    rgba = key_out_magenta(np.asarray(sheet))
    w, h = sheet.size
    web_out = ROOT / "web" / "icons"
    res_out = ROOT / "app" / "src" / "main" / "res" / "drawable-nodpi"
    web_out.mkdir(exist_ok=True)
    for i, name in enumerate(NAMES):
        col, row = i % 4, i // 4
        cell = rgba[row * h // 3:(row + 1) * h // 3,
                    col * w // 4:(col + 1) * w // 4].copy()
        # drop stray specks from neighbouring icons (keep real detached
        # parts like the speaker waves: >1% of the largest component)
        from scipy import ndimage
        lab, n = ndimage.label(cell[..., 3] > 24)
        if n > 1:
            sizes = ndimage.sum_labels(cell[..., 3] > 24, lab,
                                       range(1, n + 1))
            keep = np.isin(lab, np.where(sizes > sizes.max() * 0.01)[0] + 1)
            cell[..., 3] = np.where(keep, cell[..., 3], 0)
        ys, xs = np.where(cell[..., 3] > 24)
        if not len(xs):
            print(f"{name}: EMPTY cell")
            return 1
        icon = Image.fromarray(cell[ys.min():ys.max() + 1,
                                    xs.min():xs.max() + 1])
        side = round(max(icon.size) * (1 + 2 * PAD))
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.alpha_composite(
            icon, ((side - icon.width) // 2, (side - icon.height) // 2))
        canvas = canvas.resize((SIZE, SIZE), Image.LANCZOS)
        canvas.save(web_out / f"clay-{name}.webp", quality=92)
        canvas.save(res_out / f"clay_{name}.png", optimize=True)
        print(f"{name}: cell bbox {icon.width}x{icon.height} -> {SIZE}px")
    return 0


if __name__ == "__main__":
    sys.exit(main())
