# 開発メモ

正本データは `data/words/` の語ファイル（1語1ファイルの JSON）。旧 CSV は PR 3 で消した。

- 語ファイルの形・書式・検査の規則: [docs/data-model.md](../docs/data-model.md)（正本の仕様）と `data/schema/word.schema.json`
- 語ファイルを直す手順・コマンド・語ファイルからアプリまでの今の流れ: [docs/data-pipeline.md](../docs/data-pipeline.md)
- データ作業の進め方（1回50語ずつ）: [Issue #10](https://github.com/kako-jun/noun-gender/issues/10)

語ファイルを直したら、コミットの前に次を実行する（コマンドは [CLAUDE.md](../CLAUDE.md) の「データ更新手順」と同じ）。検査のエラー（E・D）が無いときだけコミットする。

```bash
uv run python3 scripts/fmt.py                                  # 語ファイルを正規形に書き直す
uv run --with jsonschema==4.26.0 python3 scripts/validate.py   # 語ファイルの検査
```

schema（`data/schema/word.schema.json`）を変えたら `npm run gen-types` で TS の型 `src/types/word.ts` を作り直す。
検索索引は `npm run build-data`（`npm run build` の前にも prebuild で動く。生成物の `public/data/`・`src/generated/` は git に入れない）。

アプリは PR 5 から D1 を読まず、検索索引と語ファイルから作った静的な語ページを使う。語ファイルを直すと次のビルドでアプリに届く。D1 の同期のスクリプト（`scripts/sync_to_d1.py`・`scripts/d1_sync_all.sh`・`scripts/d1_reset.sh`）は旧 CSV を読むので、もう使えない（PR 7 まで残す）。
