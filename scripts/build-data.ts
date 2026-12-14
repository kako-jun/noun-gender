// 語ファイル data/words/ から検索索引 public/data/index.{hash}.json と src/generated/data-manifest.ts を作る
// （docs/data-model.md 8.1・8.4）。npm run build の前に prebuild で動く。
//
//   node scripts/build-data.ts [--words DIR] [--out DIR] [--manifest FILE] [--measure]
//
// 終了コード: 0 書いた（大きさの警告が出ても 0）／1 語ファイルが索引に要る形に合わない（ファイルを1つも書かない）／
// 2 引数の誤り・指定したディレクトリが無い。
// 既定のパスはリポジトリの根から: --words data/words、--out public/data、--manifest src/generated/data-manifest.ts。
// --measure を付けると brotli（品質11）の大きさ、検索キーが「小文字にしただけ」と違う欄の数、
// node --expose-gc で動かしたときはヒープの差も出す。

import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  INDEX_FILE_PATTERN,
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

/** 中身が同じなら書かない（書いたら true）。一時的な名前で書いてから rename する */
function writeAtomic(path: string, bytes: Uint8Array): boolean {
  if (existsSync(path)) {
    const st = lstatSync(path);
    if (st.isFile() && readFileSync(path).equals(bytes)) return false;
  }
  const tmp = join(dirname(path), `.${Date.now()}-${process.pid}.tmp`);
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
  let written = 0;
  if (writeAtomic(join(args.out, fileName), bytes)) written++;
  // 新しい索引を書いた後で、名前が index.{10桁の16進}.json の古いファイルだけを消す（シンボリックリンクとほかのファイルには触らない）
  let removed = 0;
  for (const name of readdirSync(args.out)) {
    if (name === fileName || !INDEX_FILE_PATTERN.test(name)) continue;
    const p = join(args.out, name);
    if (!lstatSync(p).isFile()) continue;
    unlinkSync(p);
    removed++;
  }
  if (writeAtomic(args.manifest, Buffer.from(manifestSource(fileName, index.rows.length), "utf8"))) written++;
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

main();
