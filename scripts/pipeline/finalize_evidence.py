#!/usr/bin/env python3
"""性のある8言語（fr de es it pt ru ar hi）の evidence と checked を、kako-jun 決定の順番で付ける。

順番（2026-12-16 決定）: (1) 外部データ（kaikki＝Wiktionary。external_gender.py の ext.json）で取れた性が採用値
(2) 外部で取れなかった語だけ Claude 判定役に聞く (3) その語を codex に確認させ、食い違いは一次資料で決める。
evidence の意味:
  kaikki : 外部データ（Wiktionary）で取れた性と採用値が一致した。一次資料（各言語版 Wiktionary の見出し等）で決めた語にも付ける
  claude / codex : 外部で取れなかった語の2社の判定が採用値と一致した（外部で取れた語でも hi・ar は codex の確認が付くことがある）
checked:true の条件（validate_meanings.py）: 性のある言語は `kaikki` を含む、または `claude` と `codex` の両方を含む。
ja en zh（性なし）の語は --reviewed で渡した分だけ evidence に claude が付く。

使い方:
  uv run python3 finalize_evidence.py REPO_ROOT ID,ID,…|all --ext ext.json --codex codex.json [--claude claude.json] [--primary primary.json] [--write]
  claude.json / codex.json: [{"id":"mNNN:lang:word","gender":…}]  primary.json: {"id": "m"}（一次資料で決めた性。一致すれば kaikki を付ける）
出力: 要修正（外部の性が採用値と違う）・判定待ち（外部で取れず2社が割れた・欠けた）・codex の食い違い（外部で取れた語）。
性は書き換えない（直すのは人。mf の語は答えが m/f/mf のどれかなら一致扱い）。--write で evidence/checked を書き、
data/pending/ の意味に「性の確定が済んだ」印を付ける。--mark-reviewed は「言語面レビューが済んだ」印も付ける。
--claude / --codex / --primary を省いたときは、すでに付いている claude / codex / kaikki の根拠を残す（語を書き直せば apply_patch が消す）。
「要修正」が残る意味には性の確定の済み印を付けない（付いていれば外す）。
"""
import argparse, json
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("root"); ap.add_argument("ids")
ap.add_argument("--ext", required=True); ap.add_argument("--codex"); ap.add_argument("--claude"); ap.add_argument("--primary")
ap.add_argument("--write", action="store_true")
ap.add_argument("--mark-reviewed", action="store_true")
ap.add_argument("--dir", default="pending", choices=["pending", "meanings"])
ap.add_argument("--reviewed", help="独立レビューが自然と判断した ja en zh の語の id（\"mNNN:ja:語\"）の配列。evidence に claude を付けて checked にする")
a = ap.parse_args()
load = lambda p, d: json.loads(Path(p).read_text(encoding="utf-8")) if p else d
ext = load(a.ext, {})
codex = {r["id"]: r.get("gender") for r in load(a.codex, [])}
claude = {r["id"]: r.get("gender") for r in load(a.claude, [])}
primary = load(a.primary, {})
reviewed = set(load(a.reviewed, []))
root = Path(a.root) / "data" / a.dir
files = sorted(root.glob("m*.json")) if a.ids == "all" else [root / f"{i}.json" for i in a.ids.split(",")]
n_fix = n_wait = n_cx = n_ext = n_un = 0
for f in files:
    d = json.loads(f.read_text(encoding="utf-8"))
    fix_before = n_fix
    for lang, ws in d["words"].items():
        if lang in ("ja", "en", "zh"):
            for w in ws:
                if f"{d['id']}:{lang}:{w['word']}" in reviewed:
                    w["evidence"] = sorted(set(w.get("evidence", [])) | {"claude"})
                    w["checked"] = True
            continue
        for w in ws:
            wid = f"{d['id']}:{lang}:{w['word']}"
            g = w["gender"]
            ok = (lambda x: x in ("m", "f", "mf")) if g == "mf" else (lambda x: x == g)
            r = ext.get(wid, {"status": "none"})
            ev = []
            kept = set(w.get("evidence", []))
            # 一次資料で決めた性: 今回の primary が一致するか、primary を省いて既存の kaikki がある
            by_primary = (primary.get(wid) is not None and ok(primary[wid])) if a.primary else "kaikki" in kept
            if r["status"] in ("single", "gloss", "wikitext"):
                n_ext += 1
                es = set(r["external"].split(","))
                if g in es or (g == "mf" and es & {"m", "f", "mf"}) or by_primary:
                    ev.append("kaikki")
                else:
                    n_fix += 1
                    print(f"要修正 {wid} 採用={g} 外部={r['external']}（外部の性を採用する。例外は一次資料で決めて --primary に書く）")
                if not a.codex and "codex" in kept:
                    ev.append("codex")
                elif codex.get(wid) is not None:
                    if ok(codex[wid]):
                        ev.append("codex")
                    elif codex[wid] != "unknown":
                        n_cx += 1
                        print(f"CODEX差 {wid} 採用={g}（外部={r['external']}） codex={codex[wid]} → 一次資料で決める")
            else:
                n_un += 1
                if ok(claude.get(wid)) if a.claude else "claude" in kept:
                    ev.append("claude")
                if ok(codex.get(wid)) if a.codex else "codex" in kept:
                    ev.append("codex")
                if by_primary:
                    ev.append("kaikki")
                if "kaikki" not in ev and len(ev) < 2:
                    n_wait += 1
                    print(f"判定待ち {wid} 採用={g} 外部={r['status']} claude={claude.get(wid)} codex={codex.get(wid)}")
            w["evidence"] = ev
            w["checked"] = "kaikki" in ev or {"claude", "codex"} <= set(ev)
    if a.write:
        if a.dir == "pending":
            stage = set(d.get("stage", [])) | ({"review"} if a.mark_reviewed else set())
            d["stage"] = sorted(stage | {"gender"} if n_fix == fix_before else stage - {"gender"})
        f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"done: 外部で取れた={n_ext} 外部で取れなかった={n_un} 要修正={n_fix} 判定待ち={n_wait} codex差={n_cx}{' 書き込み済み' if a.write else ' (dry-run)'}")
