import { describe, expect, test } from 'vitest';
import { parseVisual, VISUAL_PROMPT } from '@/lib/engine/visuals';
import { visualSystemPrompt, systemPrompt } from '@/lib/plugins/llm/prompt';
import { customCaption } from '@/components/visuals/caption';

describe('AI-drawn diagrams speak the child\'s language', () => {
  test('a custom visual carries a short caption for the child, separate from the drawing instruction', () => {
    const v = parseVisual({ kind: 'custom', idea: 'A flat mirror with a torch ray and a slider for the angle of incidence', caption: 'Slider khiskao aur dekho: aane wali kiran jitni jhukti hai, lautne wali bhi utni hi.' });
    expect(v).toMatchObject({ kind: 'custom', caption: 'Slider khiskao aur dekho: aane wali kiran jitni jhukti hai, lautne wali bhi utni hi.' });
    const long = parseVisual({ kind: 'custom', idea: 'x', caption: 'a'.repeat(400) }) as { caption: string };
    expect([...long.caption].length).toBeLessThanOrEqual(140);
  });
  test('the screen shows the caption, never the English drawing instruction', () => {
    expect(customCaption({ kind: 'custom', idea: 'A flat mirror on the table…', caption: 'Slider khiskao' })).toBe('Slider khiskao');
    expect(customCaption({ kind: 'custom', idea: 'A flat mirror on the table…' })).toBeNull();
  });
  test('the lesson prompt asks for the caption in the lesson language', () => {
    expect(VISUAL_PROMPT).toMatch(/"caption"/);
    expect(systemPrompt('hi')).toMatch(/caption/);
  });
  test('the drawing prompt requires ALL visible text in the language and script (Hinglish: Roman Hindi)', () => {
    const p = visualSystemPrompt('hi');
    expect(p).toMatch(/ALL visible text/);
    expect(p).toMatch(/Roman/);
    expect(visualSystemPrompt('hi-deva')).toMatch(/Devanagari/);
  });
});
