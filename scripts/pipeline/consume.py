#!/usr/bin/env python3
"""使った語義と、意味にしないと決めた語義を、在庫（data/words/）から消す。何回実行しても同じ結果。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/consume.py [--triage WORK/triage.json] [--dry-run]

使った語義: data/meanings/ の全部と、data/pending/ のうち文章・語が完成したもの（挿絵待ち。内容は
pending に残るので失われない。元の旧データは git の履歴にある）。書きかけの骨組みの分は消さない。

triage.json（意味にしない語義）:
  [{"key":"slug#d1","reason":"not_noun","note":"形容詞の語義"},
   {"key":"slug#2","reason":"duplicate","of":"m012"},
   {"key":"slug#3","reason":"other","note":"理由"}]
記録は data/discarded.jsonl（追記専用）。その語義の骨組みが data/pending/ にあれば消す。
"""
import argparse
import json
from pathlib import Path

import ledger as lg


def check_triage(root, entries):
    """triage の誤りを全部集めて返す（1件でもあれば何も変えない）。"""
    errors = []
    meanings = {m["id"]: m for d in (lg.meanings_dir(root), lg.pending_dir(root)) for m in lg.load_meanings(d)}
    logged = {r["key"] for r in lg.read_discarded(root)}
    used = set()
    for m in meanings.values():
        if not lg.text_errors(m):
            used |= lg.cited_keys(m)
    for e in entries:
        key = e.get("key", "")
        try:
            lg.parse_key(key)
        except ValueError as x:
            errors.append(str(x))
            continue
        if key in logged:
            continue
        if e.get("reason") not in lg.REASONS:
            errors.append(f"{key}: reason は {'/'.join(lg.REASONS)} のどれか")
        elif e["reason"] == "duplicate":
            of = meanings.get(e.get("of"))
            if of is None or of["source"] == key:
                errors.append(f"{key}: duplicate は、別の意味の ID を of に書く")
        elif not e.get("note"):
            errors.append(f"{key}: {e['reason']} は note に理由を書く")
        if key in used:
            errors.append(f"{key}: 完成した意味が使っている")
        elif lg.find_sense(root, key) is None:
            errors.append(f"{key}: 在庫に無い")
    return errors


def consume(root, entries=(), dry_run=False):
    root = Path(root)
    errors = check_triage(root, entries)
    if errors:
        raise ValueError("\n".join(errors))
    logged = {r["key"] for r in lg.read_discarded(root)}
    discard, lines, skeletons = [], [], []
    for e in entries:
        key = e["key"]
        discard.append(key)
        for f in lg.meaning_files(lg.pending_dir(root)):
            m = lg.read_json(f)
            if m["source"] == key and lg.text_errors(m):
                skeletons.append(f)
        if key in logged:
            continue
        logged.add(key)
        found = lg.find_sense(root, key)
        row = {"key": key, "reason": e["reason"], "gloss_en": found[1].get("gloss_en")}
        row.update({k: e[k] for k in ("of", "note") if e.get(k)})
        lines.append(json.dumps(row, ensure_ascii=False))
    used = set()
    for d in (lg.meanings_dir(root), lg.pending_dir(root)):
        for m in lg.load_meanings(d):
            if not lg.text_errors(m):
                used |= lg.cited_keys(m)
    removed = lg.remove_senses(root, used | set(discard), dry_run=dry_run)
    if not dry_run:
        if lines:
            with lg.discarded_path(root).open("a", encoding="utf-8") as f:
                f.write("".join(x + "\n" for x in lines))
        for f in set(skeletons):
            f.unlink()
    return {"removed": removed, "logged": len(lines), "skeletons": sorted(f.name for f in set(skeletons))}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(lg.ROOT))
    ap.add_argument("--triage")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    entries = lg.read_json(a.triage) if a.triage else []
    try:
        r = consume(a.root, entries, a.dry_run)
    except ValueError as e:
        print(f"ERROR {e}")
        return 1
    for key in r["removed"]:
        print(f"removed {key}")
    for name in r["skeletons"]:
        print(f"骨組みを削除 {name}")
    print(f"done: 語義={len(r['removed'])} 記録={r['logged']} 骨組み={len(r['skeletons'])}{'（dry-run）' if a.dry_run else ''}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
