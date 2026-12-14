# Noun Gender Learning App - Project Navigation

> **データの形を作り直している途中（[Issue #8](https://github.com/kako-jun/noun-gender/issues/8)）**: 正本データは `data/words/` の語ファイル（1語1ファイルの JSON）。仕様は [docs/data-model.md](docs/data-model.md) と `data/schema/word.schema.json` にある。旧 CSV は PR 3 で消した。PR 4 から `npm run build` の前に語ファイルから検索索引を作るが、アプリはまだ索引も語ファイルも読まず、PR 3 の前に CSV から入れた D1 を読んでいる（PR 5 で索引と語ファイルを読むようにする）。今は、語ファイルを直してもアプリに届かず、D1 を入れ直すこともできない（[docs/data-pipeline.md](docs/data-pipeline.md)）。

## プロジェクト概要
名詞に性別のある言語（ドイツ語、フランス語、スペイン語など）の学習・検索用Webアプリケーション。
Next.js 15 (SSR + @opennextjs/cloudflare) + D1 + KV で実装された、4,592語の多言語翻訳・学習ツール。

## 📋 プロジェクト文書

- **[データモデル仕様（正本）](docs/data-model.md)**: 語ファイルの形・書式・検査の規則・旧 CSV からの移行・検索索引・実装の順序
- **[データの流れ](docs/data-pipeline.md)**: 語ファイルを直す手順・コマンド・語ファイルからアプリまでの今の流れ
- **[システムアーキテクチャ](docs/architecture.md)**: 技術スタック・設計原則・パフォーマンス
- **[API仕様書](docs/api.md)**: エンドポイント・型定義・実装例
- **[UI設計仕様](docs/ui-spec.md)**: デザインシステム・コンポーネント・レスポンシブ

## 🏛️ アーキテクチャ概要

### 技術スタック
- **Frontend**: Next.js 15 (SSR) + TypeScript + Tailwind CSS
- **UI Components**: shadcn/ui + Solarized Theme
- **API**: Next.js API Routes
- **Database**: Cloudflare D1 (SQLite互換・正規化スキーマ)。PR 5 まではアプリが D1 を読む。D1 を外すかどうかは PR 7 で決める
- **Cache**: Cloudflare Workers KV (TTL 1時間)
- **Deploy**: Cloudflare Workers (@opennextjs/cloudflare)

### データ概要
- **英語の見出し語**: 4,592語。1語が1ファイル（`data/words/{slug の先頭1文字}/{slug}.json`）
- **意味**: 1語の中に意味（sense）がいくつかあり、訳語と性は意味ごとに持つ
- **性のある言語（8）**: fr, de, es, it, pt, ru, ar, hi — 訳語と文法上の性
- **見出し訳の言語（2）**: ja, zh — 短い見出し訳だけ（性を持たない）
- 詳細は [docs/data-model.md](docs/data-model.md)

## 🚀 開発ガイド

### 環境セットアップ

Node 22.18 以上（`.node-version` は `22`）。データのスクリプト（`scripts/*.ts`）は npm の依存を使わず、`.ts` を型を外して直接動かす。

```bash
npm run dev        # 開発サーバー起動
npm run lint       # Lint（next lint）
npm run typecheck  # 型チェック（tsc --noEmit）
npm run build      # 本番ビルド（前に prebuild で scripts/build-data.ts が検索索引を作る）
npm run build-data # 語ファイルから検索索引だけを作る（public/data/・src/generated/。git に入れない）
npm run gen-types  # schema から TS の型 src/types/word.ts を作り直す
npm run test:data  # データのスクリプトの Node のテスト（scripts/tests/*.test.ts）
```

Python のスクリプトのテストは下の「データ更新手順」の unittest。

### 主要ディレクトリ
```
src/               # Next.js アプリ本体（PR 5 までは D1 を読む）
├── lib/normalize.ts     # 検索用の正規化（docs/data-model.md 8.2。ビルドとブラウザが使う）
├── lib/search-index.ts  # 検索索引の形の定数と型
├── types/word.ts        # schema から作った語ファイルの型（手で直さない。npm run gen-types）
└── generated/           # build-data.ts が作る data-manifest.ts（git に入れない）
public/data/       # build-data.ts が作る検索索引 index.{hash}.json（git に入れない）
data/
├── words/         # 語ファイル（正本。1語1ファイルの JSON、4,592ファイル）
└── schema/        # 語ファイルの JSON Schema（word.schema.json）と例

scripts/
├── validate.py      # 語ファイルの検査（コミット前に必ず実行）
├── fmt.py           # 語ファイルを正規形に書き直す
├── wordlib.py       # 語ファイルの共通の部品（正規形・正規化・規則）
├── check_schema_examples.py # schema・例・文書の突き合わせ
├── migrate_from_csv.py # 旧 CSV から data/words/ を作った1回だけの移行（記録として残す）
├── build-data.ts    # 語ファイルから検索索引を作る（npm run build の prebuild。部品は lib/build-index.ts・lib/build-files.ts）
├── gen-types.ts     # schema から TS の型 src/types/word.ts を作る（--check で比べるだけ）
├── lib/             # Node のスクリプトの部品
├── tests/           # スクリプトのテスト（Python の unittest と Node の *.test.ts）
├── sync_to_d1.py    # 使えない: 旧 CSV → D1 の同期（旧 CSV は PR 3 で消した。PR 7 まで残す）
├── d1_sync_all.sh   # 使えない: D1 の全削除→全挿入（旧 CSV が無ければ D1 に触る前に止める）
├── d1_reset.sh      # 使えない: D1 のスキーマ再作成→全挿入（同上）
└── d1_schema.sql    # D1 のスキーマ（アプリが今読んでいる D1 の形）

docs/              # プロジェクト文書（data-model.md がデータの正本の仕様）
```

### データ更新手順

語ファイル（`data/words/`）を直したら、正規形に書き直してから検査する。エラーが無いときだけコミットする。

```bash
# 1. 語ファイルを正規形に書き直す（--check は書き直さずに一覧を出し、正規形でなければ終了コード 1）
uv run python3 scripts/fmt.py
uv run python3 scripts/fmt.py --check

# 2. 語ファイルの検査（エラーがあれば終了コード 1。警告は一覧だけ。--strict で警告も失敗にする）
uv run --with jsonschema==4.26.0 python3 scripts/validate.py
# 変更前と比べる検査 D01〜D04 も（基準のブランチとの merge-base と、作業ツリーを比べる）
uv run --with jsonschema==4.26.0 python3 scripts/validate.py --base origin/main

# schema・例・文書が合っているか、とスクリプトのテスト
uv run --with jsonschema==4.26.0 python3 scripts/check_schema_examples.py
PYTHONDONTWRITEBYTECODE=1 uv run --with jsonschema==4.26.0 python3 -m unittest discover -s scripts/tests
```

- `data/schema/word.schema.json` を変えたら `npm run gen-types` で型を作り直し、同じコミットに入れる（CI が `node scripts/gen-types.ts --check` で確かめる）。
- 語ファイルの削除と名前の変更は、手順を決めるまで CI のエラー（D04）になる。意味の id は消さずに `retired` に記録する（[docs/data-model.md](docs/data-model.md) 3.7）。
- データ作業の進め方（1回50語ずつ）は [Issue #10](https://github.com/kako-jun/noun-gender/issues/10) で決める。
- D1 は今、入れ直せない（D1 の同期のスクリプトは旧 CSV を読むもので、旧 CSV は消した）。語ファイルの中身がアプリに届くのは PR 5 から。

PR では GitHub Actions（`.github/workflows/data.yml`）が、テスト・例の検査・語ファイルの整形の確認と、`--base` 付きの語ファイルの検査（E・W と D01〜D04。`data/words/` が無くても動かし、消えた語ファイルは D04 で落ちる）を動かす。Node（`.node-version` の 22）では、型の確認（`gen-types.ts --check`）・Node のテスト・検索索引のビルドを動かす（`npm ci` はしない）。CI は Python 3.13・jsonschema 4.26.0 に固定している（NFC と W04 は Python の版、`invalid/expected.tsv` は jsonschema の版で変わりうる）。リポジトリの根の `.python-version`（`3.13`）で手元の `uv run` も Python 3.13 になるので、上のコマンドのままで CI と同じ版で動く（jsonschema はコマンドの `--with jsonschema==4.26.0` で固定する）。

Python の実行は常に `uv run python3` を使う。

## デザインシステム

UIの生成・修正時は `DESIGN.md` に定義されたデザインシステムに従うこと。定義外の色・フォント・スペーシングを勝手に使わない。
