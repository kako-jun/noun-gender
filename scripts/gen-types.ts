// data/schema/word.schema.json から TS の型 src/types/word.ts を作る（docs/data-model.md 3章）。npm の依存なし。
//
//   node scripts/gen-types.ts          src/types/word.ts を書く
//   node scripts/gen-types.ts --check  書かずに比べ、違えば終了コード 1
//
// 終了コード: 0 書いた・同じ／1 --check で違う／2 引数の誤り・schema が読めない・知らないキーワードがある・
// 型の名前が重なる（$defs の2つのキーが同じ名前になる、または $defs のキーがルートの Word になる）。
// 型は schema より緩くてよいが、きつくしない（例 trMFN の if/else は型に出さず、gender は省ける欄のまま）。
// 型に出すキーワード: type・properties・required・additionalProperties・items・$ref・$defs・enum・const・allOf・if/else。
// 型に出さないキーワード: pattern・not・minLength・minItems・minimum・uniqueItems・title・description（JSDoc に書く）・$schema。
// ほかのキーワードが出たら止まる（型に出すべきかを人が決めるため）。

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
export const SCHEMA_PATH = join(ROOT, "data", "schema", "word.schema.json");
export const OUTPUT_PATH = join(ROOT, "src", "types", "word.ts");

type Schema = boolean | { [key: string]: unknown };

const TYPED = new Set(["type", "properties", "required", "additionalProperties", "items", "$ref", "$defs", "enum", "const", "allOf", "if", "else"]);
const IGNORED = new Set(["pattern", "not", "minLength", "minItems", "minimum", "uniqueItems", "title", "description", "$schema"]);

export class GenTypesError extends Error {}

function fail(where: string, message: string): never {
  throw new GenTypesError(`${where}: ${message}`);
}

function isPlainObject(v: unknown): v is { [key: string]: unknown } {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 型の名前（$defs のキーの先頭を大文字に） */
function typeName(key: string): string {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) fail(`#/$defs/${key}`, "型の名前にできない $defs のキー");
  return key[0].toUpperCase() + key.slice(1);
}

function propKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function jsdoc(description: unknown, indent: string): string[] {
  if (description === undefined) return [];
  if (typeof description !== "string") fail("description", "文字列でない");
  const text = description.replaceAll("*/", "*\\/").replace(/\s*\n\s*/g, " ");
  return [`${indent}/** ${text} */`];
}

type Expr = { code: string; compound: boolean };

const atom = (code: string): Expr => ({ code, compound: false });

function wrap(e: Expr): string {
  return e.compound ? `(${e.code})` : e.code;
}

function union(parts: Expr[]): Expr {
  const uniq = [...new Set(parts.map((p) => p.code))];
  if (uniq.length === 1) return parts.find((p) => p.code === uniq[0]) as Expr;
  return { code: parts.map(wrap).filter((c, i, a) => a.indexOf(c) === i).join(" | "), compound: true };
}

function intersection(parts: Expr[]): Expr {
  const kept = parts.filter((p) => p.code !== "unknown");
  if (kept.length === 0) return atom("unknown");
  if (kept.length === 1) return kept[0];
  return { code: kept.map(wrap).join(" & "), compound: true };
}

class Generator {
  root: { [key: string]: unknown };
  defs: { [key: string]: unknown };

  constructor(root: unknown) {
    if (!isPlainObject(root)) fail("#", "schema のルートがオブジェクトでない");
    this.root = root;
    const defs = root.$defs ?? {};
    if (!isPlainObject(defs)) fail("#/$defs", "オブジェクトでない");
    this.defs = defs;
  }

  /** キーワードが一覧にあるかを、型に出さない部分（if/else・not の中など）まで確かめる */
  checkKeywords(s: unknown, where: string): void {
    if (typeof s === "boolean") return;
    if (!isPlainObject(s)) fail(where, "schema がオブジェクトでも true・false でもない");
    for (const [k, v] of Object.entries(s)) {
      if (!TYPED.has(k) && !IGNORED.has(k)) fail(where, `知らないキーワード ${k}（scripts/gen-types.ts の一覧に足すか決める）`);
      if (k === "$defs" && where !== "#") fail(where, "$defs はルートにだけ置ける");
      if (k === "properties" || k === "$defs") {
        if (!isPlainObject(v)) fail(`${where}/${k}`, "オブジェクトでない");
        for (const [pk, pv] of Object.entries(v)) this.checkKeywords(pv, `${where}/${k}/${pk}`);
      } else if (k === "items" || k === "additionalProperties" || k === "not" || k === "if" || k === "else") {
        this.checkKeywords(v, `${where}/${k}`);
      } else if (k === "allOf") {
        if (!Array.isArray(v) || v.length === 0) fail(`${where}/allOf`, "空でない配列でない");
        v.forEach((x, i) => this.checkKeywords(x, `${where}/allOf/${i}`));
      }
    }
    if ("else" in s && !("if" in s)) fail(where, "if の無い else");
  }

  expr(s: Schema, where: string, indent: string): Expr {
    if (s === true) return atom("unknown");
    if (s === false) return atom("never");
    const parts: Expr[] = [];
    if ("$ref" in s) {
      const ref = s.$ref;
      if (typeof ref !== "string" || !ref.startsWith("#/$defs/")) fail(where, `$ref は #/$defs/ の中だけを指せる（${String(ref)}）`);
      const key = ref.slice("#/$defs/".length);
      if (!(key in this.defs)) fail(where, `$ref の先 ${ref} が無い`);
      parts.push(atom(typeName(key)));
    }
    if ("const" in s) {
      parts.push(atom(JSON.stringify(s.const)));
    } else if ("enum" in s) {
      if (!Array.isArray(s.enum) || s.enum.length === 0) fail(`${where}/enum`, "空でない配列でない");
      parts.push(union(s.enum.map((v) => atom(JSON.stringify(v)))));
    } else if ("type" in s) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      parts.push(union(types.map((t) => this.typeExpr(s, String(t), where, indent))));
    } else if ("properties" in s || "required" in s || "additionalProperties" in s) {
      fail(where, "type の無いところに properties・required・additionalProperties がある（型に出さない if/else の中を除く）");
    } else if ("items" in s) {
      fail(where, "type の無いところに items がある");
    }
    if ("allOf" in s) {
      for (const [i, sub] of (s.allOf as Schema[]).entries()) parts.push(this.expr(sub, `${where}/allOf/${i}`, indent));
    }
    // if/else は型に出さない（型を schema よりきつくしない）。not・pattern などは型で書けないので出さない
    return intersection(parts);
  }

  typeExpr(s: { [key: string]: unknown }, t: string, where: string, indent: string): Expr {
    switch (t) {
      case "string":
        return atom("string");
      case "integer":
      case "number":
        return atom("number");
      case "boolean":
        return atom("boolean");
      case "null":
        return atom("null");
      case "array": {
        const items = "items" in s ? this.expr(s.items as Schema, `${where}/items`, indent) : atom("unknown");
        return atom(`${wrap(items)}[]`);
      }
      case "object":
        return atom(this.objectType(s, where, indent));
      default:
        fail(`${where}/type`, `知らない type ${t}`);
    }
  }

  objectType(s: { [key: string]: unknown }, where: string, indent: string): string {
    const props = (s.properties ?? {}) as { [key: string]: Schema };
    const required = s.required ?? [];
    if (!Array.isArray(required) || !required.every((r) => typeof r === "string")) fail(`${where}/required`, "文字列の配列でない");
    for (const r of required) if (!(r in props)) fail(`${where}/required`, `properties に無いキー ${r}`);
    const inner = indent + "  ";
    const lines: string[] = ["{"];
    for (const [key, sub] of Object.entries(props)) {
      if (isPlainObject(sub)) lines.push(...jsdoc(sub.description, inner));
      const e = this.expr(sub, `${where}/properties/${key}`, inner);
      lines.push(`${inner}${propKey(key)}${required.includes(key) ? "" : "?"}: ${e.code};`);
    }
    const ap = s.additionalProperties;
    if (ap === undefined || ap === true) {
      lines.push(`${inner}[key: string]: unknown;`);
    } else if (ap !== false) {
      // 決まったキーの型と食い違わないよう unknown にする（型を schema よりきつくしない）
      lines.push(`${inner}[key: string]: unknown;`);
    }
    lines.push(`${indent}}`);
    return lines.length === 2 ? "{}" : lines.join("\n");
  }

  alias(name: string, s: Schema, where: string): string[] {
    const out: string[] = [];
    if (isPlainObject(s)) out.push(...jsdoc(s.description, ""));
    out.push(`export type ${name} = ${this.expr(s, where, "").code};`);
    return out;
  }

  generate(): string {
    this.checkKeywords(this.root, "#");
    const blocks: string[][] = [this.alias("Word", this.root, "#")];
    // 型の名前ごとに、それを使った $defs のキー（同じ名前の型を2回 export しないため。例 text と Text）
    const used = new Map<string, string>();
    for (const [key, sub] of Object.entries(this.defs)) {
      const name = typeName(key);
      if (name === "Word") fail(`#/$defs/${key}`, "型の名前 Word はルートの型に使う");
      const other = used.get(name);
      if (other !== undefined) fail(`#/$defs/${key}`, `型の名前 ${name} が $defs のキー ${other} と重なる`);
      used.set(name, key);
      blocks.push(this.alias(name, sub as Schema, `#/$defs/${key}`));
    }
    const head = [
      "// scripts/gen-types.ts が data/schema/word.schema.json から作るファイル。手で直さない。",
      "// schema を変えたら npm run gen-types で作り直す（CI は node scripts/gen-types.ts --check で確かめる）。",
      "// 型は schema より緩い（pattern・minLength・if/else などの制約は型に出さない。検査は scripts/validate.py）。",
    ];
    return [head.join("\n"), ...blocks.map((b) => b.join("\n"))].join("\n\n") + "\n";
  }
}

export function generateTypes(schema: unknown): string {
  return new Generator(schema).generate();
}

function main(): void {
  const argv = process.argv.slice(2);
  const check = argv.includes("--check");
  const unknown = argv.filter((a) => a !== "--check");
  if (unknown.length > 0 || argv.length > 1) {
    process.stderr.write(`gen-types: 知らない引数 ${unknown.join(" ") || argv.join(" ")}\n使い方: node scripts/gen-types.ts [--check]\n`);
    process.exit(2);
  }
  let source: string;
  try {
    source = generateTypes(JSON.parse(readFileSync(SCHEMA_PATH, "utf8")));
  } catch (e) {
    process.stderr.write(`gen-types: ${(e as Error).message}\n`);
    process.exit(2);
  }
  let current: string | undefined;
  try {
    current = readFileSync(OUTPUT_PATH, "utf8");
  } catch {
    current = undefined;
  }
  if (check) {
    if (current !== source) {
      process.stderr.write("gen-types: src/types/word.ts が schema から作った型と違う。npm run gen-types で作り直す。\n");
      process.exit(1);
    }
    process.stdout.write("gen-types: src/types/word.ts は schema と合っている\n");
    return;
  }
  if (current === source) {
    process.stdout.write("gen-types: src/types/word.ts は変わらない\n");
    return;
  }
  writeFileSync(OUTPUT_PATH, source);
  process.stdout.write("gen-types: src/types/word.ts を書いた\n");
}

if (import.meta.main) main();
