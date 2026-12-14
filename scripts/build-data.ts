// 語ファイル data/words/ から検索索引 public/data/index.{hash}.json と src/generated/data-manifest.ts を作る
// （docs/data-model.md 8.1・8.4）。npm run build の前に prebuild で動く。
//
//   node scripts/build-data.ts [--words DIR] [--out DIR] [--manifest FILE] [--measure]
//
// 終了コード: 0 書いた（大きさの警告が出ても 0）／1 語ファイルが索引に要る形に合わない（ファイルを1つも書かない）／
// 2 動かせない: 引数の誤り・指定したディレクトリが無い・ファイルを読み書きできない（EACCES、manifest のパスがディレクトリなど。
// スタックトレースを出さずに1行で止める）。
// 書く順序: 新しい索引 → manifest → 古い索引を消す（manifest が無い索引を指す時間を作らない。docs/data-model.md 8.1）。
// 既定のパスはリポジトリの根から: --words data/words、--out public/data、--manifest src/generated/data-manifest.ts。
// --measure を付けると brotli（品質11）の大きさ、検索キーが「小文字にしただけ」と違う欄の数、
// node --expose-gc で動かしたときはヒープの差も出す。

import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  INDEX_FILE_PATTERN,
  TEMP_FILE_PATTERN,
  brotliSize,
  buildIndex,
  checkWords,
  formatProblem,
  gzipSize,
  indexFileName,
  indexHash,
  loadWords,
  manifestSource,
  measureHeap,
  normDiffCounts,
  serializeIndex,
  sizeWarnings,
} from "./lib/build-index.ts";

const ROOT = resolve(import.meta.dirname, "..");

type Args = { words: string; out: string; manifest: string; measure: boolean; given: Set<string> };

function usage(message: string): never {
  process.stderr.write(`build-data: ${message}\n使い方: node scripts/build-data.ts [--words DIR] [--out DIR] [--manifest FILE] [--measure]\n`);
  process.exit(2);
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    words: join(ROOT, "data", "words"),
    out: join(ROOT, "public", "data"),
    manifest: join(ROOT, "src", "generated", "data-manifest.ts"),
    measure: false,
    given: new Set(),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--measure") {
      if (args.measure) usage("--measure が2回ある");
      args.measure = true;
    } else if (a === "--words" || a === "--out" || a === "--manifest") {
      const v = argv[++i];
      if (v === undefined || v === "" || v.startsWith("--")) usage(`${a} に値が無い`);
      const key = a.slice(2) as "words" | "out" | "manifest";
      if (args.given.has(key)) usage(`${a} が2回ある`);
      args[key] = resolve(v);
      args.given.add(key);
    } else {
      usage(`知らない引数 ${a}`);
    }
  }
  return args;
}

/** 表示用のパス。作業ディレクトリの下なら相対パス、外なら絶対パス */
function show(p: string): string {
  const rel = relative(process.cwd(), p);
  if (rel === "") return ".";
  return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? p : rel;
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** 書き込み・読み込みのエラー（Node のシステムエラー）。code は "EACCES"・"EISDIR" など */
function isSystemError(e: unknown): e is NodeJS.ErrnoException {
  return e instanceof Error && typeof (e as NodeJS.ErrnoException).code === "string";
}

/** ENOENT（もう無い）だけを無視して fn を呼ぶ。同時に動いている別の実行が先に消したときのため */
function ignoreENOENT(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    if (!(isSystemError(e) && e.code === "ENOENT")) throw e;
  }
}

/** これより古い一時ファイルだけを消し残しとみなす（同時に動いている別の実行の一時ファイルを消さないため） */
const TEMP_MAX_AGE_MS = 10 * 60 * 1000;

/** 一時ファイルの名前。TEMP_FILE_PATTERN に合う（.build-data-{pid}-{16進8桁}.tmp） */
function tempFileName(): string {
  return `.build-data-${process.pid}-${randomBytes(4).toString("hex")}.tmp`;
}

/**
 * dir の中の、名前が TEMP_FILE_PATTERN に合う普通のファイルで、最後に書かれてから10分より古いものを消す
 * （前の実行が落ちて残した一時ファイル。一時ファイルは1回書くだけなので、最後に書かれた時刻は作られた時刻と同じ）。
 * 消した数を返す。ENOENT は無視する。
 */
function removeStaleTemps(dir: string, now: number): number {
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (!TEMP_FILE_PATTERN.test(name)) continue;
    const p = join(dir, name);
    ignoreENOENT(() => {
      const st = lstatSync(p);
      if (!st.isFile() || now - st.mtimeMs <= TEMP_MAX_AGE_MS) return;
      unlinkSync(p);
      removed++;
    });
  }
  return removed;
}

/** 中身が同じなら書かない（書いたら true）。一時的な名前で書いてから rename する */
function writeAtomic(path: string, bytes: Uint8Array): boolean {
  if (existsSync(path)) {
    const st = lstatSync(path);
    if (st.isFile() && readFileSync(path).equals(bytes)) return false;
  }
  const tmp = join(dirname(path), tempFileName());
  try {
    writeFileSync(tmp, bytes);
    renameSync(tmp, path);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      // 一時ファイルが無ければよい
    }
    throw e;
  }
  return true;
}

function main(): void {
  const started = performance.now();
  const args = parseArgs(process.argv.slice(2));

  // 指定したディレクトリが無ければ 2。既定の public/data と src/generated は無ければ作る（git に入れないため）
  if (!isDir(args.words)) usage(`語ファイルのディレクトリ ${show(args.words)} が無い`);
  if (args.given.has("out") && !isDir(args.out)) usage(`書き出し先のディレクトリ ${show(args.out)} が無い`);
  if (args.given.has("manifest") && !isDir(dirname(args.manifest))) {
    usage(`manifest を書くディレクトリ ${show(dirname(args.manifest))} が無い`);
  }

  const loaded = loadWords(args.words, show(args.words));
  const checked = checkWords(loaded.words);
  // パスの順（ASCII 順）に並べる。同じパスの中は見つけた順
  const problems = [...loaded.problems, ...checked.problems].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (problems.length > 0) {
    for (const p of problems) process.stderr.write(`${formatProblem(p)}\n`);
    process.stderr.write(`build-data: 語ファイルが索引に要る形に合わない（${problems.length}件）。ファイルを書かずに止める。\n`);
    process.exit(1);
  }

  const index = buildIndex(checked.words);
  const bytes = serializeIndex(index);
  const hash = indexHash(bytes);
  const fileName = indexFileName(hash);

  mkdirSync(args.out, { recursive: true });
  mkdirSync(dirname(args.manifest), { recursive: true });
  // 前の実行が残した一時ファイル（10分より古いもの）を消す
  const now = Date.now();
  for (const dir of new Set([args.out, dirname(args.manifest)])) removeStaleTemps(dir, now);
  let written = 0;
  // 1. 新しい索引  2. manifest（ここで新しい索引を指す）  3. 古い索引を消す。
  // どの時点で止まっても、manifest は書き終えた索引を指す（2 で止まれば古い manifest と古い索引がそのまま残る）
  if (writeAtomic(join(args.out, fileName), bytes)) written++;
  if (writeAtomic(args.manifest, Buffer.from(manifestSource(fileName, index.rows.length), "utf8"))) written++;
  // 名前が index.{10桁の16進}.json の古いファイルだけを消す（シンボリックリンクとほかのファイルには触らない）。
  // 同時に動いている別の実行が先に消したもの（ENOENT）は無視する
  let removed = 0;
  for (const name of readdirSync(args.out)) {
    if (name === fileName || !INDEX_FILE_PATTERN.test(name)) continue;
    const p = join(args.out, name);
    ignoreENOENT(() => {
      if (!lstatSync(p).isFile()) return;
      unlinkSync(p);
      removed++;
    });
  }
  const elapsed = performance.now() - started;

  const rows = index.rows.length;
  const gzip = gzipSize(bytes);
  const kib = (n: number) => (n / 1024).toFixed(1);
  const lines = [
    `索引 ${show(join(args.out, fileName))}`,
    `  行数 ${rows}（語 ${checked.words.length}）`,
    `  大きさ ${bytes.length} バイト（${kib(bytes.length)} KiB）、gzip ${gzip} バイト（${kib(gzip)} KiB）`,
    `  build-data の時間 ${(elapsed / 1000).toFixed(2)} 秒、書いたファイル ${written}（索引と manifest のうち中身が変わったもの）、消した古い索引 ${removed}`,
    `manifest ${show(args.manifest)}`,
  ];
  process.stdout.write(lines.join("\n") + "\n");

  const onCI = process.env.GITHUB_ACTIONS === "true";
  for (const w of sizeWarnings(rows, gzip)) {
    process.stderr.write(`警告: ${w}\n`);
    if (onCI) process.stdout.write(`::warning title=build-data::${w}\n`);
  }

  if (args.measure) {
    const brotli = brotliSize(bytes);
    const counts = normDiffCounts(index);
    const m = [
      "測定（--measure）",
      `  brotli ${brotli} バイト（${kib(brotli)} KiB）`,
      `  検索キーが「小文字にしただけ」と違う欄: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join("、")}（計 ${Object.values(counts).reduce((a, b) => a + b, 0)}）`,
    ];
    const gc = (globalThis as { gc?: () => void }).gc;
    if (typeof gc === "function") {
      const heap = measureHeap(bytes.toString("utf8"), gc);
      m.push(`  ヒープの差 ${heap} バイト（${(heap / 1e6).toFixed(2)} MB。JSON.parse と検索キーの表）`);
    } else {
      m.push("  ヒープの差: node --expose-gc で動かすと出す");
    }
    process.stdout.write(m.join("\n") + "\n");
  }

  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (onCI && summary) {
    appendFileSync(
      summary,
      [
        "### 検索索引（build-data）",
        "",
        "| 行数 | 大きさ | gzip |",
        "|---|---|---|",
        `| ${rows} | ${bytes.length} バイト（${kib(bytes.length)} KiB） | ${gzip} バイト（${kib(gzip)} KiB） |`,
        "",
        "",
      ].join("\n"),
    );
  }
}

try {
  main();
} catch (e) {
  // ファイルを読み書きできない（EACCES・EISDIR など）ときはスタックトレースを出さずに1行で終了コード 2。
  // それ以外（プログラムの誤り）はそのまま投げる
  if (!isSystemError(e)) throw e;
  process.stderr.write(`build-data: ファイルを読み書きできない（${e.message.replace(/\s+/g, " ")}）。止める。\n`);
  process.exit(2);
}
