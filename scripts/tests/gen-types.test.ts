// scripts/gen-types.ts（schema から src/types/word.ts を作る。docs/data-model.md 3章、10章 45）のテスト。
// 小さな schema の期待値は 10章 45 の決めごと（型に出すキーワード、型を schema よりきつくしない）から手で書いた。
// 書く場合（引数なし）はリポの写しで動かし、本物の src/types/word.ts は書かない。

import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { GenTypesError, OUTPUT_PATH, SCHEMA_PATH, generateTypes } from "../gen-types.ts";
import { REAL_GEN_TYPES, ROOT, makeRepoCopy, runNode, safeMsg, tmpDir } from "./helpers.ts";
import type { RunResult } from "./helpers.ts";

const HEADER =
  "// scripts/gen-types.ts が data/schema/word.schema.json から作るファイル。手で直さない。\n" +
  "// schema を変えたら npm run gen-types で作り直す（CI は node scripts/gen-types.ts --check で確かめる）。\n" +
  "// 型は schema より緩い（pattern・minLength・if/else などの制約は型に出さない。検査は scripts/validate.py）。\n";

/** 小さな schema の出力（ヘッダーの後ろ） */
function body(schema: unknown): string {
  const out = generateTypes(schema);
  assert.ok(out.startsWith(HEADER + "\n"), "ヘッダーの後ろに空行");
  return out.slice(HEADER.length + 1);
}

function msg(r: RunResult): string {
  return safeMsg(`code ${r.code}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
}

const realSchema = () => JSON.parse(readFileSync(join(ROOT, "data", "schema", "word.schema.json"), "utf8"));

test("SCHEMA_PATH と OUTPUT_PATH はリポの根からの data/schema/word.schema.json と src/types/word.ts", () => {
  assert.equal(SCHEMA_PATH, join(ROOT, "data", "schema", "word.schema.json"));
  assert.equal(OUTPUT_PATH, join(ROOT, "src", "types", "word.ts"));
});

test("本物の schema から作った型が src/types/word.ts とバイト単位で同じ", () => {
  assert.equal(generateTypes(realSchema()), readFileSync(join(ROOT, "src", "types", "word.ts"), "utf8"));
});

test("出力は決定的で、末尾の改行は1つ、行末に空白が無い", () => {
  const a = generateTypes(realSchema());
  assert.equal(generateTypes(realSchema()), a);
  assert.ok(a.endsWith("\n") && !a.endsWith("\n\n"));
  assert.ok(!a.includes("\r"));
  for (const line of a.split("\n")) assert.ok(!/[ \t]$/.test(line), JSON.stringify(line));
});

test("型の順序はルートの Word の後に $defs のキーの順序（先頭を大文字にした名前）", () => {
  const out = generateTypes(realSchema());
  const names = [...out.matchAll(/^export type (\w+) =/gm)].map((m) => m[1]);
  const defs = Object.keys(realSchema().$defs).map((k) => k[0].toUpperCase() + k.slice(1));
  assert.deepEqual(names, ["Word", ...defs]);
});

test("作った TS は一時ファイルに書いて import できる（型を外すだけで動く文法）", async (t) => {
  const d = tmpDir(t);
  const p = join(d, "word.ts");
  writeFileSync(p, generateTypes(realSchema()) + "export const loaded = 1;\n");
  const mod = (await import(pathToFileURL(p).href)) as { loaded: number };
  assert.equal(mod.loaded, 1);
});

test("型を schema よりきつくしない（TrMFN の gender は省ける、TrMF の gender は必須、plural_only?: true、tr の10キーは省ける）", () => {
  const out = generateTypes(realSchema());
  const block = (name: string) => {
    const m = out.match(new RegExp(`export type ${name} = \\{\\n([\\s\\S]*?)\\n\\};`));
    assert.ok(m, name);
    return m[1];
  };
  assert.match(block("TrMFN"), /^ {2}gender\?: "m" \| "f" \| "n" \| "mf";$/m);
  assert.match(block("TrMF"), /^ {2}gender: "m" \| "f" \| "mf";$/m);
  assert.match(block("TrMF"), /^ {2}plural_only\?: true;$/m);
  assert.match(block("TrMFN"), /^ {2}plural_only\?: true;$/m);
  const tr = block("Sense").match(/tr: \{\n([\s\S]*?)\n {2}\};/);
  assert.ok(tr);
  const keys = tr[1].split("\n").map((l) => l.trim());
  assert.deepEqual(keys, ["fr?: TrMF;", "de?: TrMFN;", "es?: TrMF;", "it?: TrMF;", "pt?: TrMF;", "ru?: TrMFN;", "ar?: TrMF;", "hi?: TrMF;", "ja?: TrLabel;", "zh?: TrLabel;"]);
});

// ---- 出力の形（小さな schema） ----

test("additionalProperties: false ならインデックスシグネチャを付けない", () => {
  assert.equal(
    body({ type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false }),
    "export type Word = {\n  a: string;\n};\n",
  );
});

test("additionalProperties が true・無い・schema なら [key: string]: unknown を付ける", async (t) => {
  for (const [name, ap] of [["true", true], ["無い", undefined], ["schema", { type: "number" }]] as const) {
    await t.test(name, () => {
      const s: Record<string, unknown> = { type: "object", properties: { a: { type: "string" } } };
      if (ap !== undefined) s.additionalProperties = ap;
      assert.equal(body(s), "export type Word = {\n  a?: string;\n  [key: string]: unknown;\n};\n");
    });
  }
});

test("properties の無い閉じたオブジェクトは {}", () => {
  assert.equal(body({ type: "object", additionalProperties: false }), "export type Word = {};\n");
});

test("enum は値の合併型で、重なった値は1つにする", () => {
  assert.equal(body({ enum: ["a", "b", "a", 1, null] }), 'export type Word = "a" | "b" | 1 | null;\n');
});

test("const は値そのもの", () => {
  assert.equal(body({ const: "x" }), 'export type Word = "x";\n');
  assert.equal(body({ const: true }), "export type Word = true;\n");
});

test("type の配列は合併型（integer と number は number）", () => {
  assert.equal(body({ type: ["string", "null"] }), "export type Word = string | null;\n");
  assert.equal(body({ type: ["integer", "number", "boolean"] }), "export type Word = number | boolean;\n");
});

test("items の合併型は括弧で囲んで配列にする、items が無ければ unknown[]", () => {
  assert.equal(body({ type: "array", items: { type: ["string", "number"] } }), "export type Word = (string | number)[];\n");
  assert.equal(body({ type: "array" }), "export type Word = unknown[];\n");
});

test("入れ子のオブジェクトは2文字ずつ字下げする", () => {
  assert.equal(
    body({
      type: "object",
      properties: { o: { type: "object", properties: { x: { type: "integer" } }, required: ["x"], additionalProperties: false } },
      additionalProperties: false,
    }),
    "export type Word = {\n  o?: {\n    x: number;\n  };\n};\n",
  );
});

test("識別子でないキーは JSON の文字列で書く", () => {
  assert.equal(
    body({ type: "object", properties: { "a-b": { type: "string" }, $ok: { type: "string" } }, additionalProperties: false }),
    'export type Word = {\n  "a-b"?: string;\n  $ok?: string;\n};\n',
  );
});

test("description は JSDoc にし、*/ を崩し、改行と前後の空白を1つの空白にする", () => {
  assert.equal(
    body({ description: "a */ b\n   c", type: "object", properties: { x: { description: "d", type: "string" } }, additionalProperties: false }),
    "/** a *\\/ b c */\nexport type Word = {\n  /** d */\n  x?: string;\n};\n",
  );
});

test("schema の true は unknown、false は never", () => {
  assert.equal(
    body({ type: "object", properties: { t: true, f: false }, additionalProperties: false }),
    "export type Word = {\n  t?: unknown;\n  f?: never;\n};\n",
  );
});

test("allOf と $ref と制約は交差型（型に出さない制約だけの部分は消える）", () => {
  const out = body({
    type: "object",
    properties: {
      a: { allOf: [{ $ref: "#/$defs/n" }, { type: "string" }] },
      b: { $ref: "#/$defs/n", minLength: 1 },
      c: { allOf: [{ pattern: "x" }, { type: "string" }] },
    },
    additionalProperties: false,
    $defs: { n: { type: "string" } },
  });
  assert.equal(out, "export type Word = {\n  a?: N & string;\n  b?: N;\n  c?: string;\n};\n\nexport type N = string;\n");
});

test("if/else は型に出さない（else の中の required で型をきつくしない）", () => {
  assert.equal(
    body({
      type: "object",
      properties: { g: { type: "string" }, p: { const: true } },
      if: { required: ["p"] },
      else: { required: ["g"] },
      additionalProperties: false,
    }),
    "export type Word = {\n  g?: string;\n  p?: true;\n};\n",
  );
});

test("const・enum の値の中は調べない（値の中のキーが知らないキーワードの名前でも止まらない）", () => {
  assert.equal(body({ const: { format: "x" } }), 'export type Word = {"format":"x"};\n');
  assert.equal(body({ enum: [{ oneOf: 1 }] }), 'export type Word = {"oneOf":1};\n');
});

// ---- GenTypesError ----

test("止まる schema（GenTypesError）", async (t) => {
  const cases: [string, unknown][] = [
    ["知らないキーワード format", { type: "string", format: "email" }],
    ["知らないキーワード oneOf", { oneOf: [{ type: "string" }] }],
    ["知らないキーワード $comment", { $comment: "x", type: "string" }],
    ["入れ子の中の知らないキーワード", { type: "object", properties: { a: { type: "string", format: "x" } } }],
    ["型に出さない if の中の知らないキーワード", { type: "object", if: { format: "x" }, else: {} }],
    ["$ref が #/$defs/ の外", { $ref: "#/properties/x" }],
    ["$ref が別のファイル", { $ref: "other.json" }],
    ["$ref の先が無い", { $ref: "#/$defs/nope", $defs: { a: { type: "string" } } }],
    ["識別子にできない $defs のキー", { type: "string", $defs: { "a-b": { type: "string" } } }],
    ["$defs のキー word が Word と重なる", { type: "string", $defs: { word: { type: "string" } } }],
    ["$defs のキー Word がルートの型の名前 Word と重なる", { type: "string", $defs: { Word: { type: "string" } } }],
    ["$defs のキー text と Text が同じ型の名前 Text になる", { type: "string", $defs: { text: { type: "string" }, Text: { type: "number" } } }],
    ["$defs のキー Text と text が同じ型の名前 Text になる（順序が逆）", { type: "string", $defs: { Text: { type: "string" }, text: { type: "string" } } }],
    ["required が properties に無い", { type: "object", properties: {}, required: ["a"] }],
    ["if の無い else", { type: "object", else: {} }],
    ["知らない type", { type: "date" }],
    ["type の無い properties", { properties: { a: { type: "string" } } }],
    ["type の無い items", { items: { type: "string" } }],
    ["空の allOf", { allOf: [] }],
    ["ルートでない $defs", { type: "object", properties: { a: { type: "string", $defs: {} } } }],
    ["ルートがオブジェクトでない", ["x"]],
  ];
  for (const [name, schema] of cases) {
    await t.test(name, () => assert.throws(() => generateTypes(schema), GenTypesError));
  }
});

test("$defs のキーが同じ型の名前になるときのメッセージは、重なる2つのキーと型の名前を出す", () => {
  assert.throws(
    () => generateTypes({ type: "string", $defs: { text: { type: "string" }, Text: { type: "string" } } }),
    (e) => e instanceof GenTypesError && e.message === "#/$defs/Text: 型の名前 Text が $defs のキー text と重なる",
  );
});

// ---- 子プロセス（D8） ----

describe("gen-types.ts の終了コード（子プロセス）", { concurrency: 6 }, () => {
  it("知らない引数は 2", async () => {
    const r = await runNode(REAL_GEN_TYPES, ["--check", "--bogus"]);
    assert.equal(r.code, 2, msg(r));
    assert.match(r.stderr, /^gen-types: 知らない引数 --bogus\n使い方: node scripts\/gen-types\.ts \[--check\]\n$/);
  });

  it("--check が2回は 2", async () => {
    const r = await runNode(REAL_GEN_TYPES, ["--check", "--check"]);
    assert.equal(r.code, 2, msg(r));
  });

  it("--check で同じなら 0（本物のリポ）", async () => {
    const r = await runNode(REAL_GEN_TYPES, ["--check"]);
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stdout, "gen-types: src/types/word.ts は schema と合っている\n");
    assert.equal(r.stderr, "");
  });

  it("--check で違えば 1 で、書かない", async (t) => {
    const repo = makeRepoCopy(t);
    const out = join(repo, "src", "types", "word.ts");
    writeFileSync(out, "// 古い\n");
    const r = await runNode(join(repo, "scripts", "gen-types.ts"), ["--check"]);
    assert.equal(r.code, 1, msg(r));
    assert.equal(readFileSync(out, "utf8"), "// 古い\n");
  });

  it("--check で src/types/word.ts が無ければ 1 で、書かない", async (t) => {
    const repo = makeRepoCopy(t);
    const out = join(repo, "src", "types", "word.ts");
    unlinkSync(out);
    const r = await runNode(join(repo, "scripts", "gen-types.ts"), ["--check"]);
    assert.equal(r.code, 1, msg(r));
    assert.throws(() => statSync(out));
  });

  it("--check で src/types/word.ts の改行が CRLF なら 1（今の挙動。.gitattributes で LF に固定する）", async (t) => {
    const repo = makeRepoCopy(t);
    const out = join(repo, "src", "types", "word.ts");
    writeFileSync(out, readFileSync(out, "utf8").replaceAll("\n", "\r\n"));
    const r = await runNode(join(repo, "scripts", "gen-types.ts"), ["--check"]);
    assert.equal(r.code, 1, msg(r));
  });

  it("引数なしで同じなら 0 で、書かない（mtime が変わらない）", async (t) => {
    const repo = makeRepoCopy(t);
    const out = join(repo, "src", "types", "word.ts");
    const before = statSync(out).mtimeMs;
    const r = await runNode(join(repo, "scripts", "gen-types.ts"), []);
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stdout, "gen-types: src/types/word.ts は変わらない\n");
    assert.equal(statSync(out).mtimeMs, before);
  });

  it("引数なしで違えば 0 で、書く", async (t) => {
    const repo = makeRepoCopy(t);
    const out = join(repo, "src", "types", "word.ts");
    writeFileSync(out, "// 古い\n");
    const r = await runNode(join(repo, "scripts", "gen-types.ts"), []);
    assert.equal(r.code, 0, msg(r));
    assert.equal(r.stdout, "gen-types: src/types/word.ts を書いた\n");
    assert.equal(readFileSync(out, "utf8"), readFileSync(join(ROOT, "src", "types", "word.ts"), "utf8"));
  });

  const broken: [string, (schemaPath: string) => void][] = [
    ["schema が読めない（無い）", (p) => rmSync(p)],
    ["schema が JSON でない", (p) => writeFileSync(p, "{not json")],
    ["schema に知らないキーワード", (p) => writeFileSync(p, JSON.stringify({ ...realSchema(), format: "x" }))],
    ["schema の $ref が壊れている", (p) => writeFileSync(p, JSON.stringify(realSchema()).replace('"#/$defs/trMF"', '"#/$defs/nope"'))],
    [
      "schema の $defs のキーが型の名前で重なる（text と Text）",
      (p) => {
        const s = realSchema();
        s.$defs.Text = { type: "string" };
        writeFileSync(p, JSON.stringify(s));
      },
    ],
  ];
  for (const [name, breakIt] of broken) {
    for (const args of [[], ["--check"]]) {
      it(`${name}なら 2 で、書かない（${args.length ? "--check" : "引数なし"}）`, async (t) => {
        const repo = makeRepoCopy(t);
        const out = join(repo, "src", "types", "word.ts");
        writeFileSync(out, "// 古い\n");
        breakIt(join(repo, "data", "schema", "word.schema.json"));
        const r = await runNode(join(repo, "scripts", "gen-types.ts"), args);
        assert.equal(r.code, 2, msg(r));
        assert.ok(r.stderr.startsWith("gen-types: "), msg(r));
        assert.ok(!/\n\s+at /.test(r.stderr), `スタックトレースが無い\n${msg(r)}`);
        assert.equal(readFileSync(out, "utf8"), "// 古い\n");
      });
    }
  }
});
