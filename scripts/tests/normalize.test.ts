// src/lib/normalize.ts（docs/data-model.md 8.2 の文字の正規化）のテスト。
// 期待値は 8.2 の手順と例の表から手で書いた。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { normalize } from "../../src/lib/normalize.ts";
import { ROOT, readNormalizeTable, rng } from "./helpers.ts";

const cps = (s: string) => [...s].map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")).join(" ");
const hex = (cp: number) => "U+" + cp.toString(16).toUpperCase().padStart(4, "0");

test("N-01 8.2 の例の表の全部の組が表のとおりに正規化される", async (t) => {
  const pairs = readNormalizeTable();
  assert.ok((pairs.tableRows ?? 0) >= 16, `表の行が16行以上読めること（${pairs.tableRows}行）`);
  assert.ok(pairs.length >= 30, `組が十分に読めること（${pairs.length}組）`);
  for (const { input, expected } of pairs) {
    await t.test(`${input} → ${expected}`, () => assert.equal(normalize(input), expected));
  }
});

test("空文字は空文字のまま", () => assert.equal(normalize(""), ""));

test("空白だけの文字列は空文字になる", () => {
  assert.equal(normalize(" "), "");
  assert.equal(normalize("   "), "");
  assert.equal(normalize("\t\n　 "), "");
});

test("前後の空白を除く", () => assert.equal(normalize("  bank  "), "bank"));

test("続いた空白は半角空白1つにまとめる", () => assert.equal(normalize("a  \t\n b"), "a b"));

// 8.2 の手順6の空白の一覧（25文字）
const SPACE_LIST = [
  0x0009, 0x000a, 0x000b, 0x000c, 0x000d, 0x0020, 0x0085, 0x00a0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
];

test("8.2 の空白の一覧の25文字を1文字ずつ挟むと半角空白1つになり、前後では消える", async (t) => {
  assert.equal(SPACE_LIST.length, 25);
  for (const cp of SPACE_LIST) {
    const c = String.fromCodePoint(cp);
    await t.test(hex(cp), () => {
      assert.equal(normalize(`a${c}b`), "a b");
      assert.equal(normalize(`a${c}${c}b`), "a b");
      assert.equal(normalize(`${c}a${c}`), "a");
    });
  }
});

test("空白とみなさない文字（U+FEFF・U+200B・U+2060・U+180E・U+001C〜U+001F・U+200C・U+200D）は残る", async (t) => {
  for (const cp of [0xfeff, 0x200b, 0x2060, 0x180e, 0x001c, 0x001d, 0x001e, 0x001f, 0x200c, 0x200d]) {
    const c = String.fromCodePoint(cp);
    await t.test(hex(cp), () => assert.equal(normalize(`a${c}b`), `a${c}b`));
  }
});

test("端の U+FEFF は除かない（前後から除くのは U+0020 だけ）", () => {
  assert.equal(normalize("﻿bank﻿"), "﻿bank﻿");
});

test("NFD で入力しても NFC の入力と同じ結果になる", async (t) => {
  for (const [nfd, expected] of [
    ["rivière", "riviere"], // ラテン
    ["й", "й"], // й
    ["ज़मीन", "जमीन"], // ज़मीन（ヌクタ）
    ["أمريكا", "امريكا"], // أمريكا（ハムザの付いたアリフを分けた形）
  ] as const) {
    await t.test(cps(nfd), () => assert.equal(normalize(nfd), expected));
  }
});

test("合成済みの й・Й は й のまま残る", () => {
  assert.equal(normalize("й"), "й");
  assert.equal(normalize("Й"), "й");
});

test("и の後ろの U+0306 以外のアクセント記号は消える（ѝ・ӣ → и）", () => {
  assert.equal(normalize("ѝ"), "и"); // ѝ
  assert.equal(normalize("ӣ"), "и"); // ӣ
});

test("и の後ろに U+0306 と別の記号があっても、最後に残した文字が и なら U+0306 は残る", () => {
  // и + U+0301 + U+0306: U+0301 は消え、最後に残した文字は и のままなので U+0306 は残り、NFC で й になる
  assert.equal(normalize("и́̆"), "й");
  // и + U+0306 + U+0301: U+0306 は残り、U+0301 は消える
  assert.equal(normalize("й́"), "й");
});

test("и でない文字の後ろの U+0306 は消える（ў → у、ă → a、先頭の単独の U+0306 → 空）", () => {
  assert.equal(normalize("ў"), "у"); // ў
  assert.equal(normalize("ă"), "a"); // ă
  assert.equal(normalize("̆"), "");
  assert.equal(normalize("̆a"), "a");
});

test("ё は е になる", () => {
  assert.equal(normalize("ё"), "е");
  assert.equal(normalize("Ё"), "е");
});

test("合字の大文字も置き換える（Œ → oe、Æ → ae、ẞ → ss）", () => {
  assert.equal(normalize("Œ"), "oe");
  assert.equal(normalize("Æ"), "ae");
  assert.equal(normalize("ẞ"), "ss");
});

test("互換文字は NFKD でそろう（ﬃ・数学用の太字・①・㍿）", () => {
  assert.equal(normalize("ﬃ"), "ffi");
  assert.equal(normalize("\u{1d400}\u{1d401}"), "ab");
  assert.equal(normalize("①"), "1");
  assert.equal(normalize("㍿"), "株式会社");
});

test("全角英数字は半角の小文字になる", () => assert.equal(normalize("ＢＡＮＫ１２"), "bank12"));

test("半角カナは全角に合成し直される", () => {
  assert.equal(normalize("ｶﾞｽ"), "ガス");
  assert.equal(normalize("ﾊﾟﾝ"), "パン");
});

test("NFKD で空白とアクセント記号に分かれる記号（´ ¨）は空白になる（今の挙動を固定）", () => {
  assert.equal(normalize("´"), "");
  assert.equal(normalize("¨"), "");
  assert.equal(normalize("a´b"), "a b");
});

test("全角のアポストロフィ ＇ は ' になり、U+02BC は変えない", () => {
  assert.equal(normalize("l＇eau"), "l'eau");
  assert.equal(normalize("lʼeau"), "lʼeau");
});

test("アラビア文字の消す記号（U+064B〜U+065F・U+0670・U+0640）を1つずつ消す", async (t) => {
  const marks = [];
  for (let cp = 0x064b; cp <= 0x065f; cp++) marks.push(cp);
  marks.push(0x0670, 0x0640);
  for (const cp of marks) {
    await t.test(hex(cp), () => assert.equal(normalize(`ب${String.fromCodePoint(cp)}ن`), "بن"));
  }
});

test("正規化の範囲の端の文字（範囲のすぐ外は残し、端は消す）", async (t) => {
  // [入力, 結果]。前に置く文字は、その記号と合成されない文字（x はラテン、ب はアラビア、क はデーヴァナーガリー）
  const cases: [string, string][] = [
    ["x\u02ff", "x\u02ff"], // U+02FF 残る
    ["x\u0300", "x"], // U+0300 消える
    ["x\u036f", "x"], // U+036F 消える
    ["x\u0370", "x\u0371"], // U+0370（Ͱ）は消さない（小文字の ͱ になる）
    ["\u0628\u064a", "\u0628\u064a"], // U+064A 残る
    ["\u0628\u064b", "\u0628"], // U+064B 消える
    ["\u0628\u065f", "\u0628"], // U+065F 消える
    ["\u0628\u0660", "\u0628\u0660"], // U+0660 残る
    ["\u0628\u066f", "\u0628\u066f"], // U+066F 残る
    ["\u0628\u0670", "\u0628"], // U+0670 消える
    ["\u0628\u0671", "\u0628\u0671"], // U+0671 残る
    ["\u0915\u093b", "\u0915\u093b"], // U+093B 残る
    ["\u0915\u093c", "\u0915"], // U+093C 消える
    ["\u0915\u093d", "\u0915\u093d"], // U+093D 残る
  ];
  for (const [input, expected] of cases) {
    await t.test(cps(input), () => assert.equal(normalize(input), expected));
  }
});

test("空白の範囲の端（U+1FFF/U+2000・U+200A/U+200B、U+0008/U+0009・U+000D/U+000E）", () => {
  assert.equal(normalize("a b"), "a b");
  assert.equal(normalize("a b"), "a b");
  assert.equal(normalize("a​b"), "a​b");
  assert.equal(normalize("a\u0009b"), "a b");
  assert.equal(normalize("a\u000db"), "a b");
  assert.equal(normalize("a\u0008b"), "a\u0008b");
  assert.equal(normalize("a\u000eb"), "a\u000eb");
  // U+1FFF は割り当てが無い（NFKD・小文字で変わらない）。空白にしない
  assert.equal(normalize("a῿b"), "a῿b");
});

test("アラビア文字の表示形は分解してそろう（ﻻ・ﻷ → لا）", () => {
  assert.equal(normalize("ﻻ"), "لا");
  assert.equal(normalize("ﻷ"), "لا");
});

test("アラビア文字で変えないもの（単独の ء、ی U+06CC、٣）", () => {
  assert.equal(normalize("ء"), "ء");
  assert.equal(normalize("ی"), "ی");
  assert.equal(normalize("٣"), "٣");
});

test("ヌクタ付きの1文字の形 U+0958〜U+095F はヌクタの無い文字になる", async (t) => {
  const bases = [0x0915, 0x0916, 0x0917, 0x091c, 0x0921, 0x0922, 0x092b, 0x092f];
  for (let i = 0; i < 8; i++) {
    const cp = 0x0958 + i;
    await t.test(hex(cp), () => assert.equal(normalize(String.fromCodePoint(cp)), String.fromCodePoint(bases[i])));
  }
});

test("デーヴァナーガリーのヌクタ以外の記号（母音記号・ヴィラーマ・アヌスヴァーラなど）は消さない", () => {
  for (const s of ["का", "क्ष", "कं", "कँ", "कः", "अंतिम"]) {
    assert.equal(normalize(s), s, cps(s));
  }
});

test("ベンガル文字のヌクタ U+09BC は消さない", () => {
  assert.equal(normalize("য়"), "য়");
  assert.equal(normalize("য়"), "য়"); // য় は分解され、合成の除外なので分かれたまま
});

test("トルコ語の文字は言語に依らない小文字になる（İ → i、ı は変えない、I → i）", () => {
  assert.equal(normalize("İ"), "i");
  assert.equal(normalize("ı"), "ı");
  assert.equal(normalize("I"), "i");
  assert.equal(normalize("DİYARBAKIR"), "diyarbakir");
});

test("語末のシグマ（ΑΣ → ας、単独の Σ → σ）", () => {
  assert.equal(normalize("ΑΣ"), "ας");
  assert.equal(normalize("Σ"), "σ");
  assert.equal(normalize("ΣΑ"), "σα");
});

test("CJK・絵文字（ZWJ の並びと異体字セレクタを含む）は変えない", () => {
  for (const s of ["銀行", "中国", "😀", "👨‍👩‍👧", "❤️", "𠮷野家"]) assert.equal(normalize(s), s, cps(s));
});

test("対になっていないサロゲートがあっても例外にならない", () => {
  for (const s of ["\ud800", "\udc00", "a\ud800b", "\udc00\ud800"]) {
    assert.doesNotThrow(() => normalize(s));
    assert.equal(typeof normalize(s), "string");
  }
});

test("状態を持たない（同じ入力に2回かけても同じ結果）", () => {
  const xs = ["Йогурт", "иX̆", "и", "̆", "ΑΣ", "bank"];
  const first = xs.map(normalize);
  const second = xs.map(normalize);
  assert.deepEqual(second, first);
  // 前の呼び出しの最後の文字（и）が次の呼び出しの U+0306 の判定に持ち越されない
  normalize("и");
  assert.equal(normalize("̆"), "");
});

test("冪等性: 全部の code point で normalize(normalize(c)) が normalize(c) と同じ", () => {
  const bad: string[] = [];
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    const c = String.fromCodePoint(cp);
    const once = normalize(c);
    if (normalize(once) !== once) bad.push(hex(cp));
  }
  assert.deepEqual(bad.slice(0, 20), [], `冪等でない文字 ${bad.length} 個`);
});

test("冪等性: 決まった種の乱数で作った文字列（結合文字・空白・特殊な文字を混ぜる）", () => {
  const pool = [
    ..."aAиИй ёΣσً̆́̈ـ़कبßŒÆ’　 \t﻿‍ｶﾞ①İı",
    "क़", "ﻻ", "´", "\u{1d400}",
  ];
  const rand = rng(20261214);
  for (let i = 0; i < 3000; i++) {
    let s = "";
    const n = 1 + Math.floor(rand() * 8);
    for (let k = 0; k < n; k++) s += pool[Math.floor(rand() * pool.length)];
    const once = normalize(s);
    assert.equal(normalize(once), once, cps(s));
  }
});

test("normalize.ts と search-index.ts は import type 以外の import も node: も持たない（ブラウザでそのまま使う）", () => {
  for (const rel of ["src/lib/normalize.ts", "src/lib/search-index.ts"]) {
    const src = readFileSync(join(ROOT, rel), "utf8");
    const imports = src.split("\n").filter((l) => /^\s*(import|export)\b.*\bfrom\b/.test(l) || /^\s*import\s*["']/.test(l));
    assert.deepEqual(imports.filter((l) => !/^\s*import\s+type\b/.test(l)), [], rel);
    assert.ok(!src.includes("node:"), `${rel} に node: がある`);
    assert.ok(!/\brequire\s*\(/.test(src), `${rel} に require がある`);
    assert.ok(!/\bimport\s*\(/.test(src), `${rel} に動的 import がある`);
  }
});
