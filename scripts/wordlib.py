"""語ファイル（data/words/{slug の先頭1文字}/{slug}.json）を扱う共通の部品。

docs/data-model.md の参照実装（正規形の canonicalize()、E11 の form_key()、8.2 の normalize()）と、
schema で書けない規則のうち1つの語ファイルの中で決まるもの（E06〜E14）をここに置く。
使う側: scripts/validate_words.py・scripts/fmt.py・scripts/check_schema_examples.py。

このファイルは標準ライブラリだけで動く（jsonschema は使う側が読み込む）。
"""

import json
import math
import unicodedata
from itertools import pairwise
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "data" / "schema" / "word.schema.json"

# docs/data-model.md 4章のキーの順序
WORD_KEYS = ["en", "rep", "next_id", "senses", "draft_senses", "retired"]
SENSE_KEYS = ["id", "form", "gloss_en", "example_en", "tr"]
LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"]
GENDER_LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi"]
PLURAL_NO_GENDER_LANGS = {"de", "ru"}  # plural_only: true のときだけ gender を省ける言語
TR_KEYS = ["word", "gender", "plural_only", "gloss", "example", "status"]
RETIRED_KEYS = ["id", "merged_into"]


def _ordered(obj: dict, keys: list[str]) -> dict:
    out = {k: obj[k] for k in keys if k in obj}
    out.update({k: v for k, v in obj.items() if k not in out})
    return out


def _nfc(value):
    """キーと値の文字列を全部 NFC にする。"""
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, list):
        return [_nfc(v) for v in value]
    if isinstance(value, dict):
        return {_nfc(k): _nfc(v) for k, v in value.items()}
    return value


def _intify(value):
    """小数点や指数付きで書かれた整数（1.0 など）を int に直す（正規形は整数を小数点なしで書く）。"""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, list):
        return [_intify(v) for v in value]
    if isinstance(value, dict):
        return {k: _intify(v) for k, v in value.items()}
    return value


def canonicalize(word: dict) -> str:
    """語ファイルの正規形の文字列を返す（schema に合う入力を前提にする）。文字列は NFC に直す。

    1.0 のような整数の値は 1 にする（schema に合う語ファイルでは、小数は整数の欄にしか来ない）。
    """
    w = _ordered(_intify(_nfc(word)), WORD_KEYS)
    senses = []
    for s in sorted(w.get("senses", []), key=lambda s: s["id"]):
        s = _ordered(s, SENSE_KEYS)
        if "tr" in s:
            tr = _ordered(s["tr"], LANGS)
            s["tr"] = {lang: _ordered(entry, TR_KEYS) for lang, entry in tr.items()}
        senses.append(s)
    w["senses"] = senses
    w["retired"] = [_ordered(r, RETIRED_KEYS) for r in sorted(w.get("retired", []), key=lambda r: r["id"])]
    # allow_nan=False: 有限でない数（inf・nan）は JSON に書けないので ValueError にする（Infinity と書いて E01 のファイルを作らない）。
    # parse() が先に止めるので、ここは念のため
    return json.dumps(w, ensure_ascii=False, indent=2, allow_nan=False) + "\n"


# --- normalize: begin（docs/data-model.md 8.2 の参照実装。ここを変えたら文書も同じに直す）
import re
import unicodedata

SPACES = re.compile(r"[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+")
FOLD = str.maketrans({
    "ß": "ss", "œ": "oe", "æ": "ae",  # ラテン文字の合字
    "\u2018": "'", "\u2019": "'",  # ‘ ’ → '
    "\u0649": "\u064a", "\u0629": "\u0647",  # ar: ى → ي、ة → ه
})


def normalize(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).lower().translate(FOLD)
    out = []
    for ch in s:
        cp = ord(ch)
        if 0x0300 <= cp <= 0x036F:  # ラテン文字・キリル文字のアクセント記号
            if cp == 0x0306 and out and out[-1] == "и":  # й は残す
                out.append(ch)
            continue
        if 0x064B <= cp <= 0x065F or cp == 0x0670 or cp == 0x0640:  # ar: 母音記号・ハムザ・マッダ・タトウィール
            continue
        if cp == 0x093C:  # hi: ヌクタ
            continue
        out.append(ch)
    return SPACES.sub(" ", unicodedata.normalize("NFC", "".join(out))).strip(" ")
# --- normalize: end


def slug_of(en: str) -> str:
    return en.replace(" ", "_")


FORM_FOLD = str.maketrans({"æ": "ae", "œ": "oe", "ß": "ss", "\u2019": "'"})


def form_key(form: str) -> str:
    """E11 の手順（docs/data-model.md 3.2）。結果が slug と同じなら E11 を通る。

    NFKD でなく NFD を使うので、互換文字（ſ・ǅ・ĳ など）は ASCII にならず落ちる。
    ø・ł・đ・þ・ð・ı など NFD で分かれない文字も落ちる。
    """
    s = unicodedata.normalize("NFD", form).lower().translate(FORM_FOLD)
    s = "".join(ch for ch in s if not 0x0300 <= ord(ch) <= 0x036F)
    return slug_of(s.replace("'", ""))


def word_problems(word: dict) -> list[tuple[str, str]]:
    """1つの語ファイルの中で決まる規則 E06〜E11・E14（docs/data-model.md 5.2）。

    schema（E02）に合う語を前提にする。(規則の番号, メッセージ) の一覧を返す。
    E10 の「merged_into が自分の id」と E11 の「form が en と同じ」は、今はほかの規則（E09・E10 の「senses に無い」・
    schema の form の正規表現）が先に止めるので単独では出ない。規則や schema を変えたときのための二重の守り（5.2）。
    """
    errs = []
    ids = [s["id"] for s in word["senses"]]
    rids = [r["id"] for r in word["retired"]]
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        errs.append(("E06", f"senses の id が重複している: {dup}"))
    big = sorted({i for i in ids + rids if i >= word["next_id"]})
    if big:
        errs.append(("E07", f"next_id（{word['next_id']}）以上の id がある: {big}"))
    if word["rep"] not in ids:
        errs.append(("E08", f"rep（{word['rep']}）を id に持つ意味が senses に無い"))
    rdup = sorted({i for i in rids if rids.count(i) > 1})
    both = sorted(set(rids) & set(ids))
    if rdup:
        errs.append(("E09", f"retired の id が重複している: {rdup}"))
    if both:
        errs.append(("E09", f"retired の id が senses にもある: {both}"))
    for r in word["retired"]:
        # r["merged_into"] == r["id"] は二重の守り（E09 か「senses に無い」が先に当たる）
        if "merged_into" in r and (r["merged_into"] not in ids or r["merged_into"] == r["id"]):
            errs.append(("E10", f"retired の id {r['id']} の merged_into（{r['merged_into']}）が今ある意味を指していない"))
    for s in word["senses"]:
        if "form" in s:
            form = s["form"]
            if form == word["en"]:  # 二重の守り（schema の form の正規表現が en と同じ綴りを止める）
                errs.append(("E11", f"意味 {s['id']} の form {form!r} が en と同じ"))
            elif form_key(form) != slug_of(word["en"]):
                errs.append((
                    "E11",
                    f"意味 {s['id']} の form {form!r} を変えた {form_key(form)!r} が slug {slug_of(word['en'])!r} と違う",
                ))
    for key, seq in (("senses", ids), ("retired", rids)):
        if any(a > b for a, b in pairwise(seq)):
            errs.append(("E14", f"{key} が id の昇順でない: {seq}"))
    return errs


def value_problems(value) -> list[tuple[str, str]]:
    """E12（NFC でない文字列。キーも見る）と E13（小数で書かれた数）。どんな形の値にも使える。"""
    errs = []

    def walk(v, where):
        if isinstance(v, str):
            if unicodedata.normalize("NFC", v) != v:
                errs.append(("E12", f"{where}: NFC でない文字列 {v!r}"))
        elif isinstance(v, float):
            errs.append(("E13", f"{where}: 整数の欄が小数で書かれている {v!r}"))
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f"{where}/{i}")
        elif isinstance(v, dict):
            for k, x in v.items():
                walk(k, f"{where}（キー）")  # キーは二重の守り（schema が決まった ASCII のキーしか通さない）
                walk(x, f"{where}/{k}")

    walk(value, "(root)")
    return errs


def _no_duplicate_keys(pairs):
    seen = {}
    for key, value in pairs:
        if key in seen:
            raise ValueError(f"キーが重複している: {key!r}")
        seen[key] = value
    return seen


def _no_constant(name):
    raise ValueError(f"JSON に無い値 {name} がある")


def _finite_float(text: str) -> float:
    value = float(text)
    if not math.isfinite(value):  # 1e400 のように大きすぎて inf になる数
        raise ValueError(f"数 {text[:40]} が大きすぎる（有限の数として読めない）")
    return value


def parse(raw: bytes):
    """語ファイルのバイト列を読む。E01 にあたるときは ValueError（UnicodeDecodeError・JSONDecodeError を含む）。

    BOM・UTF-8 でないバイト列・JSON でない文字列・同じオブジェクトの中の同じキー・NaN と Infinity・
    読むと inf になる大きすぎる数（1e400 など）を止める。
    """
    if raw.startswith(b"\xef\xbb\xbf"):
        raise ValueError("先頭に BOM がある")
    text = raw.decode("utf-8")
    return json.loads(
        text, object_pairs_hook=_no_duplicate_keys, parse_constant=_no_constant, parse_float=_finite_float
    )


def load(path: Path) -> tuple[bytes, dict]:
    raw = path.read_bytes()
    return raw, parse(raw)


def schema_location(schema: dict, path) -> str:
    """エラーの absolute_schema_path を、$ref をたどった先の schema の中の場所（例 #/$defs/noControl/not）にする。

    jsonschema の absolute_schema_path は $ref を飛ばして参照先のキーワードを続けるので、
    次のキーが今の場所に無く $ref があるときは、$ref の先に移ってから進む。
    """
    node, loc = schema, "#"
    for key in path:
        while isinstance(node, dict) and key not in node and "$ref" in node:
            loc = node["$ref"]
            node = schema
            for part in loc.removeprefix("#/").split("/"):
                node = node[part]
        node = node[key]
        loc += f"/{key}"
    return loc


def load_schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
