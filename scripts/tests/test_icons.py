"""サイトアイコン（角丸なしの真四角）の検査。全出力の四隅が紙色で、白・透明・丸みが残らないことを画素で見る。
gen_icons.py / gen_og.py の出力（コミット済みの画像）を直接読む。"""

import io
from pathlib import Path

import pytest

Image = pytest.importorskip("PIL.Image")

SITE = Path(__file__).resolve().parents[2] / "site"
A = SITE / "assets"
FILES = [
    A / "favicon-16.png", A / "favicon-32.png", A / "favicon-48.png",
    A / "icon-192.png", A / "icon-512.png",
    A / "icon-maskable-192.png", A / "icon-maskable-512.png",
    SITE / "apple-touch-icon.png",
]


def corners(im, n):
    w, h = im.size
    for box in ((0, 0), (w - n, 0), (0, h - n), (w - n, h - n)):
        yield [im.getpixel((x, y)) for x in range(box[0], box[0] + n) for y in range(box[1], box[1] + n)]


def check_square(im, name, n=None):
    assert im.mode in ("RGB", "RGBA"), name
    if im.mode == "RGBA":
        assert im.getchannel("A").getextrema() == (255, 255), f"{name}: 透明を含む"
    im = im.convert("RGB")
    assert im.width == im.height, name
    n = n or (im.width // 16 if im.width <= 48 else 8)  # 16/32/48px は絵がほぼ全面なので 1/2/3px（元画像で約 66px 角）
    for px in corners(im, n):
        for r, g, b in px:
            assert not (r > 235 and g > 235 and b > 235), f"{name}: 四隅に白 {(r, g, b)}"
            # 紙色（黄みがかった薄茶）の範囲
            assert 195 <= r <= 245 and 155 <= g <= 225 and 90 <= b <= 175 and r > g > b, f"{name}: 四隅が紙色でない {(r, g, b)}"


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.name)
def test_png_corners_are_paper(path):
    check_square(Image.open(path), path.name)


def test_favicon_ico_corners_are_paper():
    ico = Image.open(SITE / "favicon.ico")
    assert {(16, 16), (32, 32), (48, 48)} <= set(ico.ico.sizes())
    for s in ((16, 16), (32, 32), (48, 48)):
        check_square(ico.ico.getimage(s), f"favicon.ico {s}")


def test_og_icon_region_corners_are_paper():
    og = Image.open(SITE / "og-image.png").convert("RGB")
    assert og.size == (1200, 630)
    # アイコンは (90, 135) に 360px で置かれる（gen_og.py）。外周の枠線（3px）の内側を見る
    check_square(og.crop((90, 135, 450, 495)), "og-image のアイコン領域")
