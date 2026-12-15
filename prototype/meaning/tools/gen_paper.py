"""紙テクスチャの生成（omaha-iwaku の方式を参考に、古い象牙色の本の紙に作り替えたもの）。

出力（assets/）
- paper.webp       2048px。トーラス状（端がつながる）のフラクタルノイズ。明度の振れ幅は平均の ±5% 以内
- paper-grain.webp 512px。中間灰の細かい紙目。soft-light で重ねる
- ink-grain.webp   384px。紙色の細かい点（透過）。文字・罫に重ねて、インクが薄く抜けた所を作る
平均色は --paper（#e6d9b4）と一致させる。
使い方: uv run --with numpy --with pillow python3 tools/gen_paper.py
"""
import io
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "assets"
PAPER = np.array([0xE6, 0xD9, 0xB4], float)
rng = np.random.default_rng(20261215)

def torus_noise(n, beta, lo=0.0):
    """周波数 1/f^beta の周期ノイズ（端が必ずつながる）。平均0・標準偏差1。"""
    fy = np.fft.fftfreq(n)[:, None]; fx = np.fft.fftfreq(n)[None, :]
    f = np.sqrt(fx**2 + fy**2); f[0, 0] = 1
    amp = f ** (-beta / 2); amp[0, 0] = 0
    amp[f < lo] = 0
    z = np.fft.ifft2(amp * np.fft.fft2(rng.normal(size=(n, n)))).real
    return (z - z.mean()) / z.std()

def enc(arr, **kw):
    b = io.BytesIO(); Image.fromarray(arr).save(b, "WEBP", method=6, **kw); return b.getvalue()

# 紙: 低周波の濃淡＋ごく弱い中周波。明度 ±4%（最大でも ±5% 未満）
lum = 0.8 * torus_noise(2048, 3.2) + 0.45 * torus_noise(2048, 2.0)
lum = np.clip(lum / np.abs(lum).max(), -1, 1) * 0.045   # 最大 ±4.5%
tint = np.array([1.0, 1.0, 1.15])                         # 黄ばみ（青を少し余計に動かす）
rgb = PAPER[None, None, :] * (1 + lum[..., None] * tint)
rgb = rgb - rgb.reshape(-1, 3).mean(0) + PAPER
paper = enc(np.clip(np.rint(rgb), 0, 255).astype(np.uint8), quality=72)

# 紙目: 中間灰 128 まわりの細かい粒
g = torus_noise(512, 0.6) * 0.8 + torus_noise(512, 1.4) * 0.6
g = g / g.std() * 9
grain = enc(np.clip(np.rint(128 + g), 0, 255).astype(np.uint8), quality=70)

# インクの抜け: 紙色の点（透過）。強い斑は入れない
h = torus_noise(384, 0.3) + 0.6 * torus_noise(384, 1.2)
a = np.clip((h - 1.55) / 1.6, 0, 1) ** 1.2 * 150
rgba = np.dstack([np.full((384, 384, 3), PAPER), a]).astype(np.uint8)
ink = enc(rgba, quality=80, alpha_quality=80)

for name, d in (("paper.webp", paper), ("paper-grain.webp", grain), ("ink-grain.webp", ink)):
    (OUT / name).write_bytes(d); print(name, len(d), "bytes")
chk = np.asarray(Image.open(io.BytesIO(paper)).convert("RGB")).astype(float)
L = chk.mean(2); print("mean", chk.mean((0, 1)).round(1), "lum range %", ((L.min() / L.mean() - 1) * 100).round(2), ((L.max() / L.mean() - 1) * 100).round(2))
print("edge wrap", np.abs(L[:, 0] - L[:, -1]).mean().round(2), np.abs(L[0] - L[-1]).mean().round(2))
