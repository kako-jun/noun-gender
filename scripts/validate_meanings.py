#!/usr/bin/env python3
"""意味ファイル（data/meanings/mNNN.json）の検査。形は data/schema/meaning.schema.json（暫定）。

実行:
    uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py            # data/meanings/ の全部
    uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py PATH ...   # ファイルやディレクトリを指定
    ... --strict                                                                      # 警告があれば終了コード 1

検査すること（エラー）:
    - JSON として読める・schema に合う（必須欄・11言語の網羅）
    - ファイル名が {id}.json・id と art の対応・id の重複なし・source の重複なし
    - 性の許容値（ja en zh は —、fr es it pt ar hi は m f mf、de ru は m f n mf）
    - 冠詞と性の整合（de・fr・es・pt の定冠詞のうち確かなもの）
    - 同じ意味・同じ言語での語の重複なし
    - 文字種（ja・zh・ru・ar・hi は各自の文字だけ。en fr de es it pt はラテン文字）
    - example が非 null なら見出し語を ** で囲む
警告:
    - 語が1つも無い言語がある（語が無い言語は空のままでよい）

終了コード: 0 = エラーなし / 1 = エラーあり（--strict なら警告も）/ 2 = 検査できなかった
"""

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "data" / "schema" / "meaning.schema.json"
MEANINGS_DIR = ROOT / "data" / "meanings"

LANGS = ["ja", "en", "zh", "fr", "de", "es", "it", "pt", "ru", "ar", "hi"]

GENDER_ALLOWED = {
    "ja": {"—"},
    "en": {"—"},
    "zh": {"—"},
    "fr": {"m", "f", "mf"},
    "es": {"m", "f", "mf"},
    "it": {"m", "f", "mf"},
    "pt": {"m", "f", "mf"},
    "ar": {"m", "f", "mf"},
    "hi": {"m", "f", "mf"},
    "de": {"m", "f", "n", "mf"},
    "ru": {"m", "f", "n", "mf"},
}

# 定冠詞のうち、性が一意に決まるものだけ（l'・lo・il・un など迷うものは検査しない）。mf はどの冠詞でもよい。
ARTICLE_GENDER = {
    "de": {"der": {"m"}, "die": {"f"}, "das": {"n"}},
    "fr": {"le": {"m"}, "la": {"f"}},
    "es": {"el": {"m"}, "la": {"f"}},
    "pt": {"o": {"m"}, "a": {"f"}},
}

LATIN = r"A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ"
CHAR_RE = {
    "ja": re.compile(r"^[぀-ヿ㐀-鿿ー々 ・]+$"),
    "zh": re.compile(r"^[㐀-鿿 ]+$"),
    "ru": re.compile(r"^[Ѐ-ӿ \-]+$"),
    "ar": re.compile(r"^[؀-ۿ ‌]+$"),
    "hi": re.compile(r"^[ऀ-ॿ ‌‍]+$"),
}
for _l in ("en", "fr", "de", "es", "it", "pt"):
    CHAR_RE[_l] = re.compile(rf"^[{LATIN}][{LATIN} \-'’]*$")


def load_schema():
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def check_meaning(data, filename, validator):
    """1意味のエラー（文字列の一覧）と警告を返す。"""
    errors, warnings = [], []
    for e in sorted(validator.iter_errors(data), key=lambda x: list(x.absolute_path)):
        path = "/".join(str(p) for p in e.absolute_path) or "(root)"
        errors.append(f"schema: {path}: {e.message[:120]}")
    if errors:
        return errors, warnings  # 形が壊れていれば以降の検査は意味がない

    mid = data["id"]
    if filename is not None and filename != f"{mid}.json":
        errors.append(f"ファイル名 {filename} が id {mid} と一致しない")
    if data["art"] != f"{mid}.webp":
        errors.append(f"art {data['art']} が id {mid} と対応しない（{mid}.webp のはず）")

    for lang in LANGS:
        words = data["words"][lang]
        if not words:
            warnings.append(f"{lang}: 語が無い")
        seen = set()
        for i, w in enumerate(words):
            where = f"words.{lang}[{i}]({w['word']})"
            g = w["gender"]
            if g not in GENDER_ALLOWED[lang]:
                errors.append(f"{where}: {lang} の gender に {g!r} は使えない（許容 {sorted(GENDER_ALLOWED[lang])}）")
            art = w["article"]
            if art is not None and lang in ARTICLE_GENDER and g != "mf":
                allowed = ARTICLE_GENDER[lang].get(art.lower())
                if allowed is not None and g not in allowed:
                    errors.append(f"{where}: 冠詞 {art!r} と gender {g!r} が合わない")
            if art is not None and lang in ("ja", "en", "zh", "ru", "ar", "hi") and lang != "ar":
                errors.append(f"{where}: {lang} に冠詞は付けない")
            if not CHAR_RE[lang].match(unicodedata.normalize("NFC", w["word"])):
                errors.append(f"{where}: {lang} の語に使えない文字が混ざっている")
            if w["word"] in seen:
                errors.append(f"{where}: 同じ言語に同じ語が重複")
            seen.add(w["word"])
            # checked:true の条件。性のある言語は独立の根拠が2つ以上、性の無い言語（ja en zh）は1つ以上
            if w["checked"]:
                need = 1 if lang in ("ja", "en", "zh") else 2
                if len(w.get("evidence", [])) < need:
                    errors.append(f"{where}: checked:true には evidence が {need} つ以上要る")

    ex = data["example"]
    for lang in LANGS:
        if ex[lang] is not None:
            marked = re.findall(r"\*\*(.+?)\*\*", ex[lang])
            if not marked:
                errors.append(f"example.{lang}: 見出し語が ** で囲まれていない")
            elif data["words"][lang] and not any(m in {w["word"] for w in data["words"][lang]} for m in marked):
                errors.append(f"example.{lang}: ** の中が words のどの語とも一致しない")
    return errors, warnings


def collect_files(paths):
    files = []
    for p in paths:
        p = Path(p)
        if p.is_dir():
            files.extend(sorted(p.glob("*.json")))
        else:
            files.append(p)
    return files


def run(paths, strict=False, out=print):
    from jsonschema import Draft202012Validator

    validator = Draft202012Validator(load_schema())
    files = collect_files(paths)
    n_err = n_warn = 0
    ids, sources = {}, {}
    for f in files:
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            out(f"ERROR {f.name}: 読めない: {e}")
            n_err += 1
            continue
        errors, warnings = check_meaning(data, f.name, validator)
        if not errors:
            mid, src = data["id"], data["source"]
            if mid in ids:
                errors.append(f"id {mid} が {ids[mid]} と重複")
            ids.setdefault(mid, f.name)
            if src in sources:
                errors.append(f"source {src} が {sources[src]} と重複")
            sources.setdefault(src, f.name)
        for e in errors:
            out(f"ERROR {f.name}: {e}")
        for w in warnings:
            out(f"WARN  {f.name}: {w}")
        n_err += len(errors)
        n_warn += len(warnings)
    out(f"checked {len(files)} files: {n_err} errors, {n_warn} warnings")
    return 1 if n_err or (strict and n_warn) else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="*", help="ファイルかディレクトリ（既定 data/meanings/）")
    ap.add_argument("--strict", action="store_true", help="警告があれば終了コード 1")
    args = ap.parse_args(argv)
    paths = args.paths or [MEANINGS_DIR]
    for p in paths:
        if not Path(p).exists():
            print(f"パスが無い: {p}", file=sys.stderr)
            return 2
    return run(paths, strict=args.strict)


if __name__ == "__main__":
    sys.exit(main())
