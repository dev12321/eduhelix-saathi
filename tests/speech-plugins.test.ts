import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { elevenlabsTts, PREMADE_VOICE_ID, clearTtsCache } from '@/lib/plugins/tts/elevenlabs';
import { elevenlabsStt } from '@/lib/plugins/stt/elevenlabs';
import { sarvamStt } from '@/lib/plugins/stt/sarvam';
import { openaiStt } from '@/lib/plugins/stt/openai';
import { ProviderAuthError, type STTPlugin } from '@/lib/plugins/types';

const KEY = 'secret-voice-key-777';
const AUDIO = new Uint8Array([1, 2, 3, 4]);

function mockFetch(status: number, body: unknown, binary = false) {
  const fn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    binary
      ? new Response(new Uint8Array([9, 9, 9]), { status, headers: { 'content-type': 'audio/mpeg' } })
      : new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => { clearTtsCache(); delete process.env.ELEVENLABS_VOICE_ID; });
afterEach(() => vi.unstubAllGlobals());

describe('ElevenLabs TTS', () => {
  const ctx = { key: KEY, model: 'eleven_v4', voiceId: 'voiceABC' };

  test('uses eleven_v4 with the mood tag and mood settings', async () => {
    const f = mockFetch(200, null, true);
    const out = await elevenlabsTts.synthesize('Shabaash!', 'excited', 'hi', ctx);
    expect(out?.mime).toBe('audio/mpeg');
    expect(out?.audio.length).toBe(3);
    const body = JSON.parse(String(f.mock.calls[0][1]?.body));
    expect(body.model_id).toBe('eleven_v4');
    expect(body.text).toBe('[excited] Shabaash!');
    expect(body.voice_settings.stability).toBeLessThan(0.4);
  });

  test('calm lines are more stable than excited ones', async () => {
    const f = mockFetch(200, null, true);
    await elevenlabsTts.synthesize('Socho', 'calm', 'hi', ctx);
    expect(JSON.parse(String(f.mock.calls[0][1]?.body)).voice_settings.stability).toBeGreaterThanOrEqual(0.55);
  });

  test('ignores a non-v4 model in ctx: always eleven_v4', async () => {
    const f = mockFetch(200, null, true);
    await elevenlabsTts.synthesize('Hi', 'warm', 'hi', { ...ctx, model: 'eleven_multilingual_v2' });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body)).model_id).toBe('eleven_v4');
  });

  test('voice id: ctx, then env, then premade', async () => {
    const f = mockFetch(200, null, true);
    await elevenlabsTts.synthesize('a', 'warm', 'hi', ctx);
    expect(String(f.mock.calls[0][0])).toContain('/text-to-speech/voiceABC');
    process.env.ELEVENLABS_VOICE_ID = 'envVoice';
    await elevenlabsTts.synthesize('b', 'warm', 'hi', { key: KEY });
    expect(String(f.mock.calls[1][0])).toContain('/text-to-speech/envVoice');
    delete process.env.ELEVENLABS_VOICE_ID;
    await elevenlabsTts.synthesize('c', 'warm', 'hi', { key: KEY }, { voicesFile: '/nonexistent.json' });
    expect(String(f.mock.calls[2][0])).toContain('/text-to-speech/' + PREMADE_VOICE_ID);
  });

  test('cache hit makes no second request', async () => {
    const f = mockFetch(200, null, true);
    await elevenlabsTts.synthesize('Same line', 'warm', 'hi', ctx);
    await elevenlabsTts.synthesize('Same line', 'warm', 'hi', ctx);
    expect(f).toHaveBeenCalledTimes(1);
  });

  test('key only in the xi-api-key header', async () => {
    const f = mockFetch(200, null, true);
    await elevenlabsTts.synthesize('x', 'warm', 'hi', ctx);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).not.toContain(KEY);
    expect(String(init?.body)).not.toContain(KEY);
    expect((init?.headers as Record<string, string>)['xi-api-key']).toBe(KEY);
  });

  test('401 throws ProviderAuthError', async () => {
    mockFetch(401, {});
    await expect(elevenlabsTts.synthesize('x', 'warm', 'hi', ctx)).rejects.toBeInstanceOf(ProviderAuthError);
  });
});

const sttCases: [string, STTPlugin, unknown, unknown][] = [
  ['elevenlabs', elevenlabsStt, { text: 'fraction kya hota hai', words: [{ text: 'fraction', logprob: -0.1 }, { text: 'kya', logprob: -0.3 }] }, { text: '' }],
  ['sarvam', sarvamStt, { transcript: 'fraction kya hota hai', language_code: 'hi-IN' }, { transcript: '' }],
  ['openai', openaiStt, { text: 'fraction kya hota hai' }, { text: '' }],
];

describe.each(sttCases)('%s STT', (_id, plugin, okBody, emptyBody) => {
  const ctx = { key: KEY, model: plugin.defaultModel };

  test('parses the transcript; confidence is a 0-1 score only where the provider gives one, else null', async () => {
    mockFetch(200, okBody);
    const r = await plugin.transcribe(AUDIO, 'audio/webm', 'hi', ctx);
    expect(r?.text).toBe('fraction kya hota hai');
    if (_id === 'elevenlabs') {
      expect(r!.confidence).toBeGreaterThan(0.5);
      expect(r!.confidence).toBeLessThanOrEqual(1);
    } else {
      expect(r!.confidence).toBeNull();
    }
  });

  test('empty transcript gives confidence 0', async () => {
    mockFetch(200, emptyBody);
    expect(await plugin.transcribe(AUDIO, 'audio/webm', 'hi', ctx)).toEqual({ text: '', confidence: 0 });
  });

  test('sends multipart without the key in the body or URL', async () => {
    const f = mockFetch(200, okBody);
    await plugin.transcribe(AUDIO, 'audio/webm', 'hi', ctx);
    const [url, init] = f.mock.calls[0];
    expect(init?.body).toBeInstanceOf(FormData);
    const fd = init?.body as FormData;
    for (const [, v] of fd.entries()) if (typeof v === 'string') expect(v).not.toContain(KEY);
    expect(String(url)).not.toContain(KEY);
  });

  test('401 throws ProviderAuthError', async () => {
    mockFetch(401, {});
    await expect(plugin.transcribe(AUDIO, 'audio/webm', 'hi', ctx)).rejects.toBeInstanceOf(ProviderAuthError);
  });
});

test('ElevenLabs STT maps the language to its 3-letter code', async () => {
  const f = mockFetch(200, { text: 'x' });
  await elevenlabsStt.transcribe(AUDIO, 'audio/webm', 'ta', { key: KEY });
  expect((f.mock.calls[0][1]?.body as FormData).get('language_code')).toBe('tam');
});

test('Sarvam STT sends saaras transcribe mode and the IN locale', async () => {
  const f = mockFetch(200, { transcript: 'x' });
  await sarvamStt.transcribe(AUDIO, 'audio/webm', 'bn', { key: KEY, model: 'saaras:v3' });
  const fd = f.mock.calls[0][1]?.body as FormData;
  expect(fd.get('language_code')).toBe('bn-IN');
  expect(fd.get('model')).toBe('saaras:v3');
  expect(fd.get('mode')).toBe('transcribe');
});

test('audio file extension follows the MIME type (Safari sends audio/x-m4a)', async () => {
  const { audioExt } = await import('@/lib/plugins/stt/form');
  expect(audioExt('audio/x-m4a')).toBe('m4a');
  expect(audioExt('audio/mp4')).toBe('m4a');
  expect(audioExt('audio/ogg;codecs=opus')).toBe('ogg');
  expect(audioExt('audio/webm;codecs=opus')).toBe('webm');
});
