#!/usr/bin/env python3
"""サイトアイコンの出力サイズを site/assets/icon-source.png から作る（決定論）。
実行: uv run --with pillow --with numpy python3 scripts/gen_icons.py
元画像は 1024px の角丸の正方形で、四隅が白（角丸の外）。角丸を一切出さないため、**四隅の白だけ**を紙の質感で埋める。
- 絵には触らない: 埋める範囲（corner_mask）は「四隅から連結する白」＋縁の半端画素の数 px だけ。それ以外の画素は元画像と1画素も変えない
  （検査 test_icons.py が一致を確かめる）。切り抜き・ぼかし・合成を絵に掛けない
- 埋める質感: 絵の無い紙の領域（PATCH）を鏡像タイルで敷き、四隅ごとに明るさを縁の紙に合わせる
- 縮小は全面 1 回だけ（Lanczos ＋ ごく弱いアンシャープ）。全サイズ（16/32/48・180/192/512）とも同じ全面の四角から作る
- maskable: 同じ四角を 62% に縮め、周りに紙の質感の余白を置く（継ぎ目のぼかしは絵から離れた紙だけの帯で行う）
出力は site/assets/（favicon-16/32/48・icon-192/512・icon-maskable-192/512）と site/ 直下（favicon.ico・apple-touch-icon.png）。
検査: scripts/tests/test_icons.py（四隅が紙色・絵の保全）。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage  # noqa: F401  (corner_mask で連結成分に使う)

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "site" / "assets" / "icon-source.png"
PATCH = (70, 70, 215, 560)  # 元画像の左上にある、絵の無い紙だけの領域（質感の種）
GROW = 4  # 縁の半端画素のぶん白領域を広げる px


def corner_mask(im):
    """四隅から連結する白（min(R,G,B)>215）＋ GROW px。bool 配列（True=埋める）。"""
    a = np.asarray(im.convert("RGB")).astype(int)
    white = a.min(axis=2) > 215
    lab, _ = ndimage.label(white)
    h, w = white.shape
    ids = {lab[0, 0], lab[0, w - 1], lab[h - 1, 0], lab[h - 1, w - 1]} - {0}
    m = np.isin(lab, list(ids))
    return ndimage.binary_dilation(m, structure=np.ones((3, 3), bool), iterations=GROW)


def _reflect(i, n):
    i = i % (2 * n)
    return np.where(i < n, i, 2 * n - 1 - i)


def paper_tiles(im, w):
    """PATCH を鏡像タイルで w x w に敷いた紙の質感（uint8 配列）。"""
    patch = np.asarray(im.convert("RGB").crop(PATCH))
    ph, pw = patch.shape[:2]
    return patch[_reflect(np.arange(w), ph)][:, _reflect(np.arange(w), pw)]


def fill_corners(im):
    """mask の画素だけを紙の質感に置き換える。それ以外は元画像のまま。"""
    im = im.convert("RGB")
    a = np.asarray(im).astype(float)
    m = corner_mask(im)
    h, w = m.shape
    tiles = paper_tiles(im, w).astype(float)
    out = a.copy()
    lab, n = ndimage.label(m)
    for i in range(1, n + 1):
        region = lab == i
        ring = ndimage.binary_dilation(region, iterations=14) & ~ndimage.binary_dilation(region, iterations=2) & ~m
        off = (a[ring] - tiles[ring]).mean(axis=0)  # 縁の紙の明るさ・色に合わせる
        out[region] = np.clip(tiles[region] + off, 0, 255)
    return Image.fromarray(out.round().astype(np.uint8))


def shrink(img, n):
    out = img.resize((n, n), Image.LANCZOS)
    return out.filter(ImageFilter.UnsharpMask(radius=0.6 if n <= 48 else 0.8, percent=40 if n <= 48 else 25, threshold=2))


def maskable(sq, n):
    """sq を 62% に縮め、周りに紙の質感の余白。貼り付けの縁ぼかしは絵から十分離れた紙の帯（sq の外周 ~16px）だけ。"""
    inner = round(n * 0.62)
    canvas = Image.fromarray(paper_tiles(sq, n))
    # 余白の色味を sq の外周の紙に合わせる
    ring = np.asarray(sq.resize((inner, inner), Image.LANCZOS)).astype(float)
    edge = np.concatenate([ring[2], ring[-3], ring[:, 2], ring[:, -3]]).mean(axis=0)
    base = np.asarray(canvas).astype(float)
    base += edge - base.mean(axis=(0, 1))
    canvas = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    mask = Image.new("L", (inner, inner), 0)
    g = max(3, inner // 64)
    ImageDraw.Draw(mask).rectangle((g * 2, g * 2, inner - 1 - g * 2, inner - 1 - g * 2), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(g))
    pos = ((n - inner) // 2, (n - inner) // 2)
    layer = canvas.copy()
    layer.paste(shrink(sq, inner), pos)
    full = Image.new("L", (n, n), 0)
    full.paste(mask, pos)
    return Image.composite(layer, canvas, full)


if __name__ == "__main__":
    sq = fill_corners(Image.open(SRC))
    a = ROOT / "site" / "assets"
    for name, n in (("favicon-16.png", 16), ("favicon-32.png", 32), ("favicon-48.png", 48), ("icon-192.png", 192), ("icon-512.png", 512)):
        shrink(sq, n).save(a / name, optimize=True)
    shrink(sq, 180).save(ROOT / "site" / "apple-touch-icon.png", optimize=True)
    ico = [shrink(sq, n) for n in (16, 32, 48)]
    ico[2].save(ROOT / "site" / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:2])
    for n in (192, 512):
        maskable(sq, n).save(a / f"icon-maskable-{n}.png", optimize=True)
