// src/lib/index-table.ts（索引の表と、検索・一覧・文字ごとの数・クイズ・統計の部品。docs/data-model.md 8.1・8.3、10章 70〜75・85・86・89）と、
// 索引の読み込み（createIndexLoader）と src/lib/search.ts の配線のテスト。
// 期待値は fixture（例の8語と helpers.ts の fixtureExtraWords() の12語。24行・20 slug）から手で書いた。
// 本物の data/words での検索は、このファイルの中に 8.3 をそのまま書いた参照の実装（検索キーを norm から作らず、元の文字列に
// normalize() をかけて作る）と比べる（数は決め打ちしない）。
// { todo } のテストは、実装が仕様（8.1・8.3）と違うところ。実装を直したら todo を外す。
// PR 6（意味の表示）のテストは fs()（helpers.ts の fixtureSenseIndex()。31行・23 slug）も使う。期待値は PR 6 のテスト設計（D1〜D5・G2・G3・G11）から書いた。

import { describe, it, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  CARD_LANGS,
  QUIZ_GENDERS,
  SEARCH_LANGS,
  browseTable,
  buildTable,
  createIndexLoader,
  langsFromParam,
  letterCountsTable,
  parseGenderCode,
  queryLower,
  quizTable,
  rowTranslations,
  searchTable,
  searchUrl,
  statsTable,
  toCard,
  wordAtOffsetTable,
  wordHref,
  wordRangeTable,
} from "../../src/lib/index-table.ts";
import type { IndexTable } from "../../src/lib/index-table.ts";
import { normalize } from "../../src/lib/normalize.ts";
import {
  COL_EN,
  COL_GENDER,
  COL_ID,
  COL_SLUG,
  COL_WORD,
  INDEX_GENDER_LANGS,
  INDEX_LANGS,
  INDEX_VERSION,
  NORM_COLS,
} from "../../src/lib/search-index.ts";
import type { IndexFile, IndexNorm, IndexRow } from "../../src/lib/search-index.ts";
import { checkWords, serializeIndex } from "../lib/build-index.ts";
import {
  ROOT,
  fixtureExtraWords,
  fixtureIndex,
  fixtureSenseIndex,
  fixtureSenseWords,
  ids,
  indexOfWords,
  realIndex,
  realWordsLoaded,
  rng,
  sense,
  shuffled,
  slugOf,
  tmpDir,
  tr,
  word,
  examplesAsLoaded,
  indexOfLoaded,
  loaded,
} from "./helpers.ts";

const ALL = ["fr", "de", "es", "it", "pt", "ru", "ar", "hi"];

let fixtureTable: IndexTable | undefined;
/** fixture の表（1回だけ作る） */
function fx(): IndexTable {
  if (fixtureTable === undefined) fixtureTable = buildTable(fixtureIndex());
  return fixtureTable;
}

let senseTable: IndexTable | undefined;
/** PR 6 の fixture の表（例の8語・fixtureExtraWords()・fixtureSenseWords()。31行・23 slug。1回だけ作る） */
function fs(): IndexTable {
  if (senseTable === undefined) senseTable = buildTable(fixtureSenseIndex());
  return senseTable;
}

/** 訳を "言語 訳語 性" の文字列にする（複数形だけなら後ろに " pl"） */
function tstr(ts: readonly { language: string; translation: string; gender: string | null; pluralOnly: boolean }[]): string[] {
  return ts.map((t) => `${t.language} ${t.translation} ${t.gender}${t.pluralOnly ? " pl" : ""}`);
}

/** 呼んだ回数を数える乱数（mulberry32 の rng(seed) を包む） */
function countingRng(seed: number): { rand: () => number; calls: () => number } {
  const r = rng(seed);
  let n = 0;
  return {
    rand: () => {
      n++;
      return r();
    },
    calls: () => n,
  };
}

let realTable: IndexTable | undefined;
/** 本物の data/words の表（1回だけ作る） */
function real(): IndexTable {
  if (realTable === undefined) realTable = buildTable(JSON.parse(serializeIndex(realIndex()).toString("utf8")));
  return realTable;
}

/** 検索の結果を "slug#id" の並びにする */
function find(table: IndexTable, query: string, langs: readonly string[] = ALL, limit = 1000): string[] {
  return ids(searchTable(table, query, langs, limit).cards);
}

/** 21列の行を作る（手で書く索引用）。tr は性のある言語の [訳語, 性の符号] */
function row(slug: string, id: number, en: string, trs: Partial<Record<string, [string, string]>> = {}, ja = "", zh = ""): IndexRow {
  const r: unknown[] = [slug, id, en];
  for (const l of INDEX_GENDER_LANGS) r.push(...(trs[l] ?? ["", ""]));
  r.push(ja, zh);
  return r as IndexRow;
}

/** 手で書いた索引 H（buildIndex を通さない）。norm の 0・""・文字列の違いを試す */
function handIndex(): IndexFile {
  const alpha = row("alpha", 1, "Alpha", { fr: ["Banque", "f"] }, "銀行");
  const beta = row("beta", 1, "Beta", { fr: ["Bank", "f"] });
  const gamma = row("gamma", 1, "Gamma", { fr: ["Bank", "f"] });
  const delta = row("delta", 1, "Delta");
  const n = (over: Record<number, string>): IndexNorm => {
    const a: (string | 0)[] = Array(11).fill(0);
    for (const [k, v] of Object.entries(over)) a[Number(k)] = v;
    return a as IndexNorm;
  };
  return {
    version: INDEX_VERSION,
    langs: [...INDEX_LANGS],
    rows: [alpha, beta, gamma, delta],
    norm: [0, n({ 1: "" }), n({ 1: "zzz" }), n({ 0: "" })],
  };
}

function deepCopy<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

// ---- buildTable ----

describe("buildTable", () => {
  it("IT-01 fixture の索引で表を作る。rows は索引の行のまま、keys は行ごとに11個。JSON を通しても同じ。入力を書き換えない", () => {
    const index = fixtureIndex();
    const before = deepCopy(index);
    const t = buildTable(index);
    assert.deepEqual(index, before, "入力を書き換えない");
    assert.deepEqual(t.rows, index.rows);
    assert.equal(t.rows.length, 24);
    assert.equal(t.keys.length, 24);
    for (const k of t.keys) assert.equal(k.length, 11);
    const viaJson = buildTable(JSON.parse(serializeIndex(index).toString("utf8")));
    assert.deepEqual(viaJson.rows, t.rows);
    assert.deepEqual(viaJson.keys, t.keys);
  });

  it("IT-01 検索キーは元の文字列に normalize() をかけたものと同じ（norm の 0 は toLowerCase() で埋める）", () => {
    const t = buildTable(fixtureIndex());
    t.rows.forEach((r, i) => {
      assert.deepEqual(
        t.keys[i],
        NORM_COLS.map((c) => normalize(r[c] as string)),
        `${r[COL_SLUG]}#${r[1]}`,
      );
    });
  });

  it("IT-02 版が違う（2・\"1\"・無い）と投げ、文に索引の版とアプリの版を書く", () => {
    const base = fixtureIndex();
    assert.throws(() => buildTable({ ...base, version: INDEX_VERSION + 1 }), (e: Error) => {
      assert.ok(e.message.includes(String(INDEX_VERSION + 1)) && e.message.includes(String(INDEX_VERSION)), e.message);
      return true;
    });
    assert.throws(() => buildTable({ ...base, version: INDEX_VERSION - 1 }));
    assert.throws(() => buildTable({ ...base, version: String(INDEX_VERSION) }));
    const { version: _v, ...noVersion } = base;
    assert.throws(() => buildTable(noVersion));
    assert.doesNotThrow(() => buildTable({ ...base, version: INDEX_VERSION }));
  });

  it("IT-02 形が合わないと投げる（オブジェクトでない・rows と norm の長さ・norm の行の長さと値・行の長さ）", () => {
    const base = fixtureIndex();
    const cases: [string, unknown][] = [
      ["null", null],
      ["配列", []],
      ["文字列", "x"],
      ["rows が無い", { ...base, rows: undefined }],
      ["norm が無い", { ...base, norm: undefined }],
      ["rows と norm の長さが違う", { ...base, norm: base.norm.slice(1) }],
      ["norm の1つが10個", { ...base, norm: base.norm.map((n, i) => (i === 0 ? Array(10).fill(0) : n)) }],
      ["norm の1つが null", { ...base, norm: base.norm.map((n, i) => (i === 0 ? null : n)) }],
      ["norm の1つが 1", { ...base, norm: base.norm.map((n, i) => (i === 0 ? 1 : n)) }],
      ["行が20個", { ...base, rows: base.rows.map((r, i) => (i === 0 ? r.slice(0, 20) : r)) }],
      ["行が配列でない", { ...base, rows: base.rows.map((r, i) => (i === 0 ? "x" : r)) }],
    ];
    for (const [name, json] of cases) assert.throws(() => buildTable(json), Error, name);
  });

  it(
    "IT-02 langs が INDEX_LANGS と違う（順序・9個）と投げる",
    () => {
      const base = fixtureIndex();
      const swapped = [...INDEX_LANGS];
      [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
      assert.throws(() => buildTable({ ...base, langs: swapped }), Error, "順序が違う");
      assert.throws(() => buildTable({ ...base, langs: INDEX_LANGS.slice(0, 9) }), Error, "9個");
      assert.throws(() => buildTable({ ...base, langs: undefined }), Error, "無い");
    },
  );

  it(
    "IT-02 norm の欄が 0 でも文字列でもない（null・false・1）と投げる",
    () => {
      const base = handIndex();
      for (const bad of [null, false, 1]) {
        const norm = base.norm.map((n, i) => (i === 1 ? [bad, ...Array(10).fill(0)] : n));
        assert.throws(() => buildTable({ ...base, norm }), Error, String(bad));
      }
    },
  );

  it("IT-03 norm の欄: 0 は元の文字列の toLowerCase()、\"\" は空の検索キー（元の文字列でない）、文字列はそのまま", () => {
    const t = buildTable(handIndex());
    const byslug = (s: string) => t.keys[t.rows.findIndex((r) => r[COL_SLUG] === s)];
    assert.equal(byslug("alpha")[0], "alpha");
    assert.equal(byslug("alpha")[1], "banque");
    assert.equal(byslug("alpha")[9], "銀行");
    assert.equal(byslug("beta")[1], "", "\"\" は \"bank\" でない");
    assert.equal(byslug("beta")[0], "beta");
    assert.equal(byslug("gamma")[1], "zzz", "norm の文字列を使い、元の文字列 Bank を使わない");
    assert.equal(byslug("delta")[0], "");
  });

  it("IT-04 手で書いた索引の検索: 空の検索キーでは当たらない（=== 0 で見分ける）", () => {
    const t = buildTable(handIndex());
    assert.deepEqual(find(t, "bank", ["fr"]), [], "beta（\"\"）も gamma（\"zzz\"）も出ない");
    assert.deepEqual(find(t, "zzz", ["fr"]), ["gamma#1"]);
    assert.deepEqual(find(t, "banq", ["fr"]), ["alpha#1"]);
    assert.deepEqual(find(t, "delta", []), [], "英語の欄の検索キーが \"\"");
    assert.deepEqual(find(t, "銀行", ["ja"]), ["alpha#1"]);
  });
});

// ---- searchTable（fixture） ----

describe("searchTable（fixture）", () => {
  it("IT-10 検索語が正規化で空になるなら何も返さない", () => {
    for (const q of ["", "   ", "　\t", "́", "ـ"]) {
      assert.deepEqual(searchTable(fx(), q, ALL, 50), { cards: [], total: 0 }, JSON.stringify(q));
    }
  });

  it("IT-11 (1) 完全一致 → 前方一致、(2) 英語の表記 → 訳語: bank は bank・bench（de Bank）・banker", () => {
    assert.deepEqual(find(fx(), "bank"), ["bank#1", "bench#1", "banker#1"]);
  });

  it("IT-12 (1) が (2) より先: 訳語の前方一致（year の fr an）は英語の部分一致（bank）より先", () => {
    assert.deepEqual(find(fx(), "a"), [
      "anus#1",
      "artist#1",
      "america#1",
      "annoyance#1",
      "year#1",
      "bank#1",
      "black#1",
      "china#1",
      "banker#1",
      "facade#1",
      "funeral#1",
      "ice-cream#1",
      "ice_cream#1",
      "bench#1",
      "turkey#1",
      "fir#1",
      "ice2#1",
      "pitch#2",
      "icebox#1",
    ]);
  });

  it("IT-13 (3) 検索キーの短い順、同じなら (5) slug の ASCII 順", () => {
    assert.deepEqual(find(fx(), "ice"), ["ice2#1", "icebox#1", "ice-cream#1", "ice_cream#1"]);
  });

  it("IT-14 (4) 打ったとおりの綴りの訳を先: año と ano", () => {
    assert.deepEqual(find(fx(), "año", ["es"]), ["year#1", "anus#1"]);
    assert.deepEqual(find(fx(), "ano", ["es"]), ["anus#1", "year#1"]);
    assert.deepEqual(find(fx(), "ano"), ["anus#1", "year#1"], "year は pt ano で (4) が 0、同じ組なので slug 順");
    for (const q of ["Año", "AÑO", "año", "  año　", "\u0085año "]) {
      assert.deepEqual(find(fx(), q, ["es"]), ["year#1", "anus#1"], JSON.stringify(q));
    }
  });

  it("IT-15 (4) で検索語から除くのは前後の空白（8.2 の手順6の文字）だけ。間の空白は除かない（10章の 71.）", () => {
    const t = buildTable(
      indexOfWords([word("black", { tr: { ru: tr("чёрный цвет", "m") } }), word("abyss", { tr: { ru: tr("черный цвет", "m") } })]),
    );
    for (const q of ["чёрный цвет", " чёрный цвет ", "\u0085чёрный цвет", "　чёрный цвет ", "ЧЁРНЫЙ ЦВЕТ"]) {
      assert.deepEqual(find(t, q, ["ru"]), ["black#1", "abyss#1"], JSON.stringify(q));
    }
    assert.deepEqual(find(t, "черный цвет", ["ru"]), ["abyss#1", "black#1"]);
    // 間の空白が違うと (4) は 1 になり、(5) の slug 順
    assert.deepEqual(find(t, "чёрный  цвет", ["ru"]), ["abyss#1", "black#1"]);
    assert.equal(queryLower("\u0085 Año　"), "año");
    assert.equal(queryLower("a  b"), "a  b");
  });

  it("IT-16 (3) の長さは code point の数（UTF-16 の長さでない）", () => {
    const t = buildTable(indexOfWords([word("zeta", { tr: { fr: tr("😀x", "m") } }), word("alpha", { tr: { fr: tr("yyx", "m") } })]));
    assert.deepEqual(find(t, "x", ["fr"]), ["zeta#1", "alpha#1"], "😀x は code point 2、yyx は 3");
  });

  it("IT-17 検索語の正規化（全角・ウムラウト・ё・ç・アラビア文字・間の空白）", () => {
    for (const q of ["ＢＡＮＫ", "ｂａｎｋ", "Bank"]) assert.deepEqual(find(fx(), q), ["bank#1", "bench#1", "banker#1"], q);
    for (const q of ["Ärger", "arger", "ARGER"]) assert.deepEqual(find(fx(), q), ["annoyance#1"], q);
    assert.deepEqual(find(fx(), "aerger"), [], "de の ae はそろえない");
    for (const q of ["ёлка", "елка", "ЁЛКА"]) assert.deepEqual(find(fx(), q), ["fir#1"], q);
    for (const q of ["черный цвет", "чёрный  цвет", "цвет"]) assert.deepEqual(find(fx(), q), ["black#1"], q);
    for (const q of ["façade", "facade", "FAÇADE"]) assert.deepEqual(find(fx(), q), ["facade#1"], q);
    for (const q of ["أمريكا", "امريكا"]) assert.deepEqual(find(fx(), q), ["america#1"], q);
  });

  it("IT-18 どの行を返すか: 英語の表記なら代表の行、訳語ならその訳語を持つ行、同じ組なら索引で先の行", () => {
    assert.deepEqual(find(fx(), "porcelaine"), ["china#2"]);
    assert.deepEqual(find(fx(), "Turquie"), ["turkey#2"]);
    assert.deepEqual(find(fx(), "turquie"), ["turkey#2"]);
    assert.deepEqual(find(fx(), "turkey"), ["turkey#1"]);
    assert.deepEqual(find(fx(), "Turkey"), ["turkey#1"], "turkey#2 の英語の表記 Turkey でも代表の行");
    assert.deepEqual(find(fx(), "china"), ["china#1"]);
    assert.deepEqual(find(fx(), "pitch"), ["pitch#2"], "代表は id 2");
    assert.deepEqual(find(fx(), "lancer"), ["pitch#2"]);
    assert.deepEqual(find(fx(), "wurf"), ["pitch#2"]);
    assert.deepEqual(find(fx(), "spielfeld"), ["pitch#3"]);
    const terrain = searchTable(fx(), "terrain", ALL, 50);
    assert.deepEqual(ids(terrain.cards), ["pitch#1"], "id 1 と 3 が同じ組。索引で先の id 1");
    assert.equal(terrain.total, 1, "同じ slug は1件");
    assert.deepEqual(find(fx(), "banc"), ["bench#1", "bank#1"], "bank は es banco の前方一致");
  });

  it("IT-19 英語の表記の当たりが代表でない行の form だけにあっても代表の行を返す", () => {
    const t = buildTable(
      indexOfWords([
        word("oclock", {
          senses: [sense(1, { tr: { fr: tr("heure", "f") } }), sense(2, { form: "o'clock", tr: { fr: tr("pile", "f") } })],
        }),
      ]),
    );
    assert.deepEqual(
      t.rows.map((r) => r[COL_EN]),
      ["oclock", "o'clock"],
    );
    for (const q of ["o'clock", "o'c", "O’clock", "oclock"]) assert.deepEqual(find(t, q, []), ["oclock#1"], q);
    assert.deepEqual(find(t, "pile", ["fr"]), ["oclock#2"]);
  });

  it("IT-20 英語の表記はいつも探し、選んでいない言語の欄は探さない。重なり・知らない言語は無視する（10章の 72.）", () => {
    assert.deepEqual(find(fx(), "banque", []), []);
    assert.deepEqual(find(fx(), "banque", ["de"]), []);
    assert.deepEqual(find(fx(), "porcelaine", ["de"]), []);
    assert.deepEqual(find(fx(), "Bank", ["de"]), ["bank#1", "bench#1", "banker#1"]);
    assert.deepEqual(find(fx(), "bank", []), ["bank#1", "banker#1"]);
    assert.deepEqual(find(fx(), "bank", ["fr", "fr", "xx", "FR", "en"]), find(fx(), "bank", ["fr"]));
    assert.deepEqual(find(fx(), "中国", ["ja"]), ["china#1"]);
    assert.deepEqual(find(fx(), "磁器", ["ja"]), ["china#2"]);
    assert.deepEqual(find(fx(), "磁器", ["zh"]), []);
    assert.deepEqual(find(fx(), "磁器", ALL), [], "ja を選んでいない");
  });

  it("IT-20 選んだ言語の訳が性の無い複数形（pl）だけの語も、英語の表記で当たり、その訳を出す（10章の 92.）", () => {
    const r = searchTable(fx(), "people", ["de"], 50);
    assert.deepEqual(ids(r.cards), ["people#1"]);
    assert.deepEqual(r.cards[0].translations, [{ language: "de", translation: "Leute", gender: null, pluralOnly: true }]);
    assert.equal(r.total, 1);
  });

  it("IT-21 limit は返す件数だけを変え、total は当たった slug の数のまま", () => {
    const full = find(fx(), "a");
    assert.equal(full.length, 19);
    for (const [limit, n] of [
      [0, 0],
      [1, 1],
      [18, 18],
      [19, 19],
      [20, 19],
      [Infinity, 19],
      [-1, 0],
      [Number.NaN, 0],
    ]) {
      const r = searchTable(fx(), "a", ALL, limit);
      assert.equal(r.total, 19, `limit ${limit}`);
      assert.deepEqual(ids(r.cards), full.slice(0, n), `limit ${limit}`);
    }
    assert.deepEqual(find(fx(), "a", ALL, 3), ["anus#1", "artist#1", "america#1"]);
  });

  it("IT-22 同じ引数なら同じ結果。語の並びを変えて作った索引でも同じ", () => {
    for (const q of ["a", "e", "n"]) assert.deepEqual(searchTable(fx(), q, ALL, 50), searchTable(fx(), q, ALL, 50));
    const ws = [...examplesAsLoaded(), ...fixtureExtraWords().map((w) => loaded(w))];
    const rand = rng(7);
    for (let k = 0; k < 20; k++) {
      const t = buildTable(indexOfLoaded(shuffled(ws, rand)));
      for (const q of ["a", "e", "n"]) assert.deepEqual(find(t, q), find(fx(), q), `${k} ${q}`);
    }
  });

  it("IT-23 正規表現の記号・対になっていないサロゲート・長い検索語で投げない", () => {
    for (const q of ["(", ".", "*", "\\", "[", "\ud800", "a".repeat(10000)]) {
      assert.doesNotThrow(() => searchTable(fx(), q, ALL, 50), q.slice(0, 10));
    }
    assert.deepEqual(find(fx(), "("), []);
    assert.deepEqual(find(fx(), "."), []);
  });
});

// ---- searchTable（本物のデータ） ----

/** 8.2 の手順6の空白の文字（前後から除く） */
const REF_SPACE = new Set([
  ...Array.from({ length: 5 }, (_, i) => String.fromCharCode(0x09 + i)),
  " ",
  "\u0085",
  " ",
  " ",
  ...Array.from({ length: 11 }, (_, i) => String.fromCharCode(0x2000 + i)),
  " ",
  " ",
  " ",
  " ",
  "　",
]);

function refQueryLower(q: string): string {
  const cs = [...q.normalize("NFC")];
  while (cs.length > 0 && REF_SPACE.has(cs[0])) cs.shift();
  while (cs.length > 0 && REF_SPACE.has(cs[cs.length - 1])) cs.pop();
  return cs.join("").toLowerCase();
}

/** 参照の実装の検索キーの覚え（元の文字列 → normalize() の結果） */
const refKeys = new Map<string, string>();

function cmpRank(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** 8.3 をそのまま書いた参照の実装。検索キーは元の文字列に normalize() をかけて作る（norm を使わない） */
function refSearch(index: IndexFile, query: string, langs: readonly string[]): { total: number; ids: string[] } {
  const q = normalize(query);
  if (q === "") return { total: 0, ids: [] };
  const ql = refQueryLower(query);
  const cols = [COL_EN];
  for (const l of INDEX_LANGS) if (langs.includes(l)) cols.push(NORM_COLS[1 + INDEX_LANGS.indexOf(l)]);
  type Hit = { rank: number[]; slug: string; id: number };
  const best = new Map<string, Hit>();
  const first = new Map<string, number>();
  for (const r of index.rows) {
    if (!first.has(r[COL_SLUG])) first.set(r[COL_SLUG], r[1]);
    for (const c of cols) {
      const orig = r[c] as string;
      let k = refKeys.get(orig);
      if (k === undefined) {
        k = normalize(orig);
        refKeys.set(orig, k);
      }
      if (k === "") continue;
      const kind = k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : -1;
      if (kind < 0) continue;
      const rank = [kind, c === COL_EN ? 0 : 1, [...k].length, orig.toLowerCase() === ql ? 0 : 1];
      const cur = best.get(r[COL_SLUG]);
      if (cur === undefined || cmpRank(rank, cur.rank) < 0) {
        best.set(r[COL_SLUG], { rank, slug: r[COL_SLUG], id: c === COL_EN ? (first.get(r[COL_SLUG]) as number) : r[1] });
      }
    }
  }
  const hits = [...best.values()].sort((a, b) => cmpRank(a.rank, b.rank) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return { total: hits.length, ids: hits.map((h) => `${h.slug}#${h.id}`) };
}

describe("searchTable（本物のデータ）", () => {
  it("IT-30 8.3 を別に書いた参照の実装と、total と並び全部が同じ", () => {
    const queries = [
      "a", "e", "x", "in", "the", "bank", "ＢＡＮＫ", "Ärger", "año", "ano", "лёд", "ёж", "Straße", "strasse",
      "آلة", "إله", "اله", "موسيقى", "موسيقي", "सोफ़ा", "सोफा", "जमीन", "e-mail", "mail", "'",
    ];
    const langSets = [ALL, [], ["es"], ["pt"], ["ar"], ["hi"], ["de"]];
    for (const q of queries) {
      for (const langs of langSets) {
        const got = searchTable(real(), q, langs, Infinity);
        const want = refSearch(realIndex(), q, langs);
        assert.equal(got.total, want.total, `${q} ${langs.join(",")}`);
        assert.deepEqual(ids(got.cards), want.ids, `${q} ${langs.join(",")}`);
      }
    }
  });

  it("IT-30 参照の実装は fixture の期待値とも合う（参照の実装の確かめ）", () => {
    const idx = fixtureIndex();
    for (const q of ["a", "ice", "año", "ano", "terrain", "banc", "Turkey", "porcelaine"]) {
      assert.deepEqual(refSearch(idx, q, ALL).ids, find(fx(), q), q);
    }
  });

  it("IT-30 (4) が効く本物の例", () => {
    const slugs = (q: string, langs: string[]) => searchTable(real(), q, langs, Infinity).cards.map((c) => c.slug);
    assert.deepEqual(slugs("año", ["es"]).slice(0, 1), ["year"]);
    assert.deepEqual(slugs("सोफ़ा", ["hi"]).slice(0, 2), ["sofa", "couch"]);
    assert.deepEqual(slugs("सोफा", ["hi"]).slice(0, 2), ["couch", "sofa"]);
  });

  it("IT-31 見出しの表記で探すと、1件目がその語の代表の行", () => {
    const t = real();
    const rand = rng(31);
    const picks = shuffled(t.repRows, rand).slice(0, 200);
    for (const i of picks) {
      const r = t.rows[i];
      const got = searchTable(t, r[COL_EN], ALL, 1).cards;
      assert.equal(`${got[0].slug}#${got[0].id}`, `${r[COL_SLUG]}#${r[1]}`, r[COL_EN]);
    }
  });

  it("IT-32 訳語でその言語だけを探すと、その語が結果に入り、返る行はその訳語を持つ", () => {
    const t = real();
    const rand = rng(32);
    const pairs: [number, (typeof INDEX_GENDER_LANGS)[number]][] = [];
    t.rows.forEach((r, i) => {
      for (const l of INDEX_GENDER_LANGS) if ((r[COL_WORD[l]] as string) !== "") pairs.push([i, l]);
    });
    for (const [i, l] of shuffled(pairs, rand).slice(0, 200)) {
      const r = t.rows[i];
      const w = r[COL_WORD[l]] as string;
      const cards = searchTable(t, w, [l], Infinity).cards;
      const c = cards.find((x) => x.slug === r[COL_SLUG]);
      assert.ok(c !== undefined, `${l} ${w} で ${r[COL_SLUG]} が出ない`);
      const hitRow = t.rows.find((x) => x[COL_SLUG] === c.slug && x[1] === c.id) as IndexRow;
      assert.equal(hitRow[COL_WORD[l]], w, `${l} ${w}: 返る行がその訳語を持つ`);
    }
  });

  it("IT-33 limit 50 の結果は limit 100 の結果の先頭（「もっと見る」が順序を変えない）", () => {
    for (const q of ["a", "e", "n"]) {
      const a = searchTable(real(), q, ALL, 50);
      const b = searchTable(real(), q, ALL, 100);
      assert.equal(a.cards.length, 50);
      assert.equal(a.total, b.total);
      assert.deepEqual(a.cards, b.cards.slice(0, 50), q);
    }
  });
});

// ---- PR 6: 意味の行・代表の印・見出し訳・mf と複数形（fs()。D3） ----

/** 1枚目のカード */
function first(table: IndexTable, query: string, langs: readonly string[]) {
  const r = searchTable(table, query, langs, 50);
  assert.ok(r.cards.length > 0, `${query} [${langs.join(",")}] で当たらない`);
  return r.cards[0];
}

/** P3 oclock（意味1 form 無し、意味2 form o'clock。IT-19 と同じ語）の表 */
function oclockTable(): IndexTable {
  return buildTable(
    indexOfWords([
      word("oclock", {
        senses: [sense(1, { tr: { fr: tr("heure", "f") } }), sense(2, { form: "o'clock", tr: { fr: tr("pile", "f") } })],
      }),
    ]),
  );
}

describe("searchTable（PR 6 の fixture。意味の行と代表の印）", () => {
  it("IT-84 見出し訳だけの意味（seal#2 の ja 印章）: ja を選べば当たり、訳は0個。ja を選ばなければ当たらない。lang が無いときは ja も探す", () => {
    const r = searchTable(fs(), "印章", ["ja"], 50);
    assert.deepEqual(ids(r.cards), ["seal#2"]);
    assert.equal(r.total, 1);
    const c = r.cards[0];
    assert.equal(c.rep, false);
    assert.deepEqual(c.translations, [], "訳が1つも出ない語の例（IT-20 の people から移した）");
    assert.equal(c.ja, "印章");
    assert.equal(c.zh, "");
    for (const langs of [ALL, [], ["zh"]]) assert.deepEqual(find(fs(), "印章", langs), [], `[${langs.join(",")}]`);
    assert.deepEqual(find(fs(), "印章", langsFromParam(null)), ["seal#2"]);
  });

  it("IT-85 mf の訳の行（model#2）: 訳に mf を出し、渡した言語の順。ja・zh の見出し訳でも当たる", () => {
    const es = first(fs(), "modelo", ["es"]);
    assert.equal(`${es.slug}#${es.id}`, "model#2");
    assert.equal(es.rep, false);
    assert.deepEqual(tstr(es.translations), ["es modelo mf"]);
    assert.deepEqual(tstr(first(fs(), "modelo", ["pt", "es"]).translations), ["pt modelo mf", "es modelo mf"]);
    const all = first(fs(), "modelo", ALL);
    assert.equal(`${all.slug}#${all.id}`, "model#2");
    assert.deepEqual(tstr(all.translations), ["fr mannequin m", "de Model n", "es modelo mf", "it modella f", "pt modelo mf", "ru модель f"]);
    for (const [q, l] of [["モデル", "ja"], ["模特", "zh"]]) {
      const c = first(fs(), q, [l]);
      assert.equal(`${c.slug}#${c.id}`, "model#2", q);
      assert.equal(c.ja, "モデル");
      assert.equal(c.zh, "模特");
    }
  });

  it("IT-86 英語の表記の当たりが先で代表の行: model（de の Model も完全一致）→ model#1、date → date#2（代表が id 2）", () => {
    for (const [q, langs] of [["model", ALL], ["Model", ["de"]]] as const) {
      const c = first(fs(), q, langs);
      assert.equal(`${c.slug}#${c.id}`, "model#1", q);
      assert.equal(c.rep, true, q);
    }
    const d = first(fs(), "date", ALL);
    assert.equal(`${d.slug}#${d.id}`, "date#2");
    assert.equal(d.rep, true);
  });

  it("IT-87 代表かどうか: 訳語・見出し訳で当たっても、その行が代表なら rep: true。代表でない行は rep: false", () => {
    for (const [q, langs] of [["fecha", ALL], ["日付", ["ja"]]] as const) {
      const c = first(fs(), q, langs);
      assert.equal(`${c.slug}#${c.id}`, "date#2", q);
      assert.equal(c.rep, true, q);
    }
    const datte = first(fs(), "datte", ALL);
    assert.equal(`${datte.slug}#${datte.id}`, "date#1");
    assert.equal(datte.rep, false);
    assert.equal(datte.ja, "デーツ");
    assert.equal(datte.zh, "");
    assert.deepEqual(tstr(datte.translations), ["fr datte f", "de Dattel f", "es dátil m"]);
    const dt = first(fs(), "デート", ["ja"]);
    assert.equal(`${dt.slug}#${dt.id}`, "date#4");
    assert.equal(dt.rep, false);
    assert.deepEqual(find(fs(), "デー", ["ja"]), ["date#1"], "date#1 と date#4 は同じ組。索引で先の行（代表の date#2 には当たらない）");
  });

  it("IT-88 plan の例（fx() と fs() で同じ）: Turquie・トルコ・土耳其 → turkey#2、Spielfeld → pitch#3、China → china#1、porcelaine → china#2、pitch → pitch#2", () => {
    const check = (table: IndexTable, q: string, langs: readonly string[], id: string, rep: boolean) => {
      const c = first(table, q, langs);
      assert.equal(`${c.slug}#${c.id}`, id, q);
      assert.equal(c.rep, rep, `${q} の rep`);
      return c;
    };
    for (const [name, table] of [["fx", fx()], ["fs", fs()]] as const) {
      assert.equal(check(table, "Turquie", ["fr"], "turkey#2", false).ja, "トルコ", name);
      check(table, "トルコ", ["ja"], "turkey#2", false);
      assert.deepEqual(find(table, "トルコ", ALL), [], `${name}: ja を選ばなければ当たらない`);
      check(table, "土耳其", ["zh"], "turkey#2", false);
      check(table, "Spielfeld", ALL, "pitch#3", false);
      check(table, "China", ALL, "china#1", true);
      check(table, "porcelaine", ALL, "china#2", false);
      check(table, "pitch", ALL, "pitch#2", true);
    }
    const oc = first(oclockTable(), "o'clock", []);
    assert.equal(`${oc.slug}#${oc.id}`, "oclock#1");
    assert.equal(oc.rep, true, "代表でない行の form だけで当たっても代表の行");
  });

  it("IT-89 複数形だけの訳（funeral の ru pl・fr f+pl）で当たり、その訳を出す", () => {
    const ru = first(fs(), "похороны", ["ru"]);
    assert.equal(`${ru.slug}#${ru.id}`, "funeral#1");
    assert.deepEqual(tstr(ru.translations), ["ru похороны null pl"]);
    const fr = first(fs(), "funérailles", ["fr"]);
    assert.equal(`${fr.slug}#${fr.id}`, "funeral#1");
    assert.deepEqual(tstr(fr.translations), ["fr funérailles f pl"]);
  });

  it("IT-90 一覧のカードは全部 rep: true。ja・zh は代表の行の見出し訳", () => {
    const r = browseTable(fs());
    assert.equal(r.cards.length, 23);
    assert.equal(r.hasMore, false);
    assert.ok(r.cards.every((c) => c.rep === true));
    const labels: Record<string, [string, string]> = {
      china: ["中国", "中国"],
      date: ["日付", "日期"],
      facade: ["ファサード", "外立面"],
      seal: ["アザラシ", ""],
      turkey: ["七面鳥", "火鸡"],
    };
    for (const c of r.cards) assert.deepEqual([c.ja, c.zh], labels[c.slug] ?? ["", ""], c.slug);
  });
});

describe("wordHref（語ページへのリンク先。D3）", () => {
  it("IT-91 代表なら /word/{slug}、ほかは /word/{slug}#s{id}（rep の引数に従う）", () => {
    assert.equal(wordHref("bank", 1, true), "/word/bank");
    assert.equal(wordHref("turkey", 2, false), "/word/turkey#s2");
    assert.equal(wordHref("pitch", 2, true), "/word/pitch", "代表は id に関係なく # を付けない");
    assert.equal(wordHref("ice_cream", 1, true), "/word/ice_cream");
    assert.equal(wordHref("all-nighter", 3, false), "/word/all-nighter#s3");
    assert.equal(wordHref("x", 1, false), "/word/x#s1");
  });

  it("IT-92 fs() の検索のカードの行き先は形が正しく、# は rep: false のときだけ、#s{id} の id はその語の意味の id", () => {
    const senseIds = new Map<string, Set<number>>();
    const all = [...examplesAsLoaded().map((l) => l.data), ...fixtureExtraWords(), ...fixtureSenseWords()] as {
      en: string;
      senses: { id: number }[];
    }[];
    for (const w of all) senseIds.set(slugOf(w.en), new Set(w.senses.map((s) => s.id)));
    const re = /^\/word\/[a-z0-9]+(?:[-_][a-z0-9]+)*(?:#s[1-9][0-9]*)?$/;
    let n = 0;
    for (const q of ["a", "e", "d", "デ", "modelo", "印章"]) {
      for (const langs of [ALL, SEARCH_LANGS]) {
        for (const c of searchTable(fs(), q, langs, 1000).cards) {
          n++;
          const href = wordHref(c.slug, c.id, c.rep);
          assert.match(href, re, href);
          assert.equal(href.includes("#"), !c.rep, href);
          const m = /#s(\d+)$/.exec(href);
          if (m) assert.ok(senseIds.get(c.slug)?.has(Number(m[1])), `${href} の id が ${c.slug} の意味に無い`);
        }
      }
    }
    assert.ok(n > 30, `カードの数 ${n}`);
  });
});

// ---- 検索ページの URL の lang ----

describe("langsFromParam（検索ページの URL の lang。10章の 72.・73.）", () => {
  it("IT-73 lang が無い（null）ときだけ全部の言語（SEARCH_LANGS の10言語）。`lang=`（\"\"）は言語なし。SEARCH_LANGS に無い符号は捨て、SEARCH_LANGS の順に並べる（D4）", () => {
    assert.deepEqual(SEARCH_LANGS, ["ar", "fr", "de", "hi", "it", "pt", "ru", "es", "ja", "zh"]);
    assert.deepEqual(SEARCH_LANGS, [...CARD_LANGS, "ja", "zh"], "CARD_LANGS のあとに ja・zh");
    assert.deepEqual(langsFromParam(null), [...SEARCH_LANGS]);
    assert.deepEqual(langsFromParam(new URLSearchParams("q=bank").get("lang")), [...SEARCH_LANGS], "lang が無い");
    assert.deepEqual(langsFromParam(new URLSearchParams("q=bank&lang=").get("lang")), [], "lang= は空（全部の言語にしない）");
    assert.deepEqual(langsFromParam(""), []);
    assert.deepEqual(langsFromParam("fr-de"), ["fr", "de"]);
    assert.deepEqual(langsFromParam("-fr--de-"), ["fr", "de"], "空の言語は除く");
    assert.deepEqual(langsFromParam("fr-xx"), ["fr"], "ボタンの無い言語の符号は捨てる（URL に書き戻さない）");
    assert.deepEqual(langsFromParam(new URLSearchParams("lang=fr,xx").get("lang")), [], "区切りは - だけ（fr,xx は1つの知らない符号）");
    assert.deepEqual(langsFromParam("ja-zh"), ["ja", "zh"]);
    assert.deepEqual(langsFromParam("zh-ja"), ["ja", "zh"]);
    assert.deepEqual(langsFromParam("zh-fr-ja"), ["fr", "ja", "zh"]);
    assert.deepEqual(langsFromParam("ja-ja"), ["ja"]);
    assert.deepEqual(langsFromParam("fr-xx-ja"), ["fr", "ja"]);
    assert.deepEqual(langsFromParam("-ja--"), ["ja"]);
    for (const p of ["JA", "en", "__proto__"]) assert.deepEqual(langsFromParam(p), [], p);
    assert.deepEqual(langsFromParam(new URLSearchParams("lang=ja,zh").get("lang")), [], "ja,zh は1つの知らない符号");
    assert.deepEqual(langsFromParam("de-fr-de-es"), ["fr", "de", "es"], "SEARCH_LANGS の順に並べ、同じ言語は1つにする");
    assert.deepEqual(langsFromParam([...SEARCH_LANGS].reverse().join("-")), [...SEARCH_LANGS]);
    const got = searchTable(fx(), "bank", langsFromParam(""), 50);
    assert.deepEqual(ids(got.cards), ["bank#1", "banker#1"], "de の Bank（bench）では当たらない");
    assert.ok(got.cards.every((c) => c.translations.length === 0), "カードに訳を出さない");
  });

  it("IT-73c langsFromParam が返す配列は毎回新しい（書き換えても SEARCH_LANGS・CARD_LANGS・次の結果は変わらない）", () => {
    langsFromParam(null).push("xx");
    langsFromParam("fr").push("xx");
    assert.equal(SEARCH_LANGS.length, 10);
    assert.deepEqual(langsFromParam(null), [...SEARCH_LANGS]);
    assert.equal(langsFromParam(null).length, 10);
    assert.equal(CARD_LANGS.length, 8);
  });

  it("IT-73b searchUrl は言語が空でも lang= を書き（全部の言語にしない）、langsFromParam で同じ言語に戻る（ja・zh も）", () => {
    const back = (url: string) => langsFromParam(new URL(url, "https://example.invalid").searchParams.get("lang"));
    assert.equal(searchUrl("bank", []), "/search?q=bank&lang=");
    assert.ok(new URL(searchUrl("bank", []), "https://example.invalid").searchParams.has("lang"), "lang がある");
    assert.deepEqual(back(searchUrl("bank", [])), [], "言語なしのまま（全部の言語に戻らない）");
    assert.equal(searchUrl("  ", []), "/search?lang=", "q が空白だけなら q を書かず、lang= は書く");
    assert.equal(searchUrl(" bank ", ["fr", "de"]), "/search?q=bank&lang=fr-de", "q は前後の空白を除く");
    assert.deepEqual(back(searchUrl("bank", ["fr", "de"])), ["fr", "de"]);
    assert.deepEqual(back(searchUrl("bank", [...CARD_LANGS])), [...CARD_LANGS]);
    assert.equal(new URL(searchUrl("a&b=c", ["fr"]), "https://example.invalid").searchParams.get("q"), "a&b=c", "q はエスケープする");
    assert.equal(searchUrl("x", ["ja", "zh"]), "/search?q=x&lang=ja-zh");
    assert.deepEqual(back(searchUrl("x", ["ja", "zh"])), ["ja", "zh"]);
    assert.equal(searchUrl("x", [...SEARCH_LANGS]), "/search?q=x&lang=ar-fr-de-hi-it-pt-ru-es-ja-zh");
    assert.deepEqual(back(searchUrl("x", [...SEARCH_LANGS])), [...SEARCH_LANGS]);
    assert.equal(searchUrl("x", ["zh", "fr"]), "/search?q=x&lang=zh-fr", "選んだ順のまま書く");
    assert.deepEqual(back(searchUrl("x", ["zh", "fr"])), ["fr", "zh"]);
  });

  it("IT-73d lang が無いときの検索は ja・zh の見出し訳も探す（中国 → china#1、磁器 → china#2）。bank は今と同じ", () => {
    assert.deepEqual(find(fx(), "中国", langsFromParam(null)), ["china#1"]);
    assert.deepEqual(find(fx(), "磁器", langsFromParam(null)), ["china#2"], "PR 5 では0件");
    assert.deepEqual(find(fx(), "bank", langsFromParam(null)), ["bank#1", "bench#1", "banker#1"]);
  });
});

// ---- カードの訳 ----

describe("rowTranslations・toCard", () => {
  const rowOf = (s: string) => fx().rows.find((r) => `${r[COL_SLUG]}#${r[1]}` === s) as IndexRow;

  it("IT-40 一覧の順（CARD_LANGS: ar fr de hi it pt ru es）で、訳語のある訳を全部（mf・+pl・pl も。10章の 92.）", () => {
    assert.deepEqual(CARD_LANGS, ["ar", "fr", "de", "hi", "it", "pt", "ru", "es"]);
    const tl = (s: string) =>
      rowTranslations(rowOf(s), CARD_LANGS).map((t) => `${t.language} ${t.translation} ${t.gender}${t.pluralOnly ? " pl" : ""}`);
    assert.deepEqual(tl("funeral#1"), [
      "ar جنازة f",
      "fr funérailles f pl",
      "de Beerdigung f",
      "hi अंतिम संस्कार m",
      "it funerale m",
      "pt funeral m",
      "ru похороны null pl",
      "es funeral m",
    ], "fr の f+pl と ru の pl も出る");
    assert.deepEqual(tl("artist#1"), [
      "ar فنان m",
      "fr artiste mf",
      "de Künstler m",
      "hi कलाकार m",
      "it artista mf",
      "pt artista mf",
      "ru художник m",
      "es artista mf",
    ], "mf の4つも出る");
    assert.deepEqual(tl("people#1"), [
      "ar ناس m",
      "fr peuple m",
      "de Leute null pl",
      "hi लोग m",
      "it gente f",
      "pt povo m",
      "ru люди m",
      "es gente f",
    ]);
    assert.deepEqual(tl("black#1"), ["ru чёрный цвет m"]);
  });

  it("IT-41 検索の順（渡した順）。重なりは1回。ja・zh・知らない言語は訳に入らない。pluralOnly も持つ", () => {
    assert.deepEqual(tstr(rowTranslations(rowOf("bank#1"), ["es", "fr"])), ["es banco m", "fr banque f"]);
    const china2 = rowTranslations(rowOf("china#2"), ALL);
    assert.deepEqual(tstr(china2), ["fr porcelaine f", "de Porzellan n", "es porcelana f", "it porcellana f", "ru фарфор m"]);
    assert.ok(china2.every((t) => t.pluralOnly === false), "どれも pluralOnly: false");
    assert.deepEqual(rowTranslations(rowOf("bank#1"), ["es", "es", "ja", "zh", "xx"]), [
      { language: "es", translation: "banco", gender: "m", pluralOnly: false },
    ], "ja・zh は訳に入らない");
  });

  it("IT-41b toCard は slug・意味の id・rep（引数のまま）・行の英語の表記・ja・zh・訳。ja・zh は langs に関係なく行の列 19・20（G3）", () => {
    assert.deepEqual(toCard(rowOf("turkey#2"), ["fr"], false), {
      slug: "turkey",
      id: 2,
      en: "Turkey",
      rep: false,
      ja: "トルコ",
      zh: "土耳其",
      translations: [{ language: "fr", translation: "Turquie", gender: "f", pluralOnly: false }],
    });
    const bank = toCard(rowOf("bank#1"), [], true);
    assert.equal(bank.rep, true);
    assert.equal(bank.ja, "");
    assert.equal(bank.zh, "");
    assert.deepEqual(bank.translations, []);
    assert.equal(toCard(rowOf("turkey#2"), [], false).ja, "トルコ", "langs に ja が無くても入る");
    const viaSearch = searchTable(fx(), "bank", ["es", "fr"], 1).cards[0];
    assert.deepEqual(viaSearch.translations.map((t) => t.language), ["es", "fr"], "検索のカードは渡した言語の順");
  });

  it("IT-83 手で書いた行: mf・+pl・pl も出し、訳語が空・符号が空・知らない符号の言語は出さない（D2）", () => {
    const r1 = row("hand", 1, "hand", {
      fr: ["a", "mf"],
      de: ["b", "n+pl"],
      es: ["c", "f+pl"],
      it: ["d", "m+pl"],
      pt: ["e", "mf+pl"],
      ru: ["f", "pl"],
      ar: ["g", "m"],
      hi: ["", ""],
    });
    assert.deepEqual(tstr(rowTranslations(r1, INDEX_GENDER_LANGS)), [
      "fr a mf",
      "de b n pl",
      "es c f pl",
      "it d m pl",
      "pt e mf pl",
      "ru f null pl",
      "ar g m",
    ], "hi は訳語が空で出ない（7個）");
    const r2 = row("hand", 2, "hand", { fr: ["h", "f"], de: ["i", "n"], es: ["", "m"], it: ["j", ""], pt: ["k", "x"] });
    assert.deepEqual(tstr(rowTranslations(r2, INDEX_GENDER_LANGS)), ["fr h f", "de i n"], "es は訳語が空、it は符号が空、pt は知らない符号");
  });
});

// ---- 性の符号（parseGenderCode。D1・G2） ----

describe("parseGenderCode", () => {
  it("IT-80 10個の符号を性と複数形だけに分ける（\"\" は null）", () => {
    assert.deepEqual(parseGenderCode("m"), { gender: "m", pluralOnly: false });
    assert.deepEqual(parseGenderCode("f"), { gender: "f", pluralOnly: false });
    assert.deepEqual(parseGenderCode("n"), { gender: "n", pluralOnly: false });
    assert.deepEqual(parseGenderCode("mf"), { gender: "mf", pluralOnly: false });
    assert.deepEqual(parseGenderCode("m+pl"), { gender: "m", pluralOnly: true });
    assert.deepEqual(parseGenderCode("f+pl"), { gender: "f", pluralOnly: true });
    assert.deepEqual(parseGenderCode("n+pl"), { gender: "n", pluralOnly: true });
    assert.deepEqual(parseGenderCode("mf+pl"), { gender: "mf", pluralOnly: true });
    assert.deepEqual(parseGenderCode("pl"), { gender: null, pluralOnly: true });
    assert.equal(parseGenderCode(""), null);
  });

  it("IT-81 知らない符号は null。文字列でない値（数・null・undefined）も投げずに null（G2）", () => {
    for (const c of ["x", "M", "+pl", "pl+pl", "m+pl+pl", " m", "m ", "mf+", "fm", "nm", "PL"]) {
      assert.equal(parseGenderCode(c), null, JSON.stringify(c));
    }
    for (const v of [0, 1, null, undefined]) {
      let got: unknown = "投げた";
      try {
        got = parseGenderCode(v as unknown as string);
      } catch {
        // got は "投げた" のまま
      }
      assert.equal(got, null, `${String(v)} は投げずに null`);
    }
  });

  it("IT-82 本物の索引の性の欄に出る値（\"\" を除く）は全部 null 以外になる", (t) => {
    const seen = new Set<string>();
    for (const r of real().rows) {
      for (const l of INDEX_GENDER_LANGS) {
        const code = r[COL_GENDER[l]] as string;
        if (code === "") continue;
        seen.add(code);
        assert.notEqual(parseGenderCode(code), null, `${r[COL_SLUG]}#${r[COL_ID]} ${l} ${code}`);
      }
    }
    t.diagnostic(`本物の索引の性の符号: ${[...seen].sort().join(" ")}`);
  });
});

// ---- 一覧 ----

const FIXTURE_SLUGS = [
  "america", "annoyance", "anus", "artist", "bank", "banker", "bench", "black", "china", "facade",
  "fir", "funeral", "ice-cream", "ice2", "ice_cream", "icebox", "people", "pitch", "turkey", "year",
];

describe("一覧（browseTable・letterCountsTable・wordRangeTable・wordAtOffsetTable）", () => {
  it("IT-50 slug ごとの代表の行だけを slug の ASCII 順に。カードの訳は CARD_LANGS の順", () => {
    const r = browseTable(fx(), { prefix: "", offset: 0, limit: 50 });
    assert.deepEqual(r.cards.map((c) => c.slug), FIXTURE_SLUGS);
    assert.equal(r.hasMore, false);
    assert.equal(r.cards.find((c) => c.slug === "china")?.id, 1);
    assert.equal(r.cards.find((c) => c.slug === "pitch")?.id, 2);
    assert.equal(r.cards.find((c) => c.slug === "turkey")?.id, 1);
    assert.deepEqual(r.cards.find((c) => c.slug === "funeral")?.translations.map((t) => t.language), ["ar", "fr", "de", "hi", "it", "pt", "ru", "es"]);
    assert.deepEqual(browseTable(fx()), r, "既定は prefix \"\"・offset 0・limit 50");
  });

  it("IT-51 offset の境界値（全体 20、limit 5）。数でない offset は 0", () => {
    const b = (offset: number) => browseTable(fx(), { offset, limit: 5 });
    const cases: [number, number, boolean][] = [
      [0, 5, true],
      [14, 5, true],
      [15, 5, false],
      [16, 4, false],
      [19, 1, false],
      [20, 0, false],
      [25, 0, false],
    ];
    for (const [offset, n, more] of cases) {
      const r = b(offset);
      assert.equal(r.cards.length, n, `offset ${offset}`);
      assert.equal(r.hasMore, more, `offset ${offset}`);
      assert.deepEqual(r.cards.map((c) => c.slug), FIXTURE_SLUGS.slice(offset, offset + 5), `offset ${offset}`);
    }
    for (const bad of [-1, Number.NaN, -Infinity]) assert.deepEqual(b(bad), b(0), String(bad));
    assert.deepEqual(b(1.5), b(1), "小数は切り捨て");
  });

  it("IT-52 prefix で絞る（小文字にして slug の先頭と比べる）", () => {
    const s = (prefix: string) => browseTable(fx(), { prefix }).cards.map((c) => `${c.slug}#${c.id}`);
    assert.deepEqual(s("i"), ["ice-cream#1", "ice2#1", "ice_cream#1", "icebox#1"]);
    assert.deepEqual(s("ice_"), ["ice_cream#1"]);
    assert.deepEqual(s("ice-"), ["ice-cream#1"]);
    assert.deepEqual(s("ICE"), s("ice"));
    assert.deepEqual(s("c"), ["china#1"]);
    assert.deepEqual(browseTable(fx(), { prefix: "zz" }), { cards: [], hasMore: false });
  });

  it("IT-53 letterCountsTable: いつも26個。prefix の次の文字が a〜z の slug だけを数える", () => {
    const lc = (p: string) => Object.fromEntries(letterCountsTable(fx(), p).filter((x) => x.count > 0).map((x) => [x.letter, x.count]));
    const all = letterCountsTable(fx(), "");
    assert.equal(all.length, 26);
    assert.deepEqual(all.map((x) => x.letter), "abcdefghijklmnopqrstuvwxyz".split(""));
    assert.deepEqual(lc(""), { a: 4, b: 4, c: 1, f: 3, i: 4, p: 2, t: 1, y: 1 });
    assert.equal(all.reduce((n, x) => n + x.count, 0), 20);
    assert.deepEqual(lc("a"), { am: 1, an: 2, ar: 1 });
    assert.deepEqual(lc("ice"), { iceb: 1 }, "ice-・ice2・ice_ は数えない");
    assert.deepEqual(lc("ba"), { ban: 2 });
    assert.deepEqual(lc("bank"), { banke: 1 }, "bank 自身は数えない");
    assert.deepEqual(letterCountsTable(fx(), "B"), letterCountsTable(fx(), "b"), "letter は小文字");
    assert.equal(letterCountsTable(fx(), "zz").length, 26);
    assert.deepEqual(letterCountsTable(fx()), all, "既定の prefix は \"\"");
  });

  it("IT-54 wordRangeTable: 最初と最後の英語の表記（slug でない）と数", () => {
    assert.deepEqual(wordRangeTable(fx(), ""), { firstWord: "America", lastWord: "year", totalCount: 20 });
    assert.deepEqual(wordRangeTable(fx(), "i"), { firstWord: "ice-cream", lastWord: "icebox", totalCount: 4 });
    assert.deepEqual(wordRangeTable(fx(), "p"), { firstWord: "people", lastWord: "pitch", totalCount: 2 });
    assert.deepEqual(wordRangeTable(fx(), "t"), { firstWord: "turkey", lastWord: "turkey", totalCount: 1 }, "代表の行の表記");
    for (const p of ["zz", "ice "]) assert.deepEqual(wordRangeTable(fx(), p), { firstWord: "", lastWord: "", totalCount: 0 }, p);
  });

  it("IT-55 wordAtOffsetTable: offset 番目の英語の表記（slug でない）。範囲の外は \"\"", () => {
    assert.equal(wordAtOffsetTable(fx(), "ice", 0), "ice-cream");
    assert.equal(wordAtOffsetTable(fx(), "ice", 1), "ice2");
    assert.equal(wordAtOffsetTable(fx(), "ice", 2), "ice cream", "slug ice_cream でなく表示の表記");
    assert.equal(wordAtOffsetTable(fx(), "ice", 3), "icebox");
    for (const o of [4, -1, Number.NaN, Infinity]) assert.equal(wordAtOffsetTable(fx(), "ice", o), "", String(o));
    assert.equal(wordAtOffsetTable(fx(), "", 0), "America");
    assert.equal(wordAtOffsetTable(fx(), "", 19), "year");
    assert.equal(wordAtOffsetTable(fx(), "", 20), "");
  });

  it("IT-56 本物のデータ: 文字ごとの数・範囲・一覧・offset の関係", () => {
    const t = real();
    const rand = rng(56);
    const prefixes = new Set(["", "e", "x", "ice", "con", "zz", "a", "s", "all", "self"]);
    const slugs = t.repRows.map((i) => t.rows[i][COL_SLUG]);
    for (let k = 0; k < 30; k++) {
      const s = slugs[Math.floor(rand() * slugs.length)];
      prefixes.add(s.slice(0, 1 + Math.floor(rand() * 3)));
    }
    for (const p of prefixes) {
      const mine = slugs.filter((s) => s.startsWith(p));
      const range = wordRangeTable(t, p);
      assert.equal(range.totalCount, mine.length, p);
      const counted = letterCountsTable(t, p).reduce((n, x) => n + x.count, 0);
      const other = mine.filter((s) => !/^[a-z]$/.test(s.charAt(p.length))).length;
      assert.equal(counted + other, mine.length, `${p}: 文字ごとの数 + 次の文字が a〜z でない slug（prefix そのものを含む）`);
      const read: string[] = [];
      for (let offset = 0; ; offset += 50) {
        const r = browseTable(t, { prefix: p, offset, limit: 50 });
        read.push(...r.cards.map((c) => `${c.slug}#${c.id}`));
        if (!r.hasMore) break;
      }
      assert.deepEqual(read, t.repRows.filter((i) => t.rows[i][COL_SLUG].startsWith(p)).map((i) => `${t.rows[i][COL_SLUG]}#${t.rows[i][1]}`), p);
      for (const i of [0, mine.length - 1, Math.floor(mine.length / 2)]) {
        if (i < 0 || i >= mine.length) continue;
        const ri = t.repRows.filter((x) => t.rows[x][COL_SLUG].startsWith(p))[i];
        assert.equal(wordAtOffsetTable(t, p, i), t.rows[ri][COL_EN], `${p} ${i}`);
      }
      if (mine.length > 0) {
        assert.equal(range.firstWord, wordAtOffsetTable(t, p, 0));
        assert.equal(range.lastWord, wordAtOffsetTable(t, p, mine.length - 1));
      }
      assert.equal(wordAtOffsetTable(t, p, mine.length), "");
    }
    // 50件ずつの境界
    const all = slugs.length;
    assert.equal(browseTable(t, { offset: all - 51, limit: 50 }).hasMore, true);
    assert.equal(browseTable(t, { offset: all - 50, limit: 50 }).hasMore, false);
    assert.equal(browseTable(t, { offset: all - 50, limit: 50 }).cards.length, 50);
    assert.equal(browseTable(t, { offset: all - 49, limit: 50 }).cards.length, 49);
  });
});

// ---- クイズ ----

describe("quizTable", () => {
  it("IT-60 決まった乱数なら同じ問題", () => {
    const a = quizTable(fx(), ["fr"], 10, rng(60));
    const b = quizTable(fx(), ["fr"], 10, rng(60));
    assert.equal(a.length, 10);
    assert.deepEqual(a, b);
  });

  it("IT-61 各問の形: 代表の行の英語の表記と訳、選択肢は QUIZ_GENDERS[言語]（順序まで）、正解は選択肢にある、id は 1 から", () => {
    const t = fx();
    for (let seed = 1; seed <= 20; seed++) {
      const qs = quizTable(t, ["fr"], 10, rng(seed));
      const seen = new Set<string>();
      qs.forEach((q, n) => {
        assert.equal(q.id, n + 1);
        assert.equal(q.language, "fr");
        assert.deepEqual(q.options, [...QUIZ_GENDERS[q.language]], "選択肢は QUIZ_GENDERS の順（並べ替えない）");
        assert.deepEqual(q.options, ["m", "f"], "fr の選択肢は m・f（n は入らない。10章の 103.）");
        assert.ok(!(q.options as string[]).includes("n"), "fr の問題に n が無い");
        assert.ok(q.options.includes(q.correctGender), "正解は選択肢にある");
        const rep = t.repRows.map((i) => t.rows[i]).find((r) => r[COL_EN] === q.english) as IndexRow;
        assert.ok(rep !== undefined, q.english);
        assert.equal(q.translation, rep[COL_WORD.fr]);
        assert.equal(q.correctGender, rep[COL_WORD.fr + 1]);
        assert.equal(q.explanation, `${q.english} → ${q.translation} (fr)`);
        assert.ok(!seen.has(q.english), "同じ語が2回出ない");
        seen.add(q.english);
      });
    }
  });

  it("IT-62 候補は代表の行で性の符号が m・f・n の訳だけ（mf・+pl・pl・代表でない行は出ない）", () => {
    const cand = (lang: string) => quizTable(fx(), [lang], 1000, rng(1)).map((q) => q.english).sort();
    assert.deepEqual(cand("fr"), [
      "America", "annoyance", "bank", "banker", "bench", "China", "façade", "fir", "ice cream", "ice-cream", "ice2", "icebox", "people", "pitch", "turkey", "year",
    ].sort());
    assert.deepEqual(cand("de"), ["America", "annoyance", "artist", "bank", "bench", "China", "façade", "fir", "funeral", "pitch", "turkey"].sort(), "people の pl は出ない");
    const counts = Object.fromEntries(ALL.map((l) => [l, cand(l).length]));
    assert.deepEqual(counts, { fr: 16, de: 11, es: 9, it: 8, pt: 8, ru: 9, ar: 8, hi: 8 });
    const frWords = quizTable(fx(), ["fr"], 1000, rng(2)).map((q) => q.translation);
    for (const w of ["porcelaine", "Turquie", "terrain", "artiste", "funérailles"]) assert.ok(!frWords.includes(w), w);
    const pitch = quizTable(fx(), ["fr"], 1000, rng(3)).find((q) => q.english === "pitch");
    assert.equal(pitch?.translation, "lancer", "pitch は代表の id 2");
  });

  it("IT-63 count の境界値と、言語の重なり・性の無い言語", () => {
    for (const [count, n] of [
      [0, 0],
      [1, 1],
      [15, 15],
      [16, 16],
      [17, 16],
      [-1, 0],
    ]) {
      assert.equal(quizTable(fx(), ["fr"], count, rng(63)).length, n, `count ${count}`);
    }
    for (const langs of [["ja"], [], ["xx"], ["zh", "en"]]) assert.deepEqual(quizTable(fx(), langs, 10, rng(1)), [], langs.join(","));
    assert.deepEqual(quizTable(fx(), ["fr", "fr"], 10, rng(5)), quizTable(fx(), ["fr"], 10, rng(5)));
    const two = quizTable(fx(), ["fr", "de"], 1000, rng(6));
    assert.equal(two.length, 16 + 11, "2言語なら候補は (語, 言語) の組");
    assert.equal(new Set(two.map((q) => `${q.english} ${q.language}`)).size, two.length);
  });

  it("IT-64 並べ替えは後ろからの Fisher–Yates（j = floor(rng() * (i + 1))）。0.999999 なら何も入れ替えない", () => {
    const qs = quizTable(fx(), ["fr"], 10, () => 0.999999);
    assert.deepEqual(qs.map((q) => q.english), ["America", "annoyance", "bank", "banker", "bench", "China", "façade", "fir", "ice-cream", "ice2"]);
  });

  it("IT-65 乱数の関数を渡せば Math.random を呼ばない。() => 0 でも正しい形", (t) => {
    t.mock.method(Math, "random", () => {
      throw new Error("Math.random を呼んだ");
    });
    const qs = quizTable(fx(), ["fr"], 10, () => 0);
    assert.equal(qs.length, 10);
    for (const q of qs) assert.deepEqual(q.options, ["m", "f"]);
    assert.equal(new Set(qs.map((q) => q.english)).size, 10);
  });

  it("IT-65 本物のデータ: fr は全部の語が候補、de・ru は pl の語を除く", () => {
    const t = real();
    const total = t.repRows.length;
    const pl = (l: "de" | "ru") => t.repRows.filter((i) => t.rows[i][COL_WORD[l] + 1] === "pl").length;
    const n = (l: string) => quizTable(t, [l], Infinity, rng(1)).length;
    const mfn = (l: (typeof INDEX_GENDER_LANGS)[number]) =>
      t.repRows.filter((i) => ["m", "f", "n"].includes(t.rows[i][COL_WORD[l] + 1] as string)).length;
    for (const l of INDEX_GENDER_LANGS) assert.equal(n(l), mfn(l), l);
    assert.equal(n("de"), total - pl("de") - t.repRows.filter((i) => t.rows[i][COL_WORD.de] === "").length);
  });
});

describe("quizTable（PR 6: 選択肢・slug・本物のデータ。D5・G11）", () => {
  it("IT-93 QUIZ_GENDERS は word.schema.json の各言語の性の enum から mf を除いたもの（並びもそのまま）。キーは性のある8言語", () => {
    const schema = JSON.parse(readFileSync(join(ROOT, "data", "schema", "word.schema.json"), "utf8")) as {
      $defs: Record<string, { properties?: Record<string, { enum?: string[] }> }> & {
        sense: { properties: { tr: { properties: Record<string, { $ref?: string }> } } };
      };
    };
    const trProps = schema.$defs.sense.properties.tr.properties;
    assert.deepEqual(Object.keys(QUIZ_GENDERS).sort(), [...INDEX_GENDER_LANGS].sort(), "ja・zh は無い");
    for (const l of INDEX_GENDER_LANGS) {
      const ref = trProps[l]?.$ref;
      assert.ok(typeof ref === "string" && ref.startsWith("#/$defs/"), `${l} の $ref`);
      const def = schema.$defs[ref.slice("#/$defs/".length)];
      const genders = (def.properties?.gender?.enum ?? []).filter((g) => g !== "mf");
      assert.deepEqual([...QUIZ_GENDERS[l]], genders, l);
    }
    assert.deepEqual([...QUIZ_GENDERS.fr], ["m", "f"]);
    assert.deepEqual([...QUIZ_GENDERS.de], ["m", "f", "n"]);
  });

  it("IT-94 de の選択肢は m・f・n。fr と de の混ざった問題では言語ごとに選択肢が変わる", () => {
    const de = quizTable(fx(), ["de"], 1000, rng(1));
    assert.equal(de.length, 11);
    for (const q of de) assert.deepEqual(q.options, ["m", "f", "n"], q.english);
    const mixed = quizTable(fx(), ["fr", "de"], 1000, rng(2));
    assert.ok(mixed.some((q) => q.language === "fr") && mixed.some((q) => q.language === "de"));
    for (const q of mixed) assert.deepEqual(q.options, q.language === "de" ? ["m", "f", "n"] : ["m", "f"], `${q.english} ${q.language}`);
  });

  it("IT-95 選択肢に乱数を使わない: 乱数を呼ぶのは並べ替えの 候補の数 - 1 回だけ。同じ種なら PR 5 と同じ語が同じ順に出る", () => {
    const fr = countingRng(95);
    quizTable(fx(), ["fr"], 10, fr.rand);
    assert.equal(fr.calls(), 15, "候補 16 の Fisher–Yates だけ（PR 5 は 35 回）");
    const de = countingRng(95);
    quizTable(fx(), ["de"], 10, de.rand);
    assert.equal(de.calls(), 10, "候補 11");
    // PR 5 と同じ問題の選び方: 候補（代表の行の順。IT-64 の 0.999999 の並び）を同じ種で Fisher–Yates したものの先頭
    const base = quizTable(fx(), ["fr"], 1000, () => 0.999999).map((q) => q.english);
    assert.deepEqual(base.slice(0, 10), ["America", "annoyance", "bank", "banker", "bench", "China", "façade", "fir", "ice-cream", "ice2"]);
    for (let seed = 1; seed <= 10; seed++) {
      assert.deepEqual(
        quizTable(fx(), ["fr"], 10, rng(seed)).map((q) => q.english),
        shuffled(base, rng(seed)).slice(0, 10),
        `seed ${seed}`,
      );
    }
  });

  it("IT-96 options は問題ごとに別の配列（1問の配列を書き換えても、ほかの問題と QUIZ_GENDERS は変わらない）", () => {
    const qs = quizTable(fx(), ["fr"], 10, rng(96));
    (qs[0].options as string[]).push("x");
    assert.deepEqual(qs[1].options, ["m", "f"]);
    assert.deepEqual([...QUIZ_GENDERS.fr], ["m", "f"]);
    assert.notEqual(qs[1].options, QUIZ_GENDERS.fr, "QUIZ_GENDERS の配列そのものを渡さない");
  });

  it("IT-97 その言語で使えない性の符号（fr の n）を持つ行は候補にしない（正解がいつも選択肢にある。G11）", () => {
    const bad = row("bad", 1, "bad", { fr: ["x", "n"] });
    const good = row("good", 1, "good", { fr: ["y", "m"] });
    const table = buildTable({ version: INDEX_VERSION, langs: [...INDEX_LANGS], rows: [bad, good], norm: [0, 0] });
    const qs = quizTable(table, ["fr"], 10, rng(97));
    assert.deepEqual(qs.map((q) => q.english), ["good"]);
    for (const q of qs) assert.ok(q.options.includes(q.correctGender));
  });

  it("IT-98 slug・senseId は代表の行の列 0・1（pitch は senseId 2、ice cream の slug は ice_cream）", () => {
    const t = fx();
    const qs = quizTable(t, ["fr"], 1000, rng(98));
    assert.equal(qs.length, 16);
    for (const q of qs) {
      const r = t.repRows.map((i) => t.rows[i]).find((x) => x[COL_EN] === q.english) as IndexRow;
      assert.equal(q.slug, r[COL_SLUG], q.english);
      assert.equal(q.senseId, r[COL_ID], q.english);
      assert.equal(wordHref(q.slug, q.senseId, true), `/word/${q.slug}`);
    }
    const by = (en: string) => qs.find((q) => q.english === en);
    assert.equal(by("pitch")?.slug, "pitch");
    assert.equal(by("pitch")?.senseId, 2);
    assert.equal(by("ice cream")?.slug, "ice_cream");
    assert.equal(by("America")?.slug, "america");
  });

  it("IT-99 本物のデータ: 一覧の全部のカードの訳の数は行の8言語の空でない訳語の数。複数形だけの訳の数は語ファイルの代表の意味の plural_only の数", (t) => {
    const table = real();
    const cards = browseTable(table, { limit: table.repRows.length }).cards;
    assert.equal(cards.length, table.repRows.length);
    const pl: Record<string, number> = {};
    cards.forEach((c, k) => {
      const r = table.rows[table.repRows[k]];
      assert.equal(`${c.slug}#${c.id}`, `${r[COL_SLUG]}#${r[COL_ID]}`);
      const nonEmpty = CARD_LANGS.filter((l) => r[COL_WORD[l]] !== "").length;
      assert.equal(c.translations.length, nonEmpty, c.slug);
      for (const x of c.translations) {
        if (!x.pluralOnly) continue;
        pl[x.language] = (pl[x.language] ?? 0) + 1;
        if (x.language === "de" || x.language === "ru") assert.equal(x.gender, null, `${c.slug} ${x.language}`);
      }
    });
    const want: Record<string, number> = {};
    for (const w of realWordsLoaded()) {
      const d = w.data as { rep: number; senses: { id: number; tr: Record<string, { plural_only?: boolean }> }[] };
      const rs = d.senses.find((s) => s.id === d.rep);
      for (const l of CARD_LANGS) if (rs?.tr[l]?.plural_only === true) want[l] = (want[l] ?? 0) + 1;
    }
    assert.deepEqual(pl, want);
    const counts = new Map<number, number>();
    for (const c of cards) counts.set(c.translations.length, (counts.get(c.translations.length) ?? 0) + 1);
    t.diagnostic(`訳の数ごとのカードの数: ${JSON.stringify(Object.fromEntries(counts))}、複数形だけの訳: ${JSON.stringify(pl)}`);
  });

  it("IT-99b 本物のデータ: 全部の候補でクイズを作っても、fr の選択肢は m・f で正解は m か f。de・ru は m・f・n", () => {
    const table = real();
    for (const l of INDEX_GENDER_LANGS) {
      const qs = quizTable(table, [l], Infinity, rng(99));
      const mfn = table.repRows.filter((i) => ["m", "f", "n"].includes(table.rows[i][COL_GENDER[l]] as string)).length;
      assert.equal(qs.length, mfn, `${l} の候補の数`);
      for (const q of qs) {
        assert.deepEqual(q.options, [...QUIZ_GENDERS[l]], `${l} ${q.english}`);
        assert.ok(q.options.includes(q.correctGender), `${l} ${q.english}`);
      }
    }
    for (const q of quizTable(table, ["fr"], Infinity, rng(1))) {
      assert.deepEqual(q.options, ["m", "f"]);
      assert.ok(q.correctGender === "m" || q.correctGender === "f");
    }
  });
});

// ---- 統計 ----

describe("statsTable", () => {
  it("IT-70 fixture: 語は slug の数、訳は全部の行の性のある8言語の空でない訳語の数（代表の行だけなら 84）", () => {
    assert.deepEqual(statsTable(fx()), {
      totalWords: 20,
      totalTranslations: 98,
      languageStats: [
        { language: "fr", count: 22 },
        { language: "de", count: 15 },
        { language: "es", count: 12 },
        { language: "ru", count: 12 },
        { language: "it", count: 11 },
        { language: "pt", count: 10 },
        { language: "ar", count: 8 },
        { language: "hi", count: 8 },
      ],
    });
  });

  it("IT-71 fr だけの1語: 訳 1、languageStats は fr だけ（0 の言語は入れない）", () => {
    const t = buildTable(indexOfWords([word("solo", { tr: { fr: tr("seul", "m"), ja: { word: "一人", status: "filled" } } })]));
    assert.deepEqual(statsTable(t), { totalWords: 1, totalTranslations: 1, languageStats: [{ language: "fr", count: 1 }] });
  });

  it("IT-71 数が同じ言語は INDEX_GENDER_LANGS の順", () => {
    const t = buildTable(indexOfWords([word("tie", { tr: { hi: tr("x", "m"), ar: tr("y", "m"), de: tr("Z", "n") } })]));
    assert.deepEqual(statsTable(t).languageStats.map((x) => x.language), ["de", "ar", "hi"]);
  });

  it("IT-72 本物のデータ: 語の数は語ファイルの数、訳の数は語ファイルを別に数えた数", (t) => {
    const words = realWordsLoaded();
    let n = 0;
    const per: Record<string, number> = {};
    for (const w of words) {
      for (const s of (w.data as { senses: { tr: Record<string, { word?: string }> }[] }).senses) {
        for (const l of INDEX_GENDER_LANGS) {
          if ((s.tr[l]?.word ?? "") !== "") {
            n++;
            per[l] = (per[l] ?? 0) + 1;
          }
        }
      }
    }
    const st = statsTable(real());
    assert.equal(st.totalWords, words.length);
    assert.equal(st.totalTranslations, n);
    assert.deepEqual(Object.fromEntries(st.languageStats.map((x) => [x.language, x.count])), per);
    t.diagnostic(`本物のデータの統計: 語 ${st.totalWords}、訳 ${st.totalTranslations}`);
  });
});

// ---- 索引の読み込み（F19。10章の 89.） ----
// 決めごと（Promise を覚える・失敗したら捨てる・版を比べる）は index-table.ts の createIndexLoader() にあり、偽の fetchIndex で直接試す。
// search.ts はそれに manifest の値と fetch を渡すだけ。その配線（INDEX_URL を読む・HTTP のエラーで落ちる・MANIFEST_INDEX_VERSION を渡す）は、
// search.ts の写し（生成物の manifest と '@/' の import を一時ディレクトリの manifest と src/lib の本物のファイルに書き換えたもの）で試す。

/** fetchIndex の偽物。呼ばれた数を数え、responses を順に返す（最後のものを繰り返す） */
function fakeFetchIndex(responses: (() => Promise<unknown>)[]): { fetchIndex: () => Promise<unknown>; calls: () => number } {
  let n = 0;
  return {
    fetchIndex: () => {
      const next = responses[Math.min(n, responses.length - 1)];
      n++;
      return next();
    },
    calls: () => n,
  };
}

const okJson = (index: unknown = fixtureIndex()) => () => Promise.resolve(JSON.parse(JSON.stringify(index)) as unknown);

describe("createIndexLoader", () => {
  it("IT-L1 索引は1回だけ読み、同時の呼び出しも後の呼び出しも同じ表を使う", async () => {
    const f = fakeFetchIndex([okJson()]);
    const load = createIndexLoader(f.fetchIndex, INDEX_VERSION);
    assert.equal(f.calls(), 0, "作っただけでは読まない");
    const [a, b] = await Promise.all([load(), load()]);
    assert.equal(a, b);
    assert.equal(await load(), a);
    assert.equal(f.calls(), 1);
    assert.deepEqual(ids(searchTable(a, "bank", ALL, 50).cards), ["bank#1", "bench#1", "banker#1"]);
    assert.equal(statsTable(a).totalWords, 20);
  });

  it("IT-L1 ローダーごとに覚えは別", async () => {
    const f = fakeFetchIndex([okJson()]);
    const a = await createIndexLoader(f.fetchIndex, INDEX_VERSION)();
    const b = await createIndexLoader(f.fetchIndex, INDEX_VERSION)();
    assert.notEqual(a, b);
    assert.equal(f.calls(), 2);
  });

  it("IT-L2 読み込みが落ちたら覚えを捨て、次の呼び出しでもう一度読む。成功した後はもう読まない", async () => {
    const f = fakeFetchIndex([() => Promise.reject(new TypeError("network")), okJson()]);
    const load = createIndexLoader(f.fetchIndex, INDEX_VERSION);
    const [x, y] = [load(), load()];
    assert.equal(x, y, "落ちる前の同時の呼び出しは同じ Promise");
    await assert.rejects(x, TypeError);
    assert.equal(f.calls(), 1);
    const t = await load();
    assert.equal(statsTable(t).totalWords, 20);
    assert.equal(await load(), t);
    assert.equal(f.calls(), 2);
  });

  it("IT-L2 fetchIndex が同期で投げても落ち、次で読み直す", async () => {
    let n = 0;
    const load = createIndexLoader(() => {
      n++;
      if (n === 1) throw new Error("sync");
      return okJson()();
    }, INDEX_VERSION);
    await assert.rejects(load(), /sync/);
    assert.equal(statsTable(await load()).totalWords, 20);
    assert.equal(n, 2);
  });

  it("IT-L3 manifest の版がアプリの版と違えば fetchIndex を呼ばずに落ち、何度呼んでも読まない", async () => {
    for (const v of [INDEX_VERSION + 1, INDEX_VERSION - 1]) {
      const f = fakeFetchIndex([okJson()]);
      const load = createIndexLoader(f.fetchIndex, v);
      await assert.rejects(load(), (e: Error) => e.message.includes(String(v)) && e.message.includes(String(INDEX_VERSION)));
      await assert.rejects(load());
      assert.equal(f.calls(), 0);
    }
  });

  it("IT-L3 読んだ索引の版が違えば落ち（buildTable が投げる）、次の呼び出しでまた読む", async () => {
    const f = fakeFetchIndex([okJson({ ...fixtureIndex(), version: INDEX_VERSION + 1 }), okJson()]);
    const load = createIndexLoader(f.fetchIndex, INDEX_VERSION);
    await assert.rejects(load(), (e: Error) => e.message.includes(String(INDEX_VERSION + 1)));
    assert.equal(statsTable(await load()).totalWords, 20);
    assert.equal(f.calls(), 2);
  });
});

type SearchModule = typeof import("../../src/lib/search.ts");

let searchCopyCounter = 0;
/** search.ts の写しを、manifest（INDEX_URL・MANIFEST_INDEX_VERSION）を差し替えて読む。呼ぶたびに覚えが空の新しいモジュール */
async function loadSearchCopy(t: TestContext, manifestVersion: number = INDEX_VERSION): Promise<SearchModule> {
  const d = tmpDir(t, "ng-search-");
  const manifest = join(d, "data-manifest.ts");
  writeFileSync(
    manifest,
    `export const INDEX_URL = "/data/index.0123456789.json";\nexport const MANIFEST_INDEX_VERSION = ${manifestVersion};\nexport const INDEX_ROWS = 1;\n`,
  );
  let src = readFileSync(join(ROOT, "src", "lib", "search.ts"), "utf8");
  src = src.replace(/(from\s+)(['"])@\/generated\/data-manifest(?:\.ts)?\2/g, `$1"${pathToFileURL(manifest).href}"`);
  src = src.replace(/(from\s+)(['"])@\/lib\/([\w-]+?)(?:\.ts)?\2/g, (_m, f: string, _q: string, name: string) => {
    return `${f}"${pathToFileURL(join(ROOT, "src", "lib", `${name}.ts`)).href}"`;
  });
  src = src.replace(/(from\s+)(['"])\.\/([\w-]+?)(?:\.ts)?\2/g, (_m, f: string, _q: string, name: string) => {
    return `${f}"${pathToFileURL(join(ROOT, "src", "lib", `${name}.ts`)).href}"`;
  });
  assert.ok(!/from\s+['"]@\//.test(src), "search.ts の '@/' の import を全部書き換えた");
  mkdirSync(join(d, "lib"));
  const copy = join(d, "lib", "search.ts");
  writeFileSync(join(d, "package.json"), '{"type":"module"}\n');
  writeFileSync(copy, src);
  return (await import(`${pathToFileURL(copy).href}?v=${++searchCopyCounter}`)) as SearchModule;
}

/** fetch の偽物。呼ばれた URL を覚え、responses を順に返す（関数なら呼ぶ） */
function fakeFetch(t: TestContext, responses: (() => Promise<Response>)[]): string[] {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string) => {
    calls.push(String(url));
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    return next();
  });
  return calls;
}

const okIndex = (index: unknown = fixtureIndex()) => () => Promise.resolve(new Response(JSON.stringify(index), { status: 200 }));

describe("search.ts の配線（写しで試す）", () => {
  it("IT-W1 search.ts は createIndexLoader を使い、自分で Promise を覚えない", () => {
    const code = readFileSync(join(ROOT, "src", "lib", "search.ts"), "utf8");
    assert.match(code, /createIndexLoader\(/);
    assert.match(code, /,\s*MANIFEST_INDEX_VERSION\s*\)/, "manifest の版を渡す");
    assert.ok(!/\blet\s+\w+\s*:\s*Promise/.test(code), "覚えは createIndexLoader の中だけ");
  });

  it("IT-W2 7つの関数が manifest の INDEX_URL を1回だけ読み、同じ表を使う", async (t) => {
    const calls = fakeFetch(t, [okIndex()]);
    const m = await loadSearchCopy(t);
    const [a, b] = await Promise.all([m.search("bank", ALL, 50), m.stats()]);
    assert.deepEqual(ids(a.cards), ["bank#1", "bench#1", "banker#1"]);
    assert.equal(b.totalWords, 20);
    await m.browse({ prefix: "i" });
    await m.letterCounts("");
    await m.wordRange("");
    await m.wordAtOffset("", 0);
    await m.quizQuestions(["fr"], 3);
    assert.deepEqual(calls, ["/data/index.0123456789.json"], "fetch は manifest の INDEX_URL を1回だけ");
  });

  it("IT-W3 HTTP のエラー（404）で落ち、次で読み直す", async (t) => {
    const calls = fakeFetch(t, [() => Promise.resolve(new Response("no", { status: 404, statusText: "Not Found" })), okIndex()]);
    const m = await loadSearchCopy(t);
    await assert.rejects(m.search("bank", ALL, 50), /404/);
    assert.equal((await m.search("bank", ALL, 50)).total, 3);
    assert.equal(calls.length, 2);
  });

  it("IT-W4 manifest の版を渡している（版が違えば fetch せずに止まる）", async (t) => {
    const calls = fakeFetch(t, [okIndex()]);
    const m = await loadSearchCopy(t, INDEX_VERSION + 1);
    await assert.rejects(m.stats(), (e: Error) => e.message.includes(String(INDEX_VERSION + 1)));
    assert.deepEqual(calls, []);
  });
});

describe("search.ts の配線（PR 6）", () => {
  it("IT-W5 search.ts の写しが wordHref・SEARCH_LANGS を出し、index-table.ts のものと同じ。'@/' の import は @/generated/ と @/lib/ だけ（G15）", async (t) => {
    const m = (await loadSearchCopy(t)) as SearchModule & { wordHref?: unknown; SEARCH_LANGS?: unknown };
    assert.equal(m.wordHref, wordHref);
    assert.equal(m.SEARCH_LANGS, SEARCH_LANGS);
    const code = readFileSync(join(ROOT, "src", "lib", "search.ts"), "utf8");
    const specs = [...code.matchAll(/\bfrom\s+(['"])(@\/[^'"]+)\1/g)].map((x) => x[2]);
    assert.ok(specs.length > 0);
    for (const sp of specs) assert.ok(sp.startsWith("@/generated/") || sp.startsWith("@/lib/"), sp);
  });
});

test("fixture の索引は 24行・20 slug（テストの前提）", () => {
  const idx = fixtureIndex();
  assert.equal(idx.rows.length, 24);
  assert.deepEqual([...new Set(idx.rows.map((r) => r[COL_SLUG]))].sort(), [...FIXTURE_SLUGS].sort());
  assert.deepEqual(
    ids(idx.rows.map((r) => ({ slug: r[COL_SLUG], id: r[1] }))),
    [
      "america#1", "annoyance#1", "anus#1", "artist#1", "bank#1", "banker#1", "bench#1", "black#1", "china#1", "china#2", "facade#1",
      "fir#1", "funeral#1", "ice-cream#1", "ice2#1", "ice_cream#1", "icebox#1", "people#1", "pitch#2", "pitch#1", "pitch#3",
      "turkey#1", "turkey#2", "year#1",
    ],
  );
});

test("PR 6 の fixture の索引は 31行・23 slug で、行の順序は設計のとおり。checkWords() の問題が0（テストの前提）", () => {
  const ws = [...examplesAsLoaded(), ...fixtureExtraWords().map((w) => loaded(w)), ...fixtureSenseWords().map((w) => loaded(w))];
  assert.deepEqual(checkWords(ws).problems, []);
  const idx = fixtureSenseIndex();
  assert.equal(idx.rows.length, 31);
  assert.equal(new Set(idx.rows.map((r) => r[COL_SLUG])).size, 23);
  assert.deepEqual(
    ids(idx.rows.map((r) => ({ slug: r[COL_SLUG], id: r[1] }))),
    [
      "america#1", "annoyance#1", "anus#1", "artist#1", "bank#1", "banker#1", "bench#1", "black#1", "china#1", "china#2",
      "date#2", "date#1", "date#4", "facade#1", "fir#1", "funeral#1", "ice-cream#1", "ice2#1", "ice_cream#1", "icebox#1",
      "model#1", "model#2", "people#1", "pitch#2", "pitch#1", "pitch#3", "seal#1", "seal#2", "turkey#1", "turkey#2", "year#1",
    ],
  );
});
