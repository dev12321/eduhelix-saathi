import type { Visual } from '@/lib/engine/visuals';

/** The line shown under an AI-drawn diagram: its caption in the lesson's language, never the drawing instruction. */
export function customCaption(v: Extract<Visual, { kind: 'custom' }>): string | null {
  return v.caption?.trim() || null;
}

/** What to draw: the custom diagram, or (when it couldn't be drawn) its built-in fallback, or nothing. */
export function visualToShow(v: Visual, failed: boolean): Visual | null {
  if (v.kind !== 'custom' || !failed) return v;
  return v.fallback ?? null;
}
