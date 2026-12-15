# Noun Gender Learning App - Project Navigation

> **データの形を作り直している途中（[Issue #8](https://github.com/kako-jun/noun-gender/issues/8)）**: 正本データは `data/words/` の語ファイル（1語1ファイルの JSON）。仕様は [docs/data-model.md](docs/data-model.md) と `data/schema/word.schema.json` にある。旧 CSV は PR 3 で消した。`npm run build` の前に語ファイルから検索索引を作り（PR 4）、PR 5 からアプリは D1 を読まず、ブラウザが索引を読んで検索・一覧・クイズ・統計を行い、語ページはビルドのときに語ファイルから静的に作る。HTTP の API と記憶術は PR 5 で消した。語ファイルを直すと、次のビルドでアプリに届く（[docs/data-pipeline.md](docs/data-pipeline.md)）。

## プロジェクト概要
名詞に性別のある言語（ドイツ語、フランス語、スペイン語など）の学習・検索用Webアプリケーション。
Next.js 15 (App Router + @opennextjs/cloudflare) で実装された、4,592語の多言語翻訳・学習ツール。データベースは使わず、語ファイルから作った検索索引と静的な語ページを配る。

## 📋 プロジェクト文書

- **[データモデル仕様（正本）](docs/data-model.md)**: 語ファイルの形・書式・検査の規則・旧 CSV からの移行・検索索引・実装の順序
- **[データの流れ](docs/data-pipeline.md)**: 語ファイルを直す手順・コマンド・語ファイルからアプリまでの今の流れ
- **[システムアーキテクチャ](docs/architecture.md)**: 技術スタック・設計原則・パフォーマンス
- **[データの読み方](docs/api.md)**: 画面が呼ぶ `search.ts`・`index-table.ts`・`data.ts` の関数（HTTP の API は無い）
- **[UI設計仕様](docs/ui-spec.md)**: デザインシステム・コンポーネント・レスポンシブ

## 🏛️ アーキテクチャ概要

### 技術スタック
- **Frontend**: Next.js 15 (App Router) + TypeScript + Tailwind CSS
- **UI Components**: shadcn/ui + Solarized Theme
- **データ**: ブラウザが検索索引 `/data/index.{hash}.json` を読む（`src/lib/search.ts`）。語ページ `/word/[slug]` はビルドのときに語ファイルから静的に作る（`src/lib/data.ts`）。API Routes は無い
- **Database / Cache**: 使わない。Cloudflare D1・Workers KV の設定は `wrangler.jsonc` に残っているが、外すかどうかは PR 7 で決める
- **Deploy**: Cloudflare Workers (@opennextjs/cloudflare。ページは `staticAssetsIncrementalCache` で静的なファイルとして配る)。`npm run deploy`（手動。main にマージしてもデプロイされない）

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
npm ci             # 依存を入れる（--legacy-peer-deps は要らない）
npm run dev        # 開発サーバー起動（前に predev で検索索引を作る）
npm run lint       # Lint（next lint）
npm run typecheck  # 型チェック（tsc --noEmit。前に pretypecheck で検索索引と manifest を作る）
npm run build      # 本番ビルド（前に prebuild で scripts/build-data.ts が検索索引を作る。語ページ 4,592 を静的に作る）
npm run check-built-html # next build が作った静的な HTML を調べる（文言のキーがそのまま出ていない・語ページの意味の場所と★）
npm run preview    # Cloudflare Worker を手元で動かす（opennextjs-cloudflare build と wrangler dev）
npm run build-data # 語ファイルから検索索引だけを作る（public/data/・src/generated/。git に入れない）
npm run gen-types  # schema から TS の型 src/types/word.ts を作り直す
npm run test:data  # データのスクリプトの Node のテスト（scripts/tests/*.test.ts）
```

#10 のデータ作業（タスクを作る・結果を書く）は `scripts/tasks.py` と `scripts/apply.py`（下の「データ更新手順」）。

Python のスクリプトのテストは下の「データ更新手順」の unittest。

### 主要ディレクトリ
```
src/               # Next.js アプリ本体
├── app/word/[slug]/     # 語ページ（全部の語をビルドのときに静的に作る）
├── lib/search.ts        # 索引を読み、画面に検索・一覧・クイズ・統計の関数を出す（docs/data-model.md 8.3）
├── lib/index-table.ts   # 索引の表と検索・一覧・クイズ・統計の部品（ネットワークを使わない。Node のテストが import する）
├── lib/data.ts          # 語ファイルを読む（ビルドのときだけ。語ページと sitemap）
├── lib/word-view.ts     # 語ページの組み立ての部品（意味の順・見出し・訳・retired の場所。node: を使わない）
├── lib/normalize.ts     # 検索用の正規化（docs/data-model.md 8.2。ビルドとブラウザが使う）
├── lib/search-index.ts  # 検索索引の形の定数と型
├── types/word.ts        # schema から作った語ファイルの型（手で直さない。npm run gen-types）
└── generated/           # build-data.ts が作る data-manifest.ts（git に入れない）
public/data/       # build-data.ts が作る検索索引 index.{hash}.json（git に入れない）
data/
├── words/         # 語ファイル（正本。1語1ファイルの JSON、4,592ファイル）
└── schema/        # 語ファイルの JSON Schema（word.schema.json）と例。tasks/ は #10 の結果の形（result.schema.json）と例

scripts/
├── validate.py      # 語ファイルの検査（コミット前に必ず実行）
├── fmt.py           # 語ファイルを正規形に書き直す
├── wordlib.py       # 語ファイルの共通の部品（正規形・正規化・規則）
├── tasks.py         # #10 のタスクを作る・一覧・取り消す（.tasks/ に書く。git に入れない）
├── apply.py         # #10 のタスクの結果を検査して語ファイルに書く（語ファイルに書くのはこれだけ）
├── tasklib.py       # tasks.py・apply.py の共通の部品（種類・キー・組・文字の検査）
├── check_schema_examples.py # schema・例・文書の突き合わせ
├── migrate_from_csv.py # 旧 CSV から data/words/ を作った1回だけの移行（記録として残す）
├── build-data.ts    # 語ファイルから検索索引を作る（npm run build の prebuild。部品は lib/build-index.ts・lib/build-files.ts）
├── gen-types.ts     # schema から TS の型 src/types/word.ts を作る（--check で比べるだけ）
├── check-built-html.ts # next build のあとに静的な HTML を調べる（CI の app.yml）
├── lib/             # Node のスクリプトの部品
├── tests/           # スクリプトのテスト（Python の unittest と Node の *.test.ts）
├── sync_to_d1.py    # 使えない: 旧 CSV → D1 の同期（旧 CSV は PR 3 で消した。PR 7 まで残す）
├── d1_sync_all.sh   # 使えない: D1 の全削除→全挿入（旧 CSV が無ければ D1 に触る前に止める）
├── d1_reset.sh      # 使えない: D1 のスキーマ再作成→全挿入（同上）
└── d1_schema.sql    # D1 のスキーマ（PR 5 までアプリが読んでいた D1 の形）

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
- データ作業（1回50語ずつ）は、エージェントが語ファイルを直接書かず、`tasks.py` でタスクを作り、エージェントが JSON を返し、`apply.py` が検査して書く。手順は [docs/data-pipeline.md](docs/data-pipeline.md) の「#10 の作業の流れ」、規則は [docs/data-model.md](docs/data-model.md) 11章。

```bash
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind verify --lang fr --limit 50  # タスクを作る
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py list                                    # 開いているタスクと保留
uv run --with jsonschema==4.26.0 python3 scripts/apply.py .tasks/{id}.out.json                     # 結果を検査して書く（--dry-run で検査だけ）
```
- 語ファイルを直すと、次のビルドでアプリに届く（PR 5 から）。D1 は PR 5 から使っておらず、D1 の同期のスクリプトは旧 CSV を読むので使えない。

PR では GitHub Actions（`.github/workflows/data.yml`）が、テスト・例の検査・語ファイルの整形の確認と、`--base` 付きの語ファイルの検査（E・W と D01〜D04。`data/words/` が無くても動かし、消えた語ファイルは D04 で落ちる）を動かす。Node（`.node-version` の 22）では、型の確認（`gen-types.ts --check`）・Node のテスト・検索索引のビルドを動かす（`npm ci` はしない）。CI は Python 3.13・jsonschema 4.26.0 に固定している（NFC と W04 は Python の版、`invalid/expected.tsv` は jsonschema の版で変わりうる）。リポジトリの根の `.python-version`（`3.13`）で手元の `uv run` も Python 3.13 になるので、上のコマンドのままで CI と同じ版で動く（jsonschema はコマンドの `--with jsonschema==4.26.0` で固定する）。

アプリは `.github/workflows/app.yml` が `npm ci`・`build-data`・`typecheck`・`lint`・`build`・`check-built-html`・`opennextjs-cloudflare build` を動かし、デプロイするファイルの数と Worker の大きさを出す（デプロイはしない）。

Python の実行は常に `uv run python3` を使う。

## デザインシステム

UIの生成・修正時は `DESIGN.md` に定義されたデザインシステムに従うこと。定義外の色・フォント・スペーシングを勝手に使わない。
