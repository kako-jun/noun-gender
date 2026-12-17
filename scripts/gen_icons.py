#!/usr/bin/env python3
"""サイトアイコンの出力サイズを site/assets/icon-source.png から作る（決定論）。
実行: uv run --with pillow python3 scripts/gen_icons.py
- 大きいサイズ（180・192・512）: 角丸の外の白を避けて 50/1254 だけ内側を正方形に切り抜く（紙色が角まで届く）
- 小さいサイズ（16・32・48）: 絵の周りの余白を詰める（本と二人が大きく見える範囲）
縮小は Lanczos ＋ ごく弱いアンシャープ。出力は site/assets/（favicon-16/32/48・icon-192/512）と site/ 直下（favicon.ico・apple-touch-icon.png。ブラウザがルート直下の既定パスで取りに来る）。
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "site" / "assets" / "icon-source.png"
im = Image.open(SRC).convert("RGB")
W = im.width
k = W / 1254  # 元は 1254px 基準の座標


def crop(box):
    return im.crop(tuple(round(v * k) for v in box))


def fill_corners(img):
    """角丸の外（白）を紙色で埋める。四隅から min(R,G,B)>215 でつながる範囲を塗り、縁の半端な画素のぶん 3px 広げる。"""
    paper = tuple(round(sum(img.getpixel((x, y))[c] for x, y in ((img.width // 2, 6), (6, img.height // 2), (img.width - 7, img.height // 2))) / 3) for c in range(3))
    m = img.point(lambda v: 255 if v > 215 else 0).split()
    m = ImageChops.darker(ImageChops.darker(m[0], m[1]), m[2])
    for pt in ((0, 0), (m.width - 1, 0), (0, m.height - 1), (m.width - 1, m.height - 1)):
        ImageDraw.floodfill(m, pt, 128, thresh=0)
    out = m.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(7))
    img = img.copy()
    img.paste(Image.new("RGB", img.size, paper), mask=out)
    return img


filled = fill_corners(im)  # 全体の角の白を先に埋めてから切り抜く
im = filled
big = crop((20, 20, 1234, 1234))
small = crop((60, 85, 1200, 1225))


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

# PWA の maskable アイコン: 紙色の余白に絵を 62% で置く（OS が円・角丸に切っても安全領域＝中央 80% 円に収まる）
# 縁の色は絵の外周の平均、貼り付けは縁をぼかして段差を消す
ring = [big.getpixel((x, y)) for x in range(0, big.width, 8) for y in (30, big.height - 30)] + [big.getpixel((x, y)) for y in range(0, big.height, 8) for x in (30, big.width - 30)]
paper = tuple(round(sum(c[i] for c in ring) / len(ring)) for i in range(3))
for n in (192, 512):
    canvas = Image.new("RGB", (n, n), paper)
    inner = round(n * 0.62)
    mask = Image.new("L", (inner, inner), 0)
    ImageDraw.Draw(mask).rectangle((inner // 40,) * 2 + (inner - inner // 40,) * 2, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(inner / 60))
    canvas.paste(shrink(big, inner), ((n - inner) // 2, (n - inner) // 2), mask)
    canvas.save(a / f"icon-maskable-{n}.png", optimize=True)
