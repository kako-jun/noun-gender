// src/lib/search-index.ts（索引の形の定数。docs/data-model.md 8.1）のテスト。
// 列の位置は 8.1 の rows の説明から手で書いた。言語と性の値は schema（data/schema/word.schema.json）と突き合わせる。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COL_EN,
  COL_GENDER,
  COL_ID,
  COL_JA,
  COL_SLUG,
  COL_WORD,
  COL_ZH,
  INDEX_GENDER_LANGS,
  INDEX_LABEL_LANGS,
  INDEX_LANGS,
  INDEX_VERSION,
  NORM_COLS,
  NORM_LENGTH,
  ROW_LENGTH,
} from "../../src/lib/search-index.ts";
import { checkWords } from "../lib/build-index.ts";
import { ROOT, loaded, tr, word } from "./helpers.ts";

type Schema = { $defs: Record<string, { properties: Record<string, { $ref?: string; enum?: string[] }> }> };
const schema = JSON.parse(readFileSync(join(ROOT, "data", "schema", "word.schema.json"), "utf8")) as Schema;
const trProps = schema.$defs.sense.properties.tr as unknown as { properties: Record<string, { $ref: string }> };

test("INDEX_LANGS の順序が schema の tr.properties のキーの順序と同じ（8.1 の langs）", () => {
  assert.deepEqual([...INDEX_LANGS], Object.keys(trProps.properties));
  assert.deepEqual([...INDEX_LANGS], ["fr", "de", "es", "it", "pt", "ru", "ar", "hi", "ja", "zh"]);
});

test("性のある8言語と見出し訳の2言語が INDEX_LANGS をこの順に分けたもの", () => {
  assert.deepEqual([...INDEX_GENDER_LANGS, ...INDEX_LABEL_LANGS], [...INDEX_LANGS]);
  // 性のある言語は schema で trMF か trMFN、見出し訳は trLabel
  for (const l of INDEX_GENDER_LANGS) assert.match(trProps.properties[l].$ref, /^#\/\$defs\/trMFN?$/, l);
  for (const l of INDEX_LABEL_LANGS) assert.equal(trProps.properties[l].$ref, "#/$defs/trLabel", l);
});

test("INDEX_VERSION は 1", () => assert.equal(INDEX_VERSION, 1));

test("列の位置: 0 slug、1 id、2 英語の表記、3+2i 訳語、4+2i 性の符号、19 ja、20 zh、全部で21列", () => {
  assert.equal(COL_SLUG, 0);
  assert.equal(COL_ID, 1);
  assert.equal(COL_EN, 2);
  INDEX_GENDER_LANGS.forEach((l, i) => {
    assert.equal(COL_WORD[l], 3 + 2 * i, `${l} の訳語`);
    assert.equal(COL_GENDER[l], 3 + 2 * i + 1, `${l} の性の符号`);
  });
  assert.equal(COL_JA, 19);
  assert.equal(COL_ZH, 20);
  assert.equal(ROW_LENGTH, 21);
  assert.deepEqual(Object.keys(COL_WORD), [...INDEX_GENDER_LANGS]);
});

test("NORM_COLS は英語の表記と10言語の訳語・見出し訳の列（性の符号の列を含まない）", () => {
  assert.deepEqual([...NORM_COLS], [2, 3, 5, 7, 9, 11, 13, 15, 17, 19, 20]);
  assert.equal(NORM_LENGTH, 11);
  assert.equal(NORM_COLS.length, NORM_LENGTH);
  for (const l of INDEX_GENDER_LANGS) assert.ok(!(NORM_COLS as readonly number[]).includes(COL_GENDER[l]));
});

test("build-index が通す性の値が、各言語の $ref の先（trMF・trMFN）の enum と同じ（MF の n は落ちる）", async (t) => {
  const all = ["m", "f", "n", "mf", "pl", "M", ""];
  for (const lang of INDEX_GENDER_LANGS) {
    const def = trProps.properties[lang].$ref.replace("#/$defs/", "");
    const allowed = schema.$defs[def].properties.gender.enum as string[];
    await t.test(`${lang}（${def}: ${allowed.join("・")}）`, () => {
      for (const g of all) {
        const r = checkWords([loaded(word("bank", { tr: { [lang]: tr("x", g) } }))]);
        assert.equal(r.problems.length === 0, allowed.includes(g), `${lang} の gender ${JSON.stringify(g)}`);
      }
    });
  }
});
