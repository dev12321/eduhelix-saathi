// Demos are built from the selected language's locale and run through the real
// engine, step for step like tests/locales.test.ts.
import { describe, expect, test } from 'vitest';
import { buildDemos } from '@/components/demo/scripts';
import { getLocale } from '@/lib/locales';
import type { Locale } from '@/lib/locales/types';

const L = getLocale('hi');
const fake: Locale = {
  ...L,
  code: 'ta',
  lex: { ...L.lex, yes: ['ஆமாம்', 'aamam'] },
  topics: { ...L.topics, friction: { ...L.topics.friction, title: 'உராய்வு' } },
  demo: {
    ...L.demo,
    childName: 'Kavya', nameLine: 'en peyar Kavya', fractionDoubt: 'பின்னம் என்றால் என்ன', fractionAnswers: ['a1', 'a2', 'a3'],
    percentDoubt: 'pd', percentRecovery: { q1Right: 'r1', q2Wrong1: 'w1', q2Wrong2: 'w2', q2Right: 'r2', q3DontKnow: 'dk', q3Right: 'r3' },
    frictionAnswers: ['f1', 'f2', 'f3'],
    titles: { clean: 'T-clean', cleanBlurb: 'B-clean', noisy: 'T-noisy', noisyBlurb: 'B-noisy', recover: 'T-recover', recoverBlurb: 'B-recover' },
  },
};

describe('buildDemos', () => {
  const [clean, noisy, recover] = buildDemos(fake);

  test('three demos with titles and blurbs from the locale', () => {
    expect([clean.id, noisy.id, recover.id]).toEqual(['clean', 'noisy', 'recover']);
    expect([clean.title, clean.blurb, noisy.title, recover.blurb]).toEqual(['T-clean', 'B-clean', 'T-noisy', 'B-recover']);
  });

  test('clean: start, name, clear doubt, three right answers', () => {
    expect(clean.steps).toEqual([
      { action: 'start' }, { text: 'en peyar Kavya' }, { text: 'பின்னம் என்றால் என்ன' }, { text: 'a1' }, { text: 'a2' }, { text: 'a3' },
    ]);
  });

  test('noisy: noise, a word between two topics, the friction card (labelled in this language), answers', () => {
    expect(noisy.steps).toEqual([
      { action: 'start' }, { text: 'en peyar Kavya' },
      { text: '…tion', confidence: 0.3, noise: true },
      { text: 'frection', confidence: 0.62 },
      { card: 'topic:friction', label: 'உராய்வு' },
      { text: 'f1' }, { text: 'f2' }, { text: 'f3' },
    ]);
  });

  test('recover: unsure doubt, yes in this language, wrong-wrong-right, I don’t know, right', () => {
    expect(recover.steps).toEqual([
      { action: 'start' }, { text: 'en peyar Kavya' },
      { text: 'pd', confidence: 0.7 }, { text: 'ஆமாம்' },
      { text: 'r1' }, { text: 'w1' }, { text: 'w2' }, { text: 'r2' }, { text: 'dk' }, { text: 'r3' },
    ]);
  });

  test('the reference locale builds real lines', () => {
    const [c] = buildDemos(L);
    expect(c.steps[1]).toEqual({ text: L.demo.nameLine });
  });
});
