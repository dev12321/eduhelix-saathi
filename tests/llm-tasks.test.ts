import { afterEach, describe, expect, test, vi } from 'vitest';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { openai } from '@/lib/plugins/llm/openai';
import { gemini } from '@/lib/plugins/llm/gemini';
import { systemPrompt, visualSystemPrompt } from '@/lib/plugins/llm/prompt';
import { TASKS } from '@/lib/plugins/config';
import { LANGUAGES, LANG_CODES } from '@/lib/lang/registry';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const KEY = 'llm-secret-key-42';
const reply = {
  anthropic: (text: string, stop = 'end_turn') => ({ content: [{ type: 'text', text }], stop_reason: stop }),
  openai: (text: string, stop = 'stop') => ({ choices: [{ message: { content: text }, finish_reason: stop }] }),
  gemini: (text: string, stop = 'STOP') => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: stop }] }),
};
function capture(body: unknown) {
  const f = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal('fetch', f);
  return f;
}
const sent = (f: ReturnType<typeof capture>) => JSON.parse(String(f.mock.calls[0][1]?.body));

describe('maxTokens reaches every provider in its own parameter', () => {
  test('anthropic max_tokens, openai max_completion_tokens, gemini maxOutputTokens', async () => {
    let f = capture(reply.anthropic('x'));
    await anthropic.complete('s', 'u', { key: KEY }, { task: 'visual' });
    expect(sent(f).max_tokens).toBe(TASKS.visual.maxTokens);
    f = capture(reply.openai('x'));
    await openai.complete('s', 'u', { key: KEY }, { task: 'lesson' });
    expect(sent(f).max_completion_tokens).toBe(TASKS.lesson.maxTokens);
    f = capture(reply.gemini('x'));
    await gemini.complete('s', 'u', { key: KEY }, { task: 'clarify', json: true });
    expect(sent(f).generationConfig).toMatchObject({ maxOutputTokens: TASKS.clarify.maxTokens, responseMimeType: 'application/json' });
  });
  test('the visual task gets a longer timeout than a lesson', () => {
    expect(TASKS.visual.timeoutMs).toBeGreaterThan(TASKS.lesson.timeoutMs);
  });
  test('a clarify request (notAbout) uses the clarify budget', async () => {
    const f = capture(reply.anthropic('{"clarify":[]}'));
    await anthropic.makeLesson('x', 'hi', { key: KEY }, { notAbout: 'Fraction' });
    expect(sent(f).max_tokens).toBe(TASKS.clarify.maxTokens);
  });
});

describe('a truncated reply is logged with its stop reason, never with the key', () => {
  test.each([
    ['anthropic', anthropic, reply.anthropic('{"tit', 'max_tokens'), 'max_tokens'],
    ['openai', openai, reply.openai('{"tit', 'length'), 'length'],
    ['gemini', gemini, reply.gemini('{"tit', 'MAX_TOKENS'), 'MAX_TOKENS'],
  ] as const)('%s', async (_id, plugin, body, stop) => {
    capture(body);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await plugin.complete('s', 'u', { key: KEY }, { task: 'lesson' });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain(stop);
    expect(logged).toMatch(/truncat/i);
    expect(logged).not.toContain(KEY);
  });
});

describe('lesson prompt follows the language registry', () => {
  test.each(LANG_CODES.map((c) => [c]))('%s: style, script and answer scripts', (code) => {
    const spec = LANGUAGES[code];
    const p = systemPrompt(code);
    expect(p).toContain(spec.prompt.style);
    for (const s of spec.answerScripts) expect(p).toContain(SCRIPT_WORD[s]);
    expect(p).not.toMatch(/samjhaata hoon/);
  });
  test('Tamil is written in Tamil script, not forced into Roman or Hindi', () => {
    const p = systemPrompt('ta');
    expect(p).toMatch(/Tamil script/);
    expect(p).not.toMatch(/Hindi \(Devanagari\)|Roman AND Devanagari/);
  });
  test('titleHi is the English topic name for non-English lessons; not asked for English', () => {
    expect(systemPrompt('bn')).toMatch(/"titleHi": the same topic name in English/);
    expect(systemPrompt('en')).not.toMatch(/"titleHi"/);
  });
  test('Saathi is male: masculine self-reference only where the language marks it', () => {
    expect(systemPrompt('mr')).toMatch(/masculine/i);
    expect(systemPrompt('mr')).toMatch(/only where/i);
  });
  test('the diagram prompt asks for labels in the language and its script', () => {
    expect(visualSystemPrompt('te')).toContain('Telugu script');
  });
});

const SCRIPT_WORD: Record<string, string> = {
  Latn: 'Roman', Deva: 'Devanagari', Beng: 'Bengali script', Taml: 'Tamil script', Telu: 'Telugu script', Knda: 'Kannada script', Gujr: 'Gujarati script',
};
