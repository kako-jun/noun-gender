# データの読み方（アプリの内側の API）

PR 5 で HTTP の API（`/api/*`）と D1 を読む `src/lib/db.ts` を消した。アプリにサーバーの API は無い。
画面は次の部品からデータを読む。検索のしかたと索引の形の正本は [docs/data-model.md](data-model.md) の 8章。

| 部品 | どこで動くか | 読むもの |
|---|---|---|
| `src/lib/search.ts` | ブラウザ | 検索索引 `/data/index.{hash}.json`（`src/lib/index-table.ts` で表にする） |
| `src/lib/index-table.ts` | どこでも（ネットワークを使わない） | `search.ts` が読んだ索引の JSON |
| `src/lib/data.ts` | ビルドのとき（Node） | 語ファイル `data/words/*.json` |
| `src/lib/word-view.ts` | どこでも（`node:` を使わない） | `data.ts` が読んだ語ファイル（`Word`）。語ページの組み立ての部品 |

## `src/lib/search.ts`（検索・一覧・クイズ・統計）

manifest（`src/generated/data-manifest.ts` の `INDEX_URL`）の索引を最初の呼び出しで1回だけ `fetch` し、表にして覚えておく。読み込みが落ちたら覚えを消し、次の呼び出しでもう一度読む。manifest の `MANIFEST_INDEX_VERSION` が `INDEX_VERSION`（`src/lib/search-index.ts`）と違えば `fetch` せずに止まる。この決めごとは `index-table.ts` の `createIndexLoader()` にあり、`search.ts` は `fetch` と manifest の値を渡すだけ。どの関数も Promise を返す。

| 関数 | 返すもの |
|---|---|
| `search(query, langs, limit)` | `{ cards: Card[]; total: number }`。上位 `limit` 件と、当たった語（slug）の数 |
| `browse({ prefix, offset, limit })` | `{ cards: Card[]; hasMore: boolean }`。slug が `prefix` で始まる語の代表の意味を slug の昇順に |
| `letterCounts(prefix)` | `{ letter, count }[]`。`prefix` の次の文字が a〜z のそれぞれである語の数（いつも26個、`letter` は `prefix` + 文字） |
| `wordRange(prefix)` | `{ firstWord, lastWord, totalCount }`。`prefix` で始まる語の最初と最後の英語の表記と数 |
| `wordAtOffset(prefix, offset)` | `prefix` で始まる語の `offset` 番目（0から）の英語の表記。範囲の外なら `""` |
| `quizQuestions(langs, count)` | `QuizQuestion[]`。選んだ言語の代表の意味の、性がその言語の `QUIZ_GENDERS` に入る訳（`mf`・複数形だけの名詞、その言語で使えない性の壊れた訳を除く。正解はいつも選択肢にある）から `count` 個。各問に `slug`・`senseId`（語ページへのリンク用）と、言語の性の選択肢 `options`（`QUIZ_GENDERS`。`m`・`f`・`n` の順） |
| `stats()` | `{ totalWords, totalTranslations, languageStats }`。語の数、性のある8言語の訳語の数、言語ごとの数 |

`langs` は言語コードの配列（`ar`・`fr`・`de`・`hi`・`it`・`pt`・`ru`・`es`、検索では `ja`・`zh` も。検索のボタンの順は `SEARCH_LANGS`）。英語の表記はいつも検索する。並べ方と同じ語の当たりのまとめ方は data-model.md の 8.3。

```typescript
type TranslationGender = 'm' | 'f' | 'n' | 'mf' | null; // null は de・ru の性の無い複数形だけの名詞
type CardTranslation = {
  language: 'ar' | 'fr' | 'de' | 'hi' | 'it' | 'pt' | 'ru' | 'es';
  translation: string;
  gender: TranslationGender;
  pluralOnly: boolean; // 複数形だけの名詞
};
type Card = {
  slug: string;
  id: number;      // 意味の id
  rep: boolean;    // 代表の意味の行か（false は検索で代表でない意味に当たったとき）
  en: string;      // 行の意味の英語の表記（form、無ければ en）
  ja: string;      // 行の ja の見出し訳（無ければ ""）
  zh: string;      // 行の zh の見出し訳（無ければ ""）
  translations: CardTranslation[];
};
```

カードの訳は訳語のある訳を全部（`mf` と複数形だけの名詞も。PR 6 から）。カードに意味の説明と例文は無い（索引に入れていない）。

`search.ts` は索引を読まない次のものも出す（中身は `index-table.ts`）: `langsFromParam`・`searchUrl`・`SEARCH_LANGS`・`wordHref`。

## `src/lib/index-table.ts`（ネットワークを使わない部品）

`search.ts` の中身。Node のテスト（`scripts/tests/`）が直接 import するので、import のパスに `.ts` まで書く。

- `buildTable(json)`: 索引の JSON を確かめて表にする（`version` が違う・`langs` が `INDEX_LANGS` と違う・形が合わない・`norm` の欄が `0` でも文字列でもないと止まる）。
- `createIndexLoader(fetchIndex, manifestVersion)`: 索引を1回だけ読んで表にする関数を返す。`fetchIndex` は索引の JSON を返す関数。同時の呼び出しも後の呼び出しも同じ表を使い、失敗したら次の呼び出しで読み直す。`manifestVersion` が `INDEX_VERSION` と違えば `fetchIndex` を呼ばずに失敗する。
- `searchTable`・`browseTable`・`letterCountsTable`・`wordRangeTable`・`wordAtOffsetTable`・`quizTable`・`statsTable`: 上の関数の中身。`quizTable` は乱数の関数を受け取れる（テストのため。乱数は問題を選ぶのにだけ使う）。
- `SEARCH_LANGS`: 検索の言語のボタンの順。`CARD_LANGS`（性のある8言語）のあとに `ja`・`zh`。
- `langsFromParam(param)`: 検索ページの URL の `lang`（`searchParams.get('lang')`）を言語の配列にする。`null`（`lang` が無い）なら `SEARCH_LANGS` の10言語全部、`""`（`lang=`）なら `[]`（英語の表記だけで検索する）。それ以外は `-` で区切り、`SEARCH_LANGS` に無い符号を捨てて `SEARCH_LANGS` の順に並べる（`fr-xx` → `["fr"]`、`de-fr` → `["fr", "de"]`、`zh-ja` → `["ja", "zh"]`）。`search.ts` も同じものを出す（画面は `search.ts` から import する）。
- `searchUrl(query, langs)`: 検索ページの URL `/search?q=…&lang=…` を作る。`q` は前後の空白を除いて空でなければ書く。`lang` はいつも書き、`langs` が空なら `lang=`（`searchUrl("bank", [])` → `/search?q=bank&lang=`）。検索ボックス（`SearchBox.tsx`）と一覧のページ（`browse/page.tsx`）は検索ページの URL をこれだけで作る。`search.ts` も同じものを出す。
- `wordHref(slug, id, rep)`: 語ページへのリンク先。`rep` が真なら `/word/{slug}`、偽なら `/word/{slug}#s{id}`。画面は語ページへのリンクをこれだけで作る。`search.ts` も同じものを出す。
- `parseGenderCode(code)`: 索引の性の符号を `{ gender, pluralOnly }` にする（`m` → `{ gender: "m", pluralOnly: false }`、`f+pl` → `{ gender: "f", pluralOnly: true }`、`pl` → `{ gender: null, pluralOnly: true }`。`""` と知らない符号、文字列でない値は投げずに `null`）。
- `QUIZ_GENDERS`: クイズの選択肢。fr・es・it・pt・ar・hi は `["m", "f"]`、de・ru は `["m", "f", "n"]`。
- `rowTranslations(row, langs)`（訳語のある訳を `langs` の順に。`mf`・複数形も）・`toCard(row, langs, rep)`・`queryLower`・`CARD_LANGS`。

## `src/lib/data.ts`（語ページ）

ビルドのときにだけ動く（`node:fs`）。Worker では語ファイルを読まない（`next.config.ts` の `outputFileTracingExcludes` で Worker から外してある）。

| 関数 | 返すもの |
|---|---|
| `listSlugs(dir?)` | `data/words/` の全部の slug（ASCII の昇順）。語ページの `generateStaticParams()` と sitemap が使う。語ファイルでない物（違う場所・slug の形でない名前・`.json` でない物・シンボリックリンクなど）があれば投げる |
| `readWord(slug, dir?)` | 語ファイルの中身（型は `src/types/word.ts` の `Word`）。slug の形が合わないか、ファイルが無ければ `null`。JSON として読めなければ、そのパスを書いて投げる |
| `repSense(word)`・`headingOf(word)`・`slugOf(word)` | `word-view.ts` のものをそのまま出す（下） |
| `wordMetadata(word)` | 語ページの metadata（タイトル・説明・キーワード・og）。訳は代表の意味の訳を全部（`mf`・複数形も）`META_LANGS` の順に。og:url は `/word/{slug}`（見出しの表記でない） |

語ページは `/word/[slug]`（例 `/word/bank`）。全部の語をビルドのときに静的に作り、ほかの slug は 404。

## `src/lib/word-view.ts`（語ページの組み立て）

`node:` と `'@/'` を使わない純粋な関数（PR 6）。`'use client'` の語ページ（`WordPageClient.tsx`）と `data.ts` の両方が使う。`index-table.ts` は型だけを使う（語ページから索引の部品に届かない）。

| 関数 | 返すもの |
|---|---|
| `repSense(word)` | 代表の意味 |
| `headingOf(word)` | 見出し（代表の意味の `form`、無ければ `en`） |
| `slugOf(word)` | slug（`en` の空白を `_` にしたもの） |
| `orderedSenses(word)` | 出す意味の並び（代表の意味が先、残りは id の昇順）。語ページの番号はこの順 |
| `labelFor(locale, ja, zh)` | 見出し訳を選ぶ規則。UI の言語が `ja` なら `ja`、`zh` なら `zh`、ほか（`ja-JP`・`JA` も）は `""`。検索・一覧のカードの見出し訳と `senseHeading()` の両方が使う |
| `senseHeading(sense, locale)` | `{ heading, gloss }`。`labelFor()` で見出し訳（`tr.ja.word`・`tr.zh.word`）が選べれば見出し訳と `gloss_en`、無ければ `gloss_en` と `null` |
| `senseForm(word, sense)` | 意味の英語の表記（`form`、無ければ `en`）がページの見出しと違えばその表記、同じなら `null` |
| `showRepMark(word)` | ★代表の意味の印を出すか（意味が2つ以上） |
| `senseTranslations(sense)` | 意味の訳（`CardTranslation[]`）を `WORD_LANGS`（`CARD_LANGS` と同じ順の8言語）の順に。`mf`・複数形も。ja・zh は入れない |
| `retiredAnchors(word)` | `{ top, into }`。消した意味の id のうち、まとめ先の無いものは `top`（一覧の先頭）、あるものは `into[まとめ先の id]`。どれも id の昇順。今の意味と同じ id の記録は飛ばす |
| `hasLegacy(word)` | 意味の訳に `status: legacy` が1つでもあるか（ページに1行だけ注記を出す） |

## 静的なファイル

| URL | 中身 |
|---|---|
| `/data/index.{hash}.json` | 検索索引（`Cache-Control: public, max-age=31536000, immutable`。`public/_headers`） |
| `/messages/{locale}.json` | 画面の文言（11言語） |
| `/sitemap.xml` | トップ・検索・クイズ・about と、全部の語ページ |
