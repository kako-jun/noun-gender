#!/usr/bin/env python3
"""残りの在庫と意味の数を出す。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/status.py
"""
import argparse
from collections import Counter

import ledger as lg


def collect(root):
    words = filled = draft = 0
    for f in lg.queue_files(root):
        d = lg.read_json(f)
        words += 1
        filled += len(d.get("senses", []))
        draft += sum(t is not None for t in d.get("draft_senses", []))
    pending = lg.load_meanings(lg.pending_dir(root))
    awaiting = [m["id"] for m in pending if not lg.missing_work(m)]
    return {
        "words": words, "senses": filled, "drafts": draft,
        "meanings": len(lg.meaning_files(lg.meanings_dir(root))),
        "pending_art": awaiting,
        "pending_incomplete": [m["id"] for m in pending if m["id"] not in awaiting],
        "discarded": dict(Counter(r["reason"] for r in lg.read_discarded(root))),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(lg.ROOT))
    s = collect(ap.parse_args(argv).root)
    print(f"意味（公開）: {s['meanings']}")
    print(f"在庫: 語={s['words']} 語義={s['senses'] + s['drafts']}（訳あり={s['senses']} 下書き={s['drafts']}）")
    print(f"挿絵待ち（data/pending/）: {len(s['pending_art'])} {' '.join(s['pending_art'])}".rstrip())
    print(f"書きかけ（data/pending/）: {len(s['pending_incomplete'])} {' '.join(s['pending_incomplete'])}".rstrip())
    print("意味にしなかった語義: " + (" ".join(f"{k}={v}" for k, v in sorted(s["discarded"].items())) or "0"))
    if s["pending_art"]:
        print("注意: 挿絵待ちがあります。画像を作れる環境で仕上げてください（docs/add-meanings.md「挿絵待ちを仕上げる」）。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
