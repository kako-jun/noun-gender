import { MetadataRoute } from 'next'
import { listSlugs } from '@/lib/data'

// ビルドで1回だけ作る（NEXT_OUTPUT=export の output: 'export' でも要る）
export const dynamic = 'force-static'

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://noun-gender.llll-ll.com'

  return [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${baseUrl}/search`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/quiz`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    // 全部の語のページ（lastModified は書かない。語ファイルの更新日をビルドで知る方法が無いため）
    ...listSlugs().map((slug) => ({
      url: `${baseUrl}/word/${slug}`,
    })),
  ]
}
