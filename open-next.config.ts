import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// ビルドで作ったページ（語ページ /word/{slug} など）を Worker の静的ファイル（assets）から返す。
// 既定（incremental cache なし）では Worker が毎回描き直し、ビルドのときだけ読める data/words/ を読めずに落ちる。
// 再検証（ISR）はしない（読み出し専用のキャッシュ）。
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
