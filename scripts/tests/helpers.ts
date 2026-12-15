// Node のテスト（scripts/tests/*.test.ts）の共通の部品。このファイル自体はテストでない（名前が *.test.ts でない）。
// 一時ディレクトリは tmpDir(t) で作り、テストの終わり（t.after）に消す。本物のリポの public/data と src/generated には書かない。
// 子プロセスの環境からは GITHUB_*・CI を消す（本物の CI のサマリーや出力を汚さないため）。

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { TestContext } from "node:test";
import { buildIndex, checkWords, loadWords } from "../lib/build-index.ts";
import type { LoadedWord } from "../lib/build-index.ts";
import type { IndexFile } from "../../src/lib/search-index.ts";

/** リポジトリの根 */
export const ROOT = resolve(import.meta.dirname, "..", "..");
export const EXAMPLES_DIR = join(ROOT, "data", "schema", "examples");
export const REAL_BUILD_DATA = join(ROOT, "scripts", "build-data.ts");
export const REAL_GEN_TYPES = join(ROOT, "scripts", "gen-types.ts");
/** npm のスクリプトと CI と同じ Node のフラグ */
export const NODE_FLAGS = ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
/** 例の8語の名前（data/schema/examples/*.json） */
export const EXAMPLE_NAMES = ["america", "artist", "bank", "china", "facade", "funeral", "people", "turkey"];
/** CI（GitHub Actions）の上で動いているか（このテストのプロセス自身の環境で見る） */
export const ON_CI = process.env.GITHUB_ACTIONS === "true";

/** 一時ディレクトリを作り、テストの終わりに消す */
export function tmpDir(t: TestContext, prefix = "ng-test-"): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

/** 失敗メッセージに入れる文字列。GitHub Actions のワークフローコマンド（"::warning" など）として読まれないよう "::" を崩す */
export function safeMsg(s: string): string {
  return s.replaceAll("::", ": :");
}

/** 子プロセスの環境。GITHUB_*・CI・NODE_TEST_CONTEXT を消し、extra を足す（値が undefined のキーは消す） */
export function childEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) {
    if (k.startsWith("GITHUB_") || k === "CI" || k === "NODE_TEST_CONTEXT") delete env[k];
  }
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return env;
}

export type RunResult = { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string };
export type RunOptions = { cwd?: string; env?: Record<string, string | undefined>; nodeFlags?: string[] };

/** 本物のリポのスクリプトを、本物のリポに書く形で動かそうとしていないかを確かめる */
function guard(script: string, args: string[]): void {
  const s = resolve(script);
  if (s === REAL_BUILD_DATA && (!args.includes("--out") || !args.includes("--manifest"))) {
    throw new Error("本物の build-data.ts は --out と --manifest を両方付けて動かす（本物の public/data と src/generated に書かないため）");
  }
  if (s === REAL_GEN_TYPES && !args.includes("--check")) {
    throw new Error("本物の gen-types.ts は --check を付けて動かす（本物の src/types/word.ts を書かないため）。書く場合はリポの写しで動かす");
  }
}

/** node で script を動かす（非同期。並列に動かせる） */
export function runNode(script: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  guard(script, args);
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [...NODE_FLAGS, ...(opts.nodeFlags ?? []), script, ...args], {
      cwd: opts.cwd ?? ROOT,
      env: childEnv(opts.env),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    child.on("error", fail);
    child.on("close", (code, signal) =>
      done({ code, signal, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") }),
    );
  });
}

/** node -e 相当（ES モジュールとして code を動かす）。同期 */
export function runNodeEval(code: string, opts: RunOptions = {}): RunResult {
  const r = spawnSync(process.execPath, [...NODE_FLAGS, "--input-type=module", "-e", code], {
    cwd: opts.cwd ?? ROOT,
    env: childEnv(opts.env),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  return { code: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr };
}

/** 決まった種の乱数（mulberry32）。0 以上 1 未満 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 配列を決まった種で並べ替えた写し */
export function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sha256hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// ---- 語ファイルの部品（scripts/tests/support.py の word()/sense() に合わせる） ----

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** 性のある言語の訳 */
export function tr(word: string, gender?: string, extra: Record<string, Json> = {}): Record<string, Json> {
  const t: Record<string, Json> = { word };
  if (gender !== undefined) t.gender = gender;
  return { ...t, ...extra, status: "filled" };
}

/** 見出し訳（ja・zh） */
export function label(word: string): Record<string, Json> {
  return { word, status: "filled" };
}

/** 意味。tr の既定は空 */
export function sense(id: number, extra: Record<string, Json> = {}): Record<string, Json> {
  return { id, gloss_en: "A thing used in tests", tr: {}, ...extra };
}

/** 意味1つの語。tr の既定は fr だけ（support.py の word() と同じ） */
export function word(
  en: string,
  opts: { tr?: Record<string, Json>; senses?: Record<string, Json>[]; rep?: Json; form?: string } = {},
): Record<string, Json> {
  const s0: Record<string, Json> = { id: 1 };
  if (opts.form !== undefined) s0.form = opts.form;
  s0.gloss_en = "A thing used in tests";
  s0.tr = opts.tr ?? { fr: tr("chose", "f") };
  const senses = opts.senses ?? [s0];
  const maxId = Math.max(1, ...senses.map((s) => (s !== null && typeof s === "object" && typeof s.id === "number" ? s.id : 0)));
  return { en, rep: opts.rep ?? 1, next_id: maxId + 1, senses, draft_senses: [], retired: [] };
}

export function slugOf(en: string): string {
  return en.replaceAll(" ", "_");
}

/** 語を words/{slug の先頭1文字}/{slug}.json に書く。rel で words からの場所、raw でバイト列を指定できる */
export function putWord(wordsDir: string, w: Json | undefined, opts: { rel?: string; raw?: Uint8Array | string } = {}): string {
  let rel = opts.rel;
  if (rel === undefined) {
    const en = (w as { en: string }).en;
    const slug = slugOf(en);
    rel = `${slug[0]}/${slug}.json`;
  }
  const p = join(wordsDir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, opts.raw ?? JSON.stringify(w, null, 2) + "\n");
  return p;
}

/** checkWords() に渡す形の語。dir/file は en から決まる正しい場所（en が文字列でなければ x/x.json） */
export function loaded(data: unknown, rel?: string): LoadedWord {
  let r = rel;
  if (r === undefined) {
    const en = (data as { en?: unknown } | null)?.en;
    const slug = typeof en === "string" && en !== "" ? slugOf(en) : "x";
    r = `${slug[0]}/${slug}.json`;
  }
  const [dir, file] = r.split("/");
  return { path: `words/${r}`, dir, file, data };
}

/** 例の8語を読み込んだ形 */
export function examplesAsLoaded(): LoadedWord[] {
  return EXAMPLE_NAMES.map((n) => loaded(JSON.parse(readFileSync(join(EXAMPLES_DIR, `${n}.json`), "utf8"))));
}

/** 例の8語を words/{先頭1文字}/{slug}.json に写す（バイト列そのまま） */
export function copyExamples(wordsDir: string): void {
  for (const n of EXAMPLE_NAMES) {
    mkdirSync(join(wordsDir, n[0]), { recursive: true });
    copyFileSync(join(EXAMPLES_DIR, `${n}.json`), join(wordsDir, n[0], `${n}.json`));
  }
}

/** 意味が n 個（どれも fr の訳あり）の語。行が n 行になる。jaLen を付けると ja に乱数の漢字を jaLen 文字ずつ入れる */
export function manySensesWord(n: number, opts: { en?: string; seed?: number; jaLen?: number } = {}): Record<string, Json> {
  const rand = rng(opts.seed ?? 1);
  const senses: Record<string, Json>[] = [];
  for (let i = 1; i <= n; i++) {
    const t: Record<string, Json> = { fr: tr(`mot${i}`, "m") };
    if (opts.jaLen) {
      let s = "";
      for (let k = 0; k < opts.jaLen; k++) s += String.fromCodePoint(0x4e00 + Math.floor(rand() * 20000));
      t.ja = label(s);
    }
    senses.push(sense(i, { tr: t }));
  }
  return word(opts.en ?? "many", { senses });
}

/** リポの写し（build-data.ts・gen-types.ts とその import 先、schema、型）を一時ディレクトリに作る。data/words は空で作る */
export function makeRepoCopy(t: TestContext): string {
  const d = tmpDir(t, "ng-repo-");
  for (const rel of [
    "package.json",
    "scripts/build-data.ts",
    "scripts/lib/build-files.ts",
    "scripts/lib/build-index.ts",
    "scripts/gen-types.ts",
    "src/lib/normalize.ts",
    "src/lib/search-index.ts",
    "src/types/word.ts",
    "data/schema/word.schema.json",
  ]) {
    mkdirSync(dirname(join(d, rel)), { recursive: true });
    copyFileSync(join(ROOT, rel), join(d, rel));
  }
  mkdirSync(join(d, "data", "words"), { recursive: true });
  return d;
}

export type Entry = { type: string; size?: number; mtimeMs?: number; sha?: string; link?: string };

/** ディレクトリの下の全部（種類・大きさ・mtime・中身のハッシュ・リンク先）。並び順は名前順 */
export function snapshot(dir: string): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  const walk = (rel: string) => {
    const p = rel === "" ? dir : join(dir, rel);
    for (const name of readdirSync(p).sort()) {
      const r = rel === "" ? name : `${rel}/${name}`;
      const st = lstatSync(join(dir, r));
      if (st.isSymbolicLink()) out[r] = { type: "link", link: readlinkSync(join(dir, r)), mtimeMs: st.mtimeMs };
      else if (st.isDirectory()) {
        out[r] = { type: "dir" };
        walk(r);
      } else out[r] = { type: "file", size: st.size, mtimeMs: st.mtimeMs, sha: sha256hex(readFileSync(join(dir, r))) };
    }
  };
  walk("");
  return out;
}

let manifestCounter = 0;
/** manifest（.ts）を動的 import して定数を読む（同じパスを読み直せるよう、毎回 URL を変える） */
export async function readManifest(path: string): Promise<{ INDEX_URL: string; MANIFEST_INDEX_VERSION: number; INDEX_ROWS: number }> {
  const url = pathToFileURL(path);
  url.search = `?v=${++manifestCounter}`;
  return (await import(url.href)) as { INDEX_URL: string; MANIFEST_INDEX_VERSION: number; INDEX_ROWS: number };
}

/** ディレクトリの中の索引のファイル名（index.{10桁}.json の普通のファイル） */
export function indexFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((n) => /^index\.[0-9a-f]{10}\.json$/.test(n) && lstatSync(join(dir, n)).isFile())
    .sort();
}

// ---- Python（uv run python3 -I）----

let uvChecked: boolean | undefined;
/** uv が使えるか */
export function hasUv(): boolean {
  if (uvChecked === undefined) {
    const r = spawnSync("uv", ["--version"], { encoding: "utf8", env: childEnv() });
    uvChecked = !r.error && r.status === 0;
  }
  return uvChecked;
}

/**
 * Python のコードを `uv run python3 -I -B -c code` で動かす（cwd はリポの根。.python-version で 3.13）。
 * input は JSON にして標準入力に渡し、標準出力を JSON として読んで返す。
 */
export function py(code: string, input: unknown = null): unknown {
  const r = spawnSync("uv", ["run", "--quiet", "python3", "-I", "-B", "-c", code], {
    cwd: ROOT,
    input: JSON.stringify(input),
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
    env: childEnv(),
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`Python が終了コード ${r.status} で止まった: ${safeMsg(r.stderr)}`);
  return JSON.parse(r.stdout);
}

/** Python 側の決まった前置き（標準入力の JSON を data に読み、scripts/wordlib.py の normalize を import する） */
export const PY_PRELUDE = [
  "import sys, json",
  "sys.path.insert(0, 'scripts')",
  "from wordlib import normalize",
  "data = json.loads(sys.stdin.read())",
  "def out(v): sys.stdout.write(json.dumps(v, ensure_ascii=True))",
].join("\n");

/** docs/data-model.md 8.2 の例の表を読む（入力と結果の組）。表の行の数も返す */
export function readNormalizeTable(): { input: string; expected: string }[] & { tableRows?: number } {
  const md = readFileSync(join(ROOT, "docs", "data-model.md"), "utf8");
  const start = md.indexOf("| 入力 | 正規化の結果 | メモ |");
  if (start < 0) throw new Error("8.2 の例の表が見つからない");
  const lines = md.slice(start).split("\n");
  const pairs: { input: string; expected: string }[] & { tableRows?: number } = [];
  let rows = 0;
  for (const line of lines.slice(2)) {
    if (!line.startsWith("|")) break;
    rows++;
    const cells = line.split("|").slice(1, -1);
    const ins = [...cells[0].matchAll(/`([^`]*)`/g)].map((m) => m[1]);
    const outs = [...cells[1].matchAll(/`([^`]*)`/g)].map((m) => m[1]);
    if (ins.length !== outs.length || ins.length === 0) throw new Error(`表の行の入力と結果の数が合わない: ${line}`);
    ins.forEach((input, i) => pairs.push({ input, expected: outs[i] }));
  }
  pairs.tableRows = rows;
  return pairs;
}

// ---- 索引の表のテスト（index-table.test.ts・data.test.ts）の fixture ----

/**
 * 例の8語に足す12語（PR 5 のテスト設計の fixture）。性の符号を書いていない訳は無い。
 * annoyance（ウムラウト）・fir（ё）・year と anus（並べ方の (4)）・bench（(2) 英語が訳語より先）・banker（(3)）・
 * ice-cream・ice2・ice cream・icebox（ASCII 順と、表示と slug の違い）・black（間の空白）・
 * pitch（代表が id 1 でない、同じ組の行、訳の無い意味）
 */
export function fixtureExtraWords(): Record<string, Json>[] {
  return [
    word("annoyance", { tr: { de: tr("Ärger", "m"), fr: tr("agacement", "m") } }),
    word("fir", { tr: { ru: tr("ёлка", "f"), de: tr("Tanne", "f"), fr: tr("sapin", "m") } }),
    word("year", { tr: { es: tr("año", "m"), pt: tr("ano", "m"), fr: tr("an", "m") } }),
    word("anus", { tr: { es: tr("ano", "m"), it: tr("ano", "m") } }),
    word("bench", { tr: { de: tr("Bank", "f"), fr: tr("banc", "m") } }),
    word("banker", { tr: { fr: tr("banquier", "m") } }),
    word("ice-cream", { tr: { fr: tr("glace", "f") } }),
    word("ice2", { tr: { fr: tr("glaçon", "m") } }),
    word("ice cream", { tr: { fr: tr("crème glacée", "f") } }),
    word("icebox", { tr: { fr: tr("glacière", "f") } }),
    word("black", { tr: { ru: tr("чёрный цвет", "m") } }),
    word("pitch", {
      rep: 2,
      senses: [
        sense(1, { tr: { fr: tr("terrain", "m") } }),
        sense(2, { tr: { fr: tr("lancer", "m"), de: tr("Wurf", "m") } }),
        sense(3, { tr: { fr: tr("terrain", "m"), de: tr("Spielfeld", "n") } }),
        sense(4),
      ],
    }),
  ];
}

/** 読み込んだ形の語から索引を作る（checkWords() に問題があれば投げる） */
export function indexOfLoaded(ws: LoadedWord[]): IndexFile {
  const r = checkWords(ws);
  if (r.problems.length > 0) throw new Error(`fixture の語に問題がある: ${JSON.stringify(r.problems)}`);
  return buildIndex(r.words);
}

/** 語の JSON から索引を作る */
export function indexOfWords(ws: Json[]): IndexFile {
  return indexOfLoaded(ws.map((w) => loaded(w)));
}

/** 例の8語と fixtureExtraWords() の12語の索引（24行・20 slug） */
export function fixtureIndex(): IndexFile {
  return indexOfLoaded([...examplesAsLoaded(), ...fixtureExtraWords().map((w) => loaded(w))]);
}

/** 本物の data/words/ の語ファイル（読み込んだ形） */
export const REAL_WORDS_DIR = join(ROOT, "data", "words");
let realLoaded: LoadedWord[] | undefined;
let realIdx: IndexFile | undefined;

/** 本物の data/words/ を読み込んだ形（1回だけ読む） */
export function realWordsLoaded(): LoadedWord[] {
  if (realLoaded === undefined) {
    const r = loadWords(REAL_WORDS_DIR);
    if (r.problems.length > 0) throw new Error(`data/words を読めない: ${JSON.stringify(r.problems.slice(0, 5))}`);
    realLoaded = r.words;
  }
  return realLoaded;
}

/** 本物の data/words/ の索引（1回だけ作る。build-data.ts と同じ手順） */
export function realIndex(): IndexFile {
  if (realIdx === undefined) realIdx = indexOfLoaded(realWordsLoaded());
  return realIdx;
}

/** カード（または行）を "slug#id" の並びにする */
export function ids(cards: readonly { slug: string; id: number }[]): string[] {
  return cards.map((c) => `${c.slug}#${c.id}`);
}

// ---- PR 6（意味の表示）の fixture と部品 ----

/**
 * PR 6 のテスト設計の3語（JSON をそのまま。tr() は status を filled にしてしまうので使わない）。
 * seal: 代表でない意味2に ja の見出し訳だけ。model: 代表でない意味2に es・pt の mf、de は Modell（意味1）と Model（意味2）。
 * date: rep 2、retired の 3・6 は代表にまとめ、5 はまとめ先なし。id 4 があり 3 が無い。訳は全部 filled・reviewed。draft_senses が1つ。
 */
export function fixtureSenseWords(): Record<string, Json>[] {
  return [
    {
      en: "seal",
      rep: 1,
      next_id: 3,
      senses: [
        {
          id: 1,
          gloss_en: "A marine mammal with flippers that lives in cold coastal waters",
          example_en: "A seal was resting on the rocks near the harbor.",
          tr: {
            fr: { word: "phoque", gender: "m", status: "filled" },
            de: { word: "Robbe", gender: "f", status: "filled" },
            ja: { word: "アザラシ", status: "filled" },
          },
        },
        {
          id: 2,
          gloss_en: "An engraved stamp used to make an official mark on a document",
          tr: { ja: { word: "印章", status: "filled" } },
        },
      ],
      draft_senses: [],
      retired: [],
    },
    {
      en: "model",
      rep: 1,
      next_id: 3,
      senses: [
        {
          id: 1,
          gloss_en: "A small copy of a building or object that shows how it looks",
          tr: {
            fr: { word: "maquette", gender: "f", status: "filled" },
            de: { word: "Modell", gender: "n", status: "filled" },
            es: { word: "maqueta", gender: "f", status: "filled" },
            it: { word: "modellino", gender: "m", status: "filled" },
            ru: { word: "макет", gender: "m", status: "filled" },
          },
        },
        {
          id: 2,
          gloss_en: "A person whose job is to wear clothes for photographs or fashion shows",
          tr: {
            fr: { word: "mannequin", gender: "m", status: "filled" },
            de: { word: "Model", gender: "n", status: "filled" },
            es: { word: "modelo", gender: "mf", status: "reviewed" },
            it: { word: "modella", gender: "f", status: "filled" },
            pt: { word: "modelo", gender: "mf", status: "reviewed" },
            ru: { word: "модель", gender: "f", status: "filled" },
            ja: { word: "モデル", status: "filled" },
            zh: { word: "模特", status: "filled" },
          },
        },
      ],
      draft_senses: [],
      retired: [],
    },
    {
      en: "date",
      rep: 2,
      next_id: 7,
      senses: [
        {
          id: 1,
          gloss_en: "The sweet brown fruit of a palm tree",
          tr: {
            fr: { word: "datte", gender: "f", status: "filled" },
            de: { word: "Dattel", gender: "f", status: "filled" },
            es: { word: "dátil", gender: "m", status: "filled" },
            ja: { word: "デーツ", status: "filled" },
          },
        },
        {
          id: 2,
          gloss_en: "A particular day of the month or year",
          example_en: "Please write the date at the top of the form.",
          tr: {
            fr: { word: "date", gender: "f", status: "reviewed" },
            de: { word: "Datum", gender: "n", status: "reviewed" },
            es: { word: "fecha", gender: "f", status: "reviewed" },
            it: { word: "data", gender: "f", status: "filled" },
            ru: { word: "дата", gender: "f", status: "filled" },
            ja: { word: "日付", status: "reviewed" },
            zh: { word: "日期", status: "filled" },
          },
        },
        {
          id: 4,
          gloss_en: "A planned romantic meeting between two people",
          tr: {
            fr: { word: "rendez-vous", gender: "m", status: "filled" },
            es: { word: "cita", gender: "f", status: "filled" },
            ja: { word: "デート", status: "filled" },
          },
        },
      ],
      draft_senses: ["a social engagement with a friend"],
      retired: [{ id: 3, merged_into: 2 }, { id: 5 }, { id: 6, merged_into: 2 }],
    },
  ];
}

/** 例の8語と fixtureExtraWords() の12語と fixtureSenseWords() の3語の索引（31行・23 slug） */
export function fixtureSenseIndex(): IndexFile {
  return indexOfLoaded([
    ...examplesAsLoaded(),
    ...fixtureExtraWords().map((w) => loaded(w)),
    ...fixtureSenseWords().map((w) => loaded(w)),
  ]);
}

/** 例の語ファイル（data/schema/examples/{name}.json）を読む。型は呼ぶ側で Word にする */
export function exampleWord(name: string): Record<string, Json> {
  return JSON.parse(readFileSync(join(EXAMPLES_DIR, `${name}.json`), "utf8")) as Record<string, Json>;
}

/** ソースのコメントを消す（app-wiring.test.ts の importsOf と同じ消し方。/* … *\/ と、: や引用符の直後でない // から行末まで） */
export function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:'"`])\/\/.*$/gm, "$1");
}
