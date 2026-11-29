import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearTtsCache, clearVoicesCache, elevenlabsTts, loadVoices, splitForSpeech, TTS_CHUNK_CHARS } from '@/lib/plugins/tts/elevenlabs';
import { LANGUAGES, LANG_CODES } from '@/lib/lang/registry';
import { POST as ttsPOST } from '@/app/api/tts/route';

const KEY = 'tts-secret-key-1';
const SAATHI = 'qELkatB3VhAsqKzVpUKy';

function audioFetch(status = 200) {
  const f = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => new Response(new Uint8Array([1, 2]), { status }));
  vi.stubGlobal('fetch', f);
  return f;
}
const bodyOf = (f: ReturnType<typeof audioFetch>, i = 0) => JSON.parse(String(f.mock.calls[i][1]?.body));

beforeEach(() => { clearTtsCache(); clearVoicesCache(); vi.stubEnv('ELEVENLABS_VOICE_ID', ''); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('language', () => {
  test.each(LANG_CODES.map((c) => [c]))('%s: sends the registry language code', async (code) => {
    const f = audioFetch();
    await elevenlabsTts.synthesize('Namaste', 'warm', code, { key: KEY, voiceId: 'v' });
    expect(bodyOf(f).language_code).toBe(LANGUAGES[code].tts.elevenlabs);
    expect(bodyOf(f).model_id).toBe('eleven_v4');
  });
  test('a language with no ElevenLabs code is not supported (the browser voice is used)', () => {
    expect(elevenlabsTts.supports?.('kn')).toBe(true);
    const saved = LANGUAGES.kn.tts.elevenlabs;
    delete LANGUAGES.kn.tts.elevenlabs;
    try { expect(elevenlabsTts.supports?.('kn')).toBe(false); } finally { LANGUAGES.kn.tts.elevenlabs = saved; }
  });
});

describe('voices.json: a voice per language', () => {
  test('the shipped file maps every language to the Saathi voice, with it as default', () => {
    const v = loadVoices(path.join(process.cwd(), 'voices.json'));
    expect(v.default).toBe(SAATHI);
    for (const c of LANG_CODES) expect(v.byLang[c], c).toBe(SAATHI);
  });
  test('a per-language id wins over the default; the file is read once', async () => {
    const file = path.join(os.tmpdir(), `voices-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify({ saathi: { voice_id: 'defaultV', voices: { ta: 'tamilV' } } }));
    const read = vi.spyOn(fs, 'readFileSync');
    const f = audioFetch();
    await elevenlabsTts.synthesize('a', 'warm', 'ta', { key: KEY, keySource: 'server' }, { voicesFile: file });
    await elevenlabsTts.synthesize('b', 'warm', 'bn', { key: KEY, keySource: 'server' }, { voicesFile: file });
    expect(String(f.mock.calls[0][0])).toContain('/text-to-speech/tamilV');
    expect(String(f.mock.calls[1][0])).toContain('/text-to-speech/defaultV');
    expect(read.mock.calls.filter((c) => c[0] === file)).toHaveLength(1);
  });
  test('a placeholder ELEVENLABS_VOICE_ID is ignored', async () => {
    vi.stubEnv('ELEVENLABS_VOICE_ID', 'your-voice-id-here');
    const f = audioFetch();
    await elevenlabsTts.synthesize('a', 'warm', 'hi', { key: KEY, keySource: 'server' });
    expect(String(f.mock.calls[0][0])).toContain(`/text-to-speech/${SAATHI}`);
  });
});

describe('cache', () => {
  test('key includes language, mood, voice and the caller key', async () => {
    const f = audioFetch();
    const ctx = { key: KEY, voiceId: 'v' };
    await elevenlabsTts.synthesize('Same', 'warm', 'hi', ctx);
    await elevenlabsTts.synthesize('Same', 'warm', 'hi', ctx);
    expect(f).toHaveBeenCalledTimes(1);
    await elevenlabsTts.synthesize('Same', 'warm', 'mr', ctx);
    await elevenlabsTts.synthesize('Same', 'calm', 'hi', ctx);
    await elevenlabsTts.synthesize('Same', 'warm', 'hi', { ...ctx, voiceId: 'w' });
    await elevenlabsTts.synthesize('Same', 'warm', 'hi', { ...ctx, key: 'other-key' });
    expect(f).toHaveBeenCalledTimes(5);
  });
  test('a cached line is never served to a caller whose key is rejected', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', '');
    const post = (key: string) => ttsPOST(new Request('http://x/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', 'x-saathi-key-elevenlabs': key }, body: JSON.stringify({ text: 'Cached line', mood: 'warm', lang: 'hi' }) }));
    audioFetch(200);
    expect((await post('good-key')).status).toBe(200);
    audioFetch(401);
    expect((await post('bad-key')).status).toBe(401);
  });
});

describe('long text is chunked on sentence boundaries, not truncated', () => {
  const sentence = (i: number) => `Yeh vakya number ${i} hai aur thoda lamba bhi hai taaki chunk bane.`;
  const long = Array.from({ length: 40 }, (_, i) => sentence(i)).join(' ');
  test('splitForSpeech keeps every word and ends chunks at sentence ends', () => {
    const parts = splitForSpeech(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(' ')).toBe(long);
    for (const p of parts) { expect(p.length).toBeLessThanOrEqual(TTS_CHUNK_CHARS); expect(p).toMatch(/\.$/); }
  });
  test('Indic full stops (।) count as sentence ends; a giant sentence splits at spaces', () => {
    const hi = Array.from({ length: 60 }, () => 'यह एक लंबा वाक्य है जो चलता रहता है।').join(' ');
    for (const p of splitForSpeech(hi)) expect(p).toMatch(/।$/);
    const noStops = 'shabd '.repeat(400).trim();
    const parts = splitForSpeech(noStops);
    expect(parts.join(' ')).toBe(noStops);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(TTS_CHUNK_CHARS);
  });
  test('synthesize sends one request per chunk and joins the audio', async () => {
    const f = audioFetch();
    const out = await elevenlabsTts.synthesize(long, 'warm', 'hi', { key: KEY, voiceId: 'v' });
    const n = splitForSpeech(long).length;
    expect(f).toHaveBeenCalledTimes(n);
    expect(out?.audio.length).toBe(2 * n);
    expect(bodyOf(f, 0).text.startsWith('[warmly] ')).toBe(true);
  });
});
