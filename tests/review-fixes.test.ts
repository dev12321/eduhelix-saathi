import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRunGuard } from '@/lib/client/run-guard';
import * as api from '@/lib/client/api';
import { elevenlabsTts, PREMADE_VOICE_ID, clearTtsCache } from '@/lib/plugins/tts/elevenlabs';
import { resolve, register } from '@/lib/plugins/registry';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('run guard (one voice loop at a time)', () => {
  test('a newer run makes the older token stale', () => {
    const g = createRunGuard();
    const a = g.begin();
    expect(g.isCurrent(a)).toBe(true);
    const b = g.begin();
    expect(g.isCurrent(a)).toBe(false);
    expect(g.isCurrent(b)).toBe(true);
  });
  test('cancel makes every token stale', () => {
    const g = createRunGuard();
    const a = g.begin();
    g.cancel();
    expect(g.isCurrent(a)).toBe(false);
  });
});

describe('BYOK ElevenLabs key never gets the server-only Saathi voice', () => {
  test('resolve marks where the key came from', () => {
    register('tts', [elevenlabsTts]);
    expect(resolve('tts', new Headers({ 'x-saathi-key-elevenlabs': 'mine' }), { ELEVENLABS_API_KEY: 'srv' }).ctx?.keySource).toBe('byok');
    expect(resolve('tts', new Headers(), { ELEVENLABS_API_KEY: 'srv' }).ctx?.keySource).toBe('server');
  });
  test('byok key without a voice id uses the premade voice, even with ELEVENLABS_VOICE_ID and voices.json set', async () => {
    clearTtsCache();
    vi.stubEnv('ELEVENLABS_VOICE_ID', 'serverVoice');
    const f = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', f);
    await elevenlabsTts.synthesize('x', 'warm', 'hi', { key: 'mine', keySource: 'byok' });
    expect(String(f.mock.calls[0][0])).toContain('/text-to-speech/' + PREMADE_VOICE_ID);
    await elevenlabsTts.synthesize('y', 'warm', 'hi', { key: 'srv', keySource: 'server' });
    expect(String(f.mock.calls[1][0])).toContain('/text-to-speech/serverVoice');
  });
});

describe('client stt: a provider failure on one clip is a failed hear, not a reason to give up', () => {
  const blob = new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' });
  const settings = { keys: {}, choice: {}, remember: false };
  test('502 stt-failed for an unusable clip (bad-request) → empty text with confidence 0', async () => {
    // Changed with the final review: only "bad-request" is a failed hear; outages fall back to the browser.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"stt-failed","reason":"bad-request"}', { status: 502 })));
    expect(await api.stt(blob, 'hi', settings)).toEqual({ text: '', confidence: 0 });
  });
  test('503 key-not-set → null (switch to the browser)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"key-not-set"}', { status: 503 })));
    expect(await api.stt(blob, 'hi', settings)).toBeNull();
  });
  test('401 → null and reports the rejection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    const onRejected = vi.fn();
    expect(await api.stt(blob, 'hi', settings, onRejected)).toBeNull();
    expect(onRejected).toHaveBeenCalledWith('stt');
  });
  test('confidence null (provider gave none) stays null = unknown; a number passes through', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"text":"aadha","confidence":null,"provider":"sarvam"}', { status: 200 })));
    expect(await api.stt(blob, 'hi', settings)).toEqual({ text: 'aadha', confidence: null });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"text":"aadha","confidence":0.8}', { status: 200 })));
    expect(await api.stt(blob, 'hi', settings)).toEqual({ text: 'aadha', confidence: 0.8 });
  });
  test('network error → null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await api.stt(blob, 'hi', settings)).toBeNull();
  });
});
