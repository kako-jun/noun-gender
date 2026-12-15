# 意味中心の辞書への再設計：実現可能性調査

調査日: 2026-12-15（ブランチ `research-meaning`）。作業用の定義文は英語。
**実データで確かめた事実**と**推測**を分けて書く。推測には「（推測）」と付けた。
実験コードと生データは scratchpad（`/tmp/claude-1000/s/977550083684/scratchpad/rs/`）にあり、リポジトリには入れていない（大きいため）。再現コマンドは各節に書いた。

## 0. 結論（先に）

| 問い | 答え |
|---|---|
| 「意味に語がぶら下がる」形は取れるか | **取れる**。足場は2つ。Open Multilingual WordNet（OMW）の ILI（言語に中立な番号）と、Wikidata Lexemes の「語義→Q 番号」。ただし**ru・hi は OMW に無く**、de は品質が低い。 |
| 性・複数形は取れるか | **取れる**。Wiktionary（kaikki.org の JSONL）で 8 言語とも名詞の性が取れる。複数形も大半は取れる。**it の il braccio→le braccia のような性が変わる複数は、構造化データに入っていない**（見出し文の文字列にだけある）。 |
| 埋め込みで「意味の位置」を持てるか | **単独では不十分**。語だけを入れると、モデルによって「近い＝同じ意味」が壊れる（BGE-M3 は arm より arma/arme が近い）。**定義文つきなら安定**。埋め込みは「意味の正本」でなく**検索・候補出し・答え合わせの道具**に向く。 |
| 4,592 語を synset に結べるか | **自動では約半分**が確実。残りは人間の確認が要る（§5）。 |
| 「世界初」か | 部品はすべて先行例がある。**組み合わせ全体は、今回の検索範囲では見つからなかった**（断定はできない。§8）。 |

**推奨（一言で）**: 意味の正本は「**自前の言語中立 ID ＋ 英語の作業用定義文**」とし、OMW の ILI と Wikidata の Q 番号を**外部キーとして併記**する。語（性・複数形つき）は Wiktionary から取り、各意味に人間確認つきで結ぶ。埋め込みは検索と品質検査に使う。最初の単位は「**100 意味 × 10 言語**」（§7）。

---

## 1. OMW（Open Multilingual WordNet）

取得方法: Python パッケージ `wn`（1.1.1）。`wn.download('omw-fr:2.0')` 等。索引は `wn.config.index`。データは https://github.com/omwn/omw-data/releases の `omw-*-2.0.tar.xz`。今回 11 個で 524MB（展開後の SQLite）。再現: `wn.download('cili:1.0'); wn.download('omw-en:2.0')` ほか。

### 1.1 対象 10 言語のカバー（実測。名詞のみ）

| 言語 | 資源 | ライセンス | 名詞 synset 数 | ILI 付き | 評価 |
|---|---|---|---|---|---|
| en（基準） | omw-en 2.0（PWN 3.0） | Princeton WordNet ライセンス（再配布可） | 82,115 | 82,115 | 基準 |
| fr | WOLF | CeCILL-C | 42,908 | 42,908 | 定義文なし。自動生成の混入多 |
| es | MCR | CC BY 3.0 | 55,159 | 55,159 | 良好 |
| it | MultiWordNet | CC BY 3.0 | 25,204 | 25,204 | 狭い |
| pt | OpenWN-PT | CC BY-SA | 32,674 | 32,674 | 狭い・大文字小文字の揺れ |
| ar | Arabic WordNet v2 | CC BY-SA 3.0 | 6,884 | 6,884 | **非常に狭い** |
| zh | Chinese Open Wordnet | wordnet 系 | 27,876 | 27,876 | 定義文なし |
| ja | Japanese Wordnet | wordnet 系 | 82,115 | 82,115 | **全 synset に日本語定義**（取れた） |
| de | Open German WordNet 1.4（OMW 外） | CC BY-SA 4.0 | 25,767 | **13,160 のみ** | ILI の無い半分は結べない |
| **ru** | **OMW に無い** | — | — | — | 別資源が必要（推測: RuWordNet 等はライセンスが厳しい。未確認） |
| **hi** | **OMW に無い** | — | — | — | 同上（推測: Hindi WordNet は研究用ライセンス。未確認） |

OMW 2.0 の配布物の一覧は GitHub API で確認した（`omw-ru`・`omw-hi` は無い）。

### 1.2 例の意味を実際に引いた結果（ILI 経由、各言語の語）

`/tmp/.../rs/wnex.py`。抜粋（PWN 3.0 の synset と各言語の語）:

- **joy（i76310 "the emotion of great happiness"）**: fr=allégresse/joie、es=alegría/gozo/júbilo/regocijo/**ilusión/joya**、it=gaudio/gioia/letizia、pt=alegria、ar=ابتهاج/سعادة/فرح、zh=喜悦/快乐/…、ja=喜び/嬉しさ/悦び/…、**de=Begeisterung/Enthusiasmus/Euphorie（誤り寄り。odenet の ILI が別版とずれている疑い）**
- **joy/delight/pleasure（i67515 "something or someone that provides a source of happiness"）**: fr=joie/plaisir/bonheur/allégresse、es=placer/alegría/deleite、it=gioia/felicità/diletto、pt=prazer/alegria、ar=بهجة/سرور/متعة、ja=喜び/悦び…、zh=無、de=無
  - つまり作者の例（喜び→ la joie と le plaisir）は、WordNet では **2 つの synset（感情そのもの／喜びを与えるもの）に分かれ、fr の joie も plaisir も後者にいる**。「1 つの意味に 2 語」でなく「近い 2 つの意味」になる。
- **arm（i66150 "a human limb…"）**: fr=**arme/b/bras/main**（arme＝武器は誤り、b はゴミ）、es=brazo、it=braccio、pt=Braço/braço、ar=ذراع/ساعد/عضد、zh=手臂/胳膊/臂…、ja=腕/手/アーム/かいな、de=無
- **water（i115069）**: fr=eau/eau minérale、es=agua/H2O、it=**無**、pt=Agua/água、ar=ماء、zh=水、ja=水/お水/ウォーター、de=Wasser/H2O/…（"blaues Gold" 等の俗称が混入）
- **bank（金融: i81364）**: fr=banque、es=banca/banco、it=banca/banco/cassa、pt=banco、ar=**無**、zh=银行、ja=銀行、de=Bank/Geldinstitut…。**bank（岸: i85041）**: fr=**banque/rive**（banque は誤り）、es=orilla/ribera、it=riva/banchina、ar=ضفة、zh=岸/河边、ja=土手/岸
- **key（i55358 金属の鍵）**: fr=clef/clé/**touche**、es=llave/clave、it=chiave、ar=مفتاح、ja=鍵/キー。fr の clef/clé/touche は**別の key 義（調・音調）の synset にも同じ並びで入っている**（WOLF が機械的に付けた）。
- **love（i76395 感情）**: fr=amour、es=amor、it=amore、pt=amor/afeição、ar=حب、ja=愛/ラブ…、zh=無、de=無
- **freedom（i110463）**: fr=liberté、es=libertad/autonomia、it=libertà、pt=liberdade、ar=حرية、zh=自由、ja=自由、de=Freiheit/Independenz/Unabhängigkeit…

### 1.3 評価

- **良い点**: 言語中立の ID（ILI = `i76310` 等）があり、語は 0 個以上ぶら下がる（zh・de・it に「無」が出る）。まさに作者の構造。ライセンスは再配布可（SA 条項つきあり）。
- **悪い点**: (1) **ru・hi が無い**。(2) 言語間の品質差が大きい（ar は 6,884 synset、fr は誤対応が混入、de は ILI がずれる）。(3) 性が無い。(4) 語の**頻度順・代表語が無い**（es の joy に ilusión/joya が混ざる）。(5) 意味の切り方が細かすぎる（PWN の synset は bank が 10 個、key が 15 個）。作者が欲しいのは辞書として見せる粒度なので、**統合・選別が要る**。

---

## 2. 性・複数形：Wiktionary（kaikki.org）

取得: kaikki.org が Wiktextract の抽出結果を配布。言語ごとの JSONL が丸ごと取れる（fr 593MB、de 1.1GB、it 779MB、es 1.1GB、pt 610MB、ru 948MB、ar 868MB、hi 168MB。`Content-Length` 実測）。**1 語ずつ取る URL もある**（今回はこちら）: `https://kaikki.org/dictionary/French/meaning/j/jo/joie.jsonl`。スクリプト `rs/kkget.py`。

### 2.1 実際に引いた結果（head_templates の expansion と forms）

| 語 | 取れたもの | 備考 |
|---|---|---|
| fr joie | `joie f (plural joies)`、forms=joies(plural)、gloss=joy | OK |
| fr plaisir | `plaisir m (plural plaisirs)` | OK |
| fr bras | `bras m (invariable)`、forms=なし | 複数が単数と同形＝**forms に出ない**。expansion 文字列にだけ |
| fr amour | `amour m or f (plural amours)` | **性が 2 つ**（m or f） |
| es agua | `agua f (plural aguas)`、senses の tags=feminine | **el agua の el は出ない**（f で el を使う規則は別途要る） |
| es banco | `banco m`、gloss に bank(financial)/bench/pew/school of fish | 同一見出しに複数義 |
| it braccio | `braccio m (plural (in most meanings 1, 2, 4) braccia f or (…figurative…) bracci m …)` | **forms には複数形が入っていない**（alt の vraccio だけ）。複数は expansion の長い文字列に埋まっている。**別見出し `braccia`（noun, feminine, plural of braccio）が存在**し、そちらからは逆引きできる |
| de Freude | `Freude f (genitive Freude, plural Freuden)`、forms に nominative/plural 等 | 格変化表つき |
| de Bank | **2 見出し**: `Bank f, plural Bänke`（ベンチ・岸）と `Bank f, plural Banken`（銀行）。**複数形が義で違う** | 複数形は「意味ごと」にも違う |
| ru радость | `f inan (genitive радости, nominative plural радости, genitive plural радостей)` | 性・有生・複数主格・属格複数が取れる。強勢記号つき |
| ru вода | 2 見出し（f と `m anim or f anim`「鬼ごっこの鬼」） | |
| ar فرح | `m (plural أَفْرَاح)`、forms に definite/indefinite 変化 | **性は取れる（母音記号つき）**。人以外の複数が女性単数扱い、という規則は**データに無い**（規則として別に持つ） |
| ar ذراع | `f (dual ذِرَاعَان, plural أَذْرُع or ذُرْعَان)` | 双数も取れる |
| hi आनंद | `m`、forms に direct/oblique 単複 | 取れる。आज़ादी→आज़ादियाँ 等 |
| hi बाँह | `f`、複数 बाँहें | OK |

結果: 例の 8 言語 × 8 語（64 語）はすべて見出しが取れた（NOTFOUND なし）。**性は全て取れた**。単複の形は**表示用の文字列（expansion）として全て取れる**が、機械可読な forms に入るかは言語と語による（fr bras、it braccio は入らない）。

### 2.2 英語版 Wiktionary の翻訳表（意味と語の紐付けに使える）

英語見出し `joy` の translations には、語義ラベル（`sense`）つきで各言語の語と性が並ぶ（実測、`feeling of happiness`）:
ar فَرَح(m)/سُرُور(m)、fr joie(f)、de Freude(f)、hi ख़ुशी(f)/आनंद(m)/हर्ष(m)/सुख(m)、it gioia(f)/allegria(f)/felicità(f)/**piacere(m)**、ja 喜び、pt alegria(f)、ru радость(f)/веселье(n)、es alegría(f)/gozo(m)/júbilo/regocijo。**zh が無い**。**これは作者の例（joie と plaisir を別の意味に置く）と同じ切り方で、人が整えた翻訳表**。語義ラベルは短い英語で、言語中立 ID ではない。

### 2.3 ライセンス

- Wiktionary の本文は **CC BY-SA 4.0（と GFDL）**。kaikki.org のページは Wiktextract で抽出した派生データで、利用時に出典（Wiktionary と Wiktextract、Ylonen 2022）を示すよう求めている。**ライセンス全文は kaikki 側ページで確認できなかった**ので、上流（Wiktionary）の CC BY-SA 4.0 に従うのが安全（推測）。
- 影響: **SA（継承）**。語・性・複数形をそのまま公開データに入れるなら、そのデータ部分は CC BY-SA 4.0 で出す必要が出る可能性が高い（推測。法的判断は別途）。「事実（性・屈折形）は著作物でない」という立場もあるが、確認していない。**自分で新規に書く定義文・例文・画像は別ライセンスにできる**（混ぜない設計にすれば）。
- 取り込みサイズ: 全言語を取る必要は無い。**使う語だけを 1 語ずつ取る**か、言語別 JSONL を一度だけ取って必要分を抜き、原本は持たない。

---

## 3. 組み合わせ：Wikidata Lexemes と突き合わせ方

### 3.1 Wikidata Lexemes（実測）

- データは **CC0**（https://www.wikidata.org/wiki/Wikidata:Licensing：Lexeme 名前空間も CC0 と明記）。再配布の制約が無い。大きな利点。
- 1 語の構造: `L9115`（fr joie）= 見出し、`P5185`（grammatical gender）= `Q1775415`（女性）、forms（joie / joies と文法素性 Q110786 単数・Q146786 複数）、senses（`L9115-S1`、英語 gloss "feeling of happiness"）、**sense の `P5137`（item for this sense）= `Q935526`**（言語中立の概念 ID）。
- 同じ Q に結ばれた語を SPARQL（`rs/sp.py`）で引いた結果:
  - `Q935526`（joy）: de Freude(f)、en joy、fr joie(f)、it gioia(f)、ja 喜び/よろこび、pt alegria(f)、ru радость(f)。**es・ar・hi・zh が無い**。
  - `Q208195`（pleasure）: de Genuss(m)/Lust(f)、en pleasure、fr plaisir(m)、it piacere(m)、ja 快楽…、pt prazer(m)、ru удовольствие(n)。es・ar・hi・zh が無い。
  - 作者の例（喜び→ joie(f) と plaisir(m)）は **Q935526 と Q208195 の 2 つの Q** に分かれている。
- 名詞のレキシム数と、うち性つき・意味（Q）つき（SPARQL COUNT、2026-12-15）:

| 言語 | 名詞 | 性あり | 語義→Q あり |
|---|---|---|---|
| fr | 12,825 | 12,487 | 10,453 |
| de | 188,967 | 182,262 | 17,175 |
| es | 35,597 | 35,479 | 6,758 |
| it | 34,192 | 33,325 | 17,026 |
| pt | 48,031 | 47,831 | 2,202 |
| ru | 101,413 | 101,187 | 12,097 |
| ar | 43,468 | 3,859 | 698 |
| hi | 0（この条件で） | 0 | 0 |
| ja | 27,362 | 0（性なし言語） | 14,523 |
| zh | 42 | 0 | 11 |

  → 性は fr/de/es/it/pt/ru でほぼ完備。**意味（Q）への紐付けは 1 万〜1.7 万件程度**で、全語には足りない。**ar は性が 9%、hi は実質ゼロ**。Wikidata の hi は SPARQL の条件を変えれば少し取れる可能性があるが、**今回の確認では使い物にならない**。
- 結論: Wikidata は「**性・複数形の正本としては fr de es it pt ru が強い／意味の橋としては網羅が足りない**」。

### 3.2 つなぐ方法と、その曖昧さ

| 方法 | 内容 | 結果・限界 |
|---|---|---|
| A. 語の表記で突き合わせ | OMW の lemma（fr: joie）→ Wiktionary の見出し joie | 見出しは取れる。ただし **同形異義（de Bank 2 つ、es placer 2 つ）で意味の突き合わせができない**。gloss（英語）との比較が要る |
| B. 英語 Wiktionary の翻訳表 | `joy` の「feeling of happiness」節の語を直接使う | 人手で整った切り方。**語義ラベルが自然文で ID にならない**。英語見出し経由なので**英語中心**に戻る |
| C. Wikidata の P5137 | Q 番号で全言語を結ぶ | 正しく言語中立。ただし網羅は §3.1 の通り不足 |
| D. BabelNet | synset に 500 言語。画像もある（BabelPic） | **ライセンスが非商用・研究機関間のみ共有可**（https://babelnet.org/license で確認：「BabelNet Non-Commercial license」。研究機関に限り Share 可、改変物は明示が必要）。**公開辞書の土台には使えない**（API キーでの照合の利用は別途確認が要る。未試験） |

**OMW の ILI と Wikidata の Q の対応**は、Wikidata の Q 側に「WordNet 3.1 synset ID」（P8814）がある（推測。今回は未確認）。ある程度の相互変換は可能だが、**今回は検証していない**。

---

## 4. 規模の見積もりと、現行 4,592 語の結び方

### 4.1 規模

- 名詞 synset: **PWN 3.0 で 82,115、OEWN 2025 で 71,864**。
- そのうち「絵にできる・辞書に載せる」ものは少ない。ImageNet は WordNet の名詞から「視覚化できる countable noun」を選び **21,841 synset**（https://en.wikipedia.org/wiki/ImageNet ほか、2014 時点で画像 14,197,122 枚）。
- 現行データは 4,592 英単語・4,627 義。数万規模は **「頻出語の部分集合」**が現実的（推測）。目安: **まず 1,000〜3,000 意味**、完成形でも **5,000〜20,000 意味**（挿絵まで付けるなら数千枚が上限、§8）。

### 4.2 現行 4,592 語（4,627 義）を synset に結ぶ実験

方法（`rs/bind.py`）: 英語見出しの名詞 synset を候補とし、現行データの fr/es/it/pt/de/ar の訳語が **OMW の同じ synset の lemma に含まれるか**を数え（発音記号は除去して比較）、票数が最多のものを選ぶ。

全 4,627 義の結果:

| 区分 | 件数 | 割合 |
|---|---|---|
| 票 2 以上で単独の最多 | 2,490 | 53.8% |
| 候補が 1 つだけ（そのまま結べる） | 995 | 21.5% |
| 同票（複数候補が並ぶ） | 810 | 17.5% |
| 票 1 で単独 | 103 | 2.2% |
| 候補はあるが票 0 | 158 | 3.4% |
| 名詞 synset が無い（forth など） | 71 | 1.5% |

**20 語（seed=7 の無作為抽出）を目で判定**した結果（票だけの場合）:
- 正しい 10: minister・procurement・beer・butterfly・chromosome・termination・ax・building・chestnut・wednesday
- どちらとも言える 5: destiny・vacuum・payment・certainty・relationship（近い synset が 2 つ並ぶ）
- **誤り 5**: bolt（現行の義は「錠の閂」なのに、票は「ねじのボルト」を選ぶ）、root（植物の根でなく数学の根）、hamburger（挽肉でなくサンドイッチのはず）、resolve、forth（名詞の義が現行データ側に無く、地名の Forth 川に結ばれた）

票に**定義文の埋め込み**（現行の `gloss_en` と synset の英語定義の cos 類似度、MiniLM）を加えた判定（`rs/bind2.py`）:
- bolt → 錠の閂 に直った、root → 植物の根（直った）、hamburger → サンドイッチ（直った）。
- **直らない**: resolve（正解の "the trait of being resolute" が選ばれない）、forth（そもそも無い）。minister は「職」と「人」で割れる。
- 見積もり（推測、20 件の目視）: **票＋定義文で約 16〜17/20 が正しい（約 80〜85%）、残りは人間確認**。全体なら 4,627 義のうち **約 700〜900 義は人の判断が要る**（推測）。

つまり「結ぶ作業」は自動で大部分が進むが、**確認の正本は人間**。

---

## 5. 埋め込み中心の案の検証（コーディネーターの追加依頼）

### 5.1 多言語埋め込みモデル（実測・公式メタデータ）

| モデル | ライセンス | パラメータ/サイズ | 次元 | 備考 |
|---|---|---|---|---|
| paraphrase-multilingual-MiniLM-L12-v2 | Apache-2.0 | 118M / 470MB（int8 ONNX 118MB） | 384 | 50+ 言語 |
| multilingual-e5-small | MIT | 118M / 471MB（int8 118MB） | 384 | 94 言語。`query: ` 接頭辞が要る |
| LaBSE | Apache-2.0 | 471M / 1.9GB（int8 472MB） | 768 | 109 言語。翻訳対の整列用 |
| BGE-M3 | MIT | 568M / 2.3GB（int8 ONNX 568MB） | 1024 | 100+ 言語 |

HuggingFace API（`https://huggingface.co/api/models/<id>?blobs=true`）で確認。10 言語（fr de es it pt ru ar hi ja zh と en）はどれも対象に含まれる。
**ブラウザ内**: `Xenova/paraphrase-multilingual-MiniLM-L12-v2`・`Xenova/multilingual-e5-small`・`Xenova/LaBSE`・`onnx-community/bge-m3-ONNX` に ONNX（int8/q4）がある（transformers.js 用。**ブラウザでの実走は今回未検証**）。
**CPU**: 4 コア・GPU なしで 4 モデルとも実行できた。MiniLM は 16,200 テキストを 487 秒（33 件/秒、混在長）。1 件の問い合わせ 約 250ms（Python/torch、起動後。ブラウザは未測定）。

### 5.2 実際に動かした結果（`rs/emb.py`、`out/*.txt`）

**(A) 喜び周辺（語だけ、「喜び」との cos）**

| 語群 | MiniLM | e5-small | LaBSE | BGE-M3 |
|---|---|---|---|---|
| 喜び=joie, plaisir, Freude, alegría, gioia, радость, فرح, खुशी, joy, 快乐, alegria（11語） | 0.74〜0.99 | 0.86〜0.94 | 0.83〜0.96 | 0.55〜0.79 |
| 反意（悲しみ, tristesse, Trauer, sadness） | 0.49〜0.61 | 0.82〜0.86 | 0.54〜0.64 | 0.53〜0.60 |
| 無関係（机, table, Stein, railway, impuesto, нога） | 0.11〜0.30 | 0.80〜0.83 | 0.22〜0.44 | 0.38〜0.50 |

読み方:
- MiniLM と LaBSE は、**同義 ≫ 反意 ＞ 無関係**の順に分かれ、閾値が引ける。
- **e5-small は全部 0.80 以上で、閾値が使えない**（順位だけなら使える）。
- **BGE-M3 は反意（sadness 0.60）が同義の一部（فرح 0.55）より近い**。絶対値の閾値は不可。
- **どのモデルでも反意語（悲しみ）は無関係より明らかに近い**＝「近い＝同じ意味」ではなく「関連」まで含む。
- joie（0.74）と plaisir（0.85）は **MiniLM では plaisir の方が 喜び に近い**。joie/plaisir の差は埋め込みでは安定して出ない。

**(B) bank（金融／岸）。** 10 言語 × 2 義の 20 語を、英語のアンカー「bank: a financial institution…」「bank: sloping land beside a river」への近さで分類:

| 入れ方 | MiniLM | e5 | LaBSE | BGE-M3 |
|---|---|---|---|---|
| 語だけ | 19/20 | 19/20 | 19/20 | 19/20 |
| 語＋英語定義 | 20/20 | 20/20 | 20/20 | 20/20 |
| 例文（各言語で書いた短文）のみ | 20/20 | 20/20 | 20/20 | 20/20 |

- 語だけでも各言語の「銀行」「川岸」は分かれる（ただし英語の bank 自体を語だけで入れると、金融寄りに引かれる：MiniLM は文脈つき金融 0.60、岸 0.25）。
- **同一義内の凝集（金融 vs 川岸）**: MiniLM 語だけ 金融内 0.98／岸内 0.65／跨ぎ 0.48 → **定義つき 0.94／0.88／0.21**、例文つき 0.93／0.94／0.23。**定義文・例文を足すと、2 義の分離（跨ぎの低さ）が明確になり、岸内の凝集も上がる**。e5 は跨ぎが 0.8 台で分離が弱い。
- 注意: 定義が英語なので、**定義つきで分類精度が上がるのは、定義が答えを教えている面がある**（循環に近い）。例文（各言語）でも同じ結果なのは根拠になる。

**(C) arm。** 「arm」との cos（語だけ）:

| | MiniLM | e5 | LaBSE | BGE-M3 |
|---|---|---|---|---|
| il braccio / le braccia / braccio / 腕 / bras / brazo / Arm / ذراع / 手臂 | 0.87〜0.99 | 0.83〜0.89 | 0.80〜0.92 | 0.53〜0.64 |
| ru рука / hi बाँह | 0.79 / **0.54** | 0.89 / 0.82 | 0.90 / 0.80 | 0.66 / 0.58 |
| 武器 arma / arme / Waffe / weapon | 0.43〜0.60 | **0.84〜0.95（arm 語より近い）** | 0.61〜0.75 | **0.49〜0.85（arma 0.80、arme 0.85 が arm 語を超える）** |
| 脚 leg / gamba | 0.61/0.43 | 0.88/0.85 | 0.71/0.69 | 0.57/0.60 |

- **MiniLM と LaBSE は arm 語群を正しくまとめる**が、hi बाँह は MiniLM で leg より遠い（0.54）。
- **BGE-M3 と e5 は、語だけだと arme/arma（武器）が腕より近い**＝**表記の似た別語に引かれる**。語単独での埋め込みは危険。
- **「il braccio」と「le braccia」**の cos は 0.94(MiniLM)/0.96(e5)/0.86(LaBSE)/0.83(BGE)。ただし **「il braccio」と「il bracciolo（肘掛け）」も 0.83〜1.00**で、**単数と複数の違いも、別語（肘掛け）との違いも埋め込みでは区別できない**。性・複数は埋め込みに出ない（コーディネーターの想定通り）。

**(D) 規模のある検索（`rs/scale.py`、MiniLM）。** 現行データから 8 言語が揃う義を無作為に 900 件取り、先頭 300 件の**英語見出し**から、**各言語の訳語（語だけ 900 候補）**を検索:

| 言語 | fr | de | es | it | pt | ru | ar | hi |
|---|---|---|---|---|---|---|---|---|
| 1位が正解 | 0.61 | 0.55 | 0.67 | 0.57 | 0.63 | 0.66 | 0.46 | 0.54 |
| 5位以内 | 0.69 | 0.66 | 0.74 | 0.68 | 0.74 | 0.80 | 0.61 | 0.68 |

→ **語だけの埋め込み検索は 1 位で 5〜7 割**。多義語・同義語の別候補が上に来る（失敗の多くは「正解でないが妥当」な語、と推測。全件の目視はしていない）。
「語＋英語定義」で同じ検索をすると 1 位 0.96〜1.00 になったが、**問い合わせ側と候補側に同じ定義文を入れているため循環した数値で、性能の証拠にならない**（結果は記録のみ）。

### 5.3 検索の仕組みとデータ量（見積もり）

- 事前計算で足りる。語（または語＋定義）のベクトルを静的ファイルにする。**ただし問い合わせ文字列を埋め込むために、ブラウザにモデルを載せる必要がある**（int8 で MiniLM/e5-small は約 118MB、LaBSE 472MB、BGE-M3 568MB。初回ダウンロードが重い。サーバー側で問い合わせを埋め込む案（Cloudflare Workers AI 等）も候補。未検証）。
- ベクトル量（int8、1 語 1 ベクトル）: 40,000 語 × 384 次元 ≈ **15MB**、100,000 × 384 ≈ 38MB、50,000 × 1024 ≈ 51MB。float32 なら 4 倍。
- 総当たりの近傍探索は 40,000 × 384 ≈ 1,500 万回の積和で、**ブラウザ JS でも数十ミリ秒の見込み（推測、未測定）**。数十万語までは近似探索（HNSW 等）不要。
- 現行は 4,627 義 × 8 言語 ≈ 37,000 語。ja・zh を足して 46,000 語程度。

### 5.4 埋め込みの限界

- **反意・関連語が近くなる**（悲しみ 0.5〜0.6 ＞ 無関係 0.1〜0.4）。
- **モデル間で距離の目盛りが違う**（e5 は全体が高い）。**閾値は固定できず、モデルごとに校正が要る**。
- **語だけは表記の類似に引かれる**（BGE: arme ＞ bras）。定義文・例文つきで入れる。
- 性・単複・冠詞は出ない（§5.2 C）。
- 「意味の単位をどう切るか」は埋め込みでは決まらない。**joie と plaisir は近いが別、は閾値でなく編集判断**。クラスタ化（階層クラスタリング等）は候補出しに使え、**確定は人間**。今回クラスタ化の実験は未実施（推測: 閾値は言語ペアと語の頻度でばらつく）。

### 5.5 WordNet 系は埋め込みの足場・答え合わせに使えるか

使える。§4.2 のとおり、**OMW の語の一致（票）＋定義文の埋め込み**が、人間確認に回す箇所を絞る道具になる。埋め込みだけ・語の一致だけより両方が良い。

---

## 6. 「人間には言語で見せるしかない」矛盾（コーディネーターの追加依頼）

**推奨: 意味は「言語を持たない ID」で指し、画面は「見る言語」で描く。**

- (a) **この形で実際に持っているか（実測）**
  - **OMW**: ILI（`i76310`）が言語中立 ID。言語別の語が lemma として付く。**gloss（定義文）は言語別に付けられる**が、実際には en 82,115・ja 82,115（全件）・es 13,187・de 13,367・it 1,653 で、**fr・pt・ar・zh は 0**。言語別定義が取れるのは実質 en・ja・es・de。
  - **Wikidata**: Q 番号（`Q935526`）が言語中立 ID。ラベル・説明は言語別（Q 番号ごとに多言語）。Lexeme の sense にも言語別 gloss。ただし**意味（Q）への紐付けは語の一部**（§3.1）。
  - **BabelNet**: synset ID（`bn:...`）＋ 500 言語。ただし非商用ライセンス。
- (b) **同じ見出しの別の意味を言語に依らず見分ける手がかり**: OMW・Wikidata とも **上位概念（hypernym、`instance of`）**がある。OMW は定義文・例文・関係（上位・下位・部分など）。Wikidata は画像（P18。**今回は未検証**）。BabelPic は synset に画像を紐付けている（§8）。**ILI と Q 番号の間で関係が違う**ので、自前 ID に両方を併記する。
- (c) **joie と plaisir（厳密な一致と近似）**: **WordNet 系は「近い synset どうしの関係」を持つ**（上位・下位・類似 `similar to`・属性 `attribute` など。今回 OMW 2.0 の関係の種類は個別には数えていない）。joie と plaisir は §1.2 のとおり**別 synset（感情／喜びを与えるもの）**に分かれ、plaisir は両方に入る。厳密一致は「同じ ID に結ぶ」、近似は「**近い意味 ID どうしのリンク（関連・上位）**」として**別の列に分けて持つ**のが良い。埋め込みの距離は**近似リンクの候補出し**には使えるが、**厳密／近似の判定そのものには不安定**（§5.4）。

要点: **ID は番号（読まれない）、定義は言語別（作業用は英語）、表示言語はスイッチ**。多言語定義は最初は英語＋ja のみで良い（ja は OMW に全件ある）。

---

## 7. 推奨と最初の小さい単位

### 7.1 できる範囲／できない範囲

- **できる**: 意味に語がぶら下がる構造（OMW ILI／Wikidata Q を外部キー併記）。fr de es it pt ru の性・複数形（Wiktionary・Wikidata）。意味 ID から任意言語の語へ、語から意味への検索（語＋定義文の埋め込み＋表記検索の併用）。
- **自動では足りない**: ar・hi（性のデータは Wiktionary で足りるが、**意味への結び付けデータが OMW/Wikidata に無い**）。ru も OMW に無い。**ja・zh は見出し訳で十分取れる**（OMW ja が強い）。
- **データに無く、規則や手作業で足すもの**: it の性が変わる複数（il braccio→le braccia）、es の el agua（f で el）、ar の「人以外の複数は女性単数扱い」、de/ru の複数での性の無効化。いずれも**言語ごとの規則として別に持ち、語には「複数の扱い」の例外だけ記録**する（推測、設計案）。**Wiktionary の head 文字列に例外が書かれているので、機械抽出＋人間確認で足せる**（braccio の例）。
- **人間確認が要る箇所**: (1) 意味の切り方（どの synset を 1 つの意味に統合するか、joie/plaisir を分けるか）。(2) 語と意味の結び付け（§4.2、約 15〜20% 前後）。(3) 同形異義（de Bank、es placer）。(4) ar・hi・ru の語選び。(5) 性が 2 つある語（fr amour m or f）。(6) 複数形の例外。(7) 定義文の言語別翻訳。

### 7.2 推奨データの土台

1. **意味 ID**: 自前の安定した ID（番号）。外部キーとして `ili`（OMW）・`wikidata_q`・`pwn30` を任意で併記（無いものは空）。
2. **意味ごとに**: 英語の作業用定義（OEWN 定義または現行 `gloss_en`）、ja の定義（OMW ja から）、言語別の語 0 個以上、近い意味へのリンク（関連／上位）。
3. **語（lexeme）**: 言語・見出し・品詞・性（0〜複数）・単数形・複数形（＋複数時の性・冠詞の扱い）。出典は Wiktionary／Wikidata。**SA（継承）データと自作データを別ファイルに分ける**。
4. 埋め込みは**成果物には入れず**、検索用インデックスとして**再生成可能な派生物**にする（モデルは MiniLM か LaBSE。BGE-M3 は語だけだと危険）。

### 7.3 最初の小さい単位

**100 意味 × 10 言語**（現行 4,592 語から頻出・多義・性が割れる語を選ぶ。joy, pleasure, arm, water, bank, key, love, freedom, braccio 系、agua 系、amour 系、Bank 系を含める）。1 意味あたりに: ILI と Q の確認、各言語の語（性・複数・複数の特例）、英語＋ja の定義。ここで**人間確認の工数（1 意味あたり何分か）**を測れば、全体の見積もりが取れる。

### 7.4 リスク

- ライセンス: Wiktionary は SA。BabelNet は非商用。OMW は個別（CeCILL-C・CC BY/SA・Princeton）。**混ぜた時の最終ライセンスの確認は未実施**。
- OMW の品質（fr の誤り、de の ILI ずれ、ar の狭さ）。ru・hi は別資源探しが先。
- 意味の粒度の決め方に作者の編集判断が要り、機械化しにくい。
- 埋め込みのモデルが更新されるとベクトルが変わる。再生成できる形にしておく。
- gpt-image 系の廃止・料金変更（§8.3）。

---

## 8. 「世界初」か：先行事例・費用・画風の一貫性

### 8.1 先行事例（検索で確認した範囲）

| 先行例 | 確認した内容（URL） | 意味中心 | 多言語の語 | 性・複数 | 絵（画風統一） |
|---|---|---|---|---|---|
| **ImageNet** | WordNet の 21,841 synset に Web 画像 14,197,122 枚（2014 時点）。研究・教育の非商用目的でのみアクセス可（https://en.wikipedia.org/wiki/ImageNet 、https://image-net.org/about） | ○ | × | × | ×（実写の寄せ集め） |
| **BabelPic** | BabelNet の synset に画像。手作業ラベル 2,733 synset／14,931 枚、シルバー 42,769 synset／327,248 枚。**CC-BY-NC 4.0**（https://sapienzanlp.github.io/babelpic 、https://aclanthology.org/2020.acl-main.425） | ○ | ○（BabelNet） | × | ×（実写） |
| **ARASAAC＋Arasaac-WN** | 画風の統一されたピクトグラム（**画風の統一は検索では直接確認できず、推測**）。8,000〜10,000 超のピクトグラム、20 言語、WordNet 紐付け（https://github.com/getalp/Arasaac-WN 、https://aclanthology.org/2020.lrec-1.21 、https://www.ecml.at/en/Resources/ICT-tools/InventoryID/342）。**CC BY-NC-SA** | ○（WordNet 経由） | ○ | **未確認** | ○（推測） |
| IndoWordNet と OpenClipArt | synset ごとに OpenClipArt の画像を候補→辞書編集者が確認（https://aclanthology.org/2016.gwc-1.23） | ○ | ○（インド語） | × | ×（寄せ集め） |
| Wiktionary:Picture dictionary | 「全言語の絵つき見出しの DB」を目指す**提案ページ**。画像は Commons の寄せ集め（https://en.wiktionary.org/wiki/Wiktionary:Picture_dictionary） | △（主題別一覧） | ○ | × | × |
| Wikidata Lexemes | sense→Q（言語中立）、性、複数形、CC0。**画像は Q 側（P18。今回は未検証）**。自分で SPARQL で確認（§3.1） | ○ | ○ | ○ | ×（画像はまちまち） |
| 名詞の性の学習アプリ | Gendie（7 言語、語単位、画像の記載なし、GPL。https://f-droid.org/packages/com.languageapp.gendie/ ）、LerneQ・Article Buster（**ドイツ語のみ**、絵と色つき。Article Buster は約 100 語の絵が無料と説明。App Store 掲載） | × | × | ○ | ○（ドイツ語のみ） |
| Drops 等の絵つき語彙アプリ | 絵で記憶させる。性の明示は確認できず（第三者レビュー）（検索結果の要約、公式未確認） | △ | ○ | **未確認** | ○ |

### 8.2 「世界初」と言える部分と言えない部分

- **言えない**: 意味中心（WordNet・BabelNet・Wikidata）、意味ごとの画像（ImageNet、BabelPic）、**統一画風の多言語ピクトグラム辞書（ARASAAC＋WordNet）**、名詞の性の学習アプリ、性つき多言語辞書データ（Wikidata・Wiktionary）。
- **言える可能性がある（検索した範囲では見つからなかった。「世界初」の断定はできない）**: **次の全部を同時に満たすもの**。(1) 意味 ID を中心に持ち、(2) 8 言語の語に性・冠詞・複数形（**複数での性の変化も含む**）が付き、(3) **意味ごとに画風の揃った挿絵が数千枚ある**、(4) 検索がどの言語からでも入れ、(5) 自由に使えるライセンス。最も近いのは **ARASAAC＋Arasaac-WN**（意味中心・多言語・統一画風）だが、**性・複数は確認できず、非商用 SA**。
- 注意: 検索は英語中心で 10 件程度。**商用アプリ（Drops・Memrise 等）や紙の絵入り辞典（Duden Bildwörterbuch 等）の内部は確認できていない**。「世界初」と書くなら**「～を同時に満たす公開辞書としては、調べた範囲で見当たらない」**程度の言い方が安全（推測）。

### 8.3 費用：画像生成

OpenAI の公式ドキュメント（https://developers.openai.com/api/docs/guides/image-generation 、料金表 https://developers.openai.com/api/docs/pricing ）で確認:

- gpt-image-2 の 1 枚あたり（公式の「Historical output costs」表）:

| 品質 | 1024×1024 | 1024×1536 | 1536×1024 |
|---|---|---|---|
| low | $0.006 | $0.005 | $0.005 |
| medium | $0.053 | $0.041 | $0.041 |
| high | $0.211 | $0.165 | $0.165 |

- トークン単価（標準）: 出力画像 $30／100 万トークン、入力画像 $8、入力テキスト $5。**Batch は半額**（出力 $15／100 万）。
- **注意**: モデルページ（https://developers.openai.com/api/docs/models/gpt-image-2）では gpt-image-2 の状態が **"Deprecated"**、後継は gpt-image-2.5（flare/sunburst）・2.6。**2.5/2.6 の 1 枚あたりは公式では出ておらず**、第三者の記事は「2.5 は 1024² で low $0.006／medium $0.013／high $0.053」と書く（**未確認の引用**）。出力トークン単価は同じなので、**画像のトークン数が違う**ということ（推測）。入力に参照画像を付けると入力画像トークンの費用が加わる。

概算（gpt-image-2、1024×1024、単純な掛け算。再生成・失敗分は含めない）:

| 枚数 | low | medium | high | medium＋Batch |
|---|---|---|---|---|
| 1,000 | $6 | $53 | $211 | $26.5 |
| 3,000 | $18 | $159 | $633 | $79.5 |
| 5,000 | $30 | $265 | $1,055 | $132.5 |

**実際は不採用・再生成が出る**（採用率 30〜50% なら 2〜3 倍。推測）。2.5 の medium が $0.013 の場合は 1,000 枚 $13、5,000 枚 $65（第三者値に基づく推測）。

**他の選択肢**（一言）:
- ローカル画像モデル（ComfyUI 上の Qwen-Image・FLUX 系など）: **無料に近い（電気代と時間）**。**LoRA を自前で学習すれば画風を固定しやすい**。一方、1 枚あたりの時間とセットアップが要る。品質・一貫性は LoRA 次第（推測。今回は実験していない）。
- 商用 API（OpenAI）: 手軽で品質が高いが、**画風は毎回の揺れがある**。参照画像と共通プロンプトで寄せる。モデルの廃止（上記）に注意。

### 8.4 画風を数千枚で保つ方法

検索で確認できた範囲（実例は少ない）:
- **スタイル LoRA**: 50〜200 枚程度の揃った画像で学習し、プロンプトの記述語と seed を固定して使う、という手順書（https://huggingface.co/blog/alvdansen/training-lora-m3lt 、https://docs.krea.ai/developers/tutorials/train-image-style 、https://comfy.org/hub/workflows/qwen-image-illustration-lora-e41b80eb587d/ ）。学習用は主題を変えて画風を一定にするのが定石。
- **共通プロンプト＋参照画像**: 同じ先頭プロンプトと基準画像を毎回渡す（API でも可。**数千枚規模での一貫性の実例は検索で見つからなかった**）。
- 実例（小規模）: Article Buster が約 100 語を単一の画風（papercraft）で揃えている、という App Store の説明のみ。**数千枚で画風を保った公開事例は見つからなかった**（存在しないとは限らない）。
- 数千枚なら「**LoRA で土台を固定＋バッチ生成＋採否は人間が一覧で選ぶ**」が現実的（推測。今回は実験していない）。

---

## 9. 付録：根拠と再現

- OMW 取得: `wn.download('cili:1.0')`, `wn.download('omw-en:2.0')`（fr/es/it/pt/arb/cmn/ja 同 2.0）、`odenet:1.4`、`oewn:2025`。ILI 経由の引き方は `wnex.py`。統計は `wnstat.py`。
- kaikki: `https://kaikki.org/dictionary/<Language>/meaning/<1文字>/<2文字>/<語>.jsonl`、`kkget.py`。
- Wikidata: `https://www.wikidata.org/wiki/Special:EntityData/L9115.json`、SPARQL `https://query.wikidata.org/sparql`（`sp.py`、`lexcount.py`）。
- 埋め込み: `emb.py`（A〜C）、`scale.py`（D）、`bind.py`・`bind2.py`（§4.2）。結果は `out/`。
- 未実施: ブラウザでの transformers.js 実走、BabelNet API 照合、OMW 関係の種類の集計、Wikidata の P18 画像、クラスタ化実験、ルーヴェン等による閾値校正、BGE-M3/LaBSE の大規模検索（時間とディスクの都合。LaBSE の大規模検索は途中で中止）。
- ディスク: scratchpad の `rs/hf`（モデル約 4.8GB）と `rs/wndata`（524MB）は消していない（削除コマンドが拒否された）。
