import { afterEach, describe, expect, test, vi } from 'vitest';
import { call } from '@/lib/plugins/http';
import { classify } from '@/lib/plugins/errors';
import { ProviderAuthError, ProviderError } from '@/lib/plugins/types';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { gemini } from '@/lib/plugins/llm/gemini';
import { elevenlabsTts, clearTtsCache } from '@/lib/plugins/tts/elevenlabs';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const KEY = 'sk-secret-key-0123456789';
const stub = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

describe('classify: per provider', () => {
  test.each([
    ['anthropic', 401, '{"error":{"type":"authentication_error"}}', 'auth'],
    ['anthropic', 429, '{"error":{"type":"rate_limit_error"}}', 'rate'],
    ['anthropic', 529, '{"error":{"type":"overloaded_error"}}', 'server'],
    ['anthropic', 400, '{"error":{"message":"Your credit balance is too low"}}', 'quota'],
    ['anthropic', 400, '{"error":{"message":"model: not found"}}', 'bad-request'],
    ['openai', 429, '{"error":{"code":"insufficient_quota"}}', 'quota'],
    ['openai', 429, '{"error":{"code":"rate_limit_exceeded"}}', 'rate'],
    ['openai', 404, '{"error":{"code":"model_not_found"}}', 'bad-request'],
    ['gemini', 400, '{"error":{"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}', 'auth'],
    ['gemini', 400, '{"error":{"message":"Invalid JSON payload"}}', 'bad-request'],
    ['gemini', 429, '{"error":{"status":"RESOURCE_EXHAUSTED","message":"You exceeded your current quota"}}', 'quota'],
    ['elevenlabs', 401, '{"detail":{"status":"quota_exceeded","message":"This request exceeds your quota"}}', 'quota'],
    ['elevenlabs', 401, '{"detail":{"status":"invalid_api_key"}}', 'auth'],
    ['elevenlabs', 422, '{"detail":{"status":"invalid_language_code"}}', 'bad-request'],
    ['sarvam', 403, '{"error":{"message":"Invalid API key"}}', 'auth'],
    ['sarvam', 503, 'busy', 'server'],
  ] as const)('%s %i %s -> %s', (provider, status, body, reason) => {
    expect(classify(provider, status, body)).toBe(reason);
  });
});

describe('call()', () => {
  const ctx = { key: KEY };
  test('non-2xx throws ProviderError with reason, status and a redacted excerpt', async () => {
    stub(429, `{"error":{"code":"rate_limit_exceeded","message":"slow down, key ${KEY}"}}`);
    const err = (await call('openai', 'https://x', {}, ctx).catch((e) => e)) as ProviderError;
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.reason).toBe('rate');
    expect(err.status).toBe(429);
    expect(err.excerpt).toContain('slow down');
    expect(err.excerpt).not.toContain(KEY);
    expect(err.message).not.toContain(KEY);
  });
  test('401 is a ProviderAuthError (a ProviderError with reason auth)', async () => {
    stub(401, '{}');
    const err = await call('anthropic', 'https://x', {}, ctx).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderAuthError);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.reason).toBe('auth');
  });
  test('network failure and timeout are classified', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    expect((await call('openai', 'https://x', {}, ctx).catch((e) => e)).reason).toBe('network');
    vi.stubGlobal('fetch', vi.fn((_u: unknown, init?: RequestInit) => new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))));
    expect((await call('openai', 'https://x', {}, ctx, 5).catch((e) => e)).reason).toBe('timeout');
  });
});

describe('plugins surface classified errors', () => {
  test('Gemini 400 "API key not valid" is a rejected key', async () => {
    stub(400, '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}');
    await expect(gemini.makeLesson('magnet', 'hi', { key: KEY })).rejects.toBeInstanceOf(ProviderAuthError);
  });
  test('ElevenLabs quota on a 401 is quota, not a rejected key', async () => {
    clearTtsCache();
    stub(401, '{"detail":{"status":"quota_exceeded"}}');
    const err = await elevenlabsTts.synthesize('x', 'warm', 'hi', { key: KEY, voiceId: 'v' }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).not.toBeInstanceOf(ProviderAuthError);
    expect(err.reason).toBe('quota');
  });
  test('Anthropic 500 is a server error, not a silent null', async () => {
    stub(500, '{"error":"boom"}');
    const err = await anthropic.makeLesson('magnet', 'hi', { key: KEY }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.reason).toBe('server');
  });
});
