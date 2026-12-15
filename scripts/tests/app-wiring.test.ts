// アプリの配線（PR 5。docs/data-model.md 8.3、10章 70・75〜78・83・84）をソースを読んで確かめる。動かさない。
// import はファイル全体に正規表現をかけて拾う（複数行の import も）。'@/' は src/ に、拡張子の無いものは .ts・.tsx・/index.ts・
// /index.tsx の順に解決する。`import type`・`export type` は束ねられないので、たどらない。
// '@/generated/' は build-data.ts が作るファイルで、CI は Node のテストを build-data の前に動かすので、ファイルが無くても解決する。

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { ROOT } from "./helpers.ts";

const SRC = join(ROOT, "src");
const rel = (p: string) => relative(ROOT, p).replaceAll("\\", "/");
const read = (p: string) => readFileSync(p, "utf8");

/** src の下の全部の .ts・.tsx */
function srcFiles(dir: string = SRC): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...srcFiles(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out.sort();
}

type Import = { spec: string; typeOnly: boolean };

/** ファイルの import と export ... from と動的 import（文字列の指定だけ）。コメントは消してから探す */
function importsOf(file: string): Import[] {
  const code = read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:'"`])\/\/.*$/gm, "$1");
  const out: Import[] = [];
  const re = /\b(import|export)\s+(type\s+)?(?:[\w*\s{},$]*?\s+from\s+)?(['"])([^'"\n]+)\3/g;
  for (const m of code.matchAll(re)) out.push({ spec: m[4], typeOnly: m[2] !== undefined });
  for (const m of code.matchAll(/\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g)) out.push({ spec: m[2], typeOnly: false });
  return out;
}

/** build-data.ts が作るファイル（src/generated/。git に入れない）。新しく clone した木と CI の Node のテストのときには無い */
const GENERATED = join(SRC, "generated");
const isGenerated = (f: string) => f.startsWith(GENERATED + sep);

/** 指定をファイルに解決する。npm のパッケージと node: は null。'@/generated/' はファイルが無くても src/generated/….ts とする */
function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/generated/")) {
    const p = join(SRC, spec.slice(2));
    return /\.tsx?$/.test(p) ? p : `${p}.ts`;
  }
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(from), spec);
  else return null;
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  throw new Error(`${rel(from)} の import "${spec}" を解決できない`);
}

/** start からたどれるファイル（型だけの import はたどらない。生成物の中の import もたどらない）と、外のパッケージの指定 */
function reach(start: string): { files: Set<string>; externals: Set<string> } {
  const files = new Set<string>();
  const externals = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const f = stack.pop() as string;
    if (files.has(f)) continue;
    files.add(f);
    if (!/\.(ts|tsx)$/.test(f) || isGenerated(f)) continue;
    for (const im of importsOf(f)) {
      if (im.typeOnly) continue;
      const r = resolveSpec(f, im.spec);
      if (r === null) externals.add(im.spec);
      else stack.push(r);
    }
  }
  return { files, externals };
}

const isClient = (f: string) => /^\s*['"]use client['"]/.test(read(f));
const P = (...parts: string[]) => join(SRC, ...parts);

test("import を拾う関数の確かめ（複数行・export from・型だけ・動的 import・コメント）", () => {
  const sample = join(SRC, "lib", "index-table.ts");
  const got = importsOf(sample).map((i) => `${i.typeOnly ? "type " : ""}${i.spec}`);
  assert.deepEqual(got.sort(), ["./normalize.ts", "./search-index.ts", "type ./search-index.ts"].sort(), "複数行の import も拾う");
  const s = importsOf(P("lib", "search.ts")).map((i) => `${i.typeOnly ? "type " : ""}${i.spec}`);
  assert.ok(s.includes("@/generated/data-manifest"));
  assert.ok(s.includes("type @/lib/index-table"), "export type ... from");
});

test("AW-01 消したファイルが無く、語ページは [slug]", () => {
  for (const p of [
    "src/lib/db.ts",
    "src/lib/api.ts",
    "src/app/api",
    "src/middleware.ts",
    "src/components/ExampleSection.tsx",
    "env.d.ts",
    "src/i18n/messages",
    "src/app/word/[word]",
  ]) {
    assert.ok(!existsSync(join(ROOT, p)), `${p} が無い`);
  }
  assert.ok(existsSync(P("app", "word", "[slug]", "page.tsx")));
  assert.ok(existsSync(P("app", "word", "[slug]", "WordPageClient.tsx")));
});

test("AW-02 src に D1・KV・next-intl・記憶術・HTTP の API の名残が無い", () => {
  for (const f of srcFiles()) {
    const code = read(f);
    for (const w of ["getCloudflareContext", "next-intl", "memory_trick", "memoryTrick", "MemoryTrick", "/api/", "getApiUrl", "@/lib/db", "@/lib/api"]) {
      assert.ok(!code.includes(w), `${rel(f)} に ${w}`);
    }
  }
});

test("AW-03 index-table.ts は ./normalize.ts と ./search-index.ts だけを import する（ネットワーク・node:・'@/'・生成物を使わない）", () => {
  const f = P("lib", "index-table.ts");
  const specs = new Set(importsOf(f).map((i) => i.spec));
  assert.deepEqual([...specs].sort(), ["./normalize.ts", "./search-index.ts"]);
  const code = read(f);
  for (const w of ["fetch(", "import(", "generated", "node:", "@/"]) assert.ok(!code.includes(w), w);
  for (const dep of ["normalize.ts", "search-index.ts"]) {
    assert.deepEqual(importsOf(P("lib", dep)), [], `${dep} は何も import しない（Node が型外しで読む）`);
  }
});

test("AW-04 data.ts の import は node: と ./word-view.ts と、型だけの相対パスの .ts だけ（Node のテストが直接 import する）", () => {
  for (const im of importsOf(P("lib", "data.ts"))) {
    if (im.spec.startsWith("node:") || im.spec === "./word-view.ts") continue;
    assert.ok(im.typeOnly && im.spec.startsWith(".") && im.spec.endsWith(".ts"), im.spec);
  }
  // word-view.ts は語ページ（'use client'）も使うので node: と '@/' を import しない（型だけの相対パスの .ts だけ）
  for (const im of importsOf(P("lib", "word-view.ts"))) {
    assert.ok(im.typeOnly && im.spec.startsWith(".") && im.spec.endsWith(".ts"), `word-view.ts の ${im.spec}`);
  }
});

test("AW-05 data.ts を import するのは語ページと sitemap だけで、'use client' のファイルから data.ts と node: に届かない", () => {
  const users = srcFiles().filter((f) => importsOf(f).some((i) => !i.typeOnly && resolveSpec(f, i.spec) === P("lib", "data.ts")));
  assert.deepEqual(users.map(rel), ["src/app/sitemap.ts", "src/app/word/[slug]/page.tsx"]);
  for (const f of srcFiles().filter(isClient)) {
    const r = reach(f);
    assert.ok(!r.files.has(P("lib", "data.ts")), `${rel(f)} から data.ts`);
    for (const e of r.externals) assert.ok(!e.startsWith("node:") && !["fs", "path"].includes(e), `${rel(f)} から ${e}`);
  }
});

test("AW-06 語ページ・about・レイアウト・404 から、索引を読む部品（search.ts・index-table.ts・生成物）に届かない", () => {
  const forbidden = [P("lib", "search.ts"), P("lib", "index-table.ts"), P("generated", "data-manifest.ts")];
  for (const start of [
    P("app", "word", "[slug]", "page.tsx"),
    P("app", "word", "[slug]", "WordPageClient.tsx"),
    P("app", "about", "page.tsx"),
    P("app", "about", "AboutPageContent.tsx"),
    P("app", "layout.tsx"),
    P("app", "not-found.tsx"),
  ]) {
    const r = reach(start);
    for (const f of forbidden) assert.ok(!r.files.has(f), `${rel(start)} から ${rel(f)}`);
  }
});

test("AW-07 一覧・検索・クイズのページから search.ts に届き、manifest を import するのは search.ts だけ", () => {
  for (const start of [P("app", "browse", "page.tsx"), P("app", "search", "SearchPageContent.tsx"), P("app", "quiz", "QuizPageContent.tsx")]) {
    assert.ok(reach(start).files.has(P("lib", "search.ts")), rel(start));
  }
  const users = srcFiles().filter((f) => importsOf(f).some((i) => /generated\/data-manifest/.test(i.spec)));
  assert.deepEqual(users.map(rel), ["src/lib/search.ts"]);
});

test("AW-08 語ページは全部の slug をビルドで作り（dynamicParams = false）、metadata は data.ts の wordMetadata() で作る", () => {
  // og:url を slug で作ることは data.test.ts の DA-09 が wordMetadata() を呼んで確かめる
  const code = read(P("app", "word", "[slug]", "page.tsx"));
  assert.match(code, /export const dynamicParams = false;/);
  assert.match(code, /export (async )?function generateStaticParams\(/);
  assert.match(code, /return listSlugs\(\)\.map\(\(slug\) => \(\{ slug \}\)\);/);
  assert.match(code, /return wordMetadata\(word\);/);
  assert.ok(!/openGraph|\/word\//.test(code), "page.tsx で URL や openGraph を組み立てない");
  assert.ok(!existsSync(P("app", "word", "[slug]", "route.ts")));
});

test("AW-09 画面の言語の一覧（SUPPORTED_LANGUAGES）の順は一覧のカードの順 CARD_LANGS と同じ（ar fr de hi it pt ru es）", async () => {
  const { CARD_LANGS } = await import("../../src/lib/index-table.ts");
  const code = read(P("types", "index.ts"));
  const block = code.slice(code.indexOf("export const SUPPORTED_LANGUAGES"));
  const keys = [...block.slice(0, block.indexOf("};")).matchAll(/^\s*(\w\w):/gm)].map((m) => m[1]);
  assert.deepEqual(keys, [...CARD_LANGS]);
});

test("AW-10 検索ページの URL は searchUrl() だけで作る（言語を全部外しても lang= を書く。10章の 73.）", () => {
  for (const [f, n] of [[P("components", "SearchBox.tsx"), 2], [P("app", "browse", "page.tsx"), 1]] as const) {
    const code = read(f);
    assert.equal(code.match(/\bsearchUrl\(query, /g)?.length ?? 0, n, `${rel(f)} は searchUrl() を ${n} か所で呼ぶ`);
    assert.ok(!/['"`]\/search\?/.test(code), `${rel(f)} で /search? を自分で組み立てない`);
    assert.ok(!/\.set\(\s*['"]lang['"]/.test(code), `${rel(f)} で lang を自分で書かない`);
  }
  for (const f of srcFiles()) {
    if (f === P("lib", "index-table.ts")) continue;
    assert.ok(!/['"`]\/search\?/.test(read(f)), `${rel(f)} で /search? を組み立てない（searchUrl() を使う）`);
  }
});
