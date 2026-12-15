// ブラウザで検索索引を読み、検索・一覧・文字ごとの数・クイズ・統計を返す（docs/data-model.md 8.1・8.3）。
// 画面が索引を使うときはこのファイルの関数だけを呼ぶ（あとで中身を Worker 側の検索に差し替えても画面を変えないため）。
// 画面は検索ページの URL を読み書きする langsFromParam()・searchUrl() もこのファイルから import する（index-table.ts の関数をそのまま出す。索引は読まない）。
// 索引は最初に呼ばれたときに1回だけ読み、同じタブでは使い回す。読み込みに失敗したら次に呼ばれたときに読み直す。
// 読み込みの決めごと（Promise を覚える・失敗したら捨てる・manifest の版を比べる）は index-table.ts の createIndexLoader()
// （Node のテストがある。10章の 89.）。このファイルは manifest の値と fetch を渡すだけ。manifest は build-data.ts が作る生成物なので、
// Node のテストはこのファイルを写しでしか読まない（CI では Node のテストが build-data より先に動く）。

import { INDEX_URL, MANIFEST_INDEX_VERSION } from '@/generated/data-manifest';
import {
  browseTable,
  createIndexLoader,
  letterCountsTable,
  quizTable,
  searchTable,
  statsTable,
  wordAtOffsetTable,
  wordRangeTable,
  type BrowseResult,
  type QuizQuestion,
  type SearchTableResult,
  type Stats,
} from '@/lib/index-table';

export type { BrowseResult, Card, CardTranslation, QuizQuestion, SearchTableResult, Stats, TranslationGender } from '@/lib/index-table';

/** 検索ページの URL の lang を言語の並びにする（lang が無ければ全部の言語、`lang=` なら言語なし）と、検索ページの URL を作る（言語が空でも lang= を書く）。中身は index-table.ts */
export { langsFromParam, searchUrl } from '@/lib/index-table';

/** 検索の言語のボタンの順（性のある8言語のあとに ja・zh） */
export { SEARCH_LANGS } from '@/lib/index-table';

/** 語ページへのリンク先（代表の意味なら /word/{slug}、ほかは /word/{slug}#s{id}。10章の 94.）。索引は読まない */
export { wordHref } from '@/lib/index-table';

/** 索引を読んで検索キーの表を作る（1回だけ。失敗したら次に読み直す） */
const loadTable = createIndexLoader(async () => {
  const res = await fetch(INDEX_URL);
  if (!res.ok) throw new Error(`索引を読めない: ${res.status} ${res.statusText}`);
  return res.json();
}, MANIFEST_INDEX_VERSION);

/** docs/data-model.md 8.3 の検索。上位 limit 件と、当たった語の全体の数 */
export async function search(query: string, langs: readonly string[], limit: number): Promise<SearchTableResult> {
  return searchTable(await loadTable(), query, langs, limit);
}

/** 一覧: prefix（?letter=）で絞り、offset から limit 件 */
export async function browse(opts: { prefix?: string; offset?: number; limit?: number }): Promise<BrowseResult> {
  return browseTable(await loadTable(), opts);
}

/** 文字ごとの数（prefix の次の文字 a〜z ごと） */
export async function letterCounts(prefix: string): Promise<{ letter: string; count: number }[]> {
  return letterCountsTable(await loadTable(), prefix);
}

/** prefix で始まる語の最初と最後と数 */
export async function wordRange(prefix: string): Promise<{ firstWord: string; lastWord: string; totalCount: number }> {
  return wordRangeTable(await loadTable(), prefix);
}

/** prefix で始まる語の offset 番目 */
export async function wordAtOffset(prefix: string, offset: number): Promise<string> {
  return wordAtOffsetTable(await loadTable(), prefix, offset);
}

/** クイズの問題 */
export async function quizQuestions(langs: readonly string[], count: number): Promise<QuizQuestion[]> {
  return quizTable(await loadTable(), langs, count);
}

/** 語の数・訳の数・言語ごとの訳の数 */
export async function stats(): Promise<Stats> {
  return statsTable(await loadTable());
}
