"""validate_meanings.py のテスト（ダミーデータだけを使う）。

実行: uv run --with jsonschema==4.26.0 --with pytest python3 -m pytest scripts/tests/test_validate_meanings.py
"""

import copy
import json
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import validate_meanings as vm  # noqa: E402
from jsonschema import Draft202012Validator  # noqa: E402

VALIDATOR = Draft202012Validator(vm.load_schema())


def word(w, gender="—", article=None, source="llm"):
    return {
        "word": w, "article": article, "gender": gender, "plural": None,
        "pluralArticle": None, "tier": "same", "checked": False, "source": source,
    }


def base():
    langs = {l: None for l in vm.LANGS}
    return {
        "id": "m001", "art": "m001.webp", "domain": "object", "broader": None,
        "gloss": dict(langs), "example": dict(langs), "source": "test#1",
        "words": {
            "ja": [word("机")], "en": [word("table")], "zh": [word("桌子")],
            "fr": [word("table", "f", "la")], "de": [word("Tisch", "m", "der")],
            "es": [word("mesa", "f", "la")], "it": [word("tavolo", "m", "il")],
            "pt": [word("mesa", "f", "a")], "ru": [word("стол", "m")],
            "ar": [word("طاولة", "f")], "hi": [word("मेज़", "f")],
        },
    }


def check(d, filename="m001.json"):
    return vm.check_meaning(d, filename, VALIDATOR)


def test_valid_dummy_passes():
    errors, warnings = check(base())
    assert errors == [] and warnings == []


def test_missing_required_field():
    d = base(); del d["domain"]
    assert any("schema" in e for e in check(d)[0])


def test_missing_language_key():
    d = base(); del d["words"]["hi"]
    assert any("hi" in e for e in check(d)[0])


def test_null_gloss_and_example_allowed():
    d = base()
    assert check(d)[0] == []


def test_bad_gender_value():
    d = base(); d["words"]["fr"][0]["gender"] = "x"
    assert check(d)[0]


def test_neuter_not_allowed_in_french():
    d = base(); d["words"]["fr"][0]["gender"] = "n"; d["words"]["fr"][0]["article"] = None
    assert any("gender" in e for e in check(d)[0])


def test_neuter_allowed_in_german_and_russian():
    d = base()
    d["words"]["de"][0].update(gender="n", article="das")
    d["words"]["ru"][0]["gender"] = "n"
    assert check(d)[0] == []


def test_ja_gender_must_be_dash():
    d = base(); d["words"]["ja"][0]["gender"] = "m"
    assert any("ja" in e for e in check(d)[0])


def test_article_gender_mismatch():
    d = base(); d["words"]["de"][0]["article"] = "die"
    assert any("冠詞" in e for e in check(d)[0])


def test_mf_accepts_any_article():
    d = base(); d["words"]["fr"][0].update(gender="mf", article="le")
    assert check(d)[0] == []


def test_filename_must_match_id():
    assert any("ファイル名" in e for e in check(base(), "m002.json")[0])


def test_art_must_match_id():
    d = base(); d["art"] = "m002.webp"
    assert any("art" in e for e in check(d)[0])


def test_duplicate_word_in_language():
    d = base(); d["words"]["en"].append(word("table"))
    assert any("重複" in e for e in check(d)[0])


def test_script_mismatch():
    d = base(); d["words"]["ru"][0]["word"] = "stol"
    assert any("文字" in e for e in check(d)[0])


def test_example_needs_marked_headword():
    d = base(); d["example"]["en"] = "No marker here."
    assert any("example.en" in e for e in check(d)[0])
    d["example"]["en"] = "A **table** is here."
    assert check(d)[0] == []


def test_empty_language_is_warning_only():
    d = base(); d["words"]["hi"] = []
    errors, warnings = check(d)
    assert errors == [] and any("hi" in w for w in warnings)


def test_unknown_domain_and_extra_key():
    d = base(); d["domain"] = "nonsense"
    assert check(d)[0]
    d = base(); d["extra"] = 1
    assert check(d)[0]


def test_bad_source_format():
    d = base(); d["source"] = "Bank 1"
    assert check(d)[0]


def _write(tmp, d, name=None):
    (tmp / (name or f"{d['id']}.json")).write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")


def test_run_ok_and_duplicate_id_and_source(tmp_path):
    a = base(); _write(tmp_path, a)
    out = []
    assert vm.run([tmp_path], out=out.append) == 0
    b = copy.deepcopy(a); b["id"] = "m002"; b["art"] = "m002.webp"
    _write(tmp_path, b)  # source は a と同じ
    out = []
    assert vm.run([tmp_path], out=out.append) == 1
    assert any("source" in l for l in out)


def test_run_duplicate_id_across_files(tmp_path):
    a = base(); _write(tmp_path, a)
    b = copy.deepcopy(a); b["source"] = "test#2"
    _write(tmp_path, b, "zzz.json")
    out = []
    assert vm.run([tmp_path], out=out.append) == 1
    assert any("id m001" in l for l in out)


def test_run_broken_json(tmp_path):
    (tmp_path / "m001.json").write_text("{", encoding="utf-8")
    assert vm.run([tmp_path], out=lambda s: None) == 1


def test_strict_turns_warning_into_failure(tmp_path):
    d = base(); d["words"]["hi"] = []; _write(tmp_path, d)
    assert vm.run([tmp_path], out=lambda s: None) == 0
    assert vm.run([tmp_path], strict=True, out=lambda s: None) == 1


def test_main_missing_path_returns_2(tmp_path):
    assert vm.main([str(tmp_path / "nope")]) == 2


def full():
    d = base()
    for l in vm.LANGS:
        d["gloss"][l] = "g"
        d["example"][l] = f"**{d['words'][l][0]['word']}**"
    return d


def _art(tmp, size=100, name="m001.webp"):
    (tmp / name).write_bytes(b"x" * size)


def cc(d, tmp):
    return vm.check_meaning(d, "m001.json", VALIDATOR, complete=True, art_dir=tmp)[0]


def test_es_el_feminine_a_initial_allowed_but_not_others():
    d = base(); d["words"]["es"][0].update(word="agua", article="el")
    assert check(d)[0] == []
    d["words"]["es"][0].update(word="águila", article="el")
    assert check(d)[0] == []
    d["words"]["es"][0].update(word="mesa", article="el")
    assert any("冠詞" in e for e in check(d)[0])


def test_complete_ok(tmp_path):
    _art(tmp_path)
    assert cc(full(), tmp_path) == []


def test_complete_article_null_is_error_and_plural_only_exception(tmp_path):
    _art(tmp_path)
    d = full(); d["words"]["fr"][0]["article"] = None
    assert any("冠詞が要る" in e for e in cc(d, tmp_path))
    d["words"]["fr"][0]["pluralArticle"] = "les"  # 複数専用語
    assert cc(d, tmp_path) == []


def test_complete_article_null_ignored_in_skeleton():
    d = base(); d["words"]["fr"][0]["article"] = None
    assert check(d)[0] == []


def test_complete_null_gloss_and_example(tmp_path):
    _art(tmp_path)
    d = full(); d["gloss"]["ar"] = None; d["example"]["hi"] = None
    errs = cc(d, tmp_path)
    assert any("gloss.ar" in e for e in errs) and any("example.hi" in e for e in errs)


def test_complete_art_missing_empty_big(tmp_path):
    assert any("挿絵" in e for e in cc(full(), tmp_path))
    _art(tmp_path, 0)
    assert any("範囲外" in e for e in cc(full(), tmp_path))
    _art(tmp_path, 10 * 1024 + 1)
    assert any("範囲外" in e for e in cc(full(), tmp_path))
    _art(tmp_path, 10 * 1024)
    assert cc(full(), tmp_path) == []


def test_checked_true_needs_evidence_by_language():
    d = base()
    d["words"]["ja"][0].update(checked=True, evidence=["claude"])
    assert check(d)[0] == []
    d["words"]["fr"][0].update(checked=True, evidence=["claude"])
    assert any("evidence" in e for e in check(d)[0])
    d["words"]["fr"][0]["evidence"] = ["codex"]
    assert any("evidence" in e for e in check(d)[0])
    d["words"]["fr"][0]["evidence"] = ["claude", "codex"]
    assert check(d)[0] == []
    d["words"]["fr"][0]["evidence"] = ["kaikki"]
    assert check(d)[0] == []
    d["words"]["ja"][0].pop("evidence")
    assert any("evidence" in e for e in check(d)[0])


def test_main_skeleton_flag_relaxes(tmp_path):
    d = base(); _write(tmp_path, d)
    assert vm.main([str(tmp_path), "--skeleton"]) == 0
    assert vm.main([str(tmp_path)]) == 1


def test_gendered_language_dash_only_for_plural_only():
    # 複数専用語（plural=null）は性のある言語でも gender「—」を許す。複数形のある語に「—」は不可
    d = base(); d["words"]["ru"][0].update(gender="—", plural=None)
    assert check(d)[0] == []
    d = base(); d["words"]["ru"][0].update(gender="—", plural="столы")
    assert any("gender" in e for e in check(d)[0])
