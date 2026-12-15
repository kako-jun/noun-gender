// src/lib/data.ts（語ファイルをビルドのときに読む部品。docs/data-model.md 2章・10章の 1.・76.・87.・90.）と src/app/sitemap.ts（78.・88.）のテスト。
// 本物の data/words は数を決め打ちしない（語を足すたびにテストを直さないため）。別の方法で数えた数と比べる。
// { todo } のテストは、実装が仕様と違うところ。実装を直したら todo を外す。

import { describe, it, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { META_LANGS, SITE_URL, SLUG_PATTERN, headingOf, listSlugs, readWord, repSense, slugOf, wordMetadata, wordsDir } from "../../src/lib/data.ts";
import type { Word } from "../../src/types/word.ts";
import { COL_EN, COL_SLUG } from "../../src/lib/search-index.ts";
import { hasLegacy, orderedSenses, retiredAnchors, senseTranslations, showRepMark } from "../../src/lib/word-view.ts";
import { CARD_LANGS, rowTranslations } from "../../src/lib/index-table.ts";
import type { IndexRow } from "../../src/lib/search-index.ts";
import {
  EXAMPLES_DIR,
  EXAMPLE_NAMES,
  REAL_WORDS_DIR,
  ROOT,
  copyExamples,
  putWord,
  realIndex,
  realWordsLoaded,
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

  it("DA-03 .json でないファイル・words の直下のファイル・シンボリックリンク・ディレクトリは投げる（文にその物のパス。10章の 87.）", (t) => {
    const cases: [string, (d: string) => void][] = [
      ["b/notes.txt", (d) => put(d, "b/notes.txt", "x")],
      ["README.json", (d) => put(d, "README.json", VALID)],
      ["b/banana.json", (d) => symlinkSync(join(d, "b", "bank.json"), join(d, "b", "banana.json"))],
      ["b/bark.json", (d) => mkdirSync(join(d, "b", "bark.json"))],
      ["z", (d) => symlinkSync(join(d, "b"), join(d, "z"))],
    ];
    for (const [rel, make] of cases) {
      const d = exampleWords(t);
      make(d);
      assert.throws(() => listSlugs(d), (e: Error) => e.message.includes(join(d, rel)), rel);
    }
  });

  it("DA-03 違う場所（x/bank.json）・大文字の名前（b/Bark.json）・slug の形でない名前は投げる（重なった slug や読めない slug を返さない）", (t) => {
    for (const rel of ["x/bank.json", "b/Bark.json", "y/xenon.json", "b/bank-.json", "i/ice cream.json", "b/.json"]) {
      const d = exampleWords(t);
      put(d, rel, VALID);
      assert.throws(() => listSlugs(d), (e: Error) => e.message.includes(join(d, rel)), rel);
    }
  });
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
    (t) => {
      const d = exampleWords(t);
      put(d, "b/broken.json", "{");
      assert.throws(() => readWord("broken", d), (e: Error) => e.message.includes(join("b", "broken.json")));
    },
  );

  it("DA-06 ファイルが無い（ENOENT）でない読み込みのエラーは null でなく投げる（b/bank.json がディレクトリ: EISDIR）", (t) => {
    const d = join(tmpDir(t, "ng-data-"), "words");
    mkdirSync(join(d, "b", "bank.json"), { recursive: true });
    assert.throws(() => readWord("bank", d), (e: NodeJS.ErrnoException) => e.code === "EISDIR");
  });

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

describe("wordMetadata（語ページの metadata。10章の 90.）", () => {
  it("DA-09 og:url は slug で作る（見出しの表記でない）: america → /word/america、ice cream → /word/ice_cream", (t) => {
    const d = exampleWords(t);
    const america = readWord("america", d) as Word;
    const m = wordMetadata(america);
    assert.equal(m.openGraph.url, `${SITE_URL}/word/america`, "/word/America は dynamicParams = false で 404");
    assert.equal(m.title, "America - Noun Gender");
    assert.equal(m.openGraph.title, m.title);
    assert.equal(m.openGraph.description, m.description);
    assert.equal(
      m.description,
      "America: A landmass comprising North and South continents. Gender info in AR, FR, DE, HI, IT, PT, RU, ES.",
    );
    assert.deepEqual(m.keywords, [
      "America",
      "noun gender",
      "أمريكا",
      "Amérique",
      "Amerika",
      "अमेरिका",
      "America",
      "América",
      "Америка",
      "América",
      "ar gender",
      "fr gender",
      "de gender",
      "hi gender",
      "it gender",
      "pt gender",
      "ru gender",
      "es gender",
    ]);
    const ice = word("ice cream", { senses: [sense(1, { tr: { fr: tr("glace", "f") } })] }) as unknown as Word;
    assert.equal(slugOf(ice), "ice_cream");
    assert.equal(wordMetadata(ice).openGraph.url, `${SITE_URL}/word/ice_cream`);
    assert.equal(wordMetadata(ice).title, "ice cream - Noun Gender");
  });

  it("DA-09 見出しは代表の意味の form（turkey は代表 id 1 に form が無いので turkey）、URL は slug", (t) => {
    const d = exampleWords(t);
    const m = wordMetadata(readWord("turkey", d) as Word);
    assert.equal(m.title, "turkey - Noun Gender");
    assert.equal(m.openGraph.url, `${SITE_URL}/word/turkey`);
    const rep2 = word("polish", {
      rep: 2,
      senses: [sense(1, { tr: { fr: tr("cirage", "m") } }), sense(2, { form: "Polish", tr: { fr: tr("polonais", "m") } })],
    }) as unknown as Word;
    assert.equal(wordMetadata(rep2).title, "Polish - Noun Gender");
    assert.equal(wordMetadata(rep2).openGraph.url, `${SITE_URL}/word/polish`);
    assert.deepEqual(wordMetadata(rep2).keywords, ["Polish", "noun gender", "polonais", "fr gender"], "代表の意味の訳だけ");
  });

  it("DA-09 訳は代表の意味の訳を全部 META_LANGS の順に（mf・性の無い複数形も。10章の 98.）", () => {
    const w = word("x", {
      senses: [
        sense(1, {
          tr: {
            es: tr("equis", "f"),
            fr: tr("ixe", "mf"),
            de: { word: "Iksen", plural_only: true, status: "legacy" },
            ru: tr("икс", "m"),
            ar: tr("إكس", "m"),
          },
        }),
      ],
    }) as unknown as Word;
    const m = wordMetadata(w);
    assert.deepEqual(m.keywords, [
      "x", "noun gender", "إكس", "ixe", "Iksen", "икс", "equis", "ar gender", "fr gender", "de gender", "ru gender", "es gender",
    ]);
    assert.ok(m.description.endsWith("Gender info in AR, FR, DE, RU, ES."), m.description);
  });

  it("DA-09 例の people: de の Leute（性の無い複数形）が keywords の de の位置（fr peuple のあと、hi लोग の前）に入る", (t) => {
    const kw = wordMetadata(readWord("people", exampleWords(t)) as Word).keywords;
    const i = kw.indexOf("Leute");
    assert.ok(i > 0, JSON.stringify(kw));
    assert.equal(kw[i - 1], "peuple");
    assert.equal(kw[i + 1], "लोग");
    assert.ok(kw.includes("de gender"));
  });

  it("DA-09 本物のデータの全部の語: og:url は sitemap の語の URL と同じ（全部が listSlugs() の slug）", () => {
    const slugs = listSlugs();
    for (const slug of slugs) {
      assert.equal(wordMetadata(readWord(slug) as Word).openGraph.url, `${SITE_URL}/word/${slug}`, slug);
    }
  });

  it("META_LANGS は一覧のカードの言語の順 CARD_LANGS と同じ", async () => {
    const { CARD_LANGS } = await import("../../src/lib/index-table.ts");
    assert.deepEqual([...META_LANGS], [...CARD_LANGS]);
  });
});

// ---- 語ページの部品（word-view.ts）を本物の全部の語で（PR 6。数は決め打ちしない。G13） ----

type RawWord = {
  en: string;
  rep: number;
  senses: { id: number; tr: Record<string, { word?: string; plural_only?: boolean; status?: string }> }[];
  draft_senses: string[];
  retired: { id: number; merged_into?: number }[];
};

/** 本物の索引の slug ごとの代表の行（slug の最初の行） */
function realRepRows(): Map<string, IndexRow> {
  const m = new Map<string, IndexRow>();
  for (const r of realIndex().rows) if (!m.has(r[COL_SLUG])) m.set(r[COL_SLUG], r);
  return m;
}

describe("word-view.ts（本物のデータ）", () => {
  it("DA-10 全部の語で投げず、意味の順・訳・retired の場所・★・注記の数が別に数えた数と合う", (t) => {
    const reps = realRepRows();
    const words = realWordsLoaded();
    let multi = 0;
    let legacy = 0;
    let draft = 0;
    let marks = 0;
    let legacyWords = 0;
    let anchorWords = 0;
    for (const lw of words) {
      const raw = lw.data as RawWord;
      const x = lw.data as Word;
      const slug = raw.en.replaceAll(" ", "_");
      const os = orderedSenses(x);
      assert.equal(os[0].id, raw.rep, slug);
      assert.equal(os.length, raw.senses.length, slug);
      const row = reps.get(slug);
      assert.ok(row !== undefined, `${slug} の代表の行`);
      assert.deepEqual(senseTranslations(repSense(x)), rowTranslations(row, CARD_LANGS), slug);
      // 消した意味の場所: 今のデータに消した意味が無くても、あとで retired に記録しても通る形で（N4。数は決め打ちしない）
      const anchors = retiredAnchors(x);
      const live = new Set(raw.senses.map((y) => y.id));
      const placed = [...anchors.top, ...Object.values(anchors.into).flat()];
      assert.equal(new Set(placed).size, placed.length, `${slug}: 消した意味の id が2回出る`);
      assert.deepEqual(
        [...placed].sort((a, b) => a - b),
        [...new Set(raw.retired.map((r) => r.id).filter((id) => !live.has(id)))].sort((a, b) => a - b),
        `${slug}: 場所を作る id = retired のうち今の意味に無い id`,
      );
      assert.deepEqual(anchors.top, [...anchors.top].sort((a, b) => a - b), `${slug}: top は id の順`);
      for (const id of anchors.top) {
        const m = raw.retired.find((r) => r.id === id)?.merged_into;
        assert.ok(m === undefined || !live.has(m), `${slug}: s${id} はまとめ先 ${m} があるのに一覧の先頭`);
      }
      for (const [k, ids] of Object.entries(anchors.into)) {
        assert.ok(live.has(Number(k)), `${slug}: into のキー ${k} は今の意味の id`);
        assert.deepEqual(ids, [...ids].sort((a, b) => a - b), `${slug}: into[${k}] は id の順`);
        for (const id of ids) assert.equal(raw.retired.find((r) => r.id === id)?.merged_into, Number(k), `${slug}: s${id} のまとめ先`);
      }
      if (placed.length > 0) anchorWords++;
      if (showRepMark(x)) marks++;
      if (hasLegacy(x)) legacyWords++;
      // 別の数え方
      if (new Set(raw.senses.map((y) => y.id)).size >= 2) multi++;
      if (/"status":"legacy"/.test(JSON.stringify(raw.senses))) legacy++;
      if (raw.draft_senses.length > 0) draft++;
    }
    assert.equal(marks, multi, "★の出る語 = 意味が2つ以上の語");
    assert.equal(legacyWords, legacy, "注記の出る語 = legacy の訳がある語");
    t.diagnostic(`語 ${words.length}、意味が2つ以上 ${multi}、legacy がある語 ${legacy}、draft_senses がある語 ${draft}、消した意味の場所がある語 ${anchorWords}`);
  });

  it("DA-11 全部の語の wordMetadata: keywords の数は 2 + 2 × 代表の意味の8言語の訳の数。代表の意味の複数形だけの訳語も keywords にある", (t) => {
    let plWords = 0;
    for (const lw of realWordsLoaded()) {
      const raw = lw.data as RawWord;
      const rs = raw.senses.find((y) => y.id === raw.rep);
      assert.ok(rs !== undefined, raw.en);
      const langs = CARD_LANGS.filter((l) => typeof rs.tr[l]?.word === "string" && rs.tr[l]?.word !== "");
      const kw = wordMetadata(lw.data as Word).keywords;
      assert.equal(kw.length, 2 + 2 * langs.length, raw.en);
      const pls = langs.filter((l) => rs.tr[l]?.plural_only === true);
      if (pls.length > 0) plWords++;
      for (const l of pls) assert.ok(kw.includes(rs.tr[l]?.word as string), `${raw.en} ${l} ${rs.tr[l]?.word}`);
    }
    t.diagnostic(`代表の意味に複数形だけの訳がある語 ${plWords}`);
  });
});

// ---- sitemap（10章の 78.・88.） ----
// src/app/sitemap.ts は `import type { MetadataRoute } from 'next'` と相対パスの ../lib/data.ts だけを使うので、Node が型を外して
// 本物のファイルを直接 import する（F14）。

const BASE = "https://noun-gender.llll-ll.com";
type SitemapEntry = { url: string; lastModified?: unknown; changeFrequency?: string; priority?: number };
type SitemapModule = { default: () => SitemapEntry[]; dynamic?: string };

async function loadSitemap(): Promise<() => SitemapEntry[]> {
  const m = (await import(pathToFileURL(join(ROOT, "src", "app", "sitemap.ts")).href)) as SitemapModule;
  return m.default;
}

describe("sitemap", () => {
  it("SM-01 項目は今の4ページと全部の語のページ", async (t) => {
    const entries = (await loadSitemap())();
    const slugs = listSlugs(REAL_WORDS_DIR);
    assert.equal(entries.length, 4 + slugs.length);
    assert.deepEqual(entries.slice(0, 4).map((e) => e.url), [BASE, `${BASE}/search`, `${BASE}/quiz`, `${BASE}/about`]);
    t.diagnostic(`sitemap の URL ${entries.length}`);
  });

  it("SM-02 語の項目は listSlugs() の順で /word/{slug}。キーは url だけ（lastModified を書かない）。URL は重ならない", async () => {
    const entries = (await loadSitemap())();
    const words = entries.slice(4);
    assert.deepEqual(words.map((e) => e.url), listSlugs(REAL_WORDS_DIR).map((s) => `${BASE}/word/${s}`));
    for (const e of words) {
      assert.deepEqual(Object.keys(e), ["url"], e.url);
      const slug = e.url.slice(`${BASE}/word/`.length);
      assert.ok(SLUG_PATTERN.test(slug), e.url);
    }
    assert.equal(new Set(entries.map((e) => e.url)).size, entries.length);
  });

  test("SM-03 src/app/sitemap.ts を Node のテストから直接 import でき、ビルドで1回だけ作る（dynamic = 'force-static'）", async () => {
    const m = (await import(pathToFileURL(join(ROOT, "src", "app", "sitemap.ts")).href)) as SitemapModule;
    assert.equal(m.dynamic, "force-static", "NEXT_OUTPUT=export のため");
    assert.equal(m.default().length, 4 + listSlugs(REAL_WORDS_DIR).length);
  });
});
