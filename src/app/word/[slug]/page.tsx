import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { listSlugs, readWord, wordMetadata } from '@/lib/data';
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

  return wordMetadata(word);
}

export default async function WordPage({ params }: Props) {
  const { slug } = await params;
  const word = readWord(slug);

  if (!word) {
    notFound();
  }

  return <WordPageClient word={word} />;
}
