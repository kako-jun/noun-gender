# 意味を足す手順（正本）

在庫（`data/words/`）の語義を、意味ファイル（`data/meanings/mNNN.json`）と挿絵（`art/mNNN.webp`）にしていく手順。1回の実行で1束（1つの PR）を完走する。データの形は `data/schema/meaning.schema.json`、サイトの構成は [site-architecture.md](site-architecture.md)。

## 定期実行のエージェントに貼る指示文

画像を作れる環境用（挿絵待ちの仕上げと、新しい束の両方）:

> kako-jun/noun-gender の main を最新にして、docs/add-meanings.md を全文読み、その手順どおりに1束（10件）を完走してください。最初に「始める前の確認」を行い、進行中の束の PR があれば何もせず終了してください。data/pending/ に挿絵待ちがあれば先に仕上げます。CI が緑で「自分でマージする条件」を全部満たすときだけマージし、満たせないときはマージせず止めて、理由を Issue #39 に書いてください。

Claude Duet 用（画像は作れない。挿絵なしで `data/pending/` まで）:

> kako-jun/noun-gender の main を最新にして、docs/add-meanings.md を全文読み、「画像を作れない環境」の扱いで1束（10件）を完走してください。あなたは画像を作れないので、next_batch には必ず --images no を付け、意味は data/pending/ に置いたまま PR を出します。画像を描くコードを書いて代わりにしないでください。最初に「始める前の確認」を行い、進行中の束の PR があれば何もせず終了してください。CI が緑で「自分でマージする条件」を全部満たすときだけマージし、満たせないときはマージせず止めて、理由を Issue #39 に書いてください。

## 流れと置き場

| 置き場 | 中身 | サイト |
|---|---|---|
| `data/words/` | 在庫。まだ意味にしていない語義（`slug#3`＝訳のある意味、`slug#d2`＝下書き） | 出ない |
| `data/pending/` | 文章・語はできたが挿絵がまだの意味 | 出ない |
| `data/meanings/` + `art/` | 完成した意味 | 出る |
| `data/discarded.jsonl` | 意味にしないと決めた語義の記録（追記専用） | 出ない |

- 束は10件が目安（多くても30件）。
- 使った語義は在庫から消す。下書きは null に置き換える（後ろの番号がずれないように）。語義が無くなった語ファイルは消える。`source` のキーは消えた語義を指してよい（出所の記録）。
- `data/pending/` に文章・語が完成した意味を置いた時点で、その語義は在庫から消す。内容は pending に残り、元の旧データは git の履歴にある。

## 始める前の確認

```bash
git switch main && git pull
uv run python3 scripts/pipeline/open_batches.py
```

- **進行中の束があれば（終了コード 1）、何もせず終了する**。同じ語義・同じ ID を二重に使わないため。その PR の更新が24時間以上前なら、Issue #39 に「#番号が止まっている」と書いてから終了する（他の束の PR は自分で触らない）。
- 終了コード 2（`gh` が無いなど）は、同じ条件（タイトルが `meanings:`、ブランチが `meanings/`、または `data/meanings/`・`data/pending/`・`data/words/` を変える open な PR）を別の手段で確かめる。確かめられなければ始めない。
- 道具: `git`、`gh`、`uv`、Node（`.node-version`）。Python は必ず `uv run python3`。

次に、この環境で何ができるかと在庫を調べる。**束を確保する前に行う**（作れないなら PR を作らない）。

```bash
uv run python3 scripts/pipeline/check_env.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/status.py
WORK=$(mktemp -d)        # 作業ファイルはリポの外に置き、コミットしない
```

`check_env.py` の結果で分岐する。

| 出力 | 扱い |
|---|---|
| `external=no` | 性の外部データが取れない（理由が証明書の検証なら、先に下の「証明書の検証で届かないとき」を試す）。新しい束は作らず（PR も作らず）、Issue に書いて終了する |
| `codex=no` | 性の独立判定に codex を使えない。外部で性が取れない語は `checked: false` のまま（画面は「未検証」表示）。性を推測で確定しない |
| `images=no` | 「画像を作れない環境」の扱い |

`images=yes` は codex に画像生成の機能があるという意味で、生成の成功は保証しない（`check_env.py --probe-image "$WORK/probe"` で1枚作って確かめられる）。codex 以外の画像の道具を持つ環境は、`check_env.py` では判定できない。実際に1枚作れることを確かめた場合だけ `--images yes` を使い、PNG を `$WORK/raw/mNNN.png` に置いて手順5の後処理に入る。

**証明書の検証で届かないとき**: 理由が `CERTIFICATE_VERIFY_FAILED` なら、CA 証明書の指定（`SSL_CERT_FILE`）を確かめる。TLS を差し替えるネットワークの CA は Python 3.13 以降の厳格な検証で拒まれることがあり、そのときは通信する手順（`check_env.py`・`external_gender.py`）を `uv run --python 3.12 python3 …` で動かす。検証そのものは切らない。

**画像を作れない環境**（Claude Duet は画像を作れない）: `next_batch` に `--images no` を付け、手順5を飛ばし、意味は `data/pending/` に置いたまま PR を出す。画像をコード（PIL・SVG・canvas など）で描いて代わりにしない。

**作業の前に draft PR を作って束を確保する**:

```bash
git switch -c meanings/$(date +%Y%m%d-%H%M)     # 環境がブランチ名を決める場合はそのままでよい
git commit --allow-empty -m "meanings: 束の開始（#39）"
git push -u origin HEAD
gh pr create --draft --base main --title "meanings: $(date +%Y-%m-%d) の束" --body "作業中（#39）"
uv run python3 scripts/pipeline/open_batches.py --mine <作った PR の番号>
```

2つ目の `open_batches.py` が 1 なら、ほぼ同時に始めた相手がいる。自分の PR を閉じて終了する。

**コミットする成果（意味・捨てた語義の記録）が無いまま終わる場合は、理由を問わず、PR を閉じてブランチを消す**（空の draft PR が残ると以後の束がすべて止まる）。

```bash
gh pr close <番号> --delete-branch
```

## 1. 束を選ぶ

```bash
uv run --with jsonschema==4.26.0 --with wordfreq==3.1.1 python3 scripts/pipeline/next_batch.py 10 --out "$WORK/batch.json"   # 画像を作れない環境は --images no
```

出力の `type`:

- `text` — `data/pending/` の書きかけ（前の実行が途中で止まった分）。`todo` の残りを順に行う: `patch` → 手順2から、`gender` → 手順3から、`review` → 手順4。骨組みのままなら「意味にしない語義」の確認もする。
- `art` — 挿絵待ち。手順5だけ行う。
- `new` — 新しい意味。`data/pending/mNNN.json` に骨組みができる。`batch.json` に旧データの定義・例文・訳・性（参考値）が入る。

旧データの材料は、語義が在庫にある間は何度実行しても `batch.json` に付く。

順番は、残り語義の少ない語から（早く語ファイルが消える）、同数なら英語の頻度が高い語から。pending と meanings が使っている語義・ID は選ばない。

### 意味にしない語義（triage）

`new` の各件は、作る前に次のどれかに当たらないかを見る。当たれば作らず、`$WORK/triage.json` に書く。

- `not_noun` — 名詞の語義でない（形容詞・動詞など）。
- `duplicate` — 既存の意味と同じ（`of` にその ID）。同じ語の他の意味は `batch.json` の `other_senses` と、`data/meanings/`・`data/pending/` の英語の語・定義を検索して確かめる。
- `other` — その他（固有名詞だけの語義、定義が壊れている等。`note` に理由）。迷うなら捨てずに作る。

```json
[{"key":"night#d1","reason":"duplicate","of":"m068"},
 {"key":"abroad#d1","reason":"not_noun","note":"副詞の語義"}]
```

```bash
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/consume.py --triage "$WORK/triage.json"
```

記録が追記され、在庫から消え、その骨組みも消える。件数を埋めたいときは `next_batch` を残りの数でもう一度実行する（すでにある骨組みは `text` として先に出るので、その分を足した数を指定する）。

## 2. patch を書く（語・定義・例文）

[patch-rules.md](patch-rules.md) に従い、意味ごとに `$WORK/p/mNNN.json` を書く。サブエージェントが使える環境では1意味1担当で並列に任せる（渡すのは、patch-rules.md を全文読むこと・ID と意味の説明1行（除く意味があれば括弧で添える）・`WORK` の場所。起動前に指示文の置き換え漏れが無いか目で見る）。使えなければ自分で順に書く。

```bash
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/apply_patch.py $WORK/p/*.json
```

返ってきた patch は自己申告を信じず、この検査で確かめる（件数も依頼と合うか見る）。1件でも誤りがあれば何も書かれない。

## 3. 性を確定する（外部データが先 → 取れなかった語だけ独立判定）

```bash
P=scripts/pipeline
IDS=m102,m103          # この束の ID
uv run python3 $P/external_gender.py . --ids $IDS --cache $WORK/kk --out $WORK/ext.json --workers 6
uv run python3 $P/external_gender.py . --apply $WORK/ext.json          # 採用値と違う語が DIFF で出る
```

- **外部データ（kaikki＝Wiktionary、無ければ en.wiktionary の見出し）の性が採用値**。`DIFF` の語は patch の性（と冠詞・複数冠詞）を直して `apply_patch.py` から やり直す。例外は mf の規約に当たる語と、下の「`primary.json` に書く例外」だけ。
- 旧データの性と patch を書いたモデルの性は参考値で、確定の根拠にしない。
- kaikki は1語1〜2秒かかるので長い束は背景で回す。通信エラーは `error` になるので引き直す。

外部で取れなかった語（と、誤りの多い hi・ar の確認）:

```bash
uv run python3 $P/make_gender_input.py --data . $WORK/ext.json $WORK/input.json --ids $IDS
```

1. `unresolved: true` の行だけを（`unresolved` キーを外して）、**patch を書いたのと別の**独立した判定役に渡し、`$WORK/claude.json`（`[{"id","gender"}]`）を書かせる。辞書・ネット・既存データの性は見せない。この判定は Claude 系のモデルが行う場合だけ `claude.json` にする。そうでなければ作らない。
2. codex があれば: `uv run python3 $P/codex_gender.py ask $WORK/input.json $WORK/codex.json --batch 40`。codex に渡るのは語・言語・定義・例文だけ。
3. 突き合わせ（無いファイルの引数は省く）:

```bash
uv run python3 $P/finalize_evidence.py . $IDS --ext $WORK/ext.json --claude $WORK/claude.json --codex $WORK/codex.json --write
```

`--write` は性の確定が済んだ印（`stage` の `gender`）を付ける。これが無い意味は公開も在庫の削除もされない。

- `要修正` — 外部の性が採用値と違う。直す（残っている意味には性の確定の済み印が付かない）。mf の規約などで採用値を保つ例外は、一次資料を確かめて `primary.json` に書き、`--primary` を付けて再実行する。
  - `primary.json` に書く例外: (a) 複数専用語は `要修正`（外部で取れない語は `判定待ち`）になる。どちらも `"mNNN:lang:語":"—"` を書く。(b) 同じ綴りで語義により性が違う語（it finale、pt final など）は外部が別の語義の性を取ることがある。この意味の性を一次資料で確かめて書く。(c) `wikitext` で取れた性は別の項目のものだった例がある（ar ريش）。`要修正` が出なくても、`status=wikitext` の語は辞書の見出しを確かめる。
- `判定待ち` — 外部で取れず、2社がそろわない。各言語版 Wiktionary の見出しで決まれば `$WORK/primary.json`（`{"mNNN:hi:語":"f"}`）に書き、`--primary` を付けて再実行。決まらなければ `checked: false` のまま残す。
- `CODEX差` — 外部で取れた語で codex が違う。外部を優先し、一次資料で確かめる。
- `checked: true` になる条件は、性のある言語は外部データ、または claude と codex の両方の一致。

## 4. 独立レビュー（言語面）

patch を書いたのと別のレビュー担当に、この束の `data/pending/mNNN.json` だけを渡し、書き換えさせない（サブエージェントが無い環境は、別の回として全件を読み直す）。見る点:

- 語の自然さと tier（過大な `same`、範囲違いの語）。
- 冠詞・複数形・複数冠詞。
- 定義と例文（循環定義、直訳臭、誤字、句読点の全角半角、ar の格・ru の述語や斜格で語形が合わない文）。
- ja・en・zh の語が自然か。

重大度 must / should / nit で挙げさせ、**全件直す**（直し案は機械検査に通してから採る。事実と違う提案は理由を記録して却下）。near の語の専用定義・例文は保存されないので、それ自体は直さない（語・冠詞・性・複数形・tier は直す）。直した後はもう一度レビューし、must・should が無くなるまで繰り返す。定義・例文・tier だけの直しは `data/pending/mNNN.json` を直接編集してよい。**語を足す・消す・性を変える直しは patch に戻して手順2・3をやり直す**。

直したあと、直した箇所だけをもう一度独立のレビュー担当に見せる（直し案どうしが新しい不整合を作ることがある）。

指摘を直し終えたら、レビュー済みの印（`stage` の `review`）を付ける。レビュー担当が自然と判断した ja・en・zh の語は `$WORK/reviewed.json`（`["m102:ja:語", …]`）にして、根拠も付ける。

```bash
uv run python3 scripts/pipeline/finalize_evidence.py . $IDS --ext $WORK/ext.json --reviewed $WORK/reviewed.json --mark-reviewed --write
```

途中で止まった束を `todo=review` だけで再開する場合、前の `WORK` の `ext.json` はもう無い。上のコマンドの前に取り直す（`IDS` はその意味の ID）。

```bash
uv run python3 scripts/pipeline/external_gender.py . --ids $IDS --cache $WORK/kk --out $WORK/ext.json --workers 6
```

一次資料で決めた性の根拠は、`--primary` を省いても残る。手順3で作った `claude.json`・`codex.json` があれば `--claude`・`--codex` も付ける（省いても、付いている根拠は残る）。レビュー担当が Claude 系でなければ `--reviewed` を外し、`--mark-reviewed` だけ付ける（ja・en・zh は `checked: false` のまま）。

## 5. 挿絵（画像を作れる環境だけ）

意味ごとに題材の英語1文を決めて `$WORK/subjects.tsv`（`ID<TAB>題材`）に書く。人・顔・文字を描かせない（画風の指定は `scripts/pipeline/gen_art.sh` にある）。抽象語や感情は比喩の物で指定し、題材に `No people` と書く。同じ語の別の意味は別の絵にする。

```bash
REPO=$PWD
(cd $WORK && bash $REPO/scripts/pipeline/runart.sh subjects.tsv 4)
uv run --with pillow --with numpy python3 scripts/pipeline/postprocess.py $WORK/raw art
```

- 1枚 100〜200秒。長いので背景で回し、`$WORK/gen/status.txt` を見て待つ。終了後にプロセスが残っていないか確認する。
- `NG` の意味は `$WORK/gen/ID` を退避して題材を変え（安全検査に触れる題材は物で代替）、**1回だけ**作り直す。それでも駄目なら絵なしで pending に残す。**偽造・修復はしない**。
- `IMAGE_GEN_TOOL_UNAVAILABLE` が出たら、画像を作れない環境の扱いに切り替える。
- できた webp は目で見る（掠れた線の黒単色、物が大きく少ない、白地、人物と文字なし）。

## 6. 後処理・検査

```bash
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/promote.py        # 挿絵まで揃った意味を data/meanings/ へ
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/consume.py        # 使った語義を在庫から消す
uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py
uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py --no-art data/pending   # pending が空なら何も検査しない
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_queue.py
uv run --with jsonschema==4.26.0 --with pillow --with numpy --with scipy --with pytest python3 -m pytest scripts/tests -q
uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/status.py
```

画面の確認（playwright がある環境。CI でも動く）: `PW_FROM=<node_modules に playwright がある場所> node scripts/smoke_site.mjs`。

## 挿絵待ちを仕上げる

画像を作れる環境が、新しい束を作らずに `data/pending/` の意味へ挿絵だけを付けて公開する場合。

1. 「始める前の確認」をする（draft PR の確保も同じ）。`status.py` の挿絵待ちが0、または `images=no` なら、PR を作らず終了する。
2. `uv run --with jsonschema==4.26.0 --with wordfreq==3.1.1 python3 scripts/pipeline/next_batch.py 10 --images yes --finish-only --out "$WORK/batch.json"`。挿絵待ちだけが `art` として出る（0件なら PR を閉じてブランチを消して終了）。
3. 手順5（題材は各意味の英語の定義と語から決める）→ 手順6 → 手順7。

性と言語面の確定は pending に置いた時点で済んでいるので、やり直さない。`checked: false` の語はそのまま（画面は「未検証」表示）。

`status.py` の「挿絵待ち」が0でなければ、仕上げが残っている。

## 7. コミット・PR・マージ

- コミットは意味・挿絵・在庫の削除をまとめて1束。メッセージは日本語で、`feat: 意味 m102〜m111 を追加（#39）` の形。`Co-Authored-By` や AI ツールの痕跡を書かない。`git add` は `data art` を指定する（`$WORK`・`dist/` を入れない）。
- 公開リポなので、社内・私的な名前、ホスト名、ローカルの絶対パス、個人情報を、ファイル・コミット・PR・Issue に書かない。
- push したら PR の本文を書き（`gh pr edit`: 追加した意味の一覧、挿絵待ちの数、捨てた語義と理由の数、性が未検証の語、`status.py` の出力）、`gh pr ready <番号>`。タイトルの `meanings:` は変えない。

### マージ直前に main を取り込む

```bash
git fetch origin && git merge --no-edit origin/main
uv run --with jsonschema==4.26.0 python3 scripts/validate_meanings.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_queue.py
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/check_diff.py --base origin/main
git push
gh pr checks <番号> --watch
```

衝突した、または検査が落ちた（ID・source の重複など）ら、直そうとせず「失敗したとき」へ。

### 自分でマージする条件（全部満たすときだけ）

1. PR の CI が全部緑。
2. 手順6と「マージ直前」の検査が手元でも errors=0。
3. 手順4のレビューの must・should が残っていない。
4. 差分が `data/` と `art/` だけ。スクリプト・手順書・サイト・CI を変える必要が出たら、マージせず Issue に書く。
5. PR にラベル `manual-data-edit` が**無い**。このラベルは公開済みのデータを人が直すためのもので、エージェントは付けない。付いている PR はマージしない。
6. 件数が `next_batch` の出力と合う（公開・pending・捨てた語義の合計）。
7. `git fetch origin && git merge-base --is-ancestor origin/main HEAD` が成功する（main が進んでいたら取り込み直す）。

```bash
gh pr merge <番号> --merge --delete-branch --match-head-commit $(git rev-parse HEAD)
```

マージ後は main の CI が通ると配られる（下の「配る」）。

### 失敗したとき

条件を満たせない、道具が壊れている、同じ失敗が2回続く、のどれかなら **止める**。無理にマージしない。Issue #39 に、何をして何が出たか、残っているブランチ・PR を書く。コミットした成果がある PR は開いたままにする（人が片付けるまで次の束は始まらない）。成果が無ければ PR を閉じてブランチを消す。

## 配る

main への push で CI（`ci.yml`）が検査し、通ったときだけ `deploy.yml` が `dist/` を作って `wrangler deploy --config wrangler.site.jsonc` する。リポの secret `CLOUDFLARE_API_TOKEN` が無い間は何もせず成功する（ログに理由が出る）。secret を登録した直後などは、Actions の ci を main で手動実行する（`gh workflow run ci.yml --ref main`。検査してから配る）。手で配るときは、Cloudflare にログインした環境で:

```bash
npm ci
uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py
npx wrangler deploy --config wrangler.site.jsonc
```

今回の束で `data/meanings/` に入った意味があるときだけ、配ったあと（自動の場合は main の CI と deploy の完了後）に本番で確かめる: `/meanings.json` の件数が `status.py` の公開数と同じこと（最大300秒キャッシュされる）、新しい `/m/mNNN/` と `/meaning-art/mNNN.webp` が 200 を返すこと。合わなければ Issue #39 に書く。`data/pending/` だけの束は公開されないので、この確認はしない。secret が無ければ自動では配られない。

独自の CA などで TLS を差し替えるネットワークでは、`NODE_EXTRA_CA_CERTS` にその CA 証明書のファイルを指定する。

## 迷いやすい点

- 意味は言語を持たない ID で指す。英語は言語の1つで、基準にしない。1つの語義が実は2つの意味を含むときは、主な方を作る。
- 旧データの訳には別の意味の語が混ざることがある（例: 季節の spring に泉やバネの語）。意味の定義に合う語だけを残す。
- 語の列挙に `sort -u` を使わない（アラビア文字などを同じとみなして落とす）。
- 「—」は概念があるのに値が無いとき、概念の無い言語は空白（[site-architecture.md](site-architecture.md)「表示規約」）。「?」は使わない。
