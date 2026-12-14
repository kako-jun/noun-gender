import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { headingOf, listSlugs, readWord, repSense } from '@/lib/data';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '@/types';
import WordPageClient from './WordPageClient';

interface Props {
  params: Promise<{ slug: string }>;
}

// 全部の語のページをビルドで作る。知らない slug はビルドで作った 404
export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  return listSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const word = readWord(slug);

  if (!word) {
    return {
      title: 'Word Not Found - Noun Gender',
    };
  }

  const heading = headingOf(word);
  const rep = repSense(word);
  // 今の D1 と同じく、性が m・f・n の訳だけ
  const translations = (Object.keys(SUPPORTED_LANGUAGES) as LanguageCode[]).flatMap((lang) => {
    const t = rep.tr[lang];
    return t && (t.gender === 'm' || t.gender === 'f' || t.gender === 'n') ? [{ language: lang, translation: t.word }] : [];
  });
  const languages = translations.map((t) => t.language.toUpperCase()).join(', ');
  const description = rep.gloss_en
    ? `${heading}: ${rep.gloss_en}. Gender info in ${languages}.`
    : `Find the gender of "${heading}" in ${languages}.`;

  return {
    title: `${heading} - Noun Gender`,
    description,
    keywords: [
      heading,
      'noun gender',
      ...translations.map((t) => t.translation),
      ...translations.map((t) => `${t.language} gender`),
    ],
    openGraph: {
      title: `${heading} - Noun Gender`,
      description,
      url: `https://noun-gender.llll-ll.com/word/${slug}`,
    },
  };
}

export default async function WordPage({ params }: Props) {
  const { slug } = await params;
  const word = readWord(slug);

  if (!word) {
    notFound();
  }

  return <WordPageClient word={word} />;
}
