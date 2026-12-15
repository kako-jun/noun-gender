"""罫線・インクの素材を作る。omaha-iwaku の site/assets/ink-*.webp から辞書に要る分だけ取り、
色を --ink (#231a10) に染め直して保存する（形と抜けは omaha のまま。アルファだけを使う）。
使い方: uv run --with numpy --with pillow python3 tools/prep_ink.py /path/to/omaha-iwaku/site/assets
"""
import io, sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(sys.argv[1]); OUT = Path(__file__).resolve().parent.parent / "assets"
INK = (0x23, 0x1A, 0x10)
KEEP = ["ink-rule-hl0", "ink-rule-hl1", "ink-rule-hl2", "ink-rule-ll0", "ink-rule-ll1", "ink-rule-ll2",
        "ink-brule1-0", "ink-brule1-1", "ink-frame", "ink-side", "ink-mottle"]
for n in KEEP:
    im = Image.open(SRC / f"{n}.webp").convert("RGBA")
    a = np.asarray(im)[..., 3]
    out = np.dstack([np.full(a.shape + (3,), INK, np.uint8), a])
    b = io.BytesIO(); Image.fromarray(out, "RGBA").save(b, "WEBP", quality=70, alpha_quality=70, method=6)
    (OUT / f"{n}.webp").write_bytes(b.getvalue()); print(n, im.size, len(b.getvalue()))

# ボタン・札用の小さな枠 ink-btn-0..2（96×96、枠の太さ 6px。omaha の ink-frame の辺を別々の位置から切り出す）
A = np.asarray(Image.open(SRC / "ink-frame.webp").convert("RGBA"))[..., 3]
H = A.shape[0]; E = 6; N = 96
for k, off in enumerate((220, 760, 1250)):
    t = np.zeros((N, N), np.uint8)
    t[:E, :E] = A[:E, :E]; t[:E, N - E:] = A[:E, H - E:]; t[N - E:, :E] = A[H - E:, :E]; t[N - E:, N - E:] = A[H - E:, H - E:]
    m = N - 2 * E
    t[:E, E:N - E] = A[:E, E + off:E + off + m]
    t[N - E:, E:N - E] = A[H - E:, E + off + 300:E + off + 300 + m] if off + 300 + m + E < H else A[H - E:, E:E + m]
    t[E:N - E, :E] = A[E + off:E + off + m, :E]
    t[E:N - E, N - E:] = A[E + off + 200:E + off + 200 + m, H - E:] if off + 200 + m + E < H else A[E:E + m, H - E:]
    out = np.dstack([np.full((N, N, 3), INK, np.uint8), t])
    b = io.BytesIO(); Image.fromarray(out, "RGBA").save(b, "WEBP", lossless=True, method=6)
    (OUT / f"ink-btn-{k}.webp").write_bytes(b.getvalue()); print("ink-btn", k, len(b.getvalue()))
