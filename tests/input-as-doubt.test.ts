import { describe, expect, test } from 'vitest';
import * as tutor from '@/lib/engine/tutor';
import { getLocale } from '@/lib/locales';
import type { Lesson, Session, TurnDeps, TurnInput } from '@/lib/engine/types';

const lesson = (title: string): Lesson => ({ id: 'ai-' + title, title, explain: 'e', explainAlt: 'a', questions: [{ q: 'q?', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' });
const run = async (s: Session, deps: TurnDeps, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 0.92 } : i, deps);
  return out;
};
const withAi = () => { const asked: string[] = []; return { asked, deps: { makeLesson: async (d: string) => { asked.push(d); return lesson(d); } } as TurnDeps }; };
async function inFractions(deps: TurnDeps) {
  const s = tutor.newSession({ id: Math.random().toString(36), lang: 'hi' });
  await run(s, deps, { action: 'start' }, 'Riya', { text: 'fraction kya hota hai', confidence: 1 });
  expect(s.topic?.id).toBe('fractions');
  return s;
}

describe('in the middle of a lesson, any real input may be a new doubt', () => {
  test.each([
    'digestive system kaise kaam karta hai',
    'mujhe digestive system samjhao',
    'pet mein khana kahan jaata hai',
    '2 aur 3 ko kaise jodte hain',
    'photosynthesis',
  ])('"%s" → a new lesson, not "jawab samajh nahi aaya"', async (text) => {
    const { asked, deps } = withAi();
    const s = await inFractions(deps);
    const out = await run(s, deps, text);
    expect(out.say).not.toMatch(/jawab samajh nahi aaya/i);
    expect(out.state).toBe('question');
    expect(s.topic?.id).not.toBe('fractions');
    if (text !== 'photosynthesis') expect(asked).toContain(text);
  });

  test('a real answer is still an answer', async () => {
    const { asked, deps } = withAi();
    const s = await inFractions(deps);
    const out = await run(s, deps, 'mera jawab hai 2 by 4');
    expect(asked).toEqual([]);
    expect(out.say).toMatch(new RegExp(getLocale('hi').msg.praise.map((p) => p.replace(/[!.]/g, '')).join('|')));
  });

  test('a stray "haan" or "umm" is not sent anywhere', async () => {
    const { asked, deps } = withAi();
    const s = await inFractions(deps);
    const out = await run(s, deps, 'haan');
    expect(asked).toEqual([]);
    expect(s.topic?.id).toBe('fractions');
    expect(out.say).toMatch(/jawab samajh nahi aaya/i);
  });

  test('"ye samajh nahi aaya" about the same topic explains it another way, not a restart', async () => {
    const { asked, deps } = withAi();
    const s = await inFractions(deps);
    const out = await run(s, deps, 'fraction samajh nahi aaya');
    expect(asked).toEqual([]);
    expect(s.topic?.id).toBe('fractions');
    expect(out.say).toContain(getLocale('hi').topics.fractions.explainAlt);
  });
});

describe('at a "sahi?" check, a "no" with a new doubt is that doubt', () => {
  test('"nahi, mujhe digestive system ke baare mein jaanna hai" → AI lesson', async () => {
    const { asked, deps } = withAi();
    const s = tutor.newSession({ id: 'cf', lang: 'hi' });
    await run(s, deps, { action: 'start' }, 'Riya', { text: 'fraction kya hai', confidence: 0.6 });
    expect(s.state).toBe('confirm');
    const out = await run(s, deps, 'nahi, mujhe digestive system ke baare mein jaanna hai');
    expect(asked.at(-1)).toMatch(/digestive system/);
    expect(out.state).toBe('question');
  });
});
