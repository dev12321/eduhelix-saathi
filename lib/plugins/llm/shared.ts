// The two LLM tasks, written once on top of each plugin's complete().
import type { Lang, Lesson } from '@/lib/engine/types';
import type { Ctx, LLMPlugin } from '../types';
import { parseLesson, parseVisualHtml, systemPrompt, userPrompt, visualSystemPrompt, visualUserPrompt } from './prompt';

export async function lessonVia(p: LLMPlugin, doubt: string, lang: Lang, ctx: Ctx): Promise<Lesson | null> {
  const text = await p.complete(systemPrompt(lang), userPrompt(doubt), ctx, { json: true, maxTokens: 1800 });
  return text ? parseLesson(text) : null;
}

export async function visualVia(p: LLMPlugin, idea: string, context: { title?: string; explain?: string }, lang: Lang, ctx: Ctx): Promise<string | null> {
  const text = await p.complete(visualSystemPrompt(lang), visualUserPrompt(idea, context), ctx, { maxTokens: 6000 });
  return text ? parseVisualHtml(text) : null;
}
