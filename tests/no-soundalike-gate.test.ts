import { describe, expect, test } from 'vitest';
import * as tutor from '@/lib/engine/tutor';
import type { Lesson, Session, TurnDeps, TurnInput } from '@/lib/engine/types';

const lesson = (title: string): Lesson => ({ id: 'ai-' + title, title, explain: 'e', explainAlt: 'a', questions: [{ q: 'q', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' });
const run = async (s: Session, deps: TurnDeps, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 1 } : i, deps);
  return out;
};
const ai = () => {
  const asked: string[] = [];
  const deps: TurnDeps = { makeLesson: async (d) => { asked.push(d); return lesson('Reflection and refraction'); } };
  return { asked, deps };
};

describe('with an AI tutor, a doubt that only SOUNDS like an offline topic goes to the AI', () => {
  test.each([
    'mujhe reflection aur refraction ke baare mein jaanna hai',
    'refraction kya hota hai',
    'frection samjhao',
  ])('"%s" → AI lesson, no "Fraction, sahi?"', async (text) => {
    const { asked, deps } = ai();
    const s = tutor.newSession({ id: 'g-' + text, lang: 'hi' });
    const out = await run(s, deps, { action: 'start' }, 'Riya', { text, confidence: 0.9 });
    expect(asked).toEqual([text]);
    expect(out.state).toBe('question');
    expect(out.say).not.toMatch(/Fraction/);
  });

  test('an exact offline topic still uses the offline lesson', async () => {
    const { asked, deps } = ai();
    const s = tutor.newSession({ id: 'g-exact', lang: 'hi' });
    const out = await run(s, deps, { action: 'start' }, 'Riya', { text: 'fraction kya hota hai', confidence: 0.95 });
    expect(asked).toEqual([]);
    expect(s.topic?.id).toBe('fractions');
    expect(out.state).toBe('question');
  });

  test('"nahi" at a check asks the AI, without offline sound-alike cards', async () => {
    const deps: TurnDeps = { makeLesson: async () => ({ kind: 'clarify', options: [{ title: 'Reflection' }, { title: 'Refraction' }] }) };
    const s = tutor.newSession({ id: 'g-nahi', lang: 'hi' });
    await run(s, deps, { action: 'start' }, 'Riya', { text: 'fraction kya hai', confidence: 0.6 });
    const out = await run(s, deps, 'nahi');
    expect(out.show.cards.map((c) => c.value)).not.toContain('topic:friction');
    expect(out.show.cards.map((c) => c.label)).toContain('Reflection');
  });
});

describe('without any AI key, the offline sound-alike help stays (it is the only help there)', () => {
  test('"frection" offers the two offline topics', async () => {
    const s = tutor.newSession({ id: 'g-off', lang: 'hi' });
    const out = await run(s, {}, { action: 'start' }, 'Riya', { text: 'frection samjhao', confidence: 0.9 });
    expect(out.state).toBe('disambiguate');
  });
});

describe('Hindi: भिन्न means both "fraction" and "different"', () => {
  test.each(['ये दोनों भिन्न क्यों हैं', 'पत्ते एक दूसरे से भिन्न होते हैं क्या', 'भिन्न भिन्न रंग क्यों होते हैं'])('"%s" is not a fractions doubt', async (text) => {
    const s = tutor.newSession({ id: 'bh-' + text, lang: 'hi-deva' });
    await run(s, {}, { action: 'start' }, 'मेरा नाम अनन्या है', { text, confidence: 1 });
    expect(s.topic?.id).not.toBe('fractions');
  });
  test('"भिन्न क्या होता है" still starts the fractions lesson', async () => {
    const s = tutor.newSession({ id: 'bh-ok', lang: 'hi-deva' });
    await run(s, {}, { action: 'start' }, 'मेरा नाम अनन्या है', { text: 'भिन्न क्या होता है', confidence: 1 });
    expect(s.topic?.id).toBe('fractions');
  });
});
