import { expect, test } from 'vitest';
import { STRINGS, strings, HTML_LANG } from '@/lib/client/i18n';

const LANGS = ['hi', 'en', 'mr', 'ta', 'bn'] as const;

test('every language has every string, none empty', () => {
  const keys = Object.keys(STRINGS.en!).sort();
  for (const l of LANGS) {
    expect(Object.keys(STRINGS[l]!).sort(), l).toEqual(keys);
    for (const [k, v] of Object.entries(STRINGS[l]!)) {
      const sample = typeof v === 'function' ? (v as (...a: unknown[]) => string)(3, 8) : v;
      expect(typeof sample === 'string' && sample.trim().length > 0, `${l}.${k}`).toBe(true);
    }
  }
});

test('Marathi, Tamil and Bengali UI is in their own script', () => {
  expect(STRINGS.mr!.tapMic).toMatch(/[ऀ-ॿ]/);
  expect(STRINGS.ta!.tapMic).toMatch(/[஀-௿]/);
  expect(STRINGS.bn!.tapMic).toMatch(/[ঀ-৿]/);
});

test('unknown language falls back to Hinglish; html lang codes are real', () => {
  expect(strings('xx' as never)).toBe(STRINGS.hi);
  expect(HTML_LANG).toMatchObject({ hi: 'hi-Latn', en: 'en-IN', mr: 'mr', ta: 'ta', bn: 'bn' });
});
