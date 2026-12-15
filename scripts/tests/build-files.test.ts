// scripts/lib/build-files.ts（build-data.ts が索引と manifest を書き、古い索引を消す部品。docs/data-model.md 8.1、10章 53・61・66）のテスト。
// 同時に動いた別の実行が「一覧を取ってから消すまでの間にファイルを消す」「manifest を書き換える」
// 「中身を比べる間に索引を消す」場面は、
// 子プロセスを並べても確実には起きないので、部品を直接呼んで作る。

import { describe, it, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatRemoved, formatSummary, ignoreENOENT, isSystemError, removeOldIndexes, writeAtomic } from "../lib/build-files.ts";
import { TEMP_FILE_PATTERN, manifestSource } from "../lib/build-index.ts";
import { tmpDir } from "./helpers.ts";

const NEW = "index.aaaaaaaaaa.json";
const OLD1 = "index.0123456789.json";
const OLD2 = "index.bbbbbbbbbb.json";
const OTHER = "index.cccccccccc.json";

/** out に今回の索引 NEW と古い索引 OLD1・OLD2、manifest に NEW を指す中身を置く */
function setup(t: TestContext) {
  const d = tmpDir(t, "ng-bf-");
  const out = join(d, "out");
  mkdirSync(out);
  for (const n of [NEW, OLD1, OLD2]) writeFileSync(join(out, n), n);
  const manifest = join(d, "data-manifest.ts");
  const bytes = Buffer.from(manifestSource(NEW, 10), "utf8");
  writeFileSync(manifest, bytes);
  return { d, out, manifest, bytes };
}

test("ignoreENOENT は ENOENT だけを無視し、ほかのエラーはそのまま投げる", () => {
  assert.doesNotThrow(() =>
    ignoreENOENT(() => {
      throw Object.assign(new Error("gone"), { code: "ENOENT" });
    }),
  );
  assert.throws(
    () =>
      ignoreENOENT(() => {
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      }),
    /denied/,
  );
  assert.throws(
    () =>
      ignoreENOENT(() => {
        throw new TypeError("bug");
      }),
    TypeError,
  );
});

test("isSystemError は code が文字列の Error だけ", () => {
  assert.equal(isSystemError(Object.assign(new Error("x"), { code: "ENOENT" })), true);
  assert.equal(isSystemError(new Error("x")), false);
  assert.equal(isSystemError({ code: "ENOENT" }), false);
});

test("formatRemoved は消した数を書き、消さなかったとき（skipped）だけ後ろにわけを書く", () => {
  assert.equal(formatRemoved({ removed: 2, skipped: false }), "消した古い索引 2");
  assert.equal(formatRemoved({ removed: 0, skipped: false }), "消した古い索引 0");
  assert.equal(
    formatRemoved({ removed: 0, skipped: true }),
    "消した古い索引 0（manifest が別の実行の書いた中身に変わっていたので消さなかった）",
  );
});

test("formatSummary は build-data の出力の行を作り、消さなかったとき（skipped）は「消した古い索引」の後ろに注記を入れる", () => {
  const base = {
    indexPath: "public/data/index.aaaaaaaaaa.json",
    manifestPath: "src/generated/data-manifest.ts",
    rows: 4592,
    words: 4592,
    bytes: 931174,
    gzip: 259028,
    elapsedMs: 312.4,
    written: 2,
  };
  const ok = formatSummary({ ...base, removal: { removed: 1, skipped: false } });
  assert.deepEqual(ok, [
    "索引 public/data/index.aaaaaaaaaa.json",
    "  行数 4592（語 4592）",
    "  大きさ 931174 バイト（909.3 KiB）、gzip 259028 バイト（253.0 KiB）",
    "  build-data の時間 0.31 秒、書いたファイル 2（索引と manifest のうち中身が変わったもの）、消した古い索引 1",
    "manifest src/generated/data-manifest.ts",
  ]);
  const skipped = formatSummary({ ...base, removal: { removed: 0, skipped: true } });
  assert.equal(skipped.length, ok.length);
  assert.ok(
    skipped[3].endsWith(`、${formatRemoved({ removed: 0, skipped: true })}`),
    skipped[3],
  );
  assert.ok(skipped[3].includes("（manifest が別の実行の書いた中身に変わっていたので消さなかった）"));
  assert.ok(!ok[3].includes("消さなかった"));
});

describe("removeOldIndexes", () => {
  it("manifest がこの実行の中身のままなら、今回の索引のほかの古い索引を消す", (t) => {
    const s = setup(t);
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes);
    assert.deepEqual(r, { removed: 2, skipped: false });
    assert.deepEqual(readdirSync(s.out), [NEW]);
  });

  it("名前の形が違うもの・シンボリックリンク・ディレクトリには触らない", (t) => {
    const s = setup(t);
    const target = join(s.d, "target.json");
    writeFileSync(target, "target");
    symlinkSync(target, join(s.out, "index.dddddddddd.json"));
    mkdirSync(join(s.out, "index.eeeeeeeeee.json"));
    writeFileSync(join(s.out, "index.ABCDEF0123.json"), "x");
    writeFileSync(join(s.out, "other.txt"), "x");
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes);
    assert.deepEqual(r, { removed: 2, skipped: false });
    assert.ok(lstatSync(join(s.out, "index.dddddddddd.json")).isSymbolicLink());
    assert.equal(readFileSync(target, "utf8"), "target");
    assert.ok(lstatSync(join(s.out, "index.eeeeeeeeee.json")).isDirectory());
    assert.ok(existsSync(join(s.out, "index.ABCDEF0123.json")));
    assert.ok(existsSync(join(s.out, "other.txt")));
  });

  it("別の実行が manifest を書き換えていたら（別の索引を指す）1つも消さず、skipped を返す", (t) => {
    const s = setup(t);
    // この実行が manifest を書いたあと、違うデータで同時に動いた別の実行が索引 OTHER と manifest を書いた
    writeFileSync(join(s.out, OTHER), OTHER);
    writeFileSync(s.manifest, manifestSource(OTHER, 11));
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes);
    assert.deepEqual(r, { removed: 0, skipped: true });
    assert.deepEqual(readdirSync(s.out).sort(), [OLD1, NEW, OLD2, OTHER].sort(), "別の実行の索引 OTHER も古い索引も残る");
    assert.equal(readFileSync(s.manifest, "utf8"), manifestSource(OTHER, 11), "manifest に触らない");
  });

  it("manifest が無くなっていたら1つも消さず、skipped を返す", (t) => {
    const s = setup(t);
    unlinkSync(s.manifest);
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes);
    assert.deepEqual(r, { removed: 0, skipped: true });
    assert.deepEqual(readdirSync(s.out).sort(), [OLD1, NEW, OLD2].sort());
  });

  it("manifest を読めない（ENOENT でない。ディレクトリ）ならエラーをそのまま投げる（build-data.ts は終了コード 2）", (t) => {
    const s = setup(t);
    unlinkSync(s.manifest);
    mkdirSync(s.manifest);
    assert.throws(() => removeOldIndexes(s.out, NEW, s.manifest, s.bytes), (e) => isSystemError(e) && e.code === "EISDIR");
    assert.deepEqual(readdirSync(s.out).sort(), [OLD1, NEW, OLD2].sort());
  });

  it("一覧を取ってから消すまでの間に別の実行が消したファイル（ENOENT）は無視し、残りを消す", (t) => {
    const s = setup(t);
    const seen: string[] = [];
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes, {
      beforeRemove: (p) => {
        seen.push(p);
        if (p === join(s.out, OLD1)) unlinkSync(p); // 別の実行が先に消した
      },
    });
    assert.deepEqual(seen.sort(), [join(s.out, OLD1), join(s.out, OLD2)].sort(), "古い索引ごとに1回呼ぶ");
    assert.deepEqual(r, { removed: 1, skipped: false }, "先に消されたものは数えない");
    assert.deepEqual(readdirSync(s.out), [NEW]);
  });

  it("普通のファイルだと確かめてから消すまでの間に別の実行が消したファイルは、消した数に入れない", (t) => {
    const s = setup(t);
    // 索引の名前の形をしたシンボリックリンクとディレクトリ。beforeUnlink は普通のファイルの確認のあとにだけ呼ぶので、この2つでは呼ばない
    // （フックを確認の前に動かす変更は、フックの中の isFile() の確認だけでは見つからない。PR 5 のテスト設計の F16）
    const link = join(s.out, "index.dddddddddd.json");
    const dir = join(s.out, "index.eeeeeeeeee.json");
    symlinkSync(join(s.d, "data-manifest.ts"), link);
    mkdirSync(dir);
    const seen: string[] = [];
    const r = removeOldIndexes(s.out, NEW, s.manifest, s.bytes, {
      beforeUnlink: (p) => {
        seen.push(p);
        assert.ok(lstatSync(p).isFile(), "普通のファイルだと確かめたあとに呼ぶ");
        if (p === join(s.out, OLD1)) unlinkSync(p); // 別の実行が先に消した（この実行の unlink は ENOENT）
      },
    });
    assert.deepEqual(seen.sort(), [join(s.out, OLD1), join(s.out, OLD2)].sort(), "古い索引（普通のファイル）ごとに1回だけ呼ぶ");
    assert.deepEqual(r, { removed: 1, skipped: false }, "この実行が消した OLD2 だけを数える");
    assert.deepEqual(readdirSync(s.out).sort(), [NEW, "index.dddddddddd.json", "index.eeeeeeeeee.json"].sort());
    assert.ok(lstatSync(link).isSymbolicLink());
    assert.ok(lstatSync(dir).isDirectory());
  });
});

describe("writeAtomic", () => {
  it("無ければ書いて true、中身が同じならもう書かずに false、違えば書き直して true。一時ファイルを残さない", (t) => {
    const d = tmpDir(t, "ng-bf-");
    const p = join(d, NEW);
    assert.equal(writeAtomic(p, Buffer.from("a")), true);
    assert.equal(readFileSync(p, "utf8"), "a");
    assert.equal(writeAtomic(p, Buffer.from("a")), false);
    assert.equal(writeAtomic(p, Buffer.from("b")), true);
    assert.equal(readFileSync(p, "utf8"), "b");
    assert.deepEqual(readdirSync(d), [NEW]);
  });

  it("中身を比べる間に別の実行がファイルを消したら（ENOENT）、無いものとして書いて true（落ちない）", (t) => {
    const d = tmpDir(t, "ng-bf-");
    const p = join(d, NEW);
    writeFileSync(p, "a"); // 前の実行が書いた、同じ中身の索引
    const seen: string[] = [];
    const r = writeAtomic(p, Buffer.from("a"), {
      beforeRead: (q) => {
        seen.push(q);
        unlinkSync(q); // 違うデータで同時に動いた別の実行が、古い索引として消した
      },
    });
    assert.deepEqual(seen, [p], "普通のファイルがあると分かったあとに1回呼ぶ");
    assert.equal(r, true);
    assert.equal(readFileSync(p, "utf8"), "a", "消えた索引を書き直す");
    assert.ok(readdirSync(d).every((n) => !TEMP_FILE_PATTERN.test(n)), "一時ファイルを残さない");
  });

  it("ENOENT でないエラーはそのまま投げる（build-data.ts は終了コード 2）", (t) => {
    const d = tmpDir(t, "ng-bf-");
    const p = join(d, NEW);
    writeFileSync(p, "a");
    const denied = Object.assign(new Error("denied"), { code: "EACCES" });
    assert.throws(
      () =>
        writeAtomic(p, Buffer.from("a"), {
          beforeRead: () => {
            throw denied;
          },
        }),
      (e) => e === denied,
    );
    assert.equal(readFileSync(p, "utf8"), "a");
  });

  it("書く先がシンボリックリンクなら比べずに、リンクをファイルで置き換える（リンク先に触らない）", (t) => {
    const d = tmpDir(t, "ng-bf-");
    const target = join(d, "target.json");
    writeFileSync(target, "a");
    const p = join(d, NEW);
    symlinkSync(target, p);
    let called = false;
    assert.equal(writeAtomic(p, Buffer.from("a"), { beforeRead: () => (called = true) }), true);
    assert.equal(called, false);
    assert.ok(lstatSync(p).isFile());
    assert.equal(readFileSync(target, "utf8"), "a");
  });
});
