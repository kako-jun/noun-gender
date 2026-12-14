"""data/schema/word.schema.json・data/schema/examples/・docs/data-model.md が互いに合っているかを確かめる。

実行:
    uv run --with jsonschema python3 scripts/check_schema_examples.py

確かめること:
- word.schema.json が JSON Schema（draft 2020-12）として正しい
- data/schema/examples/*.json が全部 schema に合い、書式が正規形（docs/data-model.md 4章）どおりで、
  schema で書けない規則のうち E04（ファイル名）・E06〜E13 も満たす
- 例のファイルを書き換えた形（このファイルの VALID_VARIANTS）も同じように正しい
- E11 で落ちるはずの書き換え（SEMANTIC_INVALID）が、schema は通り、E11 などで落ちる
- E11 を通る文字（U+00C0〜U+024F）は、8.2 の正規化でも同じ文字列になる
- data/schema/examples/invalid/*.json が全部 schema に合わず、出るエラーの場所・キーワード・schema の中の場所が
  invalid/expected.tsv と完全に同じ（意図しない理由で落ちていたら失敗）
- canonicalize() が文字列を NFC にする（NFD に崩したファイルは正規形と判定されない）
- docs/data-model.md 6章の JSON が、例のファイルと1文字も違わない
- docs/data-model.md 8.2 の正規化の参照実装が下の normalize() と同じで、例の表がそのとおりに正規化される

schema で書けない検査の本体（rep・id・retired の相互関係など）は PR 2 の scripts/validate_words.py が行う。
ここにある semantic_errors() はその一部を、例のファイルを確かめるためだけに書いたもの。
"""

import copy
import json
import re
import sys
import unicodedata
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "data" / "schema" / "word.schema.json"
EXAMPLES_DIR = ROOT / "data" / "schema" / "examples"
INVALID_DIR = EXAMPLES_DIR / "invalid"
EXPECTED_PATH = INVALID_DIR / "expected.tsv"
DOC_PATH = ROOT / "docs" / "data-model.md"

# docs/data-model.md 4章のキーの順序
WORD_KEYS = ["en", "rep", "next_id", "senses", "draft_senses", "retired"]
SENSE_KEYS = ["id", "form", "gloss_en", "example_en", "tr"]
LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"]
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


def canonicalize(word: dict) -> str:
    """語ファイルの正規形の文字列を返す（schema に合う入力を前提にする）。文字列は NFC に直す。"""
    w = _ordered(_nfc(word), WORD_KEYS)
    senses = []
    for s in sorted(w.get("senses", []), key=lambda s: s["id"]):
        s = _ordered(s, SENSE_KEYS)
        if "tr" in s:
            tr = _ordered(s["tr"], LANGS)
            s["tr"] = {lang: _ordered(entry, TR_KEYS) for lang, entry in tr.items()}
        senses.append(s)
    w["senses"] = senses
    w["retired"] = [_ordered(r, RETIRED_KEYS) for r in sorted(w.get("retired", []), key=lambda r: r["id"])]
    return json.dumps(w, ensure_ascii=False, indent=2) + "\n"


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


def semantic_errors(word: dict, slug: str) -> list[str]:
    """E04（slug とファイル名）・E06〜E13 のうち、例のファイルを確かめるのに要るもの。"""
    errs = []
    if slug_of(word["en"]) != slug:
        errs.append(f"E04: slug {slug_of(word['en'])!r} がファイル名 {slug!r} と違う")
    ids = [s["id"] for s in word["senses"]]
    rids = [r["id"] for r in word["retired"]]
    if len(set(ids)) != len(ids):
        errs.append("E06: senses の id が重複")
    if any(i >= word["next_id"] for i in ids + rids):
        errs.append("E07: next_id 以上の id がある")
    if word["rep"] not in ids:
        errs.append("E08: rep の意味が無い")
    if len(set(rids)) != len(rids) or set(rids) & set(ids):
        errs.append("E09: retired の id が重複、または senses にもある")
    for r in word["retired"]:
        if "merged_into" in r and (r["merged_into"] not in ids or r["merged_into"] == r["id"]):
            errs.append(f"E10: retired {r['id']} の merged_into が今ある意味を指していない")
    for s in word["senses"]:
        if "form" in s:
            form = s["form"]
            if form == word["en"] or form_key(form) != slug_of(word["en"]):
                errs.append(f"E11: form {form!r} が en {word['en']!r} に合わない")

    def walk(v):
        if isinstance(v, str):
            if unicodedata.normalize("NFC", v) != v:
                errs.append(f"E12: NFC でない文字列 {v!r}")
        elif isinstance(v, float):
            errs.append(f"E13: 整数の欄が小数 {v!r}")
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, dict):
            for k, x in v.items():
                walk(k)
                walk(x)

    walk(word)
    return errs


def _no_duplicate_keys(pairs):
    seen = {}
    for key, value in pairs:
        if key in seen:
            raise ValueError(f"キーが重複している: {key!r}")
        seen[key] = value
    return seen


def load(path: Path) -> tuple[bytes, dict]:
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        raise ValueError("先頭に BOM がある")
    text = raw.decode("utf-8")
    return raw, json.loads(text, object_pairs_hook=_no_duplicate_keys)


def _schema_location(schema: dict, path) -> str:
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


def _errors(validator, data) -> list[tuple[str, str, str]]:
    return sorted(
        (
            "/".join(str(p) for p in e.absolute_path) or "(root)",
            e.validator,
            _schema_location(validator.schema, e.absolute_schema_path),
        )
        for e in validator.iter_errors(data)
    )


def _set_tr(lang, entry):
    def f(d):
        d["senses"][0]["tr"][lang] = entry

    return f


def _set_word(en, form=None):
    def f(d):
        d["en"] = en
        if form is not None:
            d["senses"][0] = _ordered({**d["senses"][0], "form": form}, SENSE_KEYS)

    return f


def _set_sense(key, value):
    def f(d):
        d["senses"][0][key] = value

    return f


# bank.json を書き換えた形で、schema と E04〜E13 を通るはずのもの。(名前, 書き換え, slug)
VALID_VARIANTS = [
    ("en に半角空白（slug は ice_cream）", _set_word("ice cream"), "ice_cream"),
    ("de の plural_only と gender の両方（W05。schema は通す）",
     _set_tr("de", {"word": "Leute", "gender": "n", "plural_only": True, "status": "legacy"}), "bank"),
    ("form にアポストロフィ（jack-o'-lantern）", _set_word("jack-o-lantern", "jack-o'-lantern"), "jack-o-lantern"),
    ("form に右シングル引用符（jack-o’-lantern）", _set_word("jack-o-lantern", "jack-o\u2019-lantern"), "jack-o-lantern"),
    ("form にアクセントと大文字（Résumé）", _set_word("resume", "Résumé"), "resume"),
    ("form に o'clock（slug は oclock）", _set_word("oclock", "o'clock"), "oclock"),
    ("form の単語の末尾にアポストロフィ（will-o'-the-wisp）", _set_word("will-o-the-wisp", "will-o'-the-wisp"), "will-o-the-wisp"),
    ("form の1つの単語にアポストロフィ2つ（rock'n'roll）", _set_word("rocknroll", "rock'n'roll"), "rocknroll"),
    ("form に æ（Encyclopædia）", _set_word("encyclopaedia", "Encyclopædia"), "encyclopaedia"),
    ("form のアポストロフィの位置は検査しない（b'a'n'k。#10 の確認で人が見る）", _set_word("bank", "b'a'n'k"), "bank"),
    ("hi の訳に ZWJ・ZWNJ", _set_tr("hi", {"word": "क्\u200dष\u200cक", "gender": "m", "status": "legacy"}), "bank"),
    ("BMP の外の文字（サロゲートの組）", _set_sense("example_en", "The bank \U0001F3E6 opens at nine."), "bank"),
]

# schema は通り、semantic_errors() が落とすべきもの。(名前, 書き換え, slug, 期待するエラー番号)
SEMANTIC_INVALID = [
    ("form の綴りが en と違う", _set_word("facade", "Fassade"), "facade", "E11"),
    ("form に互換文字 ſ（ſoup。NFKD なら soup）", _set_word("soup", "ſoup"), "soup", "E11"),
    ("form に互換文字 ǅ（ǅungla。NFKD なら Dž）", _set_word("dzungla", "ǅungla"), "dzungla", "E11"),
    ("form に NFD で分かれない ø（smørgåsbord）", _set_word("smorgasbord", "smørgåsbord"), "smorgasbord", "E11"),
    ("form に NFD で分かれない ı（Diyarbakır）", _set_word("diyarbakir", "Diyarbakır"), "diyarbakir", "E11"),
    ("gloss_en が NFD（form は NFD の結合文字を schema で通さないので gloss_en で試す）",
     _set_sense("gloss_en", unicodedata.normalize("NFD", "A bank's façade")), "bank", "E12"),
    ("rep が無い意味を指す", lambda d: d.__setitem__("rep", 5), "bank", "E08"),
    ("ファイル名と slug が違う", lambda d: None, "banks", "E04"),
]


def check_docs_examples(valid_files: list[Path]) -> list[str]:
    """6章の「### 6.N name（…）」の後の最初の JSON が data/schema/examples/name.json と同じか。"""
    text = DOC_PATH.read_text(encoding="utf-8")
    blocks = dict(re.findall(r"^### 6\.\d+ ([a-z0-9_-]+)（[^\n]*\n(?:(?!```)[^\n]*\n)*?```json\n(.*?)```\n", text, re.M | re.S))
    problems = []
    names = {p.stem for p in valid_files}
    for name in sorted(names - blocks.keys()):
        problems.append(f"docs/data-model.md 6章に {name}.json の JSON が無い")
    for name in sorted(blocks.keys() - names):
        problems.append(f"docs/data-model.md 6章の {name} に対応する例のファイルが無い")
    for name in sorted(names & blocks.keys()):
        if blocks[name] != (EXAMPLES_DIR / f"{name}.json").read_text(encoding="utf-8"):
            problems.append(f"docs/data-model.md 6章の {name} の JSON が {name}.json と違う")
    return problems


def check_docs_normalize() -> list[str]:
    """8.2 の参照実装がこのファイルの normalize() と同じか。例の表がそのとおりに正規化されるか。"""
    text = DOC_PATH.read_text(encoding="utf-8")
    problems = []
    src = Path(__file__).read_text(encoding="utf-8")
    impl = re.search(r"# --- normalize: begin[^\n]*\n(.*?)# --- normalize: end", src, re.S).group(1)
    sec = re.search(r"^### 8\.2 .*?(?=^### )", text, re.M | re.S)
    if not sec:
        return ["docs/data-model.md に 8.2 が無い"]
    sec = sec.group(0)
    code = re.search(r"```python\n(.*?)```", sec, re.S)
    if not code or code.group(1) != impl:
        problems.append("docs/data-model.md 8.2 の参照実装が scripts/check_schema_examples.py の normalize() と違う")
    rows = 0
    for line in sec.splitlines():
        cells = line.split("|")
        if len(cells) < 4 or not cells[1].strip().startswith("`"):
            continue
        ins = re.findall(r"`([^`]*)`", cells[1])
        outs = re.findall(r"`([^`]*)`", cells[2])
        if len(ins) != len(outs):
            problems.append(f"8.2 の例の表の行で入力と結果の数が違う: {line}")
            continue
        for i, o in zip(ins, outs):
            rows += 1
            if normalize(i) != o:
                problems.append(f"8.2 の例: normalize({i!r}) は {normalize(i)!r}（表は {o!r}）")
    if rows < 20:
        problems.append(f"8.2 の例の表から読めた例が {rows} 件しかない")
    # 表に書けない例（目に見えない空白・NFD の入力）
    for i, o in [
        ("\u3000 ice\u00a0\u00a0cream\t", "ice cream"),
        ("\u2003bank\u2028", "bank"),
        (unicodedata.normalize("NFD", "rivière"), "riviere"),
        (unicodedata.normalize("NFD", "Йогурт"), "йогурт"),
        (unicodedata.normalize("NFD", "\u091c\u093c\u092e\u0940\u0928"), "जमीन"),
    ]:
        if normalize(i) != o:
            problems.append(f"normalize({i!r}) は {normalize(i)!r}（期待 {o!r}）")
    return problems


def read_expected() -> dict[str, list[tuple[str, str, str]]]:
    expected: dict[str, list[tuple[str, str, str]]] = {}
    for line in EXPECTED_PATH.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        name, path, keyword, location = line.split("\t")
        expected.setdefault(name, []).append((path, keyword, location))
    return {k: sorted(v) for k, v in expected.items()}


def check_form_key_matches_normalize() -> list[str]:
    """E11 を通る文字は、8.2 の normalize() でも form_key() と同じ文字列になる（検索で en と同じに当たる）。"""
    problems = []
    for cp in range(0x00C0, 0x0250):
        if cp in (0x00D7, 0x00F7):
            continue
        c = chr(cp)
        k = form_key(c)
        if k.isascii() and k.isalnum() and normalize(c) != k:
            problems.append(f"{c!r}（U+{cp:04X}）: form_key は {k!r}、normalize は {normalize(c)!r}")
    return problems


def main() -> int:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    failures = 0

    def fail(msg: str) -> None:
        nonlocal failures
        failures += 1
        print(f"FAIL {msg}")

    valid_files = sorted(EXAMPLES_DIR.glob("*.json"))
    invalid_files = sorted(INVALID_DIR.glob("*.json"))
    if not valid_files or not invalid_files:
        print("FAIL: 例のファイルが見つからない")
        return 1

    # 正しい例
    for path in valid_files:
        rel = path.relative_to(ROOT)
        try:
            raw, data = load(path)
        except ValueError as e:
            fail(f"{rel}: 読めない: {e}")
            continue
        errors = _errors(validator, data)
        if errors:
            for loc, kw, sloc in errors:
                fail(f"{rel}: schema に合わない: {loc}: {kw}（{sloc}）")
            continue
        if raw != canonicalize(data).encode("utf-8"):
            fail(f"{rel}: 書式が正規形でない")
            continue
        sem = semantic_errors(data, path.stem)
        if sem:
            for m in sem:
                fail(f"{rel}: {m}")
            continue
        print(f"ok   {rel}")

    # 正しい例を書き換えた形
    _, bank = load(EXAMPLES_DIR / "bank.json")
    for name, mutate, slug in VALID_VARIANTS:
        d = copy.deepcopy(bank)
        mutate(d)
        problems = [f"{loc}: {kw}" for loc, kw, _ in _errors(validator, d)] + semantic_errors(d, slug)
        if problems:
            fail(f"書き換えた形「{name}」が通らない: {problems}")
        else:
            print(f"ok   書き換えた形「{name}」")
    for name, mutate, slug, code in SEMANTIC_INVALID:
        d = copy.deepcopy(bank)
        mutate(d)
        schema_errs = _errors(validator, d)
        sem = semantic_errors(d, slug)
        if schema_errs:
            fail(f"「{name}」が schema で落ちた（{code} の例にならない）: {schema_errs}")
        elif not any(m.startswith(code) for m in sem):
            fail(f"「{name}」で {code} が出ない（出たもの: {sem}）")
        else:
            print(f"ok   「{name}」は {code}（期待どおり）")

    # 正しくない例
    expected = read_expected()
    for name in sorted(expected.keys() - {p.name for p in invalid_files}):
        fail(f"{EXPECTED_PATH.relative_to(ROOT)}: {name} のファイルが無い")
    for path in invalid_files:
        rel = path.relative_to(ROOT)
        try:
            _, data = load(path)
        except ValueError as e:
            fail(f"{rel}: 読めない: {e}")
            continue
        got = _errors(validator, data)
        want = expected.get(path.name)
        if want is None:
            fail(f"{rel}: {EXPECTED_PATH.name} に期待するエラーが書かれていない（出たもの: {got}）")
        elif not got:
            fail(f"{rel}: schema に合ってしまった（合わないはず）")
        elif got != want:
            fail(f"{rel}: エラーが期待と違う: 出たもの {got} / 期待 {want}")
        else:
            print(f"ok   {rel}: 期待どおり合わない: " + "、".join(f"{loc} {kw}（{sloc}）" for loc, kw, sloc in got))

    # NFC: NFD に崩した america.json は schema に合っても正規形にならない
    raw = (EXAMPLES_DIR / "america.json").read_text(encoding="utf-8")
    nfd = unicodedata.normalize("NFD", raw)
    nfd_data = json.loads(nfd)
    if nfd == raw:
        fail("america.json を NFD にしても変わらない（NFC の検査の例にならない）")
    elif canonicalize(nfd_data) != raw:
        fail("canonicalize() が文字列を NFC に直していない")
    elif not any(m.startswith("E12") for m in semantic_errors(nfd_data, "america")):
        fail("NFD の america.json で E12 が出ない")
    else:
        print("ok   NFD にした america.json は正規形でなく（canonicalize が NFC に直す）、E12 になる")

    # E11 と 8.2 の正規化
    fk_problems = check_form_key_matches_normalize()
    for m in fk_problems:
        fail(f"E11 を通る文字の 8.2 の正規化が違う: {m}")
    if not fk_problems:
        print("ok   E11 を通る文字（U+00C0〜U+024F）は 8.2 の正規化でも同じ文字列になる")

    # 文書
    doc_problems = check_docs_examples(valid_files) + check_docs_normalize()
    for m in doc_problems:
        fail(m)
    if not doc_problems:
        print("ok   docs/data-model.md 6章の JSON と 8.2 の正規化の参照実装・例")

    print()
    if failures:
        print(f"FAIL: {failures} 件")
        return 1
    print(
        f"PASS: 正しい例 {len(valid_files)} 件、書き換えた形 {len(VALID_VARIANTS)} 件、"
        f"正しくない例 {len(invalid_files)} 件"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
