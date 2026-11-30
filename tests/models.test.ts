import { afterEach, describe, expect, test, vi } from 'vitest';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { improveChoices, resolveImproveChoice } from '@/lib/plugins/llm/choices';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const capture = (stop = 'end_turn') => {
  const bodies: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
    bodies.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'ok' }], stop_reason: stop }), { status: 200 });
  }));
  return bodies;
};
const ctx = { key: 'k' };

describe('gameplay runs on the cheap, fast model', () => {
  test('Claude Haiku by default, at low effort for a conversation turn', async () => {
    const seen = capture();
    expect(await anthropic.complete('s', 'u', ctx, { task: 'live' })).toBe('ok');
    expect(seen[0].body.model).toBe('claude-haiku-5-5');
    expect(seen[0].body.output_config).toEqual({ effort: 'low' });
    expect(seen[0].body.fallbacks).toBeUndefined(); // Haiku has no server-side fallback
  });

  test('drawing a simulation during play also uses Haiku', async () => {
    const seen = capture();
    await anthropic.complete('s', 'u', ctx, { task: 'visual' });
    expect(seen[0].body.model).toBe('claude-haiku-5-5');
    expect(seen[0].body.output_config).toEqual({ effort: 'medium' });
  });
});

describe('improve with AI: the teacher picks the model and effort', () => {
  test('Claude offers three plain-language choices of each, with a default', () => {
    const c = improveChoices('anthropic');
    expect(c?.models.map((m) => m.id)).toEqual(['quick', 'balanced', 'best']);
    expect(c?.efforts.map((e) => e.id)).toEqual(['low', 'medium', 'high']);
    expect(c?.models.every((m) => !/claude|haiku|sonnet|opus/i.test(m.label + m.hint))).toBe(true); // no model names
    expect(c?.defaultModel).toBe('balanced');
  });

  test('other providers have no choices: they use the gameplay model', () => {
    expect(improveChoices('openai')).toBeNull();
    expect(improveChoices('gemini')).toBeNull();
    expect(resolveImproveChoice('openai', { model: 'best', effort: 'high' })).toEqual({});
  });

  test('a choice becomes the model and effort; unknown values fall back to the defaults', () => {
    expect(resolveImproveChoice('anthropic', { model: 'best', effort: 'high' })).toEqual({ model: 'claude-opus-5-5', effort: 'high' });
    expect(resolveImproveChoice('anthropic', { model: 'gpt-9', effort: 'ultra' })).toEqual({ model: 'claude-sonnet-5-5', effort: 'medium' });
  });

  test('the chosen model and effort reach Claude, with refusal fallback on Sonnet and Opus', async () => {
    const seen = capture();
    await anthropic.complete('s', 'u', ctx, { task: 'visual', model: 'claude-opus-5-5', effort: 'high' });
    expect(seen[0].body.model).toBe('claude-opus-5-5');
    expect(seen[0].body.output_config).toEqual({ effort: 'high' });
    expect(seen[0].body.fallbacks).toBe('default');
    expect(seen[0].headers['anthropic-beta']).toBe('server-side-fallback-2026-07-01');
  });

  test('a refused request gives no text', async () => {
    capture('refusal');
    expect(await anthropic.complete('s', 'u', ctx, { task: 'live' })).toBeNull();
  });
});

describe('simulation labels', () => {
  test('English drawings (shared by the translated languages) are plain English, with no Hinglish examples to copy', async () => {
    const { visualSystemPrompt } = await import('@/lib/plugins/llm/prompt');
    const en = visualSystemPrompt('en');
    expect(en).toMatch(/plain, simple English/);
    expect(en).toMatch(/no Hindi or Hinglish/);
    expect(en).not.toMatch(/Aane wali kiran|Darpan/);
    expect(visualSystemPrompt('hi')).toMatch(/Aane wali kiran/); // Hinglish keeps its example
  });
});
