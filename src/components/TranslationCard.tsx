'use client';

// 訳の1行（言語・訳語・性・音声・コピー）。検索・一覧のカード（SearchResults.tsx）と語ページ（WordPageClient.tsx）の両方が使う
// （docs/data-model.md 10章の 92.、docs/ui-spec.md）。性が m・f・n なら今の色と画像、mf（通性）は無彩色に ⚥ と「通性」、
// de・ru の性の無い複数形（gender: null）は無彩色で記号を出さない。複数形だけの名詞は訳語の横に「複数形のみ」。
// 色や画像の作り込みは #9。索引の部品（index-table.ts・search.ts）は型だけを使う（語ページから索引に届かないように。AW-06）。

import React from 'react';
import Image from 'next/image';
import type { CardTranslation } from '@/types';
import { SUPPORTED_LANGUAGES } from '@/types';
import { AudioButton } from './AudioButton';
import { CopyButton } from './CopyButton';
import { useTranslations } from '@/hooks/useTranslations';
import { getGenderStyle, getGenderSymbol } from '@/utils/genderStyles';
import { HighlightedText } from '@/utils/textHighlight';

/** 性の名前の文言のキーと、文言を読む前の英語（gender: null は性の名前を出さない） */
function genderKey(gender: CardTranslation['gender']): [key: string, fallback: string] | null {
  switch (gender) {
    case 'm': return ['gender.masculine', 'Masculine'];
    case 'f': return ['gender.feminine', 'Feminine'];
    case 'n': return ['gender.neuter', 'Neuter'];
    case 'mf': return ['gender.common', 'Common'];
    default: return null;
  }
}

export const TranslationCard = React.memo(function TranslationCard({
  translation,
  query = '',
  large = false,
}: {
  translation: CardTranslation;
  /** 検索語（当たった所を強調する。一覧と語ページでは空） */
  query?: string;
  /** 語ページの大きな文字 */
  large?: boolean;
}) {
  const { t, isLoading } = useTranslations();
  // 文言を読むまでは英語（語ページの静的な HTML にキーの文字列が入らないように）
  const tr = (key: string, fallback: string) => (isLoading ? fallback : t(key));
  const { gender, pluralOnly } = translation;
  const key = genderKey(gender);
  const hasImage = gender === 'm' || gender === 'f' || gender === 'n';

  return (
    <div className="relative bg-solarized-base3 dark:bg-solarized-base03 rounded-lg transition-all duration-200 overflow-hidden border border-solarized-base2 dark:border-solarized-base02 hover:scale-[1.01] hover:shadow-md cursor-default">
      {/* 性の背景 */}
      <div className="absolute inset-0 opacity-40" style={getGenderStyle(gender)}></div>

      {/* 性の記号（m・f・n は画像、mf は ⚥、性の無い複数形は出さない） */}
      {hasImage && (
        <div className="absolute top-1/2 transform -translate-y-1/2 right-0 pointer-events-none select-none">
          <Image
            src={`/images/gender-${gender}-white.webp`}
            alt=""
            width={80}
            height={80}
            className="opacity-40"
          />
        </div>
      )}
      {gender === 'mf' && (
        <div className="absolute top-1/2 transform -translate-y-1/2 right-4 pointer-events-none select-none" aria-hidden="true">
          <span className="text-5xl font-bold text-white opacity-40">{getGenderSymbol(gender)}</span>
        </div>
      )}

      <div className={`relative ${large ? 'p-4' : 'p-3'}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between w-full mb-1 gap-2 sm:gap-0">
          <div className="flex items-center space-x-3 sm:space-x-6 min-w-0 flex-1">
            <span className="text-sm font-medium text-solarized-base00 dark:text-solarized-base0 w-16 sm:w-20 flex-shrink-0">
              {SUPPORTED_LANGUAGES[translation.language]}
            </span>
            <span className={`font-semibold ${large ? 'text-xl' : 'text-lg'} text-solarized-base01 dark:text-solarized-base1 break-words`}>
              <HighlightedText text={translation.translation} query={query} />
            </span>
            {/* 通性と複数形だけは文字でも出す（ほかの性は背景と記号で分かる。読み上げには下の sr-only） */}
            {gender === 'mf' && (
              <span className="text-xs text-solarized-base00 dark:text-solarized-base0 flex-shrink-0">{tr('gender.common', 'Common')}</span>
            )}
            {pluralOnly && (
              <span className="text-xs text-solarized-base00 dark:text-solarized-base0 flex-shrink-0">{tr('gender.pluralOnly', 'plural only')}</span>
            )}
          </div>

          {/* 読み上げ用の性 */}
          {key && gender !== 'mf' && <span className="sr-only">{tr(key[0], key[1])}</span>}

          <div
            className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto mr-16 sm:mr-16"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-8 h-8 flex justify-center items-center transform transition-transform duration-200 hover:scale-110">
              <AudioButton text={translation.translation} language={translation.language} />
            </div>
            <div className="w-8 h-8 flex justify-center items-center transform transition-transform duration-200 hover:scale-110">
              <CopyButton text={translation.translation} label={translation.translation} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
