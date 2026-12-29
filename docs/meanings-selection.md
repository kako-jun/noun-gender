# 最初の100意味の選定（暫定・Issue #8）

在庫（`data/words/`。当初4,592語）から選んだ最初の100意味と m101 の記録。以後の束の選び方は [add-meanings.md](./add-meanings.md)（`next_batch.py` が順番を決め、選定表は足さない）。使った語義は在庫から消してある。データの形は `data/schema/meaning.schema.json`、検査は `scripts/validate_meanings.py`。

## 選び方

- 多義語・同形異義語は意味ごとに別の意味（別 ID）。選定内で同じ英語の語が2意味以上ある語を「多義語」とした（29意味・14語）。
- 残りは基本語（体・人・食べ物・自然・時間・場所・道具・動物・感情・抽象）。性が割れやすい語（太陽 fr m / de f、月 fr f / de m、死 fr f / de m、手 hi だけ m、水 de n など）と、人を表す名詞を含める。
- ID は `m001`〜`m100`（言語を持たない）。`source` に旧データの出所＝英語キーを持つ（`{slug}#{意味 id}`。旧データの `draft_senses` は `{slug}#d1` から、画面には出さない）。
- 旧データに訳が無い意味（`draft_senses`、訳なしの意味2）の15件は、8言語の語・性を LLM が初稿として付けた（`source: llm`）。
- ja・zh・en: 旧データの `tr` に ja・zh の訳は無かった（見出し訳は旧データに存在しない）。ja・zh の語は LLM の初稿（`source: llm`）、en は旧データの見出し語（`form` があればそれ）。
- 人を表す名詞（friend・cousin・doctor・teacher・student・neighbor・japanese・dead）の8言語の性は、旧データの m を `mf` に置き換えた（`source: old-data-person:…`）。
- 全語 `checked: false`、`tier: same`、冠詞・複数形は未記入（null）。外部データ（Wiktionary 等）・2社判定は次の工程。`gloss`・`example`・`broader` は null（後工程）。
- 旧データの癖をそのまま引いた箇所がある（例: dead は旧データが複数形の語、child の es・it は niño・bambino）。次の工程の判定で直す。

## 内訳

| 分野 | 意味数 | うち多義語 |
|---|---|---|
| body（体） | 10 | 4 |
| person（人・家族） | 14 | 2 |
| food（食べ物） | 8 | 0 |
| nature（自然） | 17 | 6 |
| time（時間） | 7 | 2 |
| place（場所） | 7 | 1 |
| object（道具・物） | 15 | 4 |
| animal（動物） | 6 | 3 |
| emotion（感情） | 5 | 0 |
| abstract（抽象） | 5 | 1 |
| culture（文化・言語） | 3 | 3 |
| tech（技術） | 2 | 2 |
| economy（経済） | 1 | 1 |
| 合計 | 100 | 29 |

## 一覧

| ID | 英語キー | 分野 | 多義語 |
|---|---|---|---|
| m001 | bank#1 | economy | ○ |
| m002 | bank#d1 | nature | ○ |
| m003 | bat#1 | animal | ○ |
| m004 | bat#d1 | culture | ○ |
| m005 | spring#1 | time | ○ |
| m006 | spring#d1 | object | ○ |
| m007 | spring#d2 | nature | ○ |
| m008 | mouse#1 | animal | ○ |
| m009 | mouse#d1 | tech | ○ |
| m010 | bark#1 | animal | ○ |
| m011 | bark#d1 | nature | ○ |
| m012 | nail#1 | object | ○ |
| m013 | nail#d1 | body | ○ |
| m014 | palm#1 | body | ○ |
| m015 | palm#d1 | nature | ○ |
| m016 | pupil#1 | person | ○ |
| m017 | pupil#d1 | body | ○ |
| m018 | star#1 | nature | ○ |
| m019 | star#d1 | person | ○ |
| m020 | current#1 | nature | ○ |
| m021 | current#d1 | tech | ○ |
| m022 | ball#1 | object | ○ |
| m023 | ball#d1 | culture | ○ |
| m024 | period#1 | time | ○ |
| m025 | period#2 | culture | ○ |
| m026 | temple#1 | place | ○ |
| m027 | temple#d1 | body | ○ |
| m028 | key#1 | object | ○ |
| m029 | key#d1 | abstract | ○ |
| m030 | hand#1 | body |  |
| m031 | eye#1 | body |  |
| m032 | heart#1 | body |  |
| m033 | head#1 | body |  |
| m034 | blood#1 | body |  |
| m035 | tongue#1 | body |  |
| m036 | mother#1 | person |  |
| m037 | child#1 | person |  |
| m038 | friend#1 | person |  |
| m039 | cousin#1 | person |  |
| m040 | doctor#1 | person |  |
| m041 | teacher#1 | person |  |
| m042 | student#1 | person |  |
| m043 | neighbor#1 | person |  |
| m044 | king#1 | person |  |
| m045 | queen#1 | person |  |
| m046 | japanese#1 | person |  |
| m047 | dead#1 | person |  |
| m048 | bread#1 | food |  |
| m049 | milk#1 | food |  |
| m050 | water#1 | food |  |
| m051 | apple#1 | food |  |
| m052 | wine#1 | food |  |
| m053 | egg#1 | food |  |
| m054 | salt#1 | food |  |
| m055 | fish#1 | food |  |
| m056 | sun#1 | nature |  |
| m057 | moon#1 | nature |  |
| m058 | sea#1 | nature |  |
| m059 | river#1 | nature |  |
| m060 | mountain#1 | nature |  |
| m061 | tree#1 | nature |  |
| m062 | flower#1 | nature |  |
| m063 | fire#1 | nature |  |
| m064 | wind#1 | nature |  |
| m065 | snow#1 | nature |  |
| m066 | sky#1 | nature |  |
| m067 | day#1 | time | 単位としての日。ja は「日」（丸一日の「一日」は m101 に分けた） |
| m068 | night#1 | time |  |
| m069 | year#1 | time |  |
| m070 | week#1 | time |  |
| m071 | morning#1 | time |  |
| m072 | house#1 | place |  |
| m073 | city#1 | place |  |
| m074 | school#1 | place |  |
| m075 | room#1 | place |  |
| m076 | street#1 | place |  |
| m077 | garden#1 | place |  |
| m078 | knife#1 | object |  |
| m079 | table#1 | object |  |
| m080 | chair#1 | object |  |
| m081 | door#1 | object |  |
| m082 | window#1 | object |  |
| m083 | book#1 | object |  |
| m084 | clock#1 | object |  |
| m085 | bed#1 | object |  |
| m086 | car#1 | object |  |
| m087 | spoon#1 | object |  |
| m088 | mirror#1 | object |  |
| m089 | dog#1 | animal |  |
| m090 | cat#1 | animal |  |
| m091 | spider#1 | animal |  |
| m092 | joy#1 | emotion |  |
| m093 | fear#1 | emotion |  |
| m094 | love#1 | emotion |  |
| m095 | anger#1 | emotion |  |
| m096 | hope#1 | emotion |  |
| m097 | death#1 | abstract |  |
| m098 | life#1 | abstract |  |
| m099 | dream#1 | abstract |  |
| m100 | truth#1 | abstract |  |
| m101 | day#d1 | time | m067 の「単位としての日」から分けた「朝から晩まで過ごす丸一日（一日）」。ja の m067 は「日」、m101 は「一日」 |
