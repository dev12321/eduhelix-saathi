// Interface helpers on top of the locale system. Every piece of interface text
// comes from getLocale(lang).ui (lib/locales); language names, <html lang>,
// speech tags and fonts come from the language registry (lib/lang/registry.ts).
import { DEFAULT_LANG, isLang, LANG_CODES, LANGUAGES, type LangCode } from '@/lib/lang/registry';
import { availableLangs, getLocale } from '@/lib/locales';
import type { UiStrings } from '@/lib/locales/types';

export type { UiStrings } from '@/lib/locales/types';

export const LANG_STORE_KEY = 'saathi.lang';

/** Interface text for a language (a language without its locale yet gets the fallback locale). */
export const strings = (lang: LangCode): UiStrings => getLocale(isLang(lang) ? lang : DEFAULT_LANG).ui;

/** The <html lang> value for a language. */
export const htmlLang = (lang: LangCode): string => LANGUAGES[isLang(lang) ? lang : DEFAULT_LANG].htmlLang;

/** A saved language, validated: only a known code that has a locale counts. */
export function readSavedLang(raw: unknown, available: readonly LangCode[] = availableLangs()): LangCode {
  if (isLang(raw) && available.includes(raw)) return raw;
  return available.includes(DEFAULT_LANG) ? DEFAULT_LANG : available[0] || DEFAULT_LANG;
}

export function loadSavedLang(available: readonly LangCode[] = availableLangs()): LangCode {
  try { return readSavedLang(window.localStorage.getItem(LANG_STORE_KEY), available); } catch { return readSavedLang(null, available); }
}

/** True once the child (or a parent) has picked a language on this device. */
export function hasSavedLang(): boolean {
  try { return isLang(window.localStorage.getItem(LANG_STORE_KEY)); } catch { return true; } // storage blocked: don't nag every visit
}

export function saveLang(lang: LangCode): void {
  try { window.localStorage.setItem(LANG_STORE_KEY, lang); } catch { /* storage blocked */ }
}

/** Languages for the picker: those with a locale, and (when the server says) that the server supports too. */
export function pickerLangs(server: readonly string[] | null | undefined, available: readonly LangCode[] = availableLangs()): LangCode[] {
  const ordered = LANG_CODES.filter((c) => available.includes(c));
  if (!server || !server.length) return ordered;
  const both = ordered.filter((c) => server.includes(c));
  return both.length ? both : ordered;
}

const PROVIDER_NAME: Record<string, string> = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', elevenlabs: 'ElevenLabs', sarvam: 'Sarvam' };

/** A provider id as people know it ("anthropic" → "Claude"). */
export function providerName(id: string, t: UiStrings): string {
  if (id === 'offline' || id === 'none') return t.offlineLessons;
  if (id === 'browser') return t.browser;
  return PROVIDER_NAME[id] || id;
}

/** Base families always loaded by app/layout.tsx (Latin + Devanagari, and Kalam handwriting). */
export const BASE_FONT_HREF = 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@400;600;700&family=Kalam:wght@400&display=swap';

/** Google Fonts stylesheet for a language's script, or null when the base Baloo 2 already covers it. */
export function fontHref(lang: LangCode): string | null {
  const family = LANGUAGES[lang]?.font.replace(/"/g, '').trim();
  if (!family || family === 'Baloo 2') return null;
  return `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;600;700&display=swap`;
}

/** Adds the script's font stylesheet at runtime (once). Never at build time, so docker builds stay offline. */
export function ensureFont(lang: LangCode): void {
  const href = fontHref(lang);
  if (!href || typeof document === 'undefined') return;
  if (document.querySelector(`link[data-saathi-font="${lang}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  l.dataset.saathiFont = lang;
  document.head.appendChild(l);
}

/** A number in the language's usual digits (used for counts and dates, not inside maths lessons). */
export function formatNumber(lang: LangCode, n: number): string {
  try { return new Intl.NumberFormat(htmlLang(lang)).format(n); } catch { return String(n); }
}

export function formatDate(lang: LangCode, iso: string | null): string {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat(htmlLang(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return iso; }
}

/**
 * Inline script for <head>: sets <html lang> and the script font from the saved
 * language before first paint (React then takes over). Keep it tiny and safe.
 */
export function earlyLangScript(): string {
  const table = Object.fromEntries(availableLangs().map((c) => [c, [LANGUAGES[c].htmlLang, fontHref(c)]]));
  return `(function(){try{var t=${JSON.stringify(table)};var l=localStorage.getItem(${JSON.stringify(LANG_STORE_KEY)});var e=t[l];if(!e)return;document.documentElement.lang=e[0];if(e[1]){var k=document.createElement('link');k.rel='stylesheet';k.href=e[1];k.setAttribute('data-saathi-font',l);document.head.appendChild(k);}}catch(_){}})();`;
}
