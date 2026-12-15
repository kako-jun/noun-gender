// 語ファイル data/words/ をビルドのときだけ読む（docs/data-model.md 2章・3章、設計第2版 8章 5.）。
// import するのは語ページ（src/app/word/[slug]/page.tsx）と src/app/sitemap.ts だけ。ブラウザと Worker では読まない
// （語ページはビルドで静的に作る）。Node のテスト（scripts/tests/）も直接 import するので、import のパスに .ts まで書く。

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Word } from "../types/word.ts";

/** slug の形（docs/data-model.md 2章） */
export const SLUG_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** サイトの URL（sitemap と語ページの og:url） */
export const SITE_URL = "https://noun-gender.llll-ll.com";

/** 語ファイルのディレクトリ。next build はリポジトリの根で動く */
export function wordsDir(): string {
  return join(process.cwd(), "data", "words");
}

/**
 * 全部の語の slug（ASCII のバイト順。ファイル名でなく slug で並べる）。
 * words の中に語ファイルでない物（{slug の先頭1文字}/{slug}.json の形でない物・slug が 2章の形に合わない物・.json でない物・
 * words の直下のファイル・シンボリックリンク）があれば投げる（docs/data-model.md 10章の 87.）。黙って飛ばすと語ページが欠けても気づかない。
 */
export function listSlugs(dir: string = wordsDir()): string[] {
  const slugs: string[] = [];
  const bad = (rel: string, why: string): never => {
    throw new Error(`語ファイルでない物が ${join(dir, rel)} にある: ${why}`);
  };
  for (const sub of readdirSync(dir, { withFileTypes: true })) {
    if (sub.isSymbolicLink()) bad(sub.name, "シンボリックリンクは置けない");
    if (!sub.isDirectory()) bad(sub.name, "words の直下にはディレクトリだけを置く");
    for (const f of readdirSync(join(dir, sub.name), { withFileTypes: true })) {
      const rel = join(sub.name, f.name);
      if (f.isSymbolicLink()) bad(rel, "シンボリックリンクは置けない");
      if (!f.isFile() || !f.name.endsWith(".json")) bad(rel, "ディレクトリの中には .json のファイルだけを置く");
      const slug = f.name.slice(0, -".json".length);
      if (!SLUG_PATTERN.test(slug)) bad(rel, `slug ${JSON.stringify(slug)} が ${SLUG_PATTERN.source} に合わない`);
      if (slug[0] !== sub.name) bad(rel, `slug ${slug} の語ファイルは ${slug[0]}/${slug}.json に置く`);
      slugs.push(slug);
    }
  }
  return slugs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** 語ファイルを丸ごと読む。slug が 2章の形に合わない、またはファイルが無ければ null。JSON として読めなければパスを書いて投げる */
export function readWord(slug: string, dir: string = wordsDir()): Word | null {
  if (!SLUG_PATTERN.test(slug)) return null;
  const path = join(dir, slug[0], `${slug}.json`);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  try {
    return JSON.parse(text) as Word;
  } catch (e) {
    throw new Error(`語ファイル ${path} を JSON として読めない: ${(e as Error).message}`, { cause: e });
  }
}

/** 代表の意味 */
export function repSense(word: Word): Word["senses"][number] {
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

/** 語ページの説明文とキーワードに出す言語の順（画面の SUPPORTED_LANGUAGES・一覧のカードの CARD_LANGS と同じ） */
export const META_LANGS = ["ar", "fr", "de", "hi", "it", "pt", "ru", "es"] as const;

/** 語ページの metadata（Next の Metadata に入る形。data.ts は next を import しないので形だけを書く） */
export type WordMetadata = {
  title: string;
  description: string;
  keywords: string[];
  openGraph: { title: string; description: string; url: string };
};

/**
 * 語ページ /word/{slug} の metadata（docs/data-model.md 10章の 90.）。見出しは headingOf()、訳は代表の意味の性が m・f・n の訳だけを
 * META_LANGS の順に。og:url は slug で作る（見出しの表記 /word/America は dynamicParams = false で 404 になる）。
 */
export function wordMetadata(word: Word): WordMetadata {
  const heading = headingOf(word);
  const rep = repSense(word);
  const translations = META_LANGS.flatMap((lang) => {
    const t = rep.tr[lang];
    return t && (t.gender === "m" || t.gender === "f" || t.gender === "n") ? [{ language: lang, translation: t.word }] : [];
  });
  const languages = translations.map((t) => t.language.toUpperCase()).join(", ");
  const description = rep.gloss_en
    ? `${heading}: ${rep.gloss_en}. Gender info in ${languages}.`
    : `Find the gender of "${heading}" in ${languages}.`;
  const title = `${heading} - Noun Gender`;
  return {
    title,
    description,
    keywords: [
      heading,
      "noun gender",
      ...translations.map((t) => t.translation),
      ...translations.map((t) => `${t.language} gender`),
    ],
    openGraph: { title, description, url: `${SITE_URL}/word/${slugOf(word)}` },
  };
}
