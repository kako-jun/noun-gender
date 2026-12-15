'use client';

import React from 'react';
import Link from 'next/link';
import type { Card } from '@/types';
import { wordHref } from '@/lib/search';
import { labelFor } from '@/lib/word-view';
import { AudioButton } from './AudioButton';
import { TranslationCard } from './TranslationCard';
import { useTranslations } from '@/hooks/useTranslations';
import { HighlightedText } from '@/utils/textHighlight';
import { Button } from './ui/Button';

interface SearchResultsProps {
  results: Card[];
  isLoading: boolean;
  mode?: 'browse' | 'search';
  searchQuery?: string;
  searchError?: string | null;
  /** 検索で当たった語の全体の数（results は上位の一部） */
  total?: number;
  /** 「もっと見る」を押したとき（検索だけ） */
  onShowMore?: () => void;
}

export const SearchResults = React.memo(function SearchResults({ 
  results, 
  isLoading, 
  mode = 'search',
  searchQuery = '',
  searchError = null,
  total,
  onShowMore
}: SearchResultsProps) {
  const { t, locale, isLoading: translationsLoading } = useTranslations();
  // 文言を読む前は英語（キーの文字列を出さない。語ページ・TranslationCard と同じ）
  const tr = (key: string, fallback: string) => (translationsLoading ? fallback : t(key));
  const totalCount = total ?? results.length;

  // 検索モードで検索クエリがない場合は何も表示しない
  if (mode === 'search' && !searchQuery?.trim()) {
    return null;
  }

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-8 space-x-1">
        <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0s' }}></div>
        <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0.3s' }}></div>
        <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0.6s' }}></div>
      </div>
    );
  }

  if (!results || results.length === 0) {
    // 初回ロード中かどうかをisLoadingで判定
    if (isLoading) {
      return (
        <div className="flex justify-center items-center py-8 space-x-1">
          <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0s' }}></div>
          <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0.3s' }}></div>
          <div className="w-1.5 h-1.5 bg-solarized-base01 dark:bg-solarized-base0 rounded-full animate-pulse" style={{ animationDuration: '1.5s', animationDelay: '0.6s' }}></div>
        </div>
      );
    }
    
    // エラーメッセージがある場合
    if (searchError) {
      return (
        <div className="text-center py-8">
          <div className="bg-solarized-red/10 border border-solarized-red/30 rounded-lg p-4 mb-4">
            <h3 className="font-semibold text-solarized-red dark:text-red-400 mb-2">
              {t('search.networkError')}
            </h3>
            <p className="text-solarized-base00 dark:text-solarized-base0">
              {searchError}
            </p>
          </div>
          <p className="text-sm text-solarized-base00 dark:text-solarized-base0">
            {t('search.networkErrorMessage')}
          </p>
        </div>
      );
    }
    
    return (
      <div className="text-center py-8 text-stone-500 dark:text-stone-400">
        <p className="whitespace-pre-line">{t('search.noResultsFound')}</p>
      </div>
    );
  }


  return (
    <div className="space-y-4">
      {mode === 'search' && (
        <p className="text-sm text-solarized-base00 dark:text-solarized-base0 animate-in fade-in duration-300">{t('search.resultsFound', { count: totalCount })}</p>
      )}
      
      {results.map((result, index) => {
        // UI の言語が ja・zh で行に見出し訳があれば、英語の見出しの下に出す（語ページの意味の見出しと同じ規則 labelFor()。docs/data-model.md 10章の 96.）
        const label = labelFor(locale, result.ja, result.zh);
        return (
        <div 
          key={`${result.slug}#${result.id}`} 
          className="bg-solarized-base2 dark:bg-solarized-base02 rounded-lg shadow-lg border border-solarized-base1 dark:border-solarized-base01 p-6 transition-all duration-300 animate-in slide-in-from-bottom-2 fade-in"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="mb-4">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-xl font-bold text-solarized-base01 dark:text-solarized-base1">
                {/* 語ページへ（代表でない意味は #s{id}）。50枚の先読みを避けて prefetch={false}（10章の 94.） */}
                <Link href={wordHref(result.slug, result.id, result.rep)} prefetch={false} className="hover:text-solarized-blue hover:underline">
                  <HighlightedText 
                    text={result.en} 
                    query={mode === 'search' ? searchQuery : ''}
                  />
                </Link>
              </h3>
              {/* 代表でない意味に当たったときの印（意味の番号は出さない。10章の 93.） */}
              {!result.rep && (
                <span className="text-xs text-solarized-base00 dark:text-solarized-base0 border border-solarized-base1 dark:border-solarized-base01 rounded-full px-2 py-0.5">
                  {tr('search.otherSense', 'other sense')}
                </span>
              )}
              <div className="transform transition-transform duration-200 hover:scale-110">
                <AudioButton 
                  text={result.en} 
                  language="en"
                />
              </div>
            </div>
            {label && (
              <p className="text-solarized-base00 dark:text-solarized-base0">{label}</p>
            )}
          </div>
          
          <div className="grid gap-3">
            {result.translations.map((translation, tIndex) => (
              <TranslationCard
                key={tIndex}
                translation={translation}
                query={mode === 'search' ? searchQuery : ''}
              />
            ))}
          </div>
        </div>
        );
      })}

      {/* 上位50件のあとに「もっと見る」（押すたびに50件ずつ増やす。docs/data-model.md 8.3） */}
      {mode === 'search' && onShowMore && results.length < totalCount && (
        <div className="flex justify-center pt-2">
          <Button type="button" variant="secondary" size="md" onClick={onShowMore}>
            {t('search.showMore')}
          </Button>
        </div>
      )}
    </div>
  );
});