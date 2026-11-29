import { call } from '../http';
import type { LLMPlugin } from '../types';
import { lessonVia, visualVia } from './shared';

export const anthropic: LLMPlugin = {
  id: 'anthropic',
  label: 'Claude (Anthropic)',
  kind: 'llm',
  envKey: 'ANTHROPIC_API_KEY',
  modelEnv: 'CLAUDE_MODEL',
  defaultModel: 'claude-sonnet-5-5',
  async complete(system, user, ctx, opts = {}) {
    const res = await call('anthropic', 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': ctx.key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: ctx.model || this.defaultModel, max_tokens: opts.maxTokens || 1500, system, messages: [{ role: 'user', content: user }] }),
    }, 45000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
