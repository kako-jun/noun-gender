'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { type Locale } from '@/i18n/config';
import { storage } from '@/lib/storage';

// 翻訳データの型定義
type Messages = Record<string, unknown>;

interface TranslationsContextType {
  locale: Locale;
  messages: Messages;
  isLoading: boolean;
  /** 文言を一度でも読めたら true になり、そのあとは false に戻らない（言語を切り替えて読んでいるあいだも true）。
   *  文言を読む前は英語を出す包み（tr）はこれを見る。isLoading を見ると、切り替えのたびに英語が一瞬出る */
  isReady: boolean;
  changeLanguage: (newLocale: Locale) => Promise<void>;
  t: (key: string, values?: Record<string, unknown>) => string;
}

const TranslationsContext = createContext<TranslationsContextType | null>(null);

export function TranslationsProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('en');
  const [messages, setMessages] = useState<Messages>({});
  const [isLoading, setIsLoading] = useState(true);
  // サーバーで作るときとブラウザの最初の描画では false（静的な HTML と一致させる）
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const loadInitialLocale = async () => {
      try {
        const savedLocale = storage.read().locale as Locale;
        const targetLocale = savedLocale || detectBrowserLocale() || 'en';
        
        const response = await fetch(`/messages/${targetLocale}.json`);
        if (response.ok) {
          const loadedMessages = await response.json() as Record<string, unknown>;
          setMessages(loadedMessages);
          setLocale(targetLocale);
          setIsReady(true);
        } else {
          const enResponse = await fetch('/messages/en.json');
          const enMessages = await enResponse.json() as Record<string, unknown>;
          setMessages(enMessages);
          setLocale('en');
          setIsReady(true);
        }
      } catch (error) {
        console.error('Failed to load translations:', error);
        setMessages({});
        setLocale('en');
      } finally {
        setIsLoading(false);
      }
    };
    
    loadInitialLocale();
  }, []);

  const detectBrowserLocale = (): Locale | null => {
    const validLocales: Locale[] = ['en', 'ja', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi', 'zh'];
    const browserLang = navigator.language.split('-')[0] as Locale;
    return validLocales.includes(browserLang) ? browserLang : null;
  };

  const changeLanguage = async (newLocale: Locale) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/messages/${newLocale}.json`);

      if (response.ok) {
        const newMessages = await response.json() as Record<string, unknown>;
        setMessages(newMessages);
        setLocale(newLocale);
        setIsReady(true);
        storage.write({ locale: newLocale });
        console.log('Language changed to:', newLocale);
      } else {
        console.error('Failed to load language:', response.status, response.statusText);
      }
    } catch (error) {
      console.error('Network error changing language:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 翻訳関数
  const t = (key: string, values?: Record<string, unknown>): string => {
    const keys = key.split('.');
    let result: unknown = messages;
    
    for (const k of keys) {
      if (result && typeof result === 'object' && k in result) {
        result = (result as Record<string, unknown>)[k];
      } else {
        result = undefined;
        break;
      }
    }
    
    if (typeof result !== 'string') {
      return key; // キーが見つからない場合はキー自体を返す
    }
    
    // プレースホルダーを置換
    if (values) {
      return result.replace(/\{(\w+)\}/g, (match: string, placeholder: string) => {
        return values[placeholder]?.toString() || match;
      });
    }
    
    return result;
  };

  return (
    <TranslationsContext.Provider value={{
      locale,
      messages,
      isLoading,
      isReady,
      changeLanguage,
      t
    }}>
      {children}
    </TranslationsContext.Provider>
  );
}

export function useTranslations() {
  const context = useContext(TranslationsContext);
  if (!context) {
    throw new Error('useTranslations must be used within a TranslationsProvider');
  }
  return context;
}