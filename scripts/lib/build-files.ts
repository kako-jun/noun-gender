// build-data.ts がファイルを消す部品（docs/data-model.md 8.1）。テストから直接呼べるよう build-data.ts から分けた。
// build-data.ts は import した時点で動くので、テストはこのファイルを import する。

import { lstatSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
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

/** removeOldIndexes() のテスト用のフック。build-data.ts は渡さない */
export type RemoveOldIndexesHooks = {
  /** ディレクトリの一覧を取ったあと、1つのファイルを確かめて消す直前に呼ぶ */
  beforeRemove?: (path: string) => void;
};

/** removed: 消した古い索引の数。skipped: manifest がこの実行の索引を指していなかったので、1つも消さなかった */
export type RemoveOldIndexesResult = { removed: number; skipped: boolean };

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
      unlinkSync(p);
      removed++;
    });
  }
  return { removed, skipped: false };
}
