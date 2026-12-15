"""紙テクスチャの生成（omaha-iwaku の方式を参考に、古い象牙色の本の紙に作り替えたもの）。

出力（assets/）
- paper.webp       1024px のトーラス（表示は 2 倍）。ゆるい波打ち＋広い折れ目の陰影。明度の振れ幅は平均の ±5% 以内
- paper-fold.webp  512×96 の半折りの帯（表示は 2048×96、横にだけ繰り返す）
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

# 紙: ゆるい波打ち＋広い折れ目（クリース）。1024px のトーラスを 2 倍に引き伸ばして敷く。
# 折れ目は「リッジ（1-|n|）」の場を左上から光を当てた浮き彫りにして陰影だけにする。
def emboss(f):
    gy, gx = np.gradient(f)
    return -(gx + gy) / np.sqrt(2)   # 光は左上
N = 1024
undul = torus_noise(N, 3.4)
low = torus_noise(N, 4.2)
ridge = 1 - np.abs(low)                 # n=0 の線が折れ目
ridge = np.clip((ridge - 0.78) / 0.22, 0, 1) ** 2   # 0.78 以上だけ（疎らな線）
ridge = np.fft.ifft2(np.fft.fft2(ridge) * np.exp(-(np.fft.fftfreq(N)[:, None]**2 + np.fft.fftfreq(N)[None, :]**2) * (2 * np.pi * 2.2) ** 2 / 2)).real  # 角をなだらかに
crease = emboss(ridge)
crease = crease / np.abs(crease).max()
lum = 0.55 * undul / np.abs(undul).max() + 0.9 * crease
lum = np.clip(lum / np.abs(lum).max(), -1, 1) * 0.044   # 最大 ±4.4%（RGB 換算で ±5% 以内）
tint = np.array([1.0, 1.0, 1.15])
rgb = PAPER[None, None, :] * (1 + lum[..., None] * tint)
rgb = rgb - rgb.reshape(-1, 3).mean(0) + PAPER
paper = enc(np.clip(np.rint(rgb), 0, 255).astype(np.uint8), quality=78)

# 半折り: 横長の帯（512×96、表示は 4 倍幅）。稜線の上が明るく下が影。影は --ink の半透明、
# 稜線には擦れた細いインクの点線（ごく弱い）。
W, H = 512, 96
x = np.arange(W)
def wob(count, amp):
    v = rng.normal(0, 1, count); xp = np.arange(count + 1) * W / count
    return amp * np.interp(x, xp, np.append(v, v[0]))
shift = wob(8, 1.4) + wob(32, 0.5)
y = np.arange(H)[:, None] - H // 2 - shift[None, :]
up = np.where(y < 0, 15 * np.exp(y / 9) + 5 * np.exp(-((y + 22) / 22) ** 2), 0)
dn = np.where(y >= 0, -19 * np.exp(-y / 10) - 7 * np.exp(-((y - 26) / 24) ** 2), 0)
delta = (up + dn) * (1 + wob(16, 0.12))[None, :]
delta = delta * np.clip(np.minimum(np.arange(H), H - 1 - np.arange(H)) / 24, 0, 1)[:, None]
LIGHT = np.array([255.0, 250.0, 232.0]); SHADE = np.array([0x23, 0x1A, 0x10], float)
gl = (LIGHT - PAPER).mean(); gs = (PAPER - SHADE).mean()
alpha = np.where(delta > 0, delta / gl, -delta / gs)
col = np.where((delta > 0)[..., None], LIGHT, SHADE)
scuff = np.exp(-((y + 0.5) / 0.9) ** 2) * (torus_noise(W, 0.3)[:1] > 0.35)   # 稜線の細い擦れ（途切れる）
rgba = np.dstack([col, np.clip(alpha, 0, 1) * 255]).astype(float)
rgba[..., :3] = np.where((scuff > 0.3)[..., None], SHADE, rgba[..., :3])
rgba[..., 3] = np.clip(rgba[..., 3] + scuff * 70, 0, 255)
rgba[..., 3] = np.rint(rgba[..., 3] / 4) * 4
rgba = rgba.astype(np.uint8); rgba[rgba[..., 3] == 0] = (255, 255, 255, 0)
fold = enc(rgba, lossless=True)

# 紙目: 中間灰 128 まわりの細かい粒
g = torus_noise(512, 0.6) * 0.8 + torus_noise(512, 1.4) * 0.6
g = g / g.std() * 9
grain = enc(np.clip(np.rint(128 + g), 0, 255).astype(np.uint8), quality=70)

# インクの抜け: 紙色の点（透過）。強い斑は入れない
h = torus_noise(384, 0.3) + 0.6 * torus_noise(384, 1.2)
a = np.clip((h - 1.55) / 1.6, 0, 1) ** 1.2 * 150
rgba = np.dstack([np.full((384, 384, 3), PAPER), a]).astype(np.uint8)
ink = enc(rgba, quality=80, alpha_quality=80)

for name, d in (("paper.webp", paper), ("paper-grain.webp", grain), ("ink-grain.webp", ink), ("paper-fold.webp", fold)):
    (OUT / name).write_bytes(d); print(name, len(d), "bytes")
chk = np.asarray(Image.open(io.BytesIO(paper)).convert("RGB")).astype(float)
L = chk.mean(2); print("mean", chk.mean((0, 1)).round(1), "lum range %", ((L.min() / L.mean() - 1) * 100).round(2), ((L.max() / L.mean() - 1) * 100).round(2))
print("edge wrap", np.abs(L[:, 0] - L[:, -1]).mean().round(2), np.abs(L[0] - L[-1]).mean().round(2))
