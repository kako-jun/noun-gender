// scripts/gen-types.ts が data/schema/word.schema.json から作るファイル。手で直さない。
// schema を変えたら npm run gen-types で作り直す（CI は node scripts/gen-types.ts --check で確かめる）。
// 型は schema より緩い（pattern・minLength・if/else などの制約は型に出さない。検査は scripts/validate.py）。

/** 1語1ファイル data/words/{slug の先頭1文字}/{slug}.json の形。仕様は docs/data-model.md。ここで書けない検査（rep・id・retired の相互関係、ファイル名との一致など）は docs/data-model.md の「検査の規則」にあり、scripts/validate.py が行う。 */
export type Word = {
  /** 英語の見出し語（小文字）。slug は en の空白を _ に置き換えたもの。大文字の表記は senses[].form に持つ。 */
  en: string & NoControl;
  /** 代表の意味の id。senses のどれかの id と同じ値（E08。schema の外で検査）。 */
  rep: SenseId;
  /** 次に新しい意味へ振る id。senses と retired のすべての id より大きい（E07。schema の外で検査）。減らさない。 */
  next_id: number;
  /** 認めた意味。id の昇順に並べる。 */
  senses: Sense[];
  /** まだ意味として認めていない英語の説明文。id を持たない。空でも省かない。 */
  draft_senses: Text[];
  /** 消した意味の id の記録。id の昇順に並べる。空でも省かない。 */
  retired: Retired[];
};

/** 制御文字（改行・タブを含む）、U+2028・U+2029、目に見えない文字（U+200B・U+2060・U+FEFF）、文字の向きを変える制御文字（U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069）、対になっていないサロゲートを含まない。U+200C・U+200D（hi などで正しく使う）は許す。 */
export type NoControl = string;

/** 空でない1行の文字列。先頭と末尾に空白がない。 */
export type Text = string & NoControl;

export type SenseId = number;

/** 訳語（と性）がこの意味のものかについての印。legacy: 旧データから移しただけ / filled: 意味の id を見て記入 / reviewed: 人が確認。 */
export type Status = "legacy" | "filled" | "reviewed";

/** ja・zh は旧データから移す訳が無いので legacy を使わない。 */
export type StatusNoLegacy = "filled" | "reviewed";

export type Sense = {
  id: SenseId;
  /** この意味の英語の本当の綴りが en と違うときの表記（例 Turkey、façade、jack-o'-lantern）。大文字・アクセント付きの文字・アポストロフィのどれかを1つ以上含む。アポストロフィは単語の中か末尾に1つずつ置く（先頭と2つ続きは不可）。NFD に分解してアクセント記号を除き、小文字にして æ・œ・ß を ae・oe・ss に、’ を ' に置き換え、アポストロフィを除いて空白を _ にすると slug と同じになる（E11。schema の外で検査。docs/data-model.md 3.2）。 */
  form?: string & NoControl;
  gloss_en: Text;
  example_en?: Text;
  /** 言語ごとの訳。キーが無い言語は「訳は未収録」。キーの順序は fr, de, es, it, pt, ru, ar, hi, ja, zh。 */
  tr: {
    fr?: TrMF;
    de?: TrMFN;
    es?: TrMF;
    it?: TrMF;
    pt?: TrMF;
    ru?: TrMFN;
    ar?: TrMF;
    hi?: TrMF;
    ja?: TrLabel;
    zh?: TrLabel;
  };
};

/** fr, es, it, pt, ar, hi の訳。性は m・f・mf。複数形だけの名詞（plural_only）でも性は必須。 */
export type TrMF = {
  word: Text;
  gender: "m" | "f" | "mf";
  plural_only?: true;
  gloss?: Text;
  example?: Text;
  status: Status;
};

/** de, ru の訳。性は m・f・n・mf。plural_only: true のときだけ gender を省ける。 */
export type TrMFN = {
  word: Text;
  gender?: "m" | "f" | "n" | "mf";
  plural_only?: true;
  gloss?: Text;
  example?: Text;
  status: Status;
};

/** ja, zh の訳。word は短い見出し訳（例 銀行）。性は持たない。 */
export type TrLabel = {
  word: Text;
  gloss?: Text;
  example?: Text;
  status: StatusNoLegacy;
};

/** 消した意味。merged_into はまとめ先の意味の id（今ある意味）。まとめ先が無く捨てた意味では merged_into を省く。 */
export type Retired = {
  id: SenseId;
  merged_into?: SenseId;
};
