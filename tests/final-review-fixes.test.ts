import { describe, expect, test } from 'vitest';
import * as tutor from '@/lib/engine/tutor';
import { extractFirstName } from '@/lib/engine/nlu';
import { getLocale } from '@/lib/locales';
import type { Session, TurnInput } from '@/lib/engine/types';

const run = async (s: Session, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 1 } : i);
  return out;
};

describe('I5: names keep their original letters', () => {
  test('nukta and Bengali ya-phala survive', () => {
    expect(extractFirstName('माझं नाव ज़ोया आहे', 'mr')).toBe('ज़ोया');
    expect(extractFirstName('আমার নাম জয়া', 'bn')).toBe('জয়া'.normalize('NFC'));
  });
  test('Hinglish romanises with the nukta sound (z, f), not j/ph', async () => {
    const s = tutor.newSession({ id: 'nk', lang: 'hi' });
    await run(s, { action: 'start' }, 'मेरा नाम ज़ोया है');
    expect(s.name).toBe('Zoya');
    const s2 = tutor.newSession({ id: 'nk2', lang: 'hi' });
    await run(s2, { action: 'start' }, 'mera naam फ़ातिमा hai');
    expect(s2.name).toBe('Fatima');
  });
});

describe('I1: switching language mid-lesson continues the same lesson in the new language', () => {
  test('Hinglish friction lesson, child switches to Tamil and answers in Tamil', async () => {
    const s = tutor.newSession({ id: 'sw', lang: 'hi' });
    await run(s, { action: 'start' }, 'Riya', 'friction kya hai');
    expect(s.topic?.id).toBe('friction');
    const ta = getLocale('ta');
    tutor.setLanguage(s, 'ta');
    expect(s.lang).toBe('ta');
    expect(s.topic?.questions[0].q).toBe(ta.topics.friction.questions[0].q);
    const out = await run(s, ta.topics.friction.questions[0].say);
    expect(out.say).not.toMatch(/jawab samajh/);
    expect(out.lang).toBe('ta');
    expect(out.say).toContain(ta.topics.friction.questions[1].q);
  });
  test('setLanguage to the same language changes nothing', async () => {
    const s = tutor.newSession({ id: 'sw2', lang: 'en' });
    await run(s, { action: 'start' }, 'My name is Ananya', 'what is area');
    const before = s.topic;
    tutor.setLanguage(s, 'en');
    expect(s.topic).toBe(before);
  });
});

describe('recap does not repeat the praise word', () => {
  test.each(['hi', 'ta', 'en'] as const)('%s: the last right answer ends with the recap only', async (lang) => {
    const L = getLocale(lang);
    const s = tutor.newSession({ id: 'rp-' + lang, lang });
    await run(s, { action: 'start' }, L.demo.nameLine, { text: L.topics.area.keywords[0], confidence: 1 });
    let out!: Awaited<ReturnType<typeof tutor.turn>>;
    for (const q of L.topics.area.questions) out = await run(s, q.say);
    expect(out.event).toBe('recap');
    expect(out.say).toBe(L.msg.recap({ name: s.name, topic: L.topics.area.title, correct: 3, total: 3 }));
  });
});

describe('I6: the parent summary is written in the language the parent page asks for', () => {
  test('/api/report?lang=ta gives Tamil summaries, ?lang=en English', async () => {
    const { putSession } = await import('@/lib/engine/store');
    const { GET } = await import('@/app/api/report/route');
    const s = tutor.newSession({ id: 'rep-lang', lang: 'hi' });
    await run(s, { action: 'start' }, 'Mera naam Kiran hai', { text: 'area kya hai', confidence: 1 });
    for (const q of getLocale('hi').topics.area.questions) await run(s, q.say);
    putSession(s);
    const ta = await (await GET(new Request('http://x/api/report?lang=ta&all=1'))).json();
    const en = await (await GET(new Request('http://x/api/report?lang=en&name=Kiran&all=1'))).json();
    const kidTa = ta.children.find((c: { name: string }) => c.name === 'Kiran');
    expect(kidTa.summary).toMatch(/[஀-௿]/); // Tamil script
    expect(en.summary).toMatch(/Kiran/);
    expect(en.summary).not.toMatch(/sawal|sahi/);
    expect(ta.lang).toBe('ta');
  });
});

test('a lesson in an Indian script has room: Telugu/Tamil text takes several times the tokens of Roman text', async () => {
  const { TASKS } = await import('@/lib/plugins/config');
  expect(TASKS.lesson.maxTokens).toBeGreaterThanOrEqual(5000);
  expect(TASKS.clarify.maxTokens).toBeGreaterThanOrEqual(1000);
  expect(TASKS.lesson.timeoutMs).toBeGreaterThanOrEqual(60_000);
});
