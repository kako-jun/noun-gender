'use client';

import { useRouter } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { VoiceSelector } from '@/components/VoiceSelector';
import { Footer } from '@/components/Footer';
import { ScrollToTop } from '@/components/ScrollToTop';
import { TranslationCard } from '@/components/TranslationCard';
import { useTranslations } from '@/hooks/useTranslations';
import {
  hasLegacy,
  headingOf,
  orderedSenses,
  retiredAnchors,
  senseForm,
  senseHeading,
  senseTranslations,
  showRepMark,
} from '@/lib/word-view';
import type { Word } from '@/types/word';
import { Info, ArrowLeft } from 'lucide-react';

interface Props {
  word: Word;
}

export default function WordPageClient({ word }: Props) {
  const router = useRouter();
  const { t, locale, isLoading: translationsLoading } = useTranslations();
  // 文言を読むまでは英語（静的な HTML には英語が入る）
  const tr = (key: string, fallback: string) => (translationsLoading ? fallback : t(key));

  // 意味は代表の意味が先、残りは id の昇順（docs/data-model.md 10章の 95.）。番号はこの並びの順
  const heading = headingOf(word);
  const senses = orderedSenses(word);
  const repMark = showRepMark(word);
  const anchors = retiredAnchors(word);
  const legacy = hasLegacy(word);

  return (
    <div className="min-h-screen flex flex-col bg-solarized-base3 dark:bg-solarized-base03 transition-colors">
      {/* Header */}
      <header className="bg-solarized-base2 dark:bg-solarized-base02 border-b border-solarized-base1 dark:border-solarized-base01 relative">
        <div className="absolute top-4 left-4">
          <VoiceSelector onVoiceGenderChange={() => {}} />
        </div>

        <div className="absolute top-4 right-4 flex space-x-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>

        <div className="container mx-auto px-4 py-6">
          <div className="text-center">
            <h1 className="text-4xl font-bold mb-2 text-stone-800 dark:text-stone-100">
              <button
                onClick={() => router.push('/')}
                className="hover:text-solarized-blue transition-colors cursor-pointer"
              >
                Noun Gender
              </button>
            </h1>
            <p className="text-lg text-stone-600 dark:text-stone-300 mb-3">
              {translationsLoading ? 'Master noun genders across languages' : t('header.subtitle')}
              <span className="mx-2 text-stone-500 dark:text-stone-400">|</span>
              <a
                href="/about"
                className="inline-flex items-center space-x-1 text-sm text-stone-500 dark:text-stone-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                <Info className="w-3 h-3" />
                <span>About</span>
              </a>
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 container mx-auto px-4 py-8">
        {/* Back button */}
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 mb-6 text-solarized-base00 dark:text-solarized-base0 hover:text-solarized-blue transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{tr('common.back', 'Back')}</span>
        </button>

        {/* Word Header */}
        <div className="bg-solarized-base2 dark:bg-solarized-base02 rounded-lg p-6 mb-6">
          <h2 className="text-3xl font-bold text-solarized-base01 dark:text-solarized-base1">
            {heading}
          </h2>
        </div>

        {/* 訳が旧データのままなら1行だけ注記（10章の 100.） */}
        {legacy && (
          <p className="mb-6 text-sm text-solarized-base00 dark:text-solarized-base0">
            {tr('word.legacyNote', 'The translations of this word were moved from the old data and have not been checked yet.')}
          </p>
        )}

        {/* 消した意味でまとめ先の無い id は一覧の先頭へ（古いリンク #s{id} のため。10章の 99.） */}
        {anchors.top.map((id) => (
          <span key={`retired-${id}`} id={`s${id}`} />
        ))}

        {/* Senses */}
        <div className="space-y-10">
          {senses.map((sense, index) => {
            const { heading: senseTitle, gloss } = senseHeading(sense, locale);
            const form = senseForm(word, sense);
            const translations = senseTranslations(sense);
            return (
              <section key={sense.id} id={`s${sense.id}`} className="scroll-mt-4">
                {(anchors.into[sense.id] ?? []).map((id) => (
                  <span key={`retired-${id}`} id={`s${id}`} />
                ))}
                <div className="mb-4">
                  <div className="flex items-baseline gap-2 text-solarized-base00 dark:text-solarized-base0">
                    <span className="font-semibold">{index + 1}.</span>
                    {form && <span className="font-semibold text-solarized-base01 dark:text-solarized-base1">{form}</span>}
                    {repMark && sense.id === word.rep && (
                      // ★は読み上げない（aria-hidden）。読み上げは sr-only の文だけ、マウスの説明は★の title（同じ文を2回読ませない）
                      <span className="text-sm text-solarized-yellow">
                        <span aria-hidden="true" title={tr('word.representative', 'Main sense')}>★</span>
                        <span className="sr-only">{tr('word.representative', 'Main sense')}</span>
                      </span>
                    )}
                  </div>
                  <h3 className="text-xl font-semibold text-solarized-base01 dark:text-solarized-base1">
                    {senseTitle}
                  </h3>
                  {gloss && (
                    <p className="text-solarized-base00 dark:text-solarized-base0">{gloss}</p>
                  )}
                </div>

                {/* Translations（8言語。mf と複数形も） */}
                {translations.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="sr-only">{tr('word.translations', 'Translations')}</h4>
                    {translations.map((translation) => (
                      <TranslationCard key={translation.language} translation={translation} large />
                    ))}
                  </div>
                )}

                {/* Example（例文の訳はまだ出さない） */}
                {sense.example_en && (
                  <div className="mt-4">
                    <h4 className="text-sm font-semibold text-solarized-base01 dark:text-solarized-base1 mb-2">
                      {tr('word.example', 'Example')}
                    </h4>
                    <div className="bg-solarized-base2 dark:bg-solarized-base02 rounded-lg p-4">
                      <p className="text-solarized-base01 dark:text-solarized-base1">{sense.example_en}</p>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* 意味の候補（未整理）。意味の後ろに小さく（10章の 98.） */}
        {word.draft_senses.length > 0 && (
          <div className="mt-10 text-sm text-solarized-base00 dark:text-solarized-base0">
            <h3 className="font-semibold mb-2">
              {tr('word.senseCandidates', 'Sense candidates')} ({tr('word.unsorted', 'unsorted')})
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              {word.draft_senses.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Navigation to search/browse */}
        <div className="mt-8 flex flex-wrap gap-4">
          <button
            onClick={() => router.push('/search')}
            className="px-6 py-2 bg-solarized-blue text-white rounded-lg hover:bg-solarized-blue/80 transition-colors"
          >
            {tr('tabs.search', 'Search')}
          </button>
          <button
            onClick={() => router.push('/browse')}
            className="px-6 py-2 bg-solarized-base1 text-solarized-base3 dark:bg-solarized-base01 dark:text-solarized-base03 rounded-lg hover:opacity-80 transition-colors"
          >
            {tr('tabs.browse', 'Browse A-Z')}
          </button>
        </div>
      </main>

      <ScrollToTop />
      <Footer />
    </div>
  );
}
