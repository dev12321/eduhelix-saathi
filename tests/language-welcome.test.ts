import { afterEach, describe, expect, test, vi } from 'vitest';
import { hasSavedLang, LANG_STORE_KEY } from '@/lib/client/i18n';

afterEach(() => vi.unstubAllGlobals());
const store = (v: string | null) => vi.stubGlobal('window', { localStorage: { getItem: (k: string) => (k === LANG_STORE_KEY ? v : null) } });

describe('first visit: the language picker comes first', () => {
  test('shows when no language was picked on this device', () => { store(null); expect(hasSavedLang()).toBe(false); });
  test('not again once one was picked', () => { store('ta'); expect(hasSavedLang()).toBe(true); });
  test('a broken saved value counts as not picked', () => { store('xx'); expect(hasSavedLang()).toBe(false); });
  test('blocked storage: never nag on every visit', () => {
    vi.stubGlobal('window', { localStorage: { getItem: () => { throw new Error('blocked'); } } });
    expect(hasSavedLang()).toBe(true);
  });
});
