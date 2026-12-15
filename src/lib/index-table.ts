// 検索索引（docs/data-model.md 8.1）から作る検索キーの表と、検索・一覧・文字ごとの数・クイズ・統計の部品。
// ネットワークを使わない（索引の読み込みは src/lib/search.ts）。Node のテスト（scripts/tests/）が直接 import するので、
// import のパスに .ts まで書き、型だけの import は import type にする（docs/data-model.md 10章の 46.・65.）。

import { normalize, SPACES } from "./normalize.ts";
import {
  COL_EN,
  COL_GENDER,
  COL_ID,
  COL_JA,
  COL_SLUG,
  COL_WORD,
  COL_ZH,
  INDEX_GENDER_LANGS,
  INDEX_LANGS,
  INDEX_VERSION,
  NORM_COLS,
  NORM_LENGTH,
  ROW_LENGTH,
} from "./search-index.ts";
import type { GenderCode, IndexGenderLang, IndexLang, IndexRow } from "./search-index.ts";

/** 検索キーの表。rows は索引の rows のまま、keys[i] は rows[i] の11個の検索キー（英語の表記・fr〜hi・ja・zh の順） */
export type IndexTable = {
  rows: IndexRow[];
  keys: string[][];
  /** slug ごとの最初の行（代表の意味の行）の位置。slug の昇順 */
  repRows: number[];
  /** 行の位置 → その slug の代表の意味の行の位置 */
  repOf: number[];
};

/** 訳の性。mf は通性、null は性の無い複数形だけの名詞（de・ru の pl） */
export type TranslationGender = "m" | "f" | "n" | "mf" | null;

/** カードと語ページに出す1つの訳（10章の 92.） */
export type CardTranslation = {
  language: IndexGenderLang;
  translation: string;
  gender: TranslationGender;
  /** 複数形だけの名詞（語ファイルの plural_only: true） */
  pluralOnly: boolean;
};

/** 検索・一覧のカード1枚（1つの意味の行） */
export type Card = {
  slug: string;
  /** 意味の id */
  id: number;
  /** 代表の意味の行か（false なら検索で代表でない意味に当たった。10章の 93.） */
  rep: boolean;
  /** 行の意味の英語の表記（form、無ければ en） */
  en: string;
  /** 行の意味の ja の見出し訳。無ければ "" */
  ja: string;
  /** 行の意味の zh の見出し訳。無ければ "" */
  zh: string;
  translations: CardTranslation[];
};

/**
 * 性の符号（8.1。m・f・n・mf、後ろに +pl、性の無い複数形は pl）を性と「複数形だけ」に分ける。"" と知らない符号は null。
 */
export function parseGenderCode(code: string): { gender: TranslationGender; pluralOnly: boolean } | null {
  // 壊れた索引で文字列でない値（数・null・undefined）が来ても投げずに null（訳なしと同じ）
  if (typeof code !== "string") return null;
  if (code === "pl") return { gender: null, pluralOnly: true };
  const pluralOnly = code.endsWith("+pl");
  const g = pluralOnly ? code.slice(0, -"+pl".length) : code;
  if (g === "m" || g === "f" || g === "n" || g === "mf") return { gender: g, pluralOnly };
  return null;
}

/**
 * 語ページへのリンク先（10章の 94.）。代表の意味なら /word/{slug}、ほかの意味なら /word/{slug}#s{id}
 * （語ページは意味ごとに id="s{id}" の場所を持つ）。画面は語ページへのリンクをこの関数だけで作る。
 */
export function wordHref(slug: string, id: number, rep: boolean): string {
  return rep ? `/word/${slug}` : `/word/${slug}#s${id}`;
}

/** 一覧のカードに出す言語の順序（今の画面と同じ） */
export const CARD_LANGS: readonly IndexGenderLang[] = ["ar", "fr", "de", "hi", "it", "pt", "ru", "es"];

/**
 * 検索の言語のボタンの順（10章の 102.）: 性のある8言語（CARD_LANGS の順）のあとに、見出し訳の ja・zh。
 * ja・zh は見出し訳を探すだけで、カードの訳には出ない（rowTranslations() は性のある8言語だけ）。
 */
export const SEARCH_LANGS: readonly IndexLang[] = [...CARD_LANGS, "ja", "zh"];

/**
 * 検索ページの URL の lang（言語を - でつないだもの）を言語の並びにする（10章の 72.・73.・102.）。
 * lang が無い（null）ときは全部の言語（SEARCH_LANGS の10言語。画面の言語の選択の最初の状態と同じ）。
 * lang が空（`lang=`）なら言語なし（英語の表記だけで検索する）。searchParams.get() は `lang=` に "" を返すので、null だけを「無い」とする。
 * 画面にボタンの無い言語（SEARCH_LANGS に無い知らない符号）は捨て、SEARCH_LANGS の順に並べ、同じ言語は1つにする
 * （残すと画面の選択に入り、言語を切り替えるたびに URL に書き戻されるため）。
 */
export function langsFromParam(param: string | null): string[] {
  if (param === null) return [...SEARCH_LANGS];
  const given = new Set(param.split("-"));
  return SEARCH_LANGS.filter((l) => given.has(l));
}

/**
 * 検索ページの URL（`/search?q=…&lang=…`）を作る（10章の 73.）。q は前後の空白を除いて空でなければ書く。
 * lang はいつも書く: 言語が空なら `lang=`（書かないと langsFromParam() が全部の言語にし、ボタンは全部外れているのに8言語で検索するため）。
 */
export function searchUrl(query: string, langs: readonly string[]): string {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  params.set("lang", langs.join("-"));
  return `/search?${params.toString()}`;
}

/** norm の欄の位置: 0 が英語の表記、1〜10 が INDEX_LANGS の順 */
function normPos(lang: IndexLang): number {
  return 1 + INDEX_LANGS.indexOf(lang);
}

/**
 * 索引の JSON（JSON.parse の結果）から検索キーの表を作る。
 * norm の 0 の欄（行ごと 0 も）は元の文字列の toLowerCase() で埋める。"" は「検索キーが空」で 0 とは別（=== 0 で見分ける）。
 * 版（version）が INDEX_VERSION と違う、langs が INDEX_LANGS と違う、または形が合わなければ投げる（10章の 86.）。
 */
export function buildTable(json: unknown): IndexTable {
  if (typeof json !== "object" || json === null) throw new Error("索引がオブジェクトでない");
  const file = json as { version?: unknown; langs?: unknown; rows?: unknown; norm?: unknown };
  if (file.version !== INDEX_VERSION) {
    throw new Error(`索引の版 ${String(file.version)} がアプリの版 ${INDEX_VERSION} と違う`);
  }
  // 列の言語の並びは INDEX_LANGS と同じ順・同じ数（ずれた索引を黙って読むと、訳と性が別の言語の列になる）
  const langs = file.langs;
  if (!Array.isArray(langs) || langs.length !== INDEX_LANGS.length || langs.some((l, i) => l !== INDEX_LANGS[i])) {
    throw new Error(`索引の langs ${JSON.stringify(langs)} がアプリの言語の並び ${JSON.stringify(INDEX_LANGS)} と違う`);
  }
  if (!Array.isArray(file.rows) || !Array.isArray(file.norm) || file.rows.length !== file.norm.length) {
    throw new Error("索引の rows と norm が同じ長さの配列でない");
  }
  const rows = file.rows as IndexRow[];
  const norm = file.norm as unknown[];
  const keys: string[][] = [];
  const repRows: number[] = [];
  const repOf: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length !== ROW_LENGTH) throw new Error(`索引の行 ${i} の長さが ${ROW_LENGTH} でない`);
    const n = norm[i];
    if (n !== 0 && !(Array.isArray(n) && n.length === NORM_LENGTH)) throw new Error(`索引の norm ${i} が 0 でも長さ ${NORM_LENGTH} の配列でもない`);
    const k: string[] = [];
    for (let j = 0; j < NORM_LENGTH; j++) {
      const f = n === 0 ? 0 : (n as unknown[])[j];
      if (f !== 0 && typeof f !== "string") throw new Error(`索引の norm ${i} の欄 ${j} が 0 でも文字列でもない: ${JSON.stringify(f)}`);
      k.push(f === 0 ? (row[NORM_COLS[j]] as string).toLowerCase() : (f as string));
    }
    keys.push(k);
    if (i === 0 || rows[i - 1][COL_SLUG] !== row[COL_SLUG]) repRows.push(i);
    repOf.push(repRows[repRows.length - 1]);
  }
  return { rows, keys, repRows, repOf };
}

/**
 * 索引を1回だけ読んで表にする関数を作る（docs/data-model.md 8.3、10章の 89.）。src/lib/search.ts が manifest の値とネットワークの
 * 読み込みを渡して使う。ネットワークを使わないので Node のテストが偽の fetchIndex で試せる。
 * - 返す関数は、最初の呼び出しで fetchIndex() を呼び、その Promise を覚えて同時の呼び出しにも後の呼び出しにも同じ表を返す。
 * - 読み込みか buildTable() が失敗したら覚えを捨て、次の呼び出しで fetchIndex() をもう一度呼ぶ。
 * - manifestVersion（manifest の MANIFEST_INDEX_VERSION）が INDEX_VERSION と違えば、fetchIndex() を呼ばずに失敗する
 *   （build-data.ts と search-index.ts の食い違い）。
 * @param fetchIndex 索引の JSON（JSON.parse の結果）を返す
 */
export function createIndexLoader(fetchIndex: () => Promise<unknown>, manifestVersion: number): () => Promise<IndexTable> {
  let tablePromise: Promise<IndexTable> | null = null;
  return () => {
    if (tablePromise) return tablePromise;
    const p = (async () => {
      if (manifestVersion !== INDEX_VERSION) {
        throw new Error(`manifest の索引の版 ${manifestVersion} がアプリの版 ${INDEX_VERSION} と違う`);
      }
      return buildTable(await fetchIndex());
    })();
    tablePromise = p;
    p.catch(() => {
      if (tablePromise === p) tablePromise = null;
    });
    return p;
  };
}

/**
 * 行の訳を langs の順に（性のある8言語だけ。重なりは1回）。訳語が空の言語だけを落とし、mf・複数形だけの名詞（+pl・pl）も出す（10章の 92.）。
 */
export function rowTranslations(row: IndexRow, langs: readonly string[]): CardTranslation[] {
  const out: CardTranslation[] = [];
  const seen = new Set<string>();
  for (const lang of langs) {
    if (seen.has(lang) || !(INDEX_GENDER_LANGS as readonly string[]).includes(lang)) continue;
    seen.add(lang);
    const l = lang as IndexGenderLang;
    const word = row[COL_WORD[l]] as string;
    const parsed = parseGenderCode(row[COL_GENDER[l]] as GenderCode);
    if (word !== "" && parsed !== null) {
      out.push({ language: l, translation: word, gender: parsed.gender, pluralOnly: parsed.pluralOnly });
    }
  }
  return out;
}

/** 行をカードにする（訳は langs の順）。rep は行が代表の意味の行か */
export function toCard(row: IndexRow, langs: readonly string[], rep: boolean): Card {
  return {
    slug: row[COL_SLUG],
    id: row[COL_ID],
    rep,
    en: row[COL_EN],
    ja: row[COL_JA],
    zh: row[COL_ZH],
    translations: rowTranslations(row, langs),
  };
}

/** code point の数 */
function cpLength(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
    n++;
  }
  return n;
}

const EDGE_SPACES = new RegExp(`^${SPACES.source}|${SPACES.source}$`, "g");

/** 並べ方の (4) に使う検索語: NFC にして前後の空白（8.2 の手順6の文字）を除き、toLowerCase() */
export function queryLower(query: string): string {
  return query.normalize("NFC").replace(EDGE_SPACES, "").toLowerCase();
}

/** 1つの当たりの並べ方の鍵（小さいほど先）。(1) 当たり方 (2) 英語の表記か (3) 長さ (4) 打ったとおりか */
type Rank = [kind: number, notEn: number, length: number, notExact: number];

function compareRank(a: Rank, b: Rank): number {
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export type SearchTableResult = { cards: Card[]; total: number };

/**
 * docs/data-model.md 8.3 の検索。検索語を 8.2 で正規化し、空なら何も返さない。
 * 英語の表記と、langs の言語の訳語・見出し訳の検索キーで、完全一致・前方一致・部分一致を調べる。
 * 並べ方: (1) 完全一致 → 前方一致 → 部分一致 (2) 英語の表記での当たりが先 (3) 当たった欄の検索キーの code point の数が少ない順
 * (4) 当たった欄の元の文字列の toLowerCase() が queryLower(query) と同じ行が先 (5) slug の昇順。
 * 同じ slug の当たりは一番よいもの1件だけ（並べ方が同じなら行の順で先のもの）。英語の表記で当たったら代表の意味の行、
 * 訳語・見出し訳で当たったらその訳を持つ意味の行（代表でなければ rep: false）を返す。カードの訳は langs のうち性のある言語の順。
 * cards は上位 limit 件、total は当たった slug の数。
 */
export function searchTable(table: IndexTable, query: string, langs: readonly string[], limit: number): SearchTableResult {
  const q = normalize(query);
  if (q === "") return { cards: [], total: 0 };
  const ql = queryLower(query);
  const fields = [0];
  for (const lang of langs) {
    if (!(INDEX_LANGS as readonly string[]).includes(lang)) continue;
    const p = normPos(lang as IndexLang);
    if (!fields.includes(p)) fields.push(p);
  }
  // slug の代表の行の位置 → その slug の一番よい当たり
  const best = new Map<number, { rank: Rank; row: number }>();
  const { rows, keys, repOf } = table;
  for (let i = 0; i < rows.length; i++) {
    const k = keys[i];
    let rowRank: Rank | null = null;
    for (const f of fields) {
      const key = k[f];
      if (key === "") continue;
      const kind = key === q ? 0 : key.startsWith(q) ? 1 : key.includes(q) ? 2 : -1;
      if (kind < 0) continue;
      const orig = rows[i][NORM_COLS[f]] as string;
      const r: Rank = [kind, f === 0 ? 0 : 1, cpLength(key), orig.toLowerCase() === ql ? 0 : 1];
      if (rowRank === null || compareRank(r, rowRank) < 0) rowRank = r;
    }
    if (rowRank === null) continue;
    const rep = repOf[i];
    const cur = best.get(rep);
    if (cur === undefined || compareRank(rowRank, cur.rank) < 0) {
      best.set(rep, { rank: rowRank, row: rowRank[1] === 0 ? rep : i });
    }
  }
  const hits = [...best.values()];
  hits.sort((a, b) => {
    const c = compareRank(a.rank, b.rank);
    if (c !== 0) return c;
    const sa = rows[a.row][COL_SLUG];
    const sb = rows[b.row][COL_SLUG];
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  });
  const cards = hits.slice(0, Math.max(0, limit)).map((h) => toCard(rows[h.row], langs, repOf[h.row] === h.row));
  return { cards, total: hits.length };
}

/** slug が prefix で始まる代表の意味の行の位置（slug の昇順）。prefix は小文字にして比べる */
function repRowsWithPrefix(table: IndexTable, prefix: string): number[] {
  const p = prefix.toLowerCase();
  if (p === "") return table.repRows;
  return table.repRows.filter((i) => table.rows[i][COL_SLUG].startsWith(p));
}

export type BrowseResult = { cards: Card[]; hasMore: boolean };

/** 0 以上の整数にする（数でない・無限大なら def。URL の ?offset= が数でないときのため） */
function toCount(n: number | undefined, def: number): number {
  return n !== undefined && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : def;
}

/** 一覧: slug ごとの代表の意味の行を slug の昇順に、prefix で絞って offset から limit 件。カードの訳は CARD_LANGS の順 */
export function browseTable(table: IndexTable, opts: { prefix?: string; offset?: number; limit?: number } = {}): BrowseResult {
  const list = repRowsWithPrefix(table, opts.prefix ?? "");
  const offset = toCount(opts.offset, 0);
  const limit = toCount(opts.limit, 50);
  const cards = list.slice(offset, offset + limit).map((i) => toCard(table.rows[i], CARD_LANGS, true));
  return { cards, hasMore: offset + limit < list.length };
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

/** 文字ごとの数: prefix の次の文字が a〜z のそれぞれである語（slug）の数。letter は prefix + 文字。いつも26個 */
export function letterCountsTable(table: IndexTable, prefix: string = ""): { letter: string; count: number }[] {
  const p = prefix.toLowerCase();
  const counts = new Map<string, number>();
  for (const i of repRowsWithPrefix(table, p)) {
    const c = table.rows[i][COL_SLUG].charAt(p.length);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return LETTERS.map((l) => ({ letter: p + l, count: counts.get(l) ?? 0 }));
}

/** prefix で始まる語の最初と最後の英語の表記（代表の意味の行）と数。無ければ表記は "" */
export function wordRangeTable(table: IndexTable, prefix: string = ""): { firstWord: string; lastWord: string; totalCount: number } {
  const list = repRowsWithPrefix(table, prefix);
  return {
    firstWord: list.length > 0 ? table.rows[list[0]][COL_EN] : "",
    lastWord: list.length > 0 ? table.rows[list[list.length - 1]][COL_EN] : "",
    totalCount: list.length,
  };
}

/** prefix で始まる語のうち offset 番目（0から）の英語の表記（代表の意味の行）。範囲の外なら "" */
export function wordAtOffsetTable(table: IndexTable, prefix: string, offset: number): string {
  const list = repRowsWithPrefix(table, prefix);
  const i = list[Math.floor(offset)];
  return i === undefined ? "" : table.rows[i][COL_EN];
}

/**
 * クイズの選択肢（10章の 103.）: 言語の使える性（3.4。mf を除く）を m・f・n の順に。fr・es・it・pt・ar・hi は m・f、de・ru は m・f・n。
 * 乱数で並べない（ボタンの場所が毎回同じ）。
 */
export const QUIZ_GENDERS: Readonly<Record<IndexGenderLang, readonly ("m" | "f" | "n")[]>> = {
  fr: ["m", "f"],
  de: ["m", "f", "n"],
  es: ["m", "f"],
  it: ["m", "f"],
  pt: ["m", "f"],
  ru: ["m", "f", "n"],
  ar: ["m", "f"],
  hi: ["m", "f"],
};

export type QuizQuestion = {
  id: number;
  /** 語の slug と意味の id（結果の一覧から語ページへリンクする。wordHref()） */
  slug: string;
  senseId: number;
  english: string;
  translation: string;
  language: IndexGenderLang;
  correctGender: "m" | "f" | "n";
  /** 選択肢（QUIZ_GENDERS の言語の性。m・f・n の順） */
  options: ("m" | "f" | "n")[];
  explanation: string;
};

/**
 * クイズ: langs の言語で性の符号がその言語の QUIZ_GENDERS に入る代表の意味から count 個（mf と複数形だけの名詞は問題にしない。3.4）。
 * 選択肢はその言語の QUIZ_GENDERS（m・f・n の順。乱数で並べない）。rand は [0, 1) の乱数（既定 Math.random。問題を選ぶのにだけ使う）。
 */
export function quizTable(
  table: IndexTable,
  langs: readonly string[],
  count: number,
  rand: () => number = Math.random,
): QuizQuestion[] {
  const candidates: {
    slug: string;
    senseId: number;
    english: string;
    translation: string;
    language: IndexGenderLang;
    gender: "m" | "f" | "n";
  }[] = [];
  const seen = new Set<string>();
  for (const lang of langs) {
    if (seen.has(lang) || !(INDEX_GENDER_LANGS as readonly string[]).includes(lang)) continue;
    seen.add(lang);
    for (const i of table.repRows) {
      for (const t of rowTranslations(table.rows[i], [lang])) {
        // mf と複数形だけの名詞は問題にしない（3.4）。その言語の選択肢（QUIZ_GENDERS）に無い性（fr の n など、壊れた行）も
        // 問題にしない（正解がいつも選択肢にあるように）
        if (t.pluralOnly || t.gender === null || t.gender === "mf") continue;
        if (!QUIZ_GENDERS[t.language].includes(t.gender)) continue;
        const row = table.rows[i];
        candidates.push({
          slug: row[COL_SLUG],
          senseId: row[COL_ID],
          english: row[COL_EN],
          translation: t.translation,
          language: t.language,
          gender: t.gender,
        });
      }
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, Math.max(0, count)).map((c, index) => {
    const options = [...QUIZ_GENDERS[c.language]];
    return {
      id: index + 1,
      slug: c.slug,
      senseId: c.senseId,
      english: c.english,
      translation: c.translation,
      language: c.language,
      correctGender: c.gender,
      options,
      explanation: `${c.english} → ${c.translation} (${c.language})`,
    };
  });
}

export type Stats = {
  /** 語の数（slug の数） */
  totalWords: number;
  /** 訳の数（全部の行の、性のある8言語の空でない訳語の数） */
  totalTranslations: number;
  /** 言語ごとの訳の数（0 の言語は除き、数の多い順） */
  languageStats: { language: IndexGenderLang; count: number }[];
};

/** 統計を索引から数える */
export function statsTable(table: IndexTable): Stats {
  const counts = new Map<IndexGenderLang, number>();
  let total = 0;
  for (const row of table.rows) {
    for (const lang of INDEX_GENDER_LANGS) {
      if ((row[COL_WORD[lang]] as string) !== "") {
        counts.set(lang, (counts.get(lang) ?? 0) + 1);
        total++;
      }
    }
  }
  const languageStats = INDEX_GENDER_LANGS.filter((l) => (counts.get(l) ?? 0) > 0)
    .map((language) => ({ language, count: counts.get(language) as number }))
    .sort((a, b) => b.count - a.count);
  return { totalWords: table.repRows.length, totalTranslations: total, languageStats };
}
