#!/usr/bin/env python3
"""手順3の最初の工程: 外部データ（kaikki＝Wiktionary）で、全語の性を先に取る。これが採用値になる。

data/pending/mNNN.json（--dir meanings で公開済み）か patch.jsonの性のある8言語（fr de es it pt ru ar hi）の全語について kaikki を引き、
語ごとに外部の性を決める。出力 JSON のキーは "mNNN:lang:word"。
  status=single : 名詞項目の性が1通りに決まった（external に値。性が2つ併記なら "m,f" のように入る）
  status=gloss  : 名詞項目が複数で性が割れたが、意味の英語定義と項目の gloss の語の重なりで1通りに絞れた
  status=multi  : 割れて絞れない（外部で取れなかった扱い。Claude 判定役→codex へ）
  status=wikitext: kaikki に無いが en.wiktionary の生ウィキテキストの見出しテンプレートに性が明示されていた（外部で取れた扱い）
  status=none   : kaikki に名詞項目が無い、または性タグが無い（同上）
使い方（標準ライブラリのみ。語1つ約1.5秒、--workers で並列。キャッシュあり）:
  uv run python3 external_gender.py REPO_ROOT [--ids m001,m002 | --all] --cache DIR --out ext.json [--workers 6]
  uv run python3 external_gender.py --patch patch.json --cache DIR --out ext.json     # patch 段階（apply_patch の前）
  --apply REPO_ROOT ext.json : 採用値（data の gender）が外部の性と違う語を一覧に出す。--write で書き換える（mf の語は m/f/mf のどれかなら一致扱い）
"""
import argparse, json, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kaikki_lookup import fetch, summarize, LANG

GENDERED = "fr de es it pt ru ar hi".split()
STOP = set("the a an of or and to in that for with who which is are by on at from as it its one used often usually something someone".split())


def toks(s):
    return {w for w in re.findall(r"[a-z]+", s.lower()) if len(w) > 3 and w not in STOP}


def decide(entries, ctx):
    sets = [(set(e["sense_genders"]) - {"pl"}, e) for e in entries]
    sets = [(g, e) for g, e in sets if g]
    if not sets:
        return "none", None, []
    distinct = {frozenset(g) for g, _ in sets}
    if len(distinct) == 1:
        return "single", sorted(next(iter(distinct))), [sorted(g) for g, _ in sets]
    c = toks(ctx)
    scored = sorted(((len(c & toks(" ".join(g for g, _ in e["glosses"]))), sorted(g0)) for g0, e in sets), key=lambda x: -x[0])
    if scored[0][0] > 0 and (len(scored) == 1 or scored[0][0] > scored[1][0] or scored[0][1] == scored[1][1]):
        return "gloss", scored[0][1], [sorted(g) for g, _ in sets]
    return "multi", None, [sorted(g) for g, _ in sets]


def wikitext_gender(lang, word, cache):
    """kaikki に無い語の代替: en.wiktionary の生ウィキテキストから、その言語節の名詞見出しテンプレート
    （{{xx-noun|f|…}}・{{head|xx|noun|g=f}}）の性を拾う。性が明示されていない（ar の coll/sing 等）なら None。"""
    f = cache / f"wt_{lang}_{word.replace('/', '_')}.txt"
    if f.exists():
        t = f.read_text(encoding="utf-8")
    else:
        u = "https://en.wiktionary.org/w/index.php?" + urllib.parse.urlencode({"title": word, "action": "raw"})
        try:
            t = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "noun-gender-checker/1.0 (research script)"}), timeout=30).read().decode("utf-8")
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            t = ""
        f.write_text(t, encoding="utf-8")
    m = re.search(rf"^==\s*{LANG[lang]}\s*==\s*$(.*?)(?=^==[^=]|\Z)", t, re.S | re.M)
    if not m:
        return None
    got = set()
    for tm in re.finditer(r"\{\{(" + lang + r"-[a-z-]*noun|head\|" + lang + r"\|noun[a-z ]*)([^{}]*)\}\}", m.group(1)):
        for p in tm.group(2).split("|"):
            p = p.strip()
            if p.startswith("g=") or re.match(r"g\d=", p):
                p = p.split("=", 1)[1]
            elif "=" in p:
                continue
            base = re.sub(r"-(p|an|in|pr|sg)$", "", p)
            if base in ("m", "f", "n", "c", "mf"):
                got.add("mf" if base == "c" else base)
    return sorted(got) or None


def collect(args):
    items = []
    if args.patch:
        for m in json.loads(Path(args.patch).read_text(encoding="utf-8")):
            ctx = m["gloss"]["en"]
            for l in GENDERED:
                for w in m["words"].get(l, []):
                    items.append((f"{m['id']}:{l}:{w[0]}", l, w[0], ctx))
    else:
        files = sorted((Path(args.root) / "data" / args.dir).glob("m*.json"))
        if args.ids:
            want = set(args.ids.split(","))
            files = [f for f in files if f.stem in want]
        for f in files:
            d = json.loads(f.read_text(encoding="utf-8"))
            ctx = (d["gloss"]["en"] or "") + " " + (d.get("broader") or {}).get("en", "")
            for l in GENDERED:
                for w in d["words"].get(l, []):
                    items.append((f"{d['id']}:{l}:{w['word']}", l, w["word"], ctx))
    return items


def one(it, cache):
    wid, l, w, ctx = it
    try:
        entries = summarize(l, w, fetch(l, w, cache))
    except Exception as e:  # ネットワーク失敗は none にせず error で残す
        return wid, {"status": "error", "external": None, "error": str(e)[:100]}
    st, ext, sets = decide(entries, ctx)
    if st == "none":
        try:
            g = wikitext_gender(l, w, cache)
        except Exception:
            g = None
        if g:
            return wid, {"status": "wikitext", "external": ",".join(g), "sets": [g]}
    return wid, {"status": st, "external": ",".join(ext) if ext else None, "sets": sets}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("root", nargs="?")
    ap.add_argument("--ids"); ap.add_argument("--patch"); ap.add_argument("--cache"); ap.add_argument("--out")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--dir", default="pending", choices=["pending", "meanings"])
    ap.add_argument("--apply", metavar="EXT_JSON", help="data の gender と突き合わせる（要 root）")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    if a.apply:
        ext = json.loads(Path(a.apply).read_text(encoding="utf-8"))
        n = 0
        for f in sorted((Path(a.root) / "data" / a.dir).glob("m*.json")):
            d = json.loads(f.read_text(encoding="utf-8")); ch = False
            for l in GENDERED:
                for w in d["words"].get(l, []):
                    r = ext.get(f"{d['id']}:{l}:{w['word']}")
                    if not r or r["status"] not in ("single", "gloss", "wikitext"):
                        continue
                    es = set(r["external"].split(","))
                    ok = w["gender"] in es or (w["gender"] == "mf" and es & {"m", "f", "mf"})
                    if not ok:
                        n += 1
                        print(f"DIFF {d['id']}:{l}:{w['word']} 採用={w['gender']} 外部={r['external']} ({r['status']})")
                        if a.write and len(es) == 1:
                            w["gender"] = next(iter(es)); ch = True
            if ch:
                f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"done: 外部と採用値が違う語={n}{' (性だけ書き換え。冠詞・複数冠詞は別途整合)' if a.write else ' (dry-run)'}")
        sys.exit(0)
    cache = Path(a.cache); cache.mkdir(parents=True, exist_ok=True)
    items = collect(a)
    with ThreadPoolExecutor(a.workers) as ex:
        res = dict(ex.map(lambda it: one(it, cache), items))
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    from collections import Counter
    c = Counter(r["status"] for r in res.values())
    print(f"done: 語={len(res)} " + " ".join(f"{k}={v}" for k, v in sorted(c.items())))
