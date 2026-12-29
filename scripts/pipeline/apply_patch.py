#!/usr/bin/env python3
"""骨組み data/pending/mNNN.json に、書いた patch（domain・broader・gloss・example・words）を流し込む。

patch は JSON（1意味の object か、その配列）。形と書き方は docs/patch-rules.md。複数ファイルを渡せる。
先に全部の patch を検査し、1件でも誤りがあれば何も書かない。
語は [word, article, gender, plural, pluralArticle, tier] の配列。tier が near の語は7番目に
{"gloss_en":…, "example":…}（性の独立判定に渡す専用の定義と例文）。
words は言語ごとに全部の語を書く（骨組みの語を置き換える）。骨組みに同じ語があれば source を引き継ぎ、
無ければ "llm"。checked は false、evidence は空（finalize_evidence.py が付ける）。性の確定・レビューの済み印も消える。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/apply_patch.py PATCH.json … [--check]
"""
import argparse
import re

import ledger as lg

ARTICLE_REQUIRED = ("fr", "de", "es", "it", "pt", "ar")
DOMAINS = lg.vm.load_schema()["properties"]["domain"]["enum"]


def patch_errors(p):
    errors = []
    if p.get("domain") not in DOMAINS:
        errors.append(f"domain は {' '.join(DOMAINS)} のどれか")
    if not (p.get("broader") or {}).get("ja") or not (p.get("broader") or {}).get("en"):
        errors.append("broader.ja と broader.en が要る")
    for l in lg.LANGS:
        words = p.get("words", {}).get(l)
        if words is None:
            errors.append(f"words.{l} が無い（語が無ければ []）")
            continue
        gloss, example = p.get("gloss", {}).get(l), p.get("example", {}).get(l)
        if not gloss or not example:
            errors.append(f"{l}: gloss と example が要る")
            continue
        if any(len(w) < 6 or w[5] not in ("same", "near", "related") for w in words):
            errors.append(f"{l}: 語は [word, article, gender, plural, pluralArticle, tier]")
            continue
        marked = re.findall(r"\*\*(.+?)\*\*", example)
        if words and (not marked or any(m not in [w[0] for w in words] for m in marked)):
            errors.append(f"{l}: example の **…** は words の語と完全一致させる")
        if words and not any(w[5] == "same" for w in words):
            errors.append(f"{l}: same の語が1つも無い")
        for w in words:
            if w[5] == "near" and not (len(w) > 6 and w[6].get("gloss_en") and w[6].get("example")):
                errors.append(f"{l} {w[0]}: near は7番目に gloss_en と example")
            if l in ARTICLE_REQUIRED and not w[1] and not (w[3] is None and w[4]):
                errors.append(f"{l} {w[0]}: 冠詞が無い")
            if l in ("fr", "de", "es", "it", "pt", "ar") and w[3] and not w[4]:
                errors.append(f"{l} {w[0]}: 複数形があるのに複数冠詞が無い")
            if l in ("ja", "zh") and (w[1] or w[3]):
                errors.append(f"{l} {w[0]}: ja・zh に冠詞と複数形は無い")
    return errors


def apply(root, patches, check_only=False):
    errors, out = [], []
    for p in patches:
        f = lg.pending_dir(root) / f"{p.get('id')}.json"
        if not f.is_file():
            errors.append(f"{p.get('id')}: data/pending/ に骨組みが無い")
            continue
        errs = patch_errors(p)
        if errs:
            errors += [f"{p['id']}: {e}" for e in errs]
            continue
        d = lg.read_json(f)
        d.pop("stage", None)  # 語を書き直したら性の確定とレビューはやり直し
        old = {(l, w["word"]): w["source"] for l in lg.LANGS for w in d["words"][l]}
        d.update(domain=p["domain"], broader=p["broader"],
                 gloss={l: p["gloss"][l] for l in lg.LANGS}, example={l: p["example"][l] for l in lg.LANGS})
        d["words"] = {l: [{"word": w, "article": a, "gender": g, "plural": pl, "pluralArticle": pa, "tier": t,
                           "checked": False, "evidence": [], "source": old.get((l, w), "llm")}
                          for w, a, g, pl, pa, t in (x[:6] for x in p["words"][l])] for l in lg.LANGS}
        errs = lg.text_errors(d)
        errors += [f"{p['id']}: {e}" for e in errs]
        out.append((f, d))
    if not errors and not check_only:
        for f, d in out:
            lg.write_json(f, d)
    return errors


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("patches", nargs="+")
    ap.add_argument("--root", default=str(lg.ROOT))
    ap.add_argument("--check", action="store_true", help="検査だけ（書かない）")
    a = ap.parse_args(argv)
    patches = []
    for path in a.patches:
        data = lg.read_json(path)
        patches += data if isinstance(data, list) else [data]
    errors = apply(a.root, patches, a.check)
    for e in errors:
        print(f"ERROR {e}")
    print(f"done: patch={len(patches)} errors={len(errors)}{'（書いていない）' if errors or a.check else ''}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
