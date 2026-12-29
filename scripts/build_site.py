#!/usr/bin/env python3
"""新サイト（静的）のビルド。data/meanings/*.json を検査してから dist/ を作る。

実行:
    uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py
    uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py --out dist --data data/meanings

作るもの（dist/）:
    index.html      site/index.html（データ版 __DATA_VERSION__ を meanings.json の内容ハッシュに置換）
    css/ js/ assets/ site/ をそのまま
    meanings.json   意味の全データ（画面に要る項目だけ。source は落とし、evidence は残す）
    meaning-art/    挿絵（meanings.json の art が指す、実在するファイルだけ）
    m/{id}/index.html  意味ごとの静的ページ（OG メタ・JSON-LD DefinedTerm・語と性・複数形を本文に。JS なしで読める）
    og/{id}.jpg     意味ごとの共有カード画像（1200x630 JPEG。scripts/gen_og.py と同じ紙・墨・書体）
    robots.txt  sitemap.xml（トップ＋意味ごと）  manifest.webmanifest  og-image.png（site/ から）
    404.html  _headers  favicon.ico  apple-touch-icon.png（ルート直下）

データの件数に依存しない（1件でも数千件でも同じ手順）。検査が通らなければ dist は作らない（終了コード 1）。
dist は git に入れない（.gitignore）。
"""

import argparse
import hashlib
import html as html_mod
import json
import re
import shutil
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = Path(__file__).resolve().parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import validate_meanings as vm  # noqa: E402

NON_GENDERED = {"ja", "en", "zh"}
WORD_KEYS = ["word", "article", "gender", "plural", "pluralArticle", "tier", "checked", "evidence"]  # evidence はクイズの「根拠」表示用（kaikki / claude / codex。無ければ []）

HEADERS = """# 静的アセットの配信ヘッダ（Cloudflare Workers static assets。docs/site-architecture.md「配信ヘッダ」）
# CSP 本体は入れない: index.html のインライン onerror（挿絵の読み込み失敗で img を外す）が CSP の unsafe-inline を要るため。
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
/assets/*
  Cache-Control: public, max-age=604800
/meaning-art/*
  Cache-Control: public, max-age=604800
/favicon.ico
  Cache-Control: public, max-age=86400
/apple-touch-icon.png
  Cache-Control: public, max-age=86400
/js/*
  Cache-Control: public, max-age=300
/css/*
  Cache-Control: public, max-age=300
/meanings.json
  Cache-Control: public, max-age=300
/og/*
  Cache-Control: public, max-age=604800
"""

ROBOTS = "User-agent: *\nAllow: /\n\nSitemap: https://noun-gender.llll-ll.com/sitemap.xml\n"

BASE_URL = "https://noun-gender.llll-ll.com"
SHARE_HASHTAG = "#LanguageLearning"  # 意味ページの X シェア文の末尾に付けるハッシュタグ（#35）
# 辞書言語の並び（正本は site/js/i18n.js の DICT_LANG_ORDER。静的ページの語の表もこの順）
DICT_LANG_ORDER = ["en", "ja", "zh", "fr", "de", "es", "it", "pt", "ru", "ar", "hi"]
# 分野名の英語表記（site/js/i18n.js の DOMAIN の en）
DOMAIN_EN = {"body": "body", "person": "people", "food": "food", "nature": "nature", "time": "time",
             "place": "places", "object": "objects", "animal": "animals", "emotion": "emotions",
             "abstract": "abstract", "culture": "culture", "tech": "technology", "economy": "economy"}
# 性の概念を持つ言語（site/js/app.js の HAS.gender と同じ。ja・en・zh は空白、性のある言語の複数専用語は「—」）
HAS_GENDER = {"fr", "de", "es", "it", "pt", "ru", "ar", "hi"}
# 冠詞・複数形の概念を持つ言語（site/js/app.js の HAS.article / HAS.plural と同じ）
HAS_ARTICLE = {"fr", "de", "es", "it", "pt", "ar"}
HAS_PLURAL = {"en", "fr", "de", "es", "it", "pt", "ru", "ar", "hi"}
# 複数冠詞から分かる複数側の性（site/js/app.js の PL_ART_GENDER と同じ）
PL_ART_GENDER = {"es": {"los": "m", "las": "f"}, "it": {"i": "m", "gli": "m", "le": "f"}, "pt": {"os": "m", "as": "f"}}
# 「—」の理由文（site/js/i18n.js の noneGender / nonePgender / nonePlural / noneArticle の en。静的ページの他のラベルと同じく英語）
NONE_REASON_EN = {
    "gender": "This language has grammatical gender, but this word has none (e.g. plural-only nouns)",
    "pgender": "No gender distinction in the plural",
    "article": "No article",
    "plural": "No plural form (uncountable, plural-only, etc.)",
}
# noneMark の kind → 概念の対応（site/js/app.js の NONE と同じ）
_NONE_CONCEPT = {"gender": HAS_GENDER, "pgender": HAS_GENDER, "article": HAS_ARTICLE, "plural": HAS_PLURAL}


def sitemap_xml(meanings: list[dict], lastmod: str) -> str:
    urls = [f"  <url><loc>{BASE_URL}/</loc><lastmod>{lastmod}</lastmod></url>"]
    urls += [f"  <url><loc>{BASE_URL}/m/{m['id']}/</loc><lastmod>{lastmod}</lastmod></url>" for m in meanings]
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "\n".join(urls) + "\n</urlset>\n")


# ---- 意味ごとの静的ページ（/m/{id}/）と OG 画像（/og/{id}.jpg） ----
def _esc(s) -> str:
    return html_mod.escape(str(s), quote=True)


def _same_words(m: dict, lang: str) -> list[str]:
    return [w["word"] for w in m["words"].get(lang, []) if w["tier"] == "same"]


def headline_en(m: dict) -> str:
    """見出し（英語の same 語）。無ければ辞書言語の並びで最初の same 語、それも無ければ最初の語・id。"""
    for lang in DICT_LANG_ORDER:
        ws = _same_words(m, lang)
        if ws:
            return " / ".join(ws)
    for lang in DICT_LANG_ORDER:
        ws = m["words"].get(lang, [])
        if ws:
            return ws[0]["word"]
    return m["id"]


def _trim(text: str, limit: int = 160) -> str:
    text = " ".join(str(text).split())
    if len(text) <= limit:
        return text
    cut = text[:limit - 1].rsplit(" ", 1)[0] or text[:limit - 1]
    return cut + "…"


def _needs_space(article: str) -> bool:
    return not article.endswith(("'", "’")) and article != "ال"


def _with_art(article, word: str) -> str:
    return (article + (" " if _needs_space(article) else "") + word) if article else word


def _none_mark(lang: str, kind: str) -> str:
    """app.js の noneMark(): 概念のある言語で値が無いときの「—」（理由を title・aria-label・data-tip に持つ）。概念の無い言語は空白。"""
    if lang not in _NONE_CONCEPT[kind]:
        return ""
    why = _esc(NONE_REASON_EN[kind])
    cls = "nm badge g-x" if kind in ("gender", "pgender") else "nm"
    return f'<span class="{cls}" role="img" tabindex="0" title="{why}" aria-label="{why}" data-tip="{why}">—</span>'


def _gender_mark(lang: str, gender: str, kind: str = "gender") -> str:
    """app.js の badge()/genderMark() と同じ記号をテキストで（m/f/n/mf の札、複数専用語は「—」、概念の無い言語は空白）。"""
    if lang not in HAS_GENDER:
        return ""
    if gender == "—":
        return _none_mark(lang, kind)
    return f'<span class="badge g-{_esc(gender)}">{_esc(gender)}</span>'


def _plural_gender(lang: str, w: dict) -> str:
    """app.js の pluralGender(): de・ru は複数形に性の区別が無い（「—」）。es・it・pt は複数冠詞から、他は単数の性。"""
    if lang in ("de", "ru"):
        return "—"
    by_art = PL_ART_GENDER.get(lang, {}).get(str(w["pluralArticle"]).lower()) if w.get("pluralArticle") else None
    return by_art or w["gender"]


def _plural_html(lang: str, w: dict) -> str:
    """app.js の cellHtml() の複数形部分: 複数形があれば「plural: {複数冠詞} {複数形}」＋複数側の性の札、
    無ければ概念のある言語（ja・zh 以外）だけ「plural: —」。ja・zh は複数形の要素自体を出さない。"""
    if w.get("plural"):
        pgm = _gender_mark(lang, _plural_gender(lang, w), "pgender")
        pg = f" {pgm}" if pgm else ""
        if w.get("pluralArticle"):
            pa = _esc(w["pluralArticle"]) + (" " if _needs_space(w["pluralArticle"]) else "")
        else:
            nm = _none_mark(lang, "article")
            pa = f"{nm} " if nm else ""
        inner = f"{pa}<b>{_esc(w['plural'])}</b>"
        if lang == "ar":
            inner = f'<bdi dir="rtl">{inner}</bdi>'
        return f'<span class="pl" dir="ltr">plural: {inner}{pg}</span>'
    nm = _none_mark(lang, "plural")
    return f'<span class="pl">plural: {nm}</span>' if nm else ""


def _rich(text: str) -> str:
    """app.js の rich(): **語** を <b> にする。"""
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", _esc(text))


def meaning_page_html(m: dict) -> str:
    mid = m["id"]
    url = f"{BASE_URL}/m/{mid}/"
    headline = headline_en(m)
    ja_headline = " / ".join(_same_words(m, "ja"))
    gloss_en = (m["gloss"] or {}).get("en") or ""
    gloss_ja = (m["gloss"] or {}).get("ja") or ""
    desc = _trim(gloss_en) if gloss_en else headline
    domain_en = DOMAIN_EN.get(m["domain"], m["domain"])
    broader = m.get("broader") or {}
    example_en = (m["example"] or {}).get("en")
    n = int(mid[1:]) if mid[1:].isdigit() else 0

    rows = []
    for lang in DICT_LANG_ORDER:
        ws = m["words"].get(lang) or []
        if not ws:
            continue  # 語の無い言語は行ごと出さない
        cells = []
        for w in ws:
            art = (f'<span class="art">{_esc(w["article"])}{" " if _needs_space(w["article"]) else ""}</span>' if w["article"]
                   else _none_mark(lang, "article"))
            mark = _gender_mark(lang, w["gender"])
            cells.append(
                f'<span class="cell"><span class="c-word" dir="{"rtl" if lang == "ar" else "ltr"}">{art}'
                f'<span class="word" lang="{lang}">{_esc(w["word"])}</span></span>'
                f'<span class="c-badge">{mark}</span><span class="c-pl">{_plural_html(lang, w)}</span></span>')
        rows.append(f'<div class="row" data-lang="{lang}"><div class="lang"><b class="lc">{lang}</b></div>'
                    f'<div class="cells">{"".join(cells)}</div></div>')

    ld = {
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        "@id": url,
        "name": headline,
        "description": gloss_en,
        "url": url,
        "inLanguage": [lang for lang in DICT_LANG_ORDER if m["words"].get(lang)],
        "isPartOf": {"@type": "DefinedTermSet", "@id": f"{BASE_URL}/#dictionary"},
    }
    # タグが200字制限で切れないよう、本文を先にタグ分（空白込み）短くトリムしてから末尾に付ける
    share_tag = f" {SHARE_HASHTAG}"
    share_body = (_trim(f"{headline} — {gloss_en}", 200 - len(share_tag)) if gloss_en
                  else _trim(headline, 200 - len(share_tag)))
    share_text = share_body + share_tag
    tweet = ("https://twitter.com/intent/tweet?text=" + urllib.parse.quote(share_text)
             + "&url=" + urllib.parse.quote(url))
    pic = (f'<img class="pic" src="/{_esc(m["art"])}" alt="{_esc(gloss_en)}" width="72" height="72">'
           if m.get("art") else "")
    ja_title = f' <span class="title-ja" lang="ja">{_esc(ja_headline)}</span>' if ja_headline and ja_headline != headline else ""
    broader_html = ""
    if broader.get("en"):
        ja_b = f' <span lang="ja">{_esc(broader["ja"])}</span>' if broader.get("ja") else ""
        broader_html = (f'<div class="ib"><div class="ilw"><span class="il">kind of</span></div>'
                        f'<div class="ic">{_esc(broader["en"])}{ja_b}</div></div>')
    example_html = ""
    if example_en:
        example_html = (f'<div class="ib"><div class="ilw"><span class="il">example</span></div>'
                        f'<div class="ic ex" lang="en" dir="auto"><i>{_rich(example_en)}</i></div></div>')
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{_esc(headline)} - Noun Gender</title>
<meta name="description" content="{_esc(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Noun Gender">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{_esc(headline)} - Noun Gender">
<meta property="og:description" content="{_esc(desc)}">
<meta property="og:image" content="{BASE_URL}/og/{mid}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{_esc(headline)} - Noun Gender">
<meta name="twitter:description" content="{_esc(desc)}">
<meta name="twitter:image" content="{BASE_URL}/og/{mid}.jpg">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False).replace("</", "<\\/")}</script>
<link rel="stylesheet" href="/css/style.css">
<style>.title-ja{{font-size:1rem;font-weight:400}}.m-actions{{display:flex;flex-wrap:wrap;gap:12px;margin:18px 0 8px}}.m-actions a{{display:inline-grid;place-items:center;min-height:48px;padding:6px 18px;color:var(--ink);text-decoration:none;font-weight:700;border:3px solid transparent;border-image:url(/assets/ink-btn-1.webp) 6/3px/0 repeat}}.m-actions a.xshare{{border-image-source:url(/assets/ink-btn-2.webp);font-weight:400}}</style>
</head>
<body>
<header><h1><a href="/" style="color:inherit;text-decoration:none">Noun Gender</a></h1><p>A dictionary of noun gender, organized by meaning.</p></header>
<main>
<article class="card v{n % 3}" data-id="{_esc(mid)}">
<div class="cardhead">{pic}<span class="title">{_esc(headline)}</span>{ja_title}
<span class="tag" data-dom="{_esc(m["domain"])}" lang="en">{_esc(domain_en)}</span></div>
<div class="rows">
{broader_html}
<div class="ib"><div class="ilw"><span class="il">definition</span></div><div class="ic"><div class="gl" lang="en" dir="auto">{_esc(gloss_en)}</div>{f'<div class="gl" lang="ja" dir="auto">{_esc(gloss_ja)}</div>' if gloss_ja else ""}</div></div>
{example_html}
<div class="rtop"></div>
{"".join(rows)}</div></article>
<div class="m-actions"><a href="{BASE_URL}/#/m/{mid}">Noun Gender で開く / Open in Noun Gender</a><a class="xshare" href="{_esc(tweet)}" target="_blank" rel="noopener">X で共有 / Share on X</a></div>
</main>
</body>
</html>
"""


def _og_font(size: int):
    from PIL import ImageFont
    for p in ("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc", "/usr/share/fonts/noto-cjk/NotoSerifCJK-Bold.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"):
        if Path(p).is_file():
            return ImageFont.truetype(p, size)
    raise SystemExit("フォントが無い")


def _wrap(draw, text: str, font, max_width: int, max_lines: int) -> list[str]:
    lines, cur = [], ""
    for word in str(text).split():
        trial = f"{cur} {word}".strip()
        if cur and draw.textlength(trial, font=font) > max_width:
            lines.append(cur)
            cur = word
            if len(lines) >= max_lines:
                return lines
        else:
            cur = trial
    if cur and len(lines) < max_lines:
        lines.append(cur)
    return lines


def gen_meaning_og(m: dict, art_dir: Path, site_dir: Path, out_path: Path) -> bool:
    """意味ごとの OG 画像（1200x630 JPEG）。gen_og.py と同じ紙・墨・書体。挿絵が無ければ文字だけ。"""
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        raise SystemExit("OG 画像の生成に pillow が要る（uv run --with pillow ...）")
    W, H = 1200, 630
    INK = (45, 33, 20)
    INK2 = (96, 76, 52)
    bg = Image.new("RGB", (W, H), (230, 217, 180))
    paper_path = site_dir / "assets" / "paper.webp"
    if paper_path.is_file():
        try:
            paper = Image.open(paper_path).convert("RGB")
            for x in range(0, W, paper.width):
                for y in range(0, H, paper.height):
                    bg.paste(paper, (x, y))
        except Exception:
            pass
    has_art = False
    art_name = m.get("art")
    if art_name:
        art_file = art_dir / Path(str(art_name)).name
        if art_file.is_file():
            try:
                icon = Image.open(art_file).convert("RGB").resize((360, 360), Image.LANCZOS)
                d0 = ImageDraw.Draw(bg)
                ix, iy = 90, (H - 360) // 2
                d0.rectangle((ix - 3, iy - 3, ix + 362, iy + 362), outline=INK2, width=3)
                bg.paste(icon, (ix, iy))
                has_art = True
            except Exception:
                has_art = False
    d = ImageDraw.Draw(bg)
    tx = 510 if has_art else 90
    max_w = W - tx - 60
    headline = headline_en(m)
    size = 76
    while size > 30 and d.textlength(headline, font=_og_font(size)) > max_w:
        size -= 6
    d.text((tx, 150), headline, font=_og_font(size), fill=INK)
    d.line((tx, 268, tx + min(600, max_w), 268), fill=INK2, width=3)
    gloss = (m["gloss"] or {}).get("en") or ""
    gloss_lines = _wrap(d, gloss, _og_font(38), max_w, 2)
    if gloss_lines and " ".join(gloss_lines) != " ".join(str(gloss).split()):
        gloss_lines[-1] += "…"  # 2行に収まらず切り捨てたときは省略記号を付ける
    for i, line in enumerate(gloss_lines):
        d.text((tx, 300 + i * 52), line, font=_og_font(38), fill=INK2)
    d.text((tx, 440), "Noun Gender", font=_og_font(40), fill=INK)
    d.text((tx, 500), "noun-gender.llll-ll.com", font=_og_font(28), fill=INK2)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bg.save(out_path, "JPEG", quality=85, optimize=True)
    return True

ROOT_ICONS = ["favicon.ico", "apple-touch-icon.png"]  # ブラウザがルート直下の既定パスで取りに来る（scripts/gen_icons.py が site/ に作る）

NOT_FOUND = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>404 - Noun Gender</title>
<link rel="stylesheet" href="/css/style.css">
</head>
<body>
<header><h1>Noun Gender</h1><p>404</p></header>
<main><div class="empty"><p>Page not found.</p><p><a href="/">Noun Gender</a></p></div></main>
</body>
</html>
"""


def load_meanings(data_dir: Path) -> list[dict]:
    items = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(data_dir.glob("*.json"))]
    return sorted(items, key=lambda m: (len(m["id"]), m["id"]))


def to_site_meaning(m: dict, art_dir: Path) -> tuple[dict, str | None]:
    """画面に要る項目だけにする。挿絵のファイルが無ければ art は null（404 を出さない）。"""
    art_file = art_dir / m["art"]
    out = {
        "id": m["id"],
        "art": f"meaning-art/{m['art']}" if art_file.is_file() else None,
        "domain": m["domain"],
        "broader": m["broader"],
        "gloss": m["gloss"],
        "example": m["example"],
        "words": {lang: [{k: (w.get(k) or []) if k == "evidence" else w[k] for k in WORD_KEYS} for w in ws] for lang, ws in m["words"].items()},
    }
    return out, (m["art"] if art_file.is_file() else None)


def build(data_dir: Path, site_dir: Path, art_dir: Path, out_dir: Path, validate: bool = True, log=print) -> dict:
    data_dir, site_dir, art_dir, out_dir = (Path(p).resolve() for p in (data_dir, site_dir, art_dir, out_dir))
    if validate:
        code = vm.run([data_dir], strict=False, out=log)
        if code != 0:
            raise SystemExit("data/meanings の検査に失敗したので dist を作らない")
    if out_dir in (ROOT, data_dir, site_dir, art_dir) or out_dir in data_dir.parents or out_dir in site_dir.parents:
        raise SystemExit(f"出力先 {out_dir} が危ない（データやソースを含む）")

    meanings, arts = [], []
    for m in load_meanings(data_dir):
        sm, art = to_site_meaning(m, art_dir)
        meanings.append(sm)
        if art:
            arts.append(art)
    payload = {
        "v": 1,
        "langs": [{"c": c, "g": c not in NON_GENDERED} for c in vm.LANGS],
        "meanings": meanings,
    }
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    version = hashlib.sha256(body.encode("utf-8")).hexdigest()[:10]

    if out_dir.exists():
        shutil.rmtree(out_dir)
    shutil.copytree(site_dir, out_dir)
    (out_dir / "meanings.json").write_text(body, encoding="utf-8")
    index = out_dir / "index.html"
    html = index.read_text(encoding="utf-8").replace("__DATA_VERSION__", version).replace("__BUILD__", build_label())
    html = html.replace("__N_MEANINGS__", str(len(meanings))).replace("__N_LANGS__", str(len(vm.LANGS)))
    html = html.replace("__LANGS_JSON__", json.dumps(vm.LANGS))
    index.write_text(html, encoding="utf-8")
    (out_dir / "robots.txt").write_text(ROBOTS, encoding="utf-8")
    (out_dir / "sitemap.xml").write_text(sitemap_xml(meanings, build_label()), encoding="utf-8")
    if arts:
        (out_dir / "meaning-art").mkdir()
        for a in arts:
            shutil.copy2(art_dir / a, out_dir / "meaning-art" / a)
    # 意味ごとの静的ページと OG 画像（件数に依存しない）
    pages, og_images = 0, 0
    for sm in meanings:
        page_dir = out_dir / "m" / sm["id"]
        page_dir.mkdir(parents=True, exist_ok=True)
        (page_dir / "index.html").write_text(meaning_page_html(sm), encoding="utf-8")
        pages += 1
        if gen_meaning_og(sm, art_dir, site_dir, out_dir / "og" / f"{sm['id']}.jpg"):
            og_images += 1
    (out_dir / "404.html").write_text(NOT_FOUND, encoding="utf-8")
    (out_dir / "_headers").write_text(HEADERS, encoding="utf-8")
    info = {"meanings": len(meanings), "words": sum(len(ws) for m in meanings for ws in m["words"].values()),
            "art": len(arts), "version": version, "bytes": len(body.encode("utf-8")),
            "pages": pages, "og": og_images}
    log(f"dist: {info['meanings']} meanings, {info['words']} words, {info['art']} art, {pages} pages, {og_images} og images, meanings.json {info['bytes']} bytes, v={version}")
    return info


def build_label() -> str:
    """フッター右の日付（ISO）: site/・data/ の最終コミット日（中身が変わった日）。取れなければビルド日。時刻・ハッシュは入れない（ビルドのたびに変わるため）。"""
    import datetime
    import subprocess
    root = Path(__file__).resolve().parent.parent
    try:
        d = subprocess.run(["git", "log", "-1", "--format=%cs", "--", "site", "data"], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
        if re.fullmatch(r"\d{4}-\d\d-\d\d", d):
            return d
    except Exception:
        pass
    return datetime.date.today().isoformat()


def check_icons(out_dir: Path) -> None:
    for f in ROOT_ICONS + [f"assets/{n}" for n in ("favicon-16.png", "favicon-32.png", "favicon-48.png", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png")] + ["manifest.webmanifest", "og-image.png"]:
        if not (Path(out_dir) / f).is_file():
            raise SystemExit(f"アイコン {f} が無い（uv run --with pillow python3 scripts/gen_icons.py）")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=str(ROOT / "data" / "meanings"))
    ap.add_argument("--site", default=str(ROOT / "site"))
    ap.add_argument("--art", default=str(ROOT / "art"))
    ap.add_argument("--out", default=str(ROOT / "dist"))
    ap.add_argument("--no-validate", action="store_true", help="検査を飛ばす（テスト用）")
    args = ap.parse_args(argv)
    build(Path(args.data), Path(args.site), Path(args.art), Path(args.out), validate=not args.no_validate)
    check_icons(Path(args.out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
