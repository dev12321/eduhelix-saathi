import { describe, expect, test } from 'vitest';
import assert from 'node:assert/strict';
import { matchDoubt, similarTopics } from '@/lib/engine/matcher';
import { TOPICS } from '@/lib/engine/knowledge';
import * as tutor from '@/lib/engine/tutor';
import type { Lesson, Session, TurnDeps, TurnInput } from '@/lib/engine/types';
import { parseLlmReply } from '@/lib/plugins/llm/prompt';

const run = async (s: Session, deps: TurnDeps, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i } : i, deps);
  return out;
};
const started = async (deps: TurnDeps = {}) => { const s = tutor.newSession({ id: Math.random().toString(36) }); await run(s, deps, { action: 'start' }, 'Riya'); return s; };

describe('matcher: no hard-coded confusable pairs', () => {
  test('an exact topic word is clear even at low recogniser confidence', () => {
    const m = matchDoubt('fraction kya hai', TOPICS, 0.6);
    expect(m.kind).toBe('one');
    if (m.kind === 'one') { expect(m.topic.id).toBe('fractions'); expect(m.sure).toBe(false); }
    const hi = matchDoubt('fraction kya hai', TOPICS, 0.95);
    expect(hi.kind === 'one' && hi.sure).toBe(true);
  });
  test('a word that sounds like two topics, and is neither, is ambiguous', () => {
    const m = matchDoubt('frection kya hai', TOPICS, 0.9);
    expect(m.kind).toBe('ambiguous');
  });
  test('reflection is not fraction or friction', () => {
    expect(matchDoubt('reflection kya hai', TOPICS, 0.6).kind).toBe('none');
  });
  test('similarTopics finds sound-alike topics for a heard phrase, excluding one', () => {
    expect(similarTopics('fraction kya hai', TOPICS, ['fractions']).map((t) => t.id)).toContain('friction');
    expect(similarTopics('percentage kya hai', TOPICS, ['percentage']).map((t) => t.id)).toEqual([]);
  });
});

describe('tutor: ask only when it is not clear', () => {
  test('clear (exact, confident) doubt goes straight into the lesson', async () => {
    const s = await started();
    const out = await run(s, {}, { text: 'fraction kya hota hai', confidence: 0.95 });
    expect(out.state).toBe('question');
    expect(out.say).toMatch(/^Chalo, Fraction samajhte hain\./);
  });
  test('typed doubts (confidence 1) are clear too', async () => {
    const s = await started();
    expect((await run(s, {}, { text: 'area kya hai', confidence: 1 })).state).toBe('question');
  });
  test('low-confidence exact match asks "sahi?" with yes/no, not a fraction/friction choice', async () => {
    const s = await started();
    const out = await run(s, {}, { text: 'fraction kya hai', confidence: 0.6 });
    expect(out.state).toBe('confirm');
    expect(out.show.cards.map((c) => c.value)).toEqual(['yes', 'no']);
  });
  test('"nahi" at the check offers sound-alike topics instead of starting over', async () => {
    const s = await started();
    await run(s, {}, { text: 'fraction kya hai', confidence: 0.6 });
    const out = await run(s, {}, 'nahi');
    expect(out.state).toBe('disambiguate');
    const values = out.show.cards.map((c) => c.value);
    expect(values).toContain('topic:friction');
    expect(values).not.toContain('topic:fractions');
    expect(values).toContain('retry');
    assert.match(out.say, /Friction/);
  });
  test('"retry" card goes back to asking', async () => {
    const s = await started();
    await run(s, {}, { text: 'fraction kya hai', confidence: 0.6 }, 'nahi');
    expect((await run(s, {}, { card: 'retry' })).state).toBe('ask');
  });
});

describe('AI clarification, generated per doubt', () => {
  const lesson = (title: string): Lesson => ({ id: 'ai-' + title, title, explain: 'e', explainAlt: 'a', questions: [{ q: 'q', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' });

  test('parseLlmReply understands a clarify reply', () => {
    const r = parseLlmReply(JSON.stringify({ clarify: [{ title: 'Reflection', titleHi: 'परावर्तन', emoji: '🪞' }, { title: 'Refraction', emoji: '🌈' }] }));
    expect(r).toEqual({ kind: 'clarify', options: [{ title: 'Reflection', titleHi: 'परावर्तन', emoji: '🪞' }, { title: 'Refraction', emoji: '🌈' }] });
    expect(parseLlmReply(JSON.stringify({ clarify: [{ title: 'Only one' }] }))).toBeNull();
  });

  test('the AI gets the recogniser confidence, and its options become cards; picking one builds that lesson', async () => {
    const calls: { doubt: string; confidence?: number }[] = [];
    const deps: TurnDeps = {
      makeLesson: async (doubt, _lang, opts) => {
        calls.push({ doubt, confidence: opts?.confidence });
        if (calls.length === 1) return { kind: 'clarify', options: [{ title: 'Reflection', emoji: '🪞' }, { title: 'Refraction', emoji: '🌈' }] };
        return lesson(doubt);
      },
    };
    const s = await started(deps);
    let out = await run(s, deps, { text: 'reflekshan kya hai', confidence: 0.55 });
    expect(calls[0].confidence).toBe(0.55);
    expect(out.state).toBe('disambiguate');
    expect(out.show.cards.map((c) => c.label)).toEqual(['Reflection', 'Refraction', 'Kuch aur']);
    out = await run(s, deps, { card: 'ai:Refraction' });
    expect(calls[1].doubt).toBe('Refraction');
    expect(out.state).toBe('question');
    expect(s.topic?.title).toBe('Refraction');
  });

  test('a clear AI lesson for a confident doubt starts without asking', async () => {
    const deps: TurnDeps = { makeLesson: async () => lesson('Reflection') };
    const s = await started(deps);
    const out = await run(s, deps, { text: 'reflection kya hai', confidence: 0.95 });
    expect(out.state).toBe('question');
  });
});

describe('after "nahi", the AI adds what the child may really have said', () => {
  test('misheard "reflection" as "fraction": options include the AI guesses plus sound-alike offline topics', async () => {
    const seen: { doubt: string; confidence?: number; notAbout?: string }[] = [];
    const deps: TurnDeps = {
      makeLesson: async (doubt, _l, opts) => {
        seen.push({ doubt, confidence: opts?.confidence, notAbout: opts?.notAbout });
        return { kind: 'clarify', options: [{ title: 'Reflection', emoji: '🪞' }, { title: 'Refraction', emoji: '🌈' }] };
      },
    };
    const s = await started(deps);
    await run(s, deps, { text: 'fraction kya hai', confidence: 0.6 });
    const out = await run(s, deps, 'nahi');
    expect(seen[0].doubt).toBe('fraction kya hai');
    expect(seen[0].notAbout).toBe('Fraction');
    // Changed on request: with an AI tutor, no offline sound-alike cards; only the AI's guesses.
    expect(out.show.cards.map((c) => c.label)).toEqual(['Reflection', 'Refraction', 'Kuch aur']);
    expect(out.say).toMatch(/Reflection ya Refraction/);
  });
  test('without AI it still offers the offline sound-alikes', async () => {
    const s = await started();
    await run(s, {}, { text: 'fraction kya hai', confidence: 0.6 });
    expect((await run(s, {}, 'nahi')).show.cards.map((c) => c.label)).toEqual(['Friction', 'Kuch aur']);
  });
});

test('the "not about" request asks the model only for options', async () => {
  const { userPrompt } = await import('@/lib/plugins/llm/prompt');
  const p = userPrompt('fraction kya hai', 0.3, 'Fraction');
  expect(p).toMatch(/NOT about "Fraction"/);
  expect(p).toMatch(/ONLY with \{"clarify"/);
});

test('AI options that are just the rejected topic (plural, typo) are dropped', async () => {
  const deps: TurnDeps = { makeLesson: async () => ({ kind: 'clarify', options: [{ title: 'Friction' }, { title: 'Fractions' }, { title: 'Reaction' }] }) };
  const s = await started(deps);
  await run(s, deps, { text: 'fraction kya hai', confidence: 0.6 });
  expect((await run(s, deps, 'nahi')).show.cards.map((c) => c.label)).toEqual(['Friction', 'Reaction', 'Kuch aur']);
});

test('the not-about prompt asks for sound-alike words, never the rejected topic', async () => {
  const { userPrompt } = await import('@/lib/plugins/llm/prompt');
  const p = userPrompt('fraction kya hai', 0.3, 'Fraction');
  expect(p).toMatch(/sound like/i);
  expect(p).toMatch(/never "Fraction" or its plural/i);
  expect(p).toMatch(/3/);
});

test('picking an AI option asks for that lesson as a chosen topic (no more questions)', async () => {
  const seen: { doubt: string; chosen?: boolean }[] = [];
  const deps: TurnDeps = {
    makeLesson: async (doubt, _l, opts) => {
      seen.push({ doubt, chosen: opts?.chosen });
      return seen.length === 1
        ? { kind: 'clarify', options: [{ title: 'Reflection' }, { title: 'Refraction' }] }
        : { id: 'ai-r', title: doubt, explain: 'e', explainAlt: 'a', questions: [{ q: 'q', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' };
    },
  };
  const s = await started(deps);
  await run(s, deps, { text: 'rifleksan kya hai', confidence: 0.5 });
  const out = await run(s, deps, { card: 'ai:Reflection' });
  expect(seen[1]).toEqual({ doubt: 'Reflection', chosen: true });
  expect(out.state).toBe('question');
});

test('the chosen-topic prompt forbids another clarify', async () => {
  const { userPrompt } = await import('@/lib/plugins/llm/prompt');
  expect(userPrompt('Reflection', 1, undefined, true)).toMatch(/picked this topic.*do not reply with clarify/i);
});
