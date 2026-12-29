#!/usr/bin/env python3
"""進行中の束（open な PR）があるかを調べる（gh が要る。標準ライブラリのみ）。

  uv run python3 scripts/pipeline/open_batches.py             # 始める前
  uv run python3 scripts/pipeline/open_batches.py --mine 41   # 自分の draft PR を作った直後

束の PR と見なすもの（どれか1つ）: タイトルが `meanings:` で始まる・ブランチが meanings/ で始まる・
data/meanings/・data/pending/・data/words/ を変えている。ブランチ名を自由に選べない環境でも効くようにするため。
--mine は、自分より番号の小さい束の PR だけを相手にする（同時に始めたら先に作ったほうが残る）。
終了コード: 0 = 進めてよい / 1 = 別の束が進行中 / 2 = 調べられない（始めない）。
"""
import argparse
import json
import subprocess

DATA = ("data/meanings/", "data/pending/", "data/words/")


def is_batch(pr):
    return (pr["title"].startswith("meanings:") or pr["headRefName"].startswith("meanings/")
            or any(f["path"].startswith(DATA) for f in pr.get("files") or []))


def blockers(prs, mine=None):
    return [p for p in prs if is_batch(p) and (mine is None or p["number"] < mine)]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mine", type=int)
    a = ap.parse_args(argv)
    try:
        out = subprocess.run(["gh", "pr", "list", "--state", "open", "--limit", "100", "--json",
                              "number,title,headRefName,updatedAt,files"],
                             capture_output=True, text=True, encoding="utf-8", timeout=60, check=True).stdout
        found = blockers(json.loads(out), a.mine)
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        print(f"ERROR 調べられない: {str(e)[:200]}")
        return 2
    for p in found:
        print(f"進行中 #{p['number']} {p['headRefName']} 更新={p['updatedAt']} {p['title']}")
    print(f"done: 進行中={len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    raise SystemExit(main())
