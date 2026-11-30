import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { chunkTimes, clearTtsCache, elevenlabsTts } from '@/lib/plugins/tts/elevenlabs';
import { POST as ttsPOST } from '@/app/api/tts/route';

beforeEach(() => { clearTtsCache(); vi.stubEnv('ELEVENLABS_VOICE_ID', ''); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

/** ElevenLabs with-timestamps: one character every 0.1 s, tag included. */
function timedFetch() {
  const f = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    const text = JSON.parse(String(init?.body)).text as string;
    const chars = [...text];
    return new Response(JSON.stringify({
      audio_base64: Buffer.from([7, 7]).toString('base64'),
      alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i / 10), character_end_times_seconds: chars.map((_, i) => (i + 1) / 10) },
    }), { status: 200 });
  });
  vi.stubGlobal('fetch', f);
  return f;
}

describe('typewriter timing from ElevenLabs', () => {
  test('per-character times skip the hidden mood tag', () => {
    const tagged = '[warmly] Hi';
    const a = { characters: [...tagged], character_start_times_seconds: [...tagged].map((_, i) => i) };
    expect(chunkTimes('Hi', tagged, a, 11)).toEqual([9, 10]);
  });

  test('a misaligned reply falls back to even spacing over the audio', () => {
    expect(chunkTimes('abcd', '[x] abcd', { characters: ['a'], character_start_times_seconds: [0] }, 2)).toEqual([0, 0.5, 1, 1.5]);
  });

  test('asks the with-timestamps endpoint and returns one time per character', async () => {
    const f = timedFetch();
    const r = await elevenlabsTts.synthesize('Hello', 'warm', 'en', { key: 'k', voiceId: 'v' }, { timing: true });
    expect(String(f.mock.calls[0][0])).toContain('/with-timestamps');
    expect(r?.times).toHaveLength(5);
    expect(r?.times?.[0]).toBeCloseTo(0.9); // "[warmly] " is 9 characters
    expect(r?.audio).toEqual(new Uint8Array([7, 7]));
  });

  test('the route returns audio and times as JSON when asked', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    timedFetch();
    const res = await ttsPOST(new Request('http://x/api/tts', { method: 'POST', body: JSON.stringify({ text: 'Hi  there', lang: 'en', timing: true }), headers: { 'content-type': 'application/json' } }));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.text).toBe('Hi there');
    expect(j.times).toHaveLength(8);
    expect(typeof j.audio).toBe('string');
  });
});
