import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
