import { createContext, startTransition, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { translateDataValue } from './dataDictionary';
import { messages, type MessageKey } from './messages';
import { defaultLocale, isLocaleCode, localeByCode, locales, type LocaleCode } from './locales';

const storageKey = 'damietta-dashboard-locale';

type Params = Record<string, string | number>;

export type Formatters = {
  number: (value: unknown, digits?: number) => string;
  area: (value: unknown) => string;
  length: (value: unknown) => string;
  delta: (value: number) => string;
  text: (value: unknown) => string;
};

type I18nContextValue = {
  locale: LocaleCode;
  dir: 'rtl' | 'ltr';
  setLocale: (locale: LocaleCode) => void;
  t: (key: MessageKey, params?: Params) => string;
  td: (value: unknown, fallback?: unknown) => string;
  format: Formatters;
  localeOptions: { value: LocaleCode; label: string }[];
};

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLocale(): LocaleCode {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored && isLocaleCode(stored)) return stored;
  } catch {
    // Keep Arabic as the stable default when storage is unavailable.
  }
  return defaultLocale;
}

function interpolate(template: string, params?: Params) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? ''));
}

function asNumber(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function makeFormatters(locale: LocaleCode): Formatters {
  const intl = localeByCode[locale].intl;
  const nf0 = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const none = messages[locale]['common.none'];
  return {
    number(value, digits = 0) {
      const n = Number(value);
      if (!Number.isFinite(n)) return none;
      return new Intl.NumberFormat(intl, { maximumFractionDigits: digits }).format(n);
    },
    area(value) {
      const v = asNumber(value);
      if (!v) return none;
      if (Math.abs(v) >= 1_000_000) return `${nf2.format(v / 1_000_000)} km²`;
      return `${nf0.format(v)} m²`;
    },
    length(value) {
      const v = asNumber(value);
      if (!v) return none;
      if (Math.abs(v) >= 1000) return `${nf2.format(v / 1000)} km`;
      return `${nf0.format(v)} m`;
    },
    delta(value) {
      if (value > 0) return `+${nf0.format(value)}`;
      if (value < 0) return nf0.format(value);
      return '0';
    },
    text(value) {
      if (value === null || value === undefined || value === '') return none;
      if (typeof value === 'number') return Number.isFinite(value) ? nf2.format(value) : none;
      if (typeof value === 'boolean') return value ? messages[locale]['common.yes'] : messages[locale]['common.no'];
      return String(value);
    }
  };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(readInitialLocale);
  const dir = localeByCode[locale].dir;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    document.body.dataset.locale = locale;
    document.body.dataset.dir = dir;
  }, [dir, locale]);

  const value = useMemo<I18nContextValue>(() => {
    const format = makeFormatters(locale);
    const setLocale = (next: LocaleCode) => {
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // Ignore storage errors; the current session still updates.
      }
      startTransition(() => {
        setLocaleState(next);
      });
    };
    return {
      locale,
      dir,
      setLocale,
      t(key, params) {
        return interpolate(messages[locale][key] ?? messages[defaultLocale][key] ?? key, params);
      },
      td(value, fallback) {
        return translateDataValue(value, locale) ?? translateDataValue(fallback, locale) ?? format.text(fallback ?? value);
      },
      format,
      localeOptions: locales.map((item) => ({ value: item.code, label: `${item.nativeName} · ${item.code.toUpperCase()}` }))
    };
  }, [dir, locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}

export type { LocaleCode, MessageKey };
