import { call } from '../http';
import { KEY_ENV, MODELS } from '../config';
import type { LLMPlugin } from '../types';
import { lessonVia, limits, noteStop, visualVia } from './shared';

export const openai: LLMPlugin = {
  id: 'openai',
  label: 'OpenAI',
  kind: 'llm',
  envKey: KEY_ENV.openai,
  modelEnv: MODELS.openai.env,
  defaultModel: MODELS.openai.default,
  async complete(system, user, ctx, opts = {}) {
    const { maxTokens, timeoutMs, task } = limits(opts);
    const res = await call('openai', 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ctx.key}` },
      body: JSON.stringify({
        model: ctx.model || this.defaultModel,
        max_completion_tokens: maxTokens,
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    }, ctx, timeoutMs);
    const data = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
    const stop = data.choices?.[0]?.finish_reason;
    if (noteStop('openai', task, stop, stop === 'length') && task === 'visual') return null;
    return data.choices?.[0]?.message?.content || '';
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
