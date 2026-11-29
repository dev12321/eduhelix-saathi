import { afterEach, describe, expect, test, vi } from 'vitest';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { openai } from '@/lib/plugins/llm/openai';
import { gemini } from '@/lib/plugins/llm/gemini';
import { parseLesson } from '@/lib/plugins/llm/prompt';
import { ProviderAuthError, type LLMPlugin } from '@/lib/plugins/types';
import type { Lesson } from '@/lib/engine/types';

const KEY = 'secret-key-abc123';
const LESSON = {
  title: 'Magnet', titleHi: 'चुंबक', subject: 'Science', emoji: '🧲', restated: 'magnet kaise kaam karta hai',
  explain: 'Magnet loha kheenchta hai.', explainAlt: 'Fridge magnet socho.',
  questions: [
    { q: 'Magnet loha kheenchta hai ya lakdi?', answer: { kind: 'words', accept: ['loha'], reject: ['lakdi'] }, say: 'loha', hint: 'Kil kis se bani hai?' },
    { q: 'Kya magnet ke do pole hote hain?', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'North aur south.' },
    { q: 'Ek magnet ke kitne pole?', answer: { kind: 'number', value: 2 }, say: '2', hint: 'North aur south gino.' },
    { q: 'extra', answer: { kind: 'number', value: 1 }, say: '1', hint: 'h' },
  ],
  next: 'magnet ke pole',
};

// Each provider wraps the model's text differently.
const wrap: Record<string, (text: string) => unknown> = {
  anthropic: (text) => ({ content: [{ type: 'text', text }] }),
  openai: (text) => ({ choices: [{ message: { content: text } }] }),
  gemini: (text) => ({ candidates: [{ content: { parts: [{ text }] } }] }),
};

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('parseLesson', () => {
  test('accepts a lesson wrapped in prose and keeps at most 3 questions', () => {
    const l = parseLesson('Here you go:\n' + JSON.stringify(LESSON) + '\nDone.');
    expect(l?.title).toBe('Magnet');
    expect(l?.source).toBe('ai');
    expect(l?.questions).toHaveLength(3);
    expect(l?.id).toMatch(/^ai-/);
  });
  test('offTopic, malformed and wrong-shape answers give null', () => {
    expect(parseLesson('{"offTopic": true}')).toBeNull();
    expect(parseLesson('not json')).toBeNull();
    expect(parseLesson(JSON.stringify({ ...LESSON, questions: [{ q: 'x', answer: { kind: 'essay' }, say: 'x', hint: 'x' }] }))).toBeNull();
    expect(parseLesson(JSON.stringify({ ...LESSON, explain: 5 }))).toBeNull();
  });
});

const cases: [string, LLMPlugin][] = [['anthropic', anthropic], ['openai', openai], ['gemini', gemini]];

describe.each(cases)('%s plugin', (id, plugin) => {
  const ctx = { key: KEY, model: plugin.defaultModel };

  test('returns a parsed lesson', async () => {
    mockFetch(200, wrap[id](JSON.stringify(LESSON)));
    const l = (await plugin.makeLesson('magnet kaise kaam karta hai', 'hi', ctx)) as Lesson | null;
    expect(l?.title).toBe('Magnet');
    expect(l?.questions).toHaveLength(3);
  });

  test('sends the key only in its auth header, never in the URL or body', async () => {
    const f = mockFetch(200, wrap[id](JSON.stringify(LESSON)));
    await plugin.makeLesson('magnet', 'hi', ctx);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).not.toContain(KEY);
    expect(String(init?.body)).not.toContain(KEY);
    expect(JSON.stringify(init?.headers)).toContain(KEY);
  });

  test('the doubt and language reach the model', async () => {
    const f = mockFetch(200, wrap[id](JSON.stringify(LESSON)));
    await plugin.makeLesson('magnet kaise kaam karta hai', 'ta', ctx);
    const body = String(f.mock.calls[0][1]?.body);
    expect(body).toContain('magnet kaise kaam karta hai');
    expect(body).toContain('Tamil');
  });

  test('off-topic answer gives null', async () => {
    mockFetch(200, wrap[id]('{"offTopic": true}'));
    expect(await plugin.makeLesson('movie batao', 'hi', ctx)).toBeNull();
  });

  test('401 throws ProviderAuthError', async () => {
    mockFetch(401, { error: 'bad key' });
    await expect(plugin.makeLesson('magnet', 'hi', ctx)).rejects.toBeInstanceOf(ProviderAuthError);
  });

  test('500 throws a ProviderError with reason "server" (so the next provider can be tried)', async () => {
    mockFetch(500, { error: 'boom' });
    await expect(plugin.makeLesson('magnet', 'hi', ctx)).rejects.toMatchObject({ reason: 'server', status: 500 });
  });
});
