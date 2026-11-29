// The interface follows the locale system: every string comes from
// getLocale(lang).ui, and the language list, <html lang> and fonts come from
// the language registry.
import { describe, expect, test } from 'vitest';
import { fontHref, formatNumber, htmlLang, pickerLangs, providerName, readSavedLang, strings } from '@/lib/client/i18n';
import { availableLangs, getLocale } from '@/lib/locales';
import { LANG_CODES, LANGUAGES } from '@/lib/lang/registry';

describe('strings(lang)', () => {
  test('is the locale ui for every language (placeholders fall back like getLocale)', () => {
    for (const code of LANG_CODES) expect(strings(code)).toBe(getLocale(code).ui);
  });
  test('an unknown code falls back to a real locale instead of crashing', () => {
    expect(strings('xx' as never).tapMic).toBeTruthy();
  });
  test('parent page and providers sheet strings are there', () => {
    const t = strings('hi');
    expect(t.parent.title).toBeTruthy();
    expect(t.providers.nowUsing('Claude')).toContain('Claude');
    expect(t.close).toBeTruthy();
  });
});

describe('saved language', () => {
  test('a valid, available code is kept', () => {
    expect(readSavedLang('hi', ['hi', 'ta'])).toBe('hi');
    expect(readSavedLang('ta', ['hi', 'ta'])).toBe('ta');
  });
  test('garbage, null, unknown or not-yet-available codes fall back to Hinglish', () => {
    expect(readSavedLang(null, ['hi'])).toBe('hi');
    expect(readSavedLang('undefined', ['hi'])).toBe('hi');
    expect(readSavedLang('xx', ['hi'])).toBe('hi');
    expect(readSavedLang('ta', ['hi'])).toBe('hi');
    expect(readSavedLang('"ta"', ['hi', 'ta'])).toBe('hi');
  });
  test('falls back to the first available language when Hinglish is not available', () => {
    expect(readSavedLang('xx', ['en'])).toBe('en');
  });
});

describe('language picker', () => {
  test('lists the available locales in registry order', () => {
    expect(pickerLangs(null)).toEqual(availableLangs());
  });
  test('only languages the server also supports, when it says', () => {
    expect(pickerLangs(['hi', 'ta'], ['hi', 'en', 'ta'])).toEqual(['hi', 'ta']);
  });
  test('ignores a server list with nothing in common', () => {
    expect(pickerLangs(['xx'], ['hi', 'ta'])).toEqual(['hi', 'ta']);
  });
});

test('<html lang> comes from the registry (Hinglish is hi-Latn)', () => {
  for (const code of LANG_CODES) expect(htmlLang(code)).toBe(LANGUAGES[code].htmlLang);
  expect(htmlLang('hi')).toBe('hi-Latn');
  expect(htmlLang('xx' as never)).toBe('hi-Latn');
});

test('provider ids are shown by name', () => {
  const t = strings('hi');
  expect(providerName('anthropic', t)).toBe('Claude');
  expect(providerName('sarvam', t)).toBe('Sarvam');
  expect(providerName('offline', t)).toBe(t.offlineLessons);
  expect(providerName('browser', t)).toBe(t.browser);
  expect(providerName('something-new', t)).toBe('something-new');
});

describe('fonts', () => {
  test('each script gets its Baloo sister family from Google Fonts', () => {
    expect(fontHref('ta')).toBe('https://fonts.googleapis.com/css2?family=Baloo+Thambi+2:wght@400;600;700&display=swap');
    expect(fontHref('bn')).toContain('family=Baloo+Da+2:');
    expect(fontHref('gu')).toContain('family=Baloo+Bhai+2:');
  });
  test('Latin and Devanagari languages use the base Baloo 2 that is always loaded', () => {
    expect(fontHref('hi')).toBeNull();
    expect(fontHref('en')).toBeNull();
    expect(fontHref('mr')).toBeNull();
  });
});

test('numbers use the language’s own digits only where its locale does', () => {
  expect(formatNumber('hi', 12)).toBe('12');
  expect(formatNumber('en', 1234)).toBe('1,234');
  expect(formatNumber('ta', 7)).toBe('7');
});
