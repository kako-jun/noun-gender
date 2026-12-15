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
