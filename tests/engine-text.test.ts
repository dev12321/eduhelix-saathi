// Audit items 6, 7, 8: normalisation, grapheme-aware fuzzy matching, number grammar.
import { describe, expect, test } from 'vitest';
import { normalize, graphemes, levenshtein, fuzzyHit, scriptOf } from '@/lib/engine/text';
import { toLatin } from '@/lib/engine/translit';
import { extractQuantities } from '@/lib/engine/numbers';
import { DEFAULT_POLICY } from '@/lib/engine/policy';

const q = (t: string, lang: 'hi' | 'en' = 'hi') =>
  extractQuantities(t, lang).map((x) => (x.type === 'fraction' ? `${x.n}/${x.d}` : x.value));

describe('normalize', () => {
  test('NFC, digits of every Indic script, nukta folding, edge punctuation', () => {
    expect(normalize('jawab 10.')).toBe('jawab 10');
    expect(normalize('kam.')).toBe('kam');
    expect(normalize('2.5 hai')).toBe('2.5 hai');
    expect(normalize('௩௦')).toBe('30'); // Tamil
    expect(normalize('৩ / ৮')).toBe('3 / 8'); // Bengali
    expect(normalize('૧૦ ౧౦ ೧೦ ०९')).toBe('10 10 10 09'); // Gujarati, Telugu, Kannada, Devanagari
    expect(normalize('ज़्यादा')).toBe(normalize('ज्यादा'));
    expect(normalize('ড়')).toBe(normalize('ড')); // Bengali nukta
    expect(normalize('"Fraction?"')).toBe('fraction');
    expect(normalize('30%')).toBe('30 %');
    expect(normalize('1,000 aur 1,00,000')).toBe('1000 aur 100000');
    // ZWJ / ZWNJ never split a word
    expect(normalize('क्‍ष')).toBe('क्ष');
  });
});

describe('graphemes and fuzzy matching', () => {
  test('distance counts graphemes, not UTF-16 units', () => {
    expect(graphemes('फ्रैक्शन').length).toBeLessThan('फ्रैक्शन'.length);
    expect(levenshtein('फ्रैक्शन', 'फ्रिक्शन')).toBe(1);
  });
  test('per-script thresholds: short words never fuzzy-match', () => {
    const t = DEFAULT_POLICY.fuzzyTopic;
    expect(fuzzyHit('prima', 'prime', t)).toBe(false);
    expect(fuzzyHit('frection', 'fraction', t)).toBe(true);
    expect(fuzzyHit('रिया', 'एरिया', t)).toBe(false); // a name is not "area"
  });
  test('Roman and native script compared through transliteration', () => {
    expect(scriptOf('फ्रिक्शन')).toBe('Deva');
    expect(scriptOf('friction')).toBe('Latn');
    expect(fuzzyHit('frikshan', 'फ्रिक्शन', DEFAULT_POLICY.fuzzyTopic, DEFAULT_POLICY.fuzzyCrossScript)).toBe(true);
  });
  test('Brahmic names to Roman', () => {
    expect(toLatin('रिया')).toBe('riya');
    expect(toLatin('अमन')).toBe('aman');
    expect(toLatin('प्रिया')).toBe('priya');
    expect(toLatin('आयत')).toBe('aayat');
    expect(toLatin('ப்ரியா')).toBe('priya'); // Tamil
  });
});

describe('number grammar (Hinglish locale)', () => {
  test('compounds and multipliers', () => {
    expect(q('ek sau bees')).toEqual([120]);
    expect(q('do sau')).toEqual([200]);
    expect(q('sau')).toEqual([100]);
    expect(q('teen hazaar paanch sau')).toEqual([3500]);
    expect(q('ikkees')).toEqual([21]);
    expect(q('twenty four')).toEqual([24]);
    expect(q('2 sau')).toEqual([200]);
  });
  test('half, quarter, three quarters, 1.5, 2.5', () => {
    expect(q('teen chauthai')).toEqual(['3/4']);
    expect(q('pauna')).toEqual(['3/4']);
    expect(q('dedh')).toEqual([1.5]);
    expect(q('dhai')).toEqual([2.5]);
    expect(q('dedh sau')).toEqual([150]);
    expect(q('aadha')).toEqual(['1/2']);
  });
  test('fractions: "a JOIN b" and "b OUTOF a"', () => {
    expect(q('chaar mein se do')).toEqual(['2/4']);
    expect(q('8 mein se 3')).toEqual(['3/8']);
    expect(q('3 out of 8')).toEqual(['3/8']);
    expect(q('teen bata aath')).toEqual(['3/8']);
    expect(q('3/8')).toEqual(['3/8']);
  });
  test('ambiguous words only near numbers', () => {
    expect(q('mujhe do')).toEqual([]);
    expect(q('saath mein khelo')).toEqual([]);
    expect(q('do')).toEqual([2]);
    expect(q('do by char')).toEqual(['2/4']);
    expect(q('do sau saath')).toEqual([260]);
  });
  test('decimals and native digits', () => {
    expect(q('2.5')).toEqual([2.5]);
    expect(q('do point paanch')).toEqual([2.5]);
    expect(q('௩௦ percent')).toEqual([30]);
    expect(q('jawab 10.')).toEqual([10]);
  });
  test('a list stays a list', () => {
    expect(q('2, 4 aur 6')).toEqual([2, 4, 6]);
  });
});

test('skeleton: English -tion/-sion sounds like -shan (रिफ्लेक्शन ~ reflection, फ्रिक्शन ~ friction)', async () => {
  const { skeleton, toLatin } = await import('@/lib/engine/translit');
  const { levenshtein } = await import('@/lib/engine/text');
  expect(levenshtein(skeleton(toLatin('रिफ्लेक्शन')), skeleton('reflection'))).toBeLessThanOrEqual(1);
  expect(levenshtein(skeleton(toLatin('फ्रिक्शन')), skeleton('friction'))).toBeLessThanOrEqual(1);
  expect(skeleton('television')).toBe(skeleton('televishan'));
});
