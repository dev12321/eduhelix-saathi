import { afterEach, describe, expect, test, vi } from 'vitest';
import * as tutor from '@/lib/engine/tutor';
import type { Lesson, Session, TurnDeps, TurnInput } from '@/lib/engine/types';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const lesson = (title: string): Lesson => ({ id: 'ai-' + title, title, explain: 'e', explainAlt: 'a', questions: [{ q: 'q', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' });
const run = async (s: Session, deps: TurnDeps, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 0.9 } : i, deps);
  return out;
};
async function withOptions() {
  const asked: { doubt: string; chosen?: boolean }[] = [];
  const deps: TurnDeps = {
    makeLesson: async (doubt, _l, opts) => {
      asked.push({ doubt, chosen: opts?.chosen });
      if (asked.length === 1) return { kind: 'clarify', options: [{ title: 'Reflection of light' }, { title: 'Refraction of light' }] };
      return lesson(doubt);
    },
  };
  const s = tutor.newSession({ id: Math.random().toString(36), lang: 'hi' });
  const out = await run(s, deps, { action: 'start' }, 'Riya', { text: 'rifleksan ya refrakshan kya hai', confidence: 0.5 });
  expect(out.state).toBe('disambiguate');
  return { s, deps, asked };
}

describe('choosing an option by voice is forgiving', () => {
  test.each([
    ['reflection', 'Reflection of light'],
    ['reflection wala', 'Reflection of light'],
    ['रिफ्लेक्शन', 'Reflection of light'],
    ['refraction samjhao', 'Refraction of light'],
    ['doosra wala', 'Refraction of light'],
    ['pehla', 'Reflection of light'],
  ])('"%s" picks %s', async (said, title) => {
    const { s, deps, asked } = await withOptions();
    const out = await run(s, deps, said);
    expect(out.state).toBe('question');
    expect(asked.at(-1)).toEqual({ doubt: title, chosen: true });
  });

  test('anything else said at the options goes to the AI as a doubt, never "tap a card" again', async () => {
    const { s, deps, asked } = await withOptions();
    const out = await run(s, deps, 'mujhe magnet ke baare mein batao');
    expect(asked.at(-1)?.doubt).toBe('mujhe magnet ke baare mein batao');
    expect(out.say).not.toBe(tutor ? 'Card dabao, ya topic ka naam bolo.' : '');
    expect(out.state).toBe('question');
  });

  test('"light" alone (shared by both options) is not a pick; it goes to the AI too', async () => {
    const { s, deps, asked } = await withOptions();
    await run(s, deps, 'light');
    expect(asked.at(-1)).toEqual({ doubt: 'light', chosen: undefined });
  });
});

describe('AI option lessons are written in the background as soon as the options appear', () => {
  test('tapping an option uses the lesson already being written (no new AI call)', async () => {
    const { POST } = await import('@/app/api/turn/route');
    const lessonJson = JSON.stringify({ title: 'Reflection of light', explain: 'e', explainAlt: 'a', questions: [{ q: 'Kya light laut-ti hai?', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }] });
    const clarifyJson = JSON.stringify({ clarify: [{ title: 'Reflection of light' }, { title: 'Refraction of light' }] });
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ content: [{ type: 'text', text: calls === 1 ? clarifyJson : lessonJson }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const h = { 'content-type': 'application/json', 'x-saathi-key-anthropic': 'k-test' };
    const turn = async (body: object) => (await POST(new Request('http://x/api/turn', { method: 'POST', headers: h, body: JSON.stringify(body) }))).json();
    const start = await turn({ action: 'start', lang: 'hi' });
    const sessionId = start.sessionId;
    await turn({ sessionId, lang: 'hi', text: 'Riya', confidence: 1 });
    const opts = await turn({ sessionId, lang: 'hi', text: 'rifleksan ya refrakshan', confidence: 0.5 });
    expect(opts.state).toBe('disambiguate');
    await new Promise((r) => setTimeout(r, 50)); // background writing has started/finished
    const before = calls;
    expect(before).toBe(3); // 1 clarify + 2 option lessons written in the background
    const picked = await turn({ sessionId, lang: 'hi', card: 'ai:Reflection of light' });
    expect(picked.state).toBe('question');
    expect(calls).toBe(before); // no new AI call on tap
  });
});
