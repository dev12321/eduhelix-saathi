import { afterEach, describe, expect, test, vi } from 'vitest';
import { addLearned, dayOf, learnedToday } from '@/lib/client/learned';

afterEach(() => vi.unstubAllGlobals());
function storage() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } });
}

describe('what I learned today', () => {
  test('a finished topic adds its lines; only today is shown', () => {
    storage();
    const yesterday = new Date(2026, 10, 30, 18), today = new Date(2026, 11, 1, 18);
    addLearned('Fractions', ['Half is one of two equal parts'], 'en', yesterday);
    const list = addLearned('Photosynthesis', ['Plants make food in sunlight', 'Leaves take in CO2', 'No food at night', 'extra'], 'en', today);
    expect(list.map((x) => x.title)).toEqual(['Photosynthesis']);
    expect(list[0].lines).toHaveLength(3);
    expect(learnedToday(today)).toHaveLength(1);
    expect(dayOf(today)).toBe('2026-12-01');
  });
  test('no lines, nothing added; blocked storage never throws', () => {
    storage();
    expect(addLearned('X', [], 'en')).toEqual([]);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(addLearned('X', ['a'], 'en')).toEqual([]);
  });
});
