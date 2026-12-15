// scripts/check-built-html.ts（next build の HTML を調べるスクリプト。レビュー 1 の S1）の部品のテスト。
// 本物のビルドは要らない（小さな HTML の文字列で確かめる）。本物の HTML には CI の next build のあとで動かす。

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { messageKeys, rawKeyHits, wordPageProblems } from "../check-built-html.ts";
import { orderedSenses, retiredAnchors, senseForm, senseHeading, showRepMark, slugOf } from "../../src/lib/word-view.ts";
import type { Word } from "../../src/types/word.ts";
import { ROOT, exampleWord, fixtureSenseWords, runNode, tmpDir } from "./helpers.ts";

const KEYS = new Set(["common.back", "common.changeLanguage", "word.representative"]);

test("CH-01 messageKeys は JSON の葉を a.b の形にする", () => {
  assert.deepEqual(messageKeys({ common: { back: "Back", x: { y: "Y" } }, top: "T" }), ["common.back", "common.x.y", "top"]);
});

test("CH-02 rawKeyHits: キーそのものの見える文字（前後の空白は除く）と属性の値を見つけ、英語の文・キーを含む長い文字・<script>・<style> の中身は数えない（<script> のタグ自身の属性は見る）", () => {
  assert.deepEqual(rawKeyHits('<button><span> common.back </span></button>', KEYS), ["文字 common.back"]);
  assert.deepEqual(rawKeyHits('<button title="common.changeLanguage" class="a">x</button>', KEYS), ['属性 title="common.changeLanguage"']);
  assert.deepEqual(rawKeyHits("<span aria-label='word.representative'></span>", KEYS), ["属性 aria-label=\"word.representative\""]);
  assert.deepEqual(rawKeyHits('<span title="Change language">Back</span><p>see common.back here</p>', KEYS), []);
  assert.deepEqual(rawKeyHits('<script>self.__next_f.push([1,"\\"common.back\\""])</script>', KEYS), [], "RSC のデータの中の文字列は数えない");
  assert.deepEqual(rawKeyHits("<script>common.back</script>", KEYS), [], "<script> の中身はキーそのものでも数えない");
  assert.deepEqual(rawKeyHits('<style media="all">common.back</style>', KEYS), [], "<style> の中身はキーそのものでも数えない");
  assert.deepEqual(rawKeyHits('<script src="common.back"></script>', KEYS), ['属性 src="common.back"'], "<script> のタグ自身の属性は見る");
  assert.deepEqual(rawKeyHits("<script></script><p> common.back </p><style></style>", KEYS), ["文字 common.back"], "<script>・<style> の外の文字は見る");
  assert.deepEqual(rawKeyHits('<div title="common.back"></div>', KEYS), ['属性 title="common.back"']);
});

const page = (body: string) => `<main>${body}</main>`;
const TWO = { rep: 2, senses: [{ id: 2 }, { id: 1 }], retired: [{ id: 3 }, { id: 4 }] };

test("CH-03 wordPageProblems: 意味の <section id> と消した意味の <span id> と★が語ファイルと合えば問題なし", () => {
  const ok = page('<span id="s3"></span><section id="s2" class="x"><span id="s4"></span>2.<span>★</span></section><section id="s1">1.</section>');
  assert.deepEqual(wordPageProblems(ok, TWO), []);
  assert.deepEqual(wordPageProblems(page('<section id="s1"></section>'), { rep: 1, senses: [{ id: 1 }], retired: [] }), []);
});

test("CH-04 wordPageProblems: section の id が無い・★が全部の意味に出る・★が代表に無い・消した意味の場所が無い・意味1つで★を見つける", () => {
  const p = (html: string, w = TWO) => wordPageProblems(page(html), w);
  assert.equal(p('<span id="s3"></span><section class="x"><span id="s4"></span>★</section><section id="s1"></section>').length, 2, "section の id が無い（★も代表の section に無い）");
  assert.equal(p('<span id="s3"></span><section id="s2"><span id="s4"></span>★</section><section id="s1">★</section>').length, 1, "★が2つ");
  assert.equal(p('<span id="s3"></span><section id="s2"><span id="s4"></span></section><section id="s1">★</section>').length, 1, "★が代表でない意味に");
  assert.equal(p('<section id="s2"><span id="s4"></span>★</section><section id="s1"></section>').length, 1, "s3 の場所が無い");
  assert.equal(p('<section id="s1">★</section>', { rep: 1, senses: [{ id: 1 }], retired: [] }).length, 1, "意味が1つの語に★");
});

test("CH-05 ディレクトリが無いときは終了コード 2", () => {
  const r = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", join(ROOT, "scripts", "check-built-html.ts"), "--app", "no/such/dir"], {
    encoding: "utf8",
  });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /が無い/);
});

// ---- 例の語（turkey・china・artist）と fixtureSenseWords()（seal・model・date）で作った語ページの HTML（レビュー 2 の N4） ----
// 本物のデータの語は全部意味が1つなので、★と消した意味の場所の検査は CI の本物のビルドでは動かない（10章の 106.）。
// ここでは WordPageClient.tsx と同じ部品（word-view.ts）と同じ形（意味の <section id="s{id}">、まとめ先の section の先頭と一覧の先頭の
// 空の <span id="s{id}">、代表の意味の番号の横の★）で、静的な HTML の語ページを手で組み立て、check-built-html の語ページの検査に通す。

const SENSE_WORDS: Word[] = [
  ...["turkey", "china", "artist"].map((n) => exampleWord(n) as unknown as Word),
  ...fixtureSenseWords().map((w) => w as unknown as Word),
];
const sw = (en: string) => {
  const found = SENSE_WORDS.find((w) => w.en === en);
  if (found === undefined) throw new Error(`テストの語 ${en} が無い`);
  return found;
};

/** 壊し方: section の id を消す意味・★を置く意味（null で置かない）・置かない消した意味の span */
type Fault = { noSectionId?: number; starOn?: number | null; dropSpan?: number };

/** 静的な HTML の語ページ（Next の出力に似せた形。<script> の RSC のデータも入れる） */
function renderWordPage(word: Word, fault: Fault = {}): string {
  const anchors = retiredAnchors(word);
  const star = fault.starOn !== undefined ? fault.starOn : showRepMark(word) ? word.rep : null;
  const span = (id: number) => (id === fault.dropSpan ? "" : `<span id="s${id}"></span>`);
  const sections = orderedSenses(word).map((sense, index) => {
    const { heading, gloss } = senseHeading(sense, "en");
    const form = senseForm(word, sense);
    const id = sense.id === fault.noSectionId ? "" : ` id="s${sense.id}"`;
    return (
      `<section${id} class="scroll-mt-4">${(anchors.into[sense.id] ?? []).map(span).join("")}` +
      `<div class="mb-4"><div class="flex items-baseline gap-2"><span class="font-semibold">${index + 1}.</span>` +
      (form ? `<span class="font-semibold">${form}</span>` : "") +
      (sense.id === star
        ? `<span class="text-sm text-solarized-yellow"><span aria-hidden="true" title="Main sense">★</span><span class="sr-only">Main sense</span></span>`
        : "") +
      `</div><h3 class="text-xl font-semibold">${heading}</h3>${gloss ? `<p>${gloss}</p>` : ""}</div>` +
      `<div class="space-y-3"><h4 class="sr-only">Translations</h4></div></section>`
    );
  });
  const rsc = JSON.stringify(JSON.stringify(word)).replaceAll("<", "\\u003c");
  return (
    `<!DOCTYPE html><html lang="en"><head><title>${word.en}</title><style>.x{color:red}</style></head><body>` +
    `<main><a href="/search">Back</a><h1>${word.en}</h1>${anchors.top.map(span).join("")}` +
    `<div class="space-y-10">${sections.join("")}</div></main>` +
    `<script>self.__next_f.push([1,${rsc}])</script></body></html>`
  );
}

test("CH-06 例の語と fixtureSenseWords() の語ページの HTML（WordPageClient と同じ形）は、語ページの検査で問題なし", (t) => {
  const multi: string[] = [];
  for (const word of SENSE_WORDS) {
    assert.deepEqual(wordPageProblems(renderWordPage(word), word), [], word.en);
    if (showRepMark(word)) multi.push(word.en);
  }
  // 意味が2つ以上の語・消した意味が一覧の先頭（turkey・date）とまとめ先（china・date）にある語・意味が1つの語（artist）が入っている
  assert.deepEqual(multi, ["turkey", "china", "seal", "model", "date"]);
  assert.deepEqual(retiredAnchors(sw("turkey")), { top: [3], into: {} });
  assert.deepEqual(retiredAnchors(sw("china")), { top: [], into: { 2: [3] } });
  assert.deepEqual(retiredAnchors(sw("date")), { top: [5], into: { 2: [3, 6] } });
  assert.equal(showRepMark(sw("artist")), false);
  t.diagnostic(`意味が2つ以上の語 ${multi.join(" ")}`);
});

test("CH-07 例の語の語ページの HTML を1か所ずつ壊すと、語ページの検査がその問題を出す", () => {
  const p = (en: string, fault: Fault) => wordPageProblems(renderWordPage(sw(en), fault), sw(en));
  // 意味の section の id が無い（代表でない意味なら、その1件だけ。代表なら★の場所も分からないので2件）
  assert.deepEqual(p("turkey", { noSectionId: 2 }), ['<section id="s…"> が [1]（意味の id は [1,2]）']);
  assert.deepEqual(p("china", { noSectionId: 1 }), [
    '<section id="s…"> が [2]（意味の id は [1,2]）',
    "★が代表の意味 s1 の <section> の中に無い",
  ]);
  assert.deepEqual(p("date", { noSectionId: 4 }), ['<section id="s…"> が [1,2]（意味の id は [1,2,4]）']);
  assert.deepEqual(p("artist", { noSectionId: 1 }), ['<section id="s…"> が []（意味の id は [1]）']);
  // ★が代表でない意味にある
  assert.deepEqual(p("turkey", { starOn: 2 }), ["★が代表の意味 s1 の <section> の中に無い"]);
  assert.deepEqual(p("china", { starOn: 2 }), ["★が代表の意味 s1 の <section> の中に無い"]);
  assert.deepEqual(p("date", { starOn: 1 }), ["★が代表の意味 s2 の <section> の中に無い"]);
  // ★が無い（意味が2つ以上の語）・意味が1つの語に★がある
  assert.deepEqual(p("turkey", { starOn: null }), ["★が 0 個（1 個のはず）", "★が代表の意味 s1 の <section> の中に無い"]);
  assert.deepEqual(p("artist", { starOn: 1 }), ["★が 1 個（0 個のはず）"]);
  // 消した意味の span が無い（一覧の先頭に置く id・まとめ先の section に置く id）
  assert.deepEqual(p("turkey", { dropSpan: 3 }), ['消した意味の <span id="s…"> が []（[3] のはず）']);
  assert.deepEqual(p("china", { dropSpan: 3 }), ['消した意味の <span id="s…"> が []（[3] のはず）']);
  assert.deepEqual(p("date", { dropSpan: 6 }), ['消した意味の <span id="s…"> が [3,5]（[3,5,6] のはず）']);
  assert.deepEqual(p("date", { dropSpan: 5 }), ['消した意味の <span id="s…"> が [3,6]（[3,5,6] のはず）']);
});

test("CH-08 check-built-html.ts を、例の語の語ページと語ファイルのディレクトリに動かす（意味が2つ以上の語を数え、壊した語ページで終了コード 1）", async (t) => {
  const dir = tmpDir(t, "ng-check-html-");
  const write = (broken?: { en: string; fault: Fault }) => {
    const app = join(dir, broken ? "app-broken" : "app");
    mkdirSync(join(app, "word"), { recursive: true });
    mkdirSync(join(dir, "words", "x"), { recursive: true });
    for (const word of SENSE_WORDS) {
      writeFileSync(join(dir, "words", "x", `${slugOf(word)}.json`), JSON.stringify(word));
      const fault = broken?.en === word.en ? broken.fault : {};
      writeFileSync(join(app, "word", `${slugOf(word)}.html`), renderWordPage(word, fault));
    }
    return app;
  };
  const script = join(ROOT, "scripts", "check-built-html.ts");
  const ok = await runNode(script, ["--app", write(), "--words", join(dir, "words")]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.match(ok.stdout, /HTML 6 個、語ページ 6 個（意味が2つ以上 5）、文言のキー \d+ 個、問題 0 件/);
  const bad = await runNode(script, ["--app", write({ en: "china", fault: { starOn: 2, dropSpan: 3 } }), "--words", join(dir, "words")]);
  assert.equal(bad.code, 1, bad.stdout);
  assert.match(bad.stderr, /word\/china\.html: 消した意味の <span id="s…"> が \[\]（\[3\] のはず）/);
  assert.match(bad.stderr, /word\/china\.html: ★が代表の意味 s1 の <section> の中に無い/);
  assert.match(bad.stdout, /問題 2 件/);
  t.diagnostic(ok.stdout.trim());
});
