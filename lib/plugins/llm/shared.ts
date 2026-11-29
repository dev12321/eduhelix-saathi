// The two LLM tasks, written once on top of each plugin's complete().
import type { Clarify, Lang, Lesson } from '@/lib/engine/types';
import type { Ctx, LLMPlugin } from '../types';
import { parseLlmReply, parseVisualHtml, systemPrompt, userPrompt, visualSystemPrompt, visualUserPrompt } from './prompt';

export async function lessonVia(p: LLMPlugin, doubt: string, lang: Lang, ctx: Ctx, opts: { confidence?: number; notAbout?: string; chosen?: boolean } = {}): Promise<Lesson | Clarify | null> {
  const text = await p.complete(systemPrompt(lang), userPrompt(doubt, opts.confidence, opts.notAbout, opts.chosen), ctx, { json: true, maxTokens: opts.notAbout ? 400 : 1800 });
  return text ? parseLlmReply(text) : null;
}

export async function visualVia(p: LLMPlugin, idea: string, context: { title?: string; explain?: string }, lang: Lang, ctx: Ctx): Promise<string | null> {
  const text = await p.complete(visualSystemPrompt(lang), visualUserPrompt(idea, context), ctx, { maxTokens: 6000 });
  return text ? parseVisualHtml(text) : null;
}
