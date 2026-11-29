import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { describeProviders, registerForTest, resolve } from '@/lib/plugins/registry';
import { clearRejected, markRejected } from '@/lib/plugins/rejected';
import { runPlugin } from '@/lib/server/run-plugin';
import { ProviderAuthError, ProviderError, type LLMPlugin, type STTPlugin } from '@/lib/plugins/types';
import { LANGUAGES } from '@/lib/lang/registry';

const h = (o: Record<string, string> = {}) => new Headers(o);
const llm = (id: 'anthropic' | 'openai' | 'gemini', envKey: string): LLMPlugin => ({
  id, label: id, kind: 'llm', envKey, defaultModel: `${id}-model`, complete: async () => null, makeLesson: async () => null, makeVisual: async () => null,
});
const stt = (id: 'elevenlabs' | 'sarvam' | 'openai', envKey: string, supports?: STTPlugin['supports']): STTPlugin => ({
  id, label: id, kind: 'stt', envKey, defaultModel: 'm', transcribe: async () => null, ...(supports ? { supports } : {}),
});

beforeEach(() => {
  clearRejected();
  registerForTest('llm', [llm('anthropic', 'ANTHROPIC_API_KEY'), llm('openai', 'OPENAI_API_KEY'), llm('gemini', 'GEMINI_API_KEY')]);
  registerForTest('stt', [stt('elevenlabs', 'ELEVENLABS_API_KEY'), stt('sarvam', 'SARVAM_API_KEY'), stt('openai', 'OPENAI_API_KEY')]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('BYOK first', () => {
  test("the user's own key is used before a server key", () => {
    const r = resolve('llm', h({ 'x-saathi-key-openai': 'user-o' }), { ANTHROPIC_API_KEY: 'srv-a' });
    expect(r.plugin?.id).toBe('openai');
    expect(r.ctx?.keySource).toBe('byok');
    expect(r.candidates.map((c) => c.plugin.id)).toEqual(['openai', 'anthropic']);
  });
  test("the server's LLM_PROVIDER does not override the user's own key", () => {
    expect(resolve('llm', h({ 'x-saathi-key-gemini': 'g' }), { ANTHROPIC_API_KEY: 'a', LLM_PROVIDER: 'anthropic' }).plugin?.id).toBe('gemini');
  });
  test("the user's explicit choice still wins", () => {
    expect(resolve('llm', h({ 'x-saathi-key-gemini': 'g', 'x-saathi-provider-llm': 'anthropic' }), { ANTHROPIC_API_KEY: 'a' }).plugin?.id).toBe('anthropic');
  });
});

describe('priority per capability and language', () => {
  const keys = { ELEVENLABS_API_KEY: 'e', SARVAM_API_KEY: 's', OPENAI_API_KEY: 'o' };
  test('STT default: Sarvam first for Indic languages, ElevenLabs first for English', () => {
    expect(resolve('stt', h(), keys, 'hi').plugin?.id).toBe('sarvam');
    expect(resolve('stt', h(), keys, 'ta').plugin?.id).toBe('sarvam');
    expect(resolve('stt', h(), keys, 'en').plugin?.id).toBe('elevenlabs');
  });
  test('STT_ORDER overrides; STT_ORDER_<LANG> overrides it for one language; unlisted providers come after', () => {
    expect(resolve('stt', h(), { ...keys, STT_ORDER: 'openai,elevenlabs' }, 'hi').candidates.map((c) => c.plugin.id)).toEqual(['openai', 'elevenlabs', 'sarvam']);
    expect(resolve('stt', h(), { ...keys, STT_ORDER: 'openai', STT_ORDER_EN: 'sarvam' }, 'en').plugin?.id).toBe('sarvam');
    expect(resolve('llm', h(), { ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g', LLM_ORDER: 'gemini' }).plugin?.id).toBe('gemini');
  });
  test('a provider with no code for the language is skipped, never defaulted to Hindi', () => {
    registerForTest('stt', [stt('sarvam', 'SARVAM_API_KEY', (l) => l !== 'en'), stt('openai', 'OPENAI_API_KEY')]);
    expect(resolve('stt', h(), keys, 'en').plugin?.id).toBe('openai');
    registerForTest('stt', [stt('sarvam', 'SARVAM_API_KEY', (l) => l !== 'en')]);
    expect(resolve('stt', h(), keys, 'en').plugin).toBeNull();
    expect(describeProviders(h(), keys, 'en').stt.active).toBe('browser');
  });
  test('real plugins skip a language the registry has no code for', async () => {
    const { sarvamStt } = await import('@/lib/plugins/stt/sarvam');
    const { elevenlabsTts } = await import('@/lib/plugins/tts/elevenlabs');
    expect(sarvamStt.supports?.('ta')).toBe(true);
    const saved = LANGUAGES.ta.stt.sarvam;
    delete LANGUAGES.ta.stt.sarvam;
    try { expect(sarvamStt.supports?.('ta')).toBe(false); } finally { LANGUAGES.ta.stt.sarvam = saved; }
    expect(elevenlabsTts.supports?.('gu')).toBe(true);
  });
});

describe('rejected keys', () => {
  test('a key the provider rejected is reported as rejected and skipped', () => {
    markRejected('anthropic', 'bad-a');
    const r = resolve('llm', h({ 'x-saathi-key-anthropic': 'bad-a' }), { OPENAI_API_KEY: 'o' });
    expect(r.state.anthropic).toBe('rejected');
    expect(r.plugin?.id).toBe('openai');
    expect(r.rejected).toEqual(['anthropic']);
    const d = describeProviders(h({ 'x-saathi-key-anthropic': 'bad-a' }), {});
    expect(d.llm.providers.find((p) => p.id === 'anthropic')?.state).toBe('rejected');
    expect(JSON.stringify(d)).not.toContain('bad-a');
  });
  test('a different (fixed) key is not affected', () => {
    markRejected('anthropic', 'bad-a');
    expect(resolve('llm', h({ 'x-saathi-key-anthropic': 'good-a' }), {}).state.anthropic).toBe('byok');
  });
});

describe('runPlugin falls through', () => {
  const env = (o: Record<string, string>) => { for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ELEVENLABS_API_KEY', 'SARVAM_API_KEY']) vi.stubEnv(k, o[k] || ''); };
  test('a non-auth failure tries the next keyed provider', async () => {
    env({ ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o' });
    const seen: string[] = [];
    const r = await runPlugin('llm', h(), async (p) => {
      seen.push(p.id);
      if (p.id === 'anthropic') throw new ProviderError('anthropic', 'quota', 429, 'out of credit');
      return 'ok';
    });
    expect(seen).toEqual(['anthropic', 'openai']);
    expect(r).toMatchObject({ value: 'ok', provider: 'openai', state: 'server' });
  });
  test('an auth failure marks the key rejected, tries the next, and is reported', async () => {
    env({ OPENAI_API_KEY: 'o' });
    const r = await runPlugin('llm', h({ 'x-saathi-key-anthropic': 'bad' }), async (p) => {
      if (p.id === 'anthropic') throw new ProviderAuthError('anthropic', 401);
      return 'ok';
    });
    expect(r).toMatchObject({ value: 'ok', provider: 'openai', rejected: ['anthropic'] });
    expect(describeProviders(h({ 'x-saathi-key-anthropic': 'bad' }), {}).llm.providers[0].state).toBe('rejected');
  });
  test('all failing: the last failure and its reason are returned; logs never contain keys', async () => {
    env({ ANTHROPIC_API_KEY: 'srv-secret-a', OPENAI_API_KEY: 'srv-secret-o' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await runPlugin('llm', h(), async (p) => { throw new ProviderError(p.id, 'server', 500, 'boom srv-secret-a'); });
    expect(r).toMatchObject({ value: null, provider: 'openai', error: 'server' });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/srv-secret/);
  });
  test('only a rejected key: state rejected', async () => {
    env({});
    const r = await runPlugin('llm', h({ 'x-saathi-key-anthropic': 'bad2' }), async () => { throw new ProviderAuthError('anthropic', 401); });
    expect(r).toMatchObject({ value: null, provider: 'anthropic', state: 'rejected' });
    // Next time the known-bad key is not even tried.
    const fn = vi.fn(async () => 'x');
    const again = await runPlugin('llm', h({ 'x-saathi-key-anthropic': 'bad2' }), fn);
    expect(fn).not.toHaveBeenCalled();
    expect(again).toMatchObject({ value: null, provider: 'anthropic', state: 'rejected' });
  });
  test('a null result (e.g. off-topic) is final, not a reason to pay a second provider', async () => {
    env({ ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o' });
    const fn = vi.fn(async () => null);
    expect((await runPlugin('llm', h(), fn)).provider).toBe('anthropic');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
