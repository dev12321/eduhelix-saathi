import { call } from '../http';
import type { LLMPlugin } from '../types';
import { lessonVia, visualVia } from './shared';

export const openai: LLMPlugin = {
  id: 'openai',
  label: 'OpenAI',
  kind: 'llm',
  envKey: 'OPENAI_API_KEY',
  modelEnv: 'OPENAI_MODEL',
  defaultModel: 'chat-latest',
  async complete(system, user, ctx, opts = {}) {
    const res = await call('openai', 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ctx.key}` },
      body: JSON.stringify({
        model: ctx.model || this.defaultModel,
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    }, 45000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content || '';
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
