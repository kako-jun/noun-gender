// 画面の文言 public/messages/*.json（11言語）と、src の t('…') のキーのテスト（PR 6。config.test.ts の CF-07 をここに移した）。
// キーは JSON をたどって a.b の形にする（配列はたどらず、値として扱う）。src の t() はコメントを消したソースから拾う。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, stripComments } from "./helpers.ts";

const DIR = join(ROOT, "public", "messages");
const LOCALES = ["ar", "de", "en", "es", "fr", "hi", "it", "ja", "pt", "ru", "zh"];
const SRC = join(ROOT, "src");

/** JSON の葉を a.b の形のキーと値の組にする（配列はたどらない） */
function leaves(o: unknown, pre = ""): [string, unknown][] {
  if (o !== null && typeof o === "object" && !Array.isArray(o)) {
    return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, pre ? `${pre}.${k}` : k));
  }
  return [[pre, o]];
}

const messages = (l: string) => new Map(leaves(JSON.parse(readFileSync(join(DIR, `${l}.json`), "utf8"))));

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

const rel = (p: string) => relative(ROOT, p).replaceAll("\\", "/");

/** 文字列で書いた fn('…')・fn("…")・fn(`…`) の最初の引数を拾う */
function callKeys(code: string, fn: string): string[] {
  const re = new RegExp(`\\b${fn}\\(\\s*(['"\`])((?:(?!\\1).)*)\\1`, "g");
  return [...code.matchAll(re)].map((m) => m[2]);
}

test("MS-01 public/messages は11言語の .json だけで、どれもキーの集まりが en.json と同じ", () => {
  const files = readdirSync(DIR).sort();
  assert.deepEqual(files, LOCALES.map((l) => `${l}.json`));
  const en = [...messages("en").keys()].sort();
  for (const l of LOCALES) assert.deepEqual([...messages(l).keys()].sort(), en, l);
});

test("MS-02 全部の値が空でない文字列で、{name} の差し込みの名前の集まりがキーごとに11言語で同じ", (t) => {
  const names = (v: string) => [...new Set([...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
  const en = messages("en");
  const withVars: string[] = [];
  for (const l of LOCALES) {
    for (const [k, v] of messages(l)) {
      assert.ok(typeof v === "string" && v.trim() !== "", `${l} ${k}: ${JSON.stringify(v)}`);
      const want = names(en.get(k) as string);
      assert.deepEqual(names(v), want, `${l} ${k} の差し込み`);
      if (l === "en" && want.length > 0) withVars.push(`${k}(${want.join(",")})`);
    }
  }
  t.diagnostic(`差し込みのあるキー: ${withVars.join(" ")}`);
});

test("MS-03 src の文字列で書いた t('…') のキーが全部 en.json にある（${ を含む t(`…`) は置かない）", (t) => {
  const en = messages("en");
  let n = 0;
  for (const f of srcFiles()) {
    for (const key of callKeys(stripComments(readFileSync(f, "utf8")), "t")) {
      n++;
      assert.ok(!key.includes("${"), `${rel(f)} の t(\`${key}\`) は差し込みのあるキー`);
      assert.ok(en.has(key), `${rel(f)} の t('${key}') が en.json に無い`);
    }
  }
  // 拾えていないことを見落とさないための下限（静的な HTML に出る文言は tr() に移したので、t() は 40 ほど）
  assert.ok(n > 30, `拾った t() の数 ${n}`);
  t.diagnostic(`t() ${n}`);
});

test("MS-03b（設計に足した）src の文字列で書いた tr('…')（文言を読む前は英語にする t の包み。語ページ・TranslationCard・ヘッダーのボタン・クイズ・about など）のキーも en.json にある", () => {
  const en = messages("en");
  let n = 0;
  for (const f of srcFiles()) {
    for (const key of callKeys(stripComments(readFileSync(f, "utf8")), "tr")) {
      n++;
      assert.ok(en.has(key), `${rel(f)} の tr('${key}') が en.json に無い`);
    }
  }
  assert.ok(n > 0, "tr() を拾った");
});

test("MS-04 PR 6 の10個のキーが11言語にあり、値がキーの文字列そのものでない。ja・zh・ar・hi・ru の値は英語のままでない", () => {
  const keys = [
    "common.back",
    "word.translations",
    "word.example",
    "word.representative",
    "word.senseCandidates",
    "word.unsorted",
    "word.legacyNote",
    "search.otherSense",
    "gender.common",
    "gender.pluralOnly",
  ];
  for (const l of LOCALES) {
    const m = messages(l);
    for (const k of keys) {
      const v = m.get(k);
      assert.ok(typeof v === "string", `${l} ${k} が無い`);
      assert.notEqual(v, k, `${l} ${k} の値がキーそのもの`);
      if (["ja", "zh", "ar", "hi", "ru"].includes(l)) assert.match(v, /[^\x00-\x7f]/, `${l} ${k} が英語のまま: ${v}`);
    }
  }
});

test("MS-05 src で useTranslations() の t を別の名前で受けていない（別の名前の呼び出しは MS-03 で拾えない）", () => {
  for (const f of srcFiles()) {
    const code = stripComments(readFileSync(f, "utf8"));
    for (const m of code.matchAll(/\{([^{}]*)\}\s*=\s*useTranslations\(/g)) {
      assert.ok(!/(^|[\s,])t\s*:/.test(m[1]), `${rel(f)}: { ${m[1].trim()} } = useTranslations()`);
    }
  }
});
