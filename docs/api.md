# データの読み方（アプリの内側の API）

PR 5 で HTTP の API（`/api/*`）と D1 を読む `src/lib/db.ts` を消した。アプリにサーバーの API は無い。
画面は次の3つの部品からデータを読む。検索のしかたと索引の形の正本は [docs/data-model.md](data-model.md) の 8章。

| 部品 | どこで動くか | 読むもの |
|---|---|---|
| `src/lib/search.ts` | ブラウザ | 検索索引 `/data/index.{hash}.json`（`src/lib/index-table.ts` で表にする） |
| `src/lib/index-table.ts` | どこでも（ネットワークを使わない） | `search.ts` が読んだ索引の JSON |
| `src/lib/data.ts` | ビルドのとき（Node） | 語ファイル `data/words/*.json` |

## `src/lib/search.ts`（検索・一覧・クイズ・統計）

manifest（`src/generated/data-manifest.ts` の `INDEX_URL`）の索引を最初の呼び出しで1回だけ `fetch` し、表にして覚えておく。読み込みが落ちたら覚えを消し、次の呼び出しでもう一度読む。manifest の `MANIFEST_INDEX_VERSION` が `INDEX_VERSION`（`src/lib/search-index.ts`）と違えば止まる。どの関数も Promise を返す。

| 関数 | 返すもの |
|---|---|
| `search(query, langs, limit)` | `{ cards: Card[]; total: number }`。上位 `limit` 件と、当たった語（slug）の数 |
| `browse({ prefix, offset, limit })` | `{ cards: Card[]; hasMore: boolean }`。slug が `prefix` で始まる語の代表の意味を slug の昇順に |
| `letterCounts(prefix)` | `{ letter, count }[]`。`prefix` の次の文字が a〜z のそれぞれである語の数（いつも26個、`letter` は `prefix` + 文字） |
| `wordRange(prefix)` | `{ firstWord, lastWord, totalCount }`。`prefix` で始まる語の最初と最後の英語の表記と数 |
| `wordAtOffset(prefix, offset)` | `prefix` で始まる語の `offset` 番目（0から）の英語の表記。範囲の外なら `""` |
| `quizQuestions(langs, count)` | `QuizQuestion[]`。選んだ言語の代表の意味の、性が `m`・`f`・`n` の訳から `count` 個 |
| `stats()` | `{ totalWords, totalTranslations, languageStats }`。語の数、性のある8言語の訳語の数、言語ごとの数 |

`langs` は言語コードの配列（`ar`・`fr`・`de`・`hi`・`it`・`pt`・`ru`・`es`、検索では `ja`・`zh` も）。英語の表記はいつも検索する。並べ方と同じ語の当たりのまとめ方は data-model.md の 8.3。

```typescript
type CardTranslation = { language: 'ar' | 'fr' | 'de' | 'hi' | 'it' | 'pt' | 'ru' | 'es'; translation: string; gender: 'm' | 'f' | 'n' };
type Card = { slug: string; id: number; en: string; translations: CardTranslation[] };
```

カードの訳は性の符号が `m`・`f`・`n` のものだけ（`mf` と複数形だけの名詞は出さない）。カードに意味の説明と例文は無い（索引に入れていない）。

## `src/lib/index-table.ts`（ネットワークを使わない部品）

`search.ts` の中身。Node のテスト（`scripts/tests/`）が直接 import するので、import のパスに `.ts` まで書く。

- `buildTable(json)`: 索引の JSON を確かめて表にする（`version` が違う・形が合わないと止まる）。
- `searchTable`・`browseTable`・`letterCountsTable`・`wordRangeTable`・`wordAtOffsetTable`・`quizTable`・`statsTable`: 上の関数の中身。`quizTable` は乱数の関数を受け取れる（テストのため）。
- `rowTranslations`・`toCard`・`queryLower`・`CARD_LANGS`。

## `src/lib/data.ts`（語ページ）

ビルドのときにだけ動く（`node:fs`）。Worker では語ファイルを読まない（`next.config.ts` の `outputFileTracingExcludes` で Worker から外してある）。

| 関数 | 返すもの |
|---|---|
| `listSlugs(dir?)` | `data/words/` の全部の slug（ASCII の昇順）。語ページの `generateStaticParams()` と sitemap が使う |
| `readWord(slug, dir?)` | 語ファイルの中身（型は `src/types/word.ts` の `Word`）。slug の形が合わないか、ファイルが無ければ `null` |
| `repSense(word)` | 代表の意味 |
| `headingOf(word)` | 見出し（代表の意味の `form`、無ければ `en`） |

語ページは `/word/[slug]`（例 `/word/bank`）。全部の語をビルドのときに静的に作り、ほかの slug は 404。

## 静的なファイル

| URL | 中身 |
|---|---|
| `/data/index.{hash}.json` | 検索索引（`Cache-Control: public, max-age=31536000, immutable`。`public/_headers`） |
| `/messages/{locale}.json` | 画面の文言（11言語） |
| `/sitemap.xml` | トップ・検索・クイズ・about と、全部の語ページ |
