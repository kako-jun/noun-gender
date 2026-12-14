// npm のスクリプト・Node の版・CI（.github/workflows/data.yml・app.yml）・.gitignore・next.config.ts の設定のテスト（docs/data-model.md 10章 41・46〜48・60）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

// ---- PR 5（アプリの配線。docs/data-model.md 10章 77・78・81・82・84） ----

test("CF-02 next-intl を外した: package.json の依存と package-lock.json に next-intl・use-intl・@swc/core が無い（@swc/helpers は next が使うので残る）", () => {
  const p = JSON.parse(read("package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  for (const deps of [p.dependencies, p.devDependencies]) {
    for (const name of Object.keys(deps)) assert.ok(!/^(next-intl|use-intl)$|^@swc\/core/.test(name), name);
  }
  const lock = JSON.parse(read("package-lock.json")) as {
    lockfileVersion: number;
    packages: Record<string, { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>;
  };
  const names = Object.keys(lock.packages);
  for (const k of names) assert.ok(!/(^|\/)(next-intl[^/]*|use-intl|@swc\/core[^/]*)$/.test(k), k);
  assert.ok(names.includes("node_modules/@swc/helpers"));
  assert.deepEqual(lock.packages[""].dependencies, p.dependencies, "lock のルートの依存が package.json と同じ");
  assert.deepEqual(lock.packages[""].devDependencies, p.devDependencies);
});

test("CF-03 tsconfig.json: allowImportingTsExtensions と noEmit が true、env.d.ts を include しない", () => {
  const ts = JSON.parse(read("tsconfig.json")) as { compilerOptions: Record<string, unknown>; include: string[] };
  assert.equal(ts.compilerOptions.allowImportingTsExtensions, true);
  assert.equal(ts.compilerOptions.noEmit, true);
  assert.ok(!ts.include.includes("env.d.ts"));
});

test("CF-04 app.yml: 手順の順序、デプロイも secrets も使わない、actions の SHA が data.yml と同じ、18,000 で警告", () => {
  const yml = read(".github/workflows/app.yml");
  const code = yml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const order = ["run: npm ci\n", "run: npm run build-data\n", "run: npm run typecheck\n", "run: npm run lint\n", "run: npm run build\n", "run: npx opennextjs-cloudflare build\n", "find .open-next/assets -type f"];
  const pos = order.map((s) => code.indexOf(s));
  pos.forEach((p, i) => assert.ok(p >= 0, order[i]));
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, "npm ci → build-data → typecheck → lint → build → OpenNext → ファイルの数");
  assert.ok(!code.includes("secrets."), "secrets を使わない");
  assert.ok(!/\bdeploy\b/.test(code.replace(/デプロイ/g, "")), "deploy を動かさない");
  const permissions = yml.match(/\npermissions:\n((?: {2}.*\n)+)/);
  assert.ok(permissions);
  assert.equal(permissions[1], "  contents: read\n", "権限は contents: read だけ");
  const shas = (s: string) => Object.fromEntries([...s.matchAll(/uses: (actions\/[\w-]+)@([0-9a-f]{40})/g)].map((m) => [m[1], m[2]]));
  const app = shas(yml);
  const data = shas(read(".github/workflows/data.yml"));
  for (const a of ["actions/checkout", "actions/setup-node"]) {
    assert.ok(app[a], a);
    assert.equal(app[a], data[a], `${a} の SHA が data.yml と同じ`);
  }
  assert.ok(/-gt 18000\b/.test(code), "合計 18,000 を超えたら警告");
  assert.ok(code.includes("persist-credentials: false"));
});

test("CF-05 public/_headers: /data/* に長いキャッシュ（immutable）", () => {
  const lines = read("public/_headers").split("\n");
  const i = lines.indexOf("/data/*");
  assert.ok(i >= 0);
  assert.equal(lines[i + 1], "  Cache-Control: public, max-age=31536000, immutable");
});

test("CF-06 public/robots.txt: Disallow: /api/ を外し、Sitemap の行は残す", () => {
  const txt = read("public/robots.txt");
  assert.ok(!txt.includes("Disallow: /api/"));
  assert.ok(txt.split("\n").includes("Sitemap: https://noun-gender.llll-ll.com/sitemap.xml"));
});

test("CF-07 public/messages の11言語は同じキーの集まりで、どれも search.showMore が空でない", () => {
  const keys = (o: unknown, pre = ""): string[] =>
    o !== null && typeof o === "object"
      ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, pre ? `${pre}.${k}` : k))
      : [pre];
  const dir = join(ROOT, "public", "messages");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  assert.deepEqual(files, ["ar", "de", "en", "es", "fr", "hi", "it", "ja", "pt", "ru", "zh"].map((l) => `${l}.json`));
  const en = keys(JSON.parse(read("public/messages/en.json"))).sort();
  for (const f of files) {
    const j = JSON.parse(read(`public/messages/${f}`)) as { search?: { showMore?: unknown } };
    assert.deepEqual(keys(j).sort(), en, f);
    assert.ok(typeof j.search?.showMore === "string" && j.search.showMore.trim() !== "", f);
  }
});

test("CF-08 open-next.config.ts: incrementalCache に staticAssetsIncrementalCache", () => {
  const code = read("open-next.config.ts");
  assert.match(code, /import staticAssetsIncrementalCache from "@opennextjs\/cloudflare\/overrides\/incremental-cache\/static-assets-incremental-cache";/);
  assert.match(code, /incrementalCache: staticAssetsIncrementalCache/);
});

test("CF-09 D1・KV の設定と D1 用のスクリプトは PR 7 まで残す", () => {
  const w = read("wrangler.jsonc");
  assert.ok(w.includes('"d1_databases"'));
  assert.ok(w.includes('"kv_namespaces"'));
  for (const f of ["scripts/sync_to_d1.py", "scripts/d1_sync_all.sh", "scripts/d1_reset.sh", "scripts/d1_schema.sql"]) {
    assert.ok(existsSync(join(ROOT, f)), f);
  }
});

test("CF-10 next.config.ts は語ファイル data/words/ を Worker のファイル追跡から外す", async () => {
  const url = pathToFileURL(join(ROOT, "next.config.ts")).href;
  const cfg = (await import(`${url}?tracing`)).default as { outputFileTracingExcludes?: Record<string, string[]> };
  assert.deepEqual(cfg.outputFileTracingExcludes, { "/**": ["./data/words/**"] });
});
