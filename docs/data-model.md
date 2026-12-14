# データモデル仕様（新しい正本データの形）

この文書は、noun-gender の新しい正本データ（1語1ファイルの JSON）の形と規則を決める。
設計の経緯は [Issue #8](https://github.com/kako-jun/noun-gender/issues/8)（意味を単位にする再設計）にある。
データ作業の進め方は [Issue #10](https://github.com/kako-jun/noun-gender/issues/10)、見た目は [Issue #9](https://github.com/kako-jun/noun-gender/issues/9) で扱う。

**今の状態（PR 1 の時点）**: この文書と `data/schema/word.schema.json` は仕様だけを先に入れたもの。
アプリと D1 が読んでいる生きたデータは、移行の PR（下の「実装の順序」の PR 3）が入るまで `data/*.csv` のまま。
CSV の規則は [docs/data-pipeline.md](data-pipeline.md) にある。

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
- slug は、語ファイルの `en`（英語の見出し語。小文字）の半角空白を `_` に置き換えた文字列。例 `en` が `ice cream` なら slug は `ice_cream`。今のデータに空白を含む見出し語は無い。
- slug に使える文字は `a-z`・`0-9`・`_`・`-` だけ。正規表現 `^[a-z0-9]+(?:[-_][a-z0-9]+)*$` に合うこと（先頭と末尾に `-`・`_` を置かない。`-`・`_` を2つ続けない）。
- slug は Windows の予約名（`con`・`prn`・`aux`・`nul`・`com0`〜`com9`・`lpt0`〜`lpt9`）にしない。Windows では `con.json` のように拡張子を付けても作れないため。
- slug は全部小文字なので、大文字小文字を区別しないファイルシステム（Windows・macOS の標準）でも2つのファイルがぶつからない。大文字の表記（Turkey、China など）は意味ごとの `form` に持つ（3.2）。
- ディレクトリ名は slug の先頭1文字（`a`〜`z` または `0`〜`9`）。一番多いのは `s` の 529語で、GitHub の画面が1ディレクトリに一覧を出せる 1,000件に収まる。

## 3. 語ファイルの形

形の定義は `data/schema/word.schema.json`（JSON Schema draft 2020-12）1つ。
JSON Schema で書けない規則は 5章にあり、`scripts/validate.py` が検査する。

### 3.1 語の階層

キーはこの順序で全部書く（`draft_senses` と `retired` は空の配列でも省かない）。ほかのキーは置けない。

| キー | 型 | 必須 | 意味 |
|---|---|---|---|
| `en` | 文字列 | 必須 | 英語の見出し語。小文字。正規表現 `^[a-z0-9]+(?:[ -][a-z0-9]+)*$`（単語の間は半角空白1つかハイフン1つ）。slug はここから決まる（2章） |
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
| `form` | 文字列 | 任意 | この意味の英語の表記が `en` と大文字小文字だけ違うときの表記。例 Turkey の国の意味に `"form": "Turkey"`。大文字を1つ以上含み、小文字にすると `en` と同じになる。`en` と同じ文字列は書かない |
| `gloss_en` | 文字列 | 必須 | 英語の説明文（定義）。1行 |
| `example_en` | 文字列 | 任意 | 英語の例文。1行。見出し語（`en` か `form`）を含むことが望ましい（含まないと警告 W02） |
| `tr` | オブジェクト | 必須 | 言語ごとの訳（3.3）。訳が1つも無い意味では空のオブジェクト `{}` |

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

- `mf`（通性）: 指す人によって性が変わる名詞。例 es `el artista` / `la artista`、fr `un artiste` / `une artiste`、it `il collega` / `la collega`。クイズの問題からは外す（PR 5 以降）。de の `Künstler`（女性は別の語 `Künstlerin`）のように男性形と女性形で語が変わるものは `mf` にしない。
- 複数形だけの名詞（`plural_only: true`）:
  - de と ru の複数形だけの名詞は文法上の性を持たない（例 de `Kosten`・`Leute`・`Daten`、ru `похороны`・`ворота`・`выборы`）。de と ru では `plural_only: true` のときだけ `gender` を省ける（省くのが普通。両方書くと警告 W05）。
  - fr, es, it, pt, ar, hi の複数形だけの名詞は性を持つ（例 fr `les funérailles` f、`les ciseaux` m、es `las tijeras` f）。これらの言語では `plural_only: true` でも `gender` は必須。
- 旧 CSV の `pl`（de・ru の「複数形だけ」）は `gender` の値でなくなり、`plural_only: true` に移る（7章）。
- 同じ綴りで意味によって性が違う訳語（同形異性語）は普通にある。例 fr `livre`（本 m / ポンド f）、`somme`（合計 f / うたた寝 m）、de `Kiefer`（あご m / 松 f）、es `cometa`（彗星 m / 凧 f）。意味を単位にするのは、こうした語を正しく持つため。検査は「同じ言語の同じ訳語で性が違う組」を警告（W01）に出すが、エラーにはしない。

### 3.5 status（訳の確からしさ）

`status` は「この訳語と性（ja・zh では見出し訳）が、この意味のものか」についての印。`gloss` と `example` の確からしさは表さない（必要になったら欄ごとに分ける）。

| 値 | 意味 | 付ける場面 |
|---|---|---|
| `legacy` | 旧データから移しただけ。どの意味の訳かを確かめていない | 移行（7章）が付ける。性のある8言語だけ |
| `filled` | 意味の id を見て記入した | #10 のタスク（word_gender・label など）で書いたとき |
| `reviewed` | 人が確認した | #10 の verify タスクや人の確認のあと |

移行で作る訳は、意味が1つしかない語の訳も含めて全部 `legacy`（意味が1つでも訳と意味が食い違う例がある。Polish は説明が磨き剤なのに訳はポーランド語）。

### 3.6 意味の候補（`draft_senses`）

- 旧データの `meaning_en` を `; ` で割った2つ目以降の部分（7章）。まだ意味として認めていない英語の文字列。id を持たない。
- 中身は、本物の別の意味（bank の the land alongside a river）、言い換え（boredom の tedium）、動詞（to …）が混ざっている。
- #10 の `senses` タスクで、1つずつ「意味に昇格させる」か「捨てる」かを決める。昇格させるときは `next_id` の値を新しい意味の `id` にし、`next_id` を1増やし、昇格させた文字列を `draft_senses` から消す。捨てるときは `draft_senses` から消すだけ（id を持たないので `retired` には入れない）。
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
- 語ページの URL は `/word/{slug}`。意味の位置は `/word/{slug}#s{id}`（ページ内の位置。意味ごとのページは作らない）。
- 呼び名や URL の id が `retired` にあるときは、`merged_into` があれば `merged_into` の意味、無ければ語ページの先頭を出す。

## 4. 書式（正規形）

語ファイルは次の正規形で保存する。`scripts/fmt.py` が正規形に書き直し、`scripts/fmt.py --check` が正規形でないファイルを止める（PR 2）。人が手で直してもよいが、コミットの前に `fmt.py` を通す。

- 文字コードは UTF-8。先頭に BOM を付けない。ASCII 以外の文字は `\uXXXX` に置き換えずにそのまま書く。
- 文字列は全部 Unicode の NFC（合成済みの形）にする。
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

この正規形は、キーを上の順序に並べ替えたオブジェクトを Python の `json.dumps(obj, ensure_ascii=False, indent=2) + "\n"` で書いた結果と同じ。Node の `JSON.stringify(obj, null, 2) + "\n"` でも、語ファイルで使う値（制御文字を含まない文字列・整数・`true`）なら同じバイト列になる。参照実装は `scripts/check_schema_examples.py` の `canonicalize()`。

## 5. 検査の規則

`scripts/validate.py`（PR 2）が、`data/words/` の全ファイルに対して次を検査する。
エラー（E・D）が1つでもあれば終了コード 1。警告（W）は一覧を出すだけで終了コードは 0。
番号は PR 2 のテストとメッセージで使う。

### 5.1 ファイルを読む（エラー）

- E01: UTF-8 として読めない、BOM がある、JSON として読めない、同じオブジェクトに同じキーが2回ある（JSON の読み込みでは後の値が黙って勝つので、読み込み時に止める）。
- E02: `data/schema/word.schema.json` に合わない。JSON Schema で検査するのは: キーの有無と余分なキー、型、`en` の正規表現と Windows の予約名、`form` の正規表現（大文字を1つ以上含む）、文字列が空でない・前後に空白が無い・制御文字（改行・タブを含む）と U+2028・U+2029 を含まない、`tr` の言語キー、言語ごとの `gender` の許可値、de・ru で `plural_only: true` のときだけ `gender` を省ける、ja・zh に `gender` が無い・`legacy` を使わない、`plural_only` は `true` だけ、`draft_senses` の重複、整数の下限。
- E03: 正規形（4章）でない。`fmt.py --check` と同じ判定。

### 5.2 JSON Schema で書けない規則（エラー）

- E04: ファイルの場所が `data/words/{slug[0]}/{slug}.json` でない。slug は `en` の半角空白を `_` に置き換えたもの。`data/words/` の下に、この形でないファイルやディレクトリ（`.json` 以外のファイルを含む）を置かない。
- E05: ファイル名を小文字にしたときに重なる2つのファイルがある（slug は小文字なので E04 を通れば起きないが、大文字のファイル名が紛れたときのために別に検査する）。
- E06: `senses` の中で `id` が重複している。
- E07: `senses` または `retired` の `id` が `next_id` 以上。
- E08: `rep` の値を `id` に持つ意味が `senses` に無い。
- E09: `retired` の中で `id` が重複している。または `retired` の `id` が `senses` にもある。
- E10: `retired` の `merged_into` が `senses` の `id` に無い（消えた意味や存在しない番号を指している）。`merged_into` が自分の `id` と同じ場合も含む。
- E11: `form` を小文字にした文字列が `en` と違う。または `form` が `en` と同じ。
- E12: 文字列（キーと値）が NFC でない。
- E13: 整数の欄が小数点や指数付きで書かれている（JSON Schema の `integer` は `1.0` を通すため）。Python では読み込んだ値の型が `int`（`bool` ではない）であること。
- E14: `senses` または `retired` が `id` の昇順でない（E03 と重なるが、メッセージを分かりやすくするため別に出す）。

### 5.3 変更前と比べる規則（エラー、CI だけ）

PR の検査（GitHub Actions、PR 2 で入れる）では、PR の基準のコミット（base）と PR の先頭（head）の語ファイルを比べる。手元では `validate.py --base <git の参照>` で同じ検査をする。

- D01: base の語ファイルにあった id（`senses` と `retired` の id）が、head の同じファイルの `senses` にも `retired` にも無い（id が黙って消えた）。
- D02: base の `retired` にあった id が head の `retired` に無い（`retired` の記録を消した、または `senses` に戻した）。
- D03: head の `next_id` が base の `next_id` より小さい。
- D04: base にあった語ファイルが head で消えた、または名前が変わった。語ごと消す・slug を変える手順はまだ決めていない（10章）ので、今はエラーにする。

### 5.4 警告

- W01: 同じ言語で、同じ訳語（`word` の完全一致）に違う性が付いている組（全ファイルの全意味を横断）。同形異性語（3.4）のように正しい組もあるので警告にとどめる。de・ru の `plural_only` で `gender` の無い訳は比べない。旧 CSV での実測: fr 8組、es 6、it 5、pt 3、ar 4、hi 20、de 4、ru 0。
- W02: `example_en` が見出し語を含まない。判定は「`en` を小文字にした文字列か、同じ意味の `form` を小文字にした文字列が、`example_en` を小文字にした文字列の中にある」（部分一致。複数形 boxes は box を含むので通る。mice は mouse を含まないので警告になる）。
- W03: `gloss_en` が見出し語を含む（循環定義の疑い）。判定は今の `scripts/validate.py` と同じく、`en` を単語の境界で囲んだ正規表現（大文字小文字を無視）が `gloss_en` に当たること。
- W04: 訳語の文字の種類が言語に合わない。許す文字: fr・de・es・it・pt はラテン文字（アクセント付きを含む）、ru はキリル文字、ar はアラビア文字、hi はデーヴァナーガリー、ja は漢字・ひらがな・カタカナ・長音符「ー」、zh は漢字。どの言語でも半角空白・ハイフン・アポストロフィ（`'` と `’`）・中黒は許す。旧データの実情を PR 2 で測ってから、#10 の `apply.py` ではエラーにする。
- W05: de・ru の訳で `plural_only: true` と `gender` の両方がある。
- W06: `draft_senses` の文字列が、同じ語のどれかの意味の `gloss_en` と同じ。
- W07: `form` を持つ意味に `status: legacy` の訳がある。移行直後は大文字の64語が全部当たる。Turkey（鳥と国）、China（国と磁器）、Polish（説明は磨き剤なのに訳はポーランド語）のように意味が混ざった語を、#10 の確認タスクで先に直すための一覧。

## 6. 例

例のファイルは `data/schema/examples/` にある。全部 `word.schema.json` に合い、4章の正規形で書いてある。
`uv run --with jsonschema python3 scripts/check_schema_examples.py` で、正しい例が schema に合って正規形であること、`data/schema/examples/invalid/` の正しくない例が schema に合わないことを確かめられる。

正しい例のうち、bank・america・people の3つは移行（7章）が今の CSV から作るファイルとまったく同じ中身（PR 3 のテストの期待値に使える）。
funeral・turkey・china・artist の4つは、移行のあとで #10 の作業や人の確認が進んだ状態の想像例（中身の一部は今の CSV と違う）。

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

### 6.8 正しくない例（`data/schema/examples/invalid/`）

どれも schema に合わないことを `check_schema_examples.py` が確かめる。

| ファイル | schema に合わない理由 |
|---|---|
| `fr-gender-n.json` | fr に中性 `n` は無い |
| `de-missing-gender.json` | de で `plural_only` が無いのに `gender` が無い |
| `uppercase-en.json` | `en` に大文字がある（大文字は `form` に持つ） |
| `ja-with-gender.json` | ja の訳に `gender` は置けない |
| `unknown-language.json` | `tr` に10言語以外のキー（`ko`）がある |
| `windows-reserved-name.json` | `en` が Windows の予約名 `con` |

rep・id・retired の相互関係の誤り（5.2）は schema では見つからないので、PR 2 の `validate.py` のテストで扱う。

## 7. 旧 CSV からの移行

PR 3 の1回だけのスクリプト `scripts/migrate_from_csv.py` が、旧 CSV から `data/words/` の 4,592ファイルを作る。同じ PR で旧 CSV を消す（git の履歴には残る）。

### 7.1 入力

- 使う: `data/words.csv`（`en`, `meaning_en`, `example_en`）と、性のある8言語の `data/translations_{fr,de,es,it,pt,ru,ar,hi}.csv` の `translation` と `gender`。全部タブ区切り。
- 使わない（中身を捨てる）: 全10言語の `meaning_translation`（中身があるのは fr の50件だけ）、`data/translations_ja.csv`・`data/translations_zh.csv`（中身が無い）、`data/example_translations.csv`（例文訳 1,902件。今の `example_en` と別の文の訳だった）、`data/memory_tricks_creation.csv`（記憶術）、D1 と KV の中身。

### 7.2 1語ごとの手順

`words.csv` の1行（`en` を `en0` とする）ごとに次を行う。文字数は Unicode の文字（Python の `len`）で数える。

1. `en` = `en0` を小文字にしたもの。slug = `en` の半角空白を `_` に置き換えたもの。
2. `m` = `meaning_en` の前後の空白を除いたもの。`parts0` = `m` を `"; "`（セミコロンと半角空白1つ）で割った配列。
3. 羅列型の判定。次の3つが全部成り立つ語を羅列型とする（今のデータで 707語）:
   - `m` の最後の文字が `.`
   - `parts0` の個数が3以上
   - `m` の文字数が60未満、または `parts0` のどの部分も文字数が30以下（部分は割ったままの文字列で数え、最後の部分は末尾の `.` を含めて数える）
   - 例: `broccoli: Green vegetable; tree-like vegetable; healthy vegetable; cabbage family.`、`Turkey: Large bird; country in Asia/Europe; poultry; Thanksgiving food.`
4. 末尾の `.` を取る: `m` の最後の文字が `.` で、`m` が `etc.` で終わらないときだけ、最後の `.` を1つ取る。取ったあとの文字列を `"; "` で割り、各部分の前後の空白を除いたものを `parts` とする。
5. `gloss_en` = `parts` の1つ目。
6. `draft_senses`: 羅列型なら空の配列。羅列型でなければ、`parts` の2つ目以降を順に並べ、空の文字列・`gloss_en` と同じ文字列・前に出た文字列と同じ文字列を除いたもの。大文字小文字は変えない（今のデータでは除かれるものは無く、2,014語に合計 2,166個できる）。
7. `form`: `en0` と `en` が違う（`en0` に大文字がある）ときだけ、意味1に `"form": en0` を置く（64語）。意味が混ざった語（Turkey、China、Polish など）もこのとおり機械的に作り、警告 W07 で拾って #10 で直す。
8. `example_en`: `ex` = `example_en` の前後の空白を除いたもの。`en`（小文字）が `ex` を小文字にした文字列の中にあれば `"example_en": ex` を置く（3,734語）。無ければ欄を置かない（858語。見出し語が定義文に置き換わった壊れた例文だった）。
9. `tr`: 性のある8言語それぞれについて、`translation` の前後の空白を除いた文字列 `w` が空ならキーを作らない（今のデータでは全部埋まっている）。`gender` が `m` か `f` なら `{"word": w, "gender": gender, "status": "legacy"}`。`gender` が `pl`（de と ru の 7語ずつ、計14件）なら `{"word": w, "plural_only": true, "status": "legacy"}`。`gender` が `m`・`f`・`pl` 以外（空を含む）なら移行を止めてエラーにする。ja・zh のキーは作らない。
10. 語ファイル: `{"en": en, "rep": 1, "next_id": 2, "senses": [意味1], "draft_senses": 6. の配列, "retired": []}`。意味1は `{"id": 1, "form": 7., "gloss_en": 5., "example_en": 8., "tr": 9.}`（無い欄は置かない）。
11. 4章の正規形で `data/words/{slug[0]}/{slug}.json` に書く。

### 7.3 移行の確かめ

- 移行の直後に `validate.py` が E・D なしで通ること。
- 数の期待値（今の CSV で測った値。PR 3 の説明に実測を書く）: ファイル 4,592、羅列型 707、`example_en` あり 3,734・なし 858、`form` あり 64、`draft_senses` が空でない語 2,014（合計 2,166個）、`plural_only` 14、ディレクトリごとの最大 `s` 529。整形した語ファイルの合計は約 5.8 MB（1ファイルの中央値 約 1.3 KB）。
- 6.1〜6.3 の例（bank・america・people）と、移行が作るファイルがバイト単位で同じこと。
- 警告 W01 の組の数が、5.4 に書いた旧 CSV での実測と合うこと（de は `pl` の訳が比べる対象から外れるので、数が変わったら理由を PR の説明に書く）。

### 7.4 移行で残すもの・捨てるもの（まとめ）

| 旧データ | 移行後 |
|---|---|
| `meaning_en` の左端 | 意味1の `gloss_en` |
| `meaning_en` の2つ目以降（羅列型でない語） | `draft_senses` |
| `meaning_en` の2つ目以降（羅列型の 707語） | 捨てる |
| `example_en`（見出し語を含む 3,734語） | 意味1の `example_en` |
| `example_en`（見出し語を含まない 858語） | 捨てる |
| 8言語の `translation` と `gender` | 意味1の `tr.{lang}`、全部 `legacy`。`pl` は `plural_only: true` |
| `meaning_translation`（fr の50件） | 捨てる |
| `example_translations.csv`（1,902件） | 全部捨てる |
| `memory_tricks_creation.csv` | 捨てる（記憶術の機能も PR 5 で消す） |
| D1・KV の中身 | 捨てる（D1 と KV を外すのは PR 7、kako-jun の判断） |

## 8. 検索索引

PR 4 のビルドスクリプト `scripts/build-data.ts`（Node）が、語ファイルから検索・一覧・クイズ用の索引を1つ作る。
ブラウザ内で検索する（D1 は使わない）。数字の根拠は設計レビュー（4,592語の実データで測定）による。

### 8.1 索引の中身と形

- ファイル名は `index.{hash}.json`。`{hash}` はファイルの中身（バイト列）の SHA-256 の16進数の先頭10文字。中身が変わると名前が変わるので、無期限にキャッシュしてよい（`Cache-Control: public, max-age=31536000, immutable`）。置き場所とアプリへの名前の渡し方は PR 4 で決める。
- JSON は空白を入れずに1行で書く。ASCII 以外の文字は `\uXXXX` に置き換えない。
- 形はキー付きのオブジェクトでなく配列の配列（キー付きにすると gzip 442 KiB・メモリ 4.7 MB に増えるため）。

```json
{"version":1,"langs":["fr","de","es","it","pt","ru","ar","hi","ja","zh"],"rows":[...],"norm":[...]}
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
- `norm`: `rows` と同じ順序・同じ個数の配列。各行は11個の文字列で、`rows` の 2（英語の表記）と10言語の訳語・見出し訳を、8.2 の正規化にかけたもの（英語・fr・de・es・it・pt・ru・ar・hi・ja・zh の順。訳が無い言語は `""`）。正規化はビルド時に済ませ、ブラウザでは行わない。
- 行に入れる意味: どの語でも代表の意味の行を必ず入れる。代表でない意味は、`tr` に訳が1つ以上あるときだけ行を入れる。
- 行の順序: slug の昇順（ASCII のバイト順）。同じ slug の中では代表の意味の行が先、残りは id の昇順。
- 移行の直後は全語が意味1つなので、行の数は語の数（4,592行）と同じ。
- 索引に入れないもの: `gloss_en`、例文、`draft_senses`、`gloss`・`example`、`status`（入れると gzip 381 KiB 以上に増える。語ページに埋め込むデータで足りる）。

### 8.2 文字の正規化

索引を作るとき（`norm` の各文字列）と、ブラウザで検索語を受け取るときに、同じ手順をかける。

1. Unicode の NFKD に分解する（全角英数字 `ＢＡＮＫ` → `BANK`、合字 `ﬁ` → `fi`、半角カナ `ｶﾞｽ` → `ガス` もここで揃う）。
2. 小文字にする（Python の `str.lower()`、JS の `String.prototype.toLowerCase()`）。
3. `ß` を `ss` にする。
4. 次の結合文字を消す:
   - U+0300〜U+036F（ラテン文字・キリル文字のアクセント記号）。ただし `и` の直後の U+0306 は消さない（`й` を `и` にしないため）。`ё` は `е` と U+0308 に分かれているので、ここで `е` になる。
   - アラビア文字の母音記号 U+064B〜U+065F と U+0670、引き伸ばし記号（タトウィール）U+0640。今の ar の訳語のうち14件が母音記号を含む。
   - デーヴァナーガリー（hi）の母音記号などは消さない（消すと別の語になる）。
5. NFC に合成し直す。
6. 前後の空白を除き、続いた空白を半角空白1つにする。

例:

| 入力 | 正規化の結果 |
|---|---|
| `Bank` | `bank` |
| `Ärger`、`Übel` | `arger`、`ubel` |
| `Straße`、`STRASSE` | `strasse`、`strasse` |
| `rivière` | `riviere` |
| `ёлка` | `елка` |
| `чай`、`Йогурт` | `чай`、`йогурт`（`й` は残る） |
| `ＢＡＮＫ` | `bank` |
| `بَنْك`、`كـتاب` | `بنك`、`كتاب` |
| `बैंक` | `बैंक`（変わらない） |
| `ｶﾞｽ` | `ガス` |

参照実装（Python。TS でも同じ手順を書く）:

```python
import unicodedata

def normalize(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).lower().replace("ß", "ss")
    out = []
    for ch in s:
        cp = ord(ch)
        if 0x0300 <= cp <= 0x036F:
            if cp == 0x0306 and out and out[-1] == "и":
                out.append(ch)
            continue
        if 0x064B <= cp <= 0x065F or cp == 0x0670 or cp == 0x0640:
            continue
        out.append(ch)
    return " ".join(unicodedata.normalize("NFC", "".join(out)).split())
```

ひらがなで `ぎんこう` と打っても `銀行` には当たらない。必要になったら ja の訳に任意の欄 `kana` を足す（今は作らない）。

### 8.3 検索のしかた（PR 5 の初期の動き）

- 検索は `src/lib/search.ts` の `search(query, langs, limit)` 1つに閉じ込める。画面は `search()` だけを呼ぶ（あとで中身を Worker 側の検索に差し替えても画面を変えないため）。
- 検索語を 8.2 で正規化し、空なら何も返さない。各行の `norm` の、英語の表記と、選ばれた言語（`langs`）の訳語・見出し訳について、完全一致・前方一致・部分一致を調べる。
- 並べ方: (1) 当たり方（完全一致 → 前方一致 → 部分一致）、(2) 英語の表記での当たりを訳語での当たりより先、(3) 当たった文字列が短い順、(4) slug の昇順。今の D1 の検索の順位の考え方を引き継ぐ。
- 同じ slug の行が複数当たったら、一番よい当たりの1件だけを残す。英語の表記で当たったときは代表の意味の行を出し、訳語で当たったときは当たった訳語を持つ意味の行を出す（設計第2版 6章）。
- 表示は上位50件と「もっと見る」（押すたびに50件ずつ増やす）。「a」で約 4,000件当たるが、重いのは探すことでなく描くこと。
- 索引の読み込みは遅延: 検索ページを開いたとき、またはトップページの検索欄に初めてフォーカスしたとき。語ページだけ見る人は索引を落とさない。

### 8.4 大きさの目安と切り替え条件

設計レビューが 4,592語の実データで測った数字（ja・zh の見出し訳は乱数で埋めた推定）:

| 項目 | 値 |
|---|---|
| 索引の大きさ（`norm` を除く） | 674 KiB、gzip 261 KiB、brotli 204〜260 KiB |
| ブラウザのメモリ（V8 ヒープ、読み込んで正規化した後） | 約 3.0 MB |
| 読み込み・正規化の時間 | 約 5 ms・約 7 ms（サーバー用 CPU） |
| 検索1回 | ふつうの語で 0.07〜0.3 ms、最悪（1文字の a・e）で 1.4 ms |

切り替え条件: 索引が **gzip 500 KiB** を超えるか、ブラウザのメモリが **10 MB** を超えたら（行の数でおよそ 9,000〜10,000行）、ブラウザ内の全件検索をやめ、言語ごとの分割か Worker 側の検索（有料プランが前提）に切り替える。

- `build-data.ts` は、索引の行数と gzip（レベル9）の大きさを毎回出力し、gzip が 500 KiB を超えるか行数が 9,000 を超えたら警告を出す（ビルドは止めない）。
- 警告が出たら、`node --expose-gc` で `JSON.parse` の前後に GC してヒープの差を測り、10 MB を超えるか確かめる。
- 2万語×意味3つまで育つと gzip 3.6 MB・メモリ 33〜44 MB・遅いスマホで読み込み 0.5〜1.5 秒になり、ブラウザ内検索は使えない。

## 9. 実装の順序

設計第2版 8章のとおり。

1. 仕様（この PR）: `docs/data-model.md`、`data/schema/word.schema.json`、例と `scripts/check_schema_examples.py`
2. 検査: `scripts/validate.py`・`scripts/fmt.py`・unittest、GitHub Actions の CI
3. 移行: `scripts/migrate_from_csv.py` で `data/words/` を作り、同じ PR で旧 CSV を消す。CLAUDE.md・README.md・docs/data-pipeline.md を新しい形に書き換える
4. ビルド: `scripts/build-data.ts` と prebuild。ファイル数・ビルド時間・索引の大きさを測る
5. アプリの配線: `src/lib/db.ts` → `src/lib/data.ts`、`src/lib/search.ts`、型と API。記憶術は削除
6. 意味の表示: 語ページ・検索結果・クイズ
7. デプロイと D1・KV の撤去（kako-jun の判断）
8. #10: `tasks.py` と `apply.py`
9. 穴埋めと legacy の確認を50語ずつ

## 10. この文書で決めたこと（設計第2版に書かれていなかったこと）

PR 1 で決めた細部。変えるときはこの文書と schema を同じ PR で直す。

1. `en` は小文字だけにした。大文字の表記は意味ごとの `form` にだけ持ち、語の見出しの表記は「代表の意味の `form`、無ければ `en`」とした。`en` と `form` に同じ表記を二重に持たないため。
2. slug は `en` の半角空白を `_` に置き換えたもの。`en` に `_` は書けない。
3. `draft_senses` と `retired` は空でも省かない。`tr` も訳が無ければ `{}` で省かない。
4. `tr.{lang}` は `word` が決まったときに作る（どの言語でも `word` を必須にした）。ja・zh の `status` に `legacy` は使えない。
5. `plural_only` は `true` だけ。de・ru で `plural_only` と `gender` の両方があるのは schema では許し、警告 W05 にした（設計の「省ける」に合わせた）。
6. `retired` の `merged_into` は任意（まとめ先なしで捨てた意味のため）。`retired` の記録は消さず、`senses` に戻さない。まとめ先が消えるときは `merged_into` を書き換える。
7. `senses` と `retired` は id の昇順に並べる。表示の順序は「代表の意味が先、残りは id の昇順」。
8. 書式は Python の `json.dumps(..., ensure_ascii=False, indent=2)` の出力に合わせた（設計第2版の例のような詰めた書き方ではない）。文字列は NFC。
9. 語ファイルの削除と改名は、手順を決めるまで CI でエラー（D04）。
10. 移行の細部: 羅列型の判定を3つの条件で正確に書いた（7.2 の 3.）。分割の前に末尾の `.` を1つ取る（`etc.` は除く）。意味の候補の空・重複を除く。意味の候補の大文字小文字は変えない（例 bank の候補は `the land alongside a river` のまま）。`to …` で始まる動詞の候補も機械的には捨てず、#10 の `senses` タスクに任せる（今のデータで4個）。
11. 検索の正規化に、NFKD（全角英数字・半角カナを揃える）、`й` を残す例外、アラビア文字の母音記号とタトウィールを消すことを足した。
12. 索引は「1行1意味」とし、代表でない意味は訳があるときだけ行を入れる。性の符号に `+pl`・`pl` を使う。`norm` を `rows` と別の配列に持つ。ハッシュは SHA-256 の先頭10文字。
13. 検査の番号（E01〜E14、D01〜D04、W01〜W07）と、W02〜W07 の判定方法。
