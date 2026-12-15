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
