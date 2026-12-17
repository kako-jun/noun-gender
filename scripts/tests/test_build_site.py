"""build_site.py のテスト（ダミーの意味データ2件だけを使う）。

実行: uv run --with jsonschema==4.26.0 --with pytest python3 -m pytest scripts/tests/test_build_site.py
"""

import json
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import build_site as bs  # noqa: E402
import validate_meanings as vm  # noqa: E402


def word(w, gender="—", article=None, tier="same", plural=None):
    return {"word": w, "article": article, "gender": gender, "plural": plural, "pluralArticle": None,
            "tier": tier, "checked": False, "source": "llm"}


def meaning(n, ja, en, fr, fr_art, fr_gender, source):
    mid = f"m{n:03d}"
    langs = {l: None for l in vm.LANGS}
    gloss = dict(langs, ja=f"{ja}の定義。", en=f"Definition of {en}.")
    example = dict(langs, en=f"I see the **{en}**.")
    return {
        "id": mid, "art": f"{mid}.webp", "domain": "object", "broader": None, "gloss": gloss, "example": example,
        "source": source,
        "words": {
            "ja": [word(ja)], "en": [word(en, plural=en + "s")], "zh": [], "fr": [word(fr, fr_gender, fr_art)], "de": [],
            "es": [], "it": [], "pt": [], "ru": [], "ar": [], "hi": [],
        },
    }


@pytest.fixture
def tree(tmp_path):
    data, site, art = tmp_path / "data", tmp_path / "site", tmp_path / "art"
    for d in (data, site / "css", art):
        d.mkdir(parents=True)
    (site / "index.html").write_text('<html><meta name="ng-data" content="__DATA_VERSION__"></html>', encoding="utf-8")
    (site / "css" / "style.css").write_text("body{}", encoding="utf-8")
    for m in (meaning(1, "机", "desk", "bureau", "le", "m", "desk#1"), meaning(2, "窓", "window", "fenêtre", "la", "f", "window#1")):
        (data / f"{m['id']}.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    (art / "m001.webp").write_bytes(b"RIFFxxxxWEBP")  # m002 の挿絵は無い
    return data, site, art, tmp_path / "out"


def test_build_creates_dist(tree):
    data, site, art, out = tree
    info = bs.build(data, site, art, out, log=lambda *_: None)
    assert info["meanings"] == 2 and info["art"] == 1
    assert (out / "index.html").is_file() and (out / "404.html").is_file() and (out / "_headers").is_file()
    assert (out / "css" / "style.css").is_file()
    assert (out / "meaning-art" / "m001.webp").is_file() and not (out / "meaning-art" / "m002.webp").exists()
    # データ版が index.html に入り、プレースホルダは残らない
    html = (out / "index.html").read_text(encoding="utf-8")
    assert "__DATA_VERSION__" not in html and info["version"] in html


def test_meanings_json_is_valid(tree):
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    d = json.loads((out / "meanings.json").read_text(encoding="utf-8"))
    assert [l["c"] for l in d["langs"]] == vm.LANGS
    assert {l["c"]: l["g"] for l in d["langs"]} == {c: c not in ("ja", "en", "zh") for c in vm.LANGS}
    ms = d["meanings"]
    assert [m["id"] for m in ms] == ["m001", "m002"]
    assert ms[0]["art"] == "meaning-art/m001.webp" and ms[1]["art"] is None  # 無い挿絵は null
    assert all(set(m["words"]) == set(vm.LANGS) for m in ms)
    w = ms[0]["words"]["fr"][0]
    assert set(w) == set(bs.WORD_KEYS) and w["article"] == "le" and w["gender"] == "m"
    assert "source" not in ms[0] and "source" not in w  # 作業用の出所は出さない
    assert w["evidence"] == []  # 無ければ空配列（クイズの根拠表示用に、あれば出す）
    assert ms[0]["gloss"]["ja"] == "机の定義。" and ms[0]["example"]["zh"] is None


def test_evidence_is_passed_to_meanings_json(tree):
    data, site, art, out = tree
    m = json.loads((data / "m001.json").read_text(encoding="utf-8"))
    m["words"]["fr"][0]["evidence"] = ["kaikki", "claude"]
    (data / "m001.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    bs.build(data, site, art, out, log=lambda *_: None)
    d = json.loads((out / "meanings.json").read_text(encoding="utf-8"))
    assert d["meanings"][0]["words"]["fr"][0]["evidence"] == ["kaikki", "claude"]


def test_build_fails_on_invalid_data(tree):
    data, site, art, out = tree
    bad = json.loads((data / "m001.json").read_text(encoding="utf-8"))
    bad["words"]["fr"][0]["gender"] = "x"
    (data / "m001.json").write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(SystemExit):
        bs.build(data, site, art, out, log=lambda *_: None)
    assert not out.exists()  # 検査に落ちたら dist を作らない


def test_refuses_dangerous_output(tree):
    data, site, art, _ = tree
    with pytest.raises(SystemExit):
        bs.build(data, site, art, data, log=lambda *_: None)
