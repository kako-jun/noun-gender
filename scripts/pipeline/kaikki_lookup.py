#!/usr/bin/env python3
"""kaikki.org（Wiktionary 抽出）から語1つぶんだけ取り、名詞の性・複数形・意味(gloss)を表示する。

言語別の巨大 JSONL（German 約1GB）は落とさない。kaikki.org は語ごとの JSONL を出している:
  https://kaikki.org/dictionary/{Language}/meaning/{語の1文字目}/{語の先頭2文字}/{語}.jsonl
（先頭2文字は語が1文字なら1文字。大文字小文字・文字はそのまま。URL エンコードする）。1語 5〜15KB。

使い方（標準ライブラリのみ）:
  uv run python3 kaikki_lookup.py fr:banque de:Bank hi:चमगादड़ [--cache DIR] [--json OUT.json]
  uv run python3 kaikki_lookup.py --from-patch patch.json --cache DIR --json kk_all.json   # patch の全語（約40語で15秒）
出力: 語ごとに 見出し（head_templates の expansion。性・複数形が入る）と、意味ごとの gloss・性タグ。
Wiktionary は CC BY-SA。出所は "kaikki:{lang}:{word}" と記録する。
"""
import argparse, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

LANG = {"ja": "Japanese", "en": "English", "zh": "Chinese", "fr": "French", "de": "German",
        "es": "Spanish", "it": "Italian", "pt": "Portuguese", "ru": "Russian", "ar": "Arabic", "hi": "Hindi"}
GENDER_TAG = {"masculine": "m", "feminine": "f", "neuter": "n", "common": "mf", "plural": "pl"}


def url(lang, word):
    p1, p2 = word[0], word[:2]
    path = "/".join(urllib.parse.quote(x) for x in (LANG[lang], "meaning", p1, p2, word))
    return f"https://kaikki.org/dictionary/{path}.jsonl"


def fetch(lang, word, cache):
    f = cache / f"{lang}_{word.replace('/', '_')}.jsonl" if cache else None
    if f and f.exists():
        return f.read_text(encoding="utf-8")
    try:
        with urllib.request.urlopen(url(lang, word), timeout=30) as r:
            t = r.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return ""
        raise
    if f:
        f.write_text(t, encoding="utf-8")
    return t


def summarize(lang, word, text):
    out = []
    for line in text.splitlines():
        e = json.loads(line)
        if e.get("pos") != "noun":
            continue
        head = " | ".join(h.get("expansion", "") for h in e.get("head_templates", []))
        plurals = [f["form"] for f in e.get("forms", []) if "plural" in f.get("tags", []) and "definite" not in f.get("tags", []) and f["form"] != "-"]
        genders = sorted({GENDER_TAG[t] for s in e["senses"] for t in s.get("tags", []) if t in GENDER_TAG})
        # 見出しの性記号（アラビア語などは senses に性タグが無く、ここにだけ出る）。括弧内（複数形の説明）は除く
        hg = re.findall(r"(?<=\s)(mf|m|f|n|c)(?=\s|$|,)", re.sub(r"\(.*?\)", " ", head))
        sense_g = sorted(set(genders) | {"mf" if x == "c" else x for x in hg})
        glosses = [(s["glosses"][0][:70], [t for t in s.get("tags", []) if t in GENDER_TAG]) for s in e["senses"] if s.get("glosses")]
        out.append({"lang": lang, "word": word, "head": head, "sense_genders": sense_g,
                    "plurals": plurals[:3], "glosses": glosses[:5], "source": f"kaikki:{lang}:{word}"})
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("items", nargs="*", help="lang:word")
    ap.add_argument("--from-patch", help="apply_patch.py 用の patch.json の全語を引く（シェルの sort -u は Arabic などを同一視して語を落とすので使わない）")
    ap.add_argument("--cache")
    ap.add_argument("--json")
    a = ap.parse_args()
    cache = Path(a.cache) if a.cache else None
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
    items = list(a.items)
    if a.from_patch:
        for m in json.loads(Path(a.from_patch).read_text(encoding="utf-8")):
            for lang, ws in m["words"].items():
                items += [f"{lang}:{w[0]}" for w in ws]
        items = list(dict.fromkeys(items))
    res = []
    for it in items:
        lang, word = it.split(":", 1)
        s = summarize(lang, word, fetch(lang, word, cache))
        if not s:
            print(f"NONE {lang}:{word} (kaikki に名詞の項目なし)")
        for e in s:
            print(f"{lang}:{word}  head={e['head']}  genders={e['sense_genders']}  pl={e['plurals']}")
            for g, t in e["glosses"]:
                print(f"    - {g} {t}")
        res += s
    if a.json:
        Path(a.json).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
