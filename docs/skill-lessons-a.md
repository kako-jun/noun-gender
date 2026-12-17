# skill-lessons-a（担当A: m014〜m042）

noun-gender-add-meaning スキルへの追記候補。書式: 手順番号／何が起きた／どう直した（直すべき）。

## 区切り1（m014〜m023）の前
- 手順2／patch_rules.md が見本 `example_m001-003.json` を指すが、作業ディレクトリにも freeza のスキル階層にも存在しない。→ 見本の行を「完成データ m001〜m003.json」へ置換して渡した。直すべき: 見本ファイルを scripts/ に同梱するか、規約から言及を消す。
- 手順2／patch_rules.md の `$WORK`/`$REPO` 置換は sed で機械化できる（`sed -e "s#\$WORK#...#g"`）。スキルに1行で載せるとよい。
- 手順2／人を表す名詞（friend・teacher 等）の mf の扱い（同形なら mf、男女で語が違えば男性形のみ m）が patch_rules.md に無い。追補として規約末尾に書いて渡した。直すべき: patch_rules.md に入れる。
- 手順5／挿絵の題材は意味ごとに先に TSV にまとめ、`xargs -P4` で回すと管理しやすい。

## 区切り1（m014〜m023）の実績・気づき
- 全体の流れ: patch 10並列 約1分（全員1回で検査通過）→ apply → kaikki（背景）＋codex 性判定（94語、約80秒、失敗0）＋Claude 判定役（sonnet 1回）→ finalize → 言語レビュー 2並列（5意味ずつ）→ 直し → 挿絵（4並列）→ コミット。
- 手順6／**validate_meanings.py が通っても article が null のままの語がある**（m020: fr/de/es/it/pt の全語で article=null。patch の sonnet が冠詞を書かず、規約の検査スクリプト（patch_rules.md の手順3）も article を見ない）。言語レビューの must で発見。直すべき: patch_rules.md の検査スクリプトに「fr de es it pt ar は article 非 null、複数形のある語は plural 非 null」を足す／validate に入れる。私は手元に artcheck.py（冠詞・複数形・複数冠詞の欠け）を作って以後は毎回回した。
- 手順3／2社判定が割れた語は **0件**（94語、kaikki 曖昧な語は CHECK に出るが claude・codex が一致していれば checked:true になる）。人を表す名詞を含む。
- 手順2／人を表す名詞（mf）は patch_rules.md に規約がなく、追補を渡した結果、sonnet ごとに fr professeur を mf、es maestro を m など解釈が揺れた（区切り3で確認）。規約化が必要。
- 手順4／レビューの tier 指摘が多い（divo=near、時期・期间・مدة・दौर=near、脑袋=near）。patch の sonnet は「骨組みの語や口語・一般語を same にしがち」。patch_rules.md に「意味範囲が狭い・広い・口語/文語に偏る語は near」と例を足すとレビューの手戻りが減る。
- 手順4／例文の `**語**` が語形一致必須のため、ru・ar・hi で例文が不自然になりやすい（ru は目的格を要する文になる）。レビューが「文頭でなく主格が自然に入る文にせよ」と直す。patch_rules.md に「ru は主格がそのまま入る文（主語・述語）にする、ar は所有接尾辞が要る語は避ける」を足す。
- 手順5／挿絵の並列4で m022 のみ codex 内部で「Argument list too long」の再試行が起き 約3分（失敗にはならず完走）。偽造なし。
- 手順7／nit の取捨: hi の आंख（標準は आँख）は許容表記として却下（kaikki 引きの evidence が語に紐づくため）。

## 区切り2（m024〜m033）の実績・気づき
- 2社が割れた語 0件、kaikki も全語取得（NONE は ja/zh の一部のみ）。区切り2はレビューの指摘 must 0 / should 8 / nit 8。should の大半は tier（near にすべき語）と、ar・ru の例文が語形一致のため不自然（ar は所有接尾辞が要る文、ru は目的格が要る文）。patch_rules.md に「ru・ar の例文は主格・不定形が自然に入る文にする」を足すとよい。
- 手順3／finalize の CHECK 行は多くが「kaikki が複数項目（別の品詞・別の性）を返して曖昧だが claude と codex が一致」で、checked:true にできる。CHECK＝要確認ではない。「採用≠claude/codex 多数派」の行だけが本当の要確認。→ 手順の説明に書く。
- 手順3／採用した性が3根拠の一致と食い違った語を patch の sonnet が出した（区切り3: ru врач を mf、it studente を mf と書いたが kaikki・claude・codex は全て m）。finalize は採用値に合う根拠しか evidence に入れないので、**CHECK 行で採用値と3者が違う行は data の gender を直してから --write を再実行**する。手順に明記すべき。
- 手順5／挿絵は題材を TSV にして xargs -P で回すと楽。m025（句点）のような抽象記号は「大きな黒い丸＋手書きの波線」で通った。題材に「no people」を書けば人は出ない。

## 区切り3（m034〜m042）の実績・気づき
- 手順5／**挿絵の PNG が壊れて出ることがある**（m034 blood）。1回目は題材「血のしずくと包帯」で出力の安全検査が拒否→codex が自力で「非グラフィックなインク滴」に変えて保存し exit=0 になったが、PNG の caBX チャンクが壊れていて Pillow が開けない（postprocess が UnidentifiedImageError で全体停止）。**偽造・修復はせず、題材を変えて1回だけ再生成**（輸血バッグ＋試験管＋しずく）→成功。直すべき: postprocess.py を1枚の失敗で止めず、壊れた入力は名前を出してスキップする／gen_art.sh の後に Pillow で開けるか確認して status に書く。
- 手順5／`cp raw/ID.png` が codex の書き込み完了前に走ると途中のファイルをコピーする（status.txt に exit=0 が出ても m034 は raw/ に無かった）。gen_art.sh の cp は codex 終了後なので通常は問題ないが、m034 は codex 内部で保存が遅れた。→ 画像は `gen/ID/raw/ID.png` を正とし、postprocess 前に raw/ をそこから取り直す。
- 手順3／2社割れ 0件（区切り3）。ただし**採用した性が3根拠と違う語が3つ**（m040 ru врач・m041 fr professeur・m042 it studente を patch が mf にしていた）→ data を m に直して finalize を再実行。fr médecin は kaikki が曖昧（f,m）で claude m・codex mf と割れたため fr.wiktionary で「masculin et féminin identiques」を確認し mf、evidence に kaikki を足した。
- 手順4／人を表す語の tier が多数 near（お母さん・mom・妈妈・maman・mamma は口語、友人は文語、student 系は高等教育偏り）。patch の sonnet は口語・文語・範囲違いを same にしがち。patch_rules.md に具体例つきで入れるべき。
- 手順3／所要: patch 9並列 約1分、kaikki 82語 約2分、codex 82語 約80秒（失敗0）、レビュー 2並列 約45秒、挿絵は 3並列で 約3〜4分/枚（m034 は再生成で約5分）。
