#!/usr/bin/env python3
"""codex(OpenAI) に名詞の性を独立に判定させ、他の判定と突き合わせる。標準ライブラリのみ。

  uv run python3 codex_gender.py ask INPUT.json OUT.json [--batch 40] [--model M]
  uv run python3 codex_gender.py compare CODEX.json OTHER.json [--out REPORT.json]

codex に渡すのは 語・言語・意味の定義・例文 だけ（id すら渡さず、連番 n を使う）。
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

ALLOWED = {
    "fr": {"m", "f", "mf"}, "es": {"m", "f", "mf"}, "it": {"m", "f", "mf"},
    "pt": {"m", "f", "mf"}, "ar": {"m", "f", "mf"}, "hi": {"m", "f", "mf"},
    "de": {"m", "f", "n", "mf"}, "ru": {"m", "f", "n", "mf"},
}
GENDERS = ["m", "f", "n", "mf", "unknown"]
CONF = ["high", "medium", "low"]
LANG_NAMES = {"fr": "French", "de": "German", "es": "Spanish", "it": "Italian",
              "pt": "Portuguese", "ru": "Russian", "ar": "Arabic", "hi": "Hindi"}

# codex に返させる形。OpenAI の structured output 仕様に合わせ、根は object・全キー required。
SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["items"],
    "properties": {"items": {"type": "array", "items": {
        "type": "object",
        "additionalProperties": False,
        "required": ["n", "gender", "plural_only", "confidence", "reason"],
        "properties": {
            "n": {"type": "integer"},
            "gender": {"type": "string", "enum": GENDERS},
            "plural_only": {"type": "boolean"},
            "confidence": {"type": "string", "enum": CONF},
            "reason": {"type": "string"},
        }}}},
}

INSTRUCTION = (
    "You are a lexicographer. Below is a numbered list of nouns, each with a language, "
    "the headword (without article), an English definition of the intended sense, and an example sentence. "
    "For each item, give the grammatical gender of the word IN THAT SENSE, from dictionary knowledge. "
    "Answer with gender: m, f, n (neuter; only German/Russian), mf (same form for both genders, "
    "gender depends on the person referred to), or unknown if you are not able to tell. "
    "Set plural_only true for nouns that exist only in the plural. "
    "Add confidence (high/medium/low) and a short reason (one sentence, in English). "
    "Do not use tools or files; answer only from knowledge. "
    "Return every item exactly once, using the same number n."
)

MAX_RETRY = 2
TIMEOUT = 300


class CodexUnavailable(RuntimeError):
    pass


def validate_input(items):
    if not isinstance(items, list):
        raise ValueError("input must be a JSON array")
    seen = set()
    for it in items:
        for k in ("id", "lang", "word", "gloss_en", "example"):
            if k not in it:
                raise ValueError(f"missing key {k}: {it}")
        if it["lang"] not in ALLOWED:
            raise ValueError(f"unsupported lang {it['lang']}: {it['id']}")
        if it["id"] in seen:
            raise ValueError(f"duplicate id {it['id']}")
        seen.add(it["id"])


def split_batches(items, size):
    if size < 1:
        raise ValueError("batch must be >= 1")
    return [items[i:i + size] for i in range(0, len(items), size)]


def build_prompt(batch):
    """送るのは lang・word・gloss_en・example だけ。id・他の判定は含めない。"""
    lines = [INSTRUCTION, ""]
    for n, it in enumerate(batch, 1):
        lines.append(f"{n}. language={LANG_NAMES[it['lang']]}; word={it['word']}; "
                     f"definition={it['gloss_en']}; example={it['example']}")
    return "\n".join(lines)


def check_result(batch, data):
    """codex の返答を検査して {n: row} を返す。形が壊れていれば ValueError。"""
    if not isinstance(data, dict) or not isinstance(data.get("items"), list):
        raise ValueError("no items")
    rows = {}
    for r in data["items"]:
        n = r.get("n")
        if not isinstance(n, int) or not 1 <= n <= len(batch) or n in rows:
            raise ValueError(f"bad or duplicate n: {n}")
        if r.get("gender") not in GENDERS or r.get("confidence") not in CONF \
                or not isinstance(r.get("plural_only"), bool):
            raise ValueError(f"bad fields at n={n}")
        rows[n] = r
    if len(rows) != len(batch):
        raise ValueError(f"expected {len(batch)} items, got {len(rows)}")
    return rows


def finalize(item, r):
    g = r["gender"]
    status = "ok"
    if g == "unknown":
        status = "unknown"
    elif g not in ALLOWED[item["lang"]]:
        status = "invalid"
    return {"id": item["id"], "lang": item["lang"], "word": item["word"],
            "gender": g, "plural_only": r["plural_only"], "confidence": r["confidence"],
            "reason": r["reason"], "status": status}


def run_codex(prompt, model, tmp_root):
    """空の一時ディレクトリで codex exec を1回呼び、最終メッセージの JSON を返す。"""
    exe = shutil.which("codex")
    if not exe:
        raise CodexUnavailable("codex が PATH にありません")
    work = tempfile.mkdtemp(prefix="cg-", dir=tmp_root)  # 空ディレクトリ（repo の情報を見せない）
    schema_path = os.path.join(tmp_root, "schema.json")
    last = os.path.join(tmp_root, "last.txt")
    if os.path.exists(last):
        os.remove(last)
    cmd = [exe, "exec", "--ephemeral", "--skip-git-repo-check", "-s", "read-only",
           "--ignore-user-config", "--ignore-rules", "-C", work,
           "--output-schema", schema_path, "-o", last]
    if model:
        cmd += ["-m", model]
    cmd.append("-")  # プロンプトは stdin から
    try:
        p = subprocess.run(cmd, input=prompt, capture_output=True, text=True,
                           timeout=TIMEOUT, cwd=work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    err = (p.stderr or "") + (p.stdout or "")
    if p.returncode != 0:
        low = err.lower()
        if any(s in low for s in ("login", "unauthorized", "401", "auth", "not logged")):
            raise CodexUnavailable("codex の認証切れの可能性（`codex login` が必要）: " + err.strip()[-300:])
        raise RuntimeError(f"codex exit {p.returncode}: {err.strip()[-300:]}")
    if not os.path.exists(last):
        raise RuntimeError("no last message")
    with open(last, encoding="utf-8") as f:
        return json.loads(f.read())


def cmd_ask(a):
    with open(a.input, encoding="utf-8") as f:
        items = json.load(f)
    validate_input(items)
    batches = split_batches(items, a.batch)
    out, counts = [], {"ok": 0, "unknown": 0, "invalid": 0, "error": 0}
    with tempfile.TemporaryDirectory(prefix="codex-gender-") as tmp:
        with open(os.path.join(tmp, "schema.json"), "w") as f:
            json.dump(SCHEMA, f)
        done = 0
        for bi, batch in enumerate(batches, 1):
            prompt = build_prompt(batch)
            rows, last_err, t0 = None, "", time.time()
            for attempt in range(MAX_RETRY + 1):
                try:
                    rows = check_result(batch, run_codex(prompt, a.model, tmp))
                    break
                except CodexUnavailable as e:
                    print(f"error: {e}", file=sys.stderr)
                    sys.exit(2)
                except (RuntimeError, ValueError, subprocess.TimeoutExpired, json.JSONDecodeError) as e:
                    last_err = f"{type(e).__name__}: {e}"
                    print(f"  batch {bi} attempt {attempt + 1} failed: {last_err}", file=sys.stderr)
            for n, it in enumerate(batch, 1):
                if rows is None:
                    res = {"id": it["id"], "lang": it["lang"], "word": it["word"], "gender": None,
                           "plural_only": None, "confidence": None, "reason": last_err, "status": "error"}
                else:
                    res = finalize(it, rows[n])
                counts[res["status"]] += 1
                out.append(res)
            done += len(batch)
            print(f"{done}/{len(items)} ({time.time() - t0:.1f}s)", flush=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"done: asked={len(items)} ok={counts['ok']} unknown={counts['unknown']} "
          f"invalid={counts['invalid']} error={counts['error']}")


def compare_rows(codex, other):
    """codex: ask の出力。other: [{"id","gender"}]。分類して返す。"""
    om = {r["id"]: r for r in other}
    rep = {"agree": [], "disagree": [], "codex_unknown": [], "missing": []}
    for c in codex:
        o = om.get(c["id"])
        if c.get("status") in ("unknown", "invalid", "error") or c.get("gender") in (None, "unknown"):
            rep["codex_unknown"].append({"id": c["id"], "lang": c["lang"], "word": c["word"],
                                         "status": c.get("status")})
        elif o is None or not o.get("gender"):
            rep["missing"].append({"id": c["id"], "lang": c["lang"], "word": c["word"]})
        elif o["gender"] == c["gender"]:
            rep["agree"].append(c["id"])
        else:
            rep["disagree"].append({"id": c["id"], "word": c["word"], "lang": c["lang"],
                                    "codex": c["gender"], "other": o["gender"],
                                    "confidence": c["confidence"], "reason": c["reason"]})
    return rep


def agree_rate_by_lang(codex, rep):
    lang = {c["id"]: c["lang"] for c in codex}
    stat = {}
    for i in rep["agree"]:
        stat.setdefault(lang[i], [0, 0])[0] += 1
    for d in rep["disagree"]:
        stat.setdefault(d["lang"], [0, 0])
    for k in stat:
        a = stat[k][0]
        stat[k][1] = a + sum(1 for d in rep["disagree"] if d["lang"] == k)
    return {k: {"agree": v[0], "compared": v[1], "rate": round(v[0] / v[1], 3) if v[1] else None}
            for k, v in sorted(stat.items())}


def consensus(codex=None, claude=None, wiktionary=None):
    """3者の性（なければ None）の多数決。
    戻り値 (性 or None, 種別): unanimous 全員一致 / majority 2対1 / split 全員バラバラ / insufficient 2者未満。"""
    votes = [v for v in (codex, claude, wiktionary) if v and v != "unknown"]
    if len(votes) < 2:
        return (votes[0] if votes else None, "insufficient")
    top = max(set(votes), key=votes.count)
    n = votes.count(top)
    if n == len(votes):
        return (top, "unanimous")
    if n >= 2:
        return (top, "majority")
    return (None, "split")


def cmd_compare(a):
    with open(a.codex, encoding="utf-8") as f:
        codex = json.load(f)
    with open(a.other, encoding="utf-8") as f:
        other = json.load(f)
    rep = compare_rows(codex, other)
    rates = agree_rate_by_lang(codex, rep)
    for d in rep["disagree"]:
        print(f"DISAGREE {d['id']} [{d['lang']}] {d['word']}: codex={d['codex']}({d['confidence']}) "
              f"other={d['other']} -- {d['reason']}")
    rep["rates"] = rates
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rep, f, ensure_ascii=False, indent=1)
    langs = " ".join(f"{k}={v['agree']}/{v['compared']}" for k, v in rates.items())
    print(f"done: agree={len(rep['agree'])} disagree={len(rep['disagree'])} "
          f"codex_unknown={len(rep['codex_unknown'])} missing={len(rep['missing'])} | {langs}")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("ask")
    p.add_argument("input")
    p.add_argument("out")
    p.add_argument("--batch", type=int, default=40)
    p.add_argument("--model")
    p.set_defaults(fn=cmd_ask)
    p = sub.add_parser("compare")
    p.add_argument("codex")
    p.add_argument("other")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_compare)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
