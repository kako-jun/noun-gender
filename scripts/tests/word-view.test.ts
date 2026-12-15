// src/lib/word-view.ts（語ページ /word/{slug} の組み立ての部品。docs/data-model.md 10章の 95.〜101.）と src/utils/genderStyles.ts のテスト。
// 期待値は PR 6 のテスト設計（D6〜D9・G4・G6・G8〜G10）から手で書いた。語は例の語（data/schema/examples/）、helpers.ts の
// fixtureSenseWords()（seal・model・date）、fixtureExtraWords() の pitch、このファイルの中で作る小さな語。
// 関数の名前と返す形は実装に合わせた（senseHeading の見出しは heading、retiredAnchors の意味ごとの置き場所は into）。

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WORD_LANGS,
  hasLegacy,
  headingOf,
  labelFor,
  orderedSenses,
  repSense,
  retiredAnchors,
  senseForm,
  senseHeading,
  senseTranslations,
  showRepMark,
  slugOf,
} from "../../src/lib/word-view.ts";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as data from "../../src/lib/data.ts";
import { CARD_LANGS, buildTable, rowTranslations, toCard } from "../../src/lib/index-table.ts";
import { COL_ID, COL_SLUG } from "../../src/lib/search-index.ts";
import { getGenderStyle, getGenderSymbol } from "../../src/utils/genderStyles.ts";
import type { Sense, Word } from "../../src/types/word.ts";
import {
  EXAMPLE_NAMES,
  ROOT,
  exampleWord,
  fixtureExtraWords,
  fixtureSenseIndex,
  fixtureSenseWords,
  sense,
  stripComments,
  tr,
  word,
} from "./helpers.ts";
import type { Json } from "./helpers.ts";

const W = (j: Record<string, Json>) => j as unknown as Word;

/** 例の語・fixtureSenseWords()・fixtureExtraWords() の語を en で引く */
function w(en: string): Word {
  if (EXAMPLE_NAMES.includes(en)) return W(exampleWord(en));
  const found = [...fixtureSenseWords(), ...fixtureExtraWords()].find((x) => x.en === en);
  if (found === undefined) throw new Error(`テストの語 ${en} が無い`);
  return W(found);
}

/** 語の id の意味 */
function s(word_: Word, id: number): Sense {
  const found = word_.senses.find((x) => x.id === id);
  if (found === undefined) throw new Error(`${word_.en} に意味 ${id} が無い`);
  return found;
}

const ids = (ss: readonly Sense[]) => ss.map((x) => x.id);

/** 訳を "言語 訳語 性" の文字列にする（複数形だけなら後ろに " pl"） */
const tstr = (ts: ReturnType<typeof senseTranslations>) =>
  ts.map((t) => `${t.language} ${t.translation} ${t.gender}${t.pluralOnly ? " pl" : ""}`);

// 小さな語（テストの中だけで使う。fixture の数を変えないため）
/** P1 polish（rep 1）: 意味1 form 無し、意味2 form Polish */
const P1 = () =>
  W(word("polish", { senses: [sense(1, { tr: { fr: tr("cirage", "m") } }), sense(2, { form: "Polish", tr: { fr: tr("polonais", "m") } })] }));
/** P2: P1 と同じで rep 2（見出しは Polish） */
const P2 = () =>
  W(
    word("polish", {
      rep: 2,
      senses: [sense(1, { tr: { fr: tr("cirage", "m") } }), sense(2, { form: "Polish", tr: { fr: tr("polonais", "m") } })],
    }),
  );
/** P3 oclock: 意味1 form 無し、意味2 form o'clock */
const P3 = () =>
  W(word("oclock", { senses: [sense(1, { tr: { fr: tr("heure", "f") } }), sense(2, { form: "o'clock", tr: { fr: tr("pile", "f") } })] }));
/** L1: 代表は filled、代表でない意味2だけ legacy */
const L1 = () =>
  W(
    word("lone", {
      senses: [
        sense(1, { tr: { fr: tr("seul", "m") } }),
        sense(2, { tr: { fr: { word: "solitaire", gender: "m", status: "legacy" } } }),
      ],
    }),
  );
/** L2: tr が全部 {} */
const L2 = () => W(word("empty", { senses: [sense(1), sense(2)] }));
/** R1: retired が壊れた語（7 は今の意味に無い、2 は今の意味と同じ id） */
const R1 = () => {
  const x = word("broken", { senses: [sense(1, { tr: { fr: tr("cassé", "m") } }), sense(2, { tr: { fr: tr("brisé", "m") } })] });
  x.retired = [{ id: 9, merged_into: 7 }, { id: 2 }];
  x.next_id = 10;
  return W(x);
};

describe("orderedSenses（語ページの意味の順。G9）", () => {
  it("WV-01 代表の意味が先、残りは id の昇順（番号は並びの位置 + 1。id の飛びがあっても番号は詰める）", () => {
    assert.deepEqual(ids(orderedSenses(w("pitch"))), [2, 1, 3, 4]);
    assert.deepEqual(ids(orderedSenses(w("date"))), [2, 1, 4], "番号 1〜3");
    assert.deepEqual(ids(orderedSenses(w("turkey"))), [1, 2]);
    assert.deepEqual(ids(orderedSenses(w("bank"))), [1]);
    const rep3 = W(word("three", { rep: 3, senses: [sense(1), sense(2), sense(3)] }));
    assert.deepEqual(ids(orderedSenses(rep3)), [3, 1, 2]);
    const shuffledInput = W(word("shuf", { rep: 2, senses: [sense(3), sense(1), sense(2)] }));
    assert.deepEqual(ids(orderedSenses(shuffledInput)), [2, 1, 3], "入力の並びに頼らない");
  });

  it("WV-02 入力を書き換えず新しい配列を返す。rep を id に持つ意味が無ければ投げ、文に rep 3", () => {
    const x = w("pitch");
    const before = JSON.parse(JSON.stringify(x)) as Word;
    const got = orderedSenses(x);
    assert.deepEqual(x, before, "word.senses を書き換えない");
    assert.notEqual(got, x.senses, "新しい配列");
    assert.throws(() => orderedSenses(W(word("x", { rep: 3 }))), /rep 3/);
  });
});

describe("senseHeading（意味の見出し。D6・G10）", () => {
  const TURKEY2_GLOSS = "A country in western Asia and southeastern Europe";

  it("WV-03 UI が ja・zh で見出し訳があれば見出し訳を見出しにし、下に gloss_en。無ければ gloss_en を見出しにして gloss は null", () => {
    const t2 = s(w("turkey"), 2);
    assert.deepEqual(senseHeading(t2, "ja"), { heading: "トルコ", gloss: TURKEY2_GLOSS });
    assert.deepEqual(senseHeading(t2, "zh"), { heading: "土耳其", gloss: TURKEY2_GLOSS });
    for (const l of ["en", "fr", "ar", "de", "hi"]) assert.deepEqual(senseHeading(t2, l), { heading: TURKEY2_GLOSS, gloss: null }, l);
    const t1 = s(w("turkey"), 1);
    assert.deepEqual(senseHeading(t1, "ja"), { heading: "七面鳥", gloss: t1.gloss_en }, "代表の意味にも見出し訳がある");
    assert.deepEqual(senseHeading(t1, "zh"), { heading: "火鸡", gloss: t1.gloss_en });
    const seal2 = s(w("seal"), 2);
    assert.deepEqual(senseHeading(seal2, "ja"), { heading: "印章", gloss: seal2.gloss_en });
    assert.deepEqual(senseHeading(seal2, "zh"), { heading: seal2.gloss_en, gloss: null }, "zh の見出し訳が無い");
    const p1 = s(w("pitch"), 1);
    assert.deepEqual(senseHeading(p1, "ja"), { heading: p1.gloss_en, gloss: null });
  });

  it("WV-03b 見出し訳を使うのは locale がちょうど ja・zh のときだけ。gloss は gloss_en で tr.ja.gloss でない", () => {
    const t2 = s(w("turkey"), 2);
    for (const l of ["ja-JP", "JA", "", "zh-TW"]) assert.deepEqual(senseHeading(t2, l), { heading: TURKEY2_GLOSS, gloss: null }, l);
    assert.equal(senseHeading(t2, "ja").gloss, TURKEY2_GLOSS);
    assert.notEqual(senseHeading(t2, "ja").gloss, "西アジアと南東ヨーロッパにまたがる国");
  });
});

describe("labelFor（見出し訳を選ぶ規則。D6・G6）", () => {
  it("WV-04 UI がちょうど ja なら ja、ちょうど zh なら zh の見出し訳。ほかの UI と空の見出し訳は \"\"", () => {
    assert.equal(labelFor("ja", "トルコ", "土耳其"), "トルコ");
    assert.equal(labelFor("zh", "トルコ", "土耳其"), "土耳其");
    for (const l of ["en", "fr", "ar", "de", "hi", "it", "pt", "ru", "es"]) assert.equal(labelFor(l, "トルコ", "土耳其"), "", l);
    // 見出し訳が空
    assert.equal(labelFor("ja", "", "瓷器"), "", "ja が空なら zh に代えない");
    assert.equal(labelFor("zh", "印章", ""), "", "zh が空なら ja に代えない");
    assert.equal(labelFor("ja", "印章", ""), "印章", "ja の UI は zh が空でも ja");
    assert.equal(labelFor("zh", "", "瓷器"), "瓷器", "zh の UI は ja が空でも zh");
    for (const l of ["ja", "zh", "en"]) assert.equal(labelFor(l, "", ""), "", l);
    // 大文字・地域つき・空白つき・空の UI はどれも ja・zh でない（G10）
    for (const l of ["ja-JP", "JA", "Ja", "jp", "zh-TW", "zh-CN", "zh-Hans", "ZH", " ja", "ja ", "", "ja_JP"]) {
      assert.equal(labelFor(l, "トルコ", "土耳其"), "", JSON.stringify(l));
    }
  });

  it("WV-04b カードと語ページの規則が同じ: fs() の31行と en・ja・zh ほかの UI で、カードの見出し訳は senseHeading() が見出し訳を使ったときの heading、使わなかったときは \"\"", () => {
    const table = buildTable(fixtureSenseIndex());
    assert.equal(table.rows.length, 31);
    const bySlug = new Map<string, Word>();
    for (const n of EXAMPLE_NAMES) bySlug.set(slugOf(W(exampleWord(n))), W(exampleWord(n)));
    for (const x of [...fixtureExtraWords(), ...fixtureSenseWords()]) bySlug.set(slugOf(W(x)), W(x));
    const used: Record<string, number> = { ja: 0, zh: 0 };
    for (const r of table.rows) {
      const x = bySlug.get(r[COL_SLUG]) as Word;
      const sn = s(x, r[COL_ID]);
      const card = toCard(r, CARD_LANGS, sn.id === x.rep);
      for (const l of ["en", "ja", "zh", "fr", "ja-JP", "JA", "zh-TW"]) {
        const h = senseHeading(sn, l);
        const page = h.gloss === null ? "" : h.heading;
        // カード（SearchResults.tsx）は labelFor(locale, card.ja, card.zh) を英語の見出しの下に出す
        assert.equal(labelFor(l, card.ja, card.zh), page, `${r[COL_SLUG]}#${r[COL_ID]} ${l}`);
        if (page !== "") used[l]++;
      }
    }
    // 見出し訳を出す行が ja・zh のどちらにもある（比べる値が全部 "" で通ってしまわないように）
    assert.ok(used.ja > 0 && used.zh > 0, JSON.stringify(used));
  });

  it("WV-04b SearchResults.tsx はカードの見出し訳を labelFor() で選び、自分で locale を ja・zh と比べない", () => {
    const file = join(ROOT, "src", "components", "SearchResults.tsx");
    const code = stripComments(readFileSync(file, "utf8"));
    const target = join(ROOT, "src", "lib", "word-view");
    const specs = [...code.matchAll(/\bimport\s+(?!type\b)\{([^}]*)\}\s*from\s*(['"])([^'"\n]+)\2/g)]
      .filter((m) => /\blabelFor\b/.test(m[1]))
      .map((m) => m[3]);
    const resolves = (spec: string) => {
      const base = spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? join(dirname(file), spec) : null;
      return base !== null && base.replace(/\.tsx?$/, "") === target;
    };
    assert.ok(specs.some(resolves), `labelFor を word-view から import する（${JSON.stringify(specs)}）`);
    assert.match(code, /\blabelFor\(\s*locale\s*,/, "labelFor(locale, …) を呼ぶ");
    assert.ok(!/\blocale\s*[!=]==?\s*['"`](ja|zh)/.test(code), "locale === 'ja' のような比べ方が無い");
    assert.ok(!/['"`](ja|zh)['"`]\s*[!=]==?\s*locale\b/.test(code), "'ja' === locale のような比べ方が無い");
    assert.ok(!/\bcase\s+['"`](ja|zh)['"`]/.test(code), "switch の case 'ja' が無い");
  });
});

describe("senseForm（番号の横の英語の表記。D7・G4）", () => {
  it("WV-05 意味の英語の表記（form、無ければ en）が見出しと違えば出し、同じなら null", () => {
    assert.equal(senseForm(w("turkey"), s(w("turkey"), 2)), "Turkey");
    assert.equal(senseForm(w("turkey"), s(w("turkey"), 1)), null);
    assert.equal(senseForm(w("america"), s(w("america"), 1)), null, "見出しと同じ");
    assert.equal(senseForm(w("facade"), s(w("facade"), 1)), null);
    assert.equal(senseForm(w("china"), s(w("china"), 1)), null);
    assert.equal(senseForm(w("china"), s(w("china"), 2)), "china", "form が無い意味は en（G4）");
    for (const en of ["pitch", "date", "bank"]) {
      const x = w(en);
      for (const y of x.senses) assert.equal(senseForm(x, y), null, `${en}#${y.id}`);
    }
    assert.equal(senseForm(P1(), s(P1(), 2)), "Polish");
    assert.equal(senseForm(P1(), s(P1(), 1)), null);
    assert.equal(senseForm(P2(), s(P2(), 1)), "polish", "見出しが Polish の語の form の無い意味（G4）");
    assert.equal(senseForm(P2(), s(P2(), 2)), null);
    assert.equal(senseForm(P3(), s(P3(), 2)), "o'clock");
  });
});

describe("senseTranslations（意味の訳）", () => {
  it("WV-06 WORD_LANGS（CARD_LANGS）の順に、mf と複数形も出す。ja・zh は入らない。訳の無い意味は []（G16）", () => {
    assert.deepEqual(tstr(senseTranslations(s(w("turkey"), 2))), [
      "fr Turquie f",
      "de Türkei f",
      "it Turchia f",
      "pt Turquia f",
      "ru Турция f",
      "es Turquía f",
    ]);
    assert.deepEqual(tstr(senseTranslations(s(w("funeral"), 1))), [
      "ar جنازة f",
      "fr funérailles f pl",
      "de Beerdigung f",
      "hi अंतिम संस्कार m",
      "it funerale m",
      "pt funeral m",
      "ru похороны null pl",
      "es funeral m",
    ]);
    const artist = senseTranslations(s(w("artist"), 1));
    assert.equal(artist.length, 8);
    assert.equal(artist.filter((t) => t.gender === "mf").length, 4);
    assert.deepEqual(tstr(senseTranslations(s(w("model"), 2))), [
      "fr mannequin m",
      "de Model n",
      "it modella f",
      "pt modelo mf",
      "ru модель f",
      "es modelo mf",
    ]);
    assert.deepEqual(senseTranslations(s(w("seal"), 2)), [], "ja だけ");
    assert.deepEqual(senseTranslations(s(w("pitch"), 4)), [], "tr が {}");
  });

  it("WV-07 語ページとカードの訳が同じ: fs() の31行それぞれで senseTranslations(その行の意味) は rowTranslations(行, CARD_LANGS)", () => {
    const table = buildTable(fixtureSenseIndex());
    assert.equal(table.rows.length, 31);
    const bySlug = new Map<string, Word>();
    for (const n of EXAMPLE_NAMES) bySlug.set(slugOf(W(exampleWord(n))), W(exampleWord(n)));
    for (const x of [...fixtureExtraWords(), ...fixtureSenseWords()]) bySlug.set(slugOf(W(x)), W(x));
    for (const r of table.rows) {
      const x = bySlug.get(r[COL_SLUG]) as Word;
      assert.deepEqual(senseTranslations(s(x, r[COL_ID])), rowTranslations(r, CARD_LANGS), `${r[COL_SLUG]}#${r[COL_ID]}`);
    }
  });

  it("WV-08 WORD_LANGS は CARD_LANGS と同じ順（G5）。data.ts の META_LANGS も同じ", () => {
    assert.deepEqual([...WORD_LANGS], [...CARD_LANGS]);
    assert.deepEqual([...data.META_LANGS], [...CARD_LANGS]);
  });
});

describe("retiredAnchors（消した意味の場所。D8・G8）", () => {
  it("WV-09 merged_into が今の意味ならその意味の下、無ければ先頭", () => {
    assert.deepEqual(retiredAnchors(w("turkey")), { top: [3], into: {} });
    assert.deepEqual(retiredAnchors(w("china")), { top: [], into: { 2: [3] } });
    assert.deepEqual(retiredAnchors(w("date")), { top: [5], into: { 2: [3, 6] } });
    assert.deepEqual(retiredAnchors(w("bank")), { top: [], into: {} });
  });

  it("WV-09 1つの意味の下も先頭も id の昇順（retired の並びに頼らない）", () => {
    const d = w("date");
    d.retired = [{ id: 6, merged_into: 2 }, { id: 5 }, { id: 3, merged_into: 2 }];
    assert.deepEqual(retiredAnchors(d), { top: [5], into: { 2: [3, 6] } });
    const t = W(word("tops", { senses: [sense(1)] }));
    t.retired = [{ id: 4 }, { id: 2 }, { id: 3 }];
    t.next_id = 5;
    assert.deepEqual(retiredAnchors(t).top, [2, 3, 4]);
  });

  it("WV-09 壊れた retired（R1）: まとめ先が今の意味に無い id は先頭、今の意味と同じ id の記録は飛ばす", () => {
    assert.deepEqual(retiredAnchors(R1()), { top: [9], into: {} });
  });
});

describe("★代表の意味の印と legacy の注記（D9）", () => {
  it("WV-10 showRepMark は意味が2つ以上の語だけ true。★の付く意味は代表の意味だけ", () => {
    for (const en of ["bank", "america", "facade"]) assert.equal(showRepMark(w(en)), false, en);
    for (const en of ["turkey", "china", "pitch", "date", "seal", "model"]) assert.equal(showRepMark(w(en)), true, en);
    const starred = (x: Word) => x.senses.filter((y) => showRepMark(x) && y.id === x.rep).map((y) => y.id);
    assert.deepEqual(starred(w("pitch")), [2]);
    assert.deepEqual(starred(w("date")), [2]);
    assert.deepEqual(starred(w("turkey")), [1]);
    assert.deepEqual(starred(w("bank")), []);
  });

  it("WV-11 hasLegacy は senses のどれかの訳に status: legacy があれば true。draft_senses と retired は見ない", () => {
    for (const en of ["america", "artist", "bank", "china", "funeral", "people", "turkey"]) assert.equal(hasLegacy(w(en)), true, en);
    for (const en of ["facade", "date", "seal", "model"]) assert.equal(hasLegacy(w(en)), false, en);
    assert.equal(hasLegacy(L1()), true, "代表でない意味だけでも");
    assert.equal(hasLegacy(L2()), false);
    assert.ok(w("date").draft_senses.length > 0 && w("date").retired.length > 0, "date は draft_senses と retired があっても false");
  });
});

describe("data.ts から移した関数", () => {
  it("WV-12 headingOf・slugOf の値は今と同じ。data.ts から import したものは word-view.ts のものと同じ", () => {
    assert.equal(headingOf(w("america")), "America");
    assert.equal(headingOf(w("china")), "China");
    assert.equal(headingOf(w("facade")), "façade");
    assert.equal(headingOf(w("bank")), "bank");
    assert.equal(headingOf(w("turkey")), "turkey");
    assert.equal(headingOf(w("date")), "date");
    assert.equal(headingOf(P2()), "Polish");
    assert.equal(slugOf(W(word("ice cream"))), "ice_cream");
    assert.equal(repSense(w("date")).id, 2);
    assert.equal(data.headingOf, headingOf);
    assert.equal(data.slugOf, slugOf);
    assert.equal(data.repSense, repSense);
  });
});

describe("genderStyles（通性と性の無い複数形）", () => {
  /** Solarized の無彩色（base03〜base3） */
  const GRAYS = ["#002b36", "#073642", "#586e75", "#657b83", "#839496", "#93a1a1", "#eee8d5", "#fdf6e3"];

  it("GS mf と null の背景は m・f・n のどれとも違う無彩色の1色。記号は mf が ⚥、null は出さない（\"\"）", () => {
    const mfn = ["m", "f", "n"].map((g) => getGenderStyle(g).background);
    for (const g of ["mf", null]) {
      const bg = getGenderStyle(g).background;
      assert.ok(!mfn.includes(bg), `${String(g)} の背景が m・f・n と同じ`);
      assert.ok(GRAYS.includes(bg.toLowerCase()), `${String(g)} の背景 ${bg} が無彩色の1色でない`);
    }
    assert.equal(getGenderSymbol("mf"), "⚥");
    assert.equal(getGenderSymbol(null), "");
  });
});
