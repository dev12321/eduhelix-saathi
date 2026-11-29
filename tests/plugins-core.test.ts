import { beforeEach, describe, expect, test } from 'vitest';
import { readRequestKeys, redact } from '@/lib/plugins/keys';
import { describeProviders, registerForTest, resolve } from '@/lib/plugins/registry';
import type { LLMPlugin, STTPlugin, TTSPlugin } from '@/lib/plugins/types';

const llm = (id: 'anthropic' | 'openai' | 'gemini', envKey: string): LLMPlugin => ({
  id, label: id, kind: 'llm', envKey, modelEnv: id === 'anthropic' ? 'CLAUDE_MODEL' : undefined, defaultModel: `${id}-model`, complete: async () => null, makeLesson: async () => null, makeVisual: async () => null,
});
const stt = (id: 'elevenlabs' | 'sarvam' | 'openai', envKey: string): STTPlugin => ({
  id, label: id, kind: 'stt', envKey, defaultModel: 'm', transcribe: async () => null,
});
const tts: TTSPlugin = { id: 'elevenlabs', label: 'ElevenLabs', kind: 'tts', envKey: 'ELEVENLABS_API_KEY', defaultModel: 'eleven_v4', synthesize: async () => null };

const h = (o: Record<string, string> = {}) => new Headers(o);

beforeEach(() => {
  registerForTest('llm', [llm('anthropic', 'ANTHROPIC_API_KEY'), llm('openai', 'OPENAI_API_KEY'), llm('gemini', 'GEMINI_API_KEY')]);
  registerForTest('stt', [stt('elevenlabs', 'ELEVENLABS_API_KEY'), stt('sarvam', 'SARVAM_API_KEY'), stt('openai', 'OPENAI_API_KEY')]);
  registerForTest('tts', [tts]);
});

describe('readRequestKeys', () => {
  test('reads keys, choices and voice from x-saathi headers', () => {
    const r = readRequestKeys(h({ 'x-saathi-key-anthropic': 'user-k', 'x-saathi-provider-llm': 'gemini', 'x-saathi-voice': 'v1', 'x-other': 'z' }));
    expect(r.keys).toEqual({ anthropic: 'user-k' });
    expect(r.choice).toEqual({ llm: 'gemini' });
    expect(r.voiceId).toBe('v1');
  });
  test('ignores unknown providers and blank values', () => {
    const r = readRequestKeys(h({ 'x-saathi-key-evil': 'x', 'x-saathi-key-openai': '  ' }));
    expect(r.keys).toEqual({});
  });
});

describe('resolve', () => {
  test('byok overrides env', () => {
    const r = resolve('llm', h({ 'x-saathi-key-anthropic': 'user-k' }), { ANTHROPIC_API_KEY: 'env-k' });
    expect(r.plugin?.id).toBe('anthropic');
    expect(r.ctx?.key).toBe('user-k');
    expect(r.state.anthropic).toBe('byok');
  });
  test('auto picks first keyed provider', () => {
    const r = resolve('llm', h(), { OPENAI_API_KEY: 'o' });
    expect(r.plugin?.id).toBe('openai');
    expect(r.state.anthropic).toBe('not-set');
    expect(r.state.openai).toBe('server');
  });
  test('explicit choice without a key falls through to auto', () => {
    const r = resolve('llm', h({ 'x-saathi-provider-llm': 'gemini' }), { ANTHROPIC_API_KEY: 'a' });
    expect(r.plugin?.id).toBe('anthropic');
  });
  test('explicit choice with a key wins over auto order', () => {
    const r = resolve('stt', h({ 'x-saathi-provider-stt': 'sarvam' }), { ELEVENLABS_API_KEY: 'e', SARVAM_API_KEY: 's' });
    expect(r.plugin?.id).toBe('sarvam');
    expect(r.ctx?.key).toBe('s');
  });
  test('browser/none forces the fallback', () => {
    expect(resolve('stt', h({ 'x-saathi-provider-stt': 'browser' }), { ELEVENLABS_API_KEY: 'e' }).plugin).toBeNull();
    expect(resolve('llm', h({ 'x-saathi-provider-llm': 'none' }), { ANTHROPIC_API_KEY: 'a' }).plugin).toBeNull();
  });
  test('model comes from env override, else the plugin default; voice from header', () => {
    const r = resolve('llm', h(), { ANTHROPIC_API_KEY: 'a', CLAUDE_MODEL: 'claude-x' });
    expect(r.ctx?.model).toBe('claude-x');
    expect(resolve('llm', h(), { OPENAI_API_KEY: 'o' }).ctx?.model).toBe('openai-model');
    expect(resolve('tts', h({ 'x-saathi-voice': 'vv' }), { ELEVENLABS_API_KEY: 'e' }).ctx?.voiceId).toBe('vv');
  });
  test('no keys anywhere: fallbacks', () => {
    for (const kind of ['llm', 'stt', 'tts'] as const) expect(resolve(kind, h(), {}).plugin).toBeNull();
    const d = describeProviders(h(), {});
    expect(d.llm.active).toBe('offline');
    expect(d.stt.active).toBe('browser');
    expect(d.tts.active).toBe('browser');
  });
});

describe('secrets never leak', () => {
  test('describeProviders output has no key material', () => {
    const d = describeProviders(h({ 'x-saathi-key-anthropic': 'user-k-123456' }), { ELEVENLABS_API_KEY: 'env-e-987654' });
    const json = JSON.stringify(d);
    expect(json).not.toContain('user-k-123456');
    expect(json).not.toContain('env-e-987654');
    expect(d.llm.active).toBe('anthropic');
    expect(d.llm.providers.find((p) => p.id === 'anthropic')?.state).toBe('byok');
  });
  test('redact replaces every occurrence of every secret', () => {
    expect(redact('bad key sk-1 and again sk-1, also k2', ['sk-1', 'k2', ''])).toBe('bad key [key] and again [key], also [key]');
  });
});

describe('server-side provider selection env vars', () => {
  test('STT_PROVIDER=browser forces the fallback even with a key', () => {
    expect(resolve('stt', h(), { ELEVENLABS_API_KEY: 'e', STT_PROVIDER: 'browser' }).plugin).toBeNull();
  });
  test('LLM_PROVIDER picks a keyed provider; a user header choice still wins', () => {
    const env = { ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g', LLM_PROVIDER: 'gemini' };
    expect(resolve('llm', h(), env).plugin?.id).toBe('gemini');
    expect(resolve('llm', h({ 'x-saathi-provider-llm': 'anthropic' }), env).plugin?.id).toBe('anthropic');
  });
});
