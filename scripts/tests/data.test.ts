// src/lib/data.ts（語ファイルをビルドのときに読む部品。docs/data-model.md 2章・10章の 1.・76.）と src/app/sitemap.ts（78.）のテスト。
// 本物の data/words は数を決め打ちしない（語を足すたびにテストを直さないため）。別の方法で数えた数と比べる。
// { todo } のテストは、実装が仕様と違うところ。実装を直したら todo を外す。

import { describe, it, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { SLUG_PATTERN, headingOf, listSlugs, readWord, repSense, wordsDir } from "../../src/lib/data.ts";
import type { Word } from "../../src/types/word.ts";
import { COL_EN, COL_SLUG } from "../../src/lib/search-index.ts";
import {
  EXAMPLES_DIR,
  EXAMPLE_NAMES,
  REAL_WORDS_DIR,
  ROOT,
  copyExamples,
  putWord,
  realIndex,
  sense,
  tmpDir,
  tr,
  word,
} from "./helpers.ts";

/** data/words/{c}/{slug}.json を listSlugs() と別の方法で数える */
function filesOnDisk(dir: string): string[] {
  const out: string[] = [];
  for (const c of readdirSync(dir)) for (const f of readdirSync(join(dir, c))) out.push(`${c}/${f}`);
  return out;
}

/** 一時ディレクトリに例の8語の words を作る */
function exampleWords(t: TestContext): string {
  const d = join(tmpDir(t, "ng-data-"), "words");
  mkdirSync(d);
  copyExamples(d);
  return d;
}

/** 一時ディレクトリの words に置いた語を書く */
function put(dir: string, rel: string, body: string): string {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
  return p;
}

const VALID = JSON.stringify(JSON.parse(readFileSync(join(EXAMPLES_DIR, "bank.json"), "utf8")));

describe("listSlugs", () => {
  it("DA-01 本物の data/words: 数はファイルの数、ASCII 順で重なりが無く、索引の slug の並びと同じ", (t) => {
    const slugs = listSlugs();
    assert.equal(wordsDir(), join(process.cwd(), "data", "words"));
    assert.deepEqual(listSlugs(REAL_WORDS_DIR), slugs);
    const files = filesOnDisk(REAL_WORDS_DIR);
    assert.equal(slugs.length, files.length);
    assert.equal(new Set(slugs).size, slugs.length, "重なりが無い");
    for (let i = 1; i < slugs.length; i++) assert.ok(slugs[i - 1] < slugs[i], `${slugs[i - 1]} < ${slugs[i]}`);
    const idx = realIndex();
    const indexSlugs = idx.rows.map((r) => r[COL_SLUG]).filter((s, i, a) => i === 0 || a[i - 1] !== s);
    assert.deepEqual(slugs, indexSlugs);
    const all = slugs.indexOf("all");
    if (all >= 0 && slugs.includes("all-nighter")) assert.equal(slugs[all + 1], "all-nighter", "ファイル名（all.json と all-nighter.json）でなく slug で並べる");
    t.diagnostic(`語 ${slugs.length}、最初 ${slugs[0]}、最後 ${slugs[slugs.length - 1]}`);
  });

  it("DA-02 一時ディレクトリ: 例の8語。slug の ASCII 順（ファイル名の順でない）", (t) => {
    const d = exampleWords(t);
    assert.deepEqual(listSlugs(d), EXAMPLE_NAMES);
    for (const en of ["all", "all-nighter", "ice", "ice-cream", "ice cream", "ice2", "half", "half-life"]) putWord(d, word(en));
    const got = listSlugs(d);
    assert.deepEqual(
      got.filter((s) => s.startsWith("all") || s.startsWith("ice") || s.startsWith("half")),
      ["all", "all-nighter", "half", "half-life", "ice", "ice-cream", "ice2", "ice_cream"],
    );
  });

  it("DA-03 .json でないファイル・words の直下のファイル・シンボリックリンクは slug にしない（投げてもよい）", (t) => {
    const d = exampleWords(t);
    put(d, "b/notes.txt", "x");
    put(d, "README.json", VALID);
    symlinkSync(join(d, "b", "bank.json"), join(d, "b", "banana.json"));
    let got: string[];
    try {
      got = listSlugs(d);
    } catch {
      return; // ビルドを止める実装も正しい
    }
    assert.deepEqual(got, EXAMPLE_NAMES);
  });

  it(
    "DA-03 違う場所（x/bank.json）・大文字の名前（b/Bank.json）は slug にしないか、投げる（返す slug は全部 readWord で読め、重ならない）",
    { todo: "F12: listSlugs() が場所と slug の形を確かめず、読めない slug や重なった slug を generateStaticParams() に渡す" },
    (t) => {
      for (const rel of ["x/bank.json", "b/Bank.json", "y/xenon.json"]) {
        const d = exampleWords(t);
        put(d, rel, VALID);
        let got: string[];
        try {
          got = listSlugs(d);
        } catch {
          continue;
        }
        assert.equal(new Set(got).size, got.length, `${rel}: 重ならない`);
        for (const s of got) {
          assert.ok(SLUG_PATTERN.test(s), `${rel}: ${s} は slug の形`);
          assert.notEqual(readWord(s, d), null, `${rel}: ${s} を readWord で読める`);
        }
      }
    },
  );
});

describe("readWord", () => {
  it("DA-04 語ファイルを丸ごと読む（キーの順序も）", (t) => {
    const d = exampleWords(t);
    const w = readWord("turkey", d);
    const want = JSON.parse(readFileSync(join(EXAMPLES_DIR, "turkey.json"), "utf8")) as unknown;
    assert.deepEqual(w, want);
    assert.deepEqual(Object.keys(w as object), ["en", "rep", "next_id", "senses", "draft_senses", "retired"]);
    assert.deepEqual(readWord("bank"), JSON.parse(readFileSync(join(REAL_WORDS_DIR, "b", "bank.json"), "utf8")), "既定は本物の data/words");
  });

  it("DA-05 slug の形が合うがファイルが無ければ null", (t) => {
    const d = exampleWords(t);
    for (const s of ["nope", "con", "constructor", "a", "zz-top", "x_y"]) assert.equal(readWord(s, d), null, s);
  });

  it("DA-05 slug の形が合わなければ、そこにファイルがあっても読まずに null", (t) => {
    const root = tmpDir(t, "ng-data-");
    const d = join(root, "words");
    mkdirSync(d);
    copyExamples(d);
    // 形を確かめずに {slug[0]}/{slug}.json を読む実装なら読めてしまう場所に、本物の語ファイルを置く
    put(root, "secret.json", VALID);
    put(root, "x.json", VALID);
    put(d, "B/Bank.json", VALID);
    put(d, "b/b/bank.json", VALID);
    put(d, "b/bank.json.json", VALID);
    put(d, "b/bank .json", VALID);
    put(d, "i/ice cream.json", VALID);
    put(d, "-/-bank.json", VALID);
    put(d, "b/bank-.json", VALID);
    put(d, "a/a--b.json", VALID);
    put(d, "a/a_-b.json", VALID);
    put(d, "_/__proto__.json", VALID);
    put(d, "t/toString.json", VALID);
    const bad = [
      "",
      "Bank",
      "../x",
      "../secret",
      "../../package",
      "b/bank",
      "bank.json",
      "bank ",
      "ice cream",
      "-bank",
      "bank-",
      "a--b",
      "a_-b",
      "__proto__",
      "toString",
      "ｂａｎｋ",
      "bank\n",
      "bank/",
      "./bank",
    ];
    for (const s of bad) {
      assert.equal(SLUG_PATTERN.test(s), false, JSON.stringify(s));
      assert.equal(readWord(s, d), null, JSON.stringify(s));
    }
    assert.notEqual(readWord("bank", d), null);
  });

  it("DA-06 JSON として読めない語ファイルは null でなく投げる（壊れた語が 404 にならない）", (t) => {
    const d = exampleWords(t);
    put(d, "b/broken.json", "{");
    assert.throws(() => readWord("broken", d));
  });

  it(
    "DA-06 JSON として読めないときの文に語ファイルのパスが入る",
    { todo: "F12: readWord() は JSON.parse の SyntaxError をそのまま投げ、ビルドのエラーにどの語ファイルかが出ない" },
    (t) => {
      const d = exampleWords(t);
      put(d, "b/broken.json", "{");
      assert.throws(() => readWord("broken", d), (e: Error) => e.message.includes(join("b", "broken.json")));
    },
  );

  it("SLUG_PATTERN は docs/data-model.md 2章の正規表現と同じ", () => {
    const md = readFileSync(join(ROOT, "docs", "data-model.md"), "utf8");
    assert.ok(md.includes(SLUG_PATTERN.source), SLUG_PATTERN.source);
  });
});

describe("headingOf・repSense", () => {
  it("DA-07 見出しは代表の意味の form、無ければ en（10章の 1.）", (t) => {
    const d = exampleWords(t);
    const h = (s: string) => headingOf(readWord(s, d) as Word);
    assert.equal(h("america"), "America");
    assert.equal(h("china"), "China");
    assert.equal(h("facade"), "façade");
    assert.equal(h("bank"), "bank");
    assert.equal(h("turkey"), "turkey", "代表の id 1 に form が無い。id 2 の Turkey は使わない");
    const rep2 = word("polish", {
      rep: 2,
      senses: [sense(1, { tr: { fr: tr("cirage", "m") } }), sense(2, { form: "Polish", tr: { fr: tr("polonais", "m") } })],
    }) as unknown as Word;
    assert.equal(headingOf(rep2), "Polish");
    assert.equal(repSense(rep2).id, 2);
    const rep1 = word("polish", {
      rep: 1,
      senses: [sense(1, { tr: { fr: tr("cirage", "m") } }), sense(2, { form: "Polish", tr: { fr: tr("polonais", "m") } })],
    }) as unknown as Word;
    assert.equal(headingOf(rep1), "polish");
  });

  it("DA-07 rep を id に持つ意味が無ければ投げる", () => {
    const w = word("x", { rep: 3 }) as unknown as Word;
    assert.throws(() => repSense(w), /rep 3/);
  });

  it("DA-08 本物のデータの全部の語: en の空白を _ にしたものが slug、見出しは索引の代表の行の英語の表記", (t) => {
    const idx = realIndex();
    const repEn = new Map<string, string>();
    for (const r of idx.rows) if (!repEn.has(r[COL_SLUG])) repEn.set(r[COL_SLUG], r[COL_EN]);
    let form = 0;
    let drafts = 0;
    let examples = 0;
    for (const slug of listSlugs()) {
      const w = readWord(slug) as Word;
      assert.ok(w !== null, slug);
      assert.equal(w.en.replaceAll(" ", "_"), slug);
      assert.equal(headingOf(w), repEn.get(slug), slug);
      if (w.senses.some((s) => s.form !== undefined)) form++;
      if (w.draft_senses.length > 0) drafts++;
      if (w.senses.some((s) => s.example_en !== undefined)) examples++;
    }
    assert.equal(headingOf(readWord("turkey") as Word), "Turkey");
    t.diagnostic(`form のある語 ${form}、draft_senses のある語 ${drafts}、example_en のある語 ${examples}`);
  });
});

// ---- sitemap（10章の 78.） ----
// src/app/sitemap.ts は `import { MetadataRoute } from 'next'`（type でない import）と '@/lib/data' を使うので、Node では直接 import
// できない（F14）。写しの import を `import type` と本物の src/lib/data.ts に書き換えて読む。直接 import できるようになったら
// 写しをやめ、下の todo を外す。

const BASE = "https://noun-gender.llll-ll.com";
type SitemapEntry = { url: string; lastModified?: unknown; changeFrequency?: string; priority?: number };

let sitemapCounter = 0;
async function loadSitemapCopy(t: TestContext): Promise<() => SitemapEntry[]> {
  const d = tmpDir(t, "ng-sitemap-");
  let src = readFileSync(join(ROOT, "src", "app", "sitemap.ts"), "utf8");
  src = src.replace(/import\s+\{\s*MetadataRoute\s*\}\s+from\s+(['"])next\1/, "import type { MetadataRoute } from 'next'");
  src = src.replace(/(from\s+)(['"])(?:@\/lib\/data|\.\.\/lib\/data\.ts)\2/, `$1"${pathToFileURL(join(ROOT, "src", "lib", "data.ts")).href}"`);
  assert.ok(!/from\s+['"]@\//.test(src), "sitemap.ts の '@/' の import を全部書き換えた");
  writeFileSync(join(d, "package.json"), '{"type":"module"}\n');
  writeFileSync(join(d, "sitemap.ts"), src);
  const m = (await import(`${pathToFileURL(join(d, "sitemap.ts")).href}?v=${++sitemapCounter}`)) as { default: () => SitemapEntry[]; dynamic?: string };
  assert.equal(m.dynamic, "force-static", "NEXT_OUTPUT=export のため");
  return m.default;
}

describe("sitemap", () => {
  it("SM-01 項目は今の4ページと全部の語のページ", async (t) => {
    const entries = (await loadSitemapCopy(t))();
    const slugs = listSlugs(REAL_WORDS_DIR);
    assert.equal(entries.length, 4 + slugs.length);
    assert.deepEqual(entries.slice(0, 4).map((e) => e.url), [BASE, `${BASE}/search`, `${BASE}/quiz`, `${BASE}/about`]);
    t.diagnostic(`sitemap の URL ${entries.length}`);
  });

  it("SM-02 語の項目は listSlugs() の順で /word/{slug}。キーは url だけ（lastModified を書かない）。URL は重ならない", async (t) => {
    const entries = (await loadSitemapCopy(t))();
    const words = entries.slice(4);
    assert.deepEqual(words.map((e) => e.url), listSlugs(REAL_WORDS_DIR).map((s) => `${BASE}/word/${s}`));
    for (const e of words) {
      assert.deepEqual(Object.keys(e), ["url"], e.url);
      const slug = e.url.slice(`${BASE}/word/`.length);
      assert.ok(SLUG_PATTERN.test(slug), e.url);
    }
    assert.equal(new Set(entries.map((e) => e.url)).size, entries.length);
  });

  test(
    "SM-03 src/app/sitemap.ts を Node のテストから直接 import できる",
    { todo: "F14: sitemap.ts が `import { MetadataRoute } from 'next'` と '@/lib/data' を使い、型外しの Node で読めない（写しで試している）" },
    async () => {
      const m = (await import(pathToFileURL(join(ROOT, "src", "app", "sitemap.ts")).href)) as { default: () => SitemapEntry[] };
      assert.equal(m.default().length, 4 + listSlugs(REAL_WORDS_DIR).length);
    },
  );
});
