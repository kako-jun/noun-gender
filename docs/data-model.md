# データモデル仕様（新しい正本データの形）

この文書は、noun-gender の新しい正本データ（1語1ファイルの JSON）の形と規則を決める。
設計の経緯は [Issue #8](https://github.com/kako-jun/noun-gender/issues/8)（意味を単位にする再設計）にある。
データ作業の進め方は [Issue #10](https://github.com/kako-jun/noun-gender/issues/10)、見た目は [Issue #9](https://github.com/kako-jun/noun-gender/issues/9) で扱う。

**今の状態（PR 8 の時点）**: 正本データは `data/words/` の語ファイル（4,592ファイル）。PR 3 で旧 CSV から移し（7章）、旧 CSV を消した。
入っているもの: この文書と `data/schema/word.schema.json`（PR 1）、語ファイルの検査 `scripts/validate.py`・整形 `scripts/fmt.py`・共通の部品 `scripts/wordlib.py`・テスト `scripts/tests/`・CI `.github/workflows/data.yml`（PR 2）、移行のスクリプト `scripts/migrate_from_csv.py` と `data/words/`（PR 3）、検索索引を作る `scripts/build-data.ts`（部品は `scripts/lib/build-index.ts` と、索引と manifest を書いて古い索引を消す `scripts/lib/build-files.ts`。`npm run build` の前に prebuild で動く）・検索用の正規化 `src/lib/normalize.ts`・索引の形 `src/lib/search-index.ts`・schema から作る型 `src/types/word.ts` とその生成器 `scripts/gen-types.ts`（PR 4）、索引を読む `src/lib/index-table.ts`・`src/lib/search.ts` と語ファイルを読む `src/lib/data.ts`、語ページの静的生成、CI `.github/workflows/app.yml`（PR 5）、語ページの組み立ての部品 `src/lib/word-view.ts` と訳の1行の部品 `src/components/TranslationCard.tsx`・静的な HTML の検査 `scripts/check-built-html.ts`（`npm run check-built-html`。CI の `app.yml` が `next build` のあとに動かす）（PR 6）、#10 の作業の仕組み（タスクを作る `scripts/tasks.py`・結果を検査して語ファイルに書く `scripts/apply.py`・共通の部品 `scripts/tasklib.py`・結果の形 `data/schema/tasks/result.schema.json` と例。11章）（PR 8）。
アプリは D1 を読まなくなり、検索・一覧・クイズ・統計はブラウザで索引を読み（8.3）、語ページ（`/word/[slug]`）はビルドのときに語ファイルから全部の語を静的に作る。HTTP の API（`/api/*`）と記憶術は PR 5 で消した。PR 6 から語ページは全部の意味（代表の意味が先）と意味の候補を出し、検索・一覧・クイズの結果から語ページへリンクする。カードと語ページは通性 `mf` と複数形だけの名詞の訳も出し、検索は ja・zh の見出し訳でも探せる。語ファイルを直すと、次のビルドでアプリに届く。D1 と KV の設定（`wrangler.jsonc`）は残っているが使っていない（外すのは PR 7）。今のデータの流れは [docs/data-pipeline.md](data-pipeline.md) にある。PR 8 は道具だけで、語ファイルは1つも変えていない（50語ずつの本番の作業は次の PR から）。

この文書だけを読んで、PR 2 の検査スクリプト（`scripts/validate.py`・`scripts/fmt.py`）と PR 3 の移行スクリプト（`scripts/migrate_from_csv.py`）が書けるように書く。

## 目次

1. 用語
2. ファイルの置き場所と slug
3. 語ファイルの形
4. 書式（正規形）
5. 検査の規則
6. 例
7. 旧 CSV からの移行
8. 検索索引
9. 実装の順序
10. この文書で決めたこと（設計第2版に書かれていなかったこと）
11. #10 のタスクと apply.py

## 1. 用語

| 用語 | 意味 |
|---|---|
| 語 | 英語の見出し語1つ。1語が1ファイルになる |
| 意味（sense） | 語の意味の1つ。整数の id を持つ。訳語・性・例文は意味に結び付く |
| 代表の意味 | 語の中で、検索結果のカードやクイズに出す意味。語ファイルの `rep` が代表の意味の id を指す |
| 意味の候補（draft sense） | 旧データの説明文の2つ目以降の部分。まだ意味として認めていない文字列。id を持たない |
| 呼び名 | 意味を全体の中で一意に指す名前 `{slug}#{id}`。例 `bank#2` |
| slug | 語ファイルの名前（拡張子を除く）。英語の見出し語から機械的に決まる |
| 性のある8言語 | fr, de, es, it, pt, ru, ar, hi |
| 見出し訳の2言語 | ja, zh。性を持たない |

## 2. ファイルの置き場所と slug

- 語ファイルは `data/words/{slug の先頭1文字}/{slug}.json` に置く。例 `data/words/b/bank.json`、`data/words/e/e-mail.json`。
- 1つの語に1つのファイル。1つのファイルに1つの語。
- slug は、語ファイルの `en`（英語の見出し語。小文字の ASCII）の半角空白を `_` に置き換えた文字列。例 `en` が `ice cream` なら slug は `ice_cream`。今のデータに空白を含む見出し語は無い。
- slug に使える文字は `a-z`・`0-9`・`_`・`-` だけ。正規表現 `^[a-z0-9]+(?:[-_][a-z0-9]+)*$` に合うこと（先頭と末尾に `-`・`_` を置かない。`-`・`_` を2つ続けない）。
- slug は Windows の予約名（`con`・`prn`・`aux`・`nul`・`com0`〜`com9`・`lpt0`〜`lpt9`）にしない。Windows では `con.json` のように拡張子を付けても作れないため。
- slug は全部小文字なので、大文字小文字を区別しないファイルシステム（Windows・macOS の標準）でも2つのファイルがぶつからない。大文字・アクセント付きの文字・アポストロフィを含む本当の綴り（Turkey、China、façade、jack-o'-lantern など）は意味ごとの `form` に持つ（3.2）。
- ディレクトリ名は slug の先頭1文字（`a`〜`z` または `0`〜`9`）。一番多いのは `s` の 529語で、GitHub の画面が1ディレクトリに一覧を出せる 1,000件に収まる。

## 3. 語ファイルの形

形の定義は `data/schema/word.schema.json`（JSON Schema draft 2020-12）1つ。
JSON Schema で書けない規則は 5章にあり、`scripts/validate.py`（PR 2 で `validate_words.py` として足し、PR 3 で名前を変えた。5章の冒頭）が検査する。
TS の型 `src/types/word.ts` は、この schema から `scripts/gen-types.ts`（npm の依存なし。PR 4）で機械的に作る（型を手で書いて schema とずれないようにする）。
schema を変えたら `npm run gen-types` で型を作り直し、同じ PR に入れる。CI は `node scripts/gen-types.ts --check` で、schema から作った型がコミットした `src/types/word.ts` と同じかを確かめる（違えば終了コード 1）。
型は schema より緩い。`pattern`・`minLength`・`minItems`・`minimum`・`uniqueItems`・`not` と `if`/`else` の制約は型に出さない（検査は `validate.py`）。たとえば `trMFN` の `gender` は、`plural_only: true` のときだけ省けるが、型では省ける欄（`gender?:`）にする。
生成器が知らないキーワードが schema に出たら、型を書かずに止まる（終了コード 2）。型に出すかどうかを人が決めて、生成器の一覧に足す（10章の 45.）。

### 3.1 語の階層

キーはこの順序で全部書く（`draft_senses` と `retired` は空の配列でも省かない）。ほかのキーは置けない。

| キー | 型 | 必須 | 意味 |
|---|---|---|---|
| `en` | 文字列 | 必須 | 英語の見出し語。小文字の ASCII だけ。正規表現 `^[a-z0-9]+(?:[ -][a-z0-9]+)*$`（単語の間は半角空白1つかハイフン1つ）。アクセントやアポストロフィを含む語は、それを外した綴りにする（façade → `facade`、o'clock → `oclock`、jack-o'-lantern → `jack-o-lantern`）。本当の綴りは `form` に持つ。slug はここから決まる（2章） |
| `rep` | 整数（1以上） | 必須 | 代表の意味の id。`senses` のどれかの `id` と同じ値 |
| `next_id` | 整数（2以上） | 必須 | 次に新しい意味へ振る id。`senses` と `retired` のどの id よりも大きい |
| `senses` | 配列（1個以上） | 必須 | 認めた意味（3.2）。`id` の昇順に並べる |
| `draft_senses` | 文字列の配列 | 必須 | 意味の候補（3.6）。同じ文字列を2回入れない |
| `retired` | 配列 | 必須 | 消した意味の記録（3.7）。`id` の昇順に並べる |

語の見出しとして画面に出す表記は「代表の意味の `form`、`form` が無ければ `en`」。

### 3.2 意味（`senses[]` の1個）

| キー | 型 | 必須 | 意味 |
|---|---|---|---|
| `id` | 整数（1以上） | 必須 | 意味の番号。振り直さない・使い回さない（3.7） |
| `form` | 文字列 | 任意 | この意味の英語の本当の綴りが `en` と違うときの表記。例 Turkey の国の意味に `"form": "Turkey"`、facade に `"form": "façade"`。大文字・アクセント付きの文字・アポストロフィのどれかを1つ以上含む（下の「`form` の規則」）。`en` と同じ文字列は書かない |
| `gloss_en` | 文字列 | 必須 | 英語の説明文（定義）。1行 |
| `example_en` | 文字列 | 任意 | 英語の例文。1行。見出し語（`en` か `form`）を含むことが望ましい（含まないと警告 W02） |
| `tr` | オブジェクト | 必須 | 言語ごとの訳（3.3）。訳が1つも無い意味では空のオブジェクト `{}` |

`form` の規則:

- 使える文字は、ASCII の英数字、ラテン文字のアクセント付きの文字（U+00C0〜U+024F。ただし `×` U+00D7 と `÷` U+00F7 を除く）、アポストロフィ（`'` U+0027 と `’` U+2019）、単語の間の半角空白1つかハイフン1つ。文字列は NFC なので、アクセントは合成済みの文字で書く。
- アポストロフィは、単語の中（文字と文字の間）か単語の末尾に1つずつ置く（`o'clock`、`jack-o'-lantern`、`will-o'-the-wisp`、`rock'n'roll`）。2つ続けて置けない（`o''clock` は不可）。単語の先頭にも置けない。このため `rock 'n' roll` は書けない。単語の先頭のアポストロフィは引用符の始まり（`‘` や `'`）と見分けられず、それが要る英語の名詞はまれなので、許さない。こうした語は `form` を持たせず、`en`（例 `rock and roll`）だけで書く。
- 大文字・アクセント付きの文字・アポストロフィのどれかを1つ以上含む（含まなければ `en` と同じになるので書かない）。ここまでは schema の正規表現で検査する。単語1つの形は `[L]+(?:['’][L]+)*['’]?`（L は上の使える文字）、`form` 全体は「単語」を半角空白かハイフンでつないだもの。
- 次の手順で変えた文字列が slug と同じ（E11）。
  1. NFD に分解する（互換分解 NFKD は使わない）。
  2. 小文字にする（Python の `str.lower()`）。
  3. `æ` → `ae`、`œ` → `oe`、`ß` → `ss`、`’`（U+2019）→ `'` に置き換える。
  4. U+0300〜U+036F のアクセント記号を消す。
  5. アポストロフィ `'` を消し、半角空白を `_` に置き換える。

  例: `Turkey` → `turkey`、`façade` → `facade`、`Résumé` → `resume`、`Encyclopædia` → `encyclopaedia`、`o'clock` → `oclock`、`jack-o’-lantern` → `jack-o-lantern`。参照実装は `scripts/wordlib.py` の `form_key()`。
- このため E11 を通る文字は、ASCII の英数字、NFD で「ASCII の英字とアクセント記号」に分かれる文字（`é`・`ç`・`ñ`・`ü`・`å`・`ō` など）、`æ`・`œ`・`ß`（大文字の `Æ`・`Œ` を含む）だけ。
  - `ø`・`ł`・`đ`・`ħ`・`þ`・`ð`・`ı`（点の無い i）は、NFD で分かれず ASCII にならないので、schema は通しても E11 で必ず落ちる。これらを ASCII でどう綴るかは言語ごとに違い（`ø` は `o` とも `oe` とも書く）、1つに決められないため。英語ではふつう ASCII の綴り（smorgasbord）で書くので、こうした語は `form` を持たない。
  - `ſ`（長い s）・`ǅ`・`ĳ`・`ŉ` のような互換文字も落ちる。NFKD なら ASCII に分かれるが、NFD では分かれない。`ſoup` を soup の `form` にするような、見た目だけ違う書き方を止めるため。E11 に 8.2 の検索用の正規化（NFKD）を使わないのはこのため。
  - E11 を通る `form` に 8.2 の正規化をかけると、アポストロフィを除いて `en` と同じになる（検索で `en` と同じに当たる）。`check_schema_examples.py` が U+00C0〜U+024F の全部の文字で確かめる。
- 検査は `form` と `en` のつながりだけを見る。アポストロフィが本当の綴りの位置にあるか（`b'a'n'k` を bank の `form` にしても schema と E11 は通る）は機械では決められないので、#10 の確認で人が見る。

画面で意味の見出しに出す文字列: UI 言語が ja なら `tr.ja.word`、zh なら `tr.zh.word`。見出し訳が無いときと、UI 言語がほかの言語のときは `gloss_en`（設計第2版 6章）。

### 3.3 訳（`senses[].tr`）

- `tr` のキーは言語コード。置けるのは `fr`・`de`・`es`・`it`・`pt`・`ru`・`ar`・`hi`・`ja`・`zh` の10個だけ。順序もこのとおり。
- キーが無い言語は「この意味の訳は未収録」。空の訳（`"word": ""`）は書かない。
- どの言語でも `word` と `status` は必須。言い換えると、訳語（ja・zh では見出し訳）が決まった時点で初めて `tr.{lang}` を作る。`gloss` や `example` だけの訳は作らない。

性のある8言語（fr, de, es, it, pt, ru, ar, hi）の訳のキー（この順序）:

| キー | 型 | 必須 | 意味 |
|---|---|---|---|
| `word` | 文字列 | 必須 | 訳語。1行。複数語でもよい（例 hi `अंतिम संस्कार`、ar `ديك رومي`） |
| `gender` | `m`・`f`・`n`・`mf` | 必須（例外あり） | 文法上の性。使える値は言語で違う（3.4） |
| `plural_only` | `true` | 任意 | 複数形だけの名詞（plurale tantum）。`false` は書かない。複数形だけでない名詞ではキーごと省く |
| `gloss` | 文字列 | 任意 | 訳の言語で書いた説明文（`gloss_en` の訳） |
| `example` | 文字列 | 任意 | 訳の言語で書いた例文（`example_en` の訳） |
| `status` | `legacy`・`filled`・`reviewed` | 必須 | 訳語と性の確からしさ（3.5） |

見出し訳の2言語（ja, zh）の訳のキー（この順序）:

| キー | 型 | 必須 | 意味 |
|---|---|---|---|
| `word` | 文字列 | 必須 | 短い見出し訳。例 bank の意味1に `銀行`、意味「川の岸」に `岸` |
| `gloss` | 文字列 | 任意 | 訳の言語（日本語・中国語）で書いた説明文 |
| `example` | 文字列 | 任意 | 訳の言語（日本語・中国語）で書いた例文 |
| `status` | `filled`・`reviewed` | 必須 | 見出し訳の確からしさ。ja・zh には旧データから移す訳が無いので `legacy` は使わない |

ja・zh の訳に `gender` と `plural_only` は置けない。

### 3.4 性の値

| 言語 | 使える `gender` の値 |
|---|---|
| fr, es, it, pt, ar, hi | `m`（男性）・`f`（女性）・`mf`（通性） |
| de, ru | `m`（男性）・`f`（女性）・`n`（中性）・`mf`（通性） |

- `mf`（通性）: 指す人によって性が変わる名詞。例 es `el artista` / `la artista`、fr `un artiste` / `une artiste`、it `il collega` / `la collega`。クイズの問題からは外す（PR 5 から。8.3）。カードと語ページには出す（PR 6 から。10章の 92.）。de の `Künstler`（女性は別の語 `Künstlerin`）のように男性形と女性形で語が変わるものは `mf` にしない。
- 複数形だけの名詞（`plural_only: true`）:
  - de と ru の複数形だけの名詞は文法上の性を持たない（例 de `Kosten`・`Leute`・`Daten`、ru `похороны`・`ворота`・`выборы`）。de と ru では `plural_only: true` のときだけ `gender` を省ける（省くのが普通。両方書くと警告 W05）。
  - fr, es, it, pt, ar, hi の複数形だけの名詞は性を持つ（例 fr `les funérailles` f、`les ciseaux` m、es `las tijeras` f）。これらの言語では `plural_only: true` でも `gender` は必須。
- クイズの選択肢は、この表の言語の値から `mf` を除いたもの（fr, es, it, pt, ar, hi は `m`・`f`、de, ru は `m`・`f`・`n`）を、いつも `m`・`f`・`n` の順に出す（PR 6 から。`index-table.ts` の `QUIZ_GENDERS`。10章の 103.）。複数形だけの名詞も問題にしない。
- 旧 CSV の `pl`（de・ru の「複数形だけ」）は `gender` の値でなくなり、`plural_only: true` に移る（7章）。
- 同じ綴りで意味によって性が違う訳語（同形異性語）は普通にある。例 fr `livre`（本 m / ポンド f）、`somme`（合計 f / うたた寝 m）、de `Kiefer`（あご m / 松 f）、es `cometa`（彗星 m / 凧 f）。意味を単位にするのは、こうした語を正しく持つため。検査は「同じ言語の同じ訳語で性が違う組」を警告（W01）に出すが、エラーにはしない。

### 3.5 status（訳の確からしさ）

`status` は「この訳語と性（ja・zh では見出し訳）が、この意味のものか」についての印。`gloss` と `example` の確からしさは表さない（必要になったら欄ごとに分ける）。

| 値 | 意味 | 付ける場面 |
|---|---|---|
| `legacy` | 旧データから移しただけ。どの意味の訳かを確かめていない | 移行（7章）が付ける。性のある8言語だけ |
| `filled` | 意味の id を見て記入した | #10 のタスクで書いたとき（word_gender・label の新しい訳、verify の `ok`・`fix`。11章。verify の `ok` は PR 8 の推奨で、PR 9 の前に kako-jun に再確認する） |
| `reviewed` | 人が確認した | 人が確かめたときだけ（エージェントの verify では付けない） |

移行で作る訳は、意味が1つしかない語の訳も含めて全部 `legacy`（意味が1つでも訳と意味が食い違う例がある。Polish は説明が磨き剤なのに訳はポーランド語）。

#10 の verify タスク（11章）でエージェントが「正しい」（`ok`）と答えた訳も、直した訳（`fix`）も `filled` にする（PR 8 の推奨。PR 9 で語ファイルに書く前に kako-jun に再確認する）。エージェントの確認は人の確認ではないので `reviewed` にしない（`reviewed` を付けると、あとで人が確かめた訳と見分けられなくなる）。`reviewed` は人が語ファイルを確かめたときに手で付ける。`gloss`・`example` を書いても `status` は変えない（`status` は訳語と性の印）。

### 3.6 意味の候補（`draft_senses`）

- 旧データの `meaning_en` を `; ` で割った2つ目以降の部分（7章）。まだ意味として認めていない英語の文字列。id を持たない。
- 中身は、本物の別の意味（bank の the land alongside a river）、言い換え（boredom の tedium）、動詞（to …）が混ざっている。
- #10 の `senses` タスクで、1つずつ「意味に昇格させる」か「捨てる」かを決める。昇格させるときは `next_id` の値を新しい意味の `id` にし、`next_id` を1増やし、昇格させた文字列を `draft_senses` から消す。捨てるときは `draft_senses` から消すだけ（id を持たないので `retired` には入れない）。
- 昇格させた意味の `gloss_en` は、エージェントが書けばそれを使い、書かなければ候補の文字列の先頭を大文字にしたものにする（今の `gloss_en` は全部大文字で始まり、候補は 2,166個のうち 2,157個が小文字で始まるため）。どちらも大文字で始まり、見出し語を含まず（W03 を増やさない）、今ある意味の `gloss_en` と同じでないこと（11.4）。新しい意味の `tr` は空で、訳はあとの word_gender・label で埋める（`legacy` の訳は意味1に残す）。`rep` は変えない。1つの語で2つ以上を昇格させるときは、`draft_senses` の順に id を振る。
- 画面には「意味の候補（未整理）」として小さく出す（設計第2版 6章）。

### 3.7 id・`next_id`・`retired`

- `id` は語の中で一意。1から振る。一度振った id は、id を振った意味を消しても別の意味に振り直さない・使い回さない。呼び名 `bank#2` や URL `/word/bank#s2` の指す先が変わらないようにするため。
- 新しい意味を足すときは `id` に `next_id` の値を使い、`next_id` を1増やす。`next_id` は減らさない。
- 意味を消すとき（別の意味にまとめるとき・捨てるとき）は `senses` から外し、`retired` に記録を足す。
  - `{"id": 3, "merged_into": 2}`: 意味3を意味2にまとめた。`bank#3` を指す参照や `/word/bank#s3` は意味2へ案内する。
  - `{"id": 3}`: 意味3をまとめ先なしで捨てた（例 範囲外の俗語の意味）。参照は語ページの先頭へ案内する。
- `retired` のキーの順序は `id`・`merged_into`。
- `merged_into` は今ある意味（`senses` の id）を指す。まとめ先の意味をあとで消すときは、消す意味の id を `merged_into` に持つ `retired` の記録も、新しいまとめ先に書き換える（記録が消えた意味を指したままにしない）。
- `retired` の記録は消さない。`retired` に入った id を `senses` に戻さない（同じ意味を戻したいときも新しい id を振る）。
- 代表を別の意味に変えるときは `rep` の値を書き換えるだけ（1行の差分）。代表の意味を消すときは、先に `rep` を残る意味に移す。

### 3.8 呼び名と URL

- 意味の呼び名は `{slug}#{id}`。例 `bank#1`、`turkey#2`。#10 のタスクのキーにも使う。
- #10 のタスクのキー（11.1）: 意味は `{slug}#{id}`（example_en）、訳は `{slug}#{id}:{lang}`（例 `bank#2:fr`。word_gender・label・gloss・example・verify。8言語をまとめた verify でもキーが重ならないように言語を付ける）、意味の候補は `{slug}~{n}`（タスクを作ったときの `draft_senses` の n 番目。1から）。`~{n}` は id でなく、そのタスクの中だけの名前。中身（作ったときの文字列）はタスクのファイルに持ち、`apply.py` は位置でなく文字列で当てる。
- 語ページの URL は `/word/{slug}`。意味の位置は `/word/{slug}#s{id}`（ページ内の位置。意味ごとのページは作らない）。
- 呼び名や URL の id が `retired` にあるときは、`merged_into` があれば `merged_into` の意味、無ければ語ページの先頭を出す。

## 4. 書式（正規形）

語ファイルは次の正規形で保存する。`scripts/fmt.py` が正規形に書き直し、`scripts/fmt.py --check` が正規形でないファイルを止める（PR 2）。人が手で直してもよいが、コミットの前に `fmt.py` を通す。

```bash
uv run python3 scripts/fmt.py            # data/words/ の全部を正規形に書き直す（引数でファイルやディレクトリも指定できる）
uv run python3 scripts/fmt.py --check    # 書き直さず、正規形でないファイルを一覧にする（1つでもあれば終了コード 1）
```

- `fmt.py` は先頭の BOM を外し、`1.0` のように書いた整数を `1` にして書き直す。UTF-8 や JSON として読めないファイルと、同じオブジェクトに同じキーが2回あるファイル、大きすぎて有限の数として読めない数（`1e400` など）があるファイル（E01。直し方が1つに決まらない）は書き直さずに場所を出し、終了コード 1 にする。シンボリックリンク（ファイルもディレクトリも。E04）は、たどらず・読まず・書き直さずに場所を出し、終了コード 1 にする。schema に合わないファイルでも、形が崩れていなければ（`senses` が配列でその要素に `id` がある、など）書き直す。
- `data/words/` が無いときは何もせずに終了コード 0。引数のパスが無いときは終了コード 2。

- 文字コードは UTF-8。先頭に BOM を付けない。ASCII 以外の文字は `\uXXXX` に置き換えずにそのまま書く。
- 文字列（キーと値）は全部 Unicode の NFC（合成済みの形）にする。`fmt.py` は NFC でない文字列を NFC に書き直す（`--check` では止める）。
- 改行は LF。ファイルの末尾に改行を1つだけ置く。
- インデントは半角空白2つ。配列とオブジェクトは、空のときだけ `[]`・`{}` と1行で書き、空でないときは要素を1行に1つずつ書く。`:` の後ろに空白1つ、`,` の後ろは改行。行末に空白を置かない。
- 整数は小数点や指数を付けずに書く（`1` は可、`1.0` は不可）。
- キーの順序:
  - 語の階層: `en`, `rep`, `next_id`, `senses`, `draft_senses`, `retired`
  - 意味: `id`, `form`, `gloss_en`, `example_en`, `tr`
  - `tr` の言語: `fr`, `de`, `es`, `it`, `pt`, `ru`, `ar`, `hi`, `ja`, `zh`
  - 訳: `word`, `gender`, `plural_only`, `gloss`, `example`, `status`
  - `retired` の記録: `id`, `merged_into`
- 配列の順序: `senses` と `retired` は `id` の昇順。`draft_senses` は書かれた順のまま（並べ替えない）。

この正規形は、文字列を全部 NFC にし、キーを上の順序に並べ替えたオブジェクトを Python の `json.dumps(obj, ensure_ascii=False, indent=2) + "\n"` で書いた結果と同じ。Node の `JSON.stringify(obj, null, 2) + "\n"` でも、語ファイルで使う値（制御文字を含まない文字列・整数・`true`）なら同じバイト列になる。参照実装は `scripts/wordlib.py` の `canonicalize()`（NFC に直し、`1.0` のような整数を `1` にしてから書く。有限でない数は JSON に書けないので `Infinity` などと書かずに止める）。`fmt.py --check` と E03 は、どちらもこの関数の結果とファイルのバイト列を比べる。

## 5. 検査の規則

`scripts/validate.py` が、`data/words/` の全ファイルに対して次を検査する。

スクリプトの名前: PR 2 の時点の `scripts/validate.py` は CSV の検査だった。CSV は PR 3 まで正本だったので、PR 2 では CSV の検査に手を付けず、JSON の検査を別の名前 `scripts/validate_words.py` で足した（PR 2〜PR 3 の間は両方を動かした）。PR 3 で CSV を消したとき、CSV の検査を消し、`validate_words.py` を `validate.py` に名前を変え、CLAUDE.md の手順も書き換えた。この文書のうち PR 2 のことを書いた箇所に残る `validate_words.py` は、今の `validate.py` のこと。
エラー（E・D）が1つでもあれば終了コード 1。警告（W）は一覧を出すだけで終了コードは 0（`--strict` を付けると警告でも 1）。
番号は PR 2 のテストとメッセージで使う。

```bash
uv run --with jsonschema==4.26.0 python3 scripts/validate.py                          # data/words/ の全部
uv run --with jsonschema==4.26.0 python3 scripts/validate.py data/schema/examples/*.json   # ファイルやディレクトリを指定
uv run --with jsonschema==4.26.0 python3 scripts/validate.py --base origin/main       # D01〜D04 も（5.3）
uv run --with jsonschema==4.26.0 python3 scripts/validate.py --strict                 # 警告でも失敗にする
```

CI（`.github/workflows/data.yml`）は Python 3.13 と jsonschema 4.26.0 に固定して動かす。NFC（E03・E12）と W04 は Python の `unicodedata` の版で、`data/schema/examples/invalid/expected.tsv` は jsonschema のエラーの出し方で、結果が変わりうるため。手元でも同じ版を使う。リポジトリの根の `.python-version`（`3.13`）で、手元の `uv run` も Python 3.13 で動く（CI では setup-uv が渡す `UV_PYTHON` が優先される）。

- 出力は1行に1つの問題で、`パス: 規則の番号: 説明`（日本語）。最後に、検査した語ファイルの数と、エラー・警告の規則ごとの数を出す。W01 のように全ファイルを横断する問題は、関わるファイルのうち名前が一番前のもののパスで出す。同じファイルに同じ行（規則の番号と説明が同じもの）は1回だけ出す。
- 引数のディレクトリは語ファイルの根（`data/words/` と同じ並び）として下を全部読み、E04 の並びも確かめる。引数のファイルは、`data/words/` の中にあればその並びも確かめ、外にあれば「ファイル名が slug と同じ」ことだけを確かめる（`data/schema/examples/*.json` を検査するため）。E05 と W01 は、その回に読んだ全ファイルの間で確かめる。
- 引数が無く `data/words/` も無いとき（PR 3 の前）は、そのことを出して終了コード 0。`--base` を付けていて base に語ファイルがあったとき（`data/words/` ごと消したとき）は「消えている」と出し、消えたファイルを全部 D04 にする（終了コード 1）。CI は PR で `data/words/` の有無にかかわらずこの検査を動かす。
- 検査そのものができないとき（引数のパスが無い、`--base` の参照や merge-base が見つからない、`--base` で浅い clone）は終了コード 2。
- E01 か E02 があるファイルでは、E04（ファイル名と slug）・E06〜E11・E14 と警告を確かめない（形が崩れていると判定できないため）。E12・E13 は形にかかわらず確かめ、E03 は正規形を作れる形なら確かめる。
- `--root` でリポジトリの根を変えられる（テスト用。既定はスクリプトのあるリポジトリ）。schema はいつもスクリプトのあるリポジトリの `data/schema/word.schema.json` を使う。

### 5.1 ファイルを読む（エラー）

- E01: UTF-8 として読めない、BOM がある、JSON として読めない（JSON に無い `NaN`・`Infinity` を含む。Python の `json` は既定で読んでしまうので止める）、同じオブジェクトに同じキーが2回ある（JSON の読み込みでは後の値が黙って勝つので、読み込み時に止める）。大きすぎて Python の `float` で無限大になる数（`1e400` など）も止める（読んだまま正規形に書くと `Infinity` になり、JSON でなくなるため）。BOM だけは `fmt.py` が外して直せる。
- E02: `data/schema/word.schema.json` に合わない。JSON Schema で検査するのは: キーの有無と余分なキー、型、`en` の正規表現と Windows の予約名、`form` の正規表現（3.2 の「`form` の規則」の1つ目と2つ目）、文字列が空でない・前後に空白が無い・制御文字（改行・タブを含む）と U+2028・U+2029 を含まない・目に見えない文字（U+200B・U+2060・U+FEFF）と文字の向きを変える制御文字（U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069）と対になっていないサロゲートを含まない（U+200C・U+200D は hi などで正しく使うので許す）、`tr` の言語キー、言語ごとの `gender` の許可値、de・ru で `plural_only: true` のときだけ `gender` を省ける、ja・zh に `gender` が無い・`legacy` を使わない、`plural_only` は `true` だけ、`draft_senses` の重複、整数の下限。
- E03: 正規形（4章）でない。`fmt.py --check` と同じ判定。

### 5.2 JSON Schema で書けない規則（エラー）

- E04: ファイルの場所が `data/words/{slug[0]}/{slug}.json` でない。slug は `en` の半角空白を `_` に置き換えたもの。`data/words/` の下に、この形でないファイルやディレクトリ（`.json` 以外のファイルを含む）を置かない。git が無視するファイル（macOS の `.DS_Store` など）も、作業ツリーにあれば手元の検査では E04 になる（CI には来ない）。シンボリックリンク（`data/words/` そのものやその上の `data/`、その下のディレクトリやファイル、引数に渡したリンク）も E04 にし、リンクの先はたどらず読まない（ディレクトリへのリンクの中身が黙って検査から漏れることと、リポジトリの外のファイルを読んでメッセージに出すことを防ぐため）。`data/` や `data/words/` そのものがリンクのときは、`--base` の有無にかかわらずそのリンクを E04 にし、リンクを通る引数も読まない（リポジトリの根をリンクを通る別の名前で渡したときも、実際のパスで比べて読まない）。
- E05: ファイル名を小文字にしたときに重なる2つのファイルがある（slug は小文字なので E04 を通れば起きないが、大文字のファイル名が紛れたときのために別に検査する）。
- E06: `senses` の中で `id` が重複している。
- E07: `senses` または `retired` の `id` が `next_id` 以上。
- E08: `rep` の値を `id` に持つ意味が `senses` に無い。
- E09: `retired` の中で `id` が重複している。または `retired` の `id` が `senses` にもある。
- E10: `retired` の `merged_into` が `senses` の `id` に無い（消えた意味や存在しない番号を指している）。`merged_into` が自分の `id` と同じ場合も含む（この場合は E09 か「`senses` に無い」が先に当たるので、今は単独では出ない。二重の守り）。
- E11: `form` を 3.2 の手順（NFD に分解・小文字・`æ`・`œ`・`ß`・`’` の置き換え・アクセント記号とアポストロフィを消す・半角空白を `_` に）で変えた文字列が slug と違う。または `form` が `en` と同じ（schema の `form` の正規表現が `en` と同じ綴りを通さないので、今は単独では出ない。二重の守り）。
- E12: 文字列（キーと値）が NFC でない（キーは schema が決まった ASCII のキーしか通さないので、キーの E12 は二重の守り）。
- E13: 整数の欄が小数点や指数付きで書かれている（JSON Schema の `integer` は `1.0` を通すため）。Python では読み込んだ値の型が `int`（`bool` ではない）であること。
- E14: `senses` または `retired` が `id` の昇順でない（E03 と重なるが、メッセージを分かりやすくするため別に出す）。

### 5.3 変更前と比べる規則（エラー、CI だけ）

PR の検査（GitHub Actions、PR 2 で入れる）では、PR の基準のブランチと PR の先頭（head）の共通の祖先（merge-base）の語ファイルと、head の語ファイルを比べる。以下の「base」はこの merge-base のこと。

- CI: `actions/checkout` に `ref: ${{ github.event.pull_request.head.sha }}` と `fetch-depth: 0` を指定し、PR の先頭のコミットそのものを取り出す（既定のままだと、取り出されるのは GitHub が作る試しのマージコミット `refs/pull/N/merge` で、PR の先頭ではない）。head はこのコミットの `data/words/`。`git merge-base origin/<基準のブランチ> HEAD` で base を求める（GitHub Actions では `<基準のブランチ>` は `github.base_ref`）。
- 手元: `validate.py --base <git の参照>` は、`git merge-base <git の参照> HEAD` で base を求め、作業ツリーの `data/words/`（コミットしていない変更を含む）を head として同じ検査をする。
- base の語ファイルは `git ls-tree` と `git cat-file --batch` でまとめて読む（`git show` を1ファイルずつ呼ぶと 4,592回になるため。読む中身は同じ）。比べるのは同じパスのファイルどうし。base で読めないファイルは比べない。
- `--base` の参照が無いとき、merge-base が見つからないときは、そう出して終了コード 2 にする（D の検査を黙って飛ばさない）。浅い clone（`git rev-parse --is-shallow-repository` が `true`）では、merge-base が見つかっても終了コード 2 にし、`fetch-depth: 0` を指定するよう出す。切られた履歴の上では、見つかった merge-base が本当の共通の祖先と違うことがあるため。
- head のファイルが読めず base と比べられないとき（E01、またはシンボリックリンクで E04）は D01〜D03 を確かめない。引数でファイルを絞ったときなど、通常の検査がそのファイルに E01・E04 を出していなければ、「比べられない」としてその番号で出す（黙って飛ばさない）。base の側のシンボリックリンク（git のモード 120000）は語ファイルとみなさない。
- 基準のブランチの先頭とそのまま比べないのは、ブランチを切ったあとに基準のブランチに足された語ファイルを「head で消えた」と間違えて D04 にしないため（merge-base には、そのファイルはまだ無い）。

- D01: base の語ファイルにあった id（`senses` と `retired` の id）が、head の同じファイルの `senses` にも `retired` にも無い（id が黙って消えた）。
- D02: base の `retired` にあった id が head の `retired` に無い（`retired` の記録を消した、または `senses` に戻した）。`retired` の記録ごと id を消したときは D01 と D02 の両方が出る。
- D03: head の `next_id` が base の `next_id` より小さい。
- D04: base にあった語ファイル（`data/words/` の下の `.json`）が head で消えた、または名前が変わった。語ごと消す・slug を変える手順はまだ決めていない（10章）ので、今はエラーにする。

### 5.4 警告

- W01: 同じ言語で、同じ訳語（`word` の完全一致）に違う性が付いている組（全ファイルの全意味を横断）。同形異性語（3.4）のように正しい組もあるので警告にとどめる。de・ru で `gender` が無く `plural_only: true` の訳は、性を `pl` とみなして比べる（de の Kosten は cost が複数形だけ、expense が `f` で、`f` はおそらく誤り。こうした組を一覧から落とさないため）。旧 CSV での実測と移行後の期待値（同じ）: fr 8組、es 6、it 5、pt 3、ar 4、hi 20、de 4（Band・Erlass・Kiefer・Kosten）、ru 0。
- W02: `example_en` が見出し語を含まない。判定: `en` と、同じ意味の `form`（あれば）のそれぞれの `’`（U+2019）を `'` に置き換えたものを `h`、`example_en` の `’` を `'` に置き換えたものを `t` として、`re.search(rf"\b{re.escape(h)}(?:s|es|'s|s')?(?!\w)", t, re.IGNORECASE)`（Python）がどれにも当たらなければ警告。`’` をそろえるのは、`form` が `o’clock` で例文が `o'clock` のとき（逆も）に要らない警告を出さないため。単語の境界で囲むので、複数形 boxes・所有格 bank's は通り、mice（mouse）や chemistry（chemist）は警告になる。後ろの境界を `\b` でなく `(?!\w)` にするのは、`form` がアポストロフィで終わるときのため。`'` の後ろの `\b` は「次が単語の文字」のときにしか当たらないので、`\b` では、文の中で後ろに空白や句読点が続く `form` を見つけられない。ただしこの違いが結果に出るのは、`form` が単語の中にもアポストロフィを持ち、`en` が例文に当たらないときだけ。例: `en` が `rocknrollin`、`form` が `rock'n'rollin'` で、例文 `They were rock'n'rollin' all night.` は、`en` では当たらず、`form` も `\b` では当たらない（`(?!\w)` なら当たる）。`goin'`（`en` は `goin`）のように末尾だけにアポストロフィがある `form` では、`en` の `goin` が `goin'` の中で当たるので、どちらでも同じ。`h` が単語の文字で終わるとき（`en` はいつもそう）は、`\b` と `(?!\w)` の結果は同じ。
- W03: `gloss_en` が見出し語を含む（循環定義の疑い）。判定: W02 と同じく `’` を `'` に置き換えた `h` と、`gloss_en` の `’` を `'` に置き換えた `t` で、`re.search(rf"\b{re.escape(h)}(?!\w)", t, re.IGNORECASE)`（Python）がどれかに当たれば警告（後ろの境界は W02 と同じ理由で `(?!\w)`）。
- W04: 訳語の文字の種類が言語に合わない。許す文字: fr・de・es・it・pt はラテン文字（アクセント付きを含む）、ru はキリル文字、ar はアラビア文字、hi はデーヴァナーガリー（ZWJ・ZWNJ を含む）、ja は漢字・ひらがな・カタカナ・長音符「ー」（U+30FC）・繰り返し記号「々」（U+3005）・「ヶ」（U+30F6）、zh は漢字。どの言語でも半角空白・ハイフン・アポストロフィ（`'` と `’`）は許す。中黒は ja・zh だけで許し、`・`（U+30FB）と `·`（U+00B7）の両方を許す。旧データの実情を PR 2 で測ってから、#10 の `apply.py` ではエラーにする。
  - 判定（`validate.py` の `char_ok()`）: ラテン文字は Unicode の名前が `LATIN ` で始まる文字（`L` の類。`ß`・`œ` を含む）と、合成済みの形が無いときのアクセント記号 U+0300〜U+036F。キリル文字・アラビア文字・デーヴァナーガリーは、名前が `CYRILLIC `・`ARABIC `・`DEVANAGARI ` で始まる文字（`L` と `M` の類。アラビア文字の母音記号とタトウィール、デーヴァナーガリーの母音記号とヴィラーマを含み、句読点・数字は含まない）。漢字は名前が `CJK UNIFIED IDEOGRAPH`・`CJK COMPATIBILITY IDEOGRAPH` で始まる文字。ひらがなは U+3041〜U+3096、カタカナは U+30A1〜U+30FA。数字はどの言語でも許さない。
  - PR 2 で測った結果: 旧 CSV を 7.2 の手順で語ファイルにして検査すると、W04 は1件だけ（bulgogi の ru の訳語がラテン文字の `bulgogi`）。
- W05: de・ru の訳で `plural_only: true` と `gender` の両方がある。
- W06: `draft_senses` の文字列が、同じ語のどれかの意味の `gloss_en` と同じ。
- W07: `form` を持つ意味に `status: legacy` の訳がある。移行直後は大文字の64語が全部当たる。Turkey（鳥と国）、China（国と磁器）、Polish（説明は磨き剤なのに訳はポーランド語）のように意味が混ざった語を、#10 の確認タスクで先に直すための一覧。

## 6. 例

例のファイルは `data/schema/examples/` にある。全部 `word.schema.json` に合い、4章の正規形で書いてある。
`uv run --with jsonschema==4.26.0 python3 scripts/check_schema_examples.py` で次を確かめられる。

- 正しい例が schema に合い、正規形で、E04（ファイル名と slug）・E06〜E13 も満たす。正しい例を書き換えた形（`en` に半角空白、de の `plural_only` と `gender` の両方、`form` のアポストロフィ（`rock'n'roll`・`will-o'-the-wisp`、検査では止めない `b'a'n'k` も）と `æ`、hi の ZWJ・ZWNJ など。スクリプトの `VALID_VARIANTS`）も同じ。
- schema は通るが E11 などで落ちるはずの書き換え（`form` の `ſoup`・`ǅungla`・`smørgåsbord`・`Diyarbakır` など。スクリプトの `SEMANTIC_INVALID`）が、schema を通ったうえで期待のエラーになる。E11 を通る文字（U+00C0〜U+024F）が 8.2 の正規化でも同じ文字列になる。
- `data/schema/examples/invalid/` の正しくない例が schema に合わず、出るエラーの場所・キーワード・schema の中の場所が `invalid/expected.tsv` と完全に同じ（意図しない理由で落ちたら失敗）。
- NFD に崩した例が正規形と判定されない（`canonicalize()` が NFC に直す）。
- この章の JSON が例のファイルと1文字も違わない。8.2 の参照実装がスクリプトの `normalize()` と同じで、8.2 の例の表がそのとおりに正規化される。

正しい例のうち、bank・america・people の3つは移行（7章）が旧 CSV から作ったファイルとまったく同じ中身（PR 3 の移行のテスト `scripts/tests/test_migrate_from_csv.py` の期待値に使っている）。
funeral・turkey・china・artist の4つは、移行のあとで #10 の作業や人の確認が進んだ状態の想像例（中身の一部は旧 CSV と違う）。facade は旧 CSV に無い語で、移行のあとに #10 で足したときの形を示す想像例（移したデータではない）。

### 6.1 bank（移行の結果。意味の候補がある普通の語）

`meaning_en` が `A financial establishment that uses money deposited by customers for investment; the land alongside a river` なので、左端が意味1になり、残りは意味の候補になる。8言語の訳は全部意味1に `legacy` で付く。

```json
{
  "en": "bank",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "gloss_en": "A financial establishment that uses money deposited by customers for investment",
      "example_en": "The local bank offers competitive interest rates on savings accounts and home mortgages.",
      "tr": {
        "fr": {
          "word": "banque",
          "gender": "f",
          "status": "legacy"
        },
        "de": {
          "word": "Bank",
          "gender": "f",
          "status": "legacy"
        },
        "es": {
          "word": "banco",
          "gender": "m",
          "status": "legacy"
        },
        "it": {
          "word": "banca",
          "gender": "f",
          "status": "legacy"
        },
        "pt": {
          "word": "banco",
          "gender": "m",
          "status": "legacy"
        },
        "ru": {
          "word": "банк",
          "gender": "m",
          "status": "legacy"
        },
        "ar": {
          "word": "بنك",
          "gender": "m",
          "status": "legacy"
        },
        "hi": {
          "word": "बैंक",
          "gender": "m",
          "status": "legacy"
        }
      }
    }
  ],
  "draft_senses": [
    "the land alongside a river"
  ],
  "retired": []
}
```

### 6.2 america（移行の結果。大文字の見出し語）

旧データの見出し語 `America` は、slug と `en` を小文字の `america` にし、元の表記を意味1の `form` に入れる。

```json
{
  "en": "america",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "form": "America",
      "gloss_en": "A landmass comprising North and South continents",
      "example_en": "America encompasses diverse landscapes ranging from arctic tundra to tropical beaches across vast distances.",
      "tr": {
        "fr": {
          "word": "Amérique",
          "gender": "f",
          "status": "legacy"
        },
        "de": {
          "word": "Amerika",
          "gender": "n",
          "status": "legacy"
        },
        "es": {
          "word": "América",
          "gender": "f",
          "status": "legacy"
        },
        "it": {
          "word": "America",
          "gender": "f",
          "status": "legacy"
        },
        "pt": {
          "word": "América",
          "gender": "f",
          "status": "legacy"
        },
        "ru": {
          "word": "Америка",
          "gender": "f",
          "status": "legacy"
        },
        "ar": {
          "word": "أمريكا",
          "gender": "f",
          "status": "legacy"
        },
        "hi": {
          "word": "अमेरिका",
          "gender": "m",
          "status": "legacy"
        }
      }
    }
  ],
  "draft_senses": [
    "commonly used to refer to the United States"
  ],
  "retired": []
}
```

### 6.3 people（移行の結果。de の複数形だけの名詞）

旧 CSV で de の性が `pl` だった `Leute` は、`plural_only: true` になり、`gender` を持たない。ru の `люди` は旧データのとおり `m` のまま。

```json
{
  "en": "people",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "gloss_en": "Human beings in general or considered collectively as a group or community",
      "example_en": "The local people welcomed visiting tourists warmly to their small coastal community yesterday.",
      "tr": {
        "fr": {
          "word": "peuple",
          "gender": "m",
          "status": "legacy"
        },
        "de": {
          "word": "Leute",
          "plural_only": true,
          "status": "legacy"
        },
        "es": {
          "word": "gente",
          "gender": "f",
          "status": "legacy"
        },
        "it": {
          "word": "gente",
          "gender": "f",
          "status": "legacy"
        },
        "pt": {
          "word": "povo",
          "gender": "m",
          "status": "legacy"
        },
        "ru": {
          "word": "люди",
          "gender": "m",
          "status": "legacy"
        },
        "ar": {
          "word": "ناس",
          "gender": "m",
          "status": "legacy"
        },
        "hi": {
          "word": "लोग",
          "gender": "m",
          "status": "legacy"
        }
      }
    }
  ],
  "draft_senses": [],
  "retired": []
}
```

### 6.4 funeral（確認が進んだ状態。ru と fr の複数形だけの名詞）

移行の直後は fr が `{"word": "funérailles", "gender": "f", "status": "legacy"}` だったものを、人が確認して `plural_only: true` を足し `reviewed` にした想像例。fr の複数形だけの名詞は性を持つので `gender` は残る。ru の `похороны` は旧 CSV の `pl` から移ったもので、`gender` を持たない。

```json
{
  "en": "funeral",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "gloss_en": "A ceremony or service held shortly after a person's death, usually including the person's burial or cremation",
      "example_en": "The solemn funeral service honored the beloved community leader's life and lasting contributions.",
      "tr": {
        "fr": {
          "word": "funérailles",
          "gender": "f",
          "plural_only": true,
          "status": "reviewed"
        },
        "de": {
          "word": "Beerdigung",
          "gender": "f",
          "status": "legacy"
        },
        "es": {
          "word": "funeral",
          "gender": "m",
          "status": "legacy"
        },
        "it": {
          "word": "funerale",
          "gender": "m",
          "status": "legacy"
        },
        "pt": {
          "word": "funeral",
          "gender": "m",
          "status": "legacy"
        },
        "ru": {
          "word": "похороны",
          "plural_only": true,
          "status": "legacy"
        },
        "ar": {
          "word": "جنازة",
          "gender": "f",
          "status": "legacy"
        },
        "hi": {
          "word": "अंतिम संस्कार",
          "gender": "m",
          "status": "legacy"
        }
      }
    }
  ],
  "draft_senses": [],
  "retired": []
}
```

### 6.5 turkey（意味を分けた状態。意味ごとの form と、まとめ先なしの retired）

移行の直後は意味1つ（`"form": "Turkey"`、`"gloss_en": "Large bird"`、8言語の訳は鳥のもの）で、`meaning_en` が羅列型（7章）なので意味の候補も無い。#10 の確認で次のように直した想像例:

- 意味1（鳥）から `form` を外した（鳥は小文字の turkey）。de の訳を `Truthuhn` n から `Truthahn` m に直して `reviewed` にした。ja・zh の見出し訳を足した。
- 意味2（国）を新しく足し、`"form": "Turkey"` を付けた。訳は意味2を見て書いたので `filled`。fr には例文の訳 `example`、ja には説明文の訳 `gloss` がある。
- 俗語の意味（失敗作）を一度意味3として足したが、範囲外として捨てた。まとめ先が無いので `{"id": 3}` だけを残した。`next_id` は 4。

```json
{
  "en": "turkey",
  "rep": 1,
  "next_id": 4,
  "senses": [
    {
      "id": 1,
      "gloss_en": "Large bird",
      "tr": {
        "fr": {
          "word": "dinde",
          "gender": "f",
          "status": "legacy"
        },
        "de": {
          "word": "Truthahn",
          "gender": "m",
          "status": "reviewed"
        },
        "es": {
          "word": "pavo",
          "gender": "m",
          "status": "legacy"
        },
        "it": {
          "word": "tacchino",
          "gender": "m",
          "status": "legacy"
        },
        "pt": {
          "word": "peru",
          "gender": "m",
          "status": "legacy"
        },
        "ru": {
          "word": "индейка",
          "gender": "f",
          "status": "legacy"
        },
        "ar": {
          "word": "ديك رومي",
          "gender": "m",
          "status": "legacy"
        },
        "hi": {
          "word": "टर्की",
          "gender": "m",
          "status": "legacy"
        },
        "ja": {
          "word": "七面鳥",
          "status": "filled"
        },
        "zh": {
          "word": "火鸡",
          "status": "filled"
        }
      }
    },
    {
      "id": 2,
      "form": "Turkey",
      "gloss_en": "A country in western Asia and southeastern Europe",
      "example_en": "Turkey borders both the Black Sea and the Mediterranean Sea.",
      "tr": {
        "fr": {
          "word": "Turquie",
          "gender": "f",
          "example": "La Turquie borde à la fois la mer Noire et la mer Méditerranée.",
          "status": "filled"
        },
        "de": {
          "word": "Türkei",
          "gender": "f",
          "status": "filled"
        },
        "es": {
          "word": "Turquía",
          "gender": "f",
          "status": "filled"
        },
        "it": {
          "word": "Turchia",
          "gender": "f",
          "status": "filled"
        },
        "pt": {
          "word": "Turquia",
          "gender": "f",
          "status": "filled"
        },
        "ru": {
          "word": "Турция",
          "gender": "f",
          "status": "filled"
        },
        "ja": {
          "word": "トルコ",
          "gloss": "西アジアと南東ヨーロッパにまたがる国",
          "status": "filled"
        },
        "zh": {
          "word": "土耳其",
          "status": "filled"
        }
      }
    }
  ],
  "draft_senses": [],
  "retired": [
    {
      "id": 3
    }
  ]
}
```

### 6.6 china（意味を分けた状態。まとめ先のある retired）

移行の直後は意味1つ（`"form": "China"`、`"gloss_en": "Asian country"`）。旧データの英語例文は見出し語を含まないので移行で捨てた。
意味2（磁器）を足し、続いて別に足した意味3（食器）を意味2にまとめた想像例。`china#3` や `/word/china#s3` は意味2へ案内する。

```json
{
  "en": "china",
  "rep": 1,
  "next_id": 4,
  "senses": [
    {
      "id": 1,
      "form": "China",
      "gloss_en": "Asian country",
      "tr": {
        "fr": {
          "word": "Chine",
          "gender": "f",
          "status": "legacy"
        },
        "de": {
          "word": "China",
          "gender": "n",
          "status": "legacy"
        },
        "es": {
          "word": "China",
          "gender": "f",
          "status": "legacy"
        },
        "it": {
          "word": "Cina",
          "gender": "f",
          "status": "legacy"
        },
        "pt": {
          "word": "China",
          "gender": "f",
          "status": "legacy"
        },
        "ru": {
          "word": "Китай",
          "gender": "m",
          "status": "legacy"
        },
        "ar": {
          "word": "الصين",
          "gender": "f",
          "status": "legacy"
        },
        "hi": {
          "word": "चीन",
          "gender": "m",
          "status": "legacy"
        },
        "ja": {
          "word": "中国",
          "status": "filled"
        },
        "zh": {
          "word": "中国",
          "status": "filled"
        }
      }
    },
    {
      "id": 2,
      "gloss_en": "Fine white ceramic made by firing clay at a high temperature, or dishes made of it",
      "example_en": "She keeps her grandmother's china in a glass cabinet.",
      "tr": {
        "fr": {
          "word": "porcelaine",
          "gender": "f",
          "status": "filled"
        },
        "de": {
          "word": "Porzellan",
          "gender": "n",
          "status": "filled"
        },
        "es": {
          "word": "porcelana",
          "gender": "f",
          "status": "filled"
        },
        "it": {
          "word": "porcellana",
          "gender": "f",
          "status": "filled"
        },
        "ru": {
          "word": "фарфор",
          "gender": "m",
          "status": "filled"
        },
        "ja": {
          "word": "磁器",
          "status": "filled"
        },
        "zh": {
          "word": "瓷器",
          "status": "filled"
        }
      }
    }
  ],
  "draft_senses": [],
  "retired": [
    {
      "id": 3,
      "merged_into": 2
    }
  ]
}
```

### 6.7 artist（確認が進んだ状態。通性 mf）

fr・es・it・pt の訳は指す人で性が変わるので、人が確認して `mf` にした想像例。de の `Künstler` は女性形が別の語なので `m` のまま。旧データの2つ目の部分は意味の候補に残っている。

```json
{
  "en": "artist",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "gloss_en": "A person who produces paintings or drawings as a profession or hobby",
      "example_en": "The talented artist creates breathtaking landscape paintings that capture nature's beauty and power.",
      "tr": {
        "fr": {
          "word": "artiste",
          "gender": "mf",
          "status": "reviewed"
        },
        "de": {
          "word": "Künstler",
          "gender": "m",
          "status": "legacy"
        },
        "es": {
          "word": "artista",
          "gender": "mf",
          "status": "reviewed"
        },
        "it": {
          "word": "artista",
          "gender": "mf",
          "status": "reviewed"
        },
        "pt": {
          "word": "artista",
          "gender": "mf",
          "status": "reviewed"
        },
        "ru": {
          "word": "художник",
          "gender": "m",
          "status": "legacy"
        },
        "ar": {
          "word": "فنان",
          "gender": "m",
          "status": "legacy"
        },
        "hi": {
          "word": "कलाकार",
          "gender": "m",
          "status": "legacy"
        }
      }
    }
  ],
  "draft_senses": [
    "a person skilled at a particular task"
  ],
  "retired": []
}
```

### 6.8 facade（#10 であとから足す語の想像例。アクセント付きの form）

facade は旧 CSV（`data/words.csv`）に無い語で、移行（7章）では作られない。この例は、移行のあとで #10 の作業として新しい語を足したときの形を示すための想像例で、移したデータではない。訳は意味1を見て書いたので、性のある8言語と ja・zh の全部が `filled`。

`en` と slug はアクセントを外した `facade`、本当の綴り `façade` は意味1の `form` に持つ。`form` を E11 の手順（3.2）にかけると `facade` になり、slug と同じ（E11 を通る）。英語の例文は `façade` を含むので、W02 も `form` で通る。

```json
{
  "en": "facade",
  "rep": 1,
  "next_id": 2,
  "senses": [
    {
      "id": 1,
      "form": "façade",
      "gloss_en": "The front of a building, especially a large or decorative one facing the street",
      "example_en": "The museum's stone façade was cleaned and restored last year.",
      "tr": {
        "fr": {
          "word": "façade",
          "gender": "f",
          "status": "filled"
        },
        "de": {
          "word": "Fassade",
          "gender": "f",
          "status": "filled"
        },
        "es": {
          "word": "fachada",
          "gender": "f",
          "status": "filled"
        },
        "it": {
          "word": "facciata",
          "gender": "f",
          "status": "filled"
        },
        "pt": {
          "word": "fachada",
          "gender": "f",
          "status": "filled"
        },
        "ru": {
          "word": "фасад",
          "gender": "m",
          "status": "filled"
        },
        "ar": {
          "word": "واجهة",
          "gender": "f",
          "status": "filled"
        },
        "hi": {
          "word": "अग्रभाग",
          "gender": "m",
          "status": "filled"
        },
        "ja": {
          "word": "ファサード",
          "status": "filled"
        },
        "zh": {
          "word": "外立面",
          "status": "filled"
        }
      }
    }
  ],
  "draft_senses": [],
  "retired": []
}
```

### 6.9 正しくない例（`data/schema/examples/invalid/`）

どれも schema に合わないことを `check_schema_examples.py` が確かめる。出るエラー（JSON の場所、schema のキーワード、schema の中の場所）は `invalid/expected.tsv` に全部書いてあり、それと完全に同じでなければ失敗にする。schema の中の場所は `$ref` をたどった先の場所（例 `#/$defs/noControl/not`）で、`not` のように schema のいくつもの所で使うキーワードでも、どの規則で落ちたかまで照らすために書く。目に見えない文字は、ファイルの中では `\uXXXX` の形で書いてある。

| ファイル | schema に合わない理由 |
|---|---|
| `fr-gender-n.json` | fr に中性 `n` は無い |
| `de-missing-gender.json` | de で `plural_only` が無いのに `gender` が無い |
| `de-plural-only-false.json` | de で `plural_only: false`（`true` しか書けない）、そのうえ `gender` が無い |
| `fr-plural-only-no-gender.json` | fr は `plural_only: true` でも `gender` が必須 |
| `ja-with-gender.json` | ja の訳に `gender` は置けない |
| `ja-status-legacy.json` | ja の `status` に `legacy` は使えない |
| `unknown-language.json` | `tr` に10言語以外のキー（`ko`）がある |
| `uppercase-en.json` | `en` に大文字がある（大文字は `form` に持つ） |
| `en-underscore.json` | `en` に `_` がある（`_` は slug で半角空白の代わりに使う） |
| `windows-reserved-name.json` | `en` が Windows の予約名 `con` |
| `form-same-as-en.json` | `form` が `en` と同じ（大文字・アクセント・アポストロフィのどれも無い） |
| `form-double-apostrophe.json` | `form` にアポストロフィが2つ続く（`o''clock`） |
| `form-leading-apostrophe.json` | `form` の単語の先頭にアポストロフィ（`rock 'n' roll`） |
| `text-trailing-space.json` | 訳語の末尾に空白がある |
| `text-tab.json` | `gloss_en` にタブがある |
| `text-u2028.json` | `example_en` に U+2028 がある |
| `text-bom.json` | 訳語の先頭に U+FEFF がある |
| `text-zero-width-space.json` | 訳語にゼロ幅スペース U+200B がある |
| `text-bidi-control.json` | 訳語に文字の向きを変える制御文字 U+202E がある |
| `text-lone-surrogate.json` | 訳語に対になっていないサロゲート U+D800 がある |
| `extra-key.json` | 意味に schema に無いキーがある |
| `draft-senses-duplicate.json` | `draft_senses` に同じ文字列が2つある |
| `next-id-1.json` | `next_id` が 1（2以上） |

rep・id・retired の相互関係の誤り（5.2）は schema では見つからないので、`validate.py` のテスト（`scripts/tests/test_validate.py`）で扱う（`check_schema_examples.py` は、正しい例がこれらを満たすことだけを確かめる）。`validate.py` も、正しい例（`data/schema/examples/*.json`）をエラーなしで通し（警告は america と china の W07 だけ）、正しくない例を全部 E02 で落とす。

## 7. 旧 CSV からの移行

PR 3 の1回だけのスクリプト `scripts/migrate_from_csv.py` が、旧 CSV から `data/words/` の 4,592ファイルを作った。同じ PR で旧 CSV を消した（git の履歴には残る）。

- 旧 CSV は、PR 3 の基準のコミット `bd080d1`（main）の `data/` にある。例 `git show bd080d1:data/words.csv`。
- `migrate_from_csv.py` は、移行の手順の記録として、テスト `scripts/tests/test_migrate_from_csv.py`（小さな CSV で動かす）と一緒にリポジトリに残す。旧 CSV が無いので、作業ツリーのままでは動かさない。移行をやり直して確かめるときは、旧 CSV を取り出して `--src` に、`data/words/` の無い別のディレクトリを `--root` に渡す。

```bash
mkdir -p /tmp/old /tmp/out && git archive bd080d1 data | tar -x -C /tmp/old
uv run --with jsonschema==4.26.0 python3 scripts/migrate_from_csv.py --src /tmp/old/data --root /tmp/out
diff -r /tmp/out/data/words data/words   # 何も出なければ同じ
```

- スクリプトの動き: 7.1 と 7.2 のエラーを全部集め、1つでもあれば全部を出して止める（終了コード 1）。エラーが無ければ語ファイルを `data/` の下の一時ディレクトリに書き、`scripts/validate.py` の検査（E01〜E14）を通してから `data/words/` に名前を変える（終了コード 0）。検査に通らなければ一時ディレクトリを消して止める。どの場合も、止めたときは `data/words/` を作らずファイルを1つも残さない。`data/words/` がもうあれば（シンボリックリンクも、リンク先の無いリンクも含む）、何もせずに止める（上書きしない）。`data/` がシンボリックリンクのときも、何もせずに止める（一時ディレクトリと `data/words/` をリンク先に作らないため）。`data/` がディレクトリでないとき（ファイルなど）も、CSV を読む前に何もせずに止める（`data/` の下に一時ディレクトリを作れないため。CSV を読んで検査したあとで書けずに止まるより、先に止める）。名前を変える直前にも `data/words/` が無いことを確かめ、名前を変えられなければ一時ディレクトリを消して止める。

### 7.1 入力

- 使う: `data/words.csv`（`en`, `meaning_en`, `example_en`）と、性のある8言語の `data/translations_{fr,de,es,it,pt,ru,ar,hi}.csv` の `translation` と `gender`。全部タブ区切り。
- 使わない（中身を捨てる）: 全10言語の `meaning_translation`（中身があるのは fr の50件だけ）、`data/translations_ja.csv`・`data/translations_zh.csv`（中身が無い）、`data/example_translations.csv`（例文訳 1,902件。今の `example_en` と別の文の訳だった）、`data/memory_tricks_creation.csv`（記憶術）、D1 と KV の中身。
- 読み方: UTF-8、改行は LF、タブ区切り、1行目は見出し行。Python では `open(path, encoding="utf-8", newline="")` を `csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE)` で読む（PR 2 の時点（`bd080d1`）の CSV の検査 `scripts/validate.py` の `read_tsv()` と同じ読み方。CSV の検査は PR 3 で消した）。引用符 `"` を特別扱いしない（今のデータに `"` は1つも無い）。欄の値は、この文書の手順に書いた場所でだけ前後の空白を除く。
- 見出し行: `words.csv` は `en`・`meaning_en`・`example_en`、`translations_{lang}.csv` は `en`・`translation`・`gender`・`meaning_translation`。この順序で完全に同じであること。
- つなぎ方: `words.csv` の行と `translations_{lang}.csv` の行を、`en` の完全一致（大文字小文字を区別し、前後の空白も除かない）でつなぐ。今のデータでは、この方法で全部の行が1対1につながる。

次のどれかが起きたら、ファイルを1つも書かずに移行を止め、起きた場所を全部出してエラーにする（今のデータではどれも起きないことを確かめてある）:

- どれかの CSV に `\r` がある。見出し行が上と違う。欄の数が見出し行と違う行がある。
- どれかの CSV の使う欄（`meaning_translation` 以外）の値が NFC でない（4章の正規形は NFC で、NFC でない値は書くときに黙って書き換わり、語ファイルが CSV と違ってしまうため。今のデータは全部 NFC）。
- `words.csv` に移せる語の行が1つも無い（空の `data/words/` を作らないため）。
- どれかの CSV の中で、同じ `en` の行が2つ以上ある。
- `words.csv` の語に対して、どれかの `translations_{lang}.csv`（8言語）に行が無い。
- どれかの `translations_{lang}.csv`（8言語）に、`words.csv` に無い `en` の行がある。
- 7.2 の手順の中でエラーと書いたこと（`en` が正規表現に合わない、slug が重なる、`gloss_en` が空、`gender` の値がおかしい）。
- 作った語ファイルが schema（E02）か 5.2 の規則（E04〜E14）に合わない。

### 7.2 1語ごとの手順

`words.csv` の1行（`en` を `en0` とする）ごとに次を行う。文字数は Unicode の文字（Python の `len`）で数える。

1. `en` = `en0` を小文字にしたもの。slug = `en` の半角空白を `_` に置き換えたもの。`en` が 3.1 の正規表現に合わない、または Windows の予約名ならエラー（今のデータでは起きない。旧データの `en` は全部 ASCII）。2つの行の slug が同じになったらエラー（今のデータでは起きない）。
2. `m` = `meaning_en` の前後の空白を除いたもの。`parts0` = `m` を `"; "`（セミコロンと半角空白1つ）で割った配列。
3. 羅列型の判定。次の3つが全部成り立つ語を羅列型とする（今のデータで 707語）:
   - `m` の最後の文字が `.`
   - `parts0` の個数が3以上
   - `m` の文字数が60未満、または `parts0` のどの部分も文字数が30以下（部分は割ったままの文字列で数え、最後の部分は末尾の `.` を含めて数える）
   - 例: `broccoli: Green vegetable; tree-like vegetable; healthy vegetable; cabbage family.`、`Turkey: Large bird; country in Asia/Europe; poultry; Thanksgiving food.`
4. 末尾の `.` を取る: `m` の最後の文字が `.` で、`m` が `etc.` で終わらないときだけ、最後の `.` を1つ取る。取ったあとの文字列を `"; "` で割り、各部分の前後の空白を除いたものを `parts` とする。
5. `gloss_en` = `parts` の1つ目。空の文字列ならエラー（今のデータでは起きない）。
6. `draft_senses`: 羅列型なら空の配列。羅列型でなければ、`parts` の2つ目以降を順に並べ、空の文字列・`gloss_en` と同じ文字列・前に出た文字列と同じ文字列を除いたもの。大文字小文字は変えない（今のデータでは除かれるものは無く、2,014語に合計 2,166個できる）。
7. `form`: `en0` と `en` が違う（`en0` に大文字がある）ときだけ、意味1に `"form": en0` を置く（64語）。意味が混ざった語（Turkey、China、Polish など）もこのとおり機械的に作り、警告 W07 で拾って #10 で直す。
8. `example_en`: `ex` = `example_en` の前後の空白を除いたもの。W02 と同じ単語の境界の判定 `re.search(rf"\b{re.escape(en)}(?:s|es|'s|s')?(?!\w)", ex, re.IGNORECASE)` が当たれば `"example_en": ex` を置く（3,709語。W02 は `’` を `'` にそろえてから比べるが、今の CSV に `’` は無く、`en` も ASCII なので、この式と結果は同じ）。当たらなければ欄を置かない（883語。ほとんどは見出し語が定義文に置き換わった壊れた例文。残りの25語は、見出し語が別の語の一部としてだけ出てくる例文で、見出し語の名詞の例文になっていない。例 chemist → chemistry、christ → christian、yes → yesterday、up → upward、chick → chicken、due → overdue、wild → wilderness、bee → honeybee）。
9. `tr`: 性のある8言語それぞれについて、`translation` の前後の空白を除いた文字列 `w` が空ならキーを作らない（今のデータでは全部埋まっている）。`gender` が `m`・`f` のとき、または言語が de・ru で `gender` が `n` のとき（de 979件、ru 968件）は `{"word": w, "gender": gender, "status": "legacy"}`。言語が de・ru で `gender` が `pl`（de と ru の 7語ずつ、計14件）なら `{"word": w, "plural_only": true, "status": "legacy"}`。それ以外（de・ru 以外の `n`・`pl`、そのほかの値、空）なら移行を止めてエラーにする。ja・zh のキーは作らない。
10. 語ファイル: `{"en": en, "rep": 1, "next_id": 2, "senses": [意味1], "draft_senses": 6. の配列, "retired": []}`。意味1は `{"id": 1, "form": 7., "gloss_en": 5., "example_en": 8., "tr": 9.}`（無い欄は置かない）。
11. 4章の正規形で `data/words/{slug[0]}/{slug}.json` に書く。

### 7.3 移行の確かめ

- 移行の直後に `validate.py`（PR 3 で `validate_words.py` から名前を変えたもの）が E・D なしで通ること。
- 数の期待値（旧 CSV で測った値。PR 3 の実測は下）: ファイル 4,592、羅列型 707、`example_en` あり 3,709・なし 883、`form` あり 64、`draft_senses` が空でない語 2,014（合計 2,166個）、`plural_only` 14、ディレクトリごとの最大 `s` 529。整形した語ファイルの合計は約 5.8 MB（1ファイルの中央値 約 1.3 KB）。
- 6.1〜6.3 の例（bank・america・people）と、移行が作るファイルがバイト単位で同じこと。
- 警告 W01 の組の数が、5.4 に書いた期待値（旧 CSV での実測と同じ。fr 8、es 6、it 5、pt 3、ar 4、hi 20、de 4、ru 0）と合うこと。
- PR 3 で測った結果: 上の数は全部期待値と同じ（合計 5.79 MB、中央値 1,285 バイト）。bank・america・people は例とバイト単位で同じ。`validate.py` はエラー 0・警告 W01 50（言語ごとの組の数も期待値と同じ）・W03 1（swift）・W04 1（bulgogi の ru）・W07 64。`fmt.py --check` は正規形でないもの 0。PR 1 と PR 2 のレビューで作った別の移行の試作とも、全ファイルがバイト単位で同じ。

### 7.4 移行で残すもの・捨てるもの（まとめ）

| 旧データ | 移行後 |
|---|---|
| `meaning_en` の左端 | 意味1の `gloss_en` |
| `meaning_en` の2つ目以降（羅列型でない語） | `draft_senses` |
| `meaning_en` の2つ目以降（羅列型の 707語） | 捨てる |
| `example_en`（見出し語を単語として含む 3,709語） | 意味1の `example_en` |
| `example_en`（見出し語を単語として含まない 883語） | 捨てる |
| 8言語の `translation` と `gender` | 意味1の `tr.{lang}`、全部 `legacy`。de・ru の `n` はそのまま `n`、`pl` は `plural_only: true` |
| `meaning_translation`（fr の50件） | 捨てる |
| `example_translations.csv`（1,902件） | 全部捨てる |
| `memory_tricks_creation.csv` | 捨てる（記憶術の機能も PR 5 で消した） |
| D1・KV の中身 | 捨てる（D1 と KV を外すのは PR 7、kako-jun の判断） |

## 8. 検索索引

PR 4 のビルドスクリプト `scripts/build-data.ts`（Node）が、語ファイルから検索・一覧・クイズ用の索引を1つ作る。
ブラウザ内で検索する（D1 は使わない）。数字の根拠は設計レビュー（4,592語の実データで測定）による。

### 8.1 索引の中身と形

- ファイル名は `index.{hash}.json`。`{hash}` はファイルの中身（バイト列）の SHA-256 の16進数の先頭10文字。中身が変わると名前が変わるので、無期限にキャッシュしてよい（`Cache-Control: public, max-age=31536000, immutable`）。このヘッダーは `public/_headers` の `/data/*` に書いてある（PR 5。`wrangler dev` の手元の preview で付くことを確かめた。本番での確認は PR 7）。
- 置き場所は `public/data/index.{hash}.json`（URL は `/data/index.{hash}.json`）。OpenNext でも `output: 'export'` でも、そのまま静的ファイルとして配られる。`scripts/build-data.ts` は (1) 新しい索引を一時的な名前で書いてから名前を変え、(2) manifest（次の項目）を同じように書き、(3) そのあとで `public/data/` の中の名前が `^index\.[0-9a-f]{10}\.json$` に合う古いファイルだけを消す（ほかのファイルとシンボリックリンクには触らない。消す前にもう無くなっていたファイルは無視する。同時に2つ動かしたとき片方が落ちないため）。消す前に manifest を読み直し、(2) で書いた中身のままのときだけ消す。違うデータで同時に動いた別の実行が後から manifest を書き換えていたら、その実行の索引を消さないよう1つも消さず、出力の「消した古い索引 0」の後ろにそう書く（残った古い索引は次の実行が消す）。この順序なので、どこで止まっても manifest が無い索引を指すことはない。`public/data/` には索引が1つだけ残る（読み直して消さなかったときを除く）。違うデータで同時に動かしたときは、読み直しても、読み直してから消すまでの間や、別の実行が索引を書いてから manifest を書くまでの間に重なると、manifest が消えた索引を指すことがまだありうる。同時に動かしたときに約束するのは、どの実行も落ちないこと（違うデータでも）と、同じデータなら索引が1つ残って manifest がそれを指すことだけ（ビルドを違うデータで同時に動かすことは想定しない）。中身が同じファイルは書き直さない。中身を比べる間にそのファイルが無くなっていたら（違うデータで同時に動いた別の実行が古い索引として消したとき）、無いものとして書く（落ちないため）。一時的な名前は `.build-data-{pid}-{16進8桁}.tmp` で、毎回書く前に、書き出し先と manifest のディレクトリにあるこの形の普通のファイルのうち最後に書かれてから10分より古いもの（前の実行が落ちて残したもの）を消す（10分より新しいものは、同時に動いている別の実行のものかもしれないので残す）。
- アプリが索引の名前を知る方法: `build-data.ts` が新しい索引を書いた後に `src/generated/data-manifest.ts` を書く。中身は定数 `INDEX_URL`（例 `"/data/index.c7b27c48df.json"`）・`MANIFEST_INDEX_VERSION`（索引の `version` と同じ値）・`INDEX_ROWS` だけで、時刻のように毎回変わる値は書かない。`src/lib/search.ts`（PR 5）がこれを import し、`MANIFEST_INDEX_VERSION` が `INDEX_VERSION` と違えば索引を読まずに止まる。版の定数の名前を `src/lib/search-index.ts` の `INDEX_VERSION` と変えてあるので、両方を import しても名前がぶつからない。
- 索引と `src/generated/` は git に入れない（`.gitignore` に `/public/data/` と `/src/generated/`）。#10 で50語ずつ PR を出すたびにハッシュが変わり、差分がぶつかるため。`npm run build` の前に prebuild（`node scripts/build-data.ts`）で毎回作る。
- 索引の形の定数と型（`version`・`langs`・列の位置・`IndexRow`・`IndexNorm`・`IndexFile`）は `src/lib/search-index.ts` にある。
- `build-data.ts` は索引に要る形だけを確かめる（10章の 43.）。合わない語ファイルがあれば、当たったものを全部「パス: 説明」で出し、ファイルを1つも書かずに終了コード 1 で止める。全部の規則の検査は `validate.py` の役目。
- JSON は空白を入れずに1行で書く。ASCII 以外の文字は `\uXXXX` に置き換えない。
- 形はキー付きのオブジェクトでなく配列の配列（キー付きにすると gzip 442 KiB・メモリ 4.7 MB に増えるため）。

```json
{"version":1,"langs":["fr","de","es","it","pt","ru","ar","hi","ja","zh"],"rows":[...],"norm":[0,0,[0,0,0,0,0,0,0,"امريكا",0,0,0],...]}
```

- `version`: 索引の形の版。形を変えたら1増やす。
- `langs`: 列の言語の順序。上の10言語をこの順に固定。
- `rows`: 1行が1つの意味。各行は21個の文字列か整数の配列:
  - 0: slug
  - 1: 意味の id（整数）
  - 2: 行の意味の英語の表記（`form`、無ければ `en`）
  - 3〜18: 性のある8言語（fr, de, es, it, pt, ru, ar, hi の順）ごとに「訳語」「性の符号」の2つずつ。訳が無い言語は `""`, `""`
  - 19: ja の見出し訳（無ければ `""`）
  - 20: zh の見出し訳（無ければ `""`）
- 性の符号: `gender` の値（`m`・`f`・`n`・`mf`）。`plural_only: true` のときは後ろに `+pl` を付ける（例 fr `funérailles` は `f+pl`）。`gender` が無い de・ru の複数形だけの名詞は `pl`。
- `norm`: 検索用に正規化した文字列。`rows` と同じ順序・同じ個数の配列。対象は各行の11個の文字列（`rows` の 2（英語の表記）と10言語の訳語・見出し訳。英語・fr・de・es・it・pt・ru・ar・hi・ja・zh の順）で、それぞれに 8.2 の正規化をかけたものを「検索キー」と呼ぶ。大きさを抑えるため、検索キーが元の文字列を小文字にしただけ（JS の `toLowerCase()`）と同じ欄は書かない:
  - 行の11欄が全部「小文字にしただけ」と同じなら、その行の `norm` は `0`。
  - そうでなければ11個の配列で、「小文字にしただけ」と同じ欄は `0`、違う欄だけ検索キーの文字列を書く。
  - 欄の値 `""` は検索キーが空という意味で（例 空白や結合文字だけの訳語）、`0`（小文字にしただけと同じ）とは別。`src/lib/index-table.ts` の `buildTable()`（PR 5）は欄を真偽値で判定せず（`""` も `0` も偽になるため）、`=== 0` で見分ける。
  - ブラウザは読み込んだときに、`0` の欄を元の文字列の `toLowerCase()` で埋めて検索キーの表を作る。8.2 の正規化そのものはビルド時に済ませ、ブラウザでは検索語にだけかける。
  - 今のデータでは、41,328欄（訳の無い欄を除く）のうち検索キーが「小文字にしただけ」と違うのは 6,867欄（ar 1,871、pt 1,469、fr 1,227、es 1,189、de 631、hi 193、it 189、ru 98、英語の表記 0）。全部の検索キーを書くと gzip が倍近くになる（8.4）。
- 行に入れる意味: どの語でも代表の意味の行を必ず入れる。代表でない意味は、`tr` に訳が1つ以上あるときだけ行を入れる。
- 行の順序: slug の昇順（ASCII のバイト順）。同じ slug の中では代表の意味の行が先、残りは id の昇順。したがって、同じ slug の最初の行が代表の意味の行。一覧とクイズはこれを使う。
- 移行の直後は全語が意味1つなので、行の数は語の数（4,592行）と同じ。
- 索引に入れないもの: `gloss_en`、例文、`draft_senses`、`gloss`・`example`、`status`（入れると gzip 381 KiB 以上に増える。語ページに埋め込むデータで足りる）。

### 8.2 文字の正規化

索引を作るとき（`norm` の検索キー）と、ブラウザで検索語を受け取るときに、同じ手順をかける。

1. Unicode の NFKD に分解する（全角英数字 `ＢＡＮＫ` → `BANK`、合字 `ﬁ` → `fi`、半角カナ `ｶﾞｽ` → `ガス` もここで揃う）。
2. 小文字にする（Python の `str.lower()`、JS の `String.prototype.toLowerCase()`）。
3. 次の文字を置き換える:
   - `ß` → `ss`、`œ` → `oe`、`æ` → `ae`（NFKD は `œ`・`æ` を分解しない。今の fr の訳語のうち14件が `œ` を含む。bœuf、chœur、œillet など）。
   - `‘`（U+2018）・`’`（U+2019）→ `'`（W04 は訳語に `'` と `’` の両方を許すので、どちらで打っても当たるようにする）。
   - ar: `ى`（U+0649）→ `ي`（U+064A）、`ة`（U+0629）→ `ه`（U+0647）。
4. 次の結合文字を消す:
   - U+0300〜U+036F（ラテン文字・キリル文字のアクセント記号）。ただし `и` の直後の U+0306 は消さない（`й` を `и` にしないため）。`ё` は `е` と U+0308 に分かれているので、ここで `е` になる。
   - ar: U+064B〜U+065F と U+0670、引き伸ばし記号（タトウィール）U+0640。この範囲には母音記号（U+064B〜U+0652）のほかに、マッダ（U+0653）とハムザ（U+0654・U+0655）も入る。手順1で `أ`・`إ`・`آ`・`ؤ`・`ئ` はハムザ・マッダが外れているので、ここで `أ`・`إ`・`آ` → `ا`、`ؤ` → `و`、`ئ` → `ي` になる。
   - hi: ヌクタ U+093C（`ज़` → `ज`。`क़` などの1文字の形 U+0958〜U+095F も手順1で分かれるので同じになる）。デーヴァナーガリーのほかの記号（母音記号・ヴィラーマなど）は消さない（消すと別の語になる）。
5. NFC に合成し直す。
6. 空白をそろえる: 次の文字が1つ以上続いたところを半角空白1つにし、前後の半角空白を除く。対象の文字: U+0009〜U+000D、U+0020、U+0085、U+00A0、U+1680、U+2000〜U+200A、U+2028、U+2029、U+202F、U+205F、U+3000。JS でも同じ文字の集まりを正規表現に書き、前後は半角空白だけを除く（`\s`・`trim()`・Python の `str.split()` は使わない。Python の `split()` は U+001C〜U+001F も、JS の `\s` と `trim()` は U+FEFF も空白とみなし、結果が食い違うため）。

言語ごとの決めごと:

- ar: 手順3・4は、アラビア文字の検索でふつうに行う正規化（ハムザの付いたアリフ・`ى`・`ة` をそろえ、母音記号とタトウィールを消す）に、`ؤ`・`ئ` をそろえることを足したもの。検索キーにだけかけ、画面に出す訳語（`rows` と語ファイル）はハムザを付けたまま。今の ar の訳語 4,592件のうち、母音記号を含むもの14件、ハムザの付いた文字（`أ`・`إ`・`آ`・`ؤ`・`ئ`）を含むもの610件（`أ`・`إ`・`آ` 464、`ؤ` 24、`ئ` 126）、`ى` 45件、`ة` 1,397件で、検索キーが「小文字にしただけ」と違うのは合わせて 1,871件。単独のハムザ `ء`（151件が含む）は残す。`ؤ` → `و`・`ئ` → `ي` までそろえるのは、ふつうの検索の正規化（Lucene の ArabicNormalizer など。ハムザの付いたアリフ・`ى`・`ة` だけをそろえる）より広い。今の訳語で測ると、ar の訳語 3,585種類のうち検索キーが重なるのは5組（ハムザで2組: `آلة` machine と `إله` god、`أذن` ear と `إذن` permission。`ى` で1組: `موسيقى` と `موسيقي`。母音記号で2組。`ؤ`・`ئ` で重なる組は0）、hi は 3,660種類のうち2組（どちらもヌクタの有り無しだけが違う同じ語: `सोफ़ा`/`सोफा`、`हज़ार`/`हजार`）。重なっても両方が検索に出るだけで、並べ方の (4)（8.3）で打ったとおりの綴りが先に出るので、害は無い。
- hi: ヌクタを省いて打つ人が多いので、検索キーではヌクタを消す（今の hi の訳語のうち193件がヌクタを含む）。
- de: `ä`・`ö`・`ü` は `a`・`o`・`u` になる（`Ärger` は `arger` でも `Arger` でも当たる）。ウムラウトを打てない人の慣習 `ae`・`oe`・`ue`（`aerger`）はそろえない。`ae`・`oe`・`ue` はふつうの綴りにも出てくる（Michael、Israel、Poet、Feuer）ので、`ae` → `a` のように索引と検索語の両方を書き換えると関係ない語が同じ検索キーになり、逆に `ä` → `ae` にすると `arger` で当たらなくなるため。`ß` → `ss` はこうした食い違いが起きないのでそろえる。
- ja: ひらがなで `ぎんこう` と打っても `銀行` には当たらない。必要になったら ja の訳に任意の欄 `kana` を足す（今は作らない）。

例（`scripts/check_schema_examples.py` が、この表の全部の組を参照実装にかけて確かめる）:

| 入力 | 正規化の結果 | メモ |
|---|---|---|
| `Bank`、`ＢＡＮＫ`、`ﬁlm` | `bank`、`bank`、`film` | 小文字・全角・合字 |
| `Ärger`、`Übel` | `arger`、`ubel` | |
| `aerger`、`Michael` | `aerger`、`michael` | ae はそろえない |
| `Straße`、`STRASSE` | `strasse`、`strasse` | |
| `rivière` | `riviere` | |
| `bœuf`、`Œuvre`、`nævus` | `boeuf`、`oeuvre`、`naevus` | 合字 |
| `aujourd’hui`、`l‘eau`、`o'clock` | `aujourd'hui`、`l'eau`、`o'clock` | アポストロフィ |
| `ёлка` | `елка` | |
| `чай`、`Йогурт` | `чай`、`йогурт` | й は残る |
| `بَنْك`、`كـتاب` | `بنك`、`كتاب` | 母音記号・タトウィール |
| `أمريكا`、`إسلام`、`آلة` | `امريكا`、`اسلام`、`اله` | アリフのハムザ・マッダ |
| `مسؤول`、`رئيس` | `مسوول`、`رييس` | ؤ・ئ |
| `مستشفى`、`مدرسة`、`سماء` | `مستشفي`、`مدرسه`、`سماء` | ى・ة。単独の ء は残る |
| `बैंक` | `बैंक` | 変わらない |
| `ज़मीन`、`फ़िल्म`、`क़लम` | `जमीन`、`फिल्म`、`कलम` | ヌクタ（क़ は1文字の U+0958） |
| `ｶﾞｽ` | `ガス` | 半角カナ |

参照実装（Python。`scripts/wordlib.py` の `normalize()` と同じもの。TS でも同じ手順を書く）:

```python
import re
import unicodedata

SPACES = re.compile(r"[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+")
FOLD = str.maketrans({
    "ß": "ss", "œ": "oe", "æ": "ae",  # ラテン文字の合字
    "\u2018": "'", "\u2019": "'",  # ‘ ’ → '
    "\u0649": "\u064a", "\u0629": "\u0647",  # ar: ى → ي、ة → ه
})


def normalize(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).lower().translate(FOLD)
    out = []
    for ch in s:
        cp = ord(ch)
        if 0x0300 <= cp <= 0x036F:  # ラテン文字・キリル文字のアクセント記号
            if cp == 0x0306 and out and out[-1] == "и":  # й は残す
                out.append(ch)
            continue
        if 0x064B <= cp <= 0x065F or cp == 0x0670 or cp == 0x0640:  # ar: 母音記号・ハムザ・マッダ・タトウィール
            continue
        if cp == 0x093C:  # hi: ヌクタ
            continue
        out.append(ch)
    return SPACES.sub(" ", unicodedata.normalize("NFC", "".join(out))).strip(" ")
```

TS の実装は `src/lib/normalize.ts`（PR 4）。`build-data.ts` が索引の検索キーを作るときと、ブラウザが検索語を受け取るとき（`src/lib/index-table.ts`、PR 5）の両方に使う。実行時の import は無い。code point ごとに回し、`и` の直後の U+0306 を残す判定は最後に残した文字で見る。空白の正規表現は上の一覧のとおりの文字で書き、前後から除くのは U+0020 だけにする（`trim()`・`\s`・`toLocaleLowerCase()` は使わない）。

Node（22.23 の ICU は Unicode 17.0）と Python 3.13（`unicodedata` は Unicode 15.1）の違い: 1文字ずつ比べると、Python 3.13 で割り当てのある全文字（287,346文字）で `toLowerCase()`/`lower()` と NFKD の結果が一致する（PR 4 のレビューで確かめた）。ただし、語末のシグマ（Final_Sigma。`Σ` を語末なら `ς`、そうでなければ `σ` にする）の判定に使う文字の性質（Cased・Case_Ignorable）が Unicode 15.1 と 17.0 で変わった文字があるため、前後の文字によって `Σ` の小文字が Node と Python で `σ`/`ς` に分かれる並びがある。`Σ` の前後に1文字を置いて試すと分かれるのは U+0295（`ʕ`）と U+1171E の前後で、NFKD で U+0295 になる U+02E4（`ˤ`）も同じ（例 `AΣˤ` は Node で `aςʕ`、Python で `aσʕ`）。今のデータにギリシャ文字は無いので索引には出ない。PR 4 のテストで見張る。

### 8.3 検索のしかた（PR 6 の動き）

- 索引を読むのは `src/lib/search.ts` だけ。画面が索引を使うときは `search.ts` の7つの関数だけを呼ぶ: `search(query, langs, limit)`（検索）、`browse({prefix, offset, limit})`（一覧）、`letterCounts(prefix)`・`wordRange(prefix)`・`wordAtOffset(prefix, offset)`（一覧の文字の案内）、`quizQuestions(langs, count)`（クイズ）、`stats()`（統計）。どれも Promise を返す（あとで中身を Worker 側の検索に差し替えても画面を変えないため）。画面はほかに、検索ページの URL を読み書きする `langsFromParam(param)`・`searchUrl(query, langs)`、検索の言語のボタンの順 `SEARCH_LANGS`、語ページへのリンク先を作る `wordHref(slug, id, rep)` も `search.ts` から import する（`index-table.ts` のものを `search.ts` がそのまま出す。索引を読まない普通の関数と定数で、Promise は返さない。下の `lang` とリンクの項、10章の 73.・94.・102.）。
- `search.ts` は manifest の `INDEX_URL` を `fetch` して索引を1回だけ読み、表を作って覚えておく（読み込みが落ちたら覚えを消し、次の呼び出しでもう一度読む）。manifest の `MANIFEST_INDEX_VERSION` がコードの `INDEX_VERSION` と違えば `fetch` せずに止まる。この決めごとは `index-table.ts` の `createIndexLoader(fetchIndex, manifestVersion)` にあり、`search.ts` は `fetch` と manifest の値を渡すだけ（10章の 89.）。ネットワークを使わない部品（表を作る、読み込みの決めごと、検索、一覧、文字ごとの数、クイズ、統計）は `src/lib/index-table.ts` にあり、Node のテストが直接 import する。
- 表を作る（`buildTable()`）: 索引の `version`、`langs`（`INDEX_LANGS` と同じ順・同じ数）と形（`norm` の欄は `0` か文字列）を確かめ、`norm` の `0` の欄を元の文字列の `toLowerCase()` で埋めて、1行ごとに11個の検索キーの表を作る（8.1）。`""` は `0` と `=== 0` で見分ける。
- 検索語を 8.2 で正規化し、空なら何も返さない。各行の検索キーの、英語の表記（いつも調べる）と、`langs` の言語（10言語のうちのもの。ja・zh の見出し訳も）の欄について、完全一致・前方一致・部分一致を調べる。
- 並べ方: (1) 当たり方（完全一致 → 前方一致 → 部分一致）、(2) 英語の表記での当たりを訳語での当たりより先、(3) 当たった欄の検索キーの code point の数が少ない順、(4) 当たった欄の元の文字列を `toLowerCase()` したものが、検索語を「NFC にして前後の空白（8.2 の手順6の空白の文字）を除き `toLowerCase()` したもの」と完全に一致する行を先（`año` と `ano` はどちらも検索キーが `ano` になるので、`año` と打った人に `año` を先に出す）、(5) slug の昇順（ASCII のバイト順）。今の D1 の検索の順位の考え方を引き継ぐ。
- 同じ slug の行が複数当たったら、一番よい当たりの1件だけを残す（並べ方が同じなら行の順で先のもの）。英語の表記で当たったときは代表の意味の行を出し（カードの `rep: true`）、訳語・見出し訳で当たったときは当たった訳を持つ意味の行を出す（設計第2版 6章。代表でない意味なら `rep: false`）。訳が1つも無い行も出す（英語の表記で当たったとき）。
- カード（`Card`）は slug・意味の id・`rep`（代表の意味の行か）・行の英語の表記（`form`、無ければ `en`）・行の ja・zh の見出し訳（無ければ `""`）・訳。訳は `langs` のうち性のある8言語の、訳語のある訳を全部出す（PR 6 から。`mf` も、`+pl`・`pl` の複数形だけの名詞も。`gender` は `m`・`f`・`n`・`mf` か、de・ru の性の無い複数形の `null`、`pluralOnly` が複数形だけかを示す。性の符号を分けるのは `parseGenderCode()`。10章の 92.）。カードには意味の行（説明文）も例文も無い（索引に入れていないため。8.1・10章の 91.）。
- 代表でない意味に当たったカードは、見出し（行の英語の表記）の横に小さく「別の意味」と出す。意味の番号は出さない（語ページの番号は並べた順で id と違うことがあるため。10章の 93.）。UI の言語が ja・zh で行に見出し訳があれば、英語の見出しの下に出す（10章の 96.）。
- カードの英語の見出しは語ページへのリンク: 代表の意味なら `/word/{slug}`、ほかの意味なら `/word/{slug}#s{id}`（`wordHref()`）。`next/link` に `prefetch={false}` を付け、同じタブで開く（50枚の先読みで語ページの RSC を約 390 KB 読まないため。10章の 94.）。クイズの結果の一覧の各行も `/word/{slug}` へのリンク（`QuizQuestion` に `slug`・`senseId` がある）。
- 語ページ（ビルドのときに語ファイルから作る。索引は使わない）は全部の意味を「代表の意味が先、残りは id の昇順」に番号付きで出し、意味ごとに `gloss_en`（または見出し訳）・8言語の訳・`example_en` を出す。`draft_senses` は意味の後ろに「意味の候補（未整理）」として出し、`retired` の id には古いリンクのための空の場所を置く。部品は `src/lib/word-view.ts`（10章の 95.〜101.）。
- 表示は上位50件と「もっと見る」（押すたびに50件ずつ増やす。検索し直して上位 N 件を取る）。件数には当たった slug の数（`total`）を出す。「a」で 4,061件当たるが、検索そのものは約 9 ms（サーバー用 CPU）で、重いのは描くこと。
- 検索ページの URL の `lang` が無いときは、画面の最初の選択と同じく全部の言語で検索する。`lang=`（空）は言語なしで、英語の表記だけで検索する（言語を全部外すと画面は `lang=` を書く。画面は検索ページの URL を `searchUrl()` だけで作る）。検索の言語のボタンは `SEARCH_LANGS`（性のある8言語を `CARD_LANGS` の順に、そのあとに Japanese・Chinese。PR 6 から）で、`lang` が無いときは10言語全部。`lang` の中の知らない符号は捨て、`SEARCH_LANGS` の順に並べる（10章の 73.・102.）。区切りは `-` のまま。ja・zh は見出し訳を探すだけで、カードの訳には出ない（`CARD_LANGS`・画面の `SUPPORTED_LANGUAGES` は8言語のまま）。URL の読み方は `index-table.ts` の `langsFromParam()`（`search.ts` が出す）。
- 一覧は slug ごとの代表の意味の行を slug の昇順に、50件ずつ出す。文字の案内は slug の先頭の文字ごとの語の数。クイズは選んだ言語の代表の意味のうち性の符号がその言語の `QUIZ_GENDERS` に入る訳から出す（`mf`・複数形だけの名詞と、その言語で使えない性の壊れた訳は出さない。3.4）。選択肢はその言語の `QUIZ_GENDERS`（fr などは `m`・`f`、de・ru は `m`・`f`・`n`）を、乱数で並べずいつも `m`・`f`・`n` の順に出す（PR 6 から。10章の 103.）。統計は全部の行の、性のある8言語の空でない訳語を数える。
- 索引の読み込みは遅延: 検索・一覧・クイズのページを開いたとき（3つのページの統計の見出しが `stats()` を呼ぶ）。トップページは一覧に移るので、初めて来た人は索引を読む。語ページと about は索引を読まず、索引を読む部品もページの JS に入らない（8.4 の実測）。語ページだけ見る人は索引を落とさない。

### 8.4 大きさの目安と切り替え条件

7.2 の移行を書いたとおりに実装した出力（4,592語）から 8.1 のとおりに索引を作って測った数字。ja・zh の見出し訳はまだ無いので、空のままのものと、全行を乱数の漢字2〜3文字で埋めた推定の両方を書く（漢字は検索キーが「小文字にしただけ」と同じなので、`norm` は増えない）。大きさは Node 22 の zlib（gzip レベル9、brotli 品質11）。メモリは `node --expose-gc` で GC して測ったヒープの差で、設計レビューの測り方の値と、PR 4 で決めた測り方（下の `measureHeap()`。`JSON.parse` と検索キーの表（`norm` の `0` を `toLowerCase()` で埋めたもの）を作った前後の差。切り替え条件はこちらで判定する）の値の2つを書く。2つは別の測り方で、値が違う（差の理由は確かめていない）。

| 項目 | 今（ja・zh は空） | ja・zh を埋めた推定 |
|---|---|---|
| 行の数 | 4,592 | 4,592 |
| 索引の大きさ | 909 KiB、gzip 253 KiB、brotli 195 KiB | 977 KiB、gzip 326 KiB、brotli 251 KiB |
| （参考）`norm` を除いた大きさ | 754 KiB、gzip 216 KiB | 821 KiB、gzip 289 KiB |
| （参考）検索キーを全部書いた場合 | 1,305 KiB、gzip 392 KiB | 1,440 KiB、gzip 535 KiB |
| ブラウザのメモリ（V8 ヒープ。設計レビューの測り方） | 約 3.6 MB | 約 4.0 MB |
| ブラウザのメモリ（V8 ヒープ。PR 4 で決めた測り方） | 約 5.1 MB（5,061,616 バイト） | 約 5.5 MB（5,496,552 バイト） |
| 読み込み（`JSON.parse`）・検索キーの表を作る時間 | 約 8〜11 ms・約 7〜10 ms（サーバー用 CPU） | 同じくらい |
| 検索1回（設計レビューの測定） | ふつうの語で 0.07〜0.3 ms、最悪（1文字の a・e）で 1.4 ms | |

1行あたりでは、ja・zh を埋めた推定で gzip 約 0.071 KiB（333,202 バイト ÷ 4,592行）、メモリ約 1.20 KB（PR 4 の測り方。5,496,552 バイト ÷ 4,592行 ≈ 1,197 バイト。設計レビューの測り方では約 0.86 KB）。

切り替え条件: 索引が **gzip 500 KiB** を超えるか（今 253 KiB、ja・zh を埋めた推定で 326 KiB）、ブラウザのメモリが **10 MB** を超えたら（PR 4 の測り方で今 約 5.1 MB、推定 約 5.5 MB）、ブラウザ内の全件検索をやめ、言語ごとの分割か Worker 側の検索（有料プランが前提）に切り替える。1行あたりの数字（1行あたり × 行数）から見ると、gzip 500 KiB に先に届き、それは行の数でおよそ 7,000行（500 KiB ÷ 0.071 KiB。今 4,592行）。メモリ 10 MB はおよそ 8,300行（10,000,000 バイト ÷ 1,197 バイト ≈ 8,354。設計レビューの測り方の約 0.86 KB で計算した 11,600行から直した）で、7,000行より多いので gzip が先に届くことは変わらない。

- `build-data.ts` は、索引の行数と gzip（レベル9）の大きさを毎回出力し、gzip が **450 KiB**（切り替え条件の9割。今 253 KiB）を超えるか、行数が **6,300**（ja・zh を埋めた推定で gzip がおよそ 450 KiB になる行数。今 4,592）を超えたら警告を出す（ビルドは止めない）。
- 警告が出たら、上と同じ方法でヒープの差を測り、10 MB を超えるか確かめる。gzip とメモリのどちらかが切り替え条件を超えていたら、切り替えの Issue を立てる。
- 2万語×意味3つまで育つと gzip 3.6 MB・メモリ 33〜44 MB（設計レビューの推定。PR 4 の測り方の1行あたりで計算すると約 72 MB）・遅いスマホで読み込み 0.5〜1.5 秒になり、ブラウザ内検索は使えない。

`build-data.ts` が毎回出すもの: 行数、索引のバイト数、gzip（レベル9）の大きさ、build-data の時間（語ファイルの読み込みから書き込みまで）、書いたファイルの数（索引と manifest のうち中身が変わったもの）、消した古い索引の数。警告は終了コード 0 のまま出し、環境変数 `GITHUB_ACTIONS` がちょうど `true` のとき（GitHub Actions の上）だけ `::warning::` も出す。`GITHUB_ACTIONS` が `true` で `$GITHUB_STEP_SUMMARY` もあるときだけ、行数と大きさをそこに書く（`GITHUB_ACTIONS` が無いか `true` 以外の値なら、どちらも出さない）。
`--measure` を付けたときだけ、brotli（品質11）の大きさ、検索キーが「小文字にしただけ」と違う欄の数（英語の表記と10言語ごと）、`node --expose-gc` で動かしたときはヒープの差も出す。

ヒープの差の測り方（PR 4 で決めた。実装は `scripts/lib/build-index.ts` の `measureHeap()`）: 索引の JSON を文字列にしてから GC し、`process.memoryUsage().heapUsed` を読む。`JSON.parse` と検索キーの表（1行ごとに11個の文字列の配列。`norm` の `0` の欄は、`rows` の元の文字列を `toLowerCase()` で埋める）を作り、もう一度 GC して読んだ値との差。

```bash
node --expose-gc scripts/build-data.ts --measure
```

PR 4 の実測（Node 22.23、PR 3 の直後の 4,592語、上の方法）:

| 項目 | 値 |
|---|---|
| 行の数 | 4,592 |
| 索引の大きさ | 931,174 バイト（909.3 KiB）、gzip 259,028 バイト（253.0 KiB）、brotli 199,432 バイト（194.8 KiB） |
| ハッシュ | `c7b27c48df`（Python で別に書いた同じ手順の出力とバイト単位で一致） |
| 検索キーが「小文字にしただけ」と違う欄 | 6,867（8.1 の言語ごとの数と同じ） |
| ヒープの差 | 約 5.1 MB（5,061,616 バイト。`JSON.parse` だけでは約 3.9 MB） |
| ヒープの差（ja・zh を全行乱数の漢字2〜3文字で埋めた推定） | 約 5.5 MB（5,496,552 バイト。このとき gzip 333,202 バイト（325.4 KiB）） |
| build-data の時間 | 約 0.2〜0.4 秒（gzip と brotli の測定を除く） |

ヒープの差は設計レビューの測り方の約 3.6 MB より大きい。差の理由は確かめていない。切り替え条件のメモリ 10 MB はこの測り方で判定し、行数の目安（およそ 8,300行）もこの測り方の値で計算した（上）。切り替え条件そのもの（gzip 500 KiB・メモリ 10 MB）と警告の条件（gzip 450 KiB・6,300行）は変えていない。ヒープの差は同じプロセスで続けて測ると値がぶれることがあった（5回のうち1回だけ約 1.1 MB。理由は確かめていない）ので、`build-data.ts --measure` のように新しいプロセスで1回だけ測った値を使う（同じ測り方で何度か動かすと 5,059,408〜5,066,608 バイト）。

`next build`・`opennextjs-cloudflare build` の時間とファイル数、`output: 'export'` との比較は npm の依存（`npm ci`）が要るので PR 4 では測らず、PR 5 で測った（下）。

#### PR 5 の実測（アプリのビルド）

PR 5 の終わりのコードで、`cloudflare-env.d.ts`（`npm run cf-typegen` が作る、git に入れないファイル）を置かずに測った（Node 22.23、Linux のサーバー用 CPU、`NEXT_TELEMETRY_DISABLED=1`・`WRANGLER_SEND_METRICS=false`）。「前」は PR 5 の前の main（c866f55）で、計画を書いたときの値（`npm ci` が落ちるので `--legacy-peer-deps` で入れ、`cloudflare-env.d.ts` を置いて測った）。時間は1回だけ測った値で、ぶれる。

| 項目 | 前（c866f55） | 後（PR 5） |
|---|---|---|
| `npm ci`（`--legacy-peer-deps` なし） | 落ちる（next-intl の peer） | 通る（1,187 パッケージ、約 24 秒） |
| `package-lock.json` の項目 | 1,353 | 1,311（42 消えて、足したものは無い） |
| `npm audit` | 65（low 2、moderate 14、high 43、critical 6） | 64（low 2、moderate 13、high 43、critical 6） |
| `npm run build` の時間（prebuild を含む） | 約 21 秒 | 約 29.4 秒 |
| 静的なページ | 18（語ページは動的、API の経路 9、middleware 33.9 kB） | 4,601（語ページ 4,592 を含む。動的な経路・API・middleware は無い） |
| 最初に読む JS（共通） | 102 kB | 102 kB |
| 最初に読む JS（/search・/browse・/quiz） | | 130 kB・130 kB・117 kB |
| 最初に読む JS（/word/[slug]・/about・/） | | 118 kB・110 kB・102 kB |
| `.next` | | 318 MB、13,940 ファイル（`.next/server/app/word/` 249 MB。`abbey.html` 41,215 バイト・`abbey.rsc` 7,706 バイト） |
| sitemap | | 4,596 URL（316,598 バイト） |
| `opennextjs-cloudflare build` の時間 | 約 41 秒 | 約 44.6 秒（Next のビルドを含む） |
| `.open-next` | 35 MB、1,437 ファイル | 300 MB、6,002 ファイル |
| `.open-next/assets` | 2.7 MB、90 ファイル | 2.6 MB、83 ファイル |
| `.open-next/cache`（静的なキャッシュ） | | 252 MB、4,600 ファイル |
| デプロイする静的なファイル（assets と cache） | 90 | 4,683（preview の populateCache の後の assets で数えて 255 MB。無料プランの上限 20,000 の内） |
| `handler.mjs` | 3,672,268 バイト（gzip 900,496） | 7,018,616 バイト（gzip 970,930） |
| `handler.mjs` に語ファイル | | 入っていない（`data/words` は設定の文字列 `outputFileTracingExcludes` として出るだけ。語ファイルの中身（訳・説明文）は入っていない。`gloss_en` というキーの名前は、それを読むコード（`wordMetadata()`・`WordPageClient`）として出る） |
| `NEXT_OUTPUT=export npm run build` | できない（API の経路・middleware・動的な経路） | 約 31.3 秒。`out/` 233 MB、9,278 ファイル（`out/word/` 9,184。1語に `.html` と `.txt` の2つ）。`out/data/index.c7b27c48df.json`・`out/_headers`・`out/404.html` がある。sitemap 4,596 URL |

- 索引を読む部品（`index-table.ts` と `search.ts` のチャンク）は /search・/browse・/quiz のページの JS にだけ入り、語ページと about には入らない。語ページの HTML にも `/data/index` は出ない。
- `handler.mjs` が約 2倍になったのは、OpenNext が prerender-manifest（約 2.8 MB。4,592語の経路が入る）を handler に埋め込むため（経路ごとに4回出る）。gzip では 900 KB から 971 KB で、Worker の大きさの上限（無料プランで gzip 3 MB）の内。語が増えると増える。
- 語ファイルが Worker に入らないよう、`next.config.ts` の `outputFileTracingExcludes` で `data/words/` を外した（外さないと、語ページの trace に 4,592ファイルが全部入った）。
- 手元の preview（`npx opennextjs-cloudflare preview`。`wrangler dev`、ログインなし。ただし起動のときに `workers.cloudflare.com` に `Request.cf` を取りに行く。取れなくても警告を出して代わりの値で動く）で確かめたこと: `/word/bank` 200（`x-nextjs-cache: HIT`、title `bank - Noun Gender`）、`/word/nope` 404、`/word/Turkey` 404（slug は小文字）・`/word/turkey` 200、`/browse`・`/search`・`/about` 200、`/api/search` 404、sitemap 4,596 URL、`/data/index.c7b27c48df.json` に `Cache-Control: public, max-age=31536000, immutable`、Worker のログに `fs` のエラーは無い。
- 索引の読み込みと検索（Node、サーバー用 CPU、本物の索引）: 表を作るのに約 23 ms（`JSON.parse` を含む）、「a」の検索（4,061件）で約 9 ms。
- 見込み（計画のときの推定）との比較: `next build` の増えは約 8 秒（推定 30〜120 秒）、`.next/server/app/word/` は 249 MB（推定 100〜150 MB。1語の HTML が約 41 KB と思ったより大きい）、デプロイするファイルは 4,683（推定 約 4,700）。

#### PR 6 の実測（意味の表示）

PR 6 の終わりのコードで、PR 5 と同じ条件で測った。「前」は PR 6 の前の main（084913a）で、計画を書いたときの値。時間は1回だけ測った値で、ぶれる。

| 項目 | 前（084913a） | 後（PR 6） |
|---|---|---|
| 索引 | 4,592行、931,174 バイト、gzip 259,028 バイト、ハッシュ `c7b27c48df` | 同じ（形を変えていない。10章の 91.） |
| `npm run build` の時間（prebuild を含む） | 約 36.5 秒 | 約 32.2 秒 |
| 静的なページ | 4,601 | 4,601 |
| 最初に読む JS（共通） | 102 kB | 102 kB |
| 最初に読む JS（/search・/browse・/quiz） | 130 kB・130 kB・117 kB | 135 kB・136 kB・122 kB |
| 最初に読む JS（/word/[slug]・/about・/） | 118 kB・110 kB・102 kB | 121 kB・112 kB・102 kB |
| `bank.html`・`bank.rsc` | 41,328 バイト・7,777 バイト | 45,976 バイト・7,823 バイト |
| `npm run check-built-html` の時間 | | 約 2.3 秒（HTML 4,598 個、問題 0 件） |
| `opennextjs-cloudflare build` の時間 | | 約 51 秒（Next のビルドを含む） |
| デプロイする静的なファイル（assets と cache） | | 4,686（assets 86、cache 4,600） |
| `handler.mjs` | | 7,103,544 バイト（gzip 1,001,694） |
| Node のテスト（`npm run test:data`） | 647件（646 成功、1 スキップ） | 721件（720 成功、1 スキップ） |
| Python のテスト（unittest） | | 150件（全部成功） |

- /search・/browse・/quiz の増え（5〜6 kB）は、カードとクイズの結果のリンクに使った `next/link` の分。語ページの増え（3 kB）は `word-view.ts` と `TranslationCard.tsx` の分。about の増え（2 kB）は、文言を読む前に出す英語として `public/messages/en.json` を読み込んだ分。
- `bank.html` の増え（約 4.6 KB）は、意味の番号・注記・意味の候補と、訳の行の文言（性の名前の読み上げ用の文字）の分。
- 複数の意味・`mf`・見出し訳は本物のデータに無いので、例の語（`data/schema/examples/` の turkey・china・artist）を一時的に `data/words/` に置いてビルドし、語ページの HTML を見て確かめた（コミットしていない）: turkey は `s3`（まとめ先なしの retired）が一覧の先頭、意味1に★、意味2の番号の横に Turkey。china は `s3`（意味2にまとめた retired）が意味2の場所。artist は fr・es・it・pt に「Common」（通性）と ⚥。people は de の Leute に「plural only」。bank に意味の候補と注記。また、本物のデータの `next build` で作った静的な HTML（4,598ファイル）を全部調べ、`public/messages/en.json` のキーと同じ文字列はどのページにも出ない（10章の 104.）。同じビルドの索引で、fr の `Turquie` と ja の `トルコ`（ja を選んだとき）は turkey の意味2（`rep: false`、リンク先 `/word/turkey#s2`）に当たり、fr のクイズを全部の候補で作っても選択肢は `m`・`f` だけだった。
- ブラウザでは確かめていない（テスト設計の「手で確かめること」のうち、ブラウザが要るもの。#9 か PR 7 で確かめる）。代わりに確かめたことを並べる。
  - 検索結果50枚と一覧で語ページの RSC を先読みしないこと（カードにマウスを置いたときも）: していない。代わりに、カードとクイズの結果の `<Link>` に全部 `prefetch={false}` が付いていることをソースで確かめた（AW-11）。
  - 検索結果のカードから `/word/china#s2` に移ったとき、意味2の場所までスクロールすること（Next のページの移動で `#` に行くか）: していない。代わりに、例の語の turkey で、fr の `Turquie` のカードのリンク先が `/word/turkey#s2` になること（索引と `wordHref()`）と、語ページの HTML の意味2の `<section>` に `id="s2"` があることを、別々に確かめた。
  - UI を ja・zh にしたときに見出しが切り替わること（ちらつき）: していない。静的な HTML は en で作るので、切り替わるのは文言を読んだあと。見出しの規則は `labelFor()` のテストで確かめた。
  - クイズのボタンが fr で2つ、de で3つになること: 画面ではしていない。代わりに、本物の索引で fr のクイズを全部の候補で作り、選択肢が `m`・`f` だけになることを確かめた（クイズの画面は `question.options` の数だけボタンを出す）。

## 9. 実装の順序

設計第2版 8章のとおり。

1. 仕様（PR #11）: `docs/data-model.md`、`data/schema/word.schema.json`、例と `scripts/check_schema_examples.py`
2. 検査（PR 2）: `scripts/validate_words.py`（JSON の検査。CSV の検査の `scripts/validate.py` は PR 2 ではそのまま残し、PR 3 で消した）・`scripts/fmt.py`・共通の部品 `scripts/wordlib.py`・unittest（`scripts/tests/`）、GitHub Actions の CI（`.github/workflows/data.yml`）
3. 移行: `scripts/migrate_from_csv.py` で `data/words/` を作り、同じ PR で旧 CSV を消した。CSV の検査の `scripts/validate.py` を消し、`validate_words.py` を `validate.py` に名前を変えた。CLAUDE.md・README.md・docs/data-pipeline.md を新しい形に書き換えた
4. ビルド: 検索索引を作る `scripts/build-data.ts`（部品は `scripts/lib/build-index.ts`・`scripts/lib/build-files.ts`）と prebuild、検索用の正規化 `src/lib/normalize.ts`・索引の形 `src/lib/search-index.ts`、schema から TS の型を作る `scripts/gen-types.ts`（`src/types/word.ts`）。CI に Node の版の確認・型の確認・Node のテスト・索引のビルドを足した。索引の大きさと build-data の時間を測った（8.4）。npm の依存が要る測定（`next build`・`opennextjs-cloudflare build` の時間とファイル数、`output: 'export'` との比較）は PR 5 で行った（8.4）
5. アプリの配線（PR 5）: `src/lib/db.ts` と HTTP の API を消し、語ファイルを読む `src/lib/data.ts`（語ページの静的生成と sitemap）と、索引を読む `src/lib/index-table.ts`・`src/lib/search.ts`（検索・一覧・クイズ・統計）にした。記憶術と next-intl を消し、`npm ci` が通るようにした。CI `.github/workflows/app.yml`。アプリのビルドを測った（8.4）。決めたことは10章の 69. から
6. 意味の表示（PR 6）: 語ページに全部の意味（代表の意味が先、番号と `id="s{id}"`）・意味ごとの訳と例文・意味の候補・`retired` の場所・`legacy` の注記を出し（`src/lib/word-view.ts`）、訳の1行を `src/components/TranslationCard.tsx` にまとめた。カードに `mf`・複数形だけの名詞・`rep`・見出し訳を持たせ、検索・一覧・クイズの結果から語ページへリンクする（`wordHref()`）。ja・zh の見出し訳で探すボタン（`SEARCH_LANGS`）を足し、クイズの選択肢を言語の性に合わせた（`QUIZ_GENDERS`）。抜けていた語ページの文言のキーを11言語に足した。索引の形は変えていない（ハッシュは `c7b27c48df` のまま）。実測は 8.4。決めたことは10章の 91. から
7. デプロイと D1・KV の撤去（kako-jun の判断）
8. #10: `tasks.py` と `apply.py`（PR 8）: タスクを作る `scripts/tasks.py`・結果を検査して書く `scripts/apply.py`・共通の部品 `scripts/tasklib.py`・結果の形 `data/schema/tasks/result.schema.json` と例。語ファイルは変えていない。仕様は11章、決めたことは10章の 108. から
9. 穴埋めと legacy の確認を50語ずつ

## 10. この文書で決めたこと（設計第2版に書かれていなかったこと）

PR 1 で決めた細部。変えるときはこの文書と schema を同じ PR で直す。

1. `en` は小文字の ASCII だけにした。大文字・アクセント付きの文字・アポストロフィを含む本当の綴り（Turkey、façade、jack-o'-lantern）は意味ごとの `form` にだけ持ち、語の見出しの表記は「代表の意味の `form`、無ければ `en`」とした。`en` と `form` に同じ表記を二重に持たないため。`form` と `en` のつながりは「NFD に分解してアクセント記号とアポストロフィを除き、小文字にして `æ`・`œ`・`ß` を置き換えると `en` になる」（E11。3.2）。互換文字（`ſ`・`ǅ` など）と、NFD で ASCII に分かれない文字（`ø`・`ł` など）は `form` に使えない。アポストロフィは単語の中か末尾に1つずつ。slug とファイル名を ASCII に保ちつつ、façade・résumé・o'clock のような英語の名詞を正しい綴りで出すため。
2. slug は `en` の半角空白を `_` に置き換えたもの。`en` に `_` は書けない。
3. `draft_senses` と `retired` は空でも省かない。`tr` も訳が無ければ `{}` で省かない。
4. `tr.{lang}` は `word` が決まったときに作る（どの言語でも `word` を必須にした）。ja・zh の `status` に `legacy` は使えない。
5. `plural_only` は `true` だけ。de・ru で `plural_only` と `gender` の両方があるのは schema では許し、警告 W05 にした（設計の「省ける」に合わせた）。
6. `retired` の `merged_into` は任意（まとめ先なしで捨てた意味のため）。`retired` の記録は消さず、`senses` に戻さない。まとめ先が消えるときは `merged_into` を書き換える。
7. `senses` と `retired` は id の昇順に並べる。表示の順序は「代表の意味が先、残りは id の昇順」。
8. 書式は Python の `json.dumps(..., ensure_ascii=False, indent=2)` の出力に合わせた（設計第2版の例のような詰めた書き方ではない）。文字列は NFC で、`fmt.py` が NFC に直す。目に見えない文字・文字の向きを変える制御文字・対になっていないサロゲートは schema で止める（Python と JS の正規表現の `\s` の違いも、これで判定に出なくなる）。
9. 語ファイルの削除と改名は、手順を決めるまで CI でエラー（D04）。D01〜D04 は、基準のブランチの先頭でなく merge-base と比べる。
10. 移行の細部: CSV の読み方・つなぎ方と、移行を止めるエラーを書いた（7.1）。de・ru の `n` をそのまま移す（7.2 の 9.）。例文を残す判定を、部分一致でなく単語の境界にした（7.2 の 8.。W02 と同じ式）。羅列型の判定を3つの条件で正確に書いた（7.2 の 3.）。分割の前に末尾の `.` を1つ取る（`etc.` は除く）。意味の候補の空・重複を除く。意味の候補の大文字小文字は変えない（例 bank の候補は `the land alongside a river` のまま）。`to …` で始まる動詞の候補も機械的には捨てず、#10 の `senses` タスクに任せる（今のデータで4個）。
11. 検索の正規化に、NFKD（全角英数字・半角カナを揃える）、`й` を残す例外、`œ`・`æ`・`‘`・`’` の置き換え、アラビア文字の母音記号とタトウィールを消すこと・ハムザの付いた文字と `ى`・`ة` をそろえること、hi のヌクタを消すこと、空白とみなす文字の一覧を足した。de の `ae`・`oe`・`ue` はそろえない（8.2）。
12. 索引は「1行1意味」とし、代表でない意味は訳があるときだけ行を入れる。同じ slug の最初の行が代表の意味。性の符号に `+pl`・`pl` を使う。`norm` を `rows` と別の配列に持ち、検索キーが「小文字にしただけ」と違う欄だけを書く。ハッシュは SHA-256 の先頭10文字。切り替え条件は gzip 500 KiB・メモリ 10 MB のまま、ビルドの警告を gzip 450 KiB・6,300行にした（8.4）。
13. 検査の番号（E01〜E14、D01〜D04、W01〜W07）と、W02〜W07 の判定方法。W01 では de・ru の性の無い `plural_only` を `pl` とみなす。JSON の検査は PR 2 で `scripts/validate_words.py` として足し、PR 3 で `scripts/validate.py` に名前を変えた（5章の冒頭）。
14. CLAUDE.md・README.md・docs/data-pipeline.md の書き換えを、設計第2版 8章の PR 1 から PR 3 に移した（9章の 3.）。CSV は PR 3 まで正本で、これらの文書は CSV の手順を書いているため。PR 1 では CLAUDE.md と docs/data-pipeline.md の先頭に、この文書への案内を1文足しただけにした。

PR 2 で決めた細部（検査と整形の実装で決めたこと）。

15. 参照実装（`canonicalize()`・`form_key()`・`normalize()`）と、1つの語ファイルの中で決まる規則（E06〜E14）を `scripts/wordlib.py` にまとめ、`validate_words.py`・`fmt.py`・`check_schema_examples.py` が同じものを使う。`check_schema_examples.py` の判定は変えていない。
16. `validate_words.py` の終了コード 2（検査できない）を足した。`--base` の参照や merge-base が見つからないときに、D の検査を黙って飛ばさないため（5.3）。
17. 引数のファイルが `data/words/` の外にあるときは、並びを確かめずファイル名と slug だけを確かめる（5章の冒頭）。CI はこれで `data/schema/examples/*.json` も検査する。
18. BOM は `validate_words.py` では E01 だが、`fmt.py` は外して書き直す。ほかの E01（UTF-8 や JSON として読めない・キーの重複）は `fmt.py` も直さない（4章）。`canonicalize()` は `1.0` のような整数を `1` にする。
19. W02・W03 の後ろの単語の境界を `\b` から `(?!\w)` にした（`form` がアポストロフィで終わるときのため。結果が変わるのは、`rock'n'rollin'` のように単語の中にもアポストロフィがあって `en` が当たらないときだけ。5.4）。7.2 の 8. の式も同じにした（`en` では結果は変わらない）。
20. W04 の文字の判定を Unicode の名前と類で決めた（5.4）。今の CSV から作った語ファイルで測ると W04 は1件。同じ測り方で W01 は 5.4 の期待値（fr 8、es 6、it 5、pt 3、ar 4、hi 20、de 4、ru 0）と合い、W07 は 64件、W02 は0件、W03 は1件（swift）、E・D は0件。4,592ファイルの検査は手元で約5秒・最大メモリ約 65 MB。
21. `retired` の記録ごと id を消したときは D01 と D02 の両方を出す。D04 は `data/words/` の下の `.json` だけを見る。

PR 2 のレビュー（1回目）で決めた細部。

22. CI の `--base` の検査は、PR では `data/words/` の有無にかかわらず動かす（`data/words/` ごと消した PR を D04 で止めるため）。PR では `--base` 付きの1回で E・W・D を全部確かめ、`--base` の無い検査は push だけで動かす（同じ検査を2回動かさない）。`data/words/` が無いときの文は、base に語ファイルがあれば「消えている」、無ければ「まだ無い」と分ける（5章の冒頭）。
23. シンボリックリンクは E04 にしてたどらない。`fmt.py` も書き直さない（4章・5.2）。
24. 大きすぎて無限大になる数（`1e400`）を E01 にし、`canonicalize()` も有限でない数を書かない（5.1・4章）。
25. `--base` は浅い clone では merge-base が見つかっても検査せず終了コード 2（5.3）。引数でファイルを絞ったときも、読めず比べられない head のファイルを黙って飛ばさない（5.3）。
26. CI の Python を 3.13、jsonschema を 4.26.0 に固定した（5章の冒頭）。検査のスクリプトは `sys.dont_write_bytecode = True` で `scripts/__pycache__/` を作らない（`.gitignore` にも `__pycache__/` を足した）。
27. E10 の「`merged_into` が自分の `id`」、E11 の「`form` が `en` と同じ」、キーの E12 は、今はほかの規則や schema が先に止めるので単独では出ないが、規則や schema を変えたときのための二重の守りとして残す（5.2）。

PR 2 のレビュー（2回目）で決めた細部。

28. `data/words/` の上（`data/`）がシンボリックリンクのときも、`--base` の有無にかかわらず E04 にしてたどらない。`fmt.py` も書き直さない（5.2）。同じファイルに同じ行は1回だけ出す（schema が必須のキーの数だけ同じ E02 を出すため。5章の冒頭）。
29. リポジトリの根に `.python-version`（`3.13`）を置き、手元の `uv run` を CI と同じ Python 3.13 にした（5章の冒頭）。
30. テストと `--base` の検査は、git に何にも当たらないかもしれないパス（pathspec）を渡さない（git 2.56 は、追跡しているファイルが全部消えたときの `git add --update -- .` をエラーにする）。`--base` は `git ls-tree` の出力を `data/words/` で絞る（5.3）。

PR 3 で決めた細部（移行の実装で決めたこと）。

31. `migrate_from_csv.py` は、語ファイルを `data/` の下の一時ディレクトリに書いて `validate.py` の検査（E01〜E14）を通してから、`data/words/` に名前を変える。7.1 の「作った語ファイルが schema か 5.2 の規則に合わない」を、検査と同じ実装で確かめるため。止めたときはファイルを1つも残さず、`data/words/` がもうあれば上書きしない（7章の冒頭）。
32. 7.2 の 9. で `translation` が空のときは、`gender` の値を見ずにキーを作らない（手順の順序どおり。今のデータでは訳語は全部埋まっている）。
33. 読めない・UTF-8 でない・見出し行が違う CSV は、ファイルごとにエラーを1つだけ出し、行ごとの検査（欄の数・重複・つなぎ方）はしない。translations のファイルが読めないとき、語ごとの「行が無い」を 4,592個並べないため。
34. `migrate_from_csv.py` は消さずにテストと一緒に残す（7章の冒頭）。旧 CSV は `bd080d1` から取り出せる。
35. D1 の同期のスクリプト（`sync_to_d1.py`・`d1_sync_all.sh`・`d1_reset.sh`・`d1_schema.sql`）は旧 CSV を読むので、もう使えない。D1 を外すのは PR 7 の判断（9章の 7.）なので消さず、先頭に使えないことを書いた。`d1_sync_all.sh` と `d1_reset.sh` は D1 の中身を消してから CSV を読むので、旧 CSV が1つでも無ければ D1 に触る前に止める。`sync_to_d1.py` も旧 CSV が無ければ止める。
36. CLAUDE.md・docs/data-pipeline.md・docs/architecture.md を語ファイルの形に書き換えた。README.md は英語の利用者向けの文書なので、データの節を英語で足した。

PR 3 のレビュー（1回目）で決めた細部。

37. 33. を `words.csv` にも広げた。`words.csv` が読めないときは、translations の行ごとの「`words.csv` に無い」を出さない（BOM が1つ付いただけで 36,737件並ぶため）。
38. `words.csv` に移せる語の行が1つも無い入力はエラーにし、何も書かない（7.1）。このときも translations の行ごとの「`words.csv` に無い」は出さない。
39. CSV の使う欄の値が NFC でなければ、直さずに止める（7.1）。エラーの値は `ascii()` で書く（見た目が同じ文字の違いが見えるように。例 `'\u212aey'`）。NFC に直してから移す方法もあるが、移行はデータを黙って変えない方針（7.1 の止める条件）に合わせた。例えば U+212A KELVIN SIGN の `K` は、小文字にすると ASCII の `k` になって 3.1 の正規表現に合ってしまい、`form` だけが書くときに `K` に変わる。
40. `migrate_from_csv.py` は、`data/` がシンボリックリンクのときと、ディレクトリでないとき（ファイルなど）も止める（一時ディレクトリをリンク先に作らないため）。名前を変える直前にもう一度 `data/words/` が無いことを確かめ、名前を変えられないときも止めた扱いにする（7章の冒頭）。

PR 4 で決めた細部（検索索引のビルドで決めたこと）。

41. 索引の置き場所を `public/data/index.{hash}.json`、アプリへの名前の渡し方を `src/generated/data-manifest.ts`（定数 `INDEX_URL`・`MANIFEST_INDEX_VERSION`・`INDEX_ROWS` だけ。版の定数の名前は 63.）にした。どちらも git に入れず（`.gitignore`）、`npm run build` の prebuild で毎回作る。新しい索引を書いてから、名前が `^index\.[0-9a-f]{10}\.json$` に合う普通のファイルだけを消す（8.1）。語ページのデータは PR 5 でビルド時に `data/words/` を直接読み、PR 4 では作らない。長いキャッシュのヘッダーは PR 5 で `public/_headers` に書く（確かめる道具が PR 4 に無いため）。
42. 索引のバイト列は `JSON.stringify` の出力そのもの（1行、末尾改行なし、キーの順序は `version`・`langs`・`rows`・`norm`）。slug は `<` で比べる（`localeCompare` は実行する環境の言語で順序が変わるので使わない）。入力の読み込み順に依らず同じバイト列になる（8.1）。
43. `build-data.ts` が確かめるのは索引に要る形だけ: `data/words/` に語ファイルが1つ以上ある。`data/words/` の下は1段のディレクトリとその中の `.json` だけ（シンボリックリンクはたどらずエラー）。BOM なし・UTF-8・`JSON.parse` できる。ルートがオブジェクト、`en` が 3.1 の正規表現に合う、`rep` が整数、`senses` が空でない配列、各意味の `id` が整数で重ならない、`form` があれば空でない文字列、`tr` がオブジェクトでキーは10言語のどれか、各訳の `word` が空でない文字列、`en`・`form`・`word` が整形式の Unicode（`String.prototype.isWellFormed()`。JSON に `\ud800` のように書いた対になっていないサロゲートを止める）、性のある8言語の `gender` がその言語で使える値（3.4）、`gender` が無くてよいのは de・ru で `plural_only: true` のときだけ、`plural_only` は `true` かキーなし。ファイルの場所が `{slug の先頭1文字}/{slug}.json`。`rep` を `id` に持つ意味がある。当たったものを全部出してファイルを1つも書かずに終了コード 1。全部の規則の検査は `validate.py` の役目なので重複させず、`build-data.ts` は Python を呼ばない。
44. `build-data.ts` の引数は `--words`（既定 `data/words`）・`--out`（既定 `public/data`）・`--manifest`（既定 `src/generated/data-manifest.ts`）・`--measure`。既定のパスはリポジトリの根から決める。引数の誤りと、引数で指定したディレクトリ（`--words`・`--out`・`--manifest` を置くディレクトリ）が無いときは終了コード 2（動かせない）。既定の `public/data/` と `src/generated/` は無ければ作る（git に入れないので、clone の直後には無いため）。大きさの警告は終了コード 0 のまま出す（8.4）。
45. TS の型は `scripts/gen-types.ts` が schema から作る（npm の依存を入れない。3章）。型に出すキーワードは `type`・`properties`・`required`・`additionalProperties`・`items`・`$ref`・`$defs`・`enum`・`const`・`allOf`・`if`/`else`、型に出さないキーワードは `pattern`・`not`・`minLength`・`minItems`・`minimum`・`uniqueItems`・`title`・`description`（JSDoc に書く）・`$schema`。ほかのキーワードが出たら止まる（終了コード 2）。型は schema より緩くてよいが、きつくしない（`if`/`else` は型に出さない）。出力は schema のキーの順序だけで決まる（ルートが `Word`、`$defs` のキーの先頭を大文字にした名前）。`--check` は書かずに比べ、違えば終了コード 1。
46. スクリプトは Node 22 の組み込み（`node:fs`・`node:path`・`node:crypto`・`node:zlib`・`node:test`・`node:assert` など）だけで書き、`.ts` を型を外して直接動かす。Node 22.18 で型を外すことが既定になったので（Node の変更履歴の 22.18.0「Type stripping is enabled by default」）、`package.json` の `engines.node` を `>=22.18`、`.node-version` を `22` にした。型を外すだけで動くよう、`enum`・`namespace`・parameter properties を使わず、import のパスに `.ts` まで書き、型だけの import は `import type` にする。`package.json` に `"type": "module"` は足さない（`tailwind.config.js` が `module.exports` を使うため）。そのため Node は `.ts` を読むたびに MODULE_TYPELESS_PACKAGE_JSON の警告を出すので、npm のスクリプトと CI では `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON` を付ける。
47. npm のスクリプトに `prebuild`（`npm run build` の前に `build-data.ts`）・`build-data`・`gen-types`・`test:data`（`node --test scripts/tests/*.test.ts`。Node 22 の `--test` はグロブを自分で展開するので、シェルが展開しない環境でも動く）を足した。`package-lock.json` は変えていない（`npm ci` は依存の指定だけを `package.json` と比べ、`engines` は比べないため。次に `npm install` したときに npm が `packages[""]` に `engines` を書く）。
48. CI は `actions/setup-node` をコミットの SHA で固定し（`package-manager-cache: false`）、`.node-version` の Node で、Node の版の確認（22 で `process.features.typescript` が `strip`）・`gen-types.ts --check`・Node のテスト・索引のビルドを動かす。`npm ci` はしない（npm の依存を使わないため）。権限は `contents: read` のまま。
49. ヒープの差の測り方を「`JSON.parse` と、`norm` の `0` を `toLowerCase()` で埋めた検索キーの表（1行ごとに11個の配列）を作った前後に GC して差」に決めた（8.4）。
50. npm の依存が要る測定（`next build`・`opennextjs-cloudflare build` の時間とファイル数、`output: 'export'` との比較）は PR 5 の最初に行う（9章の 4.）。
51. PR 3 の残り: 7章の冒頭に、`migrate_from_csv.py` が `data/` がディレクトリでないときも止めること（40.）を、シンボリックリンクのときと理由を分けて書いた。

PR 4 のレビュー（テスト設計）で決めた細部。

52. `build-data.ts` の書く順序を「新しい索引 → manifest → 古い索引を消す」にした（manifest が無い索引を指す時間を作らないため。8.1）。ファイルを読み書きできないとき（EACCES、manifest のパスがディレクトリなど）は、スタックトレースを出さずに1行のメッセージで終了コード 2 にした。終了コード 2 は「動かせない」（引数の誤り・指定したディレクトリが無いときと同じ）で、1 は語ファイルが索引に要る形に合わないときだけ。
53. 古い索引を消すとき、もう無くなっていたファイル（ENOENT）は無視する（同時に2つ動かしたとき片方が落ちないため。8.1）。消す前に manifest を読み直すことは 61.。
54. 一時ファイルの名前を `.build-data-{pid}-{16進8桁}.tmp` にし、毎回書く前に、書き出し先と manifest のディレクトリにあるこの形の普通のファイルで最後に書かれてから10分より古いものを消す（落ちた実行の消し残し。10分より新しいものは同時に動いている別の実行のものかもしれないので残す。ENOENT は無視する。8.1）。語ファイルが形に合わず終了コード 1 で止めるときは消さない（何も書き換えない）。
55. `build-data.ts` が確かめる形に、`form` が空でない文字列であること、`en`・`form`・`word` が整形式の Unicode（`String.prototype.isWellFormed()`）であることを足した（43.）。
56. 検索キーが空になる訳語の `norm` の欄は `""`（`0` ではない）のままにし、PR 5 の `search.ts` が真偽値で判定しないことを 8.1 に書いた。
57. Node と Python の正規化の違いを 8.2 に正確に書いた（1文字ずつでは一致し、語末のシグマの判定だけが前後の文字によって分かれる）。
58. `.gitattributes` で `src/types/word.ts` と `data/**` の改行を LF に固定した（Windows の `core.autocrlf` で CRLF にならないように。`gen-types.ts --check` と `fmt.py --check` はバイト単位で比べる）。今のファイルは全部 LF で、足しても作業ツリーは変わらない。
59. 8.4 のメモリを、PR 4 で決めた測り方（`measureHeap()`）の実測で書き直した（今 約 5.1 MB、ja・zh を埋めた推定 約 5.5 MB、1行あたり約 1,197 バイト）。メモリ 10 MB に届く行数の目安を 11,600行からおよそ 8,300行に直した。設計レビューの値（約 3.6 MB）は別の測り方として表に残した。gzip 500 KiB（およそ 7,000行）が先に届くことは変わらない。切り替え条件と警告の条件は変えていない。
60. CI の Node のテストは、TAP の出力の `# tests N` を数え、0件なら落とす（`node --test` は0件でも終了コード 0 のため。テストのファイルの置き場所や名前を間違えたまま通らないように）。

PR 4 のレビュー（1回目）で決めた細部。

61. `build-data.ts` は古い索引を消す前に manifest を読み直し、自分が書いた中身のままのときだけ消す。違うデータで同時に動いた別の実行が後から manifest を書き換えていたら、1つも消さず、出力の「消した古い索引 0」の後ろにそう書く（その実行の索引を消して、manifest が消えた索引を指すのを防ぐため）。manifest が無くなっていたときも消さない。これでも重なり方によっては manifest が消えた索引を指しうるので、同時に動かしたときに約束するのは「どの実行も落ちない」「同じデータなら索引が1つ残り、manifest がそれを指す」だけにした（8.1）。消す部品は `scripts/lib/build-files.ts` の `removeOldIndexes()` に分け、読み直しと ENOENT を無視することを、部品を直接呼ぶテストで確かめる（子プロセスを並べても確実には起きないため。一覧を取ってから消すまでの間にファイルを消すテスト用のフックを持ち、`build-data.ts` は渡さない）。
62. `gen-types.ts` は、`$defs` の2つのキーが同じ型の名前になるとき（例 `text` と `Text` がどちらも `Text`）と、`$defs` のキーがルートの型の名前 `Word` になるとき（`word`・`Word`）に止まる（終了コード 2。`--check` でも）。同じ名前の型を2回 export すると `tsc` で初めて落ち、データの CI は `tsc` を動かさないため（45.）。
63. manifest が export する索引の形の版の定数を、`INDEX_VERSION` から `MANIFEST_INDEX_VERSION` に変えた。`src/lib/search-index.ts` も `INDEX_VERSION` を export するので、PR 5 の `src/lib/search.ts` が両方を import したときに名前がぶつからないようにするため（8.1・41.）。値は同じ（索引の `version`）。
64. `build-data.ts` の `--measure` を2回書くのも引数の誤り（終了コード 2、何も書かない）にした。`--words`・`--out`・`--manifest` の2回と、`gen-types.ts` の `--check` の2回に合わせた（44.）。
65. PR 5 で気をつけること（PR 4 のレビューで分かったこと。PR 4 の不具合ではない）: (1) `prebuild` があるので、`npm run build` と、それを通る `npm run deploy`・`npm run preview`（`opennextjs-cloudflare build`）や Cloudflare 側のビルドは、どれも動かす場所に Node 22.18 以上が要る。`package.json` の `engines` に書いたが、デプロイする場所の Node の版を確かめる（`docs/architecture.md` は手動のデプロイと Cloudflare Pages の GitHub 連携の自動デプロイの両方を書いている。PR 4 より前から）。(2) `tsconfig.json` に `allowImportingTsExtensions` が無いので、`src/lib/` で `.ts` まで書いた import（Node のテストが import するファイルには要る。例 `src/lib/search.ts` から `./normalize.ts`）を使うと `tsc` が落ちる。使うなら `allowImportingTsExtensions` を足す（`noEmit` が true なので足せる）か、Node が import するファイルには import を書かない。(3) `npm run lint`（`next lint`）は `scripts/` を見ない。`eslint .` で `scripts/` まで通るとは思わない。(4) manifest の版の定数は 63. で `MANIFEST_INDEX_VERSION` にしたので、`src/lib/search-index.ts` の `INDEX_VERSION` と名前を変えずに一緒に import できる。

PR 4 のレビュー（2回目）で決めた細部。

66. `build-data.ts` が索引と manifest を書く部品 `writeAtomic()` を `scripts/lib/build-files.ts` に移し、中身が同じかを比べる間に書く先が無くなっていたら（ENOENT）、無いものとして書くようにした。違うデータで同時に動いた別の実行が、この実行の索引を古い索引として消すと、比べる途中で ENOENT になり終了コード 2 で止まっていたため。これで 8.1 と 61. の「どの実行も落ちない」が違うデータで同時に動かしたときにも成り立つ。比べる直前にファイルを消すテスト用のフック（`beforeRead`）を持ち、`build-data.ts` は渡さない。
67. 出力の「消した古い索引 N」と、消さなかったときにその後ろに書く注記（8.1・61.）を作る部品を `scripts/lib/build-files.ts` の `formatRemoved()` に分け、注記が出ることを部品を直接呼ぶテストで確かめる（消さなかった場面は子プロセスでは確実に作れないため）。
68. `removeOldIndexes()` に、普通のファイルだと確かめてから消す直前に呼ぶテスト用のフック（`beforeUnlink`）を足し、その間に別の実行が消したファイル（この実行の unlink が ENOENT）を「消した古い索引」の数に入れないことをテストで確かめる（数えるのは unlink が成功したあと）。`build-data.ts` は渡さない。

PR 5（アプリの配線）で決めた細部。

69. PR 4 のレビューの残り: build-data の出力の行を組み立てる部品を `scripts/lib/build-files.ts` の `formatSummary()` に分け、消さなかったとき（`skipped: true`）に注記が入ることを部品を直接呼ぶテストで確かめる（67.）。`removeOldIndexes()` の `beforeUnlink` のテストは、フックの中でそのパスが普通のファイルであることも確かめる（68.）。
70. 索引を読む部品を2つに分けた。ネットワークを使わない部品（表を作る・検索・一覧・文字ごとの数・クイズ・統計）は `src/lib/index-table.ts`、manifest の URL から索引を読んで覚えておき、画面に7つの関数を出すのは `src/lib/search.ts`（8.3）。Node のテストが `index-table.ts` を直接 import するので、`tsconfig.json` に `allowImportingTsExtensions` を足した（65. の (2)）。前後の空白を除くため、`src/lib/normalize.ts` の空白の正規表現 `SPACES` を export した（中身は変えていない）。
71. 並べ方の (3) は当たった欄の検索キーの code point の数、(4) は検索語を「NFC → 前後の空白（8.2 の手順6の文字）を除く → `toLowerCase()`」したものと、当たった欄の元の文字列の `toLowerCase()` を比べる（8.3）。8.2 の正規化をかける前の検索語で比べるのは、`año` と `ano` を分けるため。
72. 英語の表記はいつも調べ、選んだ言語が無くても英語では当たる（前の D1 の検索は、言語が無いと何も返さなかった）。訳が1つも無い当たり（英語の表記で当たり、選んだ言語の `m`・`f`・`n` の訳が無いもの）も結果から外さない（外すと、語ページはあるのに検索で出ない語ができるため）。
73. 検索ページの URL に `lang` が無いときは全部の言語で検索する（画面の言語の選択の最初の状態と同じにするため。前は `lang` が無いと言語が空になり、D1 の検索が何も返さなかった）。`lang=`（空）は言語なしで、英語の表記だけで検索する（72.）。言語を全部外したとき、画面は `lang` を消さずに `lang=` を書く（消すと全部の言語になり、ボタンは全部外れているのに8言語で検索して訳も出るため）。画面は検索ページの URL を `index-table.ts` の `searchUrl(query, langs)` だけで作り（`search.ts` が出す）、`searchUrl()` がいつも `lang` を書く（URL の作り方をテストのある1か所にまとめるため）。`searchParams.get('lang')` は `lang=` に `""` を返すので、`null` だけを「無い」とする（`langsFromParam()`）。`lang` の中の、画面にボタンの無い言語（`CARD_LANGS` に無いもの。ja・zh・知らない符号）は捨て、`CARD_LANGS` の順に並べ、同じ言語は1つにする（残すと画面の選択に入り、言語を切り替えるたびに URL に書き戻されるため。区切りは `-` だけで、`lang=fr,xx` は1つの知らない符号なので言語なしになる）。
74. 件数は上位50件でなく当たった slug の数（`total`）を出し、「もっと見る」は上限を50件ずつ増やして検索し直す（索引はもう読んであるので速い）。
75. 索引を先に読んでおく関数（`preloadIndex`）は作らなかった。計画の7つの関数に合わせるためで、検索・一覧・クイズの3つのページは統計の見出しが `stats()` を呼ぶので、ページを開いたときに読み込みが始まる。トップページの検索欄にフォーカスしたときに読む動きは、トップページが一覧に移るので要らない。
76. 語ページは `src/app/word/[slug]/page.tsx`（前は `[word]`）で、`generateStaticParams()` が `listSlugs()` の全部の slug を返し、`dynamicParams = false`（ほかの slug は 404。大文字の `/word/Turkey` も 404）。語ファイルは `src/lib/data.ts` が `node:fs` で読み、ビルドのときにだけ動く（Worker では読まない）。見出しは代表の意味の `form`、無ければ `en`。説明は代表の意味の `gloss_en` と、`m`・`f`・`n` の訳。前の語ページの、言語ごとの意味の説明・例文の訳・記憶術は出さない（意味の説明の訳は語ファイルに無い。例文の訳は 7章で捨てた）。
77. 語ファイルが Worker に入らないよう、`next.config.ts` の `outputFileTracingExcludes` で `./data/words/**` を全部の経路から外した。OpenNext のキャッシュは `staticAssetsIncrementalCache`（`open-next.config.ts`）で、ビルドで作った語ページを静的なファイル（`cdn-cgi/_next_cache`）として配る。
78. `NEXT_OUTPUT=export` のときだけ `next.config.ts` が `output: 'export'` にする（切り替えるかは PR 7）。export のために `src/app/sitemap.ts` に `dynamic = 'force-static'` を足した（無いと export が落ちる）。sitemap には語ページを全部入れ、`lastModified` は付けない（語ファイルの更新日をビルドで知る方法が無いため。トップ・検索・クイズ・about の4つは前のまま）。
79. `handler.mjs` は prerender-manifest を埋め込むので、約 3.7 MB から約 7.0 MB（gzip 約 971 KB）に増えた（8.4）。語が増えると増えるので、`app.yml` が毎回大きさを出す。
80. `.github/workflows/app.yml` は `npm run build` のあとに `npx opennextjs-cloudflare build` も動かす（Next のビルドが2回になる）。`opennextjs-cloudflare build` は standalone の出力が要り、`npm run build` の出力を使い回せないため。CI の時間より、Worker の大きさとファイルの数を毎回見ることを取った。デプロイはしない。
81. `package.json` に `predev`・`pretypecheck` を足し、`build-data` と同じコマンドにした（`src/generated/data-manifest.ts` が無いと `next dev` と `tsc` が落ちるため）。
82. next-intl を外した（どこからも使っておらず、`npm ci` が peer の不一致で落ちる原因だった）。あわせて next-intl のための `src/middleware.ts` と、`public/messages/` の写しだった `src/i18n/messages/` を消した。lock の変更は消すだけで、ほかに残る変更はルートの項目と、`typescript` の `devOptional` が `dev` になったこと（next-intl が `typescript` を optional な peer にしていたため）。
83. 記憶術は全部消した（カードの記憶術と開く動き、語ページ、型、`/api/memory-tricks`、`db.ts` の関数、文書）。about の11言語の文章に残る記憶術の説明は #9 で直す。
84. HTTP の API（`src/app/api/` の9つの経路）と `src/lib/db.ts`・`src/lib/api.ts`・`env.d.ts` を消し、`public/robots.txt` の `Disallow: /api/` も外した。D1・KV の設定（`wrangler.jsonc`）は PR 7 まで残す。
85. クイズは `mf` と複数形だけの名詞を出さない（3.4）。選択肢の作り方（正解とほかの2つの性。fr などでも `n` が出る）は前のままで、PR 6 で直す。
86. `buildTable()` は `version` のほかに、`langs` が `INDEX_LANGS` と同じ順・同じ数であることと、`norm` の各欄が `0` か文字列であることを確かめ、違えば投げる（8.3）。列の言語がずれた索引を黙って読むと訳と性が別の言語の列になり、`norm` の欄の `null` などは検索キーに入って検索で TypeError になるため。行の中の文字列の型までは見ない。
87. `listSlugs()` は、`data/words/` の中に語ファイルでない物（`{slug の先頭1文字}/{slug}.json` の場所でない物、slug が 2章の形に合わない物、`.json` でないファイル、ディレクトリ、`words` の直下のファイル、シンボリックリンク）があれば、その物のパスを書いて投げる（ビルドが止まる）。黙って飛ばすと語ページが欠けても気づかず、違う場所の同じ名前を拾うと同じ slug が2つ `generateStaticParams()` に渡るため。普通は prebuild の `build-data.ts` が先に止める。`readWord()` は語ファイルを JSON として読めなければ、そのパスを書いて投げる（`null` にすると壊れた語が 404 になって気づかない）。
88. `src/app/sitemap.ts` は `import type { MetadataRoute } from 'next'` と、`.ts` まで書いた相対パスの `../lib/data.ts` だけを import する。Node のテストが本物の `sitemap.ts` を直接 import して `sitemap()` を呼ぶため（CI のデータのジョブには `node_modules` が無い）。`dynamic = 'force-static'` は残す（78.）。
89. 索引の読み込みの決めごと（Promise を1つ覚える・失敗したら捨てる・manifest の版を比べる）を `src/lib/index-table.ts` の `createIndexLoader(fetchIndex, manifestVersion)` に移した（8.3）。`search.ts` は `fetch(INDEX_URL)` と HTTP のエラーの確かめを `fetchIndex` として、`MANIFEST_INDEX_VERSION` と一緒に渡すだけ。`search.ts` は生成物の manifest を import するので Node のテストが直接読めず、決めごとにテストが無いまま残るため。`createIndexLoader` は偽の `fetchIndex` で直接試し、`search.ts` の配線は写しで試す。
90. 語ページの metadata（タイトル・説明・キーワード・og）を作る部分を `src/lib/data.ts` の `wordMetadata(word)` に移し、`page.tsx` はそれを返すだけにした。og:url は slug（`en` の空白を `_` にしたもの。`slugOf()`）で作る（見出しの表記の `/word/America` は `dynamicParams = false` で 404 になる）。説明とキーワードの言語の順は `META_LANGS`（ar fr de hi it pt ru es。画面の `SUPPORTED_LANGUAGES` と一覧のカードの `CARD_LANGS` と同じ）。`data.ts` は `next` を import しないので、返す型 `WordMetadata` は Next の `Metadata` に入る形だけを書いた。サイトの URL は `SITE_URL` にまとめ、sitemap も使う。

PR 6（意味の表示）で決めた細部。

91. 索引の形は変えない（`INDEX_VERSION` は 1 のまま、ハッシュは `c7b27c48df` のまま）。索引の行は1行1意味で、意味の id・行の英語の表記・性の符号（`mf`・`+pl`・`pl` を含む）・ja・zh の見出し訳がもうあり、`searchTable()` は訳語の当たりで当たった意味の行をもう返していた。無いのは `gloss_en` だけで、大きさのために入れない（設計第2版 5章）。カードは `gloss_en` を出さず、意味の違いは「別の意味」の印（93.）と語ページへのリンク（94.）で示す。
92. カードと語ページの訳は、訳語が空の言語だけを落とし、通性 `mf` と複数形だけの名詞も出す（PR 5 までは `m`・`f`・`n` だけで、複数形だけの名詞の14語（de 7・ru 7）の訳を1つずつ落としていた）。`CardTranslation` の `gender` は `"m" | "f" | "n" | "mf" | null`（`null` は de・ru の性の無い複数形）で、`pluralOnly: boolean` を足した。性の符号を分けるのは `index-table.ts` の `parseGenderCode(code)`（`""` と知らない符号は `null`）。訳の1行は `src/components/TranslationCard.tsx` の1つの部品にし、検索・一覧のカードと語ページの両方が使う。`mf` は性の背景を無彩色にし、記号 `⚥` と文字の「通性」を出す。複数形だけの名詞は訳語の横に「複数形のみ」と出す。de・ru の性の無い複数形は背景を無彩色にし、記号を出さない。色や画像の作り込みは #9。`wordMetadata()` の訳にも `mf` と複数形を入れた。
93. `Card` に `rep`（代表の意味の行か）と `ja`・`zh`（行の見出し訳。無ければ `""`）を足した。検索で代表でない意味に当たったとき、カードの見出しは行の英語の表記（`form`、無ければ `en`）のまま、横に小さく「別の意味」と出す。カードに意味の番号は出さない（語ページの番号は並べた順で、id とは違うことがあるため）。英語の表記で当たったときは今と同じく代表の意味の行（`rep: true`）。
94. 語ページへのリンク先は `index-table.ts` の `wordHref(slug, id, rep)` だけで作る（代表なら `/word/{slug}`、ほかは `/word/{slug}#s{id}`。`search.ts` も出す）。検索・一覧のカードは英語の見出しを `<Link href={wordHref(...)} prefetch={false}>` にする（一覧も `SearchResults` を使う）。`next/link` は本番で画面に入ったリンクの先を先読みし、検索結果の50枚で語ページの RSC（1つ約 7.8 KB）を約 390 KB 読むため。クイズの結果の一覧は各行を `/word/{slug}` へのリンクにし、`QuizQuestion` に `slug`・`senseId` を足した。どれも同じタブで開く。
95. 語ページは意味を「代表の意味が先、残りは id の昇順」（7.）に全部出し、並べた順に 1. 2. と番号を付け、各意味の場所に `id="s{id}"` を付ける（`word-view.ts` の `orderedSenses()`）。
96. 意味の見出しは、UI の言語が ja・zh で `tr.ja.word`・`tr.zh.word` があれば見出し訳にし、下に `gloss_en` を出す。無ければ `gloss_en` を見出しにする（同じ文を2回出さない。`senseHeading(sense, locale)`）。見出し訳を選ぶ規則は `labelFor(locale, ja, zh)` の1つで、カードの見出し訳もこれを使う。UI の言語はブラウザで決まるので、静的な HTML には英語の見出しが入り、文言を読んだあとに切り替わる。意味の英語の表記（`form`、無ければ `en`）がページの見出し（`headingOf()`）と違えば番号の横に出す（turkey の意味2の Turkey。`senseForm()`）。検索・一覧のカードでも、UI の言語が ja・zh で行に見出し訳があれば英語の見出しの下に出す。ほかの UI の言語では見出し訳を出さない（3.2）。
97. ★代表の意味の印は、意味が2つ以上の語にだけ出す（`showRepMark()`。設計第2版 6章の図は意味が1つでも印があるが、今は 4,592語全部の意味が1つで、全部に同じ印が出ても意味が無いため）。
98. 語ページの訳は意味ごとに `CARD_LANGS` と同じ順の8言語（`word-view.ts` の `WORD_LANGS`。`data.ts` の `META_LANGS` も同じもの）で、`mf` と複数形も出す。音声とコピーのボタンは今のまま。ja・zh は見出しにだけ使い、訳の行には出さない（`senseTranslations()`）。`example_en` は意味ごとに出す。`draft_senses` は意味の後ろに「意味の候補（未整理）」として小さく並べる。訳の言語の説明文・例文（`tr.{lang}.gloss`・`example`）と ja・zh の `gloss` は、今のデータに1つも無いので出さない（#10 で書き始めてから）。
99. `retired` の意味は出さない。`merged_into` がある id は、まとめ先の意味の場所に空の `<span id="s{id}">` を置き、無い id（とまとめ先が `senses` に無い id）は意味の一覧の先頭に置く（3.8。JS は使わない。`retiredAnchors()`）。どの場所でも id の昇順に置き、今の意味の id と同じ id の記録は飛ばす（同じ `id="s{n}"` が2つできないように。E09 が止めるが、語ページは壊れない）。
100. status は訳ごとには出さない（今は全部が `legacy` で、全部の訳に印が付くだけになるため）。出す意味の訳に `legacy` が1つでもあれば、ページに1行だけ「この語の訳は旧データから移したもので、まだ確かめていません」と出す（`hasLegacy()`）。
101. 語ページの組み立ての部品を新しい `src/lib/word-view.ts` に置き（`node:` と `'@/'` を使わない純粋な関数）、`data.ts` の `repSense()`・`headingOf()`・`slugOf()` もここに移した。`data.ts` は `./word-view.ts` を import して3つをそのまま出す（AW-04 に `./word-view.ts` を足した）。`'use client'` の語ページ（`WordPageClient.tsx`）は `data.ts`（`node:fs`）に届いてはいけない（AW-05）ので、部品を分けた。`word-view.ts` は `index-table.ts` の型だけを使い、語ページから索引の部品に届かない（AW-06）。
102. 検索に ja・zh の見出し訳で探すボタンを足した。`index-table.ts` の `SEARCH_LANGS`（`CARD_LANGS` のあとに `ja`・`zh`）がボタンの順で、名前は `src/types/index.ts` の `LABEL_LANGUAGES`（Japanese・Chinese）。`langsFromParam()` は `SEARCH_LANGS` に無い符号を捨てて `SEARCH_LANGS` の順に並べ、`lang` が無いときは10言語全部にする（73. の「全部の言語」に合わせた）。区切りは `-` のまま、`lang=` は英語だけのまま。`CARD_LANGS` と `SUPPORTED_LANGUAGES` は8言語のまま（カード・一覧・クイズが使う）。見出し訳は今 0 なので、検索の結果は今は変わらない。ja のかなでの検索（8.2 の `kana`）はまだ。
103. クイズの選択肢を言語の性に合わせた: `index-table.ts` の `QUIZ_GENDERS` は fr・es・it・pt・ar・hi が `m`・`f`、de・ru が `m`・`f`・`n`（3.4 の使える値から `mf` を除いたもの）。選択肢は乱数で並べず、いつも `m`・`f`・`n` の順にする（ボタンの場所が毎回同じになり、テストも決まる）。乱数は問題を選ぶのにだけ使う。`mf` と複数形だけの名詞を問題にしないのは今のまま（85.）。その言語の `QUIZ_GENDERS` に無い性（fr の欄の `n` など、壊れた行）の訳も問題にしない（正解がいつも選択肢にある）。代表でない意味は問題にしない。
104. 語ページが呼んでいた `common.back`・`word.translations`・`word.example` のキーが11言語の `public/messages/*.json` のどれにも無く、`t()` はキーが無いとキーの文字列を返すので画面に `common.back` と出ていた。抜けていた3つと、新しい `word.representative`・`word.senseCandidates`・`word.unsorted`・`word.legacyNote`・`search.otherSense`・`gender.common`・`gender.pluralOnly` を11言語に足した。語ページと訳の1行は、文言を読む前は英語を出す（静的な HTML にキーの文字列を入れない）。前からほかのページの静的な HTML にもキーの文字列が出ていた（ヘッダーのボタンの `title` の `common.changeLanguage`・`audio.selectVoiceGender`、カードのボタンの `audio.play`・`copy.copy`、クイズの最初の画面の `quiz.title` など3つ、about の本文の `about.*` 全部）ので、同じように文言を読む前は英語にした（`tr(key, 英語)`。about は文が長いので英語を写さず、about のページだけ `en.json` を束ねて引く）。検索の「別の意味」の印も同じ。de の「通性」は `Utrum`（スウェーデン語などの男性と女性が1つになった性を指す）をやめ、`Maskulin oder Feminin` にした（ほかの言語の訳語は、その言語の文法で同じ語が男性にも女性にもなる名詞を指す言い方なので、そのまま）。語ページの★は読み上げない（`aria-hidden`。読み上げは `sr-only` の文だけ）。
105. フォントを自分で配ること（`next/font/local` では Google の文字の範囲ごとの分け方を写せない）は PR 6 に入れず、kako-jun の了承を取ってから別の小さな PR で行う。about の11言語の文章に残る記憶術の説明、見た目の作り込み（`mf` の色や画像、★の印、番号の見せ方、クイズの国旗と英語のままの「Select Language」）は #9、デプロイと D1・KV の撤去は PR 7。
106. `.github/workflows/app.yml` は `next build` のあとに「静的な HTML の検査」の手順で `scripts/check-built-html.ts`（`npm run check-built-html`。npm の依存なし）を動かす。ソースの文字を見るテスト（`app-wiring.test.ts`）では分からない本物の出力を、`.next/server/app/` の全部の HTML で確かめる（104.・95.・97.・99. を守る）。(1) `public/messages/en.json` のキー（`a.b` の形）と同じ見える文字（タグの間の文字。`<script>`・`<style>` の中身は見える文字ではないので除く）や属性の値が無い。(2) 語ページ（`word/{slug}.html`）が語ファイルごとにあり、意味の `<section id="s{id}">` の id の集まりが語ファイルの意味の id と同じ。(3) 消した意味の `<span id="s{id}">` の集まりが `retired` のうち今の意味に無い id と同じ。(4) ★は意味が2つ以上の語だけで、代表の意味の `<section>` の中に1つ。終了コードは 0（問題なし）・1（問題がある。全部を出してから止める）・2（引数の誤り・ディレクトリが無い）。本物のデータには今、意味が2つ以上の語も `retired` も無いので、(3) と (4) の★の場所の検査は CI では動いていない（fixture のテスト CH-03・CH-04 とソースのテスト AW-13・AW-16 が守る。#10 で語が入ると動く）。
107. 文言を読む前は英語を出す包み（`tr`。about は `enText`）は、`TranslationsContext` の `isReady` を見る。`isReady` は文言を一度でも読めたら `true` になり、そのあとは `false` に戻らない（最初の読み込みに失敗したときは `false` のままで、英語を出し続ける）。`isLoading` は言語を切り替えて読んでいるあいだも `true` になるので、`isLoading` を見ると切り替えのたびに「前の言語 → 英語 → 次の言語」と英語が一瞬出ていた。`isReady` なら切り替えのあいだは前の言語のまま。サーバーで作るときとブラウザの最初の描画では `isReady` は `false` なので、静的な HTML は英語のままで hydration のずれも無い。ヘッダーの副題と検索・一覧の文言の束（`translations`）も同じく `isReady` を見る。

PR 8（#10 の作業の仕組み）で決めた細部。仕様は11章。

108. verify でエージェントが `ok` と答えた訳は `filled` にする（`reviewed` にしない）。`fix` も `filled`。`reviewed` は人が確かめたときだけ（3.5）。`ok` を `filled` にするのは PR 8 の推奨で、kako-jun が決めたことではない。PR 9 で語ファイルに書く前に kako-jun に再確認する。エージェントの確認と人の確認を、あとで見分けられるようにするため。
109. タスクのキーは、訳に `:{lang}` を付けた `{slug}#{id}:{lang}`、意味の候補に `{slug}~{n}` を使う（3.8・11.1）。設計第2版 7章の例 `bank#2` に言語を付けるのは、8言語をまとめた verify で1つの意味の8つの訳のキーが重ならないようにするため。`~{n}` は作ったときの位置で、`apply.py` は作ったときの文字列で当てる（同じ語の別の候補を先に昇格させて位置がずれても、正しい候補に当たる）。
110. 結果の一部の項目を却下しても、ほかの項目は書く。全部を止めるのは、キーの集まりがタスクと違うとき（T04）と、外側の形・タスクの状態の誤り（T01〜T03）だけ。1つの誤りで50語の作業を無駄にしないため（設計第2版 7章）。却下した項目と `skip` の項目は書かず、次の `tasks.py make` でまた選ばれる。
111. example（訳の言語の例文）は `legacy` でない訳にだけ書く。verify で訳語が変わると、`legacy` の訳語で書いた例文が合わなくなるため。gloss（訳の言語の説明文）は `gloss_en` の訳で訳語によらないので、`legacy` の訳にも書く。verify の `fix` は `gloss`・`example` を残す。
112. `apply.py` はコミットしない（1つのタスクを1つのコミットにするのは人かエージェントの手順。コミットの文の案だけを出す）。`data/words/` にコミットしていない変更（追跡していないファイルを含む）があれば書かずに止める（終了コード 2。`--allow-dirty` で外せる）。git の状態を確かめられないとき（git のリポジトリでないなど）も止める。
113. 保留（verify の `sense_problem`）は `.tasks/holds.jsonl` に1行ずつ置く（`key`・`task_id`・`note`・`at`）。保留のキーは、verify だけでなくどの種類の `make` でも選ばない（意味が混ざっている訳に説明文や例文を書かない）。人が語ファイルを直したら、その行を `holds.jsonl` から手で消す（消すための命令は作らない）。保留の一覧は PR の本文に書く。GitHub の Issue に書くのは kako-jun に言われたときだけ。
114. 長さの上限は、訳語 40文字（今の最大は ru の 26）、見出し訳 12文字、訳の言語の文 300文字、英語の文 250文字（今の `gloss_en` の最大は 212、`example_en` は 159）。NFC にしてから数える。
115. `tasks.py make` が選ばないのは、同じ種類の開いているタスクのキーと、保留のキー。違う種類の開いているタスクにある同じキーは選ぶ（例 gloss fr のタスクが開いていても、同じ `bank#1:fr` を verify fr で選ぶ）。書く欄が違い、作ったときの欄の値（120.）も互いの欄を見ないので、どちらを先に書いても古くならない。word_gender・label（訳が無い）と gloss・example（訳がある）、verify（`legacy`）と example（`legacy` でない）は、もともと対象が重ならない。senses は、同じ種類の開いているタスクにある「同じ語の同じ候補の文字列」を選ばない。
116. `in.json` の `items` は、senses と example_en ではキーごとに1個、訳の種類（verify・word_gender・label・gloss・example）では意味ごとに1個にし、意味の欄（`sense`・`en`・`form`・`gloss_en`・`example_en`）を1回だけ書き、言語ごとの訳を `tr.{lang}` に置く（`tr.{lang}.key` が結果のキー）。8言語をまとめた verify で意味の欄を8回繰り返さないため。結果で返すキーの一覧は `keys` に別に持つ。verify には語の `draft_senses` も入れる（意味が混ざっているかを見るため）。`example_en` はある意味では全部の種類に入れる（意味を見分ける手がかりになるため。example_en は書く欄なので入れない）。組 A の先頭50語での `items` の大きさ（空白を詰めた UTF-8）は、senses 9,414 バイト（59個）、verify fr 12,644、verify gl8 33,913（400キー）、label ja 9,903、example_en 3,621、gloss fr 11,414。`in.json` のファイルは、これに決まりの文・結果の schema・`keys` を足して字下げした約2倍。
117. タスクの id の言語の欄は、訳の種類では言語コード（verify の8言語まとめは `gl8`）、言語を持たない senses・example_en では `en`。
118. 結果の schema（`data/schema/tasks/result.schema.json`）は文字列の型だけを決め、空・前後の空白・文字の種類・長さは `apply.py` の R03〜R05 が分かりやすい理由で出す。根の schema は外側の形だけ（T03）。種類ごとの形は `$defs` の種類の名前（senses と verify は `action`・`verdict` ごとの `$defs` の `oneOf`）で、`tasklib.kind_schema(kind, task_id)` が `$defs` のうち要るものだけを集めて種類ごとの schema を組み立て、`in.json` の `result_schema` に入れる。`gender` の値の集まりは `word.schema.json` の `trMF`・`trMFN` を合わせたもの（`m`・`f`・`n`・`mf`）で、言語ごとの値は R02 が `word.schema.json` から引く。
119. `fix` と word_gender の `plural_only` は書いたとおりにする（書かなければ消す）。de・ru の `plural_only` で `gender` を書くと警告 W05 が増えるので R07 で却下する。
120. 「作ったときの欄の値」（`{id}.task.json` の `snapshots`）は種類ごとに: senses は候補の文字列、example_en は `gloss_en` と `example_en`、word_gender・label は `gloss_en` と訳（無いこと）、gloss は `gloss_en` と `gloss`、example は `example_en`・訳語・性・`plural_only`・`legacy` かどうか・`example`、verify は `gloss_en`・訳語・性・`plural_only`・`status`。`apply.py` は今の値で同じものを作り、違えば R06（意味や訳が無くなったときも R06）。
121. R07 は、項目を当てた語が `word.schema.json`・E06〜E14 に合わないとき、警告 W02〜W06 が増えるとき、senses の新しい `gloss_en` が今ある意味の `gloss_en` と同じとき。W01（全部の語を横断する同形異性語の疑い）は増えても却下せず注記にする。W07（`form` と `legacy`）は verify で減るだけなので見ない。
122. 書いたあとの検査は、変えた語ごとに D01〜D03 と同じ規則をメモリの中で確かめてから（`--base` は浅い clone で動かないので使わない）、`validate.run()` で全部の語ファイルを検査する。エラー（E・D）が1つでもあれば書いた語を全部もとのバイト列に戻し、`report.json` に `outcome: rolled_back` を書き、タスクは `open` のまま残す（直してもう一度かけるか、`tasks.py drop` で取り消す）。語ファイルは同じディレクトリの一時ファイルに書いてから名前を変える。
123. `--dry-run` は検査だけをして、語ファイル・タスクの状態・`report.json`・`holds.jsonl` のどれも書かない。ロックも取らない。書いたあとの `validate.run()` は動かさない（書いていないため）。
124. コミットの文の案は `chore(data): {種類}（{言語}）を{語の数}語に書く（{task_id}）（#10）`。
125. `tasks.py`・`apply.py` はネットワークを使わない。Anthropic の API を呼ぶ道具はリポジトリに入れない（エージェントの動かし方は freeza 側の noun-gender スキルで決める）。CI は足さない（新しいテストは今の `data.yml` の「検査スクリプトのテスト」で動く）。

## 11. #10 のタスクと apply.py

#10（データ作業）では、エージェントは語ファイルを直接書かない。`scripts/tasks.py` が「埋める語と欄」をタスクのファイルにし、エージェントは JSON を読んで JSON を返すだけにし、語ファイルに書くのは `scripts/apply.py` の1本だけにする（設計第2版 7章）。どちらも `wordlib`・`validate` を使うので `uv run --with jsonschema==4.26.0 python3 scripts/…` で動かす。共通の部品は `scripts/tasklib.py`。手順は [docs/data-pipeline.md](data-pipeline.md) の「#10 の作業の流れ」。

### 11.1 キーとファイル

- キー: 意味は `{slug}#{id}`、訳は `{slug}#{id}:{lang}`、意味の候補は `{slug}~{n}`（3.8）。
- タスクの id: `{年月日}-{時分秒}-{種類}-{言語}-{16進4桁}`（UTC。例 `20261215-093012-verify-fr-3fa9`。言語の欄は 117.）。`{id}.task.json` を排他で作る（`O_EXCL`）ので、同じ id は2つできない。
- `.tasks/` のファイル（git に入れない。`.gitignore` の `/.tasks/`）:

| ファイル | 書く | 読む | 中身 |
|---|---|---|---|
| `{id}.task.json` | `tasks.py`・`apply.py` | `tasks.py`・`apply.py` | `task_id`・`kind`・`langs`・`created`・作ったときの `head`（`git rev-parse HEAD`）・`state`（`open`・`applied`・`dropped`）・`keys`（順）・`snapshots`（キーごとの作ったときの欄の値。120.） |
| `{id}.in.json` | `tasks.py` | エージェント | `task_id`・`kind`・`langs`・`rules`（短い決まりの文。`tasklib.rules_text()`）・`result_schema`（種類ごとの結果の schema。118.）・`keys`（返すキーの全部）・`items`（116.） |
| `{id}.out.json` | エージェント | `apply.py` | 結果（11.5） |
| `{id}.report.json` | `apply.py` | 人・エージェント | `outcome`（`applied`・`rolled_back`）・受け付けたキー・却下（キー・番号・説明）・`skip`・保留・注記・変えた語ファイル・コミットの文の案 |
| `holds.jsonl` | `apply.py` | `tasks.py`・人 | 保留（113.） |
| `.lock` | `apply.py` | `apply.py` | 動いている `apply.py` のプロセス番号（終われば消す） |

### 11.2 種類

結果の1個はどれも `key` を持つ。どの種類でも `{"key": …, "skip": "理由"}` を返してよい（何も書かず、次の `make` でまた選ばれる）。`status` は結果に書けず、`apply.py` が決める。

| 種類 | 言語 | 対象（今のデータで「まだ要る」もの） | エージェントが読むもの | 結果の欄 | 書く先と status |
|---|---|---|---|---|---|
| senses | なし | `draft_senses` の1個 | `en`・今の意味（`id`・`form`・`gloss_en`）・候補 `draft` | `action`（`promote`・`discard`）、`promote` のとき `gloss_en`（任意） | 3.6 |
| verify | 性のある8言語の1つか `gl8` | `status: legacy` の訳 | `en`・`form`・`gloss_en`・`example_en`・`draft_senses`・今の訳語と性 | `verdict`（`ok`・`fix`・`sense_problem`）、`fix` のとき `word`・`gender`・`plural_only`、`sense_problem` のとき `note` | `ok`: status を `filled` に。`fix`: 訳語・性・`plural_only` を置き換えて `filled`。`sense_problem`: 書かずに保留（113.） |
| word_gender | 性のある8言語の1つ | 訳の無い意味と言語 | `en`・`form`・`gloss_en`・`example_en` | `word`・`gender`・`plural_only`（任意） | 新しい `tr.{lang}`、`filled` |
| label | ja・zh | 訳の無い意味と言語 | 同上 | `word` | 新しい `tr.{lang}`、`filled` |
| example_en | なし | `example_en` の無い意味 | `en`・`form`・`gloss_en` | `example_en` | `senses[].example_en` |
| gloss | 10言語の1つ | `tr.{lang}` があり `gloss` が無い | `en`・`form`・`gloss_en`・`example_en`・訳語と性 | `gloss` | `tr.{lang}.gloss`。status は変えない |
| example | 10言語の1つ | `example_en` があり、`tr.{lang}` が `legacy` でなく、`example` が無い | `en`・`form`・`gloss_en`・`example_en`・訳語と性 | `example` | `tr.{lang}.example`。status は変えない |

作業の順序（`tasks.py make` が語を選ぶ順。設計 9章）: 組 A → 組 B → 組 C、組の中は slug の順。組は `make` のたびに今のデータで決め直す（`tasklib.groups()`）。

- 組 A: W01 の組に関わる語（判定は `validate.gender_conflicts()` と同じ）・`form` を持つ語・W03 の語・W04 の語。PR 8 の時点で 175語（先頭は america・american・april・ash・asia）。
- 組 B: 組 A のほかで `draft_senses` がある語（1,942語）。
- 組 C: 残り（2,475語）。

1つの語の中の種類の順は senses → verify → word_gender → label → example_en → gloss → example を勧める。`tasks.py` が強制するのは「訳があってから gloss」「`legacy` でなくなってから example」だけ（対象の決め方による）。

### 11.3 tasks.py

```bash
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind verify --lang fr --limit 50
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind verify --lang gl8      # 性のある8言語まとめて
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind senses --slug bank,ash  # 語を名指し
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py list                               # 開いているタスクと保留
uv run --with jsonschema==4.26.0 python3 scripts/tasks.py drop 20261215-093012-verify-fr-3fa9 # 取り消してキーを空ける
```

- `make`: `--limit` は語の数（既定 50。1つの語に対象のキーがいくつあっても1語と数える）。`--lang` は訳の種類でだけ書く（senses・example_en では書かない）。同じ種類の開いているタスクのキーと保留のキーは選ばない（115.）。作るものが0なら何も書かずに終了コード 0 でそう出す。
- 終了コード: 0（できた・作るものが無い）、2（引数の誤り・語ファイルを読めない・タスクが無い・もう `open` でないタスクの `drop`）。
- `--root` でリポジトリの根を変えられる（テスト用。`.tasks/` は根の下）。

### 11.4 apply.py の検査

```bash
uv run --with jsonschema==4.26.0 python3 scripts/apply.py .tasks/{id}.out.json
uv run --with jsonschema==4.26.0 python3 scripts/apply.py --dry-run .tasks/{id}.out.json   # 検査だけ（123.）
```

1. タスク全体の検査。当たれば何も書かずに終了コード 1。
   - T03: 結果が JSON として読めない（読み方は語ファイルと同じ `wordlib.parse()`。同じキーが2回・NaN も止める）か、外側の形（`task_id` と `items` の配列、各項目に文字列の `key`）が違う（`result.schema.json` の根）。
   - T01: `task_id` を発行していない（`.tasks/{task_id}.task.json` が無い）。
   - T02: タスクがもう `applied` か `dropped`。
   - T04: キーの集まりがタスクと完全に同じでない。足りない・余分・2回以上を全部出す。
2. 前提の検査。当たれば何も書かずに終了コード 2。実装の順はロック→T の検査→前提（ロックを先に取るのは、T の検査と書き込みの間に別の `apply.py` が入らないようにするため）。強制終了で `.tasks/.lock` が残ったら手で消す。
   - ほかの `apply.py` が動いている（`.tasks/.lock`）。
   - `validate.py` にエラー（E・D）がある、`data/words/` にコミットしていない変更がある（112.）。
3. 項目ごとの検査。`keys` の順に、メモリの中の語に1つずつ当てる。当たった項目だけを却下し、ほかは書く。
   - R01: 項目が種類の結果の形（`result.schema.json` の種類ごとの `$defs`）に合わない。許されない欄がある・型が違う・`action`・`verdict` が無いか知らない値。
   - R02: 性の値が訳の言語で使えない（`word.schema.json` の `trMF`・`trMFN` から引く）。`gender` が要るのに無い（`gender` を省けるのは de・ru の `plural_only` だけ）。
   - R03: 空・前後の空白・改行・タブ・制御文字（`word.schema.json` の `text` と同じ。値は NFC に直してから見る）。
   - R04: 文字の種類が言語に合わない・冠詞で始まる・de が小文字で始まる・senses の `gloss_en` が大文字で始まらない（11.5）。
   - R05: 長さ（114.）。
   - R06: 書く先がもう空でない・変わった（タスクを作ったあとで、同じ欄が埋まった・verify の訳が `legacy` でなくなった・senses の候補の文字列が無くなったなど。120.）。上書きしない。
   - R07: 項目を当てた語が `word.schema.json`・E06〜E14 に合わない、警告 W02〜W06 が増える、senses の新しい `gloss_en` が今ある意味の `gloss_en` と同じ（121.）。
4. 変わった語を `canonicalize()` で書く（122.）。
5. 書いたあとの検査（122.）。エラーがあれば全部戻して終了コード 1。
6. タスクを `applied` にし、`{id}.report.json` を書き、保留を `holds.jsonl` に足す。受け付けた数・却下の数（番号ごと）・`skip`・保留・W01 が増えた組（注記）とコミットの文の案を出す。

- 却下の1行は `validate.py` と同じ形の `{キー}: {番号}: {説明}`（日本語）。
- 終了コード: 0（全部受け付けた。`skip` と保留は却下でない）、1（T01〜T04・却下した項目がある（受け付けた項目は書いた）・書いたあとの検査で戻した）、2（前提が満たされない）。
- 何度動かしても同じになる: `make` は今のデータで「まだ要るもの」だけを選ぶので、書いた項目は2度と出ない。同じ結果を2回かけると T02 で止まる。

### 11.5 文字の規則

`apply.py` ではエラー（R03〜R05）。規則は `tasklib.py` の `text_problem()`・`check_word()`・`check_label()`・`check_sentence()`・`check_english()` にあり、決まりの文（`rules_text()`）も同じ値から作る。

- どの欄も: 空でない・前後に空白が無い・改行・タブ・制御文字・目に見えない文字が無い（R03）。
- 訳語（word_gender・verify の `fix`）: 1文字ずつ `validate.char_ok()`（W04 の判定。半角空白・ハイフン・アポストロフィを許し、数字と記号を許さない）。de は大文字で始まる。fr・de・es・it・pt は冠詞（fr `le `・`la `・`les `・`l'`・`un `・`une `・`des `、de `der `・`die `・`das `・`den `・`dem `・`des `・`ein `・`eine `、es `el `・`la `・`los `・`las `・`un `・`una `・`unos `・`unas `、it `il `・`lo `・`la `・`i `・`gli `・`le `・`l'`・`un `・`uno `・`una `・`un'`、pt `o `・`a `・`os `・`as `・`um `・`uma `・`uns `・`umas `。大文字小文字を区別しない）で始まらない。ar の `ال` は止めない（冠詞を外せない語がある）。今の 36,736個の訳語でこの検査に落ちるのは bulgogi の ru（ラテン文字）の1つだけ。冠詞付きの固有名詞（es の El Salvador 等）は冠詞検査で却下されるので、skip にして人が直す。
- 見出し訳（label）: ja・zh の `char_ok()`（ja は漢字・かな・ー・々・ヶ・中黒、zh は漢字・中黒）。
- 訳の言語の文（gloss・example）: 訳の言語の文字（`char_ok()`）・ASCII の数字・言語ごとの句読点だけで、訳の言語の文字を1つ以上含む。句読点は、fr・de・it・pt・ru が `. , ; : ! ? ( ) " « » “ ” „ ‘ ’ – — …`、es はそれに `¿ ¡`、ar が `، ؛ ؟ . ! ( ) « »` とアラビア数字 U+0660〜U+0669、hi が `। ॥ , . ? ! ( ) "` とデーヴァナーガリーの数字 U+0966〜U+096F、ja が `。、「」『』（）！？…` と全角数字、zh が `。，、；：！？「」“”（）《》…` と全角数字。ru・ar・hi・ja・zh の文のラテン文字は却下する（試しの50語で却下の数を見て緩めるか決める）。
- 英語の文（example_en・senses の `gloss_en`）: ASCII の英数字・半角空白・`. , ' - ( ) ? ! : ; "` と、アクセント付きのラテン文字（今の `é`・`œ` のため）。senses の `gloss_en` は大文字で始まる。`example_en` が見出し語を含まない（W02）と、`gloss_en` が見出し語を含む（W03）は R07。

### 11.6 結果の形と例

```json
{
  "task_id": "20261215-093012-verify-gl8-3fa9",
  "items": [
    { "key": "bank#1:fr", "verdict": "ok" },
    { "key": "people#1:de", "verdict": "fix", "word": "Leute", "plural_only": true },
    { "key": "turkey#1:fr", "verdict": "sense_problem", "note": "gloss_en は鳥、form は国の表記で、意味が混ざっている" },
    { "key": "bank#1:hi", "skip": "性を決められない" }
  ]
}
```

- 形の定義は `data/schema/tasks/result.schema.json`（118.）。種類ごとの正しい例は `data/schema/tasks/examples/{種類}.json`、正しくない例は `data/schema/tasks/examples/invalid/{種類}-{何が違うか}.json`。どの例も `task_id` から種類が決まり、正しい例は `tasklib.kind_schema(種類)` に合い、正しくない例は合わない。
- 語ファイルの例（`data/schema/examples/`）とは別のディレクトリに置く（`check_schema_examples.py` は語ファイルの例だけを読む）。
