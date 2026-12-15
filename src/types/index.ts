// 画面の型。検索・一覧のカードの形は src/lib/index-table.ts（索引から作る）、語ファイルの形は src/types/word.ts（schema から作る）
export type { Card, CardTranslation, TranslationGender } from '@/lib/index-table';

// Language codes
export type LanguageCode = 'ar' | 'fr' | 'de' | 'hi' | 'it' | 'pt' | 'ru' | 'es';

export const SUPPORTED_LANGUAGES: Record<LanguageCode, string> = {
  ar: 'Arabic',
  fr: 'French', 
  de: 'German',
  hi: 'Hindi',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  es: 'Spanish',
};

/** 見出し訳だけを持つ言語（検索で見出し訳を探すボタンにだけ使う。カード・一覧・クイズには出ない。docs/data-model.md 10章の 102.） */
export type LabelLanguageCode = 'ja' | 'zh';

export const LABEL_LANGUAGES: Record<LabelLanguageCode, string> = {
  ja: 'Japanese',
  zh: 'Chinese',
};
