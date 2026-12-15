# データの流れ（正本の語ファイルと、アプリが読むデータ）

noun-gender の正本データは `data/words/` の語ファイル（1語1ファイルの JSON、4,592ファイル）。
語ファイルの形・書式・検査の規則は [docs/data-model.md](data-model.md) に全部ある。この文書は、語ファイルを直す手順と、語ファイルから検索索引を作る手順と、語ファイルからアプリまでの今の流れを書く。

## 正本: `data/words/` の語ファイル

- 場所: `data/words/{slug の先頭1文字}/{slug}.json`。例 `data/words/b/bank.json`（data-model.md 2章）。
- 形の定義: `data/schema/word.schema.json`。JSON Schema で書けない規則は data-model.md 5章。
- 1語の中に意味（sense）がいくつかあり、訳語と性は意味ごとに持つ。性のある8言語（fr, de, es, it, pt, ru, ar, hi）の訳は訳語と性、見出し訳の2言語（ja, zh）の訳は短い見出し訳だけ（data-model.md 3章）。
- 訳の確からしさを `status`（`legacy`・`filled`・`reviewed`）で持つ。旧 CSV から移した訳は全部 `legacy`（data-model.md 3.5）。

## 語ファイルを直す手順

1. 語ファイルを直す（手で直してもよい）。
2. 正規形に書き直す: `uv run python3 scripts/fmt.py`
3. 検査する: `uv run --with jsonschema==4.26.0 python3 scripts/validate.py`
   - エラー（E・D）が1つでもあれば終了コード 1。エラーが無いときだけコミットする。
   - 警告（W）は一覧が出るだけ。PR 3 の時点の警告は W01 50件・W03 1件・W04 1件・W07 64件（data-model.md 5.4・7.3）。
4. 語ファイルの削除と名前の変更（slug を変えること）は、手順を決めるまで CI のエラー（D04）になる。意味の id は消さずに `retired` に記録する（data-model.md 3.7）。
5. `data/schema/word.schema.json` を変えたときは、TS の型を作り直して同じ PR に入れる: `npm run gen-types`（data-model.md 3章）。

データ作業の進め方（意味を分ける・訳を埋める・legacy の訳を確かめる。1回50語ずつ）は [Issue #10](https://github.com/kako-jun/noun-gender/issues/10) で決める。

## コマンド

```bash
# 語ファイルを正規形に書き直す（--check は書き直さずに一覧を出し、正規形でないファイルがあれば終了コード 1）
uv run python3 scripts/fmt.py
uv run python3 scripts/fmt.py --check

# 語ファイルの検査（--strict を付けると警告でも終了コード 1）
uv run --with jsonschema==4.26.0 python3 scripts/validate.py
# 変更前と比べる検査 D01〜D04 も（基準のブランチとの merge-base と、作業ツリーを比べる）
uv run --with jsonschema==4.26.0 python3 scripts/validate.py --base origin/main

# schema・例・文書の突き合わせと、スクリプトのテスト
uv run --with jsonschema==4.26.0 python3 scripts/check_schema_examples.py
PYTHONDONTWRITEBYTECODE=1 uv run --with jsonschema==4.26.0 python3 -m unittest discover -s scripts/tests
```

### 検索索引と型（Node。PR 4 から）

Node 22.18 以上（`.node-version` は `22`）で、`.ts` を型を外して直接動かす。npm の依存は使わないので、`npm install` しなくても動く。

```bash
# 語ファイルから検索索引 public/data/index.{hash}.json と src/generated/data-manifest.ts を作る
# （npm run build の前に prebuild で自動で動く。行数と大きさを毎回出す）
npm run build-data
# brotli の大きさ・検索キーの欄の数・ヒープの差も出す（data-model.md 8.4）
node --expose-gc scripts/build-data.ts --measure

# schema から TS の型 src/types/word.ts を作り直す（--check は書かずに比べ、違えば終了コード 1）
npm run gen-types
node scripts/gen-types.ts --check

# Node のテスト（scripts/tests/*.test.ts）
npm run test:data
```

- `public/data/` と `src/generated/` は生成物なので git に入れない（`.gitignore`）。
- `build-data.ts` は索引に要る形だけを確かめる。合わない語ファイルがあれば「パス: 説明」を全部出し、ファイルを1つも書かずに終了コード 1 で止める（data-model.md 10章の 43.）。全部の規則の検査は `validate.py`。引数の誤り・指定したディレクトリが無い・ファイルを読み書きできない（権限が無いなど）ときは1行のメッセージで終了コード 2（10章の 44.・52.）。
- 索引の gzip が 450 KiB か行数が 6,300 を超えたら警告を出す（ビルドは止めない。data-model.md 8.4）。

PR では GitHub Actions（`.github/workflows/data.yml`）が、テスト・schema と例の突き合わせ・例の検査・`--base` 付きの語ファイルの検査・`fmt.py --check` と、Node の版の確認・`gen-types.ts --check`・Node のテスト・索引のビルドを動かす（data-model.md 5章の冒頭・10章の 48.）。

## 語ファイルからアプリまで（今の流れ）

| 段階 | 状態 |
|---|---|
| 正本 | `data/words/` の語ファイル（PR 3 から） |
| 語ファイル → 索引 | PR 4 から。`npm run build` の前に prebuild の `scripts/build-data.ts` が、語ファイルから検索・一覧・クイズ用の索引 `public/data/index.{hash}.json` と `src/generated/data-manifest.ts` を作る（data-model.md 8章）。`npm run dev`・`npm run typecheck` の前にも動く（predev・pretypecheck） |
| 索引 → アプリ | PR 5 から。検索・一覧・クイズ・統計のページを開くと、ブラウザが索引を読む（`src/lib/search.ts`。data-model.md 8.3） |
| 語ファイル → 語ページ | PR 5 から。`npm run build` が `src/lib/data.ts` で全部の語ファイルを読み、語ページ `/word/{slug}` と sitemap を静的に作る |
| D1 と KV | PR 5 からアプリは読まない。設定（`wrangler.jsonc`）を外すかどうかは PR 7 で kako-jun が決める（data-model.md 9章） |

語ファイルを直すと、次のビルド（とデプロイ）でアプリに出る。デプロイは手動の `npm run deploy` で、main にマージしてもデプロイされない（PR 7 で決める）。

### D1 の同期のスクリプト（使えない）

- D1 を入れ直すことはできない（PR 5 からアプリは D1 を読まないので、入れ直す必要も無い）。D1 の同期のスクリプト `scripts/sync_to_d1.py`・`scripts/d1_sync_all.sh`・`scripts/d1_reset.sh`・`scripts/d1_schema.sql` は旧 CSV を読むもので、旧 CSV は PR 3 で消した。
  - `d1_sync_all.sh` と `d1_reset.sh` は D1 の中身を消してから CSV を読むので、旧 CSV が1つでも無ければ D1 に触る前に止める。`sync_to_d1.py` も旧 CSV が無ければ止める。
  - 4つのファイルは、PR 7 で D1 を外すかどうかが決まるまで消さずに残す。

## 旧 CSV（PR 3 で消したもの）

PR 3 までの正本は `data/` のタブ区切りの CSV（`words.csv`・`translations_{lang}.csv`・`example_translations.csv`・`memory_tricks_creation.csv`）だった。

- 旧 CSV は git の履歴に残っている。PR 3 の基準のコミット `bd080d1` の `data/` にある（例 `git show bd080d1:data/words.csv`）。
- 旧 CSV から語ファイルへの移し方（残したもの・捨てたもの）は data-model.md 7章。移行のスクリプト `scripts/migrate_from_csv.py` は、移行の記録としてテストと一緒に残してある。
- 旧 CSV の規則（列・性の値・作成の手順・D1 との対応）を書いたこの文書の前の版は、`git show bd080d1:docs/data-pipeline.md` で読める。
