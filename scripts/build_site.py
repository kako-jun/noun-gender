#!/usr/bin/env python3
"""新サイト（静的）のビルド。data/meanings/*.json を検査してから dist/ を作る。

実行:
    uv run --with jsonschema==4.26.0 python3 scripts/build_site.py
    uv run --with jsonschema==4.26.0 python3 scripts/build_site.py --out dist --data data/meanings

作るもの（dist/）:
    index.html      site/index.html（データ版 __DATA_VERSION__ を meanings.json の内容ハッシュに置換）
    css/ js/ assets/ site/ をそのまま
    meanings.json   意味の全データ（画面に要る項目だけ。source は落とし、evidence は残す）
    meaning-art/    挿絵（meanings.json の art が指す、実在するファイルだけ）
    robots.txt  sitemap.xml（トップのみ）  manifest.webmanifest  og-image.png（site/ から）
    404.html  _headers  favicon.ico  apple-touch-icon.png（ルート直下）

データの件数に依存しない（1件でも数千件でも同じ手順）。検査が通らなければ dist は作らない（終了コード 1）。
dist は git に入れない（.gitignore）。
"""

import argparse
import hashlib
import json
import re
import shutil
import sys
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
"""

ROBOTS = "User-agent: *\nAllow: /\n\nSitemap: https://noun-gender.llll-ll.com/sitemap.xml\n"

# まずトップだけ。意味ごとの個別 URL は、意味ごとの静的ページを作る次の作業で足す。
SITEMAP = """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://noun-gender.llll-ll.com/</loc><lastmod>{lastmod}</lastmod></url>
</urlset>
"""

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
    return sorted(items, key=lambda m: m["id"])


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
    (out_dir / "sitemap.xml").write_text(SITEMAP.format(lastmod=build_label()), encoding="utf-8")
    if arts:
        (out_dir / "meaning-art").mkdir()
        for a in arts:
            shutil.copy2(art_dir / a, out_dir / "meaning-art" / a)
    (out_dir / "404.html").write_text(NOT_FOUND, encoding="utf-8")
    (out_dir / "_headers").write_text(HEADERS, encoding="utf-8")
    info = {"meanings": len(meanings), "words": sum(len(ws) for m in meanings for ws in m["words"].values()),
            "art": len(arts), "version": version, "bytes": len(body.encode("utf-8"))}
    log(f"dist: {info['meanings']} meanings, {info['words']} words, {info['art']} art, meanings.json {info['bytes']} bytes, v={version}")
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
