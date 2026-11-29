import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkRate, clientIp, resetRateLimits } from '@/lib/server/rate-limit';
import { POST as turnPOST } from '@/app/api/turn/route';
import { POST as ttsPOST } from '@/app/api/tts/route';
import { POST as sttPOST } from '@/app/api/stt/route';
import { POST as visualPOST } from '@/app/api/visual/route';

beforeEach(() => resetRateLimits());
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const req = (ip: string) => new Request('http://x/api/turn', { method: 'POST', headers: { 'x-forwarded-for': ip } });

describe('checkRate', () => {
  test('allows up to the limit per IP per window, then refuses with a retry time', () => {
    // One trusted proxy in front, so X-Forwarded-For identifies the client (see the IP test below).
    const env = { RATE_LIMIT_TURN: '3', RATE_LIMIT_WINDOW_MS: '60000', TRUST_PROXY_HOPS: '1' };
    for (let i = 0; i < 3; i++) expect(checkRate('turn', req('1.1.1.1'), env, 1000).ok).toBe(true);
    const r = checkRate('turn', req('1.1.1.1'), env, 1000);
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThan(0);
    expect(checkRate('turn', req('2.2.2.2'), env, 1000).ok).toBe(true); // other IPs unaffected
    expect(checkRate('tts', req('1.1.1.1'), env, 1000).ok).toBe(true); // separate bucket per route
    expect(checkRate('turn', req('1.1.1.1'), env, 62_000).ok).toBe(true); // next window
  });
  test('0 turns the limit off', () => {
    for (let i = 0; i < 500; i++) expect(checkRate('visual', req('3.3.3.3'), { RATE_LIMIT_VISUAL: '0' }).ok).toBe(true);
  });
  test('sensible defaults without any env', () => {
    let n = 0;
    while (checkRate('visual', req('4.4.4.4'), {}).ok && n < 1000) n++;
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThan(1000);
  });
  test('client IP (changed with the final review): X-Forwarded-For only counts behind trusted proxies', () => {
    const r = new Request('http://x', { headers: { 'x-forwarded-for': 'spoofed, 10.0.0.5' } });
    expect(clientIp(r, {})).toBe('direct'); // no trusted proxy: a client can't pick its own bucket
    expect(clientIp(r, { TRUST_PROXY_HOPS: '1' })).toBe('10.0.0.5');
    expect(clientIp(new Request('http://x', { headers: { 'x-forwarded-for': 'a, 9.9.9.9, 10.0.0.5' } }), { TRUST_PROXY_HOPS: '2' })).toBe('9.9.9.9');
  });
});

describe('routes return 429 JSON when limited', () => {
  const json = { 'content-type': 'application/json', 'x-forwarded-for': '7.7.7.7' };
  test.each([
    ['turn', () => turnPOST(new Request('http://x/api/turn', { method: 'POST', headers: json, body: '{}' }))],
    ['tts', () => ttsPOST(new Request('http://x/api/tts', { method: 'POST', headers: json, body: '{"text":"hi"}' }))],
    ['visual', () => visualPOST(new Request('http://x/api/visual', { method: 'POST', headers: json, body: '{"idea":"x"}' }))],
    ['stt', () => { const fd = new FormData(); fd.append('audio', new Blob([new Uint8Array([1])]), 'a.webm'); return sttPOST(new Request('http://x/api/stt', { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.7' }, body: fd })); }],
  ] as const)('%s', async (name, call) => {
    vi.stubEnv(`RATE_LIMIT_${name.toUpperCase()}`, '1');
    await call();
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toMatch(/^\d+$/);
    expect(await res.json()).toMatchObject({ error: 'rate-limited' });
  });
});
