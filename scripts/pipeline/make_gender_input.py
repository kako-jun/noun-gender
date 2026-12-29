#!/usr/bin/env python3
"""codex_gender.py ask / Claude 判定役に渡す input.json を作る（性のある8言語の語）。
id は "mNNN:lang:word"。gloss_en は意味の英語 gloss、example はその言語の例文。語の7番目の要素
{"gloss_en","example"} があればそれを使う（近い意味の語は主たる意味と違う定義・例文で聞く）。

使い方:
  uv run python3 make_gender_input.py patch.json input.json                  # patch の全語（旧: 全語に聞く）
  uv run python3 make_gender_input.py --data REPO ext.json input.json [--which unresolved|hiar|both] [--dir pending|meanings] [--ids m102,m103]
    新しい順番（外部の性が先）: external_gender.py の ext.json で、外部で取れなかった語（status が multi/none/error）だけ
    を `unresolved`、取れた語のうち誤りが多い言語（hi・ar）を `hiar`（codex の確認用）、両方を `both`（既定）で出す。
    各行に `unresolved: true/false` を付ける（Claude 判定役に渡すのは unresolved だけにする）。
"""
import json, sys
from pathlib import Path

if sys.argv[1] == "--data":
    root, ext, out = Path(sys.argv[2]), json.load(open(sys.argv[3], encoding="utf-8")), sys.argv[4]
    which = sys.argv[sys.argv.index("--which") + 1] if "--which" in sys.argv else "both"
    folder = sys.argv[sys.argv.index("--dir") + 1] if "--dir" in sys.argv else "pending"
    ids = sys.argv[sys.argv.index("--ids") + 1].split(",") if "--ids" in sys.argv else None
    items = []
    for f in sorted((root / "data" / folder).glob("m*.json")):
        if ids and f.stem not in ids:
            continue
        d = json.load(open(f, encoding="utf-8"))
        for l in "fr de es it pt ru ar hi".split():
            for w in d["words"].get(l, []):
                wid = f"{d['id']}:{l}:{w['word']}"
                r = ext.get(wid)
                unres = r is None or r["status"] in ("multi", "none", "error")
                if not (unres and which in ("unresolved", "both") or not unres and l in ("hi", "ar") and which in ("hiar", "both")):
                    continue
                ex = d["example"][l] or ""
                items.append({"id": wid, "lang": l, "word": w["word"], "gloss_en": (d["gloss"]["en"] or "").rstrip("."),
                              "example": ex if f"**{w['word']}**" in ex else "", "unresolved": unres})
    json.dump(items, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(items), "items", sum(i["unresolved"] for i in items), "unresolved")
    sys.exit(0)

items = []
for m in json.load(open(sys.argv[1], encoding="utf-8")):
    for l in "fr de es it pt ru ar hi".split():
        for w in m["words"].get(l, []):
            o = w[6] if len(w) > 6 else {}
            items.append({"id": f"{m['id']}:{l}:{w[0]}", "lang": l, "word": w[0],
                          "gloss_en": o.get("gloss_en", m["gloss"]["en"].rstrip(".")),
                          "example": o.get("example", m["example"][l])})
json.dump(items, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(items), "items")
