# patch の書き方（意味 1つぶん）

[add-meanings.md](add-meanings.md) の手順2で、意味ごとの書き手（サブエージェント、または自分）が読む規約。

書き手の仕事: 1つの意味について patch（JSON の object 1つ）を `WORK/p/mNNN.json` に書く。見本は完成した `data/meanings/m001.json`〜`m003.json`（words の1語は `[word, article, gender, plural, pluralArticle, tier]` の配列に直して書く）。材料は `WORK/batch.json` の自分の意味（旧データの英語の定義・例文・訳・性）と `data/pending/mNNN.json`（骨組み）。**材料の語と性は誤りうる**（別の意味の語が混ざることがある）。他のファイルは書き換えない。

## 形

```json
{"id":"mNNN","domain":"object","broader":{"ja":"上位語","en":"hypernym"},
 "gloss":{"ja":"…","en":"…","zh":"…","fr":"…","de":"…","es":"…","it":"…","pt":"…","ru":"…","ar":"…","hi":"…"},
 "example":{"ja":"…**語**…","…":"11言語"},
 "words":{"ja":[[word,article,gender,plural,pluralArticle,tier]],"…":"11言語"}}
```

- `domain` は `body person food nature time place object animal emotion abstract culture tech economy` のどれか（骨組みの値は仮）。
- 言語は ja en zh fr de es it pt ru ar hi。words は言語ごとに「その意味を表す名詞を全部」。語の無い言語は `[]`。
- **語のある言語には最低1語 `same`**。
- tier: `same` 同じ意味 / `near` 近い意味（上位・下位・用法が少し違う）/ `related` ゆるく関連。near の語だけ7番目に `{"gloss_en":"その語専用の英語の定義","example":"その語専用の例文（**語**を含む）"}`。この2つは `apply_patch.py` の検査で必須だが、`data/pending/` には保存されず画面にも出ない（レビューの対象外）。
  - **same は日常語だけ**。口語（mom・maman・mamma）、文語・詩語（hi पर्वत・वृक्ष、ja 河川）、専門的・硬い語、地域語（carro・Wagen）、範囲が狭い／広い語は near。

## 冠詞・性・複数形

- article: fr la/le/l'（母音・無音 h の前は l'）、de der/die/das、es el/la、it il/lo/la/l'、pt o/a、ar は定冠詞 `ال`（語・複数とも）。ja zh en ru hi は `null`。**fr de es it pt ar の語は article を null にしない**。
- gender: `m f n mf`（n は de・ru だけ）。ja en zh は `"—"`。
  - 複数の性を持つ語は、この意味で最も一般的な性を取る。語尾（es -o/-a、ru -а/-о、ar ة）は傾向で規則ではない。
  - **mf**（人を表す名詞）: 見出しに載せる形そのものが男女どちらの人にも使われる語だけ（fr élève・médecin・enfant、it insegnante・giapponese、es estudiante、pt estudante、de Tote、hi दोस्त・डॉक्टर）。男女で語形が分かれる語（fr ami/amie、es vecino/vecina、de Nachbar/Nachbarin、ru сосед/соседка、ar جار/جارة）は載せた形の性（通常は男性形の `m`）。人以外に mf を使わない。fr の国籍名詞は大文字（Japonais）、es it pt は小文字。
- plural / pluralArticle: ja zh は null。en は複数形だけ（冠詞なし）。fr `les`、es `los/las`、it `i/gli/le`、pt `os/as`、de は常に `die`、ar `ال`。ru hi は複数冠詞 null。単複同形（de Ufer、hi बैंक）は同じ語を入れる。
  - その意味のまま実際に使う複数形は入れる（感情名詞も）。物質名詞、天体・唯一のもの、複数で意味が変わる語は null。
  - **複数専用語**（ru часы）は見出しに複数形を入れ、plural は null、pluralArticle に複数冠詞（冠詞のある言語）、性のある言語の gender は `"—"`。
- 語が `[]` の言語でも、例文の `**…**` は必要（抜けは手順6の検査で初めて落ちる）。
- **複数専用語でない語の plural が null なら pluralArticle も null**（`apply_patch.py` は逆向き＝複数形があるのに冠詞が無い、しか検査しない）。
- ar の月名は実際には冠詞を取らないが、現行の検査は ar の語に article を必須にする。誤った冠詞を出さないため、直せるようになるまで ar の words は `[]` にする（未解決の道具の制限）。
- 表記: ru はアクセント記号なし、ar は母音記号なし、zh は簡体字、pt はブラジル基準、hi は標準表記（आँख）。語に冠詞を含めない。de の名詞は大文字始まり。

## gloss と example

- gloss は各言語の短い1文。名詞としての意味を書く。**見出し語を定義に使わない**（循環定義）。ただし循環を避けて意味を変えない。意味の範囲と語をそろえる。事実を確かめる（卵は「丸い」でなく楕円）。
- example は各言語の語を使った自然な1文（直訳でない）。名詞用法。固有名詞を不必要に入れない。**`**…**` の中は、その言語の words のどれかと完全一致**（語形変化させない。単数の見出し語そのもの。冠詞は `**` の外）。words が `[]` の言語でも example は必要で、`**…**` を1か所入れる（照合はされない）。
  - ar: 名詞を目的語にしない（対格の語尾が要って一致しなくなる）。主語・前置詞の後・名詞文にする。所有接尾辞が要る文は避ける。
  - ru: 見出し語を文頭に置かない（大文字になる）。主格のまま入る文にする。
  - hi: 直格のまま入る文にする。
- 句読点は言語の標準（ja zh は全角、ar は `.`、hi は `।`）。near の gloss_en・example も同じ。

## 検査と報告

```bash
uv run --with jsonschema==4.26.0 python3 scripts/pipeline/apply_patch.py WORK/p/mNNN.json --check
```

errors=0 にする。**直したら必ず再実行する**。報告は短く: ファイルのパス、各言語の語・性・tier を1行ずつ、迷った点。
