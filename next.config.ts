import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // NEXT_OUTPUT=export のときだけ静的ファイルだけを書き出す（out/）。切り替えるかは PR 7 で決める（docs/data-model.md 8.4）。
  // 既定は OpenNext（@opennextjs/cloudflare）で Cloudflare Workers に載せる形
  ...(process.env.NEXT_OUTPUT === 'export' ? { output: 'export' as const } : {}),
  images: {
    unoptimized: true,
  },
  // 語ファイル data/words/ はビルドのとき（語ページの静的生成と sitemap）だけ読む。
  // Next のファイル追跡が拾うと、OpenNext の Worker のバンドルに 4,592 個の語ファイルが入るので外す
  outputFileTracingExcludes: {
    '/**': ['./data/words/**'],
  },
};

export default nextConfig;
