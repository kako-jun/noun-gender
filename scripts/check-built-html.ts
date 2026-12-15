// next build が作った静的な HTML（.next/server/app/）を調べる（PR 6。レビュー 1 の S1）。npm run build のあとに動かす。
// ソースの文字を見るテスト（app-wiring.test.ts）では分からない、本物の出力の決まりを確かめる。
//   1. どのページにも、文言のキー（public/messages/en.json の a.b の形）がそのまま見える文字や属性の値として出ていない
//      （文言を読む前は英語を出す。docs/data-model.md 8.4）。<script>・<style> の中身は見える文字ではないので除く
//      （RSC のデータなどにキーの文字列だけの値があっても数えない。<script> のタグ自身の属性は見る）。
//   2. 語ページ（word/{slug}.html）ごとに、意味の <section id="s{id}"> の id の集まりが語ファイルの意味の id と同じ。
//      消した意味の <span id="s{id}"> の集まりが retired のうち今の意味に無い id と同じ。★は意味が2つ以上の語だけで、
//      代表の意味の <section> の中に1つ（10章の 95.・97.・99.）。
//
//   node scripts/check-built-html.ts [--app DIR] [--words DIR] [--messages FILE]
//
// 既定のパスはリポジトリの根から: --app .next/server/app、--words data/words、--messages public/messages/en.json。
// 終了コード: 0 問題なし／1 問題がある（全部を出してから止める）／2 動かせない（引数の誤り・ディレクトリが無い）。

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** JSON の葉のキーを a.b の形で（配列はたどらない） */
export function messageKeys(o: unknown, pre = ""): string[] {
  if (o !== null && typeof o === "object" && !Array.isArray(o)) {
    return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => messageKeys(v, pre ? `${pre}.${k}` : k));
  }
  return [pre];
}

/** HTML のうち、見える文字（タグの間の文字。前後の空白は除く。<script>・<style> の中身は除く）と属性の値がキーそのものの所 */
export function rawKeyHits(html: string, keys: ReadonlySet<string>): string[] {
  const hits: string[] = [];
  // <script>・<style> の中身を空にする（開きタグと閉じタグは残すので、タグ自身の属性は下で見る）
  html = html.replace(/(<(script|style)\b[^<>]*>)[\s\S]*?(<\/\2\s*>)/gi, "$1$3");
  for (const m of html.matchAll(/>([^<>]+)</g)) {
    const text = m[1].trim();
    if (keys.has(text)) hits.push(`文字 ${text}`);
  }
  for (const m of html.matchAll(/<[a-zA-Z][^<>]*>/g)) {
    for (const a of m[0].matchAll(/\s([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = a[2] ?? a[3];
      if (keys.has(value.trim())) hits.push(`属性 ${a[1]}="${value}"`);
    }
  }
  return hits;
}

type WordFile = { rep: number; senses: { id: number }[]; retired?: { id: number }[] };

/** 語ページの HTML の、意味の場所と★が語ファイルと合うか。問題の文を返す */
export function wordPageProblems(html: string, word: WordFile): string[] {
  const out: string[] = [];
  const sort = (a: number[]) => [...a].sort((x, y) => x - y);
  const live = sort([...new Set(word.senses.map((s) => s.id))]);
  const sections = [...html.matchAll(/<section\b[^>]*\sid="s(\d+)"[^>]*>/g)];
  const got = sort(sections.map((m) => Number(m[1])));
  if (JSON.stringify(got) !== JSON.stringify(live)) out.push(`<section id="s…"> が ${JSON.stringify(got)}（意味の id は ${JSON.stringify(live)}）`);
  const retired = sort([...new Set((word.retired ?? []).map((r) => r.id))].filter((id) => !live.includes(id)));
  const spans = sort([...html.matchAll(/<span\b[^>]*\sid="s(\d+)"[^>]*>/g)].map((m) => Number(m[1])));
  if (JSON.stringify(spans) !== JSON.stringify(retired)) out.push(`消した意味の <span id="s…"> が ${JSON.stringify(spans)}（${JSON.stringify(retired)} のはず）`);
  const stars = html.split("★").length - 1;
  const want = live.length >= 2 ? 1 : 0;
  if (stars !== want) out.push(`★が ${stars} 個（${want} 個のはず）`);
  if (want === 1) {
    const at = sections.find((m) => Number(m[1]) === word.rep);
    const end = at === undefined ? -1 : html.indexOf("</section>", at.index);
    if (at === undefined || end < 0 || !html.slice(at.index, end).includes("★")) out.push(`★が代表の意味 s${word.rep} の <section> の中に無い`);
  }
  return out;
}

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (name.endsWith(".html")) out.push(p);
  }
  return out.sort();
}

function main(argv: string[]): number {
  const opts: Record<string, string> = { app: ".next/server/app", words: "data/words", messages: "public/messages/en.json" };
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.replace(/^--/, "");
    if (!argv[i]?.startsWith("--") || !Object.hasOwn(opts, name) || argv[i + 1] === undefined) {
      console.error(`引数の誤り: ${argv.slice(i).join(" ")}（--app DIR・--words DIR・--messages FILE）`);
      return 2;
    }
    opts[name] = argv[i + 1];
  }
  const root = resolve(fileURLToPath(import.meta.url), "..", "..");
  const app = resolve(root, opts.app);
  const words = resolve(root, opts.words);
  const messages = resolve(root, opts.messages);
  for (const p of [app, words, messages]) {
    if (!existsSync(p)) {
      console.error(`${relative(root, p)} が無い（next build のあとに動かす）`);
      return 2;
    }
  }
  const keys = new Set(messageKeys(JSON.parse(readFileSync(messages, "utf8"))));
  const problems: string[] = [];
  const pages = htmlFiles(app);
  for (const f of pages) {
    for (const h of rawKeyHits(readFileSync(f, "utf8"), keys)) problems.push(`${relative(root, f)}: 文言のキーがそのまま出ている（${h}）`);
  }
  const wordDir = join(app, "word");
  const wordPages = existsSync(wordDir) ? readdirSync(wordDir).filter((n) => n.endsWith(".html")) : [];
  let wordFiles = 0;
  let multi = 0;
  for (const sub of readdirSync(words, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    for (const name of readdirSync(join(words, sub.name)).filter((n) => n.endsWith(".json")).sort()) {
      wordFiles++;
      const slug = basename(name, ".json");
      const page = join(wordDir, `${slug}.html`);
      if (!existsSync(page)) {
        problems.push(`${relative(root, page)} が無い`);
        continue;
      }
      const word = JSON.parse(readFileSync(join(words, sub.name, name), "utf8")) as WordFile;
      if (new Set(word.senses.map((s) => s.id)).size >= 2) multi++;
      for (const p of wordPageProblems(readFileSync(page, "utf8"), word)) problems.push(`${relative(root, page)}: ${p}`);
    }
  }
  if (wordFiles === 0 || wordPages.length !== wordFiles) problems.push(`語ページが ${wordPages.length} 個（語ファイルは ${wordFiles} 個）`);
  for (const p of problems) console.error(p);
  console.log(`HTML ${pages.length} 個、語ページ ${wordPages.length} 個（意味が2つ以上 ${multi}）、文言のキー ${keys.size} 個、問題 ${problems.length} 件`);
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
