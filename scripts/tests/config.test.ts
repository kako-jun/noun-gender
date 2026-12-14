// npm のスクリプト・Node の版・CI（.github/workflows/data.yml）・.gitignore の設定のテスト（docs/data-model.md 10章 41・46〜48・60）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.ts";

const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string>; engines: Record<string, string>; type?: string };
const FLAG = "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON";

test("prebuild と build-data は同じコマンドで、MODULE_TYPELESS_PACKAGE_JSON の警告を消すフラグを付ける", () => {
  assert.equal(pkg.scripts.prebuild, pkg.scripts["build-data"]);
  assert.equal(pkg.scripts["build-data"], `node ${FLAG} scripts/build-data.ts`);
  assert.equal(pkg.scripts["gen-types"], `node ${FLAG} scripts/gen-types.ts`);
  assert.equal(pkg.scripts["test:data"], `node ${FLAG} --test scripts/tests/*.test.ts`);
});

test("package.json に \"type\": \"module\" を足していない（tailwind.config.js が module.exports を使うため）", () => {
  assert.equal(pkg.type, undefined);
});

test("engines.node は >=22.18、.node-version は 22", () => {
  assert.equal(pkg.engines.node, ">=22.18");
  assert.equal(read(".node-version"), "22\n");
});

test("このテストを動かしている Node は 22.18 以上で、.ts の型を外して動かせる", () => {
  const [major, minor] = process.versions.node.split(".").map(Number);
  assert.ok(major > 22 || (major === 22 && minor >= 18), process.version);
  assert.equal((process.features as { typescript?: string }).typescript, "strip");
});

test("data.yml の Node の手順は package.json のスクリプトと同じフラグとパスで動かす", () => {
  const yml = read(".github/workflows/data.yml");
  assert.ok(yml.includes(`node ${FLAG} scripts/gen-types.ts --check`), "gen-types --check");
  assert.ok(/\n\s+run: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\/build-data\.ts\n/.test(yml + "\n"), "build-data（引数なし）");
  assert.ok(yml.includes(`node ${FLAG} --test \\`), "node --test");
  assert.ok(yml.includes("            scripts/tests/*.test.ts"), "テストのファイルのグロブ");
  assert.ok(yml.includes("node-version-file: .node-version"));
  assert.ok(yml.includes("package-manager-cache: false"));
  const code = yml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.ok(!/\bnpm (ci|install)\b/.test(code), "npm ci・npm install をしない（コメントを除いた行で）");
});

test("data.yml の Node のテストは TAP の「# tests N」を数え、0件なら落とす", () => {
  const yml = read(".github/workflows/data.yml");
  assert.ok(yml.includes("--test-reporter=tap"));
  assert.ok(yml.includes(`sed -n 's/^# tests \\([0-9][0-9]*\\)$/\\1/p'`));
  assert.ok(yml.includes('if [ "${tests:-0}" -eq 0 ]; then'));
});

test(".gitignore に /public/data/ と /src/generated/ がある", () => {
  const lines = read(".gitignore").split("\n");
  assert.ok(lines.includes("/public/data/"));
  assert.ok(lines.includes("/src/generated/"));
});

test(".gitattributes で src/types/word.ts と data/** の改行を LF に固定する", () => {
  const lines = read(".gitattributes").split("\n");
  assert.ok(lines.includes("src/types/word.ts text eol=lf"));
  assert.ok(lines.includes("data/** text eol=lf"));
});
