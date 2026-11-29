import { call } from '../http';
import type { LLMPlugin } from '../types';
import { parseLesson, systemPrompt, userPrompt } from './prompt';

export const openai: LLMPlugin = {
  id: 'openai',
  label: 'OpenAI',
  kind: 'llm',
  envKey: 'OPENAI_API_KEY',
  modelEnv: 'OPENAI_MODEL',
  defaultModel: 'chat-latest',
  async makeLesson(doubt, lang, ctx) {
    const res = await call('openai', 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ctx.key}` },
      body: JSON.stringify({
        model: ctx.model || this.defaultModel,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt(lang) },
          { role: 'user', content: userPrompt(doubt) },
        ],
      }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return parseLesson(data.choices?.[0]?.message?.content || '');
  },
};
