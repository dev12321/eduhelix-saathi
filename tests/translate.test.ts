import { afterEach, describe, expect, test, vi } from 'vitest';
import { clearTranslationCache, translateLines, translatesVia } from '@/lib/server/translate';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); clearTranslationCache(); });

const sarvam = (fn: (input: string) => string, seen: Record<string, unknown>[] = []) => vi.fn(async (_u: string, init: RequestInit) => {
  const b = JSON.parse(String(init.body)) as Record<string, string>;
  seen.push(b);
  return new Response(JSON.stringify({ translated_text: fn(b.input), source_language_code: 'en-IN' }), { status: 200 });
});

describe('which languages go through Sarvam', () => {
  test('six Indian languages, only with a Sarvam key; never English, Hindi or Hinglish', () => {
    vi.stubEnv('SARVAM_API_KEY', 'k');
    const h = new Headers();
    for (const l of ['ta', 'te', 'kn', 'bn', 'mr', 'gu'] as const) expect(translatesVia(l, h)?.target).toMatch(/-IN$/);
    for (const l of ['en', 'hi', 'hi-deva'] as const) expect(translatesVia(l, h)).toBeNull();
    vi.stubEnv('SARVAM_API_KEY', '');
    expect(translatesVia('ta', h)).toBeNull();
    expect(translatesVia('ta', new Headers({ 'x-saathi-key-sarvam': 'mine' }))?.key).toBe('mine'); // bring your own key
  });
});

describe('Saathi\'s name', () => {
  test('is protected from translation and spelled right (சாதி means caste in Tamil)', async () => {
    const seen: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', sarvam((t) => t.replace('I am', 'நான்').replace('Saathi', 'சாதி'), seen));
    const [out] = (await translateLines(['I am Saathi'], 'ta-IN', 'k', 'ta')) as string[];
    expect(seen[0].input).toBe('I am {{1}}');
    expect(out).toBe('நான் {{1}}'.replace('{{1}}', 'சாத்தி'));
  });
});

describe('translating a reply', () => {
  test('all lines in one request, with the model that keeps line breaks', async () => {
    const seen: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', sarvam((t) => t.split('\n').map((l) => `TA(${l})`).join('\n'), seen));
    const out = await translateLines(['Hello Riya!', 'Yes', 'Photosynthesis'], 'ta-IN', 'k');
    expect(out).toEqual(['TA(Hello Riya!)', 'TA(Yes)', 'TA(Photosynthesis)']);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ source_language_code: 'en-IN', target_language_code: 'ta-IN', model: 'sarvam-translate:v1' });
  });

  test('if the lines come back merged, each is translated on its own', async () => {
    const seen: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', sarvam((t) => (t.includes('\n') ? 'merged' : `TA(${t})`), seen));
    expect(await translateLines(['a', 'b'], 'ta-IN', 'k')).toEqual(['TA(a)', 'TA(b)']);
    expect(seen).toHaveLength(3);
  });

  test('repeated lines come from the cache; empty lines stay empty', async () => {
    const seen: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', sarvam((t) => t.split('\n').map((l) => `TA(${l})`).join('\n'), seen));
    await translateLines(['Namaste'], 'ta-IN', 'k');
    expect(await translateLines(['Namaste', ''], 'ta-IN', 'k')).toEqual(['TA(Namaste)', '']);
    expect(seen).toHaveLength(1);
  });

  test('a failed call gives null (the caller decides what to show)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"code":"rate_limit_exceeded_error"}}', { status: 429 })));
    expect(await translateLines(['Hello'], 'ta-IN', 'k')).toBeNull();
  });
});
