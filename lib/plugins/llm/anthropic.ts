import { call } from '../http';
import { KEY_ENV, MODELS } from '../config';
import type { LLMPlugin } from '../types';
import { lessonVia, limits, noteStop, visualVia } from './shared';

export const anthropic: LLMPlugin = {
  id: 'anthropic',
  label: 'Claude (Anthropic)',
  kind: 'llm',
  envKey: KEY_ENV.anthropic,
  modelEnv: MODELS.anthropic.env,
  defaultModel: MODELS.anthropic.default,
  async complete(system, user, ctx, opts = {}) {
    const { maxTokens, timeoutMs, task } = limits(opts);
    const res = await call('anthropic', 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': ctx.key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: ctx.model || this.defaultModel, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
    }, ctx, timeoutMs);
    const data = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string };
    if (noteStop('anthropic', task, data.stop_reason, data.stop_reason === 'max_tokens') && task === 'visual') return null;
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
