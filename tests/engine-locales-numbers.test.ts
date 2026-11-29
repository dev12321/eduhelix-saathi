// Notes from the locale writers: fused case suffixes, quarter words that are also
// ordinary words, tens + units in every language, ambiguous number words.
import { describe, expect, test } from 'vitest';
import { extractQuantities } from '@/lib/engine/numbers';
import { evaluate } from '@/lib/engine/tutor';
import { extractFirstName } from '@/lib/engine/nlu';
import type { LangCode } from '@/lib/lang/registry';

const q = (t: string, lang: LangCode) => extractQuantities(t, lang).map((x) => (x.type === 'fraction' ? `${x.n}/${x.d}` : x.value));

describe('part-of-whole said to a number question', () => {
  test('the part is the number', () => {
    expect(evaluate({ kind: 'number', value: 30 }, '100 mein se 30', 'hi')).toBe(true);
    expect(evaluate({ kind: 'number', value: 30 }, '100-ல 30', 'ta')).toBe(true);
    expect(evaluate({ kind: 'number', value: 30 }, '100 এর মধ্যে 30', 'bn')).toBe(true);
  });
});

describe('case suffixes fused to a number', () => {
  test('Telugu, Kannada, Tamil', () => {
    expect(q('నాలుగులో రెండు', 'te')).toEqual(['2/4']);
    expect(q('4ರಲ್ಲಿ 2', 'kn')).toEqual(['2/4']);
    expect(q('100ல 30', 'ta')).toEqual(['30/100']);
    expect(q('நான்கில் இரண்டு', 'ta')).toEqual(['2/4']);
  });
});

describe('half / quarter words only as numbers in a number context', () => {
  test('Tamil கால் is a leg in a sentence, a quarter as an answer', () => {
    expect(q('என் கால் வலிக்கிறது', 'ta')).toEqual([]);
    expect(q('கால்', 'ta')).toEqual(['1/4']);
    expect(q('மூன்று கால்', 'ta')).toEqual(['3/4']);
  });
});

describe('tens followed by a unit, in every language', () => {
  test('Telugu ఇరవై నాలుగు = 24, Tamil இருபது நான்கு = 24', () => {
    expect(q('ఇరవై నాలుగు', 'te')).toEqual([24]);
    expect(q('இருபது நான்கு', 'ta')).toEqual([24]);
  });
});

describe('ambiguous number words are numbers only next to numbers', () => {
  test('English "which one", Telugu ఒక, Kannada ಒಂದು', () => {
    expect(q('which one is bigger', 'en')).toEqual([]);
    expect(q('ఒక పిజ్జా', 'te')).toEqual([]);
    expect(q('ಒಂದು ಬಾರಿ', 'kn')).toEqual([]);
    expect(q('one by two', 'en')).toEqual(['1/2']);
  });
});

describe('names with a fused case suffix', () => {
  test('the locale may list name suffixes to strip', async () => {
    expect(extractFirstName('my name is Riya', 'en')).toBe('Riya');
    const { getLocale } = await import('@/lib/locales');
    const { resetLangCache } = await import('@/lib/engine/lang');
    const te = getLocale('te');
    const saved = te.lex.nameSuffixes;
    te.lex.nameSuffixes = ['ని'];
    resetLangCache();
    try {
      expect(extractFirstName('లక్ష్మిని', 'te')).toBe('లక్ష్మి');
    } finally {
      te.lex.nameSuffixes = saved;
      resetLangCache();
    }
  });
});
