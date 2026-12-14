// 検索索引（docs/data-model.md 8.1）を作る部品。副作用は loadWords() のファイルの読み込みだけ（書き込みはしない）。
// 入口は scripts/build-data.ts。テストもこのファイルを import する。

import { readdirSync, readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync, brotliCompressSync, constants as zlibConstants } from "node:zlib";
import { normalize } from "../../src/lib/normalize.ts";
import {
  INDEX_VERSION,
  INDEX_LANGS,
  INDEX_GENDER_LANGS,
  NORM_COLS,
  NORM_LENGTH,
} from "../../src/lib/search-index.ts";
import type { GenderCode, IndexFile, IndexNorm, IndexNormField, IndexRow } from "../../src/lib/search-index.ts";

/** 索引に要る形が合わなかったところ。表示は「パス: 説明」 */
export type Problem = { path: string; message: string };

/** 読み込んだ語ファイル1つ。path は表示用（words ディレクトリの表示名からのパス） */
export type LoadedWord = { path: string; dir: string; file: string; data: unknown };

/** 形を確かめたあとの語。索引に要る欄だけを見る */
export type IndexWord = {
  en: string;
  rep: number;
  senses: IndexSense[];
};
export type IndexSense = {
  id: number;
  form?: string;
  tr: Record<string, { word: string; gender?: string; plural_only?: true }>;
};

/** 3.1 の en の正規表現 */
export const EN_PATTERN = /^[a-z0-9]+(?:[ -][a-z0-9]+)*$/;
/** 3.4 の言語ごとに使える gender の値 */
const GENDER_VALUES: Record<string, readonly string[]> = {
  fr: ["m", "f", "mf"], es: ["m", "f", "mf"], it: ["m", "f", "mf"], pt: ["m", "f", "mf"],
  ar: ["m", "f", "mf"], hi: ["m", "f", "mf"],
  de: ["m", "f", "n", "mf"], ru: ["m", "f", "n", "mf"],
};
/** plural_only: true のときだけ gender を省ける言語（3.4） */
const PLURAL_NO_GENDER = new Set(["de", "ru"]);
const LANG_SET = new Set<string>(INDEX_LANGS);
/** 整形式の Unicode でない（対になっていないサロゲートがある）ときの説明。JSON の \uD800 のような書き方で入りうる */
const ILL_FORMED = (key: string) => `${key} が整形式の Unicode でない（対になっていないサロゲートがある）`;

export function formatProblem(p: Problem): string {
  return `${p.path}: ${p.message}`;
}

function slugOf(en: string): string {
  return en.replaceAll(" ", "_");
}

/**
 * words ディレクトリの下の語ファイルを読む。words の下は1段のディレクトリとその中の .json だけを許し、
 * シンボリックリンクはたどらない。BOM の無い UTF-8 で JSON.parse できることまで確かめる。
 * label は表示に使う words ディレクトリの名前。順序はディレクトリ名・ファイル名の ASCII 順（結果は順序に依らない）。
 */
export function loadWords(wordsDir: string, label: string = wordsDir): { words: LoadedWord[]; problems: Problem[] } {
  const words: LoadedWord[] = [];
  const problems: Problem[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const show = (...parts: string[]) => [label, ...parts].join("/");
  for (const dir of sortedNames(readdirSync(wordsDir))) {
    const dirPath = join(wordsDir, dir);
    const st = lstatSync(dirPath);
    if (st.isSymbolicLink()) {
      problems.push({ path: show(dir), message: "シンボリックリンクは置けない（たどらない）" });
      continue;
    }
    if (!st.isDirectory()) {
      problems.push({ path: show(dir), message: "words の直下にはディレクトリだけを置く" });
      continue;
    }
    for (const file of sortedNames(readdirSync(dirPath))) {
      const filePath = join(dirPath, file);
      const fst = lstatSync(filePath);
      if (fst.isSymbolicLink()) {
        problems.push({ path: show(dir, file), message: "シンボリックリンクは置けない（たどらない）" });
        continue;
      }
      if (!fst.isFile() || !file.endsWith(".json")) {
        problems.push({ path: show(dir, file), message: "ディレクトリの中には .json のファイルだけを置く" });
        continue;
      }
      const raw = readFileSync(filePath);
      if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
        problems.push({ path: show(dir, file), message: "先頭に BOM がある" });
        continue;
      }
      let text: string;
      try {
        text = decoder.decode(raw);
      } catch {
        problems.push({ path: show(dir, file), message: "UTF-8 として読めない" });
        continue;
      }
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch (e) {
        problems.push({ path: show(dir, file), message: `JSON として読めない（${(e as Error).message}）` });
        continue;
      }
      words.push({ path: show(dir, file), dir, file, data });
    }
  }
  if (words.length === 0 && problems.length === 0) {
    problems.push({ path: label, message: "語ファイルが1つも無い" });
  }
  return { words, problems };
}

function sortedNames(names: string[]): string[] {
  return [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * 索引に要る形だけを確かめる（全部の規則の検査は scripts/validate.py の役目）。
 * 当たったものを全部返す。problems が空なら words を IndexWord として使ってよい。
 */
export function checkWords(words: LoadedWord[]): { words: IndexWord[]; problems: Problem[] } {
  const ok: IndexWord[] = [];
  const problems: Problem[] = [];
  for (const w of words) {
    const before = problems.length;
    const add = (message: string) => problems.push({ path: w.path, message });
    const d = w.data;
    if (!isObject(d)) {
      add("ルートがオブジェクトでない");
      continue;
    }
    if (typeof d.en === "string" && !d.en.isWellFormed()) {
      add(ILL_FORMED("en"));
    } else if (typeof d.en !== "string" || !EN_PATTERN.test(d.en)) {
      add("en が文字列でないか、3.1 の正規表現に合わない");
    } else {
      const slug = slugOf(d.en);
      if (w.dir !== slug[0] || w.file !== `${slug}.json`) {
        add(`ファイルの場所が en から決まる ${slug[0]}/${slug}.json でない`);
      }
    }
    if (!Number.isInteger(d.rep)) add("rep が整数でない");
    if (!Array.isArray(d.senses) || d.senses.length === 0) {
      add("senses が空でない配列でない");
    } else {
      const ids = new Set<number>();
      d.senses.forEach((s: unknown, i: number) => {
        const at = `senses[${i}]`;
        if (!isObject(s)) {
          add(`${at} がオブジェクトでない`);
          return;
        }
        if (!Number.isInteger(s.id)) {
          add(`${at}.id が整数でない`);
        } else if (ids.has(s.id as number)) {
          add(`${at}.id ${s.id} が重なっている`);
        } else {
          ids.add(s.id as number);
        }
        if ("form" in s) {
          if (typeof s.form !== "string" || s.form === "") add(`${at}.form が空でない文字列でない`);
          else if (!s.form.isWellFormed()) add(ILL_FORMED(`${at}.form`));
        }
        if (!isObject(s.tr)) {
          add(`${at}.tr がオブジェクトでない`);
          return;
        }
        for (const [lang, t] of Object.entries(s.tr)) {
          const tat = `${at}.tr.${lang}`;
          if (!LANG_SET.has(lang)) {
            add(`${tat} は10言語のどれでもない`);
            continue;
          }
          if (!isObject(t)) {
            add(`${tat} がオブジェクトでない`);
            continue;
          }
          if (typeof t.word !== "string" || t.word === "") add(`${tat}.word が空でない文字列でない`);
          else if (!t.word.isWellFormed()) add(ILL_FORMED(`${tat}.word`));
          if ("plural_only" in t && t.plural_only !== true) add(`${tat}.plural_only が true でない`);
          const values = GENDER_VALUES[lang];
          if (values === undefined) continue; // ja・zh の性は索引に使わない
          if ("gender" in t) {
            if (typeof t.gender !== "string" || !values.includes(t.gender)) {
              add(`${tat}.gender がこの言語で使える値（${values.join("・")}）でない`);
            }
          } else if (!(PLURAL_NO_GENDER.has(lang) && t.plural_only === true)) {
            add(`${tat}.gender が無い（省けるのは de・ru の plural_only: true のときだけ）`);
          }
        }
      });
      if (Number.isInteger(d.rep) && !ids.has(d.rep as number)) add(`rep ${d.rep} を id に持つ意味が無い`);
    }
    if (problems.length === before) ok.push(d as unknown as IndexWord);
  }
  return { words: ok, problems };
}

function genderCode(t: { gender?: string; plural_only?: true }): GenderCode {
  if (t.gender === undefined) return "pl"; // de・ru の性の無い複数形だけの名詞
  return (t.plural_only === true ? `${t.gender}+pl` : t.gender) as GenderCode;
}

/** 1つの意味の行。英語の表記は form、無ければ en */
export function senseRow(slug: string, en: string, s: IndexSense): IndexRow {
  const row: (string | number)[] = [slug, s.id, s.form ?? en];
  for (const lang of INDEX_GENDER_LANGS) {
    const t = s.tr[lang];
    if (t === undefined) row.push("", "");
    else row.push(t.word, genderCode(t));
  }
  row.push(s.tr.ja?.word ?? "", s.tr.zh?.word ?? "");
  return row as IndexRow;
}

/** 行の検索キー。11欄が全部「小文字にしただけ」と同じなら 0 */
export function normRow(row: IndexRow): IndexNorm {
  const fields: IndexNormField[] = [];
  let any = false;
  for (const col of NORM_COLS) {
    const s = row[col] as string;
    const key = normalize(s);
    if (key === s.toLowerCase()) {
      fields.push(0);
    } else {
      fields.push(key);
      any = true;
    }
  }
  return any ? (fields as IndexNorm) : 0;
}

/**
 * 索引を作る。代表の意味の行は必ず、代表でない意味は tr に訳が1つ以上あるときだけ入れる。
 * 行の順序は slug の昇順（ASCII のバイト順。< で比べる）、同じ slug では代表が先・残りは id の昇順。
 */
export function buildIndex(words: IndexWord[]): IndexFile {
  const sorted = [...words].sort((a, b) => {
    const sa = slugOf(a.en);
    const sb = slugOf(b.en);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  });
  const rows: IndexRow[] = [];
  for (const w of sorted) {
    const slug = slugOf(w.en);
    const rep = w.senses.find((s) => s.id === w.rep) as IndexSense;
    rows.push(senseRow(slug, w.en, rep));
    const others = w.senses
      .filter((s) => s.id !== w.rep && Object.keys(s.tr).length > 0)
      .sort((a, b) => a.id - b.id);
    for (const s of others) rows.push(senseRow(slug, w.en, s));
  }
  return { version: INDEX_VERSION, langs: [...INDEX_LANGS], rows, norm: rows.map(normRow) };
}

/** 索引を書き出すバイト列。1行、空白なし、末尾改行なし、ASCII 以外を \uXXXX に置き換えない */
export function serializeIndex(index: IndexFile): Buffer {
  const ordered = { version: index.version, langs: index.langs, rows: index.rows, norm: index.norm };
  return Buffer.from(JSON.stringify(ordered), "utf8");
}

/** バイト列の SHA-256 の16進数の先頭10文字（索引のファイル名に使う） */
export function indexHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 10);
}

export function indexFileName(hash: string): string {
  return `index.${hash}.json`;
}

/** 古い索引として消してよい名前 */
export const INDEX_FILE_PATTERN = /^index\.[0-9a-f]{10}\.json$/;

/** build-data.ts が書く一時ファイルの名前（.build-data-{pid}-{16進8桁}.tmp）。10分より古いものは消し残しとして消す */
export const TEMP_FILE_PATTERN = /^\.build-data-[0-9]+-[0-9a-f]{8}\.tmp$/;

/**
 * src/generated/data-manifest.ts の中身。毎回変わる値（時刻など）は書かない。
 * 索引の形の版は src/lib/search-index.ts の INDEX_VERSION と同じ名前にしない（PR 5 で両方を import するため）
 */
export function manifestSource(fileName: string, rows: number): string {
  return [
    "// scripts/build-data.ts が作るファイル。手で直さない（git に入れない。docs/data-model.md 8.1）。",
    "",
    `export const INDEX_URL = ${JSON.stringify(`/data/${fileName}`)};`,
    `export const MANIFEST_INDEX_VERSION = ${INDEX_VERSION};`,
    `export const INDEX_ROWS = ${rows};`,
    "",
  ].join("\n");
}

/** 切り替え条件（8.4）の9割: gzip 450 KiB */
export const WARN_GZIP_BYTES = 450 * 1024;
/** ja・zh を埋めた推定で gzip がおよそ 450 KiB になる行数（8.4） */
export const WARN_ROWS = 6300;

export function gzipSize(bytes: Uint8Array): number {
  return gzipSync(bytes, { level: 9 }).length;
}

export function brotliSize(bytes: Uint8Array): number {
  return brotliCompressSync(bytes, {
    params: {
      [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
      [zlibConstants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
    },
  }).length;
}

/** 警告の文（無ければ空の配列） */
export function sizeWarnings(rows: number, gzip: number): string[] {
  const out: string[] = [];
  if (gzip > WARN_GZIP_BYTES) {
    out.push(`索引の gzip が ${gzip} バイトで ${WARN_GZIP_BYTES} バイト（450 KiB）を超えた（docs/data-model.md 8.4 の切り替え条件を確かめる）`);
  }
  if (rows > WARN_ROWS) {
    out.push(`索引の行数が ${rows} で ${WARN_ROWS} を超えた（docs/data-model.md 8.4 の切り替え条件を確かめる）`);
  }
  return out;
}

/** 検索キーが「小文字にしただけ」と違う欄の数（英語の表記と10言語ごと） */
export function normDiffCounts(index: IndexFile): Record<string, number> {
  const names = ["en", ...INDEX_LANGS];
  const counts: Record<string, number> = Object.fromEntries(names.map((n) => [n, 0]));
  for (const n of index.norm) {
    if (n === 0) continue;
    for (let i = 0; i < NORM_LENGTH; i++) if (n[i] !== 0) counts[names[i]]++;
  }
  return counts;
}

/**
 * ブラウザでの読み込みと同じ手順（JSON.parse と、norm の 0 を toLowerCase() で埋めた検索キーの表。1行ごとに11個の配列）を
 * 行い、その前後に GC してヒープの差をバイトで返す（8.4）。gc は node --expose-gc の globalThis.gc。
 */
export function measureHeap(text: string, gc: () => void): number {
  gc();
  const before = process.memoryUsage().heapUsed;
  const parsed = JSON.parse(text) as IndexFile;
  const keys: string[][] = parsed.rows.map((row, i) => {
    const n = parsed.norm[i];
    return NORM_COLS.map((col, j) => (n === 0 || n[j] === 0 ? (row[col] as string).toLowerCase() : (n[j] as string)));
  });
  gc();
  const after = process.memoryUsage().heapUsed;
  // parsed と keys を GC の後まで生かしておく
  if (keys.length !== parsed.rows.length) throw new Error("unreachable");
  return after - before;
}
