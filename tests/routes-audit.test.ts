import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { GET as statusGET } from '@/app/api/status/route';
import { POST as sttPOST } from '@/app/api/stt/route';
import { POST as ttsPOST } from '@/app/api/tts/route';
import { POST as visualPOST } from '@/app/api/visual/route';
import { LANG_CODES } from '@/lib/lang/registry';
import { clearRejected } from '@/lib/plugins/rejected';

const KEY_ENV = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ELEVENLABS_API_KEY', 'SARVAM_API_KEY', 'ELEVENLABS_VOICE_ID'];
beforeEach(() => { clearRejected(); for (const k of KEY_ENV) vi.stubEnv(k, ''); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const stt = (lang: string, h: Record<string, string>) => {
  const fd = new FormData();
  fd.append('audio', new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' }), 'a.webm');
  fd.append('lang', lang);
  return sttPOST(new Request('http://x/api/stt', { method: 'POST', headers: h, body: fd }));
};

describe('/api/stt', () => {
  test('confidence is null when the provider gives none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ transcript: 'haan' }), { status: 200 })));
    expect(await (await stt('hi', { 'x-saathi-key-sarvam': 'k' })).json()).toEqual({ text: 'haan', confidence: null, provider: 'sarvam' });
  });
  test('the registry language code is sent', async () => {
    const f = vi.fn(async (_u: unknown, _i?: RequestInit) => new Response(JSON.stringify({ transcript: 'x' }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    await stt('gu', { 'x-saathi-key-sarvam': 'k' });
    expect((f.mock.calls[0][1]?.body as FormData).get('language_code')).toBe('gu-IN');
  });
  test('an unknown language is a 400, never silently Hindi', async () => {
    const res = await stt('xx', { 'x-saathi-key-sarvam': 'k' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('unsupported-lang');
  });
  test('quota on the first provider falls through to the next', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string | URL | Request) => String(u).includes('sarvam')
      ? new Response('{"error":{"message":"quota exhausted"}}', { status: 429 })
      : new Response(JSON.stringify({ text: 'haan', words: [{ text: 'haan', logprob: -0.05 }] }), { status: 200 })));
    const j = await (await stt('hi', { 'x-saathi-key-sarvam': 'k', 'x-saathi-key-elevenlabs': 'e' })).json();
    expect(j.provider).toBe('elevenlabs');
    expect(j.confidence).toBeGreaterThan(0.9);
  });
  test('a failure says why (reason), never the key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"rate limited for sv-key-1"}', { status: 429 })));
    const res = await stt('hi', { 'x-saathi-key-sarvam': 'sv-key-1' });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ error: 'stt-failed', provider: 'sarvam', reason: 'rate' });
    expect(text).not.toContain('sv-key-1');
  });
});

describe('/api/tts', () => {
  test('too-long text is refused; unknown language is 400', async () => {
    const post = (body: unknown) => ttsPOST(new Request('http://x/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', 'x-saathi-key-elevenlabs': 'k' }, body: JSON.stringify(body) }));
    expect((await post({ text: 'a'.repeat(5000) })).status).toBe(400);
    expect((await post({ text: 'hi', lang: 'zz' })).status).toBe(400);
  });
});

describe('/api/status', () => {
  test('lists all registry languages, and reports a rejected key after it was rejected', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    const h = { 'x-saathi-key-elevenlabs': 'el-bad-77' };
    await ttsPOST(new Request('http://x/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: '{"text":"Namaste"}' }));
    const res = await statusGET(new Request('http://x/api/status?lang=ta', { headers: h }));
    const text = await res.text();
    const s = JSON.parse(text);
    expect(s.languages).toEqual([...LANG_CODES]);
    expect(s.capabilities.tts.providers[0]).toMatchObject({ id: 'elevenlabs', state: 'rejected', supported: true });
    expect(s.capabilities.tts.active).toBe('browser');
    expect(text).not.toContain('el-bad-77');
  });
});

describe('/api/visual cache', () => {
  const SNIP = '<svg viewBox="0 0 1 1"></svg>';
  const reply = () => new Response(JSON.stringify({ content: [{ type: 'text', text: SNIP }] }), { status: 200 });
  const post = (body: Record<string, unknown>, h: Record<string, string> = { 'x-saathi-key-anthropic': 'k' }) =>
    visualPOST(new Request('http://x/api/visual', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }));
  test('one drawing per provider + language + idea (changed: explain is not part of the key, so the lesson turn\'s early start and the browser share it); a hit still needs a key and names the provider', async () => {
    const f = vi.fn(async () => reply());
    vi.stubGlobal('fetch', f);
    const base = { idea: 'lever cache test', title: 'Lever', lang: 'hi' };
    await post({ ...base, explain: 'one' });
    const hit = await (await post({ ...base, explain: 'two' })).json();
    expect(f).toHaveBeenCalledTimes(1);
    expect(hit).toMatchObject({ html: SNIP, provider: 'anthropic' });
    await post({ ...base, explain: 'one', lang: 'ta' });
    expect(f).toHaveBeenCalledTimes(2);
    // Changed with the simulation library: an already-drawn simulation is served even without a key.
    expect((await post({ ...base, explain: 'one' }, {})).status).toBe(200);
    expect((await post({ ...base, idea: 'zebra quantum telescope never drawn' }, {})).status).toBe(503);
  });
});
