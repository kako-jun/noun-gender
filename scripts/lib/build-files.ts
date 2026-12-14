// build-data.ts が索引と manifest を書き、古い索引を消す部品（docs/data-model.md 8.1）。テストから直接呼べるよう build-data.ts から分けた。
// build-data.ts は import した時点で動くので、テストはこのファイルを import する。

import { randomBytes } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { INDEX_FILE_PATTERN } from "./build-index.ts";

/** 書き込み・読み込みのエラー（Node のシステムエラー）。code は "EACCES"・"EISDIR" など */
export function isSystemError(e: unknown): e is NodeJS.ErrnoException {
  return e instanceof Error && typeof (e as NodeJS.ErrnoException).code === "string";
}

/** ENOENT（もう無い）だけを無視して fn を呼ぶ。同時に動いている別の実行が先に消したときのため */
export function ignoreENOENT(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    if (!(isSystemError(e) && e.code === "ENOENT")) throw e;
  }
}

/** 一時ファイルの名前。build-index.ts の TEMP_FILE_PATTERN に合う（.build-data-{pid}-{16進8桁}.tmp） */
export function tempFileName(): string {
  return `.build-data-${process.pid}-${randomBytes(4).toString("hex")}.tmp`;
}

/** writeAtomic() のテスト用のフック。build-data.ts は渡さない */
export type WriteAtomicHooks = {
  /** 書く先に普通のファイルがあると分かったあと、その中身を読んで比べる直前に呼ぶ */
  beforeRead?: (path: string) => void;
};

/**
 * path に bytes を書く（書いたら true）。中身が同じ普通のファイルが既にあれば書かない。一時的な名前で書いてから rename する。
 * 中身を比べる間に path が無くなっていたら（ENOENT。違うデータで同時に動いた別の実行が古い索引として消したとき）、
 * 無いものとして書く（落ちない）。
 */
export function writeAtomic(path: string, bytes: Uint8Array, hooks: WriteAtomicHooks = {}): boolean {
  if (sameFile(path, bytes, hooks)) return false;
  const tmp = join(dirname(path), tempFileName());
  try {
    writeFileSync(tmp, bytes);
    renameSync(tmp, path);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      // 一時ファイルが無ければよい
    }
    throw e;
  }
  return true;
}

/** path が普通のファイルで、中身が bytes と同じなら true。path が無い・無くなった（ENOENT）なら false */
function sameFile(path: string, bytes: Uint8Array, hooks: WriteAtomicHooks): boolean {
  try {
    if (!lstatSync(path).isFile()) return false;
    hooks.beforeRead?.(path);
    return readFileSync(path).equals(bytes);
  } catch (e) {
    if (isSystemError(e) && e.code === "ENOENT") return false;
    throw e;
  }
}

/** removeOldIndexes() のテスト用のフック。build-data.ts は渡さない */
export type RemoveOldIndexesHooks = {
  /** ディレクトリの一覧を取ったあと、1つのファイルを確かめて消す直前に呼ぶ */
  beforeRemove?: (path: string) => void;
  /** 普通のファイルだと確かめたあと、消す（unlink）直前に呼ぶ */
  beforeUnlink?: (path: string) => void;
};

/** removed: 消した古い索引の数。skipped: manifest がこの実行の索引を指していなかったので、1つも消さなかった */
export type RemoveOldIndexesResult = { removed: number; skipped: boolean };

/** build-data.ts の出力の「消した古い索引 N」。skipped なら後ろに消さなかったわけを書く（docs/data-model.md 8.1） */
export function formatRemoved(r: RemoveOldIndexesResult): string {
  return `消した古い索引 ${r.removed}${r.skipped ? "（manifest が別の実行の書いた中身に変わっていたので消さなかった）" : ""}`;
}

/**
 * outDir の中の、名前が INDEX_FILE_PATTERN に合う普通のファイルのうち keepName でないもの（古い索引）を消す。
 * シンボリックリンクとほかのファイルには触らない。もう無くなっていたファイル（ENOENT）は無視する。
 * 消す前に manifest を読み直し、この実行が書いた中身（manifestBytes）と違えば（無ければ）1つも消さない。
 * 違うデータで同時に動いた別の実行が後から manifest を書き換えていたら、その実行の索引を消さないため。
 */
export function removeOldIndexes(
  outDir: string,
  keepName: string,
  manifestPath: string,
  manifestBytes: Uint8Array,
  hooks: RemoveOldIndexesHooks = {},
): RemoveOldIndexesResult {
  let current: Buffer;
  try {
    current = readFileSync(manifestPath);
  } catch (e) {
    if (isSystemError(e) && e.code === "ENOENT") return { removed: 0, skipped: true };
    throw e;
  }
  if (!current.equals(manifestBytes)) return { removed: 0, skipped: true };
  let removed = 0;
  for (const name of readdirSync(outDir)) {
    if (name === keepName || !INDEX_FILE_PATTERN.test(name)) continue;
    const p = join(outDir, name);
    hooks.beforeRemove?.(p);
    ignoreENOENT(() => {
      if (!lstatSync(p).isFile()) return;
      hooks.beforeUnlink?.(p);
      unlinkSync(p);
      removed++;
    });
  }
  return { removed, skipped: false };
}

/** formatSummary() に渡す、build-data.ts の1回の実行の結果 */
export type BuildSummary = {
  /** 索引のパス（表示用） */
  indexPath: string;
  /** manifest のパス（表示用） */
  manifestPath: string;
  rows: number;
  words: number;
  bytes: number;
  gzip: number;
  elapsedMs: number;
  /** 書いたファイルの数（索引と manifest のうち中身が変わったもの） */
  written: number;
  removal: RemoveOldIndexesResult;
};

/** build-data.ts が標準出力に書く行（docs/data-model.md 8.4）。消さなかったとき（skipped）の注記は formatRemoved() が書く */
export function formatSummary(s: BuildSummary): string[] {
  const kib = (n: number) => (n / 1024).toFixed(1);
  return [
    `索引 ${s.indexPath}`,
    `  行数 ${s.rows}（語 ${s.words}）`,
    `  大きさ ${s.bytes} バイト（${kib(s.bytes)} KiB）、gzip ${s.gzip} バイト（${kib(s.gzip)} KiB）`,
    `  build-data の時間 ${(s.elapsedMs / 1000).toFixed(2)} 秒、書いたファイル ${s.written}（索引と manifest のうち中身が変わったもの）、${formatRemoved(s.removal)}`,
    `manifest ${s.manifestPath}`,
  ];
}
