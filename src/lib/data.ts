// 語ファイル data/words/ をビルドのときだけ読む（docs/data-model.md 2章・3章、設計第2版 8章 5.）。
// import するのは語ページ（src/app/word/[slug]/page.tsx）と src/app/sitemap.ts だけ。ブラウザと Worker では読まない
// （語ページはビルドで静的に作る）。Node のテスト（scripts/tests/）も直接 import するので、import のパスに .ts まで書く。

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Word } from "../types/word.ts";

/** slug の形（docs/data-model.md 2章） */
export const SLUG_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** 語ファイルのディレクトリ。next build はリポジトリの根で動く */
export function wordsDir(): string {
  return join(process.cwd(), "data", "words");
}

/** 全部の語の slug（ASCII のバイト順） */
export function listSlugs(dir: string = wordsDir()): string[] {
  const slugs: string[] = [];
  for (const sub of readdirSync(dir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    for (const f of readdirSync(join(dir, sub.name), { withFileTypes: true })) {
      if (f.isFile() && f.name.endsWith(".json")) slugs.push(f.name.slice(0, -".json".length));
    }
  }
  return slugs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** 語ファイルを丸ごと読む。slug が 2章の形に合わない、またはファイルが無ければ null */
export function readWord(slug: string, dir: string = wordsDir()): Word | null {
  if (!SLUG_PATTERN.test(slug)) return null;
  let text: string;
  try {
    text = readFileSync(join(dir, slug[0], `${slug}.json`), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  return JSON.parse(text) as Word;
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
