#!/usr/bin/env python3
"""base と比べて、データが黙って失われたり上書きされたりしていないかを検査する（PR の CI とマージ直前）。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_diff.py --base origin/main

- 在庫から消えた語義は、data/meanings/・data/pending/ の source か data/discarded.jsonl にある
- 在庫の語義は消すだけ（書き換え・追加をしない。語ファイルも増やさない）
- 公開済みの data/meanings/ と art/ は変えない・消さない
- data/pending/ の意味の source は書き換えない
- data/pending/ から消えた意味は、data/meanings/ へ移ったか、記録して捨てた
- data/discarded.jsonl は追記だけ
人が意図して直す PR は、人が PR にラベル manual-data-edit を付ける（CI は指摘を出すだけで通す。自動マージはしない）。
base にこの道具が無いとき（導入の PR）は検査しない。--force で検査する。
"""
import argparse
import json
import subprocess

import ledger as lg


def git(root, *args):
    return subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=root, capture_output=True,
                          text=True, encoding="utf-8", check=True).stdout


def senses_of(data, slug):
    out = {f"{slug}#{s['id']}": s for s in data.get("senses", [])}
    out.update({f"{slug}#d{n}": t for n, t in enumerate(data.get("draft_senses", []), 1) if t is not None})
    return out


def check(root, base):
    root = lg.Path(root)
    errors = []
    cited = {}
    for d in (lg.meanings_dir(root), lg.pending_dir(root)):
        for m in lg.load_meanings(d):
            for key in lg.cited_keys(m):
                cited[key] = m["id"]
    discarded = {r["key"] for r in lg.read_discarded(root)}
    lines = git(root, "diff", "--name-status", "--no-renames", base, "--", "data", "art").splitlines()
    for line in lines:
        status, path = line.split("\t", 1)
        if status == "A":
            if path.startswith("data/words/"):
                errors.append(f"{path}: 在庫に語ファイルが増えた")
            continue
        before = lambda: git(root, "show", f"{base}:{path}")
        if path.startswith("data/words/"):
            slug = lg.Path(path).stem
            old = senses_of(json.loads(before()), slug)
            new = senses_of(lg.read_json(root / path), slug) if status != "D" else {}
            for key, sense in old.items():
                if key not in new:
                    if key not in cited and key not in discarded:
                        errors.append(f"{key}: 在庫から消えたのに、意味の source にも記録にも無い")
                elif new[key] != sense:
                    errors.append(f"{key}: 在庫の語義が書き換わった")
            errors += [f"{key}: 在庫に語義が増えた" for key in new if key not in old]
        elif path.startswith(("data/meanings/m", "art/")):
            errors.append(f"{path}: 公開済みのものを{'消した' if status == 'D' else '書き換えた'}")
        elif path.startswith("data/pending/m") and status != "D":
            old_source, new_source = json.loads(before())["source"], lg.read_json(root / path)["source"]
            if old_source != new_source:
                errors.append(f"{path}: source が {old_source} から {new_source} に書き換わった")
        elif path.startswith("data/pending/m"):
            old = json.loads(before())
            moved = lg.meanings_dir(root) / lg.Path(path).name
            if not (moved.is_file() and lg.read_json(moved)["source"] == old["source"]) and old["source"] not in discarded:
                errors.append(f"{path}: 挿絵待ちの意味が、公開にも記録にも移らず消えた")
        elif path == "data/discarded.jsonl":
            now = lg.discarded_path(root).read_text(encoding="utf-8") if status != "D" else ""
            if not now.startswith(before()):
                errors.append(f"{path}: 追記以外の変更がある")
    return errors


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(lg.ROOT))
    ap.add_argument("--base", required=True)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--allow", default="false", help="true なら指摘を出すだけで通す（CI がラベルから渡す）")
    a = ap.parse_args(argv)
    if not a.force and not git(a.root, "ls-tree", a.base, "--", "scripts/pipeline/ledger.py").strip():
        print("base に pipeline が無いので検査しない（導入の PR）")
        return 0
    errors = check(a.root, a.base)
    for e in errors:
        print(f"ERROR {e}")
    print(f"checked diff: {len(errors)} errors{'（manual-data-edit により通す）' if errors and a.allow == 'true' else ''}")
    return 1 if errors and a.allow != "true" else 0


if __name__ == "__main__":
    raise SystemExit(main())
