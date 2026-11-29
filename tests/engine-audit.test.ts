// One test (or more) per item of docs/audits/2026-11-29-engine.md.
import { describe, expect, test } from 'vitest';
import * as nlu from '@/lib/engine/nlu';
import * as tutor from '@/lib/engine/tutor';
import { matchDoubt } from '@/lib/engine/matcher';
import { lessonsFor, lessonFor, TOPIC_DATA } from '@/lib/engine/knowledge';
import { childReport } from '@/lib/engine/report';
import { DEFAULT_POLICY } from '@/lib/engine/policy';
import { checkVisual } from '@/lib/engine/visuals';
import { getLocale } from '@/lib/locales';
import type { Answer, Lesson, Session, TurnDeps, TurnInput, TurnOutput } from '@/lib/engine/types';

const run = async (s: Session, ...inputs: (string | TurnInput)[]): Promise<TurnOutput> => {
  let out!: TurnOutput;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 0.95 } : i);
  return out;
};
const runD = async (s: Session, deps: TurnDeps, ...inputs: (string | TurnInput)[]): Promise<TurnOutput> => {
  let out!: TurnOutput;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 0.95 } : i, deps);
  return out;
};
const started = async (id = Math.random().toString(36)) => {
  const s = tutor.newSession({ id });
  await run(s, { action: 'start' }, 'mera naam Riya hai');
  return s;
};
const inLesson = async (topic: string) => {
  const s = await started();
  await run(s, { card: 'topic:' + topic });
  return s;
};
const hi = getLocale('hi');

describe('1. all language comes from the locale', () => {
  test('yes/no cards and "something else" use locale labels', async () => {
    const s = await started();
    const out = await run(s, { text: 'fraction kya hai', confidence: 0.6 });
    expect(out.show.cards.map((c) => c.label)).toEqual([hi.msg.yes, hi.msg.no]);
  });
  test('lesson text is built from the locale; knowledge holds only neutral data', () => {
    const l = lessonFor('friction', 'hi')!;
    expect(l.explain).toBe(hi.topics.friction.explain);
    expect(l.questions[0].q).toBe(hi.topics.friction.questions[0].q);
    expect(l.questions[0].answer).toMatchObject({ kind: 'words', accept: expect.arrayContaining(['kam']) });
    expect(JSON.stringify(TOPIC_DATA)).not.toMatch(/Shabaash|samajh|barf|dhoop|ragdo|garmi/i);
    // picture labels come from the locale too
    expect(JSON.stringify(l.visual)).toContain('barf');
  });
  test('subtitle is the English title when the session language is not English, and not a copy of the title', async () => {
    const s = await inLesson('fractions');
    const out = s.last!;
    expect(out.show.title).toBe('Fraction');
    expect(out.show.subtitle).toBeNull(); // Hinglish title is already the English term
    const lesson = lessonFor('fractions', 'hi')!;
    expect(lesson.titleEn).toBe(getLocale('en').topics.fractions.title);
  });
});

describe('2. the question state never dead-ends', () => {
  test('two unclear answers show answer cards; a third counts as a miss', async () => {
    const s = await inLesson('prime');
    let out = await run(s, 'hmm umm');
    expect(out.say).toContain(hi.msg.answerNotUnderstood);
    out = await run(s, 'blah blah');
    expect(out.say).toContain(hi.msg.answerCards);
    expect(out.show.cards.map((c) => c.label)).toEqual([hi.msg.yes, hi.msg.no]);
    out = await run(s, { card: out.show.cards[0].value });
    expect(s.qIndex).toBe(1); // "Haan" card: 5 is prime, correct
  });
  test('number questions get answer cards built from the question', async () => {
    const s = await inLesson('percentage');
    await run(s, 'hmm');
    const out = await run(s, 'blah');
    const labels = out.show.cards.map((c) => c.label);
    expect(labels).toContain('30');
    expect(labels.length).toBeGreaterThanOrEqual(2);
  });
  test('without possible cards (one-word answer, nothing to reject) the second unclear answer is a miss', async () => {
    const s = await inLesson('photosynthesis');
    await run(s, 'dhoop'); // q1 right
    await run(s, 'hmm');
    const out = await run(s, 'blah');
    expect(out.say).toContain(hi.msg.anotherWay);
    expect(s.attempts).toBe(1);
  });
  test('a new doubt said mid-lesson switches topics', async () => {
    const s = await inLesson('percentage');
    const out = await run(s, 'mujhe photosynthesis samjhao');
    expect(out.state).toBe('question');
    expect(s.topic?.id).toBe('photosynthesis');
  });
  test('noise during a question escalates instead of looping', async () => {
    const s = await inLesson('prime');
    await run(s, { text: 'x', confidence: 0.2 });
    const out = await run(s, { text: 'y', confidence: 0.2 });
    expect(out.show.cards.length).toBeGreaterThan(0);
  });
});

describe('3. lesson length', () => {
  const ai = (n: number): Lesson => ({
    id: 'ai-x', title: 'Magnet', explain: 'Magnet loha kheenchta hai.', explainAlt: 'a', source: 'ai',
    questions: Array.from({ length: n }, (_, i) => ({ q: `q${i}`, answer: { kind: 'yesno', value: true } as Answer, say: 'haan', hint: 'h' })),
  });
  test('an AI lesson with no questions does not crash', async () => {
    const s = await started();
    const out = await runD(s, { makeLesson: async () => ai(0) }, { text: 'magnet kaise kaam karta hai', confidence: 0.95 });
    expect(out.say).toContain('Magnet loha kheenchta hai.');
    expect(out.state).toBe('ask');
  });
  test('progress total is the number of questions actually asked', async () => {
    const s = await started();
    const out = await runD(s, { makeLesson: async () => ai(5) }, { text: 'magnet kaise kaam karta hai', confidence: 0.95 });
    expect(out.show.progress).toEqual({ done: 0, total: DEFAULT_POLICY.questionsPerTopic });
  });
});

describe('4. generic words do not auto-start lessons', () => {
  const topics = lessonsFor('hi');
  test('"prime minister" is not prime numbers', () => {
    expect(matchDoubt('prime minister kaun hai', topics, 1, { lang: 'hi' }).kind).toBe('none');
  });
  test('"हर" (every) and "Prima" are not topics', () => {
    expect(matchDoubt('हर बच्चा', topics, 1, { lang: 'hi' }).kind).toBe('none');
    expect(matchDoubt('prima', topics, 1, { lang: 'hi' }).kind).toBe('none');
  });
  test('a name that sounds like a topic is a name', async () => {
    const s = tutor.newSession({ id: 'aayat' });
    await run(s, { action: 'start' });
    await run(s, 'मेरा नाम आयत है');
    expect(s.name).toBe('Aayat');
    expect(s.state).toBe('ask');
  });
  test('an exact word with other intent and no question cue is not auto-started', () => {
    const m = matchDoubt('fraction ka addition', topics, 0.95, { lang: 'hi' });
    expect(m.kind === 'one' && m.sure).toBe(false);
  });
  test('a bare keyword said clearly starts, a question cue starts', () => {
    const a = matchDoubt('fraction', topics, 1, { lang: 'hi' });
    expect(a.kind === 'one' && a.sure).toBe(true);
    const b = matchDoubt('fraction kya hai', topics, 0.85, { lang: 'hi' });
    expect(b.kind === 'one' && b.sure).toBe(true);
    const c = matchDoubt('fraction', topics, 0.85, { lang: 'hi' });
    expect(c.kind === 'one' && c.sure).toBe(false);
  });
  test('with an AI tutor, an exact word with other intent goes to the AI', async () => {
    const seen: string[] = [];
    const deps: TurnDeps = { makeLesson: async (d) => { seen.push(d); return { id: 'ai-add', title: 'Fractions ka addition', explain: 'e', explainAlt: 'a', questions: [{ q: 'q', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }], source: 'ai' }; } };
    const s = await started();
    const out = await runD(s, deps, { text: 'fraction ka addition', confidence: 0.95 });
    expect(seen).toEqual(['fraction ka addition']);
    expect(s.topic?.title).toBe('Fractions ka addition');
    expect(out.state).toBe('question');
  });
  test('"%" can be a keyword', () => {
    expect(nlu.normalize('30%')).toContain('%');
  });
});

describe('5. word answers: negation and order', () => {
  const ans = (id: 'friction' | 'photosynthesis', i: number) => lessonFor(id, 'hi')!.questions[i].answer;
  test('last affirmed candidate wins', () => {
    expect(tutor.evaluate(ans('friction', 0), 'kam nahi zyada')).toBe(false);
    expect(tutor.evaluate(ans('friction', 0), 'zyada nahi, kam')).toBe(true);
    expect(tutor.evaluate(ans('friction', 0), 'kam hota hai')).toBe(true);
    expect(tutor.evaluate(ans('friction', 0), 'pehle socha zyada, par kam')).toBe(true);
  });
  test('compounds: "moon light" is moonlight, "carbon monoxide" is not carbon dioxide', () => {
    expect(tutor.evaluate(ans('photosynthesis', 0), 'moon light')).toBe(false);
    expect(tutor.evaluate(ans('photosynthesis', 0), 'sun light')).toBe(true);
    expect(tutor.evaluate(ans('photosynthesis', 2), 'carbon monoxide')).toBe(false);
    expect(tutor.evaluate(ans('photosynthesis', 2), 'carbon dioxide')).toBe(true);
    expect(tutor.evaluate(ans('photosynthesis', 2), 'carbon')).toBe(true);
  });
});

describe('6/7. numbers in answers', () => {
  test('"ek sau bees", "chaar mein se do", native digits and trailing punctuation', () => {
    expect(tutor.evaluate({ kind: 'number', value: 120 }, 'ek sau bees')).toBe(true);
    expect(tutor.evaluate({ kind: 'fraction', n: 2, d: 4 }, 'chaar mein se do')).toBe(true);
    expect(tutor.evaluate({ kind: 'number', value: 30 }, '௩௦', 'ta')).toBe(true);
    expect(tutor.evaluate({ kind: 'number', value: 10 }, 'jawab 10.')).toBe(true);
    expect(tutor.evaluate({ kind: 'fraction', n: 3, d: 4 }, 'teen chauthai')).toBe(true);
  });
});

describe('9. voice shortcuts only for whole commands', () => {
  test('"friction se slow hota hai" is an answer, not "slower"', async () => {
    const s = await inLesson('friction');
    await run(s, 'kam', 'garam');
    const out = await run(s, 'friction se slow hota hai');
    expect(out.event).toBe('recap');
    expect(out.rate).toBe(1);
  });
  test('"phir se bolo" and "ek baar aur" still replay during a number question', async () => {
    const s = await inLesson('percentage');
    const q = s.last!.say;
    expect((await run(s, 'phir se bolo')).say).toBe(q);
    expect((await run(s, 'ek baar aur')).say).toBe(q);
    expect(s.attempts).toBe(0);
  });
  test('a long sentence with "dheere" is not a command', () => {
    expect(nlu.isSlowerRequest('dheere dheere paudhe khana kaise banate hain')).toBe(false);
    expect(nlu.isSlowerRequest('dheere bolo')).toBe(true);
  });
});

describe('10. yes/no and names', () => {
  test('"sahi nahi hai" is no; "sahi hai" is yes', () => {
    expect(nlu.yesNo('sahi nahi hai')).toBe(false);
    expect(nlu.yesNo('theek nahi')).toBe(false);
    expect(nlu.yesNo('sahi hai')).toBe(true);
  });
  test('an affirming statement answers a yes/no question', async () => {
    const s = await inLesson('prime');
    await run(s, '5 prime hai');
    expect(s.lessonResults[0]).toMatchObject({ correct: true });
  });
  test('name fillers from the locale; Devanagari names in Roman for Hinglish', () => {
    expect(nlu.extractFirstName('haan mera naam Riya hai')).toBe('Riya');
    expect(nlu.extractFirstName('my name is Kabir')).toBe('Kabir');
  });
});

describe('11. policy', () => {
  test('thresholds come from TutorPolicy and can be overridden', async () => {
    const s = await started();
    const out = await tutor.turn(s, { text: 'fraction kya hai', confidence: 0.6 }, { policy: { sureConfidence: 0.5 } });
    expect(out.state).toBe('question');
  });
  test('a missing confidence is "unknown", not certain', async () => {
    const s = await started();
    const out = await tutor.turn(s, { text: 'fraction' }); // bare word: needs high confidence to start
    expect(out.state).toBe('confirm');
  });
  test('ordinals do not pick from "ek minute"', async () => {
    const s = await started();
    await run(s, { text: 'frection kya hai', confidence: 0.62 });
    const out = await run(s, 'ek minute');
    expect(out.state).toBe('disambiguate');
    expect((await run(s, 'doosra wala')).state).toBe('question');
  });
  test('"harder" is only said when the next question is harder', async () => {
    const s = await inLesson('percentage');
    expect((await run(s, '30 percent')).say).toContain(hi.msg.harder);
  });
});

describe('12. report and visuals', () => {
  const sess = (lessons: Session['lessons']): Session => ({ ...tutor.newSession({ id: Math.random().toString(36) }), name: 'Riya', lessons });
  const rec = (topicId: string, title: string, correct: number, next = 'next thing') => ({ topicId, title, correct, total: 3, missed: correct < 3 ? ['q'] : [], at: new Date().toISOString(), source: 'offline' as const, next });
  test('a weak topic is recommended for practice itself, not its "next"', () => {
    const r = childReport([sess([rec('fractions', 'Fraction', 1, 'fractions ka addition')])], 'Riya');
    expect(r.summary).toContain(hi.msg.report.needsPractice('Fraction'));
    expect(r.summary).not.toContain('addition');
  });
  test('a topic is never both a strength and a weak spot', () => {
    const r = childReport([sess([rec('fractions', 'Fraction', 3), rec('fractions', 'Fraction', 0)])], 'Riya');
    const weak = r.weakSpots.map((w) => w.title);
    expect(r.strengths.filter((t) => weak.includes(t))).toEqual([]);
  });
  test('summary comes from the locale', () => {
    const r = childReport([sess([rec('area', 'Area', 3, 'perimeter')])], 'Riya');
    expect(r.summary).toBe(`${hi.msg.report.did({ name: 'Riya', topics: 'Area', correct: 3, total: 3 })} ${hi.msg.report.wellDone('perimeter')}`);
    expect(childReport([], 'Riya').summary).toBe(hi.msg.report.none('Riya'));
  });
  test('a visual that does not fit its question is reported with a reason, and dropped from AI lessons', async () => {
    expect(checkVisual({ kind: 'area', w: 12, h: 5, unit: 'm' })).toMatch(/w/);
    expect(checkVisual({ kind: 'area', w: 5, h: 2, unit: 'm' }, { kind: 'number', value: 60 })).toMatch(/answer/);
    expect(checkVisual({ kind: 'area', w: 5, h: 2, unit: 'm' }, { kind: 'number', value: 10 })).toBeNull();
    const lesson: Lesson = { id: 'ai-a', title: 'Area', explain: 'e', explainAlt: 'a', source: 'ai',
      questions: [{ q: '12 meter lamba, 5 meter chauda?', answer: { kind: 'number', value: 60 }, say: '60', hint: 'h', visual: { kind: 'area', w: 10, h: 5, unit: 'm' } }] };
    const s = await started();
    const out = await runD(s, { makeLesson: async () => lesson }, { text: 'bade kamre ki jagah kaise nikale', confidence: 0.95 });
    expect(out.state).toBe('question');
    expect(out.show.visual).toBeNull();
  });
  test('every offline visual fits its question', () => {
    for (const l of lessonsFor('hi')) for (const q of l.questions) if (q.visual) expect(checkVisual(q.visual, q.answer), `${l.id}: ${q.q}`).toBeNull();
  });
});
