# Noun Gender Learning App - アーキテクチャ設計書

## システム概要

名詞の性別がある言語（ドイツ語、フランス語、スペイン語等）の学習・検索用Webアプリケーション。
モダンなフルスタック構成で実装し、高品質なデータと直感的なユーザー体験を提供します。

## 技術スタック

### フロントエンド
- **Framework**: Next.js 15 App Router（@opennextjs/cloudflare。語ページはビルドのときに静的に作る）
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: shadcn/ui
- **Internationalization**: 静的JSONファイル (11言語対応)
- **Theme**: next-themes (ダーク/ライト切り替え)
- **State Management**: React Context

### データ（PR 5 から）
- **API Routes は無い**（PR 5 で消した）。検索・一覧・クイズ・統計はブラウザが検索索引 `/data/index.{hash}.json` を読んで行う（`src/lib/search.ts`・`src/lib/index-table.ts`）。語ページはビルドのときに語ファイルから作る（`src/lib/data.ts`）。詳しくは [api.md](api.md)。
- **Cloudflare D1・Workers KV**: `wrangler.jsonc` に設定が残っているが、アプリは使っていない。外すのは PR 7（kako-jun の判断）。

### デプロイメント
- **全体**: Cloudflare Workers (@opennextjs/cloudflare)
- **ページのキャッシュ**: OpenNext の `staticAssetsIncrementalCache`（`open-next.config.ts`）。ビルドで作ったページ（語ページ 4,592 を含む）を Worker の静的なファイル（`cdn-cgi/_next_cache`）として配る。D1・KV・R2 は使わない。
- **静的なファイルのヘッダー**: `public/_headers`（検索索引に `Cache-Control: public, max-age=31536000, immutable`）
- **CI/CD**: `npm run deploy`（手動デプロイ）。main にマージしてもデプロイされない。デプロイのしかたは PR 7 で決める
- **Node**: `npm run build`・`npm run preview`・`npm run deploy` は prebuild（`scripts/build-data.ts`）を通るので、動かす場所に Node 22.18 以上が要る（`package.json` の `engines`、`.node-version`）
- **`output: 'export'`**: `NEXT_OUTPUT=export npm run build` で静的なファイルだけを `out/` に書き出せる（切り替えるかは PR 7）
- **Domain**: noun-gender.llll-ll.com

## データの正本と流れ（Issue #8 の作り直しの途中）

- **正本**: `data/words/` の語ファイル（1語1ファイルの JSON、4,592ファイル）。形・書式・検査の規則は [data-model.md](data-model.md)、直す手順とコマンドは [data-pipeline.md](data-pipeline.md)。
- **検査**: `scripts/validate.py`（語ファイルの検査）・`scripts/fmt.py`（正規形への書き直し）。PR では GitHub Actions（`.github/workflows/data.yml`）が動かす。
- **検索索引**（PR 4 から）: `npm run build` の前に prebuild の `scripts/build-data.ts`（Node 22.18 以上。npm の依存なし）が、語ファイルから `public/data/index.{hash}.json` と、その名前を持つ `src/generated/data-manifest.ts` を作る。どちらも git に入れない。形は data-model.md 8章。schema から作る型は `src/types/word.ts`（`scripts/gen-types.ts`）。
- **アプリが読むデータ**（PR 5 から）: ブラウザは検索索引を読み（data-model.md 8.3）、語ページはビルドのときに語ファイルから作る。語ファイルを直すと、次のビルドでアプリに届く。ビルドの時間と大きさは data-model.md 8.4。
- **CI**: `.github/workflows/app.yml` が `npm ci`・`build-data`・`typecheck`・`lint`・`npm run build`・`npm run check-built-html`（`scripts/check-built-html.ts`。静的な HTML の検査）・`opennextjs-cloudflare build` を動かし、デプロイするファイルの数と Worker（`handler.mjs`）の大きさを出す（デプロイはしない）。
- **意味の表示**（PR 6 から）: 語ページは全部の意味・意味の候補を出し（`src/lib/word-view.ts`）、検索・一覧・クイズの結果から語ページへリンクする（`wordHref()`）。索引の形は変えていない。
- **今後の流れ**（data-model.md 9章）: デプロイと D1・KV を外すかどうかは PR 7 で決める。見た目の作り込みは #9、データの穴埋めは #10。

## データベース設計（PR 5 より前。今は使っていない）

PR 5 まではアプリがこの D1 を読んでいた。今はどこからも読まない（D1 を外すのは PR 7）。D1 の同期のスクリプト（`scripts/sync_to_d1.py`・`scripts/d1_sync_all.sh`・`scripts/d1_reset.sh`）は旧 CSV を読むもので、PR 3 からは使えない。

### 正規化スキーマ (2025-08-08)

```sql
-- 英語単語マスター
CREATE TABLE words_en (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  en TEXT UNIQUE NOT NULL
);

-- 多言語意味定義
CREATE TABLE word_meanings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  en TEXT UNIQUE NOT NULL,
  meaning_en TEXT,
  meaning_ja TEXT,
  meaning_zh TEXT,
  FOREIGN KEY (en) REFERENCES words_en(en) ON DELETE CASCADE
);

-- 英語例文
CREATE TABLE examples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  en TEXT NOT NULL UNIQUE,
  example_en TEXT NOT NULL
);

-- 例文翻訳
CREATE TABLE example_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  example_en TEXT NOT NULL,
  lang TEXT NOT NULL,
  translation TEXT NOT NULL,
  UNIQUE(example_en, lang),
  FOREIGN KEY (example_en) REFERENCES examples(example_en) ON DELETE CASCADE
);

-- 暗記術（機能は PR 5 で消した）
CREATE TABLE memory_tricks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  en TEXT NOT NULL,
  translation_lang TEXT NOT NULL,
  ui_lang TEXT NOT NULL,
  trick_text TEXT NOT NULL,
  UNIQUE(en, translation_lang, ui_lang),
  FOREIGN KEY (en) REFERENCES words_en(en) ON DELETE CASCADE
);

-- 各言語翻訳テーブル (8言語)
CREATE TABLE words_[LANG] (
  id INTEGER PRIMARY KEY,
  en TEXT,
  translation TEXT,
  gender TEXT,
  verified_at NUMERIC,
  confidence_score INTEGER,
  FOREIGN KEY (en) REFERENCES words_en(en) ON DELETE CASCADE
);
```

### ビュー設計

```sql
-- 全言語統合ビュー
CREATE VIEW v_all_translations AS
SELECT we.en, wm.meaning_en, wm.meaning_ja, wm.meaning_zh,
       'fr' as lang, fr.translation, fr.gender, fr.verified_at, fr.confidence_score
FROM words_en we
LEFT JOIN word_meanings wm ON we.en = wm.en
LEFT JOIN words_fr fr ON we.en = fr.en
WHERE fr.translation IS NOT NULL
UNION ALL
-- 他の言語も同様...

-- 動的検索インデックス (自動メンテナンス)
CREATE VIEW v_multilingual_search AS
SELECT ROW_NUMBER() OVER (ORDER BY en, lang) as id,
       LOWER(translation) as search_term,
       en, lang, translation, 'exact' as match_type,
       CURRENT_TIMESTAMP as created_at
FROM v_all_translations
UNION ALL
SELECT ROW_NUMBER() OVER (ORDER BY en) + 100000 as id,
       LOWER(en) as search_term,
       en, 'en' as lang, en as translation, 'english' as match_type,
       CURRENT_TIMESTAMP as created_at
FROM words_en;
```

## データの読み方

HTTP の API は無い（PR 5 で消した）。画面が呼ぶ関数は [api.md](api.md)。

### 検索アルゴリズム

検索語と索引の検索キーを 8.2 の正規化でそろえ、(1) 完全一致 → 前方一致 → 部分一致、(2) 英語の表記での当たりが先、(3) 当たった検索キーが短い順、(4) 打ったとおりの綴りが先、(5) slug の昇順に並べる。正本は [data-model.md](data-model.md) の 8.3。

## UI/UXアーキテクチャ

### デザインシステム

**テーマ設計:**
- **Color Palette**: Solarized (ダーク/ライト対応)
- **Typography**: システムフォント + 多言語対応
- **Spacing**: Tailwindの8px基準システム
- **Breakpoints**: モバイルファースト (sm:640px, md:768px, lg:1024px)

**コンポーネント設計:**
```typescript
// 統一ボタンコンポーネント
interface ButtonProps {
  variant: 'primary' | 'secondary' | 'outline'
  size: 'sm' | 'md' | 'lg'
  theme: 'light' | 'dark'
}

// 検索結果カード（src/lib/index-table.ts の Card。意味の説明と例文は無い）
interface Card {
  slug: string
  id: number       // 意味の id
  rep: boolean     // 代表の意味の行か
  en: string
  ja: string       // 見出し訳（無ければ ""）
  zh: string
  translations: { language: string; translation: string; gender: 'm' | 'f' | 'n' | 'mf' | null; pluralOnly: boolean }[]
}
```

### ページ構成

```
/                    # ホーム（/browse に移る）
/browse              # A-Z辞書ブラウズ
/search              # 検索（?q=、?lang=fr-de-ja など。lang が無ければ全部の10言語、lang= なら英語だけ）
/quiz                # クイズ
/word/[slug]         # 語ページ（ビルドのときに全部の語を静的に作る。全部の意味を出し、意味ごとに #s{id}）
/about               # このアプリについて
```

### 状態管理戦略

**URL State Management:**
```typescript
// URLパラメータによる状態管理
const searchParams = {
  tab: 'search' | 'browse' | 'quiz',
  q: string,              // 検索クエリ
  languages: string[],    // 選択言語
  letter: string,         // A-Z辞書の文字フィルタ
  limit: number          // 結果件数制限
}
```

**LocalStorage:**
```typescript
// ユーザー設定の永続化
interface UserSettings {
  theme: 'light' | 'dark' | 'system'
  uiLanguage: string
  favorites: string[]
  recentSearches: string[]
}
```

## 国際化戦略

### 対応言語 (11言語)

| Code | Language | Native Name |
|------|----------|-------------|
| ja | Japanese | 日本語 |
| en | English | English |
| ar | Arabic | العربية |
| fr | French | Français |
| de | German | Deutsch |
| hi | Hindi | हिन्दी |
| it | Italian | Italiano |
| pt | Portuguese | Português |
| ru | Russian | Русский |
| es | Spanish | Español |
| zh | Chinese | 中文 |

### i18n実装

画面の文言は `public/messages/{locale}.json`（11言語）をブラウザで読み、`src/contexts/TranslationsContext.tsx` の `useTranslations()` が `t('search.placeholder')` のように引く。ライブラリ（next-intl）は使わない（PR 5 で外した）。

```typescript
import { useTranslations } from '@/contexts/TranslationsContext'

export default function SearchView() {
  const { t } = useTranslations()
  return <input placeholder={t('search.placeholder')} />
}
```

## パフォーマンス最適化

### 検索索引
- **1ファイル**: 全部の語の検索・一覧・クイズ・統計に使う索引を1つにまとめる（今 gzip 約 253 KiB。data-model.md 8.4）。名前に中身のハッシュが入るので無期限にキャッシュする。
- **遅延読み込み**: 検索・一覧・クイズのページを開いたときに読む。語ページと about は読まない。
- **切り替え条件**: gzip 500 KiB かメモリ 10 MB を超えたら、分割か Worker 側の検索に切り替える（data-model.md 8.4）。

### フロントエンド最適化
- **Code Splitting**: 動的インポートによる遅延ローディング
- **Image Optimization**: Next.js標準の画像最適化
- **Bundle Analysis**: webpack-bundle-analyzerによる分析

### レスポンシブ設計

```typescript
// Tailwind CSSレスポンシブ例
<div className="
  w-full px-4 py-2          // モバイル基準
  sm:px-6 sm:py-3          // タブレット (640px+)
  md:px-8 md:py-4          // デスクトップ (768px+)
  lg:max-w-4xl lg:mx-auto  // 大画面 (1024px+)
">
  <div className="
    grid grid-cols-1        // モバイル: 1列
    md:grid-cols-2          // デスクトップ: 2列
    lg:grid-cols-3          // 大画面: 3列
    gap-4
  ">
```

## セキュリティ設計

### データ
- **サーバーのクエリは無い**: アプリはデータベースを読まず、静的なファイル（索引と語ページ）だけを配る。

### Webアプリケーションセキュリティ
- **XSS対策**: React標準のエスケープ処理
- **CSRF対策**: Next.js標準のCSRFプロテクション
- **Content Security Policy**: 適切なCSPヘッダー設定
- **HTTPS強制**: 本番環境での暗号化通信

## 運用・監視

### CI/CD パイプライン

- **CI**: `.github/workflows/data.yml`（語ファイルの検査・型・索引のビルド）と `.github/workflows/app.yml`（アプリのビルドと大きさ）。どちらもデプロイしない。
- **デプロイ**: `npm run deploy`（手動）。main にマージしてもデプロイされない（前にここに書いてあった Cloudflare Pages の GitHub 連携の自動デプロイは、今は動いていない）。デプロイのしかたは PR 7 で決める。
- **手元の確認**: `npm run preview`（`wrangler dev`。ログインは要らない。ただし起動のときに `workers.cloudflare.com` に `Request.cf` を取りに行く。取れなくても警告を出して代わりの値で動く）

### 監視・分析
- **Performance Monitoring**: Cloudflare Analytics + Core Web Vitals
- **Error Tracking**: Cloudflare Workers Logs
- **Usage Analytics**: Cloudflare Web Analytics (プライバシー配慮)

## 拡張性設計

### 機能拡張ポイント
1. **新言語追加**: schema と索引の列を足す（data-model.md）
2. **機能追加**: 画面は `src/lib/search.ts` の関数だけを呼ぶので、中身を Worker 側の検索に差し替えても画面は変わらない
3. **データ拡張**: 正規化スキーマによる柔軟性
4. **UI拡張**: コンポーネントベース設計

### スケーラビリティ対応
- **水平スケーリング**: ステートレス設計
- **キャッシュ戦略**: 静的なページと、名前にハッシュの入った索引
- **CDN対応**: Cloudflare Assetsによる静的アセット配信
- **API Rate Limiting**: 将来的な制限実装準備

---

## 設計原則

1. **Single Responsibility**: 各コンポーネントは単一責任
2. **DRY (Don't Repeat Yourself)**: コード重複排除
3. **KISS (Keep It Simple, Stupid)**: シンプルな設計
4. **Progressive Enhancement**: 段階的機能向上
5. **Mobile First**: モバイル優先設計
6. **Accessibility**: アクセシビリティ配慮
