# スキル改善メモ（担当B: m043〜m071）

書き方: 手順番号／何が起きた／どう直した（または直すべき）。10意味ごとに追記。

## 準備
- 手順2: patch_rules.md が「作業ディレクトリに example_m001-003.json を置く」前提だが、作り方が書かれていない。data/meanings/m001〜m003.json から patch 形（words を6要素配列に戻す）へ変換するスクリプトで作った。→ スキルに `make_example_patch.py` を足すか、規約の見本を完成データ m001〜m003 だけにする。
- 手順2: patch_rules.md の `$WORK`・`$REPO` 置換は sed 1行で足りる（PLACEHOLDER 残りは grep -c で確認）。
- 手順2: 人名詞（neighbor・Japanese・dead など mf）は、規約に「男女形が分かれる語は男性形を見出し・gender mf・冠詞は男性形」という扱いが書かれていない。委譲プロンプトで補った。→ patch_rules.md に追記すべき。

## 区切り1（m043〜m052、10意味・人/食べ物）
所要の実測: patch 10並列 sonnet 約25秒（全員1回で規約検査通過）／kaikki 130語 144秒（他担当と同時で直列）／codex 性判定 91語 75秒（40語×3バッチ、失敗0）／Claude 判定役 sonnet 14秒／挿絵 10枚 4並列で200秒（失敗0）／言語面レビュー sonnet 2並列 約30〜45秒。

- 手順2（patch）: **冠詞の取りこぼし**。m052 で fr de es it pt の article が全部 null の patch が規約の検査を通った（検査は article を見ない）。独立レビューで must として見つかった。→ patch_rules.md の検査スクリプトに「fr de es it pt ar は gender が m/f/n/mf なら article 必須、plural があれば pluralArticle 必須」を足すべき。私は束ねる前の機械検査（check2.py）に入れた。
- 手順2（patch）: 検査後に例文を直した sonnet が、直したあと再検査しないことがある（ru の主格）。委譲プロンプトに「直した後も必ず再実行」を入れたら B/C では出なかった。→ patch_rules.md に明記。
- 手順2（patch）: **zh near 語の専用 example に半角カンマ**（`,`）。通常 example だけでなく near の gloss_en/example も全角句読点を機械検査する。
- 手順2（人名詞 mf）: patch_rules.md に mf の書き方が無い。「男女で形が分かれる言語は男性形を見出しにして gender=mf、冠詞は男性形の冠詞、複数は男性複数」と委譲プロンプトに書いて統一できた。ただし **fr の国籍名詞は大文字（Japonais）**がレビューで出た（es it pt は小文字）。→ 規約に「fr の国籍名詞は大文字」を足す。
- 手順3（性・mf）: finalize_evidence.py は gender が mf の語を「3者とも m と答える」ので CHECK に全部出す（m043・m046・m047 の約30語が偽の要確認）。→ 自分用の finalize2.py で「mf の語は、根拠の答えが m/f/mf のどれかなら一致」と扱った。スキルの finalize_evidence.py に mf の規則を入れるべき。
- 手順3（kaikki）: 複数項目の語で `pl`（複数形項目）が混ざると、it latte のように偽の食い違いになる。→ 集合から `pl` を除いて比較した。kaikki の gender 集合が空（[[]]）の語を「一致」と数えない（all() の空集合の罠）。
- 手順3: hi ブレッド（ब्रेड）のように kaikki NONE・Claude m・codex f の割れは、en.wiktionary のカテゴリ「Hindi feminine nouns」（curl で grep）で f と確定。hi の割れは今回も codex 側が正しかった。
- 手順4（レビュー）: 5意味ずつ2並列で約40秒。must 5（冠詞 null）・should 5・nit 9。ja zh en の「OK 列挙」で evidence の claude を付ける流れは機能した。
- 手順6（検査）: **validate_meanings.py が es の「el agua」（f）を冠詞不一致として落とす**。実際は文法的に正しい（強勢の a で始まる女性名詞）。リポの検査スクリプトに例外（es の el は m/f 両方可）を入れるべき。担当B では共有スクリプトを触らず、手元コピー（ROOT 固定＋この例外）で検査した。
- 運用: 並列の `cmd && ( … ) &` は **cd ごと背景に回る**ので、フォアグラウンドの cwd は変わらない。背景ジョブは絶対パスか `cd …; (…) &` で書く。
- 運用: 画像は6並列でも成功する実績があるが、今回は他担当と合算で約12並列の上限があるので4並列で回した（10枚で200秒、1枚あたり約80秒）。
