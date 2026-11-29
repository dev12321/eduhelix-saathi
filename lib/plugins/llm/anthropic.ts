import { call } from '../http';
import type { LLMPlugin } from '../types';
import { parseLesson, systemPrompt, userPrompt } from './prompt';

export const anthropic: LLMPlugin = {
  id: 'anthropic',
  label: 'Claude (Anthropic)',
  kind: 'llm',
  envKey: 'ANTHROPIC_API_KEY',
  modelEnv: 'CLAUDE_MODEL',
  defaultModel: 'claude-sonnet-5-5',
  async makeLesson(doubt, lang, ctx) {
    const res = await call('anthropic', 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': ctx.key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: ctx.model || this.defaultModel,
        max_tokens: 1500,
        system: systemPrompt(lang),
        messages: [{ role: 'user', content: userPrompt(doubt) }],
      }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
    return parseLesson(text);
  },
};
