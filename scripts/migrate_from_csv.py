#!/usr/bin/env python3
"""旧 CSV（data/words.csv と data/translations_{lang}.csv）から語ファイル data/words/ を作る。1回だけの移行。

規則は docs/data-model.md 7章（7.1 の読み方・つなぎ方・止める条件、7.2 の1語ごとの手順）。
PR 3 で data/words/ を作り、同じ PR で旧 CSV を消した。旧 CSV はもうリポジトリに無いので、
このスクリプトを作業ツリーのまま動かすことはない。移行の手順の記録として、テスト
（scripts/tests/test_migrate_from_csv.py。小さな CSV で動かす）と一緒に残す。

実行（旧 CSV は PR 3 の基準のコミット bd080d1 の data/ にある。取り出したディレクトリを --src に、
data/words/ の無い別のディレクトリを --root に渡す。docs/data-model.md 7章の冒頭）:
    mkdir -p /tmp/old /tmp/out && git archive bd080d1 data | tar -x -C /tmp/old
    uv run --with jsonschema==4.26.0 python3 scripts/migrate_from_csv.py --src /tmp/old/data --root /tmp/out

    --src DIR   旧 CSV のあるディレクトリ（既定は data/）
    --root DIR  語ファイルを書くリポジトリの根（既定はこのスクリプトのリポジトリ）。DIR/data/words/ に書く

動き:
    1. CSV を全部読み、7.1 と 7.2 のエラーを全部集める。
    2. 語ファイルを data/ の下の一時ディレクトリに書き、scripts/validate.py の検査を通す
       （E01〜E14。schema と 5.2 の規則）。
    3. エラーが1つも無いときだけ、一時ディレクトリを data/words/ に名前を変える。
       エラーがあれば一時ディレクトリを消し、data/words/ を作らない（ファイルを1つも残さない）。
    data/words/ がもうあるとき（シンボリックリンクも含む）と、data/ がシンボリックリンクのときと、
    data/ があってもディレクトリでない（ファイルなど）ときは、何もせずに止める
    （上書きしない。リンク先に書かない。ディレクトリでないものの下に一時ディレクトリを作ろうとしない）。

終了コード:
    0 = data/words/ を作った
    1 = エラーがあって止めた（data/words/ は作っていない）
"""

import argparse
import csv
import os
import re
import shutil
import statistics
import sys
import tempfile
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

import wordlib as wl  # noqa: E402

WORDS_COLUMNS = ["en", "meaning_en", "example_en"]
TR_COLUMNS = ["en", "translation", "gender", "meaning_translation"]
EN_RE = re.compile(r"^[a-z0-9]+(?:[ -][a-z0-9]+)*$")  # docs/data-model.md 3.1（schema の en と同じ）
RESERVED_RE = re.compile(r"^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$")  # Windows の予約名（2章）
NEUTER_LANGS = {"de", "ru"}  # n（中性）と pl（複数形だけ）を移す言語
IGNORED_COLUMNS = {"meaning_translation"}  # 読むが中身を捨てる欄（7.1）。NFC の検査もしない


@dataclass
class Row:
    file: str  # CSV のファイル名
    line: int  # CSV の行番号（見出し行が 1）
    values: dict[str, str]


@dataclass
class Stats:
    enumeration: int = 0
    example: int = 0
    no_example: int = 0
    form: int = 0
    draft_words: int = 0
    draft_total: int = 0
    plural_only: int = 0


@dataclass
class Built:
    """1語の移行の結果。"""

    slug: str
    word: dict
    enumeration: bool
    errors: list[str] = field(default_factory=list)


# ---------------------------------------------------------------- 7.1 CSV を読む

def read_table(path: Path, columns: list[str], errors: list[str]) -> list[Row] | None:
    """タブ区切りの CSV を 7.1 の読み方で読む。問題は errors に足し、欄の数が合う行だけを返す。

    ファイルが読めない・UTF-8 でない・見出し行が違うときは None（行ごとの検査をしない）。
    """
    name = path.name
    try:
        raw = path.read_bytes()
    except OSError as e:
        errors.append(f"{name}: 読めない: {e}")
        return None
    n_cr = raw.count(b"\r")
    if n_cr:
        errors.append(f"{name}: \\r を {n_cr} 個含む（改行は LF だけ）")
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as e:
        errors.append(f"{name}: UTF-8 として読めない（{e.start} バイト目）")
        return None
    rows = []
    with open(path, encoding="utf-8", newline="") as f:
        reader = csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE)
        header = next(reader, None)
        if header != columns:
            errors.append(f"{name}:1: 見出し行が {header} で、{columns} でない")
            return None
        for i, values in enumerate(reader, start=2):
            if len(values) != len(columns):
                errors.append(f"{name}:{i}: 欄の数が {len(values)} で、見出し行の {len(columns)} と違う")
                continue
            row = Row(name, i, dict(zip(columns, values)))
            for col, v in row.values.items():
                # 4章の正規形は NFC。NFC でない値をそのまま移すと canonicalize() が黙って書き換え、
                # 語ファイルが CSV と違ってしまう（例 U+212A KELVIN SIGN の K）。直さずに止める
                if col not in IGNORED_COLUMNS and unicodedata.normalize("NFC", v) != v:
                    errors.append(f"{name}:{i}: 欄 {col} の値 {ascii(v)} が NFC でない")  # ascii(): 見た目が同じ文字の違いが見えるように
            rows.append(row)
    return rows


def _duplicates(rows: list[Row], errors: list[str]) -> None:
    """同じ en の行が2つ以上あれば errors に足す。"""
    lines: dict[str, list[int]] = {}
    for r in rows:
        lines.setdefault(r.values["en"], []).append(r.line)
    for en, ls in lines.items():
        if len(ls) > 1:
            errors.append(f"{rows[0].file}: en {en!r} の行が {len(ls)} 個ある（{', '.join(map(str, ls))} 行目）")


def load_inputs(src: Path, errors: list[str]) -> tuple[list[Row], dict[str, dict[str, Row] | None]]:
    """words.csv の行と、言語ごとの {en: translations の行} を返す。7.1 のつなぎ方の問題も errors に足す。

    読めなかった translations の言語は None（その言語の「行が無い」を語ごとに出さない）。
    words.csv が読めなかったときは、translations の行ごとの「words.csv に無い」も出さない（10章の 33.）。
    words.csv に移せる語の行が1つも無いときもエラーにする（空の data/words/ を作らない）。このときも
    translations の行ごとの「words.csv に無い」は出さない（原因は words.csv の1件だけなので）。
    """
    words = read_table(src / "words.csv", WORDS_COLUMNS, errors)
    word_ens: set[str] | None = None
    if words is None:
        words = []
    elif not words:
        errors.append("words.csv: 移せる語の行が1つも無い")
    else:
        _duplicates(words, errors)
        word_ens = {r.values["en"] for r in words}
    trs: dict[str, dict[str, Row] | None] = {}
    for lang in wl.GENDER_LANGS:
        rows = read_table(src / f"translations_{lang}.csv", TR_COLUMNS, errors)
        if rows is None:
            trs[lang] = None
            continue
        _duplicates(rows, errors)
        for r in rows:
            if word_ens is not None and r.values["en"] not in word_ens:
                errors.append(f"{r.file}:{r.line}: en {r.values['en']!r} が words.csv に無い")
        trs[lang] = {}
        for r in rows:
            trs[lang].setdefault(r.values["en"], r)
    return words, trs


# ---------------------------------------------------------------- 7.2 1語ごとの手順

def is_enumeration(m: str) -> bool:
    """7.2 の 3.: 羅列型か。m は meaning_en の前後の空白を除いたもの。"""
    parts0 = m.split("; ")
    return m.endswith(".") and len(parts0) >= 3 and (len(m) < 60 or all(len(p) <= 30 for p in parts0))


def split_meaning(m: str) -> list[str]:
    """7.2 の 4.: 末尾の . を1つ取り（etc. で終わるときは取らない）、"; " で割って各部分の前後の空白を除く。"""
    if m.endswith(".") and not m.endswith("etc."):
        m = m[:-1]
    return [p.strip() for p in m.split("; ")]


def draft_senses(parts: list[str], enumeration: bool) -> list[str]:
    """7.2 の 6.: 2つ目以降の部分から、空・gloss_en と同じ・前に出たものを除く。羅列型なら空。"""
    if enumeration:
        return []
    out: list[str] = []
    for p in parts[1:]:
        if p and p != parts[0] and p not in out:
            out.append(p)
    return out


def has_headword(en: str, example: str) -> bool:
    """7.2 の 8.: 例文が見出し語を単語として含むか（W02 と同じ単語の境界の判定）。"""
    return re.search(rf"\b{re.escape(en)}(?:s|es|'s|s')?(?!\w)", example, re.IGNORECASE) is not None


def translation(lang: str, row: Row, errors: list[str]) -> dict | None:
    """7.2 の 9.: 1言語の訳。訳語が空なら None。"""
    w = row.values["translation"].strip()
    if not w:
        return None
    g = row.values["gender"]
    if g in ("m", "f") or (lang in NEUTER_LANGS and g == "n"):
        return {"word": w, "gender": g, "status": "legacy"}
    if lang in NEUTER_LANGS and g == "pl":
        return {"word": w, "plural_only": True, "status": "legacy"}
    errors.append(f"{row.file}:{row.line}: en {row.values['en']!r} の gender {g!r} は {lang} では移せない")
    return None


def build_word(row: Row, trs: dict[str, dict[str, Row] | None]) -> Built:
    """words.csv の1行から語ファイルの中身を作る（7.2 の 1.〜10.）。"""
    errors: list[str] = []
    en0 = row.values["en"]
    en = en0.lower()
    slug = wl.slug_of(en)
    where = f"{row.file}:{row.line}"
    if not EN_RE.match(en):
        errors.append(f"{where}: en {en0!r} を小文字にした {en!r} が見出し語の形（{EN_RE.pattern}）に合わない")
    elif RESERVED_RE.match(en):
        errors.append(f"{where}: en {en!r} は Windows の予約名なので使えない")

    m = row.values["meaning_en"].strip()
    enumeration = is_enumeration(m)
    parts = split_meaning(m)
    gloss = parts[0]
    if not gloss:
        errors.append(f"{where}: en {en0!r} の meaning_en から gloss_en が作れない（空）")

    sense: dict = {"id": 1}
    if en0 != en:
        sense["form"] = en0
    sense["gloss_en"] = gloss
    ex = row.values["example_en"].strip()
    if has_headword(en, ex):
        sense["example_en"] = ex
    tr = {}
    for lang in wl.GENDER_LANGS:
        table = trs.get(lang)
        if table is None:  # translations_{lang}.csv が読めなかった（load_inputs() がエラーを出している）
            continue
        trow = table.get(en0)
        if trow is None:
            errors.append(f"{where}: en {en0!r} の行が translations_{lang}.csv に無い")
            continue
        t = translation(lang, trow, errors)
        if t is not None:
            tr[lang] = t
    sense["tr"] = tr

    word = {
        "en": en,
        "rep": 1,
        "next_id": 2,
        "senses": [sense],
        "draft_senses": draft_senses(parts, enumeration),
        "retired": [],
    }
    return Built(slug, word, enumeration, errors)


# ---------------------------------------------------------------- 本体

def _count(built: list[Built]) -> Stats:
    st = Stats()
    for b in built:
        s = b.word["senses"][0]
        st.enumeration += b.enumeration
        st.example += "example_en" in s
        st.no_example += "example_en" not in s
        st.form += "form" in s
        st.draft_words += bool(b.word["draft_senses"])
        st.draft_total += len(b.word["draft_senses"])
        st.plural_only += sum(1 for t in s["tr"].values() if t.get("plural_only"))
    return st


def _refuse(data_dir: Path, words_dir: Path) -> str | None:
    """data/ がシンボリックリンクかディレクトリでないもの、または data/words/ がもうある（壊れたリンクも含む）なら、止める理由を返す。"""
    if data_dir.is_symlink():
        return f"止めた: {data_dir} がシンボリックリンク（リンク先に書かない）"
    if os.path.lexists(data_dir) and not data_dir.is_dir():
        return f"止めた: {data_dir} がディレクトリでない"
    if words_dir.is_symlink():
        return f"止めた: {words_dir} がもうある（シンボリックリンク。上書きしない）"
    if os.path.lexists(words_dir):
        return f"止めた: {words_dir} がもうある（上書きしない）"
    return None


def migrate(src: Path, root: Path, out=print) -> int:
    root = root.resolve()
    data_dir = root / "data"
    words_dir = data_dir / "words"
    reason = _refuse(data_dir, words_dir)
    if reason:
        out(reason)
        return 1

    errors: list[str] = []
    rows, trs = load_inputs(src, errors)
    built: list[Built] = []
    by_slug: dict[str, Built] = {}
    for row in rows:
        b = build_word(row, trs)
        errors += b.errors
        if b.slug in by_slug:
            first = by_slug[b.slug].word["senses"][0].get("form", by_slug[b.slug].word["en"])
            errors.append(f"{row.file}:{row.line}: en {row.values['en']!r} の slug {b.slug!r} が {first!r} の slug と重なる")
            continue
        by_slug[b.slug] = b
        built.append(b)
    if errors:
        return _stop(errors, out)

    # 語ファイルを data/ の下の一時ディレクトリに書き、検査を通ってから data/words/ に名前を変える
    import validate  # jsonschema が要るので、ここで読み込む

    data_dir.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=".words-migrating-", dir=data_dir))
    try:
        sizes = []
        for b in built:
            path = tmp / b.slug[0] / f"{b.slug}.json"
            path.parent.mkdir(exist_ok=True)
            data = wl.canonicalize(b.word).encode("utf-8")
            path.write_bytes(data)
            sizes.append(len(data))
        problems, nfiles, _notes = validate.run([tmp], root)
        tmp_rel = tmp.relative_to(root).as_posix()
        shown = [
            validate.Problem(p.path.replace(tmp_rel, "data/words", 1), p.code, p.message) for p in problems
        ]
        bad = [p for p in shown if p.code[0] in "ED"]
        if bad:
            return _stop([f"作った語ファイルが検査に通らない: {p.line()}" for p in bad], out)
        # 検査の間に data/ や data/words/ ができていないか、名前を変える直前にもう一度確かめる。
        # POSIX の rename は空のディレクトリを黙って置き換えるので、確かめてから名前を変える。
        # それでも間に合わずに何かができていたら（空でないディレクトリ・ファイル・リンク）、rename が失敗する
        reason = _refuse(data_dir, words_dir)
        if reason:
            out(reason)
            return 1
        try:
            os.rename(tmp, words_dir)
        except OSError as e:
            out(f"止めた: 一時ディレクトリを {words_dir} に名前を変えられない: {e}")
            return 1
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)

    st = _count(built)
    per_dir = Counter(b.slug[0] for b in built)
    top_dir, top_n = per_dir.most_common(1)[0] if per_dir else ("-", 0)
    warnings = Counter(p.code for p in shown if p.code[0] == "W")
    out(f"{words_dir.relative_to(root).as_posix()}/ に語ファイルを {nfiles} 件作った")
    out(f"  羅列型 {st.enumeration}")
    out(f"  example_en あり {st.example}・なし {st.no_example}")
    out(f"  form あり {st.form}")
    out(f"  draft_senses が空でない語 {st.draft_words}（合計 {st.draft_total} 個）")
    out(f"  plural_only {st.plural_only}")
    out(f"  ディレクトリごとの最大 {top_dir} {top_n}")
    median = statistics.median(sizes) if sizes else 0
    out(f"  合計 {sum(sizes) / 1e6:.2f} MB（1ファイルの中央値 {median:.0f} バイト）")
    out("検査（scripts/validate.py）: エラー 0 件、警告 " + (
        "、".join(f"{k} {v}" for k, v in sorted(warnings.items())) if warnings else "0 件"
    ))
    return 0


def _stop(errors: list[str], out) -> int:
    for e in errors:
        out(e)
    out(f"止めた: エラー {len(errors)} 件。data/words/ は作っていない")
    return 1


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except AttributeError:
        pass
    ap = argparse.ArgumentParser(description="旧 CSV から data/words/ を作る（docs/data-model.md 7章。1回だけの移行）")
    ap.add_argument("--src", type=Path, default=None, help="旧 CSV のあるディレクトリ（既定は ROOT/data）")
    ap.add_argument("--root", type=Path, default=wl.ROOT, help="リポジトリの根（ROOT/data/words/ に書く）")
    args = ap.parse_args(argv)
    src = args.src if args.src is not None else args.root / "data"
    return migrate(src, args.root)


if __name__ == "__main__":
    sys.exit(main())
