'use client';

import React from 'react';
import Image from 'next/image';
import type { Card, CardTranslation } from '@/types';
import { SUPPORTED_LANGUAGES } from '@/types';
import { AudioButton } from './AudioButton';
import { CopyButton } from './CopyButton';
import { useTranslations } from '@/hooks/useTranslations';
import { getGenderStyle } from '@/utils/genderStyles';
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

// 個別カードコンポーネントで状態を分離
const TranslationCard = React.memo(function TranslationCard({ 
  translation, 
  mode, 
  searchQuery 
}: {
  translation: CardTranslation;
  mode: string;
  searchQuery: string;
}) {
  return (
    <div 
      className="relative bg-solarized-base3 dark:bg-solarized-base03 rounded-lg transition-all duration-200 overflow-hidden border border-solarized-base2 dark:border-solarized-base02 hover:scale-[1.01] hover:shadow-md cursor-default"
    >
      {/* Gender background - spans full container */}
      <div className="absolute inset-0 opacity-40" style={getGenderStyle(translation.gender)}></div>
      
      {/* Gender symbol - background image */}
      <div className="absolute top-1/2 transform -translate-y-1/2 right-0 pointer-events-none select-none">
        <Image 
          src={`/images/gender-${translation.gender}-white.webp`}
          alt={`${translation.gender === 'm' ? 'Male' : translation.gender === 'f' ? 'Female' : 'Neuter'} gender symbol`}
          width={80}
          height={80}
          className="opacity-40"
        />
      </div>
      
      {/* Screen reader only gender info */}
      <span className="sr-only">
        性別: {translation.gender === 'm' ? '男性' : translation.gender === 'f' ? '女性' : '中性'}
      </span>
      
      {/* Main content */}
      <div className="relative p-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between w-full mb-1 gap-2 sm:gap-0">
          <div className="flex items-center space-x-3 sm:space-x-6 min-w-0 flex-1">
            <span className="text-sm font-medium text-solarized-base00 dark:text-solarized-base0 w-16 sm:w-20 flex-shrink-0">
              {SUPPORTED_LANGUAGES[translation.language as keyof typeof SUPPORTED_LANGUAGES]}
            </span>
            <span className="font-semibold text-lg text-solarized-base01 dark:text-solarized-base1 break-words">
              <HighlightedText 
                text={translation.translation} 
                query={mode === 'search' ? searchQuery : ''}
              />
            </span>
          </div>
          
          <div 
            className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto mr-16 sm:mr-16"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-8 h-8 flex justify-center items-center transform transition-transform duration-200 hover:scale-110">
              <AudioButton 
                text={translation.translation} 
                language={translation.language}
              />
            </div>
            <div className="w-8 h-8 flex justify-center items-center transform transition-transform duration-200 hover:scale-110">
              <CopyButton 
                text={translation.translation}
                label={translation.translation}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export const SearchResults = React.memo(function SearchResults({ 
  results, 
  isLoading, 
  mode = 'search',
  searchQuery = '',
  searchError = null,
  total,
  onShowMore
}: SearchResultsProps) {
  const { t } = useTranslations();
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
      
      {results.map((result, index) => (
        <div 
          key={index} 
          className="bg-solarized-base2 dark:bg-solarized-base02 rounded-lg shadow-lg border border-solarized-base1 dark:border-solarized-base01 p-6 transition-all duration-300 animate-in slide-in-from-bottom-2 fade-in"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="mb-4">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-xl font-bold text-solarized-base01 dark:text-solarized-base1">
                <HighlightedText 
                  text={result.en} 
                  query={mode === 'search' ? searchQuery : ''}
                />
              </h3>
              <div className="transform transition-transform duration-200 hover:scale-110">
                <AudioButton 
                  text={result.en} 
                  language="en"
                />
              </div>
            </div>
          </div>
          
          <div className="grid gap-3">
            {result.translations.map((translation, tIndex) => (
              <TranslationCard
                key={tIndex}
                translation={translation}
                mode={mode}
                searchQuery={searchQuery}
              />
            ))}
          </div>
        </div>
      ))}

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