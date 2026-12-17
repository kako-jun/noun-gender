#!/usr/bin/env python3
"""共有カード site/og-image.png（1200x630）を作る（決定論）。
実行: uv run --with pillow python3 scripts/gen_og.py
紙の背景素材（site/assets/paper.webp）＋ F-gen アイコン＋「Noun Gender」＋副題。文字は画像に焼く（Noto Serif CJK Bold / DejaVu Serif）。
数字（意味数・言語数）は画像に入れない（増えても古くならない）。
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / "site" / "assets"
INK = (45, 33, 20)
INK2 = (96, 76, 52)
W, H = 1200, 630

paper = Image.open(A / "paper.webp").convert("RGB")
bg = Image.new("RGB", (W, H))
for x in range(0, W, paper.width):
    for y in range(0, H, paper.height):
        bg.paste(paper, (x, y))

icon = Image.open(A / "icon-512.png").convert("RGB").resize((360, 360), Image.LANCZOS)
d = ImageDraw.Draw(bg)
ix, iy = 90, (H - 360) // 2
d.rectangle((ix - 3, iy - 3, ix + 362, iy + 362), outline=INK2, width=3)
bg.paste(icon, (ix, iy))


def font(size):
    for p in ("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"):
        if Path(p).is_file():
            return ImageFont.truetype(p, size)
    raise SystemExit("フォントが無い")


tx = 510
d.text((tx, 175), "Noun Gender", font=font(88), fill=INK)
d.line((tx, 300, tx + 600, 300), fill=INK2, width=3)
for i, line in enumerate(("A dictionary of noun gender,", "organized by meaning.")):
    d.text((tx, 330 + i * 56), line, font=font(40), fill=INK2)
d.text((tx, 485), "noun-gender.llll-ll.com", font=font(30), fill=INK2)
bg.save(ROOT / "site" / "og-image.png", optimize=True)
