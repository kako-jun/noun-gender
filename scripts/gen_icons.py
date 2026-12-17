#!/usr/bin/env python3
"""サイトアイコンの出力サイズを site/assets/icon-source.png から作る（決定論）。
実行: uv run --with pillow --with numpy python3 scripts/gen_icons.py
元画像は 1024px の角丸の正方形で、四隅（辺から約 60px 内側まで）が白。角丸を一切出さないため、白の外を避けて
内側を正方形に切り抜き（CROP=64..960。絵は切れない）、周りに紙の質感（絵の無い紙の領域の鏡像タイル）を80pxずつ足して、絵が四隅に触れない真四角にする。ベタ色で塗り潰さない。
- 全サイズ（16/32/48・180/192/512）: この切り抜きを Lanczos ＋ ごく弱いアンシャープで縮める
- maskable: 紙色の余白に絵を 62% で置く
出力は site/assets/（favicon-16/32/48・icon-192/512・icon-maskable-192/512）と site/ 直下（favicon.ico・apple-touch-icon.png）。
検査: scripts/tests/test_icons.py が全出力の四隅を見る。
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "site" / "assets" / "icon-source.png"
im = Image.open(SRC).convert("RGB")
CROP = (64, 64, 960, 960)  # 元画像の四隅の白（角丸の外）を含まない正方形（絵はこの中にほぼいっぱい）
PAD = 80  # 絵が四隅に触れないよう、周りに紙の質感を PAD px ずつ足す（色の塗り潰しではなく質感の延長）
PATCH = (70, 70, 215, 560)  # 元画像の左上にある絵の無い紙だけの領域（質感の種）


def extend_with_paper(src, pad=PAD):
    """src の周りに、紙だけの領域を鏡像タイルで敷いた下地を足して正方形を大きくする。つなぎ目は縁をぼかして貼る。"""
    w = src.width + 2 * pad
    patch = np.asarray(im.crop(PATCH))
    ph, pw = patch.shape[:2]

    def reflect(i, n):
        i = i % (2 * n)
        return np.where(i < n, i, 2 * n - 1 - i)

    ys, xs = reflect(np.arange(w), ph), reflect(np.arange(w), pw)
    base = Image.fromarray(patch[ys][:, xs])
    mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(mask).rectangle((pad + 24, pad + 24, w - pad - 25, w - pad - 25), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(12))
    # 絵の縁（src の外周 24px）は下地に溶かすので、src 自体は縁も含めて貼り、下地との合成は mask で行う
    over = base.copy()
    over.paste(src, (pad, pad))
    return Image.composite(over, base, mask)


big = extend_with_paper(im.crop(CROP))
small = big


def shrink(img, n, strong=False):
    out = img.resize((n, n), Image.LANCZOS)
    return out.filter(ImageFilter.UnsharpMask(radius=0.6 if n <= 48 else 0.8, percent=40 if n <= 48 else 25, threshold=2))


outs = {"favicon-16.png": (small, 16), "favicon-32.png": (small, 32), "favicon-48.png": (small, 48),
        "icon-192.png": (big, 192), "icon-512.png": (big, 512)}
a = ROOT / "site" / "assets"
for name, (src, n) in outs.items():
    shrink(src, n).save(a / name, optimize=True)
shrink(big, 180).save(ROOT / "site" / "apple-touch-icon.png", optimize=True)
ico = [shrink(small, n) for n in (16, 32, 48)]
ico[2].save(ROOT / "site" / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:2])

# PWA の maskable アイコン: 紙の質感の余白に絵を 62% で置く（OS が円・角丸に切っても安全領域＝中央 80% 円に収まる）
# 余白も通常アイコンと同じ紙の質感の延長（ベタ色にすると貼り付けた絵の四角が浮く）
crop = im.crop(CROP)
mask_pad = round((crop.width / 0.62 - crop.width) / 2)
mk = extend_with_paper(crop, mask_pad)
for n in (192, 512):
    shrink(mk, n).save(a / f"icon-maskable-{n}.png", optimize=True)
