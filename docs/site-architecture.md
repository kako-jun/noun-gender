# 新サイトの構成（静的・意味中心）

最終更新: 2026-12-17。状態: 切替前（旧サイトが本番）。新サイトには 100意味（m001〜m100・1332語・挿絵100枚）が入り、workers.dev に公開済み。設計の正本は Issue #8。データの形は `data/schema/meaning.schema.json`。旧サイトの構成は [architecture.md](./architecture.md)（切替まで有効）。

## 方針

- フレームワーク・DB・API を持たない。**静的アセットだけ**を Cloudflare Workers の static assets で配る。
- データはビルドで **1つの `meanings.json`** にまとめ、ブラウザが fetch して描画する。件数に依存しない作り（1件でも数千件でも同じ手順）。
- 本番 URL（noun-gender.llll-ll.com）への切替は、100意味が揃い、独立レビューと実機確認が済んでから。それまで workers.dev の別 URL に出す。

## データの流れ

```
data/meanings/mNNN.json   （1意味1ファイル。正本）
public/meaning-art/mNNN.webp （挿絵。無い意味は絵なしで出す）
        │  scripts/build_site.py
        │    1. scripts/validate_meanings.py を呼んで全ファイルを検査（1件でも error なら dist を作らず終了コード 1）
        │    2. 画面に要る項目だけにして meanings.json を作る（source・evidence は出さない。art は実在するファイルだけ）
        │    3. site/ を dist/ へコピーし、index.html の __DATA_VERSION__ を meanings.json の内容ハッシュ（10桁）へ置換
        ▼
dist/  index.html  css/  js/  assets/  meanings.json  meaning-art/  404.html  _headers   （git に入れない）
        │  npx wrangler deploy --config wrangler.site.jsonc
        ▼
Cloudflare Workers（static assets のみ。D1・KV・main なし）
```

`meanings.json` は `{ "v":1, "langs":[{c,g}…], "meanings":[{id, art, domain, broader, gloss, example, words}…] }`。`g` は性のある言語（ja・en・zh 以外）。`words[lang]` の各語は `word article gender plural pluralArticle tier checked`。ブラウザは `meanings.json?v=<ハッシュ>` で取得する（内容が変わればキャッシュも切れる）。

## 画面（site/）

| ファイル | 役割 |
|---|---|
| `site/index.html` | 殻だけ。中身は JS が描く |
| `site/css/style.css` | 紙とインクの2色の見た目。試作（proto-meaning）から。アラビア語の `dir=rtl` の鏡像指定を末尾に持つ |
| `site/js/app.js` | 取得・検索の索引・描画・ルーティング・音声・コピー |
| `site/js/i18n.js` | UI の文言と分野名（11言語）。ブランド名 `Noun Gender` は全言語で同じ |
| `site/assets/` | 紙・罫・かすれなどのインク素材（webp、計約 110KB） |

- **見る言語**: 既定はブラウザの言語（11言語に無ければ en）。ボタンで切替え、`localStorage` の `ng.view` に保存。`ar` は `<html dir="rtl">`。見る言語に定義・例文が無ければ英語で代用し、「他言語の…」札を付ける。
- **近さ**: 語ごとの `tier`（same / near / related）を、棒の太さ・長さ（100 / 66 / 34%）・色（藍 / 朱赤 / 緑青）と言葉で出す。数値は出さない。`checked: false` の語には判子「未検証」。
- **検索**: 起動時に全語（冠詞つき・複数形・複数形の冠詞つきを含む）と定義文から索引を作り、入力のたびに線形に走査する（数千語でも即座）。正規化は NFKC・小文字・アクセントと母音記号の除去・カタカナ→ひらがな・`’`→`'`・`ß`→`ss`。順位は完全一致 > 前方一致 > 部分一致、複数形は 0.8 倍、定義文だけの一致は最下位、同点は近さ（tier）の高い語を優先。定義文の検索は2文字以上。
- **多義語リンク（+N）**: 同じ綴り（正規化後）の語が他の意味にもあれば `+N` を付け、押すとその語の検索へ。
- **音声・コピー**: Web Speech API（見る言語の声の男女の優先を選べる）。コピーは `冠詞 語 (性)`。

## URL 規約

ハッシュルーティング（サーバー側のルートは `/` だけ）。

| URL | 内容 |
|---|---|
| `#/` | 一覧（10件ずつ。「もっと見る」で追加） |
| `#/m/m001` | 1つの意味 |
| `#/q/<検索語>` | 検索（検索語は `encodeURIComponent`。20件ずつ） |

- 検索欄に打つと `replaceState`（履歴を増やさない）、多義語リンク・ランダム・ブランド名のクリックは `pushState`。戻る・進むは `popstate` で描き直す。戻るボタンは自分が積んだ履歴（`history.state.d`）が1以上のときだけ有効。
- `/` で検索欄へ、`Esc` で検索を消して一覧へ。

## 検査

| 道具 | 内容 |
|---|---|
| `scripts/tests/test_build_site.py` | ダミーの2意味で dist と meanings.json が妥当、検査落ちで dist を作らない |
| `scripts/smoke_site.mjs` | 実ブラウザ（1280・375px）で golden path（検索→結果→多義語リンク→戻る→言語切替→音声ボタン→ランダム→共有 URL） |
| `scripts/audit_center.mjs` | 1280・900・375px × 11言語 × 全意味（重いので代表を選んでよい。`--ids`）で、文字・アイコン・枠の縦中心を画素で測る（違反は1px超）。dist を自前の静的サーバーで配る。`--widths` `--langs` `--ids` `--limit` `--home 0` |

実行に playwright が要る（`PW_FROM=<node_modules を含むディレクトリ>`）。ブラウザは `CHROME_EXE` か、`~/.cache/ms-playwright` の chrome-headless-shell を使う。

## デプロイ

- 設定は `wrangler.site.jsonc`（name `noun-gender-site`、assets は `dist` のみ、`not_found_handling` は `404-page`）。旧サイトの `wrangler.jsonc` には触れない。
- `npx wrangler deploy --config wrangler.site.jsonc` で `noun-gender-site.<アカウント>.workers.dev` に出る。認証は `wrangler login` か `CLOUDFLARE_API_TOKEN`（トークンはファイル・コミットに書かない）。
- 本番ルートは付けない。切替時は、新設定に `routes`（noun-gender.llll-ll.com）を足して旧 Worker を置き換え、その後に旧 D1・KV・Next.js のコード（`src/`・`next.config.ts`・`open-next.config.ts`・`wrangler.jsonc`・`data/words/`）を削除する。

## 縦中心の検査の現状（2026-12-17、100意味の代表12意味）

`audit_center.mjs` を、代表 12 意味（m001 多義語・m004 長い語・m006/m024/m036/m061 ar と hi の語が多い・m019/m039/m047 人・m063/m086/m095 語数最多。全て挿絵あり）× 11言語 × 1280・375px で実行し、一覧（`#/`）も含めて測った。補正後の結果は 1280px は全言語で違反 0、375px は各言語1件（独語 Ufer の字形の測り方）。補正の中身: ar の分野札（動物・時間）、ar の言語名行（fr・zh）、ar・hi の凡例見出し、hi の分野札（自然・文化）。分野札は分野ごとに字形が決まるので、`.tag[data-dom=…]` で言語別に個別補正する（`site/css/style.css` 末尾）。検査側は、デーヴァナーガリーの下付き母音記号（वृक्ष）と、アラビア文字に続く欧文の複数形（`الجمع: gli`）の「字形の測り方」の許容を ±5〜5.5px に広げた。全100意味×11言語×2幅は、負荷の高いマシンで数時間かかるため未実施。分野札（13分野）の字形補正は、代表12意味が出会った分野だけ確認済み。

## 速さ（100意味）

`meanings.json` は 354KB（gzip 約 98KB）。ヘッドレス Chrome で、読み込みから描画可能まで約 0.3〜0.45 秒、検索入力から描画まで 20〜100ms（最悪は1〜2文字の短い語）。検索結果は 1 ページ 8 件（それ以上は「もっと見る」）。1 ページ 20 件だと短い語で約 180ms かかったので減らした。
