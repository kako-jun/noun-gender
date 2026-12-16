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
