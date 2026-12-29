#!/usr/bin/env python3
"""次の束を選んで、骨組み data/pending/mNNN.json を作る。

  uv run --with jsonschema==4.26.0 --with wordfreq==3.1.1 python3 scripts/pipeline/next_batch.py 10 \
      [--images auto|yes|no] [--out WORK/batch.json] [--dry-run]

順番（同じ在庫なら結果は同じ）:
  1. data/pending/ の書きかけ（前の実行の続き。todo に残りの作業 patch / gender / review が出る）
  2. 画像を作れる環境（--images yes）なら、data/pending/ の挿絵待ち
  3. 在庫の新しい語義。残り語義が少ない語が先（早く語ファイルが消える）、同数なら英語の頻度が高い語、次に slug
data/pending/ や data/meanings/ がすでに使っている語義・ID は選ばない。N は 1〜3 の合計の件数。
--finish-only は挿絵待ちだけを返し、骨組みを作らない。
材料（旧データの定義・例文・訳・性）は在庫にある限り毎回付くので、--out を上書きしても失われない。
"""
import argparse
import json
from pathlib import Path

import check_env
import ledger as lg


def default_freq(word):
    from wordfreq import zipf_frequency  # 版は --with wordfreq==3.1.1 で固定する

    return zipf_frequency(word, "en")


def taken_keys(root):
    keys = {r["key"] for r in lg.read_discarded(root)}
    for d in (lg.meanings_dir(root), lg.pending_dir(root)):
        for m in lg.load_meanings(d):
            keys |= lg.cited_keys(m)
    return keys


def candidates(root, freq):
    taken = taken_keys(root)
    rows = []
    for f in lg.queue_files(root):
        data = lg.read_json(f)
        keys = [k for k in lg.remaining(data, f.stem) if k not in taken]
        if keys:
            rows.append((len(keys), -freq(data["en"]), f.stem, keys))
    for row in sorted(rows):
        yield from row[3]


def skeleton(root, key, new_id):
    """旧データの訳・性を材料にした骨組みと、書き手に渡す材料。性は参考値（採用は外部データ優先）。"""
    data, sense = lg.find_sense(root, key)
    words = {l: [] for l in lg.LANGS}
    en = sense.get("form") or data["en"]
    tr = sense.get("tr", {})

    def word(lang, text, gender):
        return {"word": text, "article": None, "gender": gender, "plural": None, "pluralArticle": None,
                "tier": "same", "checked": False, "evidence": [], "source": f"old-data:{key}"}

    words["en"].append(word("en", en, "—"))
    for lang, t in tr.items():
        if lang in words and lang != "en" and t.get("word"):
            words[lang].append(word(lang, t["word"], (t.get("gender") or "—") if lang in lg.GENDERED else "—"))
    null = {l: None for l in lg.LANGS}
    meaning = {"id": new_id, "art": f"{new_id}.webp", "domain": "abstract", "broader": None,
               "gloss": {**null, "en": sense.get("gloss_en")}, "example": dict(null), "words": words, "source": key}
    material = {"id": new_id, "key": key, "en": en, "gloss_en": sense.get("gloss_en"),
                "example_en": sense.get("example_en"), "tr": tr,
                "other_senses": [k for k in lg.remaining(data, lg.parse_key(key)[0]) if k != key]}
    return meaning, material


def resume(root, m, kind, todo=()):
    """data/pending/ の仕上げの1件。在庫に語義が残っていれば材料を付け直す。"""
    key = m["source"]
    task = skeleton(root, key, m["id"])[1] if lg.find_sense(root, key) else {
        "id": m["id"], "key": key, "gloss_en": m["gloss"]["en"], "en": " / ".join(w["word"] for w in m["words"]["en"])}
    return {"type": kind, **({"todo": list(todo)} if todo else {}), **task}


def plan(root, n, images, freq=default_freq, finish_only=False):
    """(作業の一覧, 作る骨組みの一覧) を返す。ファイルは書かない。"""
    pending = lg.load_meanings(lg.pending_dir(root))
    todo = {m["id"]: lg.missing_work(m) for m in pending}
    art = [resume(root, m, "art") for m in pending if not todo[m["id"]]] if images else []
    if finish_only:
        return art[:n], []
    tasks = ([resume(root, m, "text", todo[m["id"]]) for m in pending if todo[m["id"]]] + art)[:n]
    skeletons = []
    start = lg.next_id(root)
    for i, key in enumerate(candidates(root, freq)):
        if len(tasks) >= n:
            break
        meaning, material = skeleton(root, key, lg.mid(start + i))
        skeletons.append(meaning)
        tasks.append({"type": "new", **material})
    return tasks, skeletons


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("n", type=int)
    ap.add_argument("--root", default=str(lg.ROOT))
    ap.add_argument("--images", choices=["auto", "yes", "no"], default="auto")
    ap.add_argument("--out", help="材料の JSON の書き先（リポの外の作業ディレクトリ）")
    ap.add_argument("--finish-only", action="store_true", help="挿絵待ちだけ。新しい骨組みを作らない")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    if a.n < 1:
        ap.error("n は 1 以上")
    images = a.images == "yes" or (a.images == "auto" and check_env.codex_images()[0])
    tasks, skeletons = plan(a.root, a.n, images, finish_only=a.finish_only)
    print(f"画像: {'作れる扱い' if images else '作らない'}（--images {a.images}）")
    for t in tasks:
        if t["type"] == "new":
            print(f"new  {t['id']} {t['key']} {t['en']}: {t['gloss_en']}")
        else:
            rest = f" 残り={'+'.join(t['todo'])}" if t.get("todo") else ""
            print(f"{t['type']:<4} {t['id']} {t['key']}（data/pending/ の仕上げ）{rest}")
    if not a.dry_run:
        lg.pending_dir(a.root).mkdir(parents=True, exist_ok=True)
        for m in skeletons:
            lg.write_json(lg.pending_dir(a.root) / f"{m['id']}.json", m)
        if a.out:
            Path(a.out).write_text(json.dumps(tasks, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"done: 件数={len(tasks)} 新規={len(skeletons)}{'（dry-run）' if a.dry_run else ''}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
