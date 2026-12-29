#!/usr/bin/env python3
"""Meaning-illustration postprocess (decided config: 160px, 4 gray levels, lossless palette WebP).
Usage: uv run --with pillow --with numpy python3 postprocess.py IN_DIR OUT_DIR [--size 160] [--levels 4]
Reads IN_DIR/*.png (raw gpt-image-2 output), writes OUT_DIR/<name>.webp.
Steps: grayscale -> LANCZOS resize -> brightness>=238 to pure white -> quantize to N evenly spaced
gray levels (no dither) -> 8-bit palette -> lossless WebP (method 6)."""
import sys, argparse, pathlib
import numpy as np
from PIL import Image

def process(src, dst, size=160, levels=4):
    im = Image.open(src).convert("L").resize((size, size), Image.LANCZOS)
    a = np.array(im).astype(float)
    a[a >= 238] = 255
    step = 255 / (levels - 1)
    a = np.round(a / step) * step
    im = Image.fromarray(a.astype(np.uint8)).convert("P", palette=Image.ADAPTIVE, colors=levels)
    im.save(dst, "WEBP", lossless=True, quality=100, method=6)

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("indir"); p.add_argument("outdir")
    p.add_argument("--size", type=int, default=160); p.add_argument("--levels", type=int, default=4)
    o = p.parse_args()
    out = pathlib.Path(o.outdir); out.mkdir(parents=True, exist_ok=True)
    tot = 0; bad = []
    for f in sorted(pathlib.Path(o.indir).glob("*.png")):
        d = out / (f.stem + ".webp")
        try:
            process(f, d, o.size, o.levels)
        except Exception as e:  # 壊れた PNG（0バイト・チャンク破損）は名前を出してスキップし、残りを続ける
            print("SKIP", f.stem, type(e).__name__); bad.append(f.stem); continue
        n = d.stat().st_size; tot += n; print(f.stem, n)
    print("total", tot, "skipped", len(bad), bad)
    sys.exit(1 if bad else 0)
