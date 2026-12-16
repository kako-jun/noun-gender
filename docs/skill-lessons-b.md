# スキル改善メモ（担当B: m043〜m071）

書き方: 手順番号／何が起きた／どう直した（または直すべき）。10意味ごとに追記。

## 準備
- 手順2: patch_rules.md が「作業ディレクトリに example_m001-003.json を置く」前提だが、作り方が書かれていない。data/meanings/m001〜m003.json から patch 形（words を6要素配列に戻す）へ変換するスクリプトで作った。→ スキルに `make_example_patch.py` を足すか、規約の見本を完成データ m001〜m003 だけにする。
- 手順2: patch_rules.md の `$WORK`・`$REPO` 置換は sed 1行で足りる（PLACEHOLDER 残りは grep -c で確認）。
- 手順2: 人名詞（neighbor・Japanese・dead など mf）は、規約に「男女形が分かれる語は男性形を見出し・gender mf・冠詞は男性形」という扱いが書かれていない。委譲プロンプトで補った。→ patch_rules.md に追記すべき。
