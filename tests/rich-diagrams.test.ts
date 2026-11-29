import { describe, expect, test } from 'vitest';
import { parseVisual, VISUAL_PROMPT } from '@/lib/engine/visuals';
import { parseVisualHtml, visualSystemPrompt } from '@/lib/plugins/llm/prompt';
import { TASKS } from '@/lib/plugins/config';
import { lessonFor } from '@/lib/engine/knowledge';
import { visualToShow } from '@/components/visuals/caption';

describe('science gets animated simulations, not flowcharts', () => {
  test('the lesson prompt steers science topics to a custom simulation and keeps flow for abstract steps', () => {
    expect(VISUAL_PROMPT).toMatch(/science/i);
    expect(VISUAL_PROMPT).toMatch(/simulation/i);
    expect(VISUAL_PROMPT).toMatch(/digestive|plant|body/i);
    expect(VISUAL_PROMPT).not.toMatch(/ONLY when none of the above fits/);
  });
  test('the drawing prompt asks for a real animated scene with live controls', () => {
    const p = visualSystemPrompt('hi');
    expect(p).toMatch(/simulation/i);
    expect(p).toMatch(/not a flowchart|no flowchart/i);
    expect(p).toMatch(/requestAnimationFrame|animate/);
    expect(p).toMatch(/slider|button/i);
  });
  test('limits leave room for a real simulator', () => {
    expect(TASKS.visual.maxTokens).toBeGreaterThanOrEqual(14000);
    expect(TASKS.visual.timeoutMs).toBeGreaterThanOrEqual(150_000);
    const big = '<svg viewBox="0 0 10 10"></svg><script>' + '/* x */\n'.repeat(3500) + '</script>';
    expect(big.length).toBeGreaterThan(20000);
    expect(parseVisualHtml(big)).toBe(big);
  });
});

describe('offline photosynthesis: a simulation, with the flow chart as the no-AI fallback', () => {
  test('its lesson visual is custom with a flow fallback', () => {
    const v = lessonFor('photosynthesis', 'hi')!.visual!;
    expect(v.kind).toBe('custom');
    if (v.kind === 'custom') expect(v.fallback?.kind).toBe('flow');
  });
  test('parseVisual keeps a valid fallback and drops a nested custom one', () => {
    const v = parseVisual({ kind: 'custom', idea: 'x', fallback: { kind: 'percent', shaded: 40 } });
    expect(v).toMatchObject({ kind: 'custom', fallback: { kind: 'percent', shaded: 40 } });
    const w = parseVisual({ kind: 'custom', idea: 'x', fallback: { kind: 'custom', idea: 'y' } }) as { fallback?: unknown };
    expect(w.fallback).toBeUndefined();
  });
  test('the screen shows the fallback when the diagram could not be drawn', () => {
    const v = { kind: 'custom' as const, idea: 'x', fallback: { kind: 'percent' as const, shaded: 10 } };
    expect(visualToShow(v, false)).toBe(v);
    expect(visualToShow(v, true)).toEqual({ kind: 'percent', shaded: 10 });
    expect(visualToShow({ kind: 'custom', idea: 'x' }, true)).toBeNull();
  });
});

test('the photosynthesis fallback flow is in the lesson language', () => {
  const v = lessonFor('photosynthesis', 'ta')!.visual!;
  if (v.kind !== 'custom' || v.fallback?.kind !== 'flow') throw new Error('expected a flow fallback');
  expect(v.fallback.steps.some((s) => /[஀-௿]/.test(s.label))).toBe(true);
});

test('the drawing prompt sets a compact size budget so a rich scene fits the output limit', () => {
  const p = visualSystemPrompt('hi');
  expect(p).toMatch(/8-15 KB/);
  expect(p).toMatch(/compact/i);
  expect(TASKS.visual.maxTokens).toBeGreaterThanOrEqual(24000);
  expect(TASKS.visual.timeoutMs).toBeGreaterThanOrEqual(240_000);
});

test('a drawing cut off at the output limit is a failure, never a half-drawn fragment', async () => {
  const { anthropic } = await import('@/lib/plugins/llm/anthropic');
  const { vi } = await import('vitest');
  const partial = '<div class="w"><style>.w{}</style><svg viewBox="0 0 10 10"></svg><div id="dc"></div><script>function draw(){';
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: partial }], stop_reason: 'max_tokens' }), { status: 200 })));
  expect(await anthropic.makeVisual('x', {}, 'hi', { key: 'k' })).toBeNull();
  vi.unstubAllGlobals();
});

test('the hard size limit is stated up front, with "simplify" guidance', () => {
  const p = visualSystemPrompt('hi');
  const firstLines = p.split('\n').slice(0, 3).join('\n');
  expect(firstLines).toMatch(/12,000 characters/);
  expect(p).toMatch(/simple shapes/i);
});

test('a failed drawing (e.g. cut off) gets one retry asking for a smaller, simpler version', async () => {
  const { anthropic } = await import('@/lib/plugins/llm/anthropic');
  const { vi } = await import('vitest');
  const good = '<svg viewBox="0 0 10 10"><circle r="3"/></svg><script>requestAnimationFrame(()=>{})</script>';
  const bodies: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_u: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body));
    const first = bodies.length === 1;
    return new Response(JSON.stringify({ content: [{ type: 'text', text: first ? '<div><script>function a(){' : good }], stop_reason: first ? 'max_tokens' : 'end_turn' }), { status: 200 });
  }));
  expect(await anthropic.makeVisual('digestion', {}, 'hi', { key: 'k' })).toBe(good);
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatch(/8,000 characters/);
  vi.unstubAllGlobals();
});
