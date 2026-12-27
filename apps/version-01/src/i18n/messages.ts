import type { LocaleCode } from './locales';
import type { Messages, MessageKey } from './types';
import { ar } from './locales/ar';
import { en } from './locales/en';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { de } from './locales/de';
import { zh } from './locales/zh';
import { ru } from './locales/ru';
import { tr } from './locales/tr';
import { it } from './locales/it';
import { pt } from './locales/pt';
import { hi } from './locales/hi';
import { ja } from './locales/ja';

export const messages: Record<LocaleCode, Messages> = { ar, en, fr, es, de, zh, ru, tr, it, pt, hi, ja };
export type { MessageKey, Messages };
