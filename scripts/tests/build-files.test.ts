// scripts/lib/build-files.ts（build-data.ts が古い索引を消す部品。docs/data-model.md 8.1、10章 53・61）のテスト。
// 同時に動いた別の実行が「一覧を取ってから消すまでの間にファイルを消す」「manifest を書き換える」場面は、
// 子プロセスを並べても確実には起きないので、部品を直接呼んで作る。

import { describe, it, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ignoreENOENT, isSystemError, removeOldIndexes } from "../lib/build-files.ts";
import { manifestSource } from "../lib/build-index.ts";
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
});
