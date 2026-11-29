import { afterEach, describe, expect, test, vi } from 'vitest';
import { clientIp, DEFAULT_LIMITS } from '@/lib/server/rate-limit';
import * as api from '@/lib/client/api';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const settings = { keys: {}, choice: {}, remember: false };
const blob = new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' });
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('I4: the client cannot choose its own rate-limit identity', () => {
  test('without a trusted proxy, X-Forwarded-For is ignored', () => {
    const a = new Request('http://x', { headers: { 'x-forwarded-for': '1.1.1.1' } });
    const b = new Request('http://x', { headers: { 'x-forwarded-for': '2.2.2.2' } });
    expect(clientIp(a, {})).toBe(clientIp(b, {}));
  });
  test('a named trusted header wins (Cloudflare tunnel: cf-connecting-ip)', () => {
    const r = new Request('http://x', { headers: { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': 'spoofed' } });
    expect(clientIp(r, { RATE_LIMIT_IP_HEADER: 'cf-connecting-ip' })).toBe('203.0.113.9');
  });
  test('with N trusted proxies, the entry N from the right is the client', () => {
    const r = new Request('http://x', { headers: { 'x-forwarded-for': 'spoofed, 9.9.9.9, 10.0.0.5' } });
    expect(clientIp(r, { TRUST_PROXY_HOPS: '1' })).toBe('10.0.0.5');
    expect(clientIp(r, { TRUST_PROXY_HOPS: '2' })).toBe('9.9.9.9');
  });
  test('defaults fit a class of ~30 children on one school network', () => {
    expect(DEFAULT_LIMITS.turn).toBeGreaterThanOrEqual(300);
    expect(DEFAULT_LIMITS.stt).toBeGreaterThanOrEqual(300);
    expect(DEFAULT_LIMITS.tts).toBeGreaterThanOrEqual(600);
  });
});

describe('I2: only an unreadable clip counts as "didn\'t hear"; a provider failure falls back', () => {
  test('502 bad-request → empty hear', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(502, { error: 'stt-failed', reason: 'bad-request' })));
    expect(await api.stt(blob, 'hi', settings)).toEqual({ text: '', confidence: 0 });
  });
  test.each(['quota', 'rate', 'server', 'timeout', 'network'])('502 %s → null (use the browser)', async (reason) => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(502, { error: 'stt-failed', reason })));
    expect(await api.stt(blob, 'hi', settings)).toBeNull();
  });
});

describe('I3: rate limits are temporary, not a reason to switch off the server for the session', () => {
  test('stt 429 → "busy" (browser for this one utterance)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(429, { error: 'rate-limited', retryAfter: 3 }, { 'retry-after': '3' })));
    expect(await api.stt(blob, 'hi', settings)).toBe('busy');
  });
  test('tts 429 → "busy"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(429, { error: 'rate-limited', retryAfter: 3 })));
    expect(await api.tts('x', 'warm', 'hi', settings)).toBe('busy');
  });
  test('turn 429 waits Retry-After and retries once', async () => {
    const ok = { sessionId: 's', say: 'hi', lang: 'hi', show: {} };
    const f = vi.fn().mockResolvedValueOnce(reply(429, { error: 'rate-limited', retryAfter: 1 }, { 'retry-after': '1' })).mockResolvedValueOnce(reply(200, ok));
    vi.stubGlobal('fetch', f);
    const t0 = Date.now();
    const r = await api.turn({ lang: 'hi', action: 'start' }, settings);
    expect(r.sessionId).toBe('s');
    expect(f).toHaveBeenCalledTimes(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
  });
  test('the speaker uses the browser voice for a busy line but keeps the server voice on', async () => {
    vi.resetModules();
    vi.doMock('@/lib/client/api', () => ({ tts: vi.fn(async () => 'busy') }));
    const spoken: string[] = [];
    class Utt { voice = null; lang = ''; rate = 1; pitch = 1; onend: (() => void) | null = null; onerror = null; constructor(public text: string) {} }
    vi.stubGlobal('SpeechSynthesisUtterance', Utt);
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }], addEventListener: () => {}, removeEventListener: () => {}, cancel: () => {}, speak: (u: Utt) => { spoken.push(u.text); setTimeout(() => u.onend?.(), 1); } });
    const { Speaker } = await import('@/lib/client/speaker');
    const onFallback = vi.fn();
    const s = new Speaker(() => ({ settings, lang: 'hi' }), () => {}, onFallback);
    s.serverOn = true;
    await s.speak('Namaste', { lang: 'hi' } as never);
    expect(spoken.join(' ')).toContain('Namaste');
    expect(s.failed).toBe(false);
    expect(onFallback).not.toHaveBeenCalled();
    vi.doUnmock('@/lib/client/api');
  });
});
