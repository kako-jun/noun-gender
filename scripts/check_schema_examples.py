"""data/schema/word.schema.json と data/schema/examples/ の例が合っているかを確かめる。

実行:
    uv run --with jsonschema python3 scripts/check_schema_examples.py

確かめること:
- word.schema.json が JSON Schema（draft 2020-12）として正しい
- data/schema/examples/*.json が全部 schema に合い、書式が正規形（docs/data-model.md「書式」）どおり
- data/schema/examples/invalid/*.json が全部 schema に合わない（合ってしまったら失敗）

schema で書けない検査（rep・id・retired の相互関係など）は PR 2 の scripts/validate.py が行う。
"""

import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "data" / "schema" / "word.schema.json"
EXAMPLES_DIR = ROOT / "data" / "schema" / "examples"
INVALID_DIR = EXAMPLES_DIR / "invalid"

# docs/data-model.md「書式」のキーの順序
WORD_KEYS = ["en", "rep", "next_id", "senses", "draft_senses", "retired"]
SENSE_KEYS = ["id", "form", "gloss_en", "example_en", "tr"]
LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"]
TR_KEYS = ["word", "gender", "plural_only", "gloss", "example", "status"]
RETIRED_KEYS = ["id", "merged_into"]


def _ordered(obj: dict, keys: list[str]) -> dict:
    out = {k: obj[k] for k in keys if k in obj}
    out.update({k: v for k, v in obj.items() if k not in out})
    return out


def canonicalize(word: dict) -> str:
    """語ファイルの正規形の文字列を返す（schema に合う入力を前提にする）。"""
    w = _ordered(word, WORD_KEYS)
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


def main() -> int:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    failures = 0

    valid_files = sorted(EXAMPLES_DIR.glob("*.json"))
    invalid_files = sorted(INVALID_DIR.glob("*.json"))
    if not valid_files or not invalid_files:
        print("FAIL: 例のファイルが見つからない")
        return 1

    for path in valid_files:
        rel = path.relative_to(ROOT)
        try:
            raw, data = load(path)
        except ValueError as e:
            print(f"FAIL {rel}: 読めない: {e}")
            failures += 1
            continue
        errors = sorted(validator.iter_errors(data), key=lambda e: list(e.absolute_path))
        if errors:
            failures += 1
            for e in errors:
                loc = "/".join(str(p) for p in e.absolute_path) or "(root)"
                print(f"FAIL {rel}: schema に合わない: {loc}: {e.message}")
            continue
        if raw != canonicalize(data).encode("utf-8"):
            failures += 1
            print(f"FAIL {rel}: 書式が正規形でない")
            continue
        print(f"ok   {rel}")

    for path in invalid_files:
        rel = path.relative_to(ROOT)
        try:
            _, data = load(path)
        except ValueError as e:
            print(f"ok   {rel}: 読めない（期待どおり）: {e}")
            continue
        errors = list(validator.iter_errors(data))
        if not errors:
            failures += 1
            print(f"FAIL {rel}: schema に合ってしまった（合わないはず）")
            continue
        first = min(errors, key=lambda e: list(map(str, e.absolute_path)))
        loc = "/".join(str(p) for p in first.absolute_path) or "(root)"
        print(f"ok   {rel}: 期待どおり合わない: {loc}: {first.message}")

    print()
    if failures:
        print(f"FAIL: {failures} 件")
        return 1
    print(f"PASS: 正しい例 {len(valid_files)} 件、正しくない例 {len(invalid_files)} 件")
    return 0


if __name__ == "__main__":
    sys.exit(main())
