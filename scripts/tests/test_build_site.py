"""build_site.py のテスト（ダミーの意味データ2件だけを使う）。

実行: uv run --with jsonschema==4.26.0 --with pytest python3 -m pytest scripts/tests/test_build_site.py
"""

import json
import re
import sys
import urllib.parse
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import build_site as bs  # noqa: E402
import validate_meanings as vm  # noqa: E402

# フィクスチャの挿絵・紙テクスチャの色（OG 画像に本当に使われたかを画素で確かめるための目印）
ART_RGB = (255, 0, 0)  # 純赤: 紙・墨の色とは重ならない
PAPER_RGB = (255, 241, 205)  # クリーム色: 紙が無いときの地色 (230, 217, 180) とは各成分 20 以上離す
PAPER_FALLBACK_RGB = (230, 217, 180)  # build_site.gen_meaning_og の地色（紙テクスチャが無い／読めないとき）


def word(w, gender="—", article=None, tier="same", plural=None, plural_article=None):
    return {"word": w, "article": article, "gender": gender, "plural": plural, "pluralArticle": plural_article,
            "tier": tier, "checked": False, "source": "llm"}


def meaning(n, ja, en, fr, fr_art, fr_gender, source, fr_plural=None, fr_plural_article=None, de=()):
    mid = f"m{n:03d}"
    langs = {l: None for l in vm.LANGS}
    gloss = dict(langs, ja=f"{ja}の定義。", en=f"Definition of {en}.")
    example = dict(langs, en=f"I see the **{en}**.")
    return {
        "id": mid, "art": f"{mid}.webp", "domain": "object", "broader": None, "gloss": gloss, "example": example,
        "source": source,
        "words": {
            "ja": [word(ja)], "en": [word(en, plural=en + "s")], "zh": [],
            "fr": [word(fr, fr_gender, fr_art, plural=fr_plural, plural_article=fr_plural_article)],
            "de": list(de),
            "es": [], "it": [], "pt": [], "ru": [], "ar": [], "hi": [],
        },
    }


@pytest.fixture
def tree(tmp_path):
    Image = pytest.importorskip("PIL.Image")  # OG 生成自体が pillow 必須（build_site が SystemExit する）
    data, site, art = tmp_path / "data", tmp_path / "site", tmp_path / "art"
    for d in (data, site / "css", site / "assets", art):
        d.mkdir(parents=True)
    (site / "index.html").write_text('<html><meta name="ng-data" content="__DATA_VERSION__"></html>', encoding="utf-8")
    (site / "css" / "style.css").write_text("body{}", encoding="utf-8")
    # m001 の de は複数専用語のつもり（gender「—」・単数冠詞なし・複数冠詞 die）: 「—」の理由表示の検証用
    ms = (meaning(1, "机", "desk", "bureau", "le", "m", "desk#1",
                  de=[word("Möbel", plural_article="die")]),
          meaning(2, "窓", "window", "fenêtre", "la", "f", "window#1",
                  fr_plural="fenêtres", fr_plural_article="les"))
    for m in ms:
        (data / f"{m['id']}.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    # 挿絵は本物の WebP（単色）。壊れたバイト列だと生成側の try/except が無言で文字だけ OG に落ち、検証にならない
    Image.new("RGB", (64, 64), ART_RGB).save(art / "m001.webp", "WEBP", lossless=True)  # m002 の挿絵は無い
    # 紙テクスチャも本物の WebP（単色クリーム）。無いと OG の紙タイル貼りが一切通らない
    Image.new("RGB", (64, 64), PAPER_RGB).save(site / "assets" / "paper.webp", "WEBP", lossless=True)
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


def test_meaning_pages(tree):
    """段階⑤: 意味ごとの静的ページ（/m/{id}/）が2件とも作られ、OG メタ・本文・リンクが入る。"""
    data, site, art, out = tree
    info = bs.build(data, site, art, out, log=lambda *_: None)
    assert info["pages"] == 2
    for mid, en, ja in (("m001", "desk", "机"), ("m002", "window", "窓")):
        page = out / "m" / mid / "index.html"
        assert page.is_file()  # m002 は挿絵が無くてもページは作る（エラーにしない）
        html = page.read_text(encoding="utf-8")
        url = f"https://noun-gender.llll-ll.com/m/{mid}/"
        assert f'<link rel="canonical" href="{url}">' in html
        assert f'<meta property="og:image" content="https://noun-gender.llll-ll.com/og/{mid}.jpg">' in html
        assert '<meta name="twitter:card" content="summary_large_image">' in html
        assert f'<span class="title">{en}</span>' in html  # 見出しは英語の same 語
        assert f'<span class="title-ja" lang="ja">{ja}</span>' in html  # 日本語の語も本文に出る
        assert f"/#/m/{mid}" in html  # アプリで開くリンク
        assert "https://twitter.com/intent/tweet" in html  # X 共有リンク
        assert urllib.parse.quote(url) in html  # 共有先 URL は静的ページ（エンコード済み）


def test_meaning_og_images(tree):
    """段階⑤: 意味ごとの OG 画像（/og/{id}.jpg）が2件とも JPEG 1200x630。挿絵なし（m002）でも作る。"""
    Image = pytest.importorskip("PIL.Image")
    data, site, art, out = tree
    info = bs.build(data, site, art, out, log=lambda *_: None)
    assert info["og"] == 2
    for mid in ("m001", "m002"):
        og = out / "og" / f"{mid}.jpg"
        assert og.is_file()
        with Image.open(og) as im:
            assert im.format == "JPEG" and im.size == (1200, 630)


def _close(px, target, tol):
    return all(abs(a - b) <= tol for a, b in zip(px, target))


def test_meaning_og_pastes_art_and_tiles_paper(tree):
    """段階⑤: 挿絵のある OG は挿絵の色が実際に入り、紙テクスチャが地にタイル貼りされる（画素で検証）。

    以前のフィクスチャは挿絵が壊れたバイト列で、生成側の try/except が無言で文字だけ OG に
    落ちていたため、貼り付け経路が通っていなくても緑だった。紙テクスチャも無かった。
    """
    Image = pytest.importorskip("PIL.Image")
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    with Image.open(out / "og" / "m001.jpg") as im:
        og1 = im.convert("RGB")
    with Image.open(out / "og" / "m002.jpg") as im:
        og2 = im.convert("RGB")

    def red_count(im):
        px = im.tobytes()
        return sum(1 for i in range(0, len(px), 3) if px[i] >= 180 and px[i + 1] <= 100 and px[i + 2] <= 100)

    # 挿絵は (90, 135) に 360x360 で貼られる。その中心が挿絵の色（純赤）になっている
    assert _close(og1.getpixel((270, 315)), ART_RGB, 60)
    assert red_count(og1) > 50000  # 貼り付け面（360x360）の大半が赤い
    assert red_count(og2) == 0  # 挿絵の無い m002 に赤は一切入らない
    # 紙テクスチャ: 文字も挿絵も無い右下の隅が紙の色で、地色フォールバックとは明確に違う
    corner = og2.getpixel((1150, 590))
    assert _close(corner, PAPER_RGB, 14)
    assert not _close(corner, PAPER_FALLBACK_RGB, 14)


def test_meaning_pages_plurals(tree):
    """段階⑤: 複数形の表示規約（複数冠詞＋複数形＋複数側の性、無い語は理由付き「—」）を固定する。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    h1 = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    h2 = (out / "m" / "m002" / "index.html").read_text(encoding="utf-8")
    assert "plural: <b>desks</b>" in h1  # en: 複数形そのものが出る
    # fr fenêtre: 複数冠詞 les ＋複数形 fenêtres ＋複数側の性（単数の f を引き継ぐ）
    assert ('<span class="pl" dir="ltr">plural: les <b>fenêtres</b> '
            '<span class="badge g-f">f</span></span>') in h2
    # fr bureau は plural=None（複数形の概念のある言語）→ 理由を title / data-tip に持つ「—」
    why = "No plural form (uncountable, plural-only, etc.)"
    assert f'plural: <span class="nm" role="img" tabindex="0" title="{why}"' in h1
    assert f'data-tip="{why}">—</span>' in h1


def test_meaning_pages_none_mark_reason(tree):
    """段階⑤: 性の「—」（複数専用語）は理由を title / aria-label / data-tip に持つ（app.js noneMark と同じ）。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    h1 = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    why = "This language has grammatical gender, but this word has none (e.g. plural-only nouns)"
    assert f'<span class="nm badge g-x" role="img" tabindex="0" title="{why}"' in h1  # de Möbel の性の「—」
    assert f'aria-label="{why}" data-tip="{why}">—</span>' in h1


def test_meaning_page_json_ld(tree):
    """段階⑤: JSON-LD は DefinedTerm で、name は英語見出し。閉じタグは要素自身の1つだけ。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    assert "application/ld+json" in html
    block = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
    assert block is not None
    ld = json.loads(block.group(1))
    assert ld["@type"] == "DefinedTerm" and ld["name"] == "desk"
    assert html.count("</script>") == 1  # JSON の中身由来の未エスケープ </script> が無い


def test_meaning_page_json_ld_escapes_script_close(tree):
    """段階⑤: gloss に </script> が混ざっても JSON-LD 内では <\\/ にエスケープされ、パースも壊れない。"""
    data, site, art, out = tree
    m = json.loads((data / "m001.json").read_text(encoding="utf-8"))
    m["gloss"]["en"] = "Definition of desk </script>."
    (data / "m001.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    block = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
    assert block is not None and "<\\/script>" in block.group(1)
    ld = json.loads(block.group(1))
    assert ld["description"] == "Definition of desk </script>."
    assert html.count("</script>") == 1


def test_meaning_page_share_link(tree):
    """段階⑤: X 共有リンクは別タブで開き、rel に noopener を付ける。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    tag = re.search(r'<a class="xshare"[^>]*>', html)
    assert tag is not None
    assert 'target="_blank"' in tag.group(0)
    rel = re.search(r'rel="([^"]*)"', tag.group(0))
    assert rel is not None and "noopener" in rel.group(1)


def _share_text(html):
    """X 共有リンク（a.xshare）の text パラメータを URL デコードして返す。"""
    tag = re.search(r'<a class="xshare"[^>]*>', html)
    assert tag is not None
    href = re.search(r'href="([^"]*)"', tag.group(0))
    assert href is not None
    query = urllib.parse.parse_qs(urllib.parse.urlparse(href.group(1).replace("&amp;", "&")).query)
    return query["text"][0]


def test_meaning_page_share_text_has_hashtag(tree):
    """#35: シェア文は末尾に #LanguageLearning を付ける。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    text = _share_text(html)
    assert text.endswith("#LanguageLearning")
    assert text == "desk — Definition of desk. #LanguageLearning"


def test_meaning_page_share_text_long_gloss_keeps_hashtag(tree):
    """#35: gloss が非常に長くても本文側がトリムされ、タグは完全な形で末尾に残る。"""
    data, site, art, out = tree
    m = json.loads((data / "m001.json").read_text(encoding="utf-8"))
    m["gloss"]["en"] = ("A very long definition. " + "word " * 100).strip()  # 末尾空白はスキーマ違反
    (data / "m001.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    text = _share_text(html)
    assert text.endswith("#LanguageLearning")  # タグが途中で切れていない
    assert len(text) <= 200
    # 本文が過剰に切り捨てられていない（見出し＋定義の冒頭がそのまま残り、上限近くまで使っている）
    assert text.startswith("desk — A very long definition.")
    assert len(text) > 180


def test_meaning_page_share_text_without_gloss_has_hashtag(tree):
    """#35: gloss の en が無い意味でも、シェア文は見出しのみ＋タグで、タグが末尾に付く。"""
    data, site, art, out = tree
    m = json.loads((data / "m001.json").read_text(encoding="utf-8"))
    m["gloss"]["en"] = None
    (data / "m001.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m001" / "index.html").read_text(encoding="utf-8")
    text = _share_text(html)
    assert text.endswith("#LanguageLearning")
    assert text == "desk #LanguageLearning"  # gloss 無しなので「 — 」区切りも定義文も入らない
    assert len(text) <= 200


def test_meaning_page_share_text_long_headline_without_gloss_keeps_hashtag(tree):
    """#35: gloss が無く見出しのみが長い場合も、見出し側がトリムされタグは完全な形で末尾に残る。"""
    data, site, art, out = tree
    m = json.loads((data / "m002.json").read_text(encoding="utf-8"))
    m["gloss"]["en"] = None
    m["words"]["en"][0]["word"] = "headline" * 30  # 200字を超える見出し（1語）
    m["example"]["en"] = f"I see the **{m['words']['en'][0]['word']}**."  # 例文の **語** は語と一致させる（検査要件）
    (data / "m002.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    bs.build(data, site, art, out, log=lambda *_: None)
    html = (out / "m" / "m002" / "index.html").read_text(encoding="utf-8")
    text = _share_text(html)
    assert text.endswith("#LanguageLearning")  # タグが途中で切れていない
    assert len(text) <= 200
    assert text.startswith("headlineheadline")  # 見出しの冒頭は残っている


def test_sitemap_and_headers_for_meaning_pages(tree):
    """段階⑤: sitemap はトップ＋意味ごと（計3件）、_headers に /og/* のキャッシュ規則。"""
    data, site, art, out = tree
    bs.build(data, site, art, out, log=lambda *_: None)
    sm = (out / "sitemap.xml").read_text(encoding="utf-8")
    assert sm.count("<url>") == 3
    assert "<loc>https://noun-gender.llll-ll.com/</loc>" in sm
    assert "<loc>https://noun-gender.llll-ll.com/m/m001/</loc>" in sm
    assert "<loc>https://noun-gender.llll-ll.com/m/m002/</loc>" in sm
    headers = (out / "_headers").read_text(encoding="utf-8")
    assert "/og/*\n  Cache-Control: public, max-age=604800" in headers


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
