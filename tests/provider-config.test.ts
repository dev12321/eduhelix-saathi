import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { envValue, isPlaceholder } from '@/lib/plugins/config';
import { readRequestKeys } from '@/lib/plugins/keys';
import { resolve } from '@/lib/plugins/registry';
import '@/lib/plugins';

const h = (o: Record<string, string> = {}) => new Headers(o);

describe('placeholder keys count as unset', () => {
  test('isPlaceholder spots your-…-here values', () => {
    expect(isPlaceholder('your-anthropic-key-here')).toBe(true);
    expect(isPlaceholder(' YOUR-voice-id-HERE ')).toBe(true);
    expect(isPlaceholder('sk-ant-real')).toBe(false);
  });
  test('envValue drops blanks and placeholders', () => {
    expect(envValue({ A: 'your-a-key-here' }, 'A')).toBeUndefined();
    expect(envValue({ A: '  ' }, 'A')).toBeUndefined();
    expect(envValue({ A: ' real ' }, 'A')).toBe('real');
  });
  test('a copied .env.example (placeholders) resolves to no provider at all', () => {
    const env = { ANTHROPIC_API_KEY: 'your-anthropic-key-here', OPENAI_API_KEY: 'your-openai-key-here', GEMINI_API_KEY: 'your-gemini-key-here', ELEVENLABS_API_KEY: 'your-elevenlabs-key-here', SARVAM_API_KEY: 'your-sarvam-key-here' };
    for (const kind of ['llm', 'stt', 'tts'] as const) {
      const r = resolve(kind, h(), env);
      expect(r.plugin, kind).toBeNull();
      expect(Object.values(r.state).every((s) => s === 'not-set')).toBe(true);
    }
  });
  test('a placeholder BYOK header is ignored too', () => {
    expect(readRequestKeys(h({ 'x-saathi-key-openai': 'your-openai-key-here' })).keys).toEqual({});
  });
});

describe('.env.example ships no active keys', () => {
  const text = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
  test('every *_API_KEY and ELEVENLABS_VOICE_ID line is commented out or empty', () => {
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Z_]+(?:_API_KEY|_VOICE_ID))\s*=\s*(.*)$/);
      if (m) expect(m[2].trim(), m[1]).toBe('');
    }
  });
});

describe('BYOK header length', () => {
  test('an over-long key is dropped, never truncated into a wrong key', () => {
    expect(readRequestKeys(h({ 'x-saathi-key-openai': 'k'.repeat(600) })).keys).toEqual({});
    expect(readRequestKeys(h({ 'x-saathi-key-openai': 'k'.repeat(200) })).keys.openai).toHaveLength(200);
  });
});
