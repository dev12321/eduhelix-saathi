// Every locale, keyed by language code (one file per language in this folder).
import type { LangCode } from '@/lib/lang/registry';
import type { Locale } from './types';
import { hi } from './hi';
import * as hiDeva from './hi-deva';
import * as en from './en';
import * as mr from './mr';
import * as bn from './bn';
import * as ta from './ta';
import * as te from './te';
import * as kn from './kn';
import * as gu from './gu';

type Mod = { PLACEHOLDER?: boolean } & Record<string, unknown>;
const pick = (code: LangCode, m: Mod): Locale | undefined => (m.PLACEHOLDER ? undefined : (m[code] as Locale));

const LOCALES: Partial<Record<LangCode, Locale>> = {
  hi,
  'hi-deva': (hiDeva as Mod).PLACEHOLDER ? undefined : (hiDeva as { hiDeva: Locale }).hiDeva,
  en: pick('en', en as Mod),
  mr: pick('mr', mr as Mod),
  bn: pick('bn', bn as Mod),
  ta: pick('ta', ta as Mod),
  te: pick('te', te as Mod),
  kn: pick('kn', kn as Mod),
  gu: pick('gu', gu as Mod),
};

/** Languages with a real (non-placeholder) locale. */
export const availableLangs = (): LangCode[] => (Object.keys(LOCALES) as LangCode[]).filter((c) => LOCALES[c]);
export const hasLocale = (code: LangCode): boolean => Boolean(LOCALES[code]);
/** The locale for a language; English, then Hinglish, when it has none yet. */
export function getLocale(code: LangCode): Locale {
  return LOCALES[code] || LOCALES.en || hi;
}
export type { Locale } from './types';
