// scripts/build-data.ts（索引と manifest を書く入口。docs/data-model.md 8.1・8.4、10章 41〜44・52〜54）のテスト。
// 必ず子プロセスで、一時ディレクトリの --words/--out/--manifest か、リポの写しの中で動かす（本物の public/data と
// src/generated には書かない。helpers.ts の runNode が確かめる）。子プロセスの環境から GITHUB_*・CI を消す。

import { describe, it } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import {
  REAL_BUILD_DATA,
  ROOT,
  copyExamples,
  indexFiles,
  makeRepoCopy,
  manySensesWord,
  putWord,
  readManifest,
  runNode,
  safeMsg,
  sha256hex,
  snapshot,
  tmpDir,
  tr,
  word,
} from "./helpers.ts";
import type { RunOptions, RunResult } from "./helpers.ts";

type Setup = { d: string; words: string; out: string; gen: string; manifest: string; args: string[] };

/** 一時ディレクトリに words（既定で例の8語）・out・gen を作る */
function setup(t: TestContext, opts: { examples?: boolean } = {}): Setup {
  const d = tmpDir(t, "ng-bd-");
  const words = join(d, "words");
  const out = join(d, "out");
  const gen = join(d, "gen");
  mkdirSync(words);
  mkdirSync(out);
  mkdirSync(gen);
  if (opts.examples !== false) copyExamples(words);
  const manifest = join(gen, "data-manifest.ts");
  return { d, words, out, gen, manifest, args: ["--words", words, "--out", out, "--manifest", manifest] };
}

function run(s: Setup, extra: string[] = [], opts: RunOptions = {}): Promise<RunResult> {
  return runNode(REAL_BUILD_DATA, [...s.args, ...extra], { cwd: s.d, ...opts });
}

function msg(r: RunResult): string {
  return safeMsg(`code ${r.code}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
}

/** 標準出力から「書いたファイル N」「消した古い索引 N」を読む */
function counts(r: RunResult): { written: number; removed: number } {
  const m = r.stdout.match(/書いたファイル (\d+)（索引と manifest のうち中身が変わったもの）、消した古い索引 (\d+)/);
  assert.ok(m, msg(r));
  return { written: Number(m[1]), removed: Number(m[2]) };
}

/** 終了コード 2（動かせない）の共通の確かめ: 標準出力は空、スタックトレースなし、使い方の行あり */
function assertUsageError(r: RunResult): void {
  assert.equal(r.code, 2, msg(r));
  assert.equal(r.stdout, "", msg(r));
  assert.ok(r.stderr.startsWith("build-data: "), msg(r));
  assert.ok(!/\n\s+at /.test(r.stderr), `スタックトレースが無い\n${msg(r)}`);
  assert.ok(r.stderr.includes("使い方: node scripts/build-data.ts [--words DIR] [--out DIR] [--manifest FILE] [--measure]"), msg(r));
}

describe("build-data.ts", { concurrency: 6 }, () => {
  it("例の8語で終了コード 0、索引が1つでき、「行数 10（語 8）」と出し、標準エラーは空", async (t) => {
    const s = setup(t);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stderr, "", msg(r));
    assert.equal(indexFiles(s.out).length, 1);
    assert.deepEqual(readdirSync(s.out), indexFiles(s.out), "書き出し先には索引だけ（一時ファイルが残らない）");
    assert.deepEqual(readdirSync(s.gen), ["data-manifest.ts"]);
    assert.ok(r.stdout.includes("  行数 10（語 8）\n"), msg(r));
  });

  it("索引のファイル名のハッシュが中身の SHA-256 の先頭10文字", async (t) => {
    const s = setup(t);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    const [name] = indexFiles(s.out);
    assert.equal(name, `index.${sha256hex(readFileSync(join(s.out, name))).slice(0, 10)}.json`);
  });

  it("manifest を import すると INDEX_URL のファイルが実在し、INDEX_ROWS が行数、MANIFEST_INDEX_VERSION が 1 で、INDEX_VERSION は無い", async (t) => {
    const s = setup(t);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    const m = await readManifest(s.manifest);
    assert.match(m.INDEX_URL, /^\/data\/index\.[0-9a-f]{10}\.json$/);
    const file = join(s.out, m.INDEX_URL.slice("/data/".length));
    assert.ok(existsSync(file));
    const idx = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(m.INDEX_ROWS, idx.rows.length);
    assert.equal(m.INDEX_ROWS, 10);
    assert.equal(m.MANIFEST_INDEX_VERSION, 1);
    // src/lib/search-index.ts の INDEX_VERSION と同じ名前を export しない（PR 5 で両方を import するため）
    assert.deepEqual(Object.keys(m).sort(), ["INDEX_ROWS", "INDEX_URL", "MANIFEST_INDEX_VERSION"]);
  });

  it("標準出力の形（索引のパス・行数・大きさと gzip・時間と書いた数と消した数・manifest のパス）", async (t) => {
    const s = setup(t);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    const lines = r.stdout.split("\n");
    assert.equal(lines.length, 6, msg(r));
    assert.match(lines[0], /^索引 out\/index\.[0-9a-f]{10}\.json$/);
    assert.equal(lines[1], "  行数 10（語 8）");
    assert.match(lines[2], /^ {2}大きさ \d+ バイト（\d+\.\d KiB）、gzip \d+ バイト（\d+\.\d KiB）$/);
    assert.match(lines[3], /^ {2}build-data の時間 \d+\.\d\d 秒、書いたファイル 2（索引と manifest のうち中身が変わったもの）、消した古い索引 0$/);
    assert.equal(lines[4], "manifest gen/data-manifest.ts");
    assert.equal(lines[5], "");
  });

  it("出力の大きさが書いたファイルの大きさと、gzip が書いたファイルの gzip（レベル9）と一致する", async (t) => {
    const s = setup(t);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    const [name] = indexFiles(s.out);
    const bytes = readFileSync(join(s.out, name));
    const m = r.stdout.match(/大きさ (\d+) バイト（([\d.]+) KiB）、gzip (\d+) バイト（([\d.]+) KiB）/);
    assert.ok(m, msg(r));
    assert.equal(Number(m[1]), statSync(join(s.out, name)).size);
    assert.equal(Number(m[3]), gzipSync(bytes, { level: 9 }).length);
    assert.equal(m[2], (Number(m[1]) / 1024).toFixed(1));
    assert.equal(m[4], (Number(m[3]) / 1024).toFixed(1));
  });

  it("本物のデータ（data/words）で終了コード 0、語の数は語ファイルの数、manifest の行数が出力の行数", async (t) => {
    const s = setup(t, { examples: false });
    const r = await runNode(REAL_BUILD_DATA, ["--out", s.out, "--manifest", s.manifest], { cwd: s.d });
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stderr, "", msg(r));
    let files = 0;
    const wordsDir = join(ROOT, "data", "words");
    for (const d of readdirSync(wordsDir)) files += readdirSync(join(wordsDir, d)).filter((f) => f.endsWith(".json")).length;
    const m = r.stdout.match(/ {2}行数 (\d+)（語 (\d+)）/);
    assert.ok(m, msg(r));
    assert.equal(Number(m[2]), files);
    assert.ok(Number(m[1]) >= files);
    assert.equal((await readManifest(s.manifest)).INDEX_ROWS, Number(m[1]));
    assert.equal(indexFiles(s.out).length, 1);
  });

  it("リポの写しで引数なしに動かすと、既定の public/data と src/generated を作る（作業ディレクトリに依らない）", async (t) => {
    const repo = makeRepoCopy(t);
    copyExamples(join(repo, "data", "words"));
    const elsewhere = tmpDir(t);
    const r = await runNode(join(repo, "scripts", "build-data.ts"), [], { cwd: elsewhere });
    assert.equal(r.code, 0, msg(r));
    assert.equal(indexFiles(join(repo, "public", "data")).length, 1);
    assert.ok(existsSync(join(repo, "src", "generated", "data-manifest.ts")));
    assert.deepEqual(readdirSync(elsewhere), [], "作業ディレクトリには何も書かない");
    // 作業ディレクトリの外なので絶対パスで出す
    assert.ok(r.stdout.includes(`索引 ${join(repo, "public", "data")}/index.`), msg(r));
  });

  it("指定したパスは作業ディレクトリから決まる（相対パス）", async (t) => {
    const s = setup(t);
    const r = await runNode(REAL_BUILD_DATA, ["--words", "words", "--out", "out", "--manifest", "gen/data-manifest.ts"], { cwd: s.d });
    assert.equal(r.code, 0, msg(r));
    assert.equal(indexFiles(s.out).length, 1);
    assert.ok(existsSync(s.manifest));
  });

  describe("終了コード 2（引数の誤り・指定したディレクトリが無い）は何も書かない", { concurrency: true }, () => {
    const cases: [string, (s: Setup) => string[]][] = [
      ["知らない引数", (s) => [...s.args, "--bogus"]],
      ["--words=DIR の書き方", (s) => ["--out", s.out, "--manifest", s.manifest, `--words=${s.words}`]],
      ["--words の値が無い", (s) => ["--out", s.out, "--manifest", s.manifest, "--words"]],
      ["--words の値が空文字", (s) => ["--out", s.out, "--manifest", s.manifest, "--words", ""]],
      ["--words の値が次の引数（--out）", (s) => ["--manifest", s.manifest, "--words", "--out", s.out]],
      ["同じ引数が2回", (s) => [...s.args, "--out", s.out]],
      ["--words のディレクトリが無い", (s) => ["--words", join(s.d, "nope"), "--out", s.out, "--manifest", s.manifest]],
      ["--words がファイル", (s) => ["--words", join(s.words, "b", "bank.json"), "--out", s.out, "--manifest", s.manifest]],
      ["--out のディレクトリが無い", (s) => ["--words", s.words, "--out", join(s.d, "nope"), "--manifest", s.manifest]],
      ["--manifest の置き場所が無い", (s) => ["--words", s.words, "--out", s.out, "--manifest", join(s.d, "nope", "m.ts")]],
    ];
    for (const [name, argsOf] of cases) {
      it(name, async (t) => {
        const s = setup(t);
        const before = snapshot(s.d);
        const r = await runNode(REAL_BUILD_DATA, argsOf(s), { cwd: s.d });
        assertUsageError(r);
        assert.deepEqual(snapshot(s.d), before, "何も書かない");
      });
    }
    it("--measure が2回（同じ引数が2回）", async (t) => {
      const s = setup(t);
      const before = snapshot(s.d);
      const r = await run(s, ["--measure", "--measure"]);
      assertUsageError(r);
      assert.ok(r.stderr.startsWith("build-data: --measure が2回ある\n"), msg(r));
      assert.deepEqual(snapshot(s.d), before, "何も書かない");
    });
    it("リポの写しで引数を誤ると、既定のディレクトリも作らない", async (t) => {
      const repo = makeRepoCopy(t);
      copyExamples(join(repo, "data", "words"));
      const r = await runNode(join(repo, "scripts", "build-data.ts"), ["--bogus"], { cwd: repo });
      assertUsageError(r);
      assert.ok(!existsSync(join(repo, "public")));
      assert.ok(!existsSync(join(repo, "src", "generated")));
    });
  });

  it("終了コード 1（語ファイルが形に合わない）は何も書かない（古い索引と manifest のバイト列と mtime がそのまま）", async (t) => {
    const s = setup(t);
    assert.equal((await run(s)).code, 0);
    putWord(s.words, word("bank", { rep: 9 }));
    const before = snapshot(s.d);
    const r = await run(s);
    assert.equal(r.code, 1, msg(r));
    assert.equal(r.stdout, "", msg(r));
    assert.deepEqual(snapshot(s.d), before);
  });

  it("終了コード 1 では、リポの写しの既定のディレクトリを作らない", async (t) => {
    const repo = makeRepoCopy(t);
    putWord(join(repo, "data", "words"), word("bank", { rep: 9 }));
    const r = await runNode(join(repo, "scripts", "build-data.ts"), [], { cwd: repo });
    assert.equal(r.code, 1, msg(r));
    assert.ok(!existsSync(join(repo, "public")));
    assert.ok(!existsSync(join(repo, "src", "generated")));
  });

  it("語ファイルが1つも無いと終了コード 1", async (t) => {
    const s = setup(t, { examples: false });
    const r = await run(s);
    assert.equal(r.code, 1, msg(r));
    assert.ok(r.stderr.includes("words: 語ファイルが1つも無い"), msg(r));
    assert.deepEqual(readdirSync(s.out), []);
  });

  it("問題を全部、パスの順（ASCII 順）に「パス: 説明」で出し、最後に件数を出す", async (t) => {
    const s = setup(t, { examples: false });
    putWord(s.words, word("zebra", { rep: 5 }));
    putWord(s.words, word("bank"), { rel: "b/bonk.json" });
    putWord(s.words, word("apple", { tr: { fr: tr("pomme", "n") } }));
    writeFileSync(join(s.words, "stray.json"), "{}");
    const r = await run(s);
    assert.equal(r.code, 1, msg(r));
    const lines = r.stderr.trimEnd().split("\n");
    assert.equal(lines.length, 5, msg(r));
    const paths = lines.slice(0, 4).map((l) => l.slice(0, l.indexOf(": ")));
    assert.deepEqual(paths, ["words/a/apple.json", "words/b/bonk.json", "words/stray.json", "words/z/zebra.json"]);
    assert.equal(lines[4], "build-data: 語ファイルが索引に要る形に合わない（4件）。ファイルを書かずに止める。");
  });

  describe("行数の警告は 6,301 行だけ（6,299・6,300 では出ない）。警告が出ても終了コード 0", { concurrency: true }, () => {
    for (const n of [6299, 6300, 6301]) {
      it(`${n} 行`, async (t) => {
        const s = setup(t, { examples: false });
        putWord(s.words, manySensesWord(n));
        const r = await run(s);
        assert.equal(r.code, 0, msg(r));
        assert.ok(r.stdout.includes(`  行数 ${n}（語 1）`), msg(r));
        if (n > 6300) {
          assert.equal(r.stderr, "警告: 索引の行数が 6301 で 6300 を超えた（docs/data-model.md 8.4 の切り替え条件を確かめる）\n", msg(r));
        } else {
          assert.equal(r.stderr, "", msg(r));
        }
        assert.ok(!r.stdout.includes("::"), "CI でないので ::warning:: を出さない");
      });
    }
  });

  it("gzip が 450 KiB を超えると gzip の警告だけが出る（行数は 6,300 以下）", async (t) => {
    const s = setup(t, { examples: false });
    putWord(s.words, manySensesWord(5000, { jaLen: 70, seed: 3 }));
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    const g = Number(r.stdout.match(/gzip (\d+) バイト/)?.[1]);
    assert.ok(g > 460800, `gzip ${g}`);
    assert.equal(r.stderr, `警告: 索引の gzip が ${g} バイトで 460800 バイト（450 KiB）を超えた（docs/data-model.md 8.4 の切り替え条件を確かめる）\n`, msg(r));
  });

  describe("CI の出力（GITHUB_ACTIONS が \"true\" ちょうどのときだけ）", { concurrency: true }, () => {
    it("GITHUB_ACTIONS=true で警告があれば ::warning title=build-data:: を出し、サマリーに書き足す（前の中身を残す）", async (t) => {
      const s = setup(t, { examples: false });
      putWord(s.words, manySensesWord(6301));
      const summary = join(s.d, "summary.md");
      writeFileSync(summary, "前の中身\n");
      const r = await run(s, [], { env: { GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: summary } });
      assert.equal(r.code, 0, msg(r));
      assert.ok(
        r.stdout.includes("::warning title=build-data::索引の行数が 6301 で 6300 を超えた（docs/data-model.md 8.4 の切り替え条件を確かめる）\n"),
        safeMsg(r.stdout),
      );
      const text = readFileSync(summary, "utf8");
      assert.ok(text.startsWith("前の中身\n### 検索索引（build-data）\n"), safeMsg(text));
      assert.match(text, /\| 行数 \| 大きさ \| gzip \|\n\|---\|---\|---\|\n\| 6301 \| \d+ バイト（[\d.]+ KiB） \| \d+ バイト（[\d.]+ KiB） \|\n/);
    });

    it("GITHUB_ACTIONS=true で警告が無ければ ::warning:: を出さず、サマリーには書く", async (t) => {
      const s = setup(t);
      const summary = join(s.d, "summary.md");
      writeFileSync(summary, "");
      const r = await run(s, [], { env: { GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: summary } });
      assert.equal(r.code, 0, msg(r));
      assert.ok(!r.stdout.includes("::"), safeMsg(r.stdout));
      assert.match(readFileSync(summary, "utf8"), /^### 検索索引（build-data）\n\n\| 行数 \| 大きさ \| gzip \|\n\|---\|---\|---\|\n\| 10 \| /);
    });

    it("GITHUB_ACTIONS=true でも GITHUB_STEP_SUMMARY が無ければ落ちない", async (t) => {
      const s = setup(t, { examples: false });
      putWord(s.words, manySensesWord(6301));
      const r = await run(s, [], { env: { GITHUB_ACTIONS: "true" } });
      assert.equal(r.code, 0, msg(r));
      assert.ok(r.stdout.includes("::warning title=build-data::"), safeMsg(r.stdout));
    });

    for (const v of ["1", "TRUE", "True"]) {
      it(`GITHUB_ACTIONS=${v} は CI でない扱い（::warning:: もサマリーも出さない）`, async (t) => {
        const s = setup(t, { examples: false });
        putWord(s.words, manySensesWord(6301));
        const summary = join(s.d, "summary.md");
        writeFileSync(summary, "前の中身\n");
        const r = await run(s, [], { env: { GITHUB_ACTIONS: v, GITHUB_STEP_SUMMARY: summary } });
        assert.equal(r.code, 0, msg(r));
        assert.ok(!r.stdout.includes("::"), safeMsg(r.stdout));
        assert.ok(r.stderr.includes("警告: 索引の行数が 6301"), msg(r));
        assert.equal(readFileSync(summary, "utf8"), "前の中身\n");
      });
    }

    it("GITHUB_ACTIONS が無ければ GITHUB_STEP_SUMMARY があっても書かない", async (t) => {
      const s = setup(t);
      const summary = join(s.d, "summary.md");
      writeFileSync(summary, "前の中身\n");
      const r = await run(s, [], { env: { GITHUB_STEP_SUMMARY: summary } });
      assert.equal(r.code, 0, msg(r));
      assert.equal(readFileSync(summary, "utf8"), "前の中身\n");
    });
  });

  it("--measure（GC なし）: brotli・違う欄の数を出し、ヒープの差は --expose-gc を案内する", async (t) => {
    const s = setup(t);
    const r = await run(s, ["--measure"]);
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stderr, "", msg(r));
    const tail = r.stdout.split("測定（--measure）\n")[1];
    assert.ok(tail, msg(r));
    const lines = tail.trimEnd().split("\n");
    assert.match(lines[0], /^ {2}brotli \d+ バイト（[\d.]+ KiB）$/);
    // 例の8語で検索キーが「小文字にしただけ」と違う欄（docs 6章の例から数えた: en 1・fr 3・de 2・es 2・pt 1・ar 3）
    assert.equal(lines[1], "  検索キーが「小文字にしただけ」と違う欄: en 1、fr 3、de 2、es 2、it 0、pt 1、ru 0、ar 3、hi 0、ja 0、zh 0（計 12）");
    assert.equal(lines[2], "  ヒープの差: node --expose-gc で動かすと出す");
  });

  it("--measure（node --expose-gc）: ヒープの差をバイトで出す", async (t) => {
    const s = setup(t);
    const r = await run(s, ["--measure"], { nodeFlags: ["--expose-gc"] });
    assert.equal(r.code, 0, msg(r));
    assert.match(r.stdout, /\n {2}ヒープの差 -?\d+ バイト（-?[\d.]+ MB。JSON\.parse と検索キーの表）\n$/);
  });

  it("状態遷移: 作る → 同じデータで再実行 → 語を変える → 戻す → 古い索引3つ → 索引だけ消えた → 失敗は前のまま", async (t) => {
    const s = setup(t);
    // 無い → 索引1つと manifest
    let r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.deepEqual(counts(r), { written: 2, removed: 0 });
    const [h1] = indexFiles(s.out);

    // 同じデータで再実行 → 書いた 0・消した 0、mtime も変わらない
    let before = snapshot(s.d);
    r = await run(s);
    assert.deepEqual(counts(r), { written: 0, removed: 0 });
    assert.deepEqual(snapshot(s.d), before);

    // 語を1つ変える → 新しいハッシュ、古い索引は消える（書いた 2・消した 1）
    const bankPath = join(s.words, "b", "bank.json");
    const bankOrig = readFileSync(bankPath);
    const bank = JSON.parse(bankOrig.toString("utf8"));
    bank.senses[0].tr.fr.word = "banquet";
    writeFileSync(bankPath, JSON.stringify(bank));
    r = await run(s);
    assert.deepEqual(counts(r), { written: 2, removed: 1 });
    const [h2] = indexFiles(s.out);
    assert.notEqual(h2, h1);
    assert.equal(indexFiles(s.out).length, 1);
    assert.equal((await readManifest(s.manifest)).INDEX_URL, `/data/${h2}`);

    // 元に戻す → 最初のハッシュ
    writeFileSync(bankPath, bankOrig);
    r = await run(s);
    assert.deepEqual(indexFiles(s.out), [h1]);
    assert.deepEqual(counts(r), { written: 2, removed: 1 });

    // 古い索引3つ → 消した 3
    for (const h of ["0000000000", "1111111111", "abcdefabcd"]) writeFileSync(join(s.out, `index.${h}.json`), "{}");
    r = await run(s);
    assert.deepEqual(counts(r), { written: 0, removed: 3 });
    assert.deepEqual(indexFiles(s.out), [h1]);

    // manifest は h1 を指すが索引 h1 が消されている → 索引を書き直し、manifest は書かない
    const manifestBefore = snapshot(s.gen);
    unlinkSync(join(s.out, h1));
    r = await run(s);
    assert.deepEqual(counts(r), { written: 1, removed: 0 });
    assert.deepEqual(indexFiles(s.out), [h1]);
    assert.deepEqual(snapshot(s.gen), manifestBefore);

    // 終了コード 1・2 → 前のまま
    before = snapshot(s.d);
    putWord(s.words, word("apple", { rep: 3 }));
    r = await run(s);
    assert.equal(r.code, 1, msg(r));
    rmSync(join(s.words, "a"), { recursive: true });
    const before2 = snapshot(s.d);
    r = await run(s, ["--bogus"]);
    assert.equal(r.code, 2, msg(r));
    assert.deepEqual(snapshot(s.d), before2);
    assert.deepEqual(
      Object.fromEntries(Object.entries(before).filter(([k]) => !k.startsWith("words"))),
      Object.fromEntries(Object.entries(before2).filter(([k]) => !k.startsWith("words"))),
    );
  });

  it("古い索引として消すのは index.{16進10桁}.json の普通のファイルだけ（リンク・ディレクトリ・大文字・9桁・11桁・.json.gz・index.json・_headers は残す）", async (t) => {
    const s = setup(t);
    const outside = join(s.d, "outside.json");
    writeFileSync(outside, "target");
    writeFileSync(join(s.out, "index.0123456789.json"), "old"); // 消える
    symlinkSync(outside, join(s.out, "index.aaaaaaaaaa.json"));
    mkdirSync(join(s.out, "index.bbbbbbbbbb.json"));
    const keep = [
      "index.ABCDEF0123.json",
      "index.012345678.json",
      "index.0123456789a.json",
      "index.0123456789.json.gz",
      "index.json",
      "_headers",
      "other.txt",
    ];
    for (const n of keep) writeFileSync(join(s.out, n), n);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.deepEqual(counts(r), { written: 2, removed: 1 });
    assert.ok(!existsSync(join(s.out, "index.0123456789.json")));
    assert.ok(lstatSync(join(s.out, "index.aaaaaaaaaa.json")).isSymbolicLink());
    assert.equal(readFileSync(outside, "utf8"), "target", "リンク先は無傷");
    assert.ok(lstatSync(join(s.out, "index.bbbbbbbbbb.json")).isDirectory());
    for (const n of keep) assert.equal(readFileSync(join(s.out, n), "utf8"), n, n);
    assert.equal(indexFiles(s.out).length, 1, "今回の索引は残る");
  });

  it("manifest がシンボリックリンクなら普通のファイルに置き換え、リンク先は変えない", async (t) => {
    const s = setup(t);
    const target = join(s.d, "target.ts");
    writeFileSync(target, "// target\n");
    symlinkSync(target, s.manifest);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.ok(lstatSync(s.manifest).isFile());
    assert.equal(readFileSync(target, "utf8"), "// target\n");
    assert.match(readFileSync(s.manifest, "utf8"), /export const INDEX_ROWS = 10;/);
  });

  it("manifest を書き出し先の中に置いても消さない（語を変えて再実行しても）", async (t) => {
    const s = setup(t);
    const manifest = join(s.out, "data-manifest.ts");
    const args = ["--words", s.words, "--out", s.out, "--manifest", manifest];
    assert.equal((await runNode(REAL_BUILD_DATA, args, { cwd: s.d })).code, 0);
    putWord(s.words, word("apple"));
    const r = await runNode(REAL_BUILD_DATA, args, { cwd: s.d });
    assert.equal(r.code, 0, msg(r));
    assert.ok(existsSync(manifest));
    assert.equal(indexFiles(s.out).length, 1);
    assert.equal((await readManifest(manifest)).INDEX_ROWS, 11);
  });

  it("タイムゾーン（TZ）に依らず索引と manifest のバイト列が同じ", async (t) => {
    const a = setup(t);
    const b = setup(t);
    const [ra, rb] = await Promise.all([run(a, [], { env: { TZ: "UTC" } }), run(b, [], { env: { TZ: "Pacific/Kiritimati" } })]);
    assert.equal(ra.code, 0, msg(ra));
    assert.equal(rb.code, 0, msg(rb));
    assert.deepEqual(indexFiles(a.out), indexFiles(b.out));
    assert.ok(readFileSync(join(a.out, indexFiles(a.out)[0])).equals(readFileSync(join(b.out, indexFiles(b.out)[0]))));
    assert.ok(readFileSync(a.manifest).equals(readFileSync(b.manifest)));
  });

  it("実行する環境の言語（LANG・LC_ALL=tr_TR.UTF-8）に依らず索引と manifest のバイト列が同じ", async (t) => {
    const a = setup(t);
    const b = setup(t);
    const [ra, rb] = await Promise.all([
      run(a, [], { env: { LANG: "C", LC_ALL: "C" } }),
      run(b, [], { env: { LANG: "tr_TR.UTF-8", LC_ALL: "tr_TR.UTF-8", LANGUAGE: "tr" } }),
    ]);
    assert.equal(ra.code, 0, msg(ra));
    assert.equal(rb.code, 0, msg(rb));
    assert.deepEqual(indexFiles(a.out), indexFiles(b.out));
    assert.ok(readFileSync(a.manifest).equals(readFileSync(b.manifest)));
  });

  it("manifest のパスがディレクトリなら終了コード 2 で1行だけ出し、新しい索引は書き終えていて、古い索引は消さない", async (t) => {
    const s = setup(t);
    mkdirSync(s.manifest);
    writeFileSync(join(s.out, "index.0123456789.json"), "old");
    const r = await run(s);
    assert.equal(r.code, 2, msg(r));
    assert.equal(r.stdout, "", msg(r));
    const lines = r.stderr.trimEnd().split("\n");
    assert.equal(lines.length, 1, msg(r));
    assert.match(lines[0], /^build-data: ファイルを読み書きできない（.+）。止める。$/);
    assert.ok(existsSync(join(s.out, "index.0123456789.json")), "古い索引は残る");
    // 書く順序（索引 → manifest）の確かめ: manifest で落ちたとき、新しい索引はもう書いてある
    assert.equal(indexFiles(s.out).filter((n) => n !== "index.0123456789.json").length, 1, "新しい索引はもう書いてある");
    assert.ok(lstatSync(s.manifest).isDirectory());
    assert.deepEqual(readdirSync(s.gen).filter((n) => n.endsWith(".tmp")), [], "一時ファイルを残さない");
  });

  it("書き出し先に書けない（EACCES）と終了コード 2 で1行で、manifest は前のまま", async (t) => {
    if (process.getuid?.() === 0) {
      t.skip("root では権限の検査が効かないので飛ばす");
      return;
    }
    const s = setup(t);
    assert.equal((await run(s)).code, 0);
    const manifestBefore = readFileSync(s.manifest);
    putWord(s.words, word("apple")); // 索引の中身を変える（書けなければ新しい索引を指す manifest になってしまう）
    chmodSync(s.out, 0o555);
    let r: RunResult;
    try {
      r = await run(s);
    } finally {
      chmodSync(s.out, 0o755); // 一時ディレクトリを消せるよう戻す
    }
    assert.equal(r.code, 2, msg(r));
    assert.equal(r.stderr.trimEnd().split("\n").length, 1, msg(r));
    assert.match(r.stderr, /^build-data: ファイルを読み書きできない（.*EACCES/);
    // 書く順序（索引 → manifest）の確かめ: 索引で落ちたとき、manifest はまだ書き換えていない
    assert.ok(readFileSync(s.manifest).equals(manifestBefore), "manifest は前のまま");
    assert.deepEqual(readdirSync(s.gen), ["data-manifest.ts"], "manifest のディレクトリに一時ファイルを残さない");
  });

  it("同じ書き出し先に4つ同時に数回動かしても全部 0 で、索引は1つ、manifest はそれを指す", async (t) => {
    const s = setup(t);
    for (let round = 0; round < 3; round++) {
      if (round === 1) putWord(s.words, word("apple"));
      if (round === 2) putWord(s.words, word("zebra"));
      const rs = await Promise.all([0, 1, 2, 3].map(() => run(s)));
      for (const r of rs) assert.equal(r.code, 0, msg(r));
      const files = indexFiles(s.out);
      assert.equal(files.length, 1, `${round} 回目: ${files.join(", ")}`);
      assert.equal((await readManifest(s.manifest)).INDEX_URL, `/data/${files[0]}`);
      assert.deepEqual(readdirSync(s.out).filter((n) => n.endsWith(".tmp")), []);
    }
  });

  it("書き出し先と manifest のディレクトリの、10分より古い .build-data-*.tmp は消え、新しいものと形の違うものは残る", async (t) => {
    const s = setup(t);
    const old = (Date.now() - 11 * 60 * 1000) / 1000;
    const files = {
      oldOut: join(s.out, ".build-data-111-0123abcd.tmp"),
      oldGen: join(s.gen, ".build-data-222-89abcdef.tmp"),
      newOut: join(s.out, ".build-data-333-0123abcd.tmp"),
      oddOut: join(s.out, ".build-data-x-0123abcd.tmp"),
    };
    for (const p of Object.values(files)) writeFileSync(p, "tmp");
    for (const p of [files.oldOut, files.oldGen, files.oddOut]) utimesSync(p, old, old);
    const oldDir = join(s.out, ".build-data-444-0123abcd.tmp");
    mkdirSync(oldDir);
    utimesSync(oldDir, old, old);
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.ok(!existsSync(files.oldOut), "古いもの（out）は消える");
    assert.ok(!existsSync(files.oldGen), "古いもの（manifest のディレクトリ）は消える");
    assert.ok(existsSync(files.newOut), "新しいものは残る");
    assert.ok(existsSync(files.oddOut), "名前の形が違うものは残る");
    assert.ok(existsSync(oldDir), "ディレクトリは残る");
  });

  it("終了コード 1 のときは古い .build-data-*.tmp も消さない（何も書き換えない）", async (t) => {
    const s = setup(t);
    putWord(s.words, word("bank", { rep: 9 }));
    const p = join(s.out, ".build-data-111-0123abcd.tmp");
    writeFileSync(p, "tmp");
    const old = (Date.now() - 11 * 60 * 1000) / 1000;
    utimesSync(p, old, old);
    const r = await run(s);
    assert.equal(r.code, 1, msg(r));
    assert.ok(existsSync(p));
  });
});

// PR 4 のレビューの残り（PR 5 のテスト設計の F17）: 古い索引を消す前に manifest を読み直し、別の実行の中身に変わっていたら消さず、
// 出力の「消した古い索引 0」の後ろに注記を書くこと（docs/data-model.md 10章の 61.・67.・69.）を、本物の build-data.ts で確かめる。
// formatSummary() の単体テストだけでは、build-data.ts が removeOldIndexes() の結果を書き換えて渡す変更を見つけられないため。
// --import で読む小さなファイルが fs.renameSync を包み、manifest の名前に変えた直後に manifest を別の中身で書き直す
// （syncBuiltinESMExports() で、named import の renameSync にも効く）。
describe("build-data.ts（manifest が別の実行の中身に変わったとき）", () => {
  const OLD = "index.0123456789.json";
  const preloadSource = [
    'import fs from "node:fs";',
    'import { syncBuiltinESMExports } from "node:module";',
    "const orig = fs.renameSync;",
    "fs.renameSync = (from, to) => {",
    "  orig(from, to);",
    '  if (String(to).endsWith("data-manifest.ts")) fs.writeFileSync(to, "// changed by another run\\n");',
    "};",
    "syncBuiltinESMExports();",
    "",
  ].join("\n");

  it("BD-01 古い索引を消さず、出力の「消した古い索引 0」の後ろに注記を書く（終了コード 0）", async (t) => {
    const s = setup(t);
    writeFileSync(join(s.out, OLD), "old");
    const preload = join(s.d, "preload.mjs");
    writeFileSync(preload, preloadSource);
    const r = await run(s, [], { nodeFlags: ["--import", pathToFileURL(preload).href] });
    assert.equal(r.code, 0, msg(r));
    assert.ok(
      r.stdout.includes("消した古い索引 0（manifest が別の実行の書いた中身に変わっていたので消さなかった）\n"),
      msg(r),
    );
    assert.ok(existsSync(join(s.out, OLD)), "古い索引は残る");
    assert.equal(readFileSync(s.manifest, "utf8"), "// changed by another run\n", "preload が効いた");
  });

  it("BD-01 preload を付けない同じ実行では古い索引を消し、注記は無い", async (t) => {
    const s = setup(t);
    writeFileSync(join(s.out, OLD), "old");
    const r = await run(s);
    assert.equal(r.code, 0, msg(r));
    assert.equal(counts(r).removed, 1, msg(r));
    assert.ok(!r.stdout.includes("消さなかった"), msg(r));
    assert.ok(!existsSync(join(s.out, OLD)));
  });
});
