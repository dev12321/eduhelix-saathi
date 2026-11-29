import type { Visual } from '@/lib/engine/visuals';

/** The line shown under an AI-drawn diagram: its caption in the lesson's language, never the drawing instruction. */
export function customCaption(v: Extract<Visual, { kind: 'custom' }>): string | null {
  return v.caption?.trim() || null;
}
