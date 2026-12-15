'use client';

import { useState } from 'react';
import { Globe } from 'lucide-react';
import { locales, localeNames, localeFlags, type Locale } from '@/i18n/config';
import { useTranslations } from '@/hooks/useTranslations';

export function LanguageSwitcher() {
  const { locale: currentLocale, changeLanguage, isLoading, isReady, t } = useTranslations();
  const [isOpen, setIsOpen] = useState(false);
  // 文言を読む前は英語（静的な HTML にキーの文字列を出さない）
  const tr = (key: string, fallback: string) => (isReady ? t(key) : fallback);

  const handleLanguageChange = async (locale: Locale) => {
    setIsOpen(false);
    await changeLanguage(locale);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="
          p-2 rounded-full transition-all duration-300 transform hover:scale-110
          bg-solarized-base3 hover:bg-solarized-base1 shadow-md hover:shadow-lg border border-solarized-base1
          dark:bg-solarized-base03 dark:hover:bg-solarized-base01 dark:border-solarized-base01
          text-solarized-base01 hover:text-solarized-base3 dark:text-solarized-base1 dark:hover:text-solarized-base03
          flex items-center space-x-1
        "
        title={tr('common.changeLanguage', 'Change language')}
      >
        <Globe className="w-4 h-4" />
      </button>

      {isOpen && (
        <>
          {/* オーバーレイ */}
          <div 
            className="fixed inset-0 z-40" 
            onClick={() => setIsOpen(false)}
          />
          
          {/* ドロップダウンメニュー */}
          <div className="absolute top-full right-0 mt-1 z-50 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 min-w-48">
            <div className="py-1">
              {locales.map((locale) => (
                <button
                  key={locale}
                  onClick={() => handleLanguageChange(locale)}
                  disabled={isLoading}
                  className={`
                    w-full px-3 py-2 text-left flex items-center space-x-2 transition-colors
                    ${currentLocale === locale 
                      ? 'bg-solarized-blue text-white' 
                      : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                    }
                  `}
                >
                  <span className="text-lg">{localeFlags[locale]}</span>
                  <span className={`text-sm ${currentLocale === locale ? 'text-white' : 'text-gray-800 dark:text-gray-200'}`}>
                    {localeNames[locale]}
                  </span>
                  {currentLocale === locale && (
                    <span className="ml-auto text-white text-xs">✓</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}