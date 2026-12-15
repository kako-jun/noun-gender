// アプリの配線（PR 5。docs/data-model.md 8.3、10章 70・75〜78・83・84）をソースを読んで確かめる。動かさない。
// import はファイル全体に正規表現をかけて拾う（複数行の import も）。'@/' は src/ に、拡張子の無いものは .ts・.tsx・/index.ts・
// /index.tsx の順に解決する。`import type`・`export type` は束ねられないので、たどらない。
// '@/generated/' は build-data.ts が作るファイルで、CI は Node のテストを build-data の前に動かすので、ファイルが無くても解決する。

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { ROOT, stripComments } from "./helpers.ts";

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
  const code = stripComments(read(file));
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

test("AW-04 data.ts の import は node: と、型だけの相対パスの .ts と、./word-view.ts（型でない import はこれだけ）", () => {
  for (const im of importsOf(P("lib", "data.ts"))) {
    if (im.spec.startsWith("node:")) continue;
    if (im.spec === "./word-view.ts") continue;
    assert.ok(im.typeOnly && im.spec.startsWith(".") && im.spec.endsWith(".ts"), im.spec);
  }
  assert.ok(importsOf(P("lib", "data.ts")).some((i) => !i.typeOnly && i.spec === "./word-view.ts"), "data.ts は ./word-view.ts を import する");
});

test("AW-04 word-view.ts の import は型だけの相対パスの .ts だけ（node:・'@/'・型でない import が無い）。data.ts を import せず、index-table.ts は型だけ", () => {
  const ims = importsOf(P("lib", "word-view.ts"));
  for (const im of ims) {
    assert.ok(im.typeOnly && im.spec.startsWith(".") && im.spec.endsWith(".ts"), `word-view.ts の ${im.spec}`);
    assert.ok(!im.spec.startsWith("node:") && !im.spec.startsWith("@/"), im.spec);
  }
  assert.ok(!ims.some((i) => /(^|\/)data(\.ts)?$/.test(i.spec)), "data.ts を import しない");
  assert.ok(!ims.some((i) => !i.typeOnly && /index-table/.test(i.spec)), "index-table.ts を束ねない");
  assert.deepEqual([...reach(P("lib", "word-view.ts")).files].map(rel), ["src/lib/word-view.ts"], "何も束ねない");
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

test("AW-05 語ページ（WordPageClient.tsx）から word-view.ts と TranslationCard.tsx に届く（新しい部品を本当に使う）", () => {
  const r = reach(P("app", "word", "[slug]", "WordPageClient.tsx"));
  assert.ok(r.files.has(P("lib", "word-view.ts")));
  assert.ok(r.files.has(P("components", "TranslationCard.tsx")));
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
    P("components", "TranslationCard.tsx"),
    P("lib", "word-view.ts"),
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

/** `export const NAME ... = { ... };` のキー（2文字の言語の符号）の並び */
function objectKeys(code: string, name: string): string[] {
  const block = code.slice(code.indexOf(`export const ${name}`));
  return [...block.slice(0, block.indexOf("};")).matchAll(/^\s*(\w\w):/gm)].map((m) => m[1]);
}

test("AW-09 LABEL_LANGUAGES は ja・zh。SUPPORTED_LANGUAGES（8個）のあとに LABEL_LANGUAGES を並べたものが SEARCH_LANGS。SearchBox のボタンは SEARCH_LANGS.map( で作る", async () => {
  const { SEARCH_LANGS } = await import("../../src/lib/index-table.ts");
  const code = read(P("types", "index.ts"));
  const sup = objectKeys(code, "SUPPORTED_LANGUAGES");
  const lab = objectKeys(code, "LABEL_LANGUAGES");
  assert.equal(sup.length, 8);
  assert.deepEqual(lab, ["ja", "zh"]);
  assert.deepEqual([...sup, ...lab], [...SEARCH_LANGS]);
  const box = stripComments(read(P("components", "SearchBox.tsx")));
  assert.match(box, /\bSEARCH_LANGS\.map\(/);
  assert.ok(!box.includes("Object.entries(SUPPORTED_LANGUAGES)"), "ボタンが8個に戻らない");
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

/** 言語の配列の長さや中身で分ける書き方（AW-10）を探す。見つかった所を返す */
function langGuard(code: string): string[] {
  const out: string[] = [];
  for (const re of [/\b\w*[Ll]anguages\??(?:\.length\b|\[0\]|\.some\(|\.every\()/g, /\blangs\??\.length\b/g]) {
    for (const m of code.matchAll(re)) out.push(m[0]);
  }
  return out;
}

test("AW-10 langGuard の確かめ: searchUrl() を言語の数で囲む書き換え（レビューの m3 など）を見つける", () => {
  const box = read(P("components", "SearchBox.tsx"));
  const browse = read(P("app", "browse", "page.tsx"));
  const line = "window.history.replaceState(null, '', searchUrl(query, languages));";
  assert.ok(box.includes(line), "書き換えの元の行が SearchBox.tsx にある");
  const bline = "router.push(searchUrl(query, selectedLanguages));";
  assert.ok(browse.includes(bline), "書き換えの元の行が browse/page.tsx にある");
  for (const mutated of [
    box.replace(line, `if (languages.length > 0) ${line}`),
    `${box}\nif (!selectedLanguages.length) {}`,
    `${box}\nif (languages[0]) {}`,
    `${box}\nselectedLanguages.some(Boolean) && go();`,
    browse.replace(bline, `if (selectedLanguages.length) ${bline}`),
  ]) {
    assert.ok(langGuard(mutated).length > 0, "書き換えを見つける");
  }
});

test("AW-10 SearchBox.tsx と browse/page.tsx に、言語の配列の長さや中身で分ける書き方が無い（lang= を書かない分かれ道を作らない）", () => {
  for (const f of [P("components", "SearchBox.tsx"), P("app", "browse", "page.tsx")]) {
    assert.deepEqual(langGuard(stripComments(read(f))), [], rel(f));
  }
});

test("AW-11 語ページへのリンクは wordHref() だけで作る。/word/ を書くのは index-table.ts・data.ts・sitemap.ts だけ。Link は prefetch={false} で同じタブ", () => {
  const writers = srcFiles().filter((f) => stripComments(read(f)).includes("/word/")).map(rel);
  assert.deepEqual(writers.sort(), ["src/app/sitemap.ts", "src/lib/data.ts", "src/lib/index-table.ts"]);
  for (const f of [P("components", "SearchResults.tsx"), P("components", "Quiz.tsx")]) {
    const code = stripComments(read(f));
    assert.match(code, /\bwordHref\(/, `${rel(f)} は wordHref() を呼ぶ`);
    assert.ok(importsOf(f).some((i) => !i.typeOnly && i.spec === "next/link"), `${rel(f)} は next/link を import する`);
    const tags = [...code.matchAll(/<Link\b[\s\S]*?>/g)].map((m) => m[0]);
    assert.ok(tags.length > 0, `${rel(f)} に <Link`);
    for (const tag of tags) {
      assert.match(tag, /prefetch=\{false\}/, `${rel(f)}: ${tag}`);
      assert.ok(!/\btarget=/.test(tag), `${rel(f)}: ${tag}`);
    }
  }
  for (const f of srcFiles()) {
    const code = stripComments(read(f));
    assert.ok(!/<a\b[^>]*\bwordHref\(/.test(code), `${rel(f)} で <a href={wordHref(…)}`);
    assert.ok(!/router\.push\(\s*wordHref\(/.test(code), `${rel(f)} で router.push(wordHref(…))`);
  }
});

test("AW-12 訳の見た目は TranslationCard.tsx の1か所: SearchResults.tsx と WordPageClient.tsx が使い、自分で性の背景や画像を書かない", () => {
  const card = P("components", "TranslationCard.tsx");
  for (const f of [P("components", "SearchResults.tsx"), P("app", "word", "[slug]", "WordPageClient.tsx")]) {
    assert.ok(importsOf(f).some((i) => !i.typeOnly && resolveSpec(f, i.spec) === card), `${rel(f)} は TranslationCard を import する`);
    const code = stripComments(read(f));
    assert.ok(!code.includes("getGenderStyle("), `${rel(f)} に getGenderStyle(`);
    assert.ok(!code.includes("gender-${"), `${rel(f)} に gender-\${`);
  }
  assert.ok(!/\bconst TranslationCard\b/.test(read(P("components", "SearchResults.tsx"))));
});

/** start の位置から、同じ名前の閉じタグ（入れ子を数える）までの JSX。見つからなければ null */
function elementAt(code: string, start: number, tag: string): string | null {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(code); m !== null; m = re.exec(code)) {
    if (m[1] === "/") depth--;
    else if (m[2] !== "/") depth++;
    if (depth === 0) return code.slice(start, m.index + m[0].length);
  }
  return null;
}

/** `{ cond && (` で始まる JSX の塊（閉じかっこまで）。cond は正規表現の文字列。見つからなければ null */
function condBlock(code: string, cond: string): string | null {
  const m = new RegExp(`\\{\\s*${cond}\\s*&&\\s*\\(`).exec(code);
  if (m === null) return null;
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < code.length; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")" && --depth === 0) return code.slice(m.index, i + 1);
  }
  return null;
}

const WORD_CLIENT = P("app", "word", "[slug]", "WordPageClient.tsx");

/** 意味ごとの <section ...> の開きタグから閉じタグまで（senses.map( の中） */
function senseSection(code: string): string | null {
  const at = code.slice(code.indexOf("senses.map(")).search(/<section\b/);
  return at < 0 || !code.includes("senses.map(") ? null : elementAt(code, code.indexOf("senses.map(") + at, "section");
}

test("AW-11b 検索結果のカード: リンクは wordHref(result.slug, result.id, result.rep)（別の意味は #s{id}。10章の 94.）、「別の意味」の印は !result.rep のときだけ（93.）", () => {
  const code = stripComments(read(P("components", "SearchResults.tsx")));
  assert.match(code, /<Link\s+href=\{wordHref\(\s*result\.slug\s*,\s*result\.id\s*,\s*result\.rep\s*\)\}/, "Link の href");
  assert.equal(code.match(/\bwordHref\(/g)?.length, 1, "wordHref() を呼ぶのは1か所");
  const mark = condBlock(code, "!result\\.rep");
  assert.ok(mark !== null, "{!result.rep && ( … )} の塊");
  assert.match(mark, /<span\b[\s\S]*\btr\(\s*'search\.otherSense'/, "塊の中に tr('search.otherSense'");
  assert.equal(code.match(/search\.otherSense/g)?.length, 1, "印を出すのは1か所");
});

test("AW-13 語ページの意味の場所: 意味ごとの <section> が id=\"s{sense.id}\"、消した意味の <span id=\"s{id}\"> は一覧の先頭（anchors.top）と section の中（anchors.into[sense.id]）。JS でスクロールしない", () => {
  const code = stripComments(read(WORD_CLIENT));
  const section = senseSection(code);
  assert.ok(section !== null, "senses.map( の中の <section>…</section>");
  assert.match(section, /^<section\b[^>]*\bid=\{`s\$\{sense\.id\}`\}/, "<section … id={`s${sense.id}`}>");
  assert.match(section, /\(anchors\.into\[sense\.id\]\s*\?\?\s*\[\]\)\.map\(\s*\(id\)\s*=>\s*\(\s*<span\b[^>]*\bid=\{`s\$\{id\}`\}/, "section の中に anchors.into[sense.id] の <span id>");
  const top = code.search(/\banchors\.top\.map\(\s*\(id\)\s*=>\s*\(\s*<span\b[^>]*\bid=\{`s\$\{id\}`\}/);
  assert.ok(top >= 0, "anchors.top.map( の <span id>");
  assert.ok(top < code.indexOf("senses.map("), "anchors.top は意味の一覧より前");
  assert.equal(code.match(/\bid=\{`s\$\{/g)?.length, 3, "id={`s${…}`} は section・top・into の3か所");
  for (const w of ["scrollIntoView", "location.hash", "window.location"]) assert.ok(!code.includes(w), w);
});

test("AW-16 語ページの★: repMark = showRepMark(word) で、★は repMark && sense.id === word.rep のときだけ（10章の 97.）", () => {
  const code = stripComments(read(WORD_CLIENT));
  assert.match(code, /const repMark = showRepMark\(word\);/);
  const section = senseSection(code);
  assert.ok(section !== null, "senses.map( の中の <section>");
  const star = condBlock(section, "repMark\\s*&&\\s*sense\\.id\\s*===\\s*word\\.rep");
  assert.ok(star !== null, "{repMark && sense.id === word.rep && ( … )} の塊");
  assert.ok(star.includes("★"), "塊の中に★");
  assert.equal(code.split("★").length - 1, 1, "★は1か所");
  assert.equal(code.match(/word\.representative/g)?.length, 2, "word.representative は★の塊の中の2か所（title と sr-only）");
  assert.equal(star.match(/word\.representative/g)?.length, 2, "word.representative は★の塊の中");
});

test("AW-14 クイズの画面は選択肢を並べ替えない（Math.random と options の .sort( が無い）", () => {
  const code = stripComments(read(P("components", "Quiz.tsx")));
  assert.ok(!code.includes("Math.random"));
  assert.ok(!/options\??(?:\.\w+\([^)]*\))*\.sort\(/.test(code), "options の .sort(");
  assert.ok(!/\.sort\(\s*\(\)\s*=>/.test(code), "乱数で並べる .sort(() => …)");
});

test("AW-15 SearchBox の initialLanguages の既定と browse/page.tsx が渡す initialLanguages は SEARCH_LANGS（Object.keys(SUPPORTED_LANGUAGES) でない。G7）", () => {
  const box = stripComments(read(P("components", "SearchBox.tsx")));
  const browse = stripComments(read(P("app", "browse", "page.tsx")));
  for (const [name, code] of [["SearchBox.tsx", box], ["browse/page.tsx", browse]] as const) {
    assert.ok(!code.includes("Object.keys(SUPPORTED_LANGUAGES)"), name);
    assert.match(code, /initialLanguages\s*=\s*\{?\s*\[\s*\.\.\.SEARCH_LANGS\s*\]/, name);
  }
});
