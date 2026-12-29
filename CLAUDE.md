# noun-gender

名詞の文法上の性を、意味を軸に11言語で並べて引ける静的サイト（https://noun-gender.llll-ll.com）。フレームワーク・DB・API は無い。

## 文書

- [docs/add-meanings.md](docs/add-meanings.md) — 意味を足す手順の正本（定期実行の指示文もここ）。[docs/patch-rules.md](docs/patch-rules.md) は書き手向けの規約
- [docs/site-architecture.md](docs/site-architecture.md) — サイトの構成・表示規約・検査・デプロイ
- [docs/meanings-selection.md](docs/meanings-selection.md) — 最初の意味の選定の記録

## ディレクトリ

```
data/meanings/   意味（1意味1ファイル。正本）      art/      挿絵（mNNN.webp）
data/pending/    挿絵待ちの意味（サイトに出ない）  site/     画面（素の HTML/CSS/JS）
data/words/      在庫（まだ意味にしていない語義。使ったら消す）
data/discarded.jsonl  意味にしなかった語義の記録（追記専用）
scripts/         build_site.py・validate_meanings.py・検査  scripts/pipeline/  意味を足す道具
```

## コマンド

```bash
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/status.py
uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_queue.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_diff.py --base origin/main
uv run --with jsonschema==4.26.0 --with pillow --with numpy --with scipy --with pytest python3 -m pytest scripts/tests -q
uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py
PW_FROM=<playwright のある場所> node scripts/smoke_site.mjs
```

Python は常に `uv run python3` で実行する（`.python-version` は CI と同じ版）。npm の依存はデプロイ用の wrangler だけ。
