// 検索索引 public/data/index.{hash}.json の形（docs/data-model.md 8.1）。
// scripts/build-data.ts が書き、PR 5 の src/lib/search.ts が読む。実行時の import は無い。

/** 索引の形の版。形を変えたら1増やす（8.1 の version） */
export const INDEX_VERSION = 1;

/** 列の言語の順序（8.1 の langs）。性のある8言語、見出し訳の2言語の順 */
export const INDEX_LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"] as const;
/** 性のある8言語（rows の 3〜18 に訳語と性の符号を2つずつ持つ） */
export const INDEX_GENDER_LANGS = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi"] as const;
/** 見出し訳の2言語（rows の 19・20） */
export const INDEX_LABEL_LANGS = ["ja", "zh"] as const;

export type IndexLang = (typeof INDEX_LANGS)[number];
export type IndexGenderLang = (typeof INDEX_GENDER_LANGS)[number];

// rows の列の位置
/** 0: slug */
export const COL_SLUG = 0;
/** 1: 意味の id（整数） */
export const COL_ID = 1;
/** 2: 行の意味の英語の表記（form、無ければ en） */
export const COL_EN = 2;
/** 性のある8言語の訳語の列（性の符号はその次の列） */
export const COL_WORD: Readonly<Record<IndexGenderLang, number>> = {
  fr: 3, de: 5, es: 7, it: 9, pt: 11, ru: 13, ar: 15, hi: 17,
};
/** 性のある8言語の性の符号の列 */
export const COL_GENDER: Readonly<Record<IndexGenderLang, number>> = {
  fr: 4, de: 6, es: 8, it: 10, pt: 12, ru: 14, ar: 16, hi: 18,
};
/** 19: ja の見出し訳 */
export const COL_JA = 19;
/** 20: zh の見出し訳 */
export const COL_ZH = 20;
/** 1行の列の数 */
export const ROW_LENGTH = 21;

/**
 * norm の11欄が rows のどの列の検索キーか（英語の表記・fr・de・es・it・pt・ru・ar・hi・ja・zh の順）。
 * norm の欄 i は rows の列 NORM_COLS[i] の文字列に 8.2 の正規化をかけたもの。
 */
export const NORM_COLS = [2, 3, 5, 7, 9, 11, 13, 15, 17, 19, 20] as const;
/** norm の1行の欄の数 */
export const NORM_LENGTH = 11;

/** 性の符号。gender の値、plural_only: true なら後ろに +pl、gender の無い de・ru の複数形だけの名詞は pl、訳が無ければ "" */
export type GenderCode = "m" | "f" | "n" | "mf" | "m+pl" | "f+pl" | "n+pl" | "mf+pl" | "pl" | "";

/** rows の1行（1つの意味）。訳が無い言語は訳語も性の符号も "" */
export type IndexRow = [
  slug: string,
  id: number,
  en: string,
  frWord: string, frGender: GenderCode,
  deWord: string, deGender: GenderCode,
  esWord: string, esGender: GenderCode,
  itWord: string, itGender: GenderCode,
  ptWord: string, ptGender: GenderCode,
  ruWord: string, ruGender: GenderCode,
  arWord: string, arGender: GenderCode,
  hiWord: string, hiGender: GenderCode,
  ja: string,
  zh: string,
];

/** norm の1欄。0 は「検索キーが元の文字列を toLowerCase() しただけと同じ」 */
export type IndexNormField = string | 0;

/** norm の1行。11欄が全部 0 なら行ごと 0 */
export type IndexNorm =
  | 0
  | [
      en: IndexNormField,
      fr: IndexNormField,
      de: IndexNormField,
      es: IndexNormField,
      it: IndexNormField,
      pt: IndexNormField,
      ru: IndexNormField,
      ar: IndexNormField,
      hi: IndexNormField,
      ja: IndexNormField,
      zh: IndexNormField,
    ];

/** 索引のファイル全体。キーの順序は version・langs・rows・norm */
export type IndexFile = {
  version: typeof INDEX_VERSION;
  langs: IndexLang[];
  rows: IndexRow[];
  norm: IndexNorm[];
};
