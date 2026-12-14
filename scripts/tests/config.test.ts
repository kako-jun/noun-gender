// npm のスクリプト・Node の版・CI（.github/workflows/data.yml・app.yml）・.gitignore・next.config.ts の設定のテスト（docs/data-model.md 10章 41・46〜48・60）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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

test("app.yml は npm ci を --legacy-peer-deps 無しで動かし、権限は contents: read だけ", () => {
  const yml = read(".github/workflows/app.yml");
  const code = yml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.ok(/\n\s+run: npm ci\n/.test(code + "\n"), "npm ci（引数なし）");
  assert.ok(!code.includes("--legacy-peer-deps"), "--legacy-peer-deps を付けない");
  assert.ok(!/\bnpm install\b/.test(code), "npm install をしない");
  assert.ok(/\npermissions:\n  contents: read\n/.test(yml));
  assert.ok(yml.includes("node-version-file: .node-version"));
  for (const step of ["npm run build-data", "npm run typecheck", "npm run lint", "npm run build", "npx opennextjs-cloudflare build"]) {
    assert.ok(code.includes(`run: ${step}\n`), step);
  }
  assert.ok(!/opennextjs-cloudflare (deploy|preview)|wrangler (deploy|publish)/.test(code), "デプロイしない");
});

test("next.config.ts は NEXT_OUTPUT=export のときだけ output: 'export' にする", async () => {
  const url = pathToFileURL(join(ROOT, "next.config.ts")).href;
  const saved = process.env.NEXT_OUTPUT;
  try {
    delete process.env.NEXT_OUTPUT;
    const normal = (await import(`${url}?default`)).default as { output?: string };
    assert.equal(normal.output, undefined);
    process.env.NEXT_OUTPUT = "export";
    const exported = (await import(`${url}?export`)).default as { output?: string };
    assert.equal(exported.output, "export");
  } finally {
    if (saved === undefined) delete process.env.NEXT_OUTPUT;
    else process.env.NEXT_OUTPUT = saved;
  }
});

test("predev・pretypecheck も build-data を動かす（manifest が無いと型の確認と開発サーバーが動かない）", () => {
  assert.equal(pkg.scripts.predev, pkg.scripts["build-data"]);
  assert.equal(pkg.scripts.pretypecheck, pkg.scripts["build-data"]);
});
