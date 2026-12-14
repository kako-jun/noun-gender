// src/lib/normalize.ts（TS）と scripts/wordlib.py の normalize()（Python 3.13。8.2 の参照実装）が同じ結果を返すことのテスト。
// Python は `uv run python3 -I`（cwd はリポの根。.python-version で 3.13）で動かす。uv が無ければ CI では落とし、手元では飛ばす。
// 既知の差（docs/data-model.md 8.2）: 語末のシグマの判定に使う文字の性質が Unicode 15.1（Python）と 17.0（Node）で
// 変わった文字（U+0295・U+02E4・U+1171E）の前後で、Σ の小文字が σ/ς に分かれる。これだけを理由付きで許す。

import { test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { normalize } from "../../src/lib/normalize.ts";
import { ON_CI, PY_PRELUDE, ROOT, hasUv, py, readNormalizeTable } from "./helpers.ts";

const hex = (cp: number) => "U+" + cp.toString(16).toUpperCase().padStart(4, "0");
const cps = (s: string) => [...s].map((c) => hex(c.codePointAt(0)!)).join(" ");

/** uv が無ければ CI では落とし、手元では飛ばす。動かせるなら true */
function needUv(t: TestContext): boolean {
  if (hasUv()) return true;
  if (ON_CI) assert.fail("uv が無い（CI では Python との一致を必ず確かめる）");
  t.skip("uv が無いので飛ばす（CI では落ちる）");
  return false;
}

test("Python は 3.13（unicodedata は Unicode 15.1）で動く", (t) => {
  if (!needUv(t)) return;
  const r = py(`${PY_PRELUDE}\nimport unicodedata\nout([list(sys.version_info[:2]), unicodedata.unidata_version, sys.flags.isolated])`) as [
    number[],
    string,
    number,
  ];
  assert.deepEqual(r[0], [3, 13]);
  assert.equal(r[1], "15.1.0");
  assert.equal(r[2], 1, "-I で動いている");
});

test("Python 3.13 で割り当てのある全部の文字（Cn・Cs を除く）で、1文字ずつ TS と Python の結果が同じ", (t) => {
  if (!needUv(t)) return;
  const r = py(
    `${PY_PRELUDE}
import unicodedata
cps = [cp for cp in range(0x110000) if unicodedata.category(chr(cp)) not in ("Cn", "Cs")]
out({"cps": cps, "res": [normalize(chr(cp)) for cp in cps]})`,
  ) as { cps: number[]; res: string[] };
  // docs/data-model.md 8.2: Python 3.13 で割り当てのある全文字は 287,346文字
  assert.equal(r.cps.length, 287346);
  const bad: string[] = [];
  r.cps.forEach((cp, i) => {
    const got = normalize(String.fromCodePoint(cp));
    if (got !== r.res[i]) bad.push(`${hex(cp)}: TS ${JSON.stringify(got)} / Python ${JSON.stringify(r.res[i])}`);
  });
  assert.deepEqual(bad.slice(0, 20), [], `食い違い ${bad.length} 文字`);
});

/** data/words/ の語ファイルの全部の文字列（値とキー） */
function collectStrings(): string[] {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") out.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === "object" && v !== null) {
      for (const [k, x] of Object.entries(v)) {
        out.add(k);
        walk(x);
      }
    }
  };
  const words = join(ROOT, "data", "words");
  for (const d of readdirSync(words).sort()) {
    if (!statSync(join(words, d)).isDirectory()) continue;
    for (const f of readdirSync(join(words, d)).sort()) {
      if (f.endsWith(".json")) walk(JSON.parse(readFileSync(join(words, d, f), "utf8")));
    }
  }
  return [...out];
}

test("data/words の全部の文字列とキーで TS と Python の結果が同じ", (t) => {
  if (!needUv(t)) return;
  const strings = collectStrings();
  assert.ok(strings.length >= 1, "文字列を1つ以上集めた");
  const res = py(`${PY_PRELUDE}\nout([normalize(s) for s in data])`, strings) as string[];
  assert.equal(res.length, strings.length);
  const bad = strings.filter((s, i) => normalize(s) !== res[i]).map((s) => `${JSON.stringify(s)} (${cps(s)})`);
  assert.deepEqual(bad.slice(0, 20), [], `食い違い ${bad.length} 個`);
});

/** 語末のシグマの判定が Node と Python で分かれる既知の文字（docs/data-model.md 8.2） */
const KNOWN_SIGMA = new Set([0x0295, 0x02e4, 0x1171e]);

test("前後の文字との組み合わせで TS と Python の結果が同じ（既知の語末のシグマの差だけを許す）", (t) => {
  if (!needUv(t)) return;
  // 結合文字・Case_Ignorable・Cased・修飾文字など、前後の文字で結果が変わりうる文字（Node の Unicode の性質で選ぶ）
  const re = /[\p{M}\p{Case_Ignorable}\p{Lm}\p{Sk}\p{Cased}]/u;
  const cand: number[] = [];
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    if (re.test(String.fromCodePoint(cp))) cand.push(cp);
  }
  const templates = ["AΣ{c}", "AΣ{c}B", "A{c}Σ", "И{c}̆", " {c} ", "a{c}b"];
  const r = py(
    `${PY_PRELUDE}
import unicodedata
used = [cp for cp in data["cand"] if unicodedata.category(chr(cp)) not in ("Cn", "Cs")]
res = [[normalize(tp.replace("{c}", chr(cp))) for tp in data["templates"]] for cp in used]
out({"used": used, "res": res})`,
    { cand, templates },
  ) as { used: number[]; res: string[][] };
  const total = r.used.length * templates.length;
  assert.ok(r.used.length >= 1000, `数千文字を試す（${r.used.length}文字）`);
  assert.ok(total <= 60000, `文字列は約5万までに絞る（${total}）`);
  const bad: string[] = [];
  const known: string[] = [];
  r.used.forEach((cp, i) => {
    templates.forEach((tp, j) => {
      const s = tp.replace("{c}", String.fromCodePoint(cp));
      const got = normalize(s);
      const want = r.res[i][j];
      if (got === want) return;
      // 既知の差: 語末のシグマの判定だけが分かれ、σ と ς の違いだけ
      const sameButSigma = got.replaceAll("ς", "σ") === want.replaceAll("ς", "σ");
      if (KNOWN_SIGMA.has(cp) && tp.includes("Σ") && sameButSigma) known.push(`${hex(cp)} ${tp}`);
      else bad.push(`${hex(cp)} ${JSON.stringify(tp)}: TS ${JSON.stringify(got)} / Python ${JSON.stringify(want)}`);
    });
  });
  assert.deepEqual(bad.slice(0, 20), [], `既知でない食い違い ${bad.length} 個`);
  // 既知の差が実際に出ていること（出なくなったら docs の 8.2 を直す合図）
  assert.ok(known.length >= 1, "既知の語末のシグマの差が1つ以上出る");
});

test("例: AΣˤ は Node で aςʕ、Python で aσʕ（docs/data-model.md 8.2 に書いた既知の差）", (t) => {
  if (!needUv(t)) return;
  assert.equal(normalize("AΣˤ"), "aςʕ");
  const res = py(`${PY_PRELUDE}\nout(normalize(data))`, "AΣˤ") as string;
  assert.equal(res, "aσʕ");
});

test("8.2 の例の表の入力で TS と Python の結果が同じ（どちらも表のとおり）", (t) => {
  if (!needUv(t)) return;
  const pairs = readNormalizeTable();
  const res = py(`${PY_PRELUDE}\nout([normalize(s) for s in data])`, pairs.map((p) => p.input)) as string[];
  pairs.forEach((p, i) => {
    assert.equal(res[i], p.expected, `Python: ${p.input}`);
    assert.equal(normalize(p.input), p.expected, `TS: ${p.input}`);
  });
});
