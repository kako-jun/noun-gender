#!/usr/bin/env python3
"""在庫と意味ファイルのつじつまを検査する（CI）。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_queue.py

- 在庫の語ファイルの形（空のファイルが残っていない）
- data/meanings/ と data/pending/ で id・source が重ならない
- data/pending/ は文章・語・性の確定・レビューまで済んでいる（書きかけをコミットしない）。data/meanings/ に作業の印が無い
- 使った語義・意味にしないと記録した語義が在庫に残っていない
- data/discarded.jsonl の形
"""
import argparse

import ledger as lg


def check(root):
    errors = []
    for f in lg.queue_files(root):
        try:
            d = lg.read_json(f)
            if not isinstance(d["en"], str) or f.parent.name != f.stem[0]:
                errors.append(f"{f.name}: en か置き場所が違う")
            if any(not isinstance(s["id"], int) or not s["gloss_en"] for s in d["senses"]):
                errors.append(f"{f.name}: senses の形が違う")
            if any(t is not None and not isinstance(t, str) for t in d["draft_senses"]):
                errors.append(f"{f.name}: draft_senses の形が違う")
            if not lg.remaining(d, f.stem):
                errors.append(f"{f.name}: 語義が残っていないファイル（消す）")
        except (ValueError, KeyError, TypeError) as e:
            errors.append(f"{f.name}: 読めない: {e!r}")
    ids, sources, used = {}, {}, {}
    for directory in (lg.meanings_dir(root), lg.pending_dir(root)):
        for f in lg.meaning_files(directory):
            m = lg.read_json(f)
            where = f"{directory.name}/{f.name}"
            for table, value, label in ((ids, m["id"], "id"), (sources, m["source"], "source")):
                if value in table:
                    errors.append(f"{where}: {label} {value} が {table[value]} と重複")
                table.setdefault(value, where)
            if directory == lg.pending_dir(root):
                errors += [f"{where}: {e}" for e in lg.text_errors(m)]
                errors += [f"{where}: {s} が済んでいない" for s in lg.STAGES if s not in m.get("stage", [])]
            elif "stage" in m:
                errors.append(f"{where}: 公開する意味に stage は残さない（promote.py が落とす）")
            for key in lg.cited_keys(m):
                used.setdefault(key, where)
    for i, row in enumerate(lg.read_discarded(root), 1):
        if row.get("reason") not in lg.REASONS or not row.get("key"):
            errors.append(f"discarded.jsonl {i} 行目: key か reason が違う")
            continue
        if row["key"] in used:
            errors.append(f"{row['key']}: 意味にしないと記録したのに {used[row['key']]} が使っている")
        used.setdefault(row["key"], "discarded.jsonl")
    for key, where in sorted(used.items()):
        try:
            if lg.find_sense(root, key) is not None:
                errors.append(f"{key}: {where} が使った語義が在庫に残っている（consume.py を実行する）")
        except ValueError as e:
            errors.append(f"{where}: {e}")
    return errors


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(lg.ROOT))
    errors = check(ap.parse_args(argv).root)
    for e in errors:
        print(f"ERROR {e}")
    print(f"checked queue: {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
