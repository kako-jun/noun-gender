// scripts/check-built-html.ts（next build の HTML を調べるスクリプト。レビュー 1 の S1）の部品のテスト。
// 本物のビルドは要らない（小さな HTML の文字列で確かめる）。本物の HTML には CI の next build のあとで動かす。

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { messageKeys, rawKeyHits, wordPageProblems } from "../check-built-html.ts";
import { ROOT } from "./helpers.ts";

const KEYS = new Set(["common.back", "common.changeLanguage", "word.representative"]);

test("CH-01 messageKeys は JSON の葉を a.b の形にする", () => {
  assert.deepEqual(messageKeys({ common: { back: "Back", x: { y: "Y" } }, top: "T" }), ["common.back", "common.x.y", "top"]);
});

test("CH-02 rawKeyHits: キーそのものの見える文字と属性の値を見つけ、英語の文やキーを含む長い文字は見逃す", () => {
  assert.deepEqual(rawKeyHits('<button><span> common.back </span></button>', KEYS), ["文字 common.back"]);
  assert.deepEqual(rawKeyHits('<button title="common.changeLanguage" class="a">x</button>', KEYS), ['属性 title="common.changeLanguage"']);
  assert.deepEqual(rawKeyHits("<span aria-label='word.representative'></span>", KEYS), ["属性 aria-label=\"word.representative\""]);
  assert.deepEqual(rawKeyHits('<span title="Change language">Back</span><p>see common.back here</p>', KEYS), []);
  assert.deepEqual(rawKeyHits('<script>self.__next_f.push([1,"\\"common.back\\""])</script>', KEYS), [], "RSC のデータの中の文字列は数えない");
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
