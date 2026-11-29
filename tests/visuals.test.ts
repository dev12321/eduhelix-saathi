import { describe, expect, test } from 'vitest';
import assert from 'node:assert/strict';
import { parseVisual } from '@/lib/engine/visuals';
import * as tutor from '@/lib/engine/tutor';
import { TOPICS } from '@/lib/engine/knowledge';
import { parseLesson, systemPrompt } from '@/lib/plugins/llm/prompt';

describe('parseVisual: only known kinds, numbers clamped, strings capped', () => {
  test('fraction', () => {
    expect(parseVisual({ kind: 'fraction', parts: 4, shaded: 2, shape: 'roti' })).toEqual({ kind: 'fraction', parts: 4, shaded: 2, shape: 'roti' });
    expect(parseVisual({ kind: 'fraction', parts: 99, shaded: 120, shape: 'blob' })).toEqual({ kind: 'fraction', parts: 12, shaded: 12, shape: 'bar' });
    expect(parseVisual({ kind: 'fraction', parts: 0, shaded: -1 })).toEqual({ kind: 'fraction', parts: 1, shaded: 0, shape: 'bar' });
  });
  test('percent, area, share, number-line', () => {
    expect(parseVisual({ kind: 'percent', shaded: 150 })).toEqual({ kind: 'percent', shaded: 100 });
    expect(parseVisual({ kind: 'area', w: 30, h: 0 })).toEqual({ kind: 'area', w: 10, h: 1, unit: 'm' });
    expect(parseVisual({ kind: 'share', total: 6, groups: 2, emoji: '🍬' })).toEqual({ kind: 'share', total: 6, groups: 2, emoji: '🍬' });
    expect(parseVisual({ kind: 'number-line', min: 0, max: 10, marks: [{ value: 3, label: 'tum' }, { value: 99, label: 'x' }] }))
      .toEqual({ kind: 'number-line', min: 0, max: 10, marks: [{ value: 3, label: 'tum' }, { value: 10, label: 'x' }] });
  });
  test('flow keeps 2-5 steps with short labels', () => {
    const v = parseVisual({ kind: 'flow', steps: [{ emoji: '☀️', label: 'dhoop' }, { emoji: '💧', label: 'paani'.repeat(20) }, { emoji: '🍃', label: 'patta' }] });
    expect(v?.kind).toBe('flow');
    if (v?.kind === 'flow') {
      expect(v.steps).toHaveLength(3);
      expect(v.steps[1].label.length).toBeLessThanOrEqual(24);
    }
    expect(parseVisual({ kind: 'flow', steps: [{ emoji: '☀️', label: 'only one' }] })).toBeNull();
  });
  test('slide surfaces: 2-4, friction 0..1', () => {
    const v = parseVisual({ kind: 'slide', surfaces: [{ label: 'barf', emoji: '🧊', friction: -2 }, { label: 'carpet', emoji: '🟫', friction: 9 }] });
    expect(v).toEqual({ kind: 'slide', surfaces: [{ label: 'barf', emoji: '🧊', friction: 0 }, { label: 'carpet', emoji: '🟫', friction: 1 }] });
  });
  test('unknown kinds, html and junk are rejected', () => {
    expect(parseVisual({ kind: 'html', html: '<script>alert(1)</script>' })).toBeNull();
    expect(parseVisual('fraction')).toBeNull();
    expect(parseVisual(null)).toBeNull();
    expect(parseVisual({ kind: 'percent', shaded: 'lots' })).toBeNull();
  });
});

describe('offline lessons carry visuals', () => {
  test('every offline topic has a valid lesson visual', () => {
    for (const t of TOPICS) assert.ok(t.visual && parseVisual(t.visual), `${t.id} visual`);
  });
  test('the screen shows the question visual, falling back to the lesson visual', async () => {
    const s = tutor.newSession({ id: 'v1' });
    await tutor.turn(s, { action: 'start' });
    await tutor.turn(s, { text: 'Riya' });
    await tutor.turn(s, { text: 'fraction kya hota hai' });
    let out = await tutor.turn(s, { text: 'haan' });
    expect(out.show.visual).toEqual({ kind: 'fraction', parts: 4, shaded: 2, shape: 'roti' });
    out = await tutor.turn(s, { text: '2 by 4' });
    expect(out.show.visual).toEqual({ kind: 'fraction', parts: 8, shaded: 3, shape: 'pizza' });
  });
  test('no topic, no visual', async () => {
    const s = tutor.newSession({ id: 'v2' });
    const out = await tutor.turn(s, { action: 'start' });
    expect(out.show.visual).toBeNull();
  });
});

describe('AI lessons can bring a visual', () => {
  const base = {
    title: 'Speed', explain: 'e', explainAlt: 'a',
    questions: [{ q: 'q', answer: { kind: 'number', value: 2 }, say: '2', hint: 'h' }],
  };
  test('the prompt describes the visual kinds', () => {
    const p = systemPrompt('hi');
    for (const k of ['fraction', 'percent', 'area', 'share', 'slide', 'flow', 'number-line']) expect(p).toContain(k);
  });
  test('a valid visual is kept, an invalid one is dropped without losing the lesson', () => {
    expect(parseLesson(JSON.stringify({ ...base, visual: { kind: 'percent', shaded: 40 } }))?.visual).toEqual({ kind: 'percent', shaded: 40 });
    const l = parseLesson(JSON.stringify({ ...base, visual: { kind: 'iframe', src: 'http://evil' } }));
    expect(l?.title).toBe('Speed');
    expect(l?.visual).toBeUndefined();
  });
});
