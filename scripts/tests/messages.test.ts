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

/** src の全部のファイルの、文字列で書いた t('…')・tr('…') のキー（ファイルごと） */
function literalKeys(fn: "t" | "tr"): { file: string; key: string }[] {
  return srcFiles().flatMap((f) => callKeys(stripComments(readFileSync(f, "utf8")), fn).map((key) => ({ file: rel(f), key })));
}

/** キーが11言語の全部にあることを確かめる（MS-01 で集まりが同じことも確かめるが、ここでも言語ごとに見る） */
function assertInAllLocales(uses: { file: string; key: string }[], fn: string) {
  const all = LOCALES.map((l) => [l, messages(l)] as const);
  for (const { file, key } of uses) {
    assert.ok(!key.includes("${"), `${file} の ${fn}(\`${key}\`) は差し込みのあるキー`);
    for (const [l, m] of all) assert.ok(m.has(key), `${file} の ${fn}('${key}') が ${l}.json に無い`);
  }
}

// 拾えていないことを見落とさないための下限。静的な HTML に出る文言を t() から tr()（文言を読む前は英語にする包み）に
// 移したので、t() と tr() の数は移すたびに入れ替わる。それぞれの下限は低めにし、2つを足した数の下限で拾えていることを見る
// （PR 6 の終わりで t() 41・tr() 40、合わせて 81）
const FLOOR_T = 30;
const FLOOR_TR = 30;
const FLOOR_BOTH = 70;

test("MS-03 src の文字列で書いた t('…') のキーが全部11言語にある（${ を含む t(`…`) は置かない）", (t) => {
  const uses = literalKeys("t");
  assertInAllLocales(uses, "t");
  assert.ok(uses.length > FLOOR_T, `拾った t() の数 ${uses.length}`);
  t.diagnostic(`t() ${uses.length}`);
});

test("MS-03b（設計に足した）src の文字列で書いた tr('…')（文言を読む前は英語にする t の包み。語ページ・TranslationCard・ヘッダーのボタン・クイズ・about など）のキーも全部11言語にあり、t() と tr() を足した数が下限を超える", (t) => {
  const uses = literalKeys("tr");
  assertInAllLocales(uses, "tr");
  const nt = literalKeys("t").length;
  assert.ok(uses.length > FLOOR_TR, `拾った tr() の数 ${uses.length}`);
  assert.ok(nt + uses.length > FLOOR_BOTH, `拾った t() ${nt} と tr() ${uses.length} の合計`);
  t.diagnostic(`tr() ${uses.length}、t() と合わせて ${nt + uses.length}`);
});

test("MS-03c（設計に足した）文字列でない引数の t(…)・tr(…) は、tr の定義の中の t(key) と TranslationCard の tr(key[0], key[1]) だけで、genderKey() の返すキーも11言語にある", () => {
  const others: string[] = [];
  for (const f of srcFiles()) {
    const code = stripComments(readFileSync(f, "utf8"));
    for (const m of code.matchAll(/\b(tr?)\(\s*(?!['"`])([^)]*)\)/g)) {
      const at = code.lastIndexOf("\n", m.index) + 1;
      const line = code.slice(at, code.indexOf("\n", m.index));
      if (m[0] === "t(key)" && /^\s*const tr = \(key: string(?:, fallback: string)?\) => /.test(line)) continue;
      others.push(`${rel(f)}: ${m[0]}`);
    }
  }
  assert.deepEqual(others, ["src/components/TranslationCard.tsx: tr(key[0], key[1])"]);
  const card = stripComments(readFileSync(join(SRC, "components", "TranslationCard.tsx"), "utf8"));
  const body = card.slice(card.indexOf("function genderKey("), card.indexOf("export const TranslationCard"));
  const keys = [...body.matchAll(/return \[\s*'([^']+)'\s*,/g)].map((m) => ({ file: "src/components/TranslationCard.tsx", key: m[1] }));
  assert.deepEqual(keys.map((k) => k.key), ["gender.masculine", "gender.feminine", "gender.neuter", "gender.common"]);
  assertInAllLocales(keys, "genderKey");
});

/** ソースの文字列リテラル（'…' か "…"）の中身を、JS と同じ値に戻す（\n・\'・\" など） */
function unquote(body: string): string {
  return JSON.parse(`"${body.replace(/\\.|"/g, (m) => (m === '"' ? '\\"' : m === "\\'" ? "'" : m))}"`) as string;
}

const LIT = String.raw`(['"])((?:(?!\1)[^\\]|\\.)*)\1`;
const LIT2 = String.raw`(['"])((?:(?!\3)[^\\]|\\.)*)\3`;

test("MS-03d（レビュー 2 の N2）文言を読む前の英語（tr('key', '英語')・genderKey() の2つ目・!isReady ? '英語' : t('key')）が en.json のそのキーの値と同じ", (t) => {
  const en = messages("en");
  const pairs: { where: string; key: string; fallback: string }[] = [];
  let trWithFallback = 0;
  for (const f of srcFiles()) {
    const code = stripComments(readFileSync(f, "utf8"));
    // 2つ目の引数のある tr('key', …) は、全部が文字列の英語で書いてある（拾い漏れが無いように数を比べる）
    trWithFallback += [...code.matchAll(/\btr\(\s*(['"])[^'"]*\1\s*,/g)].length;
    for (const m of code.matchAll(new RegExp(String.raw`\btr\(\s*${LIT}\s*,\s*${LIT2}\s*\)`, "g"))) {
      pairs.push({ where: `${rel(f)} tr`, key: unquote(m[2]), fallback: unquote(m[4]) });
    }
    for (const m of code.matchAll(new RegExp(String.raw`!isReady\s*\?\s*${LIT}\s*:\s*t\(\s*${LIT2}\s*\)`, "g"))) {
      pairs.push({ where: `${rel(f)} !isReady`, key: unquote(m[4]), fallback: unquote(m[2]) });
    }
  }
  const nTr = pairs.filter((p) => p.where.endsWith(" tr")).length;
  assert.equal(nTr, trWithFallback, "2つ目の引数が文字列でない tr('key', …) がある");
  assert.ok(nTr >= 21, `拾った tr('key', '英語') の数 ${nTr}`);
  const card = stripComments(readFileSync(join(SRC, "components", "TranslationCard.tsx"), "utf8"));
  const body = card.slice(card.indexOf("function genderKey("), card.indexOf("export const TranslationCard"));
  const gk = [...body.matchAll(new RegExp(String.raw`return \[\s*${LIT}\s*,\s*${LIT2}\s*\]`, "g"))];
  assert.equal(gk.length, 4, "genderKey() の return ['key', '英語'] が4つ");
  for (const m of gk) pairs.push({ where: "src/components/TranslationCard.tsx genderKey", key: unquote(m[2]), fallback: unquote(m[4]) });
  const wrong = pairs.filter((p) => en.get(p.key) !== p.fallback).map((p) => `${p.where}('${p.key}'): ${JSON.stringify(p.fallback)} と en.json の ${JSON.stringify(en.get(p.key))}`);
  assert.deepEqual(wrong, []);
  t.diagnostic(`tr('key', '英語') ${nTr}、genderKey() ${gk.length}、!isReady ? '英語' : t('key') ${pairs.length - nTr - gk.length}`);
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

test("MS-06（レビュー 3 の N1）文言を読む前の英語を出すかどうかは、どこでも TranslationsContext の isReady で決め、isLoading では決めない（isLoading は言語を切り替えるたびに true になり、英語が一瞬出る）", (t) => {
  // 条件を (…) で拾うので、文字列リテラルは3つ目の括弧（\2 で閉じる）
  const L = String.raw`(['"])((?:(?!\2)[^\\]|\\.)*)\2`;
  const bad: string[] = [];
  let nTr = 0;
  let nLit = 0;
  let nProp = 0;
  for (const f of srcFiles()) {
    const code = stripComments(readFileSync(f, "utf8"));
    // tr の包み: const tr = (key…) => (isReady ? t(key) : 英語) の形だけ
    const defs = [...code.matchAll(/\bconst tr = \(([^)]*)\)\s*=>\s*([^;\n]*)/g)];
    if ([...code.matchAll(/\bconst tr\b/g)].length !== defs.length) bad.push(`${rel(f)}: const tr = (key…) => … の形でない tr の定義がある`);
    for (const m of defs) {
      nTr++;
      if (!/^\(isReady \? t\(key\) : (?:fallback|enText\(key\))\)$/.test(m[2].trim())) bad.push(`${rel(f)}: const tr = (${m[1]}) => ${m[2].trim()}`);
    }
    // 文字列の英語と t('…') を選ぶ三項演算子: 条件は !isReady（英語が先）か isReady（t が先）だけ
    for (const m of code.matchAll(new RegExp(String.raw`([!\w.]+)\s*\?\s*${L}\s*:\s*t\(`, "g"))) {
      nLit++;
      if (m[1] !== "!isReady") bad.push(`${rel(f)}: ${m[0]}`);
    }
    for (const m of code.matchAll(new RegExp(String.raw`([!\w.]+)\s*\?\s*t\([^()]*\)\s*:\s*${L}`, "g"))) {
      nLit++;
      if (m[1] !== "isReady") bad.push(`${rel(f)}: ${m[0]}`);
    }
    // 一覧の部品に渡す翻訳（読む前は undefined にして部品の中の英語を使わせる）
    for (const m of code.matchAll(/\btranslations=\{\s*([!\w.]+)\s*\?/g)) {
      nProp++;
      if (m[1] !== "!isReady") bad.push(`${rel(f)}: ${m[0]}`);
    }
    // useTranslations() の isLoading を受けるファイルでは、isLoading はボタンを押せなくする disabled={isLoading} にだけ使う
    const ctx = [...code.matchAll(/\{([^{}]*)\}\s*=\s*useTranslations\(\)/g)];
    if (ctx.some((m) => /(^|[\s,])isLoading\s*(,|$)/.test(m[1]))) {
      const rest = code.replace(/\{[^{}]*\}\s*=\s*useTranslations\(\)/g, "");
      for (const u of rest.matchAll(/\bisLoading\b/g)) {
        const around = rest.slice(Math.max(0, u.index - 10), u.index + 10);
        if (!around.includes("disabled={isLoading}")) bad.push(`${rel(f)}: useTranslations() の isLoading を使っている …${around.replace(/\s+/g, " ")}…`);
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(nTr >= 9, `拾った const tr = … の数 ${nTr}`);
  assert.ok(nLit >= 4, `拾った ? '英語' : t('…') の数 ${nLit}`);
  assert.ok(nProp >= 2, `拾った translations={… ? の数 ${nProp}`);
  t.diagnostic(`const tr ${nTr}、'英語' と t の三項 ${nLit}、translations= ${nProp}`);
});
