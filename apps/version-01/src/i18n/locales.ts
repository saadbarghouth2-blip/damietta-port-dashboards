export type LocaleCode = 'ar' | 'en' | 'fr' | 'es' | 'de' | 'zh' | 'ru' | 'tr' | 'it' | 'pt' | 'hi' | 'ja';

export type LocaleInfo = {
  code: LocaleCode;
  nativeName: string;
  englishName: string;
  intl: string;
  dir: 'rtl' | 'ltr';
};

export const defaultLocale: LocaleCode = 'ar';

export const locales: LocaleInfo[] = [
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', intl: 'ar-EG', dir: 'rtl' },
  { code: 'en', nativeName: 'English', englishName: 'English', intl: 'en-US', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', intl: 'fr-FR', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', intl: 'es-ES', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', intl: 'de-DE', dir: 'ltr' },
  { code: 'zh', nativeName: '中文', englishName: 'Chinese', intl: 'zh-CN', dir: 'ltr' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', intl: 'ru-RU', dir: 'ltr' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', intl: 'tr-TR', dir: 'ltr' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', intl: 'it-IT', dir: 'ltr' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', intl: 'pt-PT', dir: 'ltr' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', intl: 'hi-IN', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', intl: 'ja-JP', dir: 'ltr' }
];

export const localeByCode = Object.fromEntries(locales.map((locale) => [locale.code, locale])) as Record<LocaleCode, LocaleInfo>;

export function isLocaleCode(value: string): value is LocaleCode {
  return value in localeByCode;
}
