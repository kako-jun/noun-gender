// scripts/lib/build-index.ts（索引を作る部品。docs/data-model.md 8.1・8.4、10章 42・43）のテスト。
// 例の8語の期待値（10行）は docs/data-model.md 6章の例から手で書いた（実装の出力を写していない）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  INDEX_FILE_PATTERN,
  TEMP_FILE_PATTERN,
  WARN_GZIP_BYTES,
  WARN_ROWS,
  buildIndex,
  checkWords,
  formatProblem,
  indexFileName,
  indexHash,
  loadWords,
  manifestSource,
  normRow,
  senseRow,
  serializeIndex,
  sizeWarnings,
} from "../lib/build-index.ts";
import type { IndexWord, LoadedWord } from "../lib/build-index.ts";
import type { IndexFile, IndexRow } from "../../src/lib/search-index.ts";
import { INDEX_VERSION, NORM_COLS } from "../../src/lib/search-index.ts";
import { normalize } from "../../src/lib/normalize.ts";
import {
  EXAMPLES_DIR,
  ROOT,
  examplesAsLoaded,
  label,
  loaded,
  putWord,
  rng,
  runNodeEval,
  safeMsg,
  sense,
  sha256hex,
  shuffled,
  tmpDir,
  tr,
  word,
} from "./helpers.ts";
import type { Json } from "./helpers.ts";

/** 形の問題が無いことを確かめて IndexWord にする */
function ok(ws: LoadedWord[]): IndexWord[] {
  const r = checkWords(ws);
  assert.deepEqual(r.problems, []);
  return r.words;
}
function messages(ws: LoadedWord[]): string[] {
  return checkWords(ws).problems.map((p) => p.message);
}
function index(...ws: Record<string, Json>[]): IndexFile {
  return buildIndex(ok(ws.map((w) => loaded(w))));
}

// ---- 例の8語 → 10行（docs/data-model.md 6章から手で書いた） ----

const E = "";
const EXPECTED_ROWS: IndexRow[] = [
  ["america", 1, "America", "Amérique", "f", "Amerika", "n", "América", "f", "America", "f", "América", "f", "Америка", "f", "أمريكا", "f", "अमेरिका", "m", E, E],
  ["artist", 1, "artist", "artiste", "mf", "Künstler", "m", "artista", "mf", "artista", "mf", "artista", "mf", "художник", "m", "فنان", "m", "कलाकार", "m", E, E],
  ["bank", 1, "bank", "banque", "f", "Bank", "f", "banco", "m", "banca", "f", "banco", "m", "банк", "m", "بنك", "m", "बैंक", "m", E, E],
  ["china", 1, "China", "Chine", "f", "China", "n", "China", "f", "Cina", "f", "China", "f", "Китай", "m", "الصين", "f", "चीन", "m", "中国", "中国"],
  ["china", 2, "china", "porcelaine", "f", "Porzellan", "n", "porcelana", "f", "porcellana", "f", E, E, "фарфор", "m", E, E, E, E, "磁器", "瓷器"],
  ["facade", 1, "façade", "façade", "f", "Fassade", "f", "fachada", "f", "facciata", "f", "fachada", "f", "фасад", "m", "واجهة", "f", "अग्रभाग", "m", "ファサード", "外立面"],
  ["funeral", 1, "funeral", "funérailles", "f+pl", "Beerdigung", "f", "funeral", "m", "funerale", "m", "funeral", "m", "похороны", "pl", "جنازة", "f", "अंतिम संस्कार", "m", E, E],
  ["people", 1, "people", "peuple", "m", "Leute", "pl", "gente", "f", "gente", "f", "povo", "m", "люди", "m", "ناس", "m", "लोग", "m", E, E],
  ["turkey", 1, "turkey", "dinde", "f", "Truthahn", "m", "pavo", "m", "tacchino", "m", "peru", "m", "индейка", "f", "ديك رومي", "m", "टर्की", "m", "七面鳥", "火鸡"],
  ["turkey", 2, "Turkey", "Turquie", "f", "Türkei", "f", "Turquía", "f", "Turchia", "f", "Turquia", "f", "Турция", "f", E, E, E, E, "トルコ", "土耳其"],
];
// 欄の順: 英語の表記・fr・de・es・it・pt・ru・ar・hi・ja・zh
const EXPECTED_NORM = [
  [0, "amerique", 0, "america", 0, "america", 0, "امريكا", 0, 0, 0],
  [0, 0, "kunstler", 0, 0, 0, 0, 0, 0, 0, 0],
  0,
  0, // Китай の й は残るので「小文字にしただけ」と同じ
  0,
  ["facade", "facade", 0, 0, 0, 0, 0, "واجهه", 0, 0, 0],
  [0, "funerailles", 0, 0, 0, 0, 0, "جنازه", 0, 0, 0],
  0,
  0,
  [0, 0, "turkei", "turquia", 0, 0, 0, 0, 0, 0, 0],
];

test("例の8語から10行の索引ができ、行と norm が docs 6章の例から手で書いた値と同じ", () => {
  const idx = buildIndex(ok(examplesAsLoaded()));
  assert.equal(idx.version, 1);
  assert.deepEqual(idx.langs, ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"]);
  assert.equal(idx.rows.length, 10);
  assert.deepEqual(idx.rows, EXPECTED_ROWS);
  assert.deepEqual(idx.norm, EXPECTED_NORM);
});

// ---- D1 行に入るか ----

test("D1 代表の意味は tr が空でも行に入り、訳と性の列は全部空文字、norm は 0", () => {
  const idx = index(word("bank", { tr: {} }));
  assert.deepEqual(idx.rows, [["bank", 1, "bank", ...Array(18).fill("")]]);
  assert.deepEqual(idx.norm, [0]);
});

test("D1 代表の意味に訳があれば行に入る", () => {
  const idx = index(word("bank"));
  assert.equal(idx.rows.length, 1);
  assert.equal(idx.rows[0][3], "chose");
});

test("D1 代表でない意味は tr が空なら行に入らない", () => {
  const idx = index(word("bank", { senses: [sense(1, { tr: { fr: tr("banque", "f") } }), sense(2)] }));
  assert.deepEqual(idx.rows.map((r) => r[1]), [1]);
});

test("D1 代表でない意味は訳が1つ以上あれば行に入る（ja だけ・zh だけでも）", async (t) => {
  for (const [name, t2] of [
    ["fr", { fr: tr("rive", "f") }],
    ["ja だけ", { ja: label("土手") }],
    ["zh だけ", { zh: label("河岸") }],
  ] as const) {
    await t.test(name, () => {
      const idx = index(word("bank", { senses: [sense(1, { tr: { fr: tr("banque", "f") } }), sense(2, { tr: t2 })] }));
      assert.deepEqual(idx.rows.map((r) => r[1]), [1, 2]);
    });
  }
});

test("D1 同じ slug の中では代表の意味の行が先、残りは id の昇順（senses が [3,1,2] で rep 2 → 2,1,3）", () => {
  const w = word("bank", {
    rep: 2,
    senses: [3, 1, 2].map((i) => sense(i, { tr: { fr: tr(`m${i}`, "m") } })),
  });
  const idx = index(w);
  assert.deepEqual(idx.rows.map((r) => r[1]), [2, 1, 3]);
  assert.deepEqual(idx.rows.map((r) => r[3]), ["m2", "m1", "m3"]);
});

test("D1 行は slug ごとにまとまり、各 slug の最初の行が代表の意味", () => {
  const idx = index(
    word("bank", { rep: 3, senses: [sense(1, { tr: { ja: label("a") } }), sense(3, { tr: {} })] }),
    word("apple"),
  );
  assert.deepEqual(idx.rows.map((r) => [r[0], r[1]]), [["apple", 1], ["bank", 3], ["bank", 1]]);
});

// ---- D2 性の符号 ----

const MF = ["fr", "es", "it", "pt", "ar", "hi"];
const MFN = ["de", "ru"];
const COL: Record<string, number> = { fr: 4, de: 6, es: 8, it: 10, pt: 12, ru: 14, ar: 16, hi: 18 };

function genderOf(lang: string, t: Record<string, Json>): string {
  return index(word("bank", { tr: { [lang]: t } })).rows[0][COL[lang]] as string;
}

test("D2 MF の言語（fr es it pt ar hi）: m・f・mf はそのまま、plural_only: true なら +pl", async (t) => {
  for (const lang of MF) {
    for (const g of ["m", "f", "mf"]) {
      await t.test(`${lang} ${g}`, () => assert.equal(genderOf(lang, tr("x", g)), g));
      await t.test(`${lang} ${g} plural_only`, () => assert.equal(genderOf(lang, tr("x", g, { plural_only: true })), `${g}+pl`));
    }
  }
});

test("D2 MF の言語の n は問題になる", async (t) => {
  for (const lang of MF) {
    await t.test(lang, () => assert.equal(messages([loaded(word("bank", { tr: { [lang]: tr("x", "n") } }))]).length, 1));
  }
});

test("D2 MF の言語で gender が無いと、plural_only の有り無しどちらでも問題になる", async (t) => {
  for (const lang of MF) {
    await t.test(`${lang} plural_only なし`, () => assert.equal(messages([loaded(word("bank", { tr: { [lang]: tr("x") } }))]).length, 1));
    await t.test(`${lang} plural_only: true`, () =>
      assert.equal(messages([loaded(word("bank", { tr: { [lang]: tr("x", undefined, { plural_only: true }) } }))]).length, 1));
  }
});

test("D2 MFN の言語（de ru）: m・f・n・mf はそのまま、plural_only: true と gender の両方なら +pl（W05 だが通る）", async (t) => {
  for (const lang of MFN) {
    for (const g of ["m", "f", "n", "mf"]) {
      await t.test(`${lang} ${g}`, () => assert.equal(genderOf(lang, tr("x", g)), g));
      await t.test(`${lang} ${g} plural_only`, () => assert.equal(genderOf(lang, tr("x", g, { plural_only: true })), `${g}+pl`));
    }
  }
});

test("D2 MFN の言語で gender が無く plural_only: true なら pl", async (t) => {
  for (const lang of MFN) {
    await t.test(lang, () => assert.equal(genderOf(lang, tr("x", undefined, { plural_only: true })), "pl"));
  }
});

test("D2 MFN の言語で gender も plural_only も無いと問題になる", async (t) => {
  for (const lang of MFN) {
    await t.test(lang, () => assert.equal(messages([loaded(word("bank", { tr: { [lang]: tr("x") } }))]).length, 1));
  }
});

test("D2 plural_only が false・\"true\"・null は問題になる", async (t) => {
  for (const v of [false, "true", null] as Json[]) {
    await t.test(`fr gender あり plural_only ${JSON.stringify(v)}`, () =>
      assert.ok(messages([loaded(word("bank", { tr: { fr: tr("x", "f", { plural_only: v }) } }))]).some((m) => m.includes("plural_only"))));
    await t.test(`de gender なし plural_only ${JSON.stringify(v)}`, () =>
      assert.ok(messages([loaded(word("bank", { tr: { de: tr("x", undefined, { plural_only: v }) } }))]).some((m) => m.includes("plural_only"))));
  }
});

test("D2 gender が文字列でない（1・null・[\"m\"]・{}）と問題になる", async (t) => {
  for (const g of [1, null, ["m"], {}] as Json[]) {
    await t.test(JSON.stringify(g), () => {
      const w = word("bank", { tr: { de: { word: "x", gender: g, status: "filled" } } });
      assert.equal(messages([loaded(w)]).length, 1);
    });
  }
});

test("D2 ja・zh の gender は build-index では見ない（validate.py の役目）", () => {
  const w = word("bank", { tr: { ja: { word: "銀行", gender: "m", status: "filled" }, zh: { word: "银行", gender: 1, status: "filled" } } });
  const idx = index(w);
  assert.equal(idx.rows[0][19], "銀行");
  assert.equal(idx.rows[0][20], "银行");
});

test("D2 訳が無い言語の訳語と性の符号は \"\", \"\"", () => {
  const row = index(word("bank", { tr: { de: tr("Bank", "f") } })).rows[0];
  for (const l of ["fr", "es", "it", "pt", "ru", "ar", "hi"]) {
    assert.equal(row[COL[l] - 1], "", `${l} の訳語`);
    assert.equal(row[COL[l]], "", `${l} の性の符号`);
  }
  assert.equal(row[19], "");
  assert.equal(row[20], "");
});

// ---- 英語の列 ----

test("英語の表記の列は form があれば form、無ければ en（空白を含む en はそのまま、slug は _）", () => {
  const idx = index(
    word("ice cream"),
    word("turkey", { senses: [sense(1, { tr: { fr: tr("dinde", "f") } }), sense(2, { form: "Turkey", tr: { fr: tr("Turquie", "f") } })] }),
  );
  assert.deepEqual(idx.rows.map((r) => [r[0], r[2]]), [["ice_cream", "ice cream"], ["turkey", "turkey"], ["turkey", "Turkey"]]);
});

// ---- D3 norm ----

/** fr の訳語 s だけを持つ語の norm の fr の欄 */
function frNorm(s: string): string | 0 {
  const n = index(word("bank", { tr: { fr: tr(s, "f") } })).norm[0];
  return n === 0 ? 0 : (n[1] as string | 0);
}

test("D3 検索キーが元の文字列の toLowerCase() と同じ欄は 0（大文字を含んでも）", () => {
  assert.equal(frNorm("banque"), 0);
  assert.equal(frNorm("Banque"), 0);
});

test("D3 空文字の欄（訳の無い言語）は 0（\"\" 同士で同じ）", () => {
  const n = index(word("bank", { tr: { fr: tr("rivière", "f") } })).norm[0];
  assert.ok(n !== 0);
  assert.deepEqual(n, [0, "riviere", 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("D3 検索キーが違い空でない欄は検索キーの文字列", () => assert.equal(frNorm("Rivière"), "riviere"));

test("D3 検索キーが違い空になる欄は \"\"（0 ではない。例 タトウィールだけの訳語）", () => {
  const n = index(word("bank", { tr: { ar: tr("ـ", "m") } })).norm[0];
  assert.deepEqual(n, [0, 0, 0, 0, 0, 0, 0, "", 0, 0, 0]);
  const n2 = index(word("bank", { tr: { fr: tr("́", "f") } })).norm[0];
  assert.deepEqual(n2, [0, "", 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("D3 11欄が全部 0 なら行の norm は 0、そうでなければ11個の配列", () => {
  assert.equal(index(word("bank")).norm[0], 0);
  const n = index(word("cafe", { form: "café" })).norm[0];
  assert.ok(Array.isArray(n));
  assert.equal(n.length, 11);
  assert.deepEqual(n, ["cafe", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("D3 normRow は11欄（英語の表記と10言語）を見て、性の符号の列は見ない", () => {
  const row = senseRow("x", "x", { id: 1, tr: { fr: { word: "a", gender: "F" } } });
  // 性の符号 "F" は小文字と違うが norm の対象でない
  assert.equal(normRow(row), 0);
});

/** 「欄が 0 なら row[col].toLowerCase()、そうでなければ欄の文字列」が normalize(row[col]) と同じか */
function checkNormRelation(idx: IndexFile): string[] {
  const bad: string[] = [];
  assert.equal(idx.norm.length, idx.rows.length);
  idx.rows.forEach((row, i) => {
    const n = idx.norm[i];
    NORM_COLS.forEach((col, j) => {
      const s = row[col] as string;
      const key = n === 0 || n[j] === 0 ? s.toLowerCase() : (n[j] as string);
      if (key !== normalize(s)) bad.push(`${row[0]} ${row[1]} 列 ${col}`);
    });
  });
  return bad;
}

test("D3 norm から作った検索キーの表が、どの欄でも元の文字列に normalize() をかけたものと同じ（例の8語）", () => {
  assert.deepEqual(checkNormRelation(buildIndex(ok(examplesAsLoaded()))), []);
});

test("D3 norm から作った検索キーの表が、どの欄でも元の文字列に normalize() をかけたものと同じ（本物のデータ）", () => {
  const l = loadWords(join(ROOT, "data", "words"));
  assert.deepEqual(l.problems, []);
  const idx = buildIndex(ok(l.words));
  assert.ok(idx.rows.length >= 1);
  assert.deepEqual(checkNormRelation(idx).slice(0, 10), []);
});

// ---- 順序と決定性 ----

test("入力の語の順序に依らず同じバイト列になる（決まった種で20通り）", () => {
  const ws = ok(examplesAsLoaded());
  const base = serializeIndex(buildIndex(ws));
  const rand = rng(42);
  for (let i = 0; i < 20; i++) assert.ok(serializeIndex(buildIndex(shuffled(ws, rand))).equals(base), `${i} 回目`);
});

test("senses の順序に依らず同じ行になる", () => {
  const senses = [1, 2, 3, 4].map((i) => sense(i, { tr: { fr: tr(`m${i}`, "m") } }));
  const base = serializeIndex(index(word("bank", { rep: 3, senses })));
  const rand = rng(7);
  for (let i = 0; i < 10; i++) {
    assert.ok(serializeIndex(index(word("bank", { rep: 3, senses: shuffled(senses, rand) }))).equals(base), `${i} 回目`);
  }
});

test("slug は ASCII のバイト順に並ぶ（ice-cream < ice2 < ice_cream < icebox）", () => {
  const idx = index(word("icebox"), word("ice cream"), word("ice2"), word("ice-cream"));
  assert.deepEqual(idx.rows.map((r) => r[0]), ["ice-cream", "ice2", "ice_cream", "icebox"]);
});

test("実行する環境の言語（LANG・LC_ALL=tr_TR.UTF-8）に依らず同じバイト列になる", () => {
  const code = `
import { buildIndex, checkWords, serializeIndex } from ${JSON.stringify(join(ROOT, "scripts", "lib", "build-index.ts"))};
import { normalize } from ${JSON.stringify(join(ROOT, "src", "lib", "normalize.ts"))};
import { readFileSync } from "node:fs";
const names = ["america","artist","bank","china","facade","funeral","people","turkey"];
const ws = names.map((n) => ({ path: n, dir: n[0], file: n + ".json", data: JSON.parse(readFileSync(${JSON.stringify(EXAMPLES_DIR)} + "/" + n + ".json", "utf8")) }));
const idx = buildIndex(checkWords(ws).words);
process.stdout.write(JSON.stringify({ hex: serializeIndex(idx).toString("hex"), n: normalize("TURKEY İI") }));
`;
  const r = runNodeEval(code, { env: { LANG: "tr_TR.UTF-8", LC_ALL: "tr_TR.UTF-8", LANGUAGE: "tr" } });
  assert.equal(r.code, 0, safeMsg(r.stderr));
  const got = JSON.parse(r.stdout) as { hex: string; n: string };
  assert.equal(got.hex, serializeIndex(buildIndex(ok(examplesAsLoaded()))).toString("hex"));
  assert.equal(got.n, "turkey ii");
});

// ---- 書き出すバイト列 ----

test("キーの順序は version・langs・rows・norm（渡したオブジェクトのキーの順序に依らない）", () => {
  const idx = buildIndex(ok(examplesAsLoaded()));
  const reordered = { norm: idx.norm, rows: idx.rows, langs: idx.langs, version: idx.version } as IndexFile;
  const text = serializeIndex(reordered).toString("utf8");
  assert.deepEqual(Object.keys(JSON.parse(text)), ["version", "langs", "rows", "norm"]);
  assert.ok(text.startsWith('{"version":1,"langs":["fr","de","es","it","pt","ru","ar","hi","ja","zh"],"rows":[['));
});

test("1行で空白なし、末尾に改行が無い", () => {
  const bytes = serializeIndex(index(word("bank")));
  const text = bytes.toString("utf8");
  assert.ok(!text.includes("\n"));
  assert.ok(!text.endsWith("\n"));
  assert.equal(
    text,
    '{"version":1,"langs":["fr","de","es","it","pt","ru","ar","hi","ja","zh"],"rows":[["bank",1,"bank","chose","f","","","","","","","","","","","","","","","",""]],"norm":[0]}',
  );
});

test("ASCII 以外の文字を \\uXXXX に書き換えない（4バイトの UTF-8 を含む）", () => {
  const bytes = serializeIndex(index(word("bank", { tr: { de: tr("Künstler", "m"), ja: label("𠮷野家") } })));
  const text = bytes.toString("utf8");
  assert.ok(!text.includes("\\u"), "\\u が無い");
  assert.ok(bytes.includes(Buffer.from("Künstler", "utf8")));
  assert.ok(bytes.includes(Buffer.from([0xf0, 0xa0, 0xae, 0xb7]))); // 𠮷 の UTF-8
});

test("ハッシュはバイト列の SHA-256 の16進数の先頭10文字で、ファイル名は INDEX_FILE_PATTERN に合う", () => {
  const bytes = serializeIndex(buildIndex(ok(examplesAsLoaded())));
  const h = indexHash(bytes);
  assert.equal(h, createHash("sha256").update(bytes).digest("hex").slice(0, 10));
  assert.equal(h, sha256hex(bytes).slice(0, 10));
  assert.match(h, /^[0-9a-f]{10}$/);
  assert.equal(indexFileName(h), `index.${h}.json`);
  assert.ok(INDEX_FILE_PATTERN.test(indexFileName(h)));
});

test("INDEX_FILE_PATTERN は index.{16進10桁}.json だけに合う（9桁・11桁・大文字・.json.gz・index.json は合わない）", () => {
  for (const n of ["index.0123456789.json", "index.abcdefabcd.json"]) assert.ok(INDEX_FILE_PATTERN.test(n), n);
  for (const n of [
    "index.012345678.json",
    "index.0123456789a.json",
    "index.ABCDEF0123.json",
    "index.0123456789.json.gz",
    "index.json",
    "_headers",
    "xindex.0123456789.json",
    "index.0123456789.jsonx",
    "index.012345678g.json",
  ]) {
    assert.ok(!INDEX_FILE_PATTERN.test(n), n);
  }
});

test("TEMP_FILE_PATTERN は .build-data-{pid}-{16進8桁}.tmp だけに合う", () => {
  assert.ok(TEMP_FILE_PATTERN.test(".build-data-123-0123abcd.tmp"));
  for (const n of [".build-data-x-0123abcd.tmp", ".build-data-123-0123abc.tmp", ".build-data-123-0123ABCD.tmp", "build-data-123-0123abcd.tmp", ".build-data-123-0123abcd.tmp.x"]) {
    assert.ok(!TEMP_FILE_PATTERN.test(n), n);
  }
});

test("manifestSource は INDEX_URL・MANIFEST_INDEX_VERSION・INDEX_ROWS だけを決まった形で書く", () => {
  const expected =
    "// scripts/build-data.ts が作るファイル。手で直さない（git に入れない。docs/data-model.md 8.1）。\n" +
    "\n" +
    'export const INDEX_URL = "/data/index.c7b27c48df.json";\n' +
    `export const MANIFEST_INDEX_VERSION = ${INDEX_VERSION};\n` +
    "export const INDEX_ROWS = 4592;\n";
  assert.equal(manifestSource("index.c7b27c48df.json", 4592), expected);
});

// ---- 大きさの警告（8.4） ----

test("警告の境目は gzip 450 KiB（460,800 バイト）と6,300行", () => {
  assert.equal(WARN_GZIP_BYTES, 460800);
  assert.equal(WARN_ROWS, 6300);
});

test("sizeWarnings: gzip 460,799・460,800 では出ず、460,801 で1件出る", () => {
  assert.deepEqual(sizeWarnings(100, 460799), []);
  assert.deepEqual(sizeWarnings(100, 460800), []);
  const w = sizeWarnings(100, 460801);
  assert.equal(w.length, 1);
  assert.match(w[0], /gzip が 460801 バイト/);
});

test("sizeWarnings: 行数 6,299・6,300 では出ず、6,301 で1件出る", () => {
  assert.deepEqual(sizeWarnings(6299, 1000), []);
  assert.deepEqual(sizeWarnings(6300, 1000), []);
  const w = sizeWarnings(6301, 1000);
  assert.equal(w.length, 1);
  assert.match(w[0], /行数が 6301/);
});

test("sizeWarnings: 両方超えると2件で、gzip が先", () => {
  const w = sizeWarnings(6301, 460801);
  assert.equal(w.length, 2);
  assert.match(w[0], /gzip/);
  assert.match(w[1], /行数/);
});

// ---- checkWords の異常系 ----

test("checkWords: ルートがオブジェクトでない（配列・null・文字列・数）と問題1件", async (t) => {
  for (const d of [[], null, "bank", 1]) {
    await t.test(JSON.stringify(d), () => assert.deepEqual(messages([loaded(d, "b/bank.json")]), ["ルートがオブジェクトでない"]));
  }
});

test("checkWords: en の誤り（文字列でない・大文字・_・空・前後の空白・続いた空白）は問題1件で、場所の問題は重ねて出ない", async (t) => {
  for (const en of [1, null, "Bank", "ice_cream", "", " bank", "ice  cream", "bank-", "café"] as Json[]) {
    await t.test(JSON.stringify(en), () => {
      const m = messages([loaded({ ...word("bank"), en }, "b/bank.json")]);
      assert.equal(m.length, 1, m.join(" / "));
      assert.match(m[0], /^en /);
    });
  }
});

test("checkWords: ファイルの場所が en から決まる場所でない（ice cream は i/ice_cream.json）", () => {
  const w = word("ice cream");
  assert.deepEqual(messages([loaded(w, "i/ice_cream.json")]), []);
  for (const rel of ["i/ice cream.json", "x/ice_cream.json", "i/ice_cream.JSON", "i/icecream.json"]) {
    const m = messages([loaded(w, rel)]);
    assert.equal(m.length, 1, rel);
    assert.match(m[0], /i\/ice_cream\.json/);
  }
});

test("checkWords: rep が整数でない（\"1\"・1.5・null・無い）と問題1件で、「rep を id に持つ意味が無い」は重ねない", async (t) => {
  for (const rep of ["1", 1.5, null, undefined] as (Json | undefined)[]) {
    await t.test(String(JSON.stringify(rep)), () => {
      const w = word("bank");
      if (rep === undefined) delete w.rep;
      else w.rep = rep;
      assert.deepEqual(messages([loaded(w)]), ["rep が整数でない"]);
    });
  }
});

test("checkWords: rep が 1e400（JSON.parse で Infinity）は整数でない", () => {
  const data = JSON.parse(JSON.stringify(word("bank")).replace('"rep":1', '"rep":1e400'));
  assert.equal(data.rep, Infinity);
  assert.deepEqual(messages([loaded(data)]), ["rep が整数でない"]);
});

test("checkWords: rep を id に持つ意味が無いと問題", () => {
  const m = messages([loaded(word("bank", { rep: 2 }))]);
  assert.equal(m.length, 1);
  assert.match(m[0], /rep 2 を id に持つ意味が無い/);
});

test("checkWords: senses が空でない配列でない（無い・[]・{}・文字列）と問題", async (t) => {
  for (const s of [undefined, [], {}, "x"] as (Json | undefined)[]) {
    await t.test(String(JSON.stringify(s)), () => {
      const w = word("bank");
      if (s === undefined) delete w.senses;
      else w.senses = s;
      assert.deepEqual(messages([loaded(w)]), ["senses が空でない配列でない"]);
    });
  }
});

test("checkWords: 意味がオブジェクトでない（null・1・[]）と問題", async (t) => {
  for (const s of [null, 1, []] as Json[]) {
    await t.test(JSON.stringify(s), () => {
      const w = word("bank", { senses: [sense(1, { tr: { fr: tr("x", "f") } }), s as Record<string, Json>] });
      assert.deepEqual(messages([loaded(w)]), ["senses[1] がオブジェクトでない"]);
    });
  }
});

test("checkWords: id が重なると問題", () => {
  const w = word("bank", { senses: [sense(1, { tr: { fr: tr("x", "f") } }), sense(1, { tr: { fr: tr("y", "f") } })] });
  assert.deepEqual(messages([loaded(w)]), ["senses[1].id 1 が重なっている"]);
});

test("checkWords: id が整数でない（\"1\"・1.5・null・無い）と問題", async (t) => {
  for (const id of ["1", 1.5, null, undefined] as (Json | undefined)[]) {
    await t.test(String(JSON.stringify(id)), () => {
      const s = sense(2, { tr: { fr: tr("y", "f") } });
      if (id === undefined) delete s.id;
      else s.id = id;
      const w = word("bank", { senses: [sense(1, { tr: { fr: tr("x", "f") } }), s] });
      assert.deepEqual(messages([loaded(w)]), ["senses[1].id が整数でない"]);
    });
  }
});

test("checkWords: form が空でない文字列でない（1・空文字・null）と問題、無ければ通る", async (t) => {
  for (const f of [1, "", null] as Json[]) {
    await t.test(JSON.stringify(f), () => {
      const w = word("bank");
      (w.senses as Record<string, Json>[])[0].form = f;
      assert.deepEqual(messages([loaded(w)]), ["senses[0].form が空でない文字列でない"]);
    });
  }
  assert.deepEqual(messages([loaded(word("bank"))]), []);
});

test("checkWords: en・form・word に対になっていないサロゲートがあると問題（整形式の Unicode でない）", async (t) => {
  await t.test("en", () => {
    const m = messages([loaded({ ...word("bank"), en: "ban\ud800k" }, "b/bank.json")]);
    assert.equal(m.length, 1);
    assert.match(m[0], /^en が整形式の Unicode でない/);
  });
  await t.test("form", () => {
    const w = word("bank", { form: "Ba\udc00nk" });
    assert.deepEqual(messages([loaded(w)]), ["senses[0].form が整形式の Unicode でない（対になっていないサロゲートがある）"]);
  });
  await t.test("word", () => {
    const w = word("bank", { tr: { fr: tr("ban\ud800", "f") } });
    assert.deepEqual(messages([loaded(w)]), ["senses[0].tr.fr.word が整形式の Unicode でない（対になっていないサロゲートがある）"]);
  });
  await t.test("対になったサロゲート（𠮷）は通る", () => {
    assert.deepEqual(messages([loaded(word("bank", { tr: { ja: label("𠮷") } }))]), []);
  });
});

test("checkWords: tr がオブジェクトでない（無い・null・[]・文字列）と問題", async (t) => {
  for (const v of [undefined, null, [], "x"] as (Json | undefined)[]) {
    await t.test(String(JSON.stringify(v)), () => {
      const w = word("bank");
      const s = (w.senses as Record<string, Json>[])[0];
      if (v === undefined) delete s.tr;
      else s.tr = v;
      assert.deepEqual(messages([loaded(w)]), ["senses[0].tr がオブジェクトでない"]);
    });
  }
});

test("checkWords: tr のキーが10言語のどれでもない（en・FR・__proto__）と問題で、例外にならない", async (t) => {
  for (const key of ["en", "FR", "__proto__", "constructor", "ko"]) {
    await t.test(key, () => {
      // __proto__ を自分のキーにするため JSON.parse で作る
      const data = JSON.parse(
        `{"en":"bank","rep":1,"senses":[{"id":1,"gloss_en":"x","tr":{"fr":{"word":"x","gender":"f","status":"filled"},${JSON.stringify(key)}:{"word":"y","gender":"m","status":"filled"}}}]}`,
      );
      let m: string[] = [];
      assert.doesNotThrow(() => (m = messages([loaded(data)])));
      assert.deepEqual(m, [`senses[0].tr.${key} は10言語のどれでもない`]);
    });
  }
});

test("checkWords: 訳がオブジェクトでないと問題", () => {
  const w = word("bank", { tr: { fr: "banque" } });
  assert.deepEqual(messages([loaded(w)]), ["senses[0].tr.fr がオブジェクトでない"]);
});

test("checkWords: word が空でない文字列でない（無い・空文字・1）と問題", async (t) => {
  for (const v of [undefined, "", 1] as (Json | undefined)[]) {
    await t.test(String(JSON.stringify(v)), () => {
      const t2: Record<string, Json> = { gender: "f", status: "filled" };
      if (v !== undefined) t2.word = v;
      assert.deepEqual(messages([loaded(word("bank", { tr: { fr: t2 } }))]), ["senses[0].tr.fr.word が空でない文字列でない"]);
    });
  }
});

test("checkWords: ja の gender は通る（ja・zh の性は見ない）", () => {
  assert.deepEqual(messages([loaded(word("bank", { tr: { ja: { word: "銀行", gender: "n", status: "legacy" } } }))]), []);
});

test("checkWords: 1つの語の3つの問題を全部返す", () => {
  const w = word("bank", { rep: "1" as Json, tr: { fr: tr("", "n") } });
  const m = messages([loaded(w)]);
  assert.equal(m.length, 3, m.join(" / "));
  assert.ok(m.includes("rep が整数でない"));
  assert.ok(m.includes("senses[0].tr.fr.word が空でない文字列でない"));
  assert.ok(m.some((x) => x.startsWith("senses[0].tr.fr.gender が")));
});

test("checkWords: 問題の無い語だけを words に返し、problems のパスは語のパス", () => {
  const r = checkWords([loaded(word("bank")), loaded(word("apple", { rep: 9 }))]);
  assert.deepEqual(r.words.map((w) => w.en), ["bank"]);
  assert.deepEqual(r.problems.map((p) => p.path), ["words/a/apple.json"]);
  assert.equal(formatProblem(r.problems[0]), "words/a/apple.json: rep 9 を id に持つ意味が無い");
});

test("checkWords: data/schema/examples/invalid/ の各例を落とすか通すか（10章 43 の範囲の境目）", async (t) => {
  // 落とす: 索引に要る形に関わるもの。通す: validate.py だけが見る規則
  const table: Record<string, boolean> = {
    "de-missing-gender": true,
    "de-plural-only-false": true,
    "en-underscore": true,
    "fr-gender-n": true,
    "fr-plural-only-no-gender": true,
    "unknown-language": true,
    "uppercase-en": true,
    "text-lone-surrogate": true,
    "draft-senses-duplicate": false,
    "extra-key": false,
    "form-double-apostrophe": false,
    "form-leading-apostrophe": false,
    "form-same-as-en": false,
    "ja-status-legacy": false,
    "ja-with-gender": false,
    "next-id-1": false,
    "text-bidi-control": false,
    "text-bom": false,
    "text-tab": false,
    "text-trailing-space": false,
    "text-u2028": false,
    "text-zero-width-space": false,
    "windows-reserved-name": false,
  };
  const dir = join(EXAMPLES_DIR, "invalid");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(files, Object.keys(table).sort(), "表に全部の例がある");
  for (const name of files) {
    await t.test(`${name} を${table[name] ? "落とす" : "通す"}`, () => {
      const data = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
      assert.equal(messages([loaded(data)]).length > 0, table[name]);
    });
  }
});

// ---- loadWords（一時ディレクトリ） ----

test("loadWords: 1段のディレクトリの中の .json を読み、パスは表示名からのパス", (t) => {
  const d = tmpDir(t);
  putWord(d, word("bank"));
  putWord(d, word("apple"));
  const r = loadWords(d, "data/words");
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.words.map((w) => [w.path, w.dir, w.file]), [
    ["data/words/a/apple.json", "a", "apple.json"],
    ["data/words/b/bank.json", "b", "bank.json"],
  ]);
  assert.deepEqual(r.words[1].data, word("bank"));
});

test("loadWords: words の直下のファイルは問題", (t) => {
  const d = tmpDir(t);
  putWord(d, word("bank"));
  writeFileSync(join(d, "bank.json"), "{}");
  const r = loadWords(d, "w");
  assert.deepEqual(r.problems.map(formatProblem), ["w/bank.json: words の直下にはディレクトリだけを置く"]);
  assert.equal(r.words.length, 1);
});

test("loadWords: 2段のディレクトリは問題（中は読まない）", (t) => {
  const d = tmpDir(t);
  putWord(d, word("bank"), { rel: "b/sub/bank.json" });
  const r = loadWords(d, "w");
  assert.deepEqual(r.problems.map(formatProblem), ["w/b/sub: ディレクトリの中には .json のファイルだけを置く"]);
  assert.deepEqual(r.words, []);
});

test("loadWords: .json でないファイル（X.JSON・.txt・拡張子なし）は問題", (t) => {
  const d = tmpDir(t);
  putWord(d, word("bank"));
  for (const f of ["b/X.JSON", "b/readme.txt", "b/bank"]) putWord(d, undefined, { rel: f, raw: "{}" });
  const r = loadWords(d, "w");
  assert.deepEqual(r.problems.map((p) => p.path), ["w/b/X.JSON", "w/b/bank", "w/b/readme.txt"]);
  assert.equal(r.words.length, 1);
});

test("loadWords: ディレクトリ・ファイルへのシンボリックリンクは問題で、先を読まない", (t) => {
  const d = tmpDir(t);
  const outside = tmpDir(t);
  writeFileSync(join(outside, "broken.json"), "{not json");
  mkdirSync(join(outside, "dir"));
  writeFileSync(join(outside, "dir", "z.json"), "{not json");
  putWord(d, word("bank"));
  symlinkSync(join(outside, "broken.json"), join(d, "b", "link.json"));
  symlinkSync(join(outside, "dir"), join(d, "z"));
  const r = loadWords(d, "w");
  assert.deepEqual(r.problems.map(formatProblem), [
    "w/b/link.json: シンボリックリンクは置けない（たどらない）",
    "w/z: シンボリックリンクは置けない（たどらない）",
  ]);
  assert.equal(r.words.length, 1);
});

test("loadWords: BOM・UTF-8 でない・JSON が壊れている・空のファイルは問題", (t) => {
  const d = tmpDir(t);
  const body = Buffer.from(JSON.stringify(word("bank")), "utf8");
  putWord(d, undefined, { rel: "a/bom.json", raw: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) });
  putWord(d, undefined, { rel: "a/latin1.json", raw: Buffer.from([0x7b, 0x22, 0xe9, 0x22, 0x3a, 0x31, 0x7d]) });
  putWord(d, undefined, { rel: "a/broken.json", raw: '{"en": ' });
  putWord(d, undefined, { rel: "a/empty.json", raw: "" });
  const r = loadWords(d, "w");
  const m = Object.fromEntries(r.problems.map((p) => [p.path, p.message]));
  assert.equal(m["w/a/bom.json"], "先頭に BOM がある");
  assert.equal(m["w/a/latin1.json"], "UTF-8 として読めない");
  assert.match(m["w/a/broken.json"], /^JSON として読めない/);
  assert.match(m["w/a/empty.json"], /^JSON として読めない/);
  assert.equal(r.problems.length, 4);
  assert.deepEqual(r.words, []);
});

test("loadWords: 空のディレクトリ・空のサブディレクトリだけのときは「語ファイルが1つも無い」", async (t) => {
  await t.test("空", (t2) => {
    const d = tmpDir(t2);
    assert.deepEqual(loadWords(d, "w").problems.map(formatProblem), ["w: 語ファイルが1つも無い"]);
  });
  await t.test("空のサブディレクトリだけ", (t2) => {
    const d = tmpDir(t2);
    mkdirSync(join(d, "a"));
    mkdirSync(join(d, "b"));
    assert.deepEqual(loadWords(d, "w").problems.map(formatProblem), ["w: 語ファイルが1つも無い"]);
  });
});

test("loadWords: ファイルを作る順序に依らず同じ結果（名前の ASCII 順）", (t) => {
  const names = ["bank", "apple", "ice cream", "ice-cream", "ice2", "icebox", "zebra"];
  const results = [names, [...names].reverse()].map((order) => {
    const d = tmpDir(t);
    for (const n of order) putWord(d, word(n));
    return loadWords(d, "w");
  });
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[0].words.map((w) => w.file), ["apple.json", "bank.json", "ice-cream.json", "ice2.json", "ice_cream.json", "icebox.json", "zebra.json"]);
});
