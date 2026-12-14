// ブラウザで検索索引を読み、検索・一覧・文字ごとの数・クイズ・統計を返す（docs/data-model.md 8.1・8.3）。
// 画面はこのファイルの関数だけを呼ぶ（あとで中身を Worker 側の検索に差し替えても画面を変えないため）。
// 索引は最初に呼ばれたときに1回だけ読み、同じタブでは使い回す。読み込みに失敗したら覚えた Promise を捨て、次に呼ばれたときに読み直す。
// 中身の計算はネットワークを使わない src/lib/index-table.ts（Node のテストがある）。manifest は build-data.ts が作る生成物なので、
// Node のテストはこのファイルを import しない（CI では Node のテストが build-data より先に動く）。

import { INDEX_URL, MANIFEST_INDEX_VERSION } from '@/generated/data-manifest';
import { INDEX_VERSION } from '@/lib/search-index';
import {
  browseTable,
  buildTable,
  letterCountsTable,
  quizTable,
  searchTable,
  statsTable,
  wordAtOffsetTable,
  wordRangeTable,
  type BrowseResult,
  type IndexTable,
  type QuizQuestion,
  type SearchTableResult,
  type Stats,
} from '@/lib/index-table';

export type { BrowseResult, Card, CardTranslation, QuizQuestion, SearchTableResult, Stats } from '@/lib/index-table';

let tablePromise: Promise<IndexTable> | null = null;

/** 索引を読んで検索キーの表を作る（1回だけ。失敗したら次に読み直す） */
function loadTable(): Promise<IndexTable> {
  if (tablePromise) return tablePromise;
  const p = (async () => {
    // manifest の版と、このアプリが読める索引の版が違えば読まない（build-data.ts と search-index.ts の食い違い）
    if ((MANIFEST_INDEX_VERSION as number) !== INDEX_VERSION) {
      throw new Error(`索引の版 ${MANIFEST_INDEX_VERSION} がアプリの版 ${INDEX_VERSION} と違う`);
    }
    const res = await fetch(INDEX_URL);
    if (!res.ok) throw new Error(`索引を読めない: ${res.status} ${res.statusText}`);
    return buildTable(await res.json());
  })();
  tablePromise = p;
  p.catch(() => {
    if (tablePromise === p) tablePromise = null;
  });
  return p;
}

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
