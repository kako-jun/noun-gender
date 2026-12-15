// 語ページ /word/{slug} の組み立ての部品（docs/data-model.md 10章の 95.〜101.、設計第2版 6章）。
// node: を使わない純粋な関数だけを置く。'use client' の語ページ（WordPageClient.tsx）と、ビルドのときだけ動く data.ts の両方が使う
// （AW-05 が 'use client' のファイルから data.ts に届くことを止めているため、data.ts から分けた）。
// Node のテスト（scripts/tests/）も直接 import するので、import のパスに .ts まで書き、型だけの import は import type にする。
// '@/' と node: は import しない（AW-04）。index-table.ts は型だけを使う（語ページから索引の部品に届かないように。AW-06）。

import type { Sense, Word } from "../types/word.ts";
import type { CardTranslation, TranslationGender } from "./index-table.ts";

/** 語ページの訳の言語の順（一覧のカードの CARD_LANGS・画面の SUPPORTED_LANGUAGES と同じ。ja・zh は見出しにだけ使う） */
export const WORD_LANGS = ["ar", "fr", "de", "hi", "it", "pt", "ru", "es"] as const;

/** 代表の意味 */
export function repSense(word: Word): Sense {
  const s = word.senses.find((x) => x.id === word.rep);
  if (s === undefined) throw new Error(`${word.en}: rep ${word.rep} を id に持つ意味が無い`);
  return s;
}

/** 語の見出しの表記: 代表の意味の form、無ければ en（docs/data-model.md 10章の 1.） */
export function headingOf(word: Word): string {
  return repSense(word).form ?? word.en;
}

/** 語の slug: en の空白を _ にしたもの（docs/data-model.md 2章） */
export function slugOf(word: Word): string {
  return word.en.replaceAll(" ", "_");
}

/** 語ページに出す意味の順: 代表の意味が先、残りは id の昇順（10章の 7.）。語ページの番号（1. 2. …）はこの並びの順で、id とは違うことがある */
export function orderedSenses(word: Word): Sense[] {
  const rep = repSense(word);
  const rest = word.senses.filter((s) => s.id !== rep.id).sort((a, b) => a.id - b.id);
  return [rep, ...rest];
}

/**
 * 見出し訳を選ぶ規則（10章の 96.）。UI の言語が ja なら ja、zh なら zh の見出し訳を返す。ほかの UI（"ja-JP"・"JA" も）、
 * または見出し訳が空なら ""。検索・一覧のカードの見出し訳（SearchResults）と語ページの意味の見出し（senseHeading()）の両方がこれを使う。
 */
export function labelFor(locale: string, ja: string, zh: string): string {
  if (locale === "ja") return ja;
  if (locale === "zh") return zh;
  return "";
}

/**
 * 意味の見出し（10章の 96.）。labelFor() で見出し訳（tr.ja.word・tr.zh.word）が選べれば見出し訳を見出しにし、
 * gloss に gloss_en を返す。無ければ gloss_en を見出しにし、gloss は null（同じ文を2回出さない）。
 */
export function senseHeading(sense: Sense, locale: string): { heading: string; gloss: string | null } {
  const label = labelFor(locale, sense.tr.ja?.word ?? "", sense.tr.zh?.word ?? "");
  if (label) return { heading: label, gloss: sense.gloss_en };
  return { heading: sense.gloss_en, gloss: null };
}

/** 意味の英語の表記（form、無ければ en）がページの見出し（headingOf()）と違えば、その表記を返す（番号の横に出す。turkey の意味2の Turkey）。同じなら null */
export function senseForm(word: Word, sense: Sense): string | null {
  const form = sense.form ?? word.en;
  return form === headingOf(word) ? null : form;
}

/** ★代表の意味の印を出すか: 意味が2つ以上の語だけ（10章の 97.） */
export function showRepMark(word: Word): boolean {
  return word.senses.length >= 2;
}

/** 意味の訳を WORD_LANGS の順に。mf と複数形だけの名詞も出す（de・ru の性の無い複数形は gender: null）。ja・zh は入れない */
export function senseTranslations(sense: Sense): CardTranslation[] {
  const out: CardTranslation[] = [];
  for (const language of WORD_LANGS) {
    const t = sense.tr[language];
    if (!t) continue;
    const gender: TranslationGender = t.gender ?? null;
    out.push({ language, translation: t.word, gender, pluralOnly: t.plural_only === true });
  }
  return out;
}

/**
 * 消した意味の id の置き場所（10章の 99.。3.8）。merged_into がある id は、まとめ先の意味の場所（into[まとめ先の id]）に、
 * 無い id（とまとめ先が senses に無い id）は意味の一覧の先頭（top）に置く。語ページはそこに空の <span id="s{id}"> を置き、
 * 古いリンク /word/{slug}#s{id} が JS を使わずにその場所へ飛ぶ。どの置き場所も id の昇順（retired の並びに頼らない）。
 * 今の意味の id と同じ id の記録は飛ばす（同じ id="s{n}" が2つできないように。validate.py は止めるが、この関数は壊れない）。
 */
export function retiredAnchors(word: Word): { top: number[]; into: Record<number, number[]> } {
  const ids = new Set(word.senses.map((s) => s.id));
  const top: number[] = [];
  const into: Record<number, number[]> = {};
  for (const r of [...word.retired].sort((a, b) => a.id - b.id)) {
    if (ids.has(r.id)) continue;
    if (r.merged_into !== undefined && ids.has(r.merged_into)) (into[r.merged_into] ??= []).push(r.id);
    else top.push(r.id);
  }
  return { top, into };
}

/** 語ページに出す意味の訳に status: legacy が1つでもあるか（ページに1行だけ注記を出す。10章の 100.） */
export function hasLegacy(word: Word): boolean {
  return word.senses.some((s) => Object.values(s.tr).some((t) => t?.status === "legacy"));
}
