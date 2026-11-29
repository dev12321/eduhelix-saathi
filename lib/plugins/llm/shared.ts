// The two LLM tasks, written once on top of each plugin's complete().
import type { Clarify, Lang, Lesson } from '@/lib/engine/types';
import { TASKS, type Task } from '../config';
import type { CompleteOpts, Ctx, LLMPlugin, ProviderId } from '../types';
import { parseLlmReply, parseVisualHtml, systemPrompt, userPrompt, visualSystemPrompt, visualUserPrompt } from './prompt';

/** The timeout and output-token limit for one call: explicit values, else the task's (default: lesson). */
export function limits(opts: CompleteOpts): { maxTokens: number; timeoutMs: number; task: Task } {
  const task = opts.task || 'lesson';
  return { task, maxTokens: opts.maxTokens || TASKS[task].maxTokens, timeoutMs: opts.timeoutMs || TASKS[task].timeoutMs };
}

/** Log when a reply was cut off by the token limit (it will usually fail to parse). Never logs content or keys. */
/** Logs a cut-off reply; returns true when it was cut off. */
export function noteStop(provider: ProviderId, task: Task, stop: string | undefined, truncated: boolean): boolean {
  if (truncated) console.warn(`[llm:${provider}] reply truncated for task "${task}" (stop reason: ${stop}); raise TASKS.${task}.maxTokens if this repeats`);
  return truncated;
}

export async function lessonVia(p: LLMPlugin, doubt: string, lang: Lang, ctx: Ctx, opts: { confidence?: number; notAbout?: string; chosen?: boolean } = {}): Promise<Lesson | Clarify | null> {
  const text = await p.complete(systemPrompt(lang), userPrompt(doubt, opts.confidence, opts.notAbout, opts.chosen), ctx, { json: true, task: opts.notAbout ? 'clarify' : 'lesson' });
  return text ? parseLlmReply(text) : null;
}

export async function visualVia(p: LLMPlugin, idea: string, context: { title?: string; explain?: string }, lang: Lang, ctx: Ctx): Promise<string | null> {
  const first = await p.complete(visualSystemPrompt(lang), visualUserPrompt(idea, context), ctx, { task: 'visual' });
  const html = first ? parseVisualHtml(first) : null;
  if (html) return html;
  // Usually it was too long and got cut off: one more try, smaller and simpler.
  const retry = await p.complete(visualSystemPrompt(lang), `${visualUserPrompt(idea, context)}\n\nThe last attempt was too long and got cut off. This time keep the whole reply under 8,000 characters: fewer parts, simpler shapes, the same idea and controls.`, ctx, { task: 'visual' });
  return retry ? parseVisualHtml(retry) : null;
}
