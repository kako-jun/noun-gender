# 新サイトの構成（静的・意味中心）

最終更新: 2026-12-18。状態: **2026-12-17 に本番（noun-gender.llll-ll.com）へ切替済み**（「切替の手順」の実施記録を参照）。試験用 `noun-gender-site`（workers.dev）は 2026-12-17 に削除済み。新サイトは101意味（m001〜m101・1349語・挿絵101枚）が入っている。設計の正本は Issue #8。データの形は `data/schema/meaning.schema.json`。旧サイトの構成は [architecture.md](./architecture.md)（切替まで有効）。

## 方針

- フレームワーク・DB・API を持たない。**静的アセットだけ**を Cloudflare Workers の static assets で配る。
- データはビルドで **1つの `meanings.json`** にまとめ、ブラウザが fetch して描画する。件数に依存しない作り（1件でも数千件でも同じ手順）。
- 本番 URL（noun-gender.llll-ll.com）へは 2026-12-17 に切替済み（方式 A）。実施記録は「切替の手順」。

## データの流れ

```
data/meanings/mNNN.json   （1意味1ファイル。正本）
art/mNNN.webp （挿絵。無い意味は絵なしで出す。旧アプリの public/ とは独立）
        │  scripts/build_site.py
        │    1. scripts/validate_meanings.py を呼んで全ファイルを検査（1件でも error なら dist を作らず終了コード 1）
        │    2. 画面に要る項目だけにして meanings.json を作る（source は出さない。evidence はクイズの根拠表示に出す。art は実在するファイルだけ）
        │    3. site/ を dist/ へコピーし、index.html の __DATA_VERSION__ を meanings.json の内容ハッシュ（10桁）へ置換
        │    4. 意味ごとに m/{id}/index.html（静的ページ）と og/{id}.jpg（個別 OG）を生成し、sitemap.xml に全意味を載せる
        ▼
dist/  index.html  css/  js/  assets/  meanings.json  meaning-art/  m/{id}/index.html  og/{id}.jpg  404.html  _headers  favicon.ico  apple-touch-icon.png   （git に入れない）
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
| `site/js/i18n.js` | UI の文言と分野名（11言語分を準備済み。公開は `PUBLIC_UI_LANGS`＝当面 en・ja。切替は English が左・日本語が右）・辞書言語の並び `DICT_LANG_ORDER`（正本はここ1か所）・言語の自称表 `LANG_NAMES`・フォールバック言語 `FALLBACK_LANG`。ブランド名 `Noun Gender` は全言語で同じ |
| `site/assets/` | 紙・罫・かすれなどのインク素材（webp、計約 110KB）と、サイトアイコン（`icon-source.png`（角丸の元絵）から `scripts/gen_icons.py` が `favicon-16/32/48.png`・`icon-192/512.png`・maskable・ルート直下の `favicon.ico`・`apple-touch-icon.png` を作る。**アイコンに角丸は一切付けない**: 元絵の全面を使い、四隅の白（角丸の外）だけを紙の質感で埋めて真四角にする。絵の画素は1画素も変えない（切り抜き・ぼかし・合成を絵に掛けない）。`scripts/tests/test_icons.py` が全出力＋OG 画像内アイコンの四隅（紙色・白/透明なし）と、絵の保全（マスク外の画素が元画像と一致・本の下辺が無傷）を検査する。llll-ll の紹介カード画像も `icon-512.png` を 192px の webp にして渡す） |

- **2つの設定は別物（互いに影響しない）**:
  - **UI言語**（右上の切替）: 画面の文言・定義・例文・上位概念・分野札を何語で出すか。保存キー `localStorage['ng.ui']`（旧 `ng.view` は読み込み時に一度だけ拾う）。`ar` のときだけ `<html dir="rtl">`。コードでは `uiLang`。
  - **辞書言語**（検索ボックスの下のチップ）: 語の行に出す語の言語（複数選択、初期は全言語オン、最低1言語は残る）。チップ列から少し離して **「すべて選択」（全オン）と「すべて解除」（先頭の英語だけオン。全部オフにはしない）** の2ボタンを常に置き、すでにその状態のときは `disabled`＋`aria-disabled`。保存キー `ng.dict`（言語コードの配列）。コードでは `dictLangs`。チップと語の行の並びは `DICT_LANG_ORDER`（en・ja・zh・fr・de・es・it・pt・ru・ar・hi。UI言語で並べ替えない＝UI言語と完全に独立）。見出し語は、UI言語が辞書言語に含まれればその言語の same 語、含まれなければ辞書言語の最初の言語の same 語。**検索は辞書言語に関係なく全言語の語に当たり**、非表示の言語にだけ一致したときは「辞書言語に出ていない言語で一致」と添える。
  - **言語チップの整列規約**（トップの辞書言語・クイズの出題言語で同じ部品 `.dictbar` > `.chipgrid`＋`.dictacts`）: チップは `repeat(auto-fit, minmax(var(--chipmin), 1fr))` の幅一定グリッド（`--chipmin`=90px、600〜1000px は118px。375px は3列・768px は5列・1280px の辞書言語は1行）で、列数は幅と言語の数から決まる（言語が増減しても崩れない。固定の列数を書かない）。最終行が満たない時は左そろえ。チップ内の言語名は折り返さず中央。「すべて選択／解除」はチップの下の別行（12px 離す）に、等幅2列でグリッドと同じ幅。見出しは独立の1行。`smoke_site.mjs` が 1280/768/375px × ライト/ダーク × ja/en（`--all-langs` は全 UI 言語）× トップ/クイズで、列幅一定・右端そろい・ボタン行の位置と幅・文字が切れない・横はみ出し0を測り、チップを3/8/14個に増減しても同じ検査を通す。
- **言語の追加手順**: (1) `i18n.js` の `T`・`DOMAIN`・`BCP47`・`LANG_NAMES` にその言語を揃える（欠けは `scripts/tests/test_i18n_complete.py` が公開言語について失敗させ、非公開言語は一覧を出す） (2) データ（gloss・example・broader）がその言語で揃っているか確認 (3) `PUBLIC_UI_LANGS` に足す（切替・初期言語・保存値の判定が追従。3言語以上になると右上の切替は自動でプルダウンになる） (4) `smoke_site.mjs --all-langs` と `audit_center.mjs --all-langs`（`?ui=all` で非公開も選べる検査用の入口）を通す。
- **UI言語の決め方**: 保存値（公開言語のみ有効）→ ブラウザの第1言語が公開言語ならそれ → 無ければ en。URL・保存値・ブラウザ言語から非公開の言語は選ばれない。
- **フォールバック規則**（`pick()` に集約）: 選択したUI言語 → `FALLBACK_LANG`（en）→ 無し。gloss・example・broader・分野札で同じ規則。フォールバックを使った箇所には `.fb` の「en」の印が出る。英語はこのとき以外は出さない（英語併記はしない）。UI文言（`t()`）の欠けは黙って en で埋めるので、開発時に `test_i18n_complete.py` で見つける。現状 broader は ja・en のみ（他9言語は en で代用＋印）。語の行の「同じ意味の語が無い」代替は、辞書言語の並び順で最初に見つかった言語（英語優先なし）。
- **近さ**: 語ごとの `tier`（same / near / related）を、棒の太さ・長さ（100 / 66 / 34%）・色（藍 / 朱赤 / 緑青）と言葉で出す。数値は出さない。`checked: false` の語には判子「未検証」。
- **検索**: 起動時に全語（冠詞つき・複数形・複数形の冠詞つきを含む）と定義文から索引を作り、入力のたびに線形に走査する（数千語でも即座）。正規化は NFKC・小文字・アクセントと母音記号の除去・カタカナ→ひらがな・`’`→`'`・`ß`→`ss`。順位は完全一致 > 前方一致 > 部分一致、複数形は 0.8 倍、定義文だけの一致は最下位、同点は近さ（tier）の高い語を優先。定義文の検索は2文字以上。
- **多義語リンク（+N）**: 同じ綴り（正規化後）の語が他の意味にもあれば `+N` を付け、押すとその語の検索へ。
- **音声・コピー**: Web Speech API（見る言語の声の男女の優先を選べる）。コピーは `冠詞 語 (性)`（「—」は読み上げにもコピー文にも入れない）。

## URL 規約

アプリはハッシュルーティングだが、意味ごとの静的ページ `/m/{id}/` はサーバー側の実パス（ビルドが生成する実ファイル。下の表）。

| URL | 内容 |
|---|---|
| `#/` | 一覧（10件ずつ。「もっと見る」で追加） |
| `#/m/m001` | 1つの意味 |
| `#/q/<検索語>` | 検索（検索語は `encodeURIComponent`。8件ずつ） |
| `#/fav` | 覚えたい（保存した意味を通常の結果一覧と同じ見た目で。新しく付けた順・8件ずつ「もっと見る」・辞書言語の絞り込みも同じ。0件は星の付け方の案内） |
| `#/about` | このサイトについて（About。7節=なんのサイト・使い方・性の色と記号・データの作り方と確かさ・制約・出典・作者。`meanings.json` の数だけ使う静的ページ。凡例と辞書言語の帯は隠す。文言は `i18n.js` の `about*`（ja・en のみ。他言語は en に落ちる）。入口はフッター中央の「このサイトについて／About」。戻る＝履歴があれば `history.back()`、直アクセスなら一覧へ置き換え。Esc＝一覧へ置き換え） |
| `/m/{id}/` | 意味ごとの静的ページ（サーバー側の実パス。ビルドが全意味ぶん生成。JS なしで読める本文・個別 OG・JSON-LD `DefinedTerm` を持つ共有・検索流入用。アプリ内では従来どおり `#/m/{id}` を使い、静的ページ末尾のボタンからアプリ版へ進む。下の「PWA・共有カード・SEO」節） |

- 検索欄に打つと `replaceState`（履歴を増やさない）、多義語リンク・ランダム・ブランド名のクリックは `pushState`。戻る・進むは `popstate` で描き直す。戻るボタンは自分が積んだ履歴（`history.state.d`）が1以上のときだけ有効。
- **覚えたい**（`app.js` の `favIds`・`toggleFav`・`syncFavUi`）: 意味ごとの星（各カードの見出しの末尾、`button.fav`・`aria-pressed`・ラベル「覚えたい／覚えた（解除）」）と、検索欄のランダムの横の「覚えたい N」（`#favlist`。375px 以下ではスマホの1行に収めるため星と数だけ）。保存はブラウザ内だけ: `localStorage['ng.fav']` に意味IDの配列（追加順）。サーバー・アカウント・Nostalgic は使わず、閲覧数も数えない。UI言語（`ng.ui`）・辞書言語（`ng.dict`）とは別物。N と `#/fav` の一覧は、データに無い意味IDを無視して数える（保存値からは消さない）。`localStorage` が使えない・書けない・値が壊れている（配列でない）ときは、星と「覚えたい N」を出さず（`#/fav` は案内文だけ）、壊れた値は上書きしない。星の付け外しは一覧を描き直さず、その場で `aria-pressed` と件数だけ更新する（`#/fav` で外してもカードはその場に残り、再び押せば戻せる）。smoke_site.mjs が付ける→件数→`#/fav`→リロード→外す→0件案内・壊れた値・使えない環境を確認。
- `/` で検索欄へ、`Esc` で検索を消して一覧へ（意味ページ・`#/fav`・About からも一覧へ。どちらも `replaceState` で、戻るで元のページに戻らない）。

## 検査

| 道具 | 内容 |
|---|---|
| `scripts/tests/test_build_site.py` | ダミーの2意味で dist と meanings.json が妥当、検査落ちで dist を作らない |
| `scripts/smoke_site.mjs` | 実ブラウザ（1280・375px。さらに 320〜1000px（320・375・414・600・759・760・768・800・840・900・960・1000）で、横スクロールなし・検索入力が200px以上・戻る/ランダムが入力の下・タップ領域44px・プレースホルダが欠けない）で About（フッターから開く・戻る・Esc・直アクセス・ja/en）を含む golden path（検索→結果→多義語リンク→戻る→UI言語切替・辞書言語・×・戻る→音声ボタン→ランダム→共有 URL。`--all-langs` で非公開の言語も） |
| `scripts/audit_center.mjs`（`--theme dark` でダークテーマも測る。独語 `Ufer`＝375px で字形の測り方の限界が約 2px 出るため、違反に数えず「許容」として1行出力する） | 1280・900・375px × 公開言語（`--all-langs` で11言語）× 全意味（重いので代表を選んでよい。`--ids`）で、文字・アイコン・枠の縦中心を画素で測る（違反は1px超）。dist を自前の静的サーバーで配る。`--widths` `--langs` `--ids` `--limit` `--home 0`。`--strict` は許容を全部外し、許容に当たる項目の「インク差」と「CSS の枠の差」を並べて出す（`--strict-out`）。 |

`smoke_site.mjs` はさらに、「なし」の記号の規則（下の「表示規約」）・Esc・訪問カウンターが localhost で get だけ・アイコンが全部 200 で画像として返ること・`index.html` に data URI のアイコンが無いことも見る。`ci.yml` が pytest・検査・ビルドを毎回動かす。

実行に playwright が要る（`PW_FROM=<node_modules を含むディレクトリ>`）。ブラウザは `CHROME_EXE` か、`~/.cache/ms-playwright` の chrome-headless-shell を使う。

## デプロイ

- 設定は `wrangler.site.jsonc`（name `noun-gender-site`、assets は `dist` のみ、`not_found_handling` は `404-page`）。旧サイトの `wrangler.jsonc` には触れない。
- `npx wrangler deploy --config wrangler.site.jsonc` で `noun-gender-site.<アカウント>.workers.dev` に出る。認証は `wrangler login` か `CLOUDFLARE_API_TOKEN`（トークンはファイル・コミットに書かない）。
- 本番ルートは 2026-12-17 の切替で付けた（`wrangler.site.jsonc` は本番用。下の「切替の手順」）。
- **試験用と本番用の差分**（切替の PR で本番用にする）: 試験用は `name: noun-gender-site`・routes なし・workers.dev で公開。本番用は `name: noun-gender`・`routes`（`noun-gender.llll-ll.com/*`）・`"workers_dev": false`（workers.dev の別 URL を出さない）。試験用に `workers_dev: false` を入れると試験公開が見えなくなるので、今は入れない。

## 配信ヘッダ（`site/` ではなく `build_site.py` の `HEADERS` が `dist/_headers` を書く）

- 全ファイル: `X-Content-Type-Options: nosniff`・`Referrer-Policy: strict-origin-when-cross-origin`・`X-Frame-Options: DENY`。
- **CSP 本体は入れない**: `index.html`・描画の挿絵に、インラインの `onerror`（挿絵の読み込みに失敗したら `<img>` を外す）がある。CSP で止めるには `unsafe-inline` が要り、効果が薄いので入れない。インラインを外す（`error` を捕まえるイベントを JS 側へ集める）ことができたら、`script-src 'self'; frame-ancestors 'none'` を足す。
- キャッシュ: `assets/`・`meaning-art/`・`og/` は 7日（画像。ファイル名にハッシュが無いので、年単位にはしない）、`favicon.ico`・`apple-touch-icon.png` は 1日、`js/`・`css/`・`meanings.json` は 5分。`index.html` には専用ルールを置かない（`/index.html` のルールは、実際のアクセス先 `/` に当たらず実質死んでいたため削った。Cloudflare 既定の ETag 再検証で、データ版 `?v=` が変わればすぐ追従する）。`meanings.json` は `?v=<ハッシュ>` 付きで取る。

## 切替の手順（本番 noun-gender.llll-ll.com を新サイトへ）

**実施済み（2026-12-17、方式 A）**: 旧 D1 を `wrangler d1 export` で退避（リポ外 `~/backups/noun-gender-d1-2026-12-17.sql`、約18MB）→ `wrangler.site.jsonc` を本番用（`name: noun-gender`・routes・`workers_dev: false`）にして `wrangler deploy`（新 Version ID `0ee199f5-cf29-464f-adb9-110b8f561d64`）。確認結果: `/` 200（Noun Gender・意味 101・語 1,349・英語が先頭）、意味ページ m019・m084、検索、アイコン各種 200、`_headers`（nosniff・X-Frame-Options・Referrer-Policy）、存在しないパスと旧 `/api/*` は 404、本番ホストでカウンター加算（Views 88→89）、1280・768・375px で横はみ出し 0、`smoke_site.mjs --base` 本番で 355 PASS（FAIL 2 は「localhost では increment しない」の確認が本番ホストで当然反転するだけ）。戻し方: 旧 Version `0de91d09-d794-4494-a11b-7aef4dbeffe5` へ `npx wrangler rollback 0de91d09-d794-4494-a11b-7aef4dbeffe5 --name noun-gender`（D1・KV の割り当ては旧バージョンに残っている）。試験用 Worker は同日削除済み（`wrangler delete --name noun-gender-site`、workers.dev の試験 URL は 404、本番は 200 のまま）。旧 D1・KV・旧コード・旧 CI は未削除。

旧 Worker の名前は `noun-gender`（旧 `wrangler.jsonc`。ルート `noun-gender.llll-ll.com/*`、D1 `noun-gender-db`・KV `CACHE` つき）。

| 方式 | やること | 長所 | 短所 |
|---|---|---|---|
| A. 同じ名前で上書き | `wrangler.site.jsonc` の `name` を `noun-gender` にし、`routes` に `noun-gender.llll-ll.com/*`（`zone_name: llll-ll.com`）を足して deploy。旧 Worker のスクリプト・割り当てが新（assets のみ）に置き換わる | 切れ目なし（ルートは付いたまま）。Worker が増えない。`wrangler rollback` で戻せる | 旧の D1・KV の割り当ては外れる（データ自体は残る）。旧コードへ戻すには旧 `wrangler.jsonc` で再 deploy が要る |
| B. 旧ルートを外してから新を deploy | 旧のルートを外す→新（名前 `noun-gender-site`）に `routes` を足して deploy | 旧 Worker が残り、すぐ戻せる | 外してから付くまでの間（数十秒〜数分）は 404/522。Worker が2つ残り、後で旧を消す手間 |

**推奨: A**。旧サイトを見ている人はいない（kako-jun 決定）ので無停止の利点は小さいが、手順が1回で済み、Worker が1つに片付く。戻す必要が出たら旧コミットの `wrangler.jsonc` で再 deploy すればよい（旧データは D1・KV に残っている）。手順:

1. 新設定を用意する（`wrangler.site.jsonc` の `name` を `noun-gender` に、`routes` と `"workers_dev": false` を足す。コミットは切替の PR で）。
2. `uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py` → `npx wrangler deploy --config wrangler.site.jsonc`。
3. `https://noun-gender.llll-ll.com/` で、一覧・検索・意味ページ・`/favicon.ico`・404 を確認し、`smoke_site.mjs --base https://noun-gender.llll-ll.com`（カウンターは `increment` になるので、検査時は API をスタブにする）。
4. 問題なければ、次の表のとおり旧コードを削除する PR を出す。試験用 Worker は削除済み（手順: `npx wrangler delete --name noun-gender-site`。本番の `noun-gender` と取り違えない）。D1・KV の実体は、新サイトが落ち着いてから `wrangler d1 delete`・`wrangler kv namespace delete` で消す（先に消さない）。

### 旧コード削除の範囲（切替の後に行う）

| 対象 | 判断 | 理由 |
|---|---|---|
| `src/`・`next.config.ts`・`open-next.config.ts` | 削除 | Next.js アプリ本体 |
| `wrangler.jsonc`（旧） | 削除（設定は新に一本化。`wrangler.site.jsonc` を `wrangler.jsonc` に改名） | 旧は `main`・D1・KV を持つ |
| `data/words/`（語ファイル） | 削除 | 旧の正本。新は `data/meanings/` |
| `data/schema/word.schema.json` と `data/schema/examples/`・`data/schema/tasks/` | 削除 | 語ファイル用。`meaning.schema.json` は残す |
| `package.json`・`package-lock.json`・`tsconfig.json`・`eslint.config.mjs`・`tailwind.config.js`・`postcss.config.mjs`・`.node-version` | 削除 | 新サイトに npm の依存は無い（playwright は検査用に別途） |
| `public/`（旧の画像・robots 等） | 削除。ただし `public/robots.txt`・`og-image.png` が要るなら `site/` へ移す（要否は切替時に決める） | 挿絵は `art/` へ移し済み |
| `.github/workflows/app.yml`・`data.yml` | 削除（`ci.yml` が代わり） | 旧アプリ・語ファイルのビルド |
| `scripts/` の旧: `build-data.ts`・`check-built-html.ts`・`gen-types.ts`・`validate.py`・`apply.py`・`fmt.py`・`wordlib.py`・`tasks.py`・`tasklib.py`・`migrate_from_csv.py`・`sync_to_d1.py`・`d1_*.sh`・`d1_schema.sql`・`check_schema_examples.py`・`scripts/tests/*.ts` と各 `test_*.py` | 削除 | 旧データモデル・D1 同期 |
| `scripts/`: `build_site.py`・`validate_meanings.py`・`smoke_site.mjs`・`audit_center.mjs`・`gen_icons.py`・`lib/`・`tests/test_build_site.py`・`test_validate_meanings.py`・`test_i18n_complete.py`・`support.py` | 残す | 新サイト |
| `docs/` の旧: `architecture.md`・`api.md`・`data-model.md`・`data-pipeline.md`・`ui-spec.md` | 削除（履歴は git） | 旧サイトの設計 |
| `README.md` の旧サイトの節・`CLAUDE.md`・`DESIGN.md` | 新サイトに合わせて書き直す | 旧の記述が残る |

削除は機械的に消さず、`ci.yml` が通ることと、新サイトの `build_site.py`・pytest が旧ファイルを import していないことを確認してから。

## 縦中心の検査の現状（2026-12-17、100意味の代表12意味）

`audit_center.mjs` を、代表 12 意味（m001 多義語・m004 長い語・m006/m024/m036/m061 ar と hi の語が多い・m019/m039/m047 人・m063/m086/m095 語数最多。全て挿絵あり）× 11言語 × 1280・375px で実行し、一覧（`#/`）も含めて測った。補正後の結果は 1280px は全言語で違反 0、375px は各言語1件（独語 Ufer の字形の測り方）。補正の中身: ar の分野札（動物・時間）、ar の言語名行（fr・zh）、ar・hi の凡例見出し、hi の分野札（自然・文化）。分野札は分野ごとに字形が決まるので、`.tag[data-dom=…]` で言語別に個別補正する（`site/css/style.css` 末尾）。検査側は、デーヴァナーガリーの下付き母音記号（वृक्ष）と、アラビア文字に続く欧文の複数形（`الجمع: gli`）の「字形の測り方」の許容を ±5〜5.5px に広げた。全100意味×11言語×2幅は、負荷の高いマシンで数時間かかるため未実施。分野札（13分野）の字形補正は、代表12意味が出会った分野だけ確認済み。

### クイズ画面の検査（2026-12-17）

`audit_center.mjs` は既定の状態に、クイズの「答える前」（`#/quiz`）と「答えた後」（`#/quiz!`）を足した（出題を毎回同じにするため `Math.random` を種つきにする。`--seed N` で変える）。`--only '#/,#/quiz,#/quiz!,…'` で状態を絞れ、`--css '…'` で追加の CSS を重ねて調整値を探せる。ja・en × 1280・768・375px で、一覧と6問ぶんのクイズ（種3つ）を測り、違反 0。性バッジ（m 塗り・n 枠・f 輪）は字面の中心が違うので、行と幅ごとに `position:relative; top` で寄せた（`site/css/style.css` 末尾）。検索バーのクイズ入口は文字を隠してアイコンだけにした（en の「Quiz」は枠の中心と他のボタンの文字の高さを両立できなかった）。

### 許容の根拠（2026-12-17、全102意味 × ja・en × 1280・375px。`audit_center.mjs --strict` で許容を全部外して測った）

許容した項目は「画素のインク中心の差」と「CSS の枠の中心の差」を両方測った（`--strict --strict-out out.json` で出る）。判断の基準は、**同じ CSS を受ける普通の語（Katze・Hund・cat・犬 等）の枠の差と、許容した語の枠の差が同じか**。同じなら CSS の配置はそろっていて、インクの差は字形（f・l の縦棒、g の下、アラビア文字の字面）の偏りで出ている。

| 項目 | インク差（最大） | CSS の枠の差 | 判断 |
|---|---|---|---|
| 冠詞と語（Ufer・Ei・Uhr・Tod・Tür） | 2.33px | 1280px=0.00 / 375px=+2.00（冠詞に `top:2px` を意図して付けた補正。**全ての語で同じ**） | 字形。拡大(DPR3)で、冠詞と語の基準線がそろっていることを目視 |
| 冠詞と語（アラビア語 ال＋語） | 4.17px | 同上（1280=0、375=+2。全アラビア語で同じ） | 字形。アラビア文字は下の点・上の縦棒で字面の偏りが語ごとに違う |
| 見出し語と分野札（en の egg・life） | 2.33px | **-2px。ただし en の全見出し（cat・window・dog も）が -2** | 字形（g の下・l f の縦棒）。見出しと札の文字は同じ基準線に乗っていることを目視 |
| 見出し語と分野札（ja の 犬・パン・空・血・スプーン・蜘蛛） | 1.5px | 375px=0 / 1280px=+1（ja の見出し全部で同じ） | 字形（漢字・かなの字面の高さ）。ja・zh だけ 1.5px まで許容 |
| 語と性バッジ（Ufer・Ei・Uhr・Tod・Tür・egg・life・بيت） | 3.33px（بيت は 5.08px） | 1280px=0 / 375px=-3（Katze・Hund・Tod・Ufer・Uhr・Tür・Ei すべて同じ） | 字形（f・縦棒と x-height 帯が離れる／アラビア文字） |

枠が実際にずれている項目は無かった（許容した語の枠の差は、同じ CSS を受ける普通の語と全て一致した）。枠の差が 0 でない箇所（375px の冠詞 +2、バッジ -3、en の札 -2）は、どれも基準線をそろえるための意図した補正で、全ての語に同じだけ掛かる。

**公開言語（ja・en）の検査の結果**: 許容に入った語以外は、1280・375px とも違反 0（下の「スマホ幅の検索バー」の変更後に再実測）。非公開の言語（fr・hi・ar 等）は、HEAD（563ac56）の時点で fr・hi・ar に違反が残っている（例: hi の辞書言語チップ 1.2〜1.5px、ar の統計札 2px、fr の hindi チップ 2px）。非公開なので今回は直していない（公開言語に足す前に直す）。

### 縦中心の全面再検査と直し（2026-12-18、Issue #8）

「既存の違反も直す」方針で、ja・en × ライト・ダーク × 幅 320/375/600/700/768/900/1000/1280px × 画面（一覧 `#/`・意味カード25種・クイズの答える前 `#/quiz`／答えた後 `#/quiz!`・About `#/about`・覚えたい `#/fav`）を測り直した。意味カードは m001 m003 m004 m009 m011 m012 m016 m019 m023 m024 m037 m039 m042 m046 m047 m061 m063 m067 m069 m072 m086 m095 m098 m006 m101（語数が多い／少ない・長い語・mf・複数形なし・ar／hi の語が多い）。全件を一度に回すと時間切れになるので、`--only` で状態ごとに分け、幅×言語ごとの子プロセスで回す（1 テーマ約1時間）。`audit_center.mjs` は既定の状態に `#/about`・`#/fav` を足し（「覚えたい」は先に14件を保存して測る）、`--tol N` で許容を変えられる。

**測り方の側を直したもの（配置のずれではなかった。理由）**

| 項目 | 理由 |
|---|---|
| 検索欄の案内文（入力欄）を不透明にして測る | 案内文は不透明度 .55 で、明るさのしきい値（150）の近くに来る。紙のむらで字の高さの測り方が 1〜2px 振れ、同じ配置が 768px では 0、900px では 1.5px のずれと測れていた（900px 英語のヘッダ行の正体）。配置は同じなので、測るときだけ不透明にする |
| 入力欄の字の高さは、案内文の字種に合わせた他の字と同じ帯（欧文は x-height の `f` 0.5）で測る | 入力欄だけ全高の帯（`f` 0.2）だと、案内文に括弧・斜線・大文字が多いほど帯がずれる。他の字と同じ測り方にそろえた（これで 768px も 900px も同じ値になる） |
| ダークのクイズ「次へ」「ハズレ」の枠 | 枠の内側のインクに、(1) 答えた後の ✓／✕ の印（枠の隅に絶対配置した飾り）、(2) フォーカスの光彩（`button:focus-visible` の二重 drop-shadow が枠を内側に太らせて見える）が混ざっていた。キーで答えると「次へ」にフォーカスが移り光彩が出る。配置ではないので、測るときだけ印を隠し光彩を外す |
| 星の塗り | 保存済みの星は塗りつぶしで、枠線の星と行ごとのインク量が違い、同じ位置でも中心の測り方だけ最大 1.8px 振れる。枠線で測る |
| About の段落の中の横棒・中黒（—・・の区切り） | 字面が線や点の位置にあり、行の中央ではない（字形の限界）。About だけ対象外（語の表の「—」は従来どおり測る） |
| 声の男・女ボタン（`.vg`）の1字の漢字どうし | 字ごとに字面の高さが違う（字形の限界）。ボタンの中の位置は枠の検査が見る |
| About の段落の中の太字・リンク | 本文と同じ行で基線がそろう。混ぜ書き（漢字と欧文）の字面の高さ差は配置のずれではない。段落全体で測る |
| 行コンテナ番号 | 要素に直接書いていたので、残る要素（ヘッダー）の古い番号が次の状態の番号とぶつかり、意味カードの見出し語とヘッダーの統計札を同じ行と誤認して 300〜500px のずれと出した（m004）。collect ごとに振り直す |

**CSS で直したもの（本当のずれ）**: 英語の検索欄の案内文 `--qb` 2px→3px（ほかのボタンの文字より約 1.5px 低かった。fr・de は従来のまま）／About の見出し札 `--ily:0px`（本文の1行目より約 1.3px 高かった）／About の見出し札の列を 760px 以上で 8.6em→10em（英語の「How the data is made」127px が 8.6em＝113px に収まらず、768px で本文に 2px 食い込み、900px で接していた。最小の余白は 16px）／クイズ「次へ」の字の位置（ja `--ny:3px`、en `--nb:2px`。枠の中心より 1.2〜1.3px ずれていた）／ダークの「次へ」を太字 900＋`-webkit-text-stroke:.3px`（暗い地で細い明るい字が灰色に見えた。コントラスト自体は約 11:1 あり、字の太さの問題）／ja 521〜759px のヘッダのサイコロ・星、クイズ答えの行の「女性」「正解」／en 521〜759px の戻る矢印／320〜359px のフッターを2段にする（カウンターと更新日を1段目の左右、リンクを2段目。3列のままだと「Views / 12,345」「2026-12- / 17」が途中で折れて、1行目だけの測り方が変わっていた）。

**公開言語以外の注意**: 入力欄の測り方を直した結果、非公開の言語（fr・de・es・it・pt・ru・zh・ar・hi。`--all-langs`）は、768px 以上のヘッダ行で入力欄の字が他のアイコンより 1〜3px ずれて測れる（fr・de は `--qb:2px` のままで、サイコロとの高さが 2px 食い違う等）。About の見出し札 `--ily:0px` も全言語に効くが、About の本文は ja 以外が英語のままなので ja・en だけを測った。これまでは測り方の揺れで見えていなかっただけの既存のずれ。公開言語に足す前に、言語ごとに `--qb`・サイコロ・矢印を再調整する。

## 幅の切替（検索欄は 760px、語の表は 1040px）

- **語の表（カード内の1語1行の列そろえ）は 1040px 以上**。以前は 760px だったが、列の幅の合計が約 1000px 要り、760〜960px（iPad 縦など）で右にはみ出していた（768px で 173px。全101意味×ja・en・ar・de・hi で測った最悪は de の m039）。760〜1039px はスマホ幅の配置（近さのバー・数値・ボタンは右端、語・性・複数形は左）を使う。760〜1200px の全幅で横スクロールは 0。
- 〜1039px の1語（`.cell`）は `max-content max-content 1fr max-content`（語・性バッジ・余白・未検証）＋複数形の行＋近さの棒と札（`.c-bn` に包んで1fr の列にまたがらせ、語の列の幅を決めさせない）。単数形の性バッジは語のすぐ右（列の右端に離さない）。余った幅は余白の列が取る。smoke_site.mjs が 375px で語とバッジの距離を測る。
- 検索欄の2段（下の節）・凡例の2列は 760px のまま。

## スマホ幅（〜759px）の検索バー

- 検索入力は1行目に全幅（375px で 317px、320px で 262px）。戻る（左）とランダム（右）は入力の下の行。rtl（ar）は左右が自動で反転する。戻る・ランダムの高さは44px（タップ領域）。デスクトップ幅の並びは変えていない。
- 入力が空のときは × が無いので右の余白を詰める（`#q:placeholder-shown`）。さらに 400px 以下は文字を 1rem に、340px 以下は 0.8rem に縮め、11言語のプレースホルダ（最長は ru）が欠けないようにした（ja・zh は 400px 以下では縮めない。縦中心の補正が 1.1rem 前提のため）。
- 320px で、独語・アラビア語の「同じ意味」の札と近さのバーとボタンが1行に入らず横スクロールが出ていた（de は 347px）。欧文・アラビア文字だけ札の列を縮めて札を折り返す（日中は字単位で折れるので折り返さない）。
- 確認した幅: 320・375・414・600・759px × 11言語 × 一覧と意味ページ（m001・m004・m010・m019・m047・m067・m101）。全部で横スクロールなし、ヘッダー（声・UI言語）・検索バー・辞書言語チップ・統計札が重ならない、プレースホルダが欠けない。`smoke_site.mjs` が同じ確認を毎回行う。

## 速さ（100意味）

`meanings.json` は 354KB（gzip 約 98KB）。ヘッドレス Chrome で、読み込みから描画可能まで約 0.3〜0.45 秒、検索入力から描画まで 20〜100ms（最悪は1〜2文字の短い語）。検索結果は 1 ページ 8 件（それ以上は「もっと見る」）。1 ページ 20 件だと短い語で約 180ms かかったので減らした。

## 画面の部品の追加（site-ui）

- **性別バッジの色**: 形（m 塗り・f 丸囲い斜体・n/mf 枠・— なし）に旧サイトの色を足した。紙の上で 4.5:1 以上にするため同じ色相のまま暗くした。n・mf の罫は墨のラスタ画像を mask にして色を敷く（mask 非対応のブラウザは墨の罫のまま）。
- **ヘッダーの統計**: 札「意味 N」「語 N」の2つ（言語数は固定なので出さない）は `renderStats()` が meanings.json から実行時に数える。トップの状態行は空（二重にしない）。
- **フッター**: 中央=About へのリンク（3列グリッド `1fr auto 1fr`。カウンターが無くても中央に残る）、左=訪問カウンター（nostalgic の `visit?action=<increment|get>&id=noun-gender-639f7fa2&format=text`。旧サイトと同じ id で累計を引き継ぐ。**`noun-gender.llll-ll.com` で開いたときだけ `increment`、workers.dev・localhost・プレビューは `get`（数えない）**。ホストは完全一致なので、本番に別名（www 等）を足してもその名前では数えない（足すときは `site/js/app.js` の `COUNT_HOST` を直す）。失敗・異常値では何も出さない。表記は UI 言語に関係なく英語固定の「Views N」（N は千区切り）。omaha-iwaku のフッターと同じ形）、右=更新日（「最終更新 YYYY-MM-DD」／「Updated YYYY-MM-DD」。ラベルは UI 言語、日付は ISO。`build_site.py` が `site/`・`data/` の最終コミット日（取れなければビルド日）を `data-date` に埋める。ハッシュ・時刻は入れない）。検査・スモークは API をスタブにし、本番のカウンターを増やさない。
- **声の性別トグル**: ヘッダー左上（右上の UI 言語切替と対）。音声が使えない環境では出ない。
- **検索の「一致」の添え書き**: 表示中の辞書言語の語に一致したときは出さない（語の行の反転で足りる）。非表示の言語の語は言語名つき、定義は「定義に一致」。
- **スマホ・タブレット幅（〜1039px）**: 近さのバー・数値・ボタンは右端、語・性・判子・複数形は左。上位概念・定義・例文の値は `padding-inline-start:1.3em` でインデント。
- **冠詞・見出し語と分野札の中心**: `audit_center.mjs` が冠詞と語、見出し語と分野札（1 行の見出し）の中心差を測る。

## クイズ（`#/quiz`）

設計の芯: 旧サイトのクイズは最後にまとめて正誤を出したので学習にならなかった。**新は1問ごとに、答えた直後にその場で正誤と正解を見せる**（旧の実装は流用せず、新設計で作った）。

- **入口**: 検索バーの段（ランダム・覚えたいの隣。文字は隠してアイコンだけ。名前は `title`・`aria-label`。375px でも1段に収まり、760〜899px でも検索入力のプレースホルダが欠けない。デスクトップで文字を出すと、en の「Quiz」が audit_center の枠の中心と他のボタンの文字の高さを両立できなかったので、全幅でアイコンだけに揃えた）とフッター中央の About の隣。戻る・Esc は一覧へ（Esc・「やめる」は進行を捨てる。カードへ行って戻るだけなら残る）。入口から入り直すと第1問から。
- **出題対象**（`site/js/quiz.js` の `buildPool`）: 性のある言語（fr de es it pt ru ar hi）の語で、`gender` が m/f/n、`checked: true`（根拠がそろっている＝「未検証」の判子が無い）。mf・複数専用語（`gender: "—"`）・ja en zh は対象外。smoke が全データを走査して、独立に数えた件数と一致すること・対象外が混ざらないことを検査する。
- **抽出**: まず性を均等に（選んだ言語のプールにある性だけ。n が無い言語だけなら m/f が半々）、次にその性の語がある言語を均等に、最後に語。直近 20 語（候補の半分まで縮む）は避ける。smoke が多数回のシミュレーションで偏りを測る。選択肢のボタンは `LANG_GENDERS`（fr es it pt ar hi=m f／de ru=m f n）。
- **1問の表示**: 出題語（冠詞なし）・言語名（問いの文「フランス語の名詞の性は？」の中）・意味の定義（UI言語、無ければ en）・挿絵。ボタンは性のバッジ（既存と同じ色・記号）＋性の名前。m・f・n キーで答え、Enter で次へ、`aria-live` の読み上げ文で正誤を伝える。答えた直後に、正解／不正解（文言＋アイコン。色だけに頼らない）・冠詞つきの正解の語と性・不正解なら自分の答え・根拠（`evidence`: Wiktionary／Claude／Codex）・読み上げ・この意味のカードへのリンク・覚えたいの星・「次へ」。次の問題では出題語にフォーカスが移る。
- **記録**: 今回の連続正解／自己ベスト。10問で1セット。終了画面に正答数・間違えた語の復習一覧（冠詞つき語・性・意味・星）・「もう一度」（連続正解は引き継ぐ）・「やめる」。
- **出題言語**: クイズ専用のチップ（初期は8言語すべて。全部オフ不可。「すべて解除」は先頭の言語だけ残す。並びは辞書言語と同じ）。保存は `localStorage['ng.quiz']` ＝ `{langs, best}`（辞書言語 `ng.dict`・UI言語 `ng.ui`・覚えたい `ng.fav` とは別物で、互いに変えない）。最初にクイズを開いたときに読む（開かない人の localStorage には書かない）。保存できない・値が壊れている環境では、保存だけ無効にして動く（壊れた値は上書きしない。保存できない旨を1行出す）。
- **カウンター（Views）・閲覧数には触れない**（クイズは API を呼ばない）。
- データ: `evidence` を `meanings.json` に出すようにした（根拠表示用。1語あたり数バイト）。

## 表示規約（「なし」の記号）

kako-jun 決定 2026-12-17: 「なし」を表す記号を空白・横棒・その他で混在させず、規則で統一する。**この節の表を `noun-gender-add-meaning` スキルにも写す**（正本はここ）。

- **空白（何も出さない）**: その言語に、そもそもその概念が無い。
- **「—」**（長いダッシュ1文字。半角スペースなし。墨の色のまま薄くしない）: その概念がある言語で、値が無い・当てはまらない。タップ・フォーカスで理由が出る（`title`・`aria-label`・`data-tip`）。凡例に1項目。
- **「?」は出さない**。未確認は「未検証」の判子で示す。データに無いものを空白で隠さない。
- 「—」は読み上げ・コピー文・検索の索引に入れない。
- 判定は `site/js/app.js` の `HAS`（概念を持つ言語の表）と `noneMark(lang, kind)` の1か所に集約する（直書きしない）。`HAS.gender` はデータの `langs[].g` と一致する（smoke で照合）。データ側の `gender: "—"` は「ja・en・zh は概念なし」「性のある言語では複数専用語」の両方に使うので、画面は言語の表で振り分ける。

| 項目 | 概念が無い言語（空白） | 概念があるが値が無い場合（「—」） | 例 |
|---|---|---|---|
| 性バッジ | ja・en・zh | 性のある言語（fr de es it pt ru ar hi）で複数専用語（`gender: "—"`・`plural: null`） | ru `часы`・`сутки` は「—」。ja 机・en table は空白 |
| 冠詞 | ja・en・zh・ru・hi | 冠詞のある言語（fr de es it pt ar）で `article` が null | （現データには無い） |
| 複数形 | ja・zh | その他の言語で `plural` が null（不可算・複数専用語の見出し） | en `blood`・`water` の複数は「—」。ja・zh は行ごと出さない |
| 複数形の冠詞 | ja・en・zh・ru・hi | 冠詞のある言語で複数形があるのに `pluralArticle` が null | （現データには無い） |
| 複数側の性バッジ | ja・en・zh | 複数形で性の区別が無い言語（de・ru） | de `die Ufer` の複数側は「—」。es の `los`／`las` は m／f |

複数専用語のデータの形: 単数が無いので、見出しに複数形を入れ `plural: null`、性のある言語では `gender: "—"`（検査は plural が null の語にだけ許す）、冠詞のある言語は `pluralArticle` に複数冠詞。

## ダークテーマ（`html[data-theme=dark]`）

- **切替**: 右上（UI言語切替の左）の3ボタン（太陽=ライト・半円=自動・月=ダーク。`#themesw`、`app.js` の `setTheme`）。自動は OS の `prefers-color-scheme` に追従（`matchMedia` の change を購読）。保存キー `localStorage['ng.theme']`（`light`|`auto`|`dark`）。**触るまで何も書かない**。UI言語（`ng.ui`）・辞書言語（`ng.dict`）とは別物で、互いに触らない。初回描画前に `index.html` の head のインラインが `data-theme` を付ける（白いちらつきなし）。`theme-color`・manifest・アイコン・OG は変えない（ライトのみ）。
- **右上の配置と言語の増加**: テーマ（3択・固定幅）と UI言語は1つの容器 `.hdr-r`（右寄せの flex-wrap、701px 以上は最大幅 `50% - 112px`＝タイトルの右端より右）に入れる。UI言語の札は `PUBLIC_UI_LANGS` の数だけ描画し（2言語はセグメント、3言語以上はプルダウン）、幅は決め打ちしない。入りきらなければ言語群が下の段へ折り返し、伸びた分は `fitHeader`（`app.js`）が `--hpt`（ヘッダーの上の余白）に反映してタイトル・統計札を押し下げる（1段のうちは従来どおり）。700px 以下は操作群が1行目・タイトルが2行目。`smoke_site.mjs` が UI言語の札を11個（ダミー名・テスト内だけ）に差し替え、1280/768/701/600/375px でライト・ダークとも、横はみ出し0・タイトル/統計札/説明/検索バー/声と重ならない・札28px以上を検査する。
- **方式（新しい画像・ラスタは作らない）**: 画面の素材（ink-*.webp の枠・罫・粒、紙の質感）はすべて単色の墨＋アルファで、色は紙と墨の2色が基本。そこでダークは `body` に `filter: invert(1) hue-rotate(180deg) brightness(.93)` を掛けて色ごと反転する。墨 #231a10 は #dbd3c9（暖かい白）に、挿絵（白地の webp を紙に multiply）は screen になって線が明るくなる。紙の質感（paper.webp・paper-grain.webp）は body の背景（反転される側）に、逆像の紙色 #e8e4df を 85% 重ねて凹凸を弱めて敷く。html の背景は filter の外で反転後の #1c1813 をそのまま置く（body は `min-height:100dvh`）。全面の粒（ink-grain は紙色の点）は反転後に地と同色になるよう `body::after` に `saturate(.14) brightness(1.05)`。
- **色の付く部分**は、反転後に狙った色になる逆像（F⁻¹）を CSS 変数に書く（`style.css` 末尾のコメントに対応表）。反転後の色: 性 m #6aaeed・f #ed7ab8・n #66c466（本当の緑。hue 120）・mf #a8aeb0（無彩色）／近さ 同じ #7aa0e8・近い #ed826a・ゆるい #68bf9f。暗い地 #1c1813 に対する文字のコントラストは m 7.5・f 6.8・n 8.1・mf 以上（すべて 4.5:1 超）。塗りの m 札は塗りに対し紙色の文字が 4.5:1 以上。逆像が RGB の範囲外になる色（n・近さのゆるい）は 0 に丸めてあり、丸め後の実測値を上に書いた。新しい色を足すときは F⁻¹ を計算し、`smoke_site.mjs` のダーク節と同じ式（`__F`）で確かめる。
- **斜体・`[hidden]`**: ライトと同じ規則のまま（ダーク専用の斜体・display は足していない）。
- **検査**: `smoke_site.mjs` に、トグル（自動の追従・上書き・保存・再読み込み・直交・初回描画前）と、1280/768/375px × ja・en × `#/`・意味カード・`#/quiz`・`#/about`・`#/fav` のダーク検査（横はみ出し0・コンソールエラー0・文字コントラスト・性の色の色相とコントラスト・挿絵が読める・ダーク用の画像を読まない）。`audit_center.mjs --theme dark` は OS をダークにして撮り、画素の明暗を反転して同じ閾値で縦中心を測る。
- **制約**: フィルタは Chrome 系で実測。ライトの画素は変えていない（ライトは filter なし）。`option`（プルダウンの選択肢）はブラウザの描画なので別に色を指定している。

## 既知の制限・今後の課題

- **ja の読み（ひらがな）で検索できない**: データに読みが無い（漢字・カタカナ語はひらがなで引けない。カタカナ→ひらがなの正規化はある）。読みを足すか、外部の読み辞書で補うかは今後。
- 切替の後に入れるもの（About は `#/about` で実装済み。出典は Wiktionary 由来の一文だけで、語ごとの出典は出していない）: 意味ごとの個別 URL（共有）・sitemap は段階⑤で実装済み（`/m/{id}/` の静的ページ＋個別 OG。「PWA・共有カード・SEO」節）。ダークテーマは「ダークテーマ」節で実装済み。クイズは `#/quiz` で実装済み（下の「クイズ」節）。
- Wiktionary のライセンス表示は切替の条件にしない（kako-jun 決定 2026-12-17）。
- 旧 URL の転送は不要（旧サイトを見ている人はいない。後方互換性は持たない）。


## PWA・共有カード・SEO

- `site/manifest.webmanifest`（name・short_name「Noun Gender」、standalone、背景・テーマ色 #e6d9b4）。アイコンは通常 192/512 と maskable 192/512（同じ四角を 62% に縮めて紙の質感の余白に置く。`scripts/gen_icons.py`）。Service Worker は入れない（manifest のみ）。
- 共有カード `site/og-image.png`（1200x630）は `uv run --with pillow python3 scripts/gen_og.py` で再生成。数字は画像に入れない。
- `index.html` の description・og・twitter・JSON-LD（WebSite・DefinedTermSet）の「N 言語・M 意味」は `build_site.py` がデータから埋める（`__N_LANGS__`・`__N_MEANINGS__`・`__LANGS_JSON__`）。`robots.txt`・`sitemap.xml` も `build_site.py` が dist に出す。smoke が全部の 200・寸法・内容を検査する。
- **意味ごとの静的ページ・個別 OG・sitemap 拡張（段階⑤で実装済み）**: `build_site.py` が全意味について `dist/m/{id}/index.html`（静的ページ）と `dist/og/{id}.jpg`（1200×630 JPEG。`gen_og.py` と同じ紙の背景・墨色・Noto Serif CJK Bold、挿絵つき）を生成し、`sitemap.xml` にトップ＋全意味の URL を載せる（`lastmod` はトップと同じビルド表示日）。静的ページは canonical・og:type=article・twitter:card=summary_large_image・JSON-LD `DefinedTerm`（`isPartOf` はサイトの DefinedTermSet `/#dictionary`）を持ち、本文はアプリの意味カードと同じ部品（`css/style.css` の `.card` 等）で、見出し（英語の same 語＋日本語の same 語）・分野札・上位概念・定義（英→日）・例文・辞書言語の並び順（`DICT_LANG_ORDER`）の語の表（冠詞・語・性の札・複数形（複数冠詞＋複数形＋複数側の性の札）。「—」の規則は「表示規約」に従い、語の無い言語は行ごと省く）を JS なしで読める。末尾にアプリ版（`/#/m/{id}`）へのボタンと X 共有リンクを置く。アプリ側の意味カード見出しにも共有ボタン（`i18n.js` の `share`、X の投稿画面を新しいタブで開き、URL は静的ページ・文は見出し語＋今の UI 言語の定義抜粋＋`#LanguageLearning`。静的ページの X 共有文の末尾にも同じタグを付ける）を足した。`_headers` は `/og/*` に7日キャッシュを足す。ビルドには pillow が要る（`uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py`）。
