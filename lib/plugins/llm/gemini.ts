import { call } from '../http';
import type { LLMPlugin } from '../types';
import { parseLesson, systemPrompt, userPrompt } from './prompt';

export const gemini: LLMPlugin = {
  id: 'gemini',
  label: 'Gemini (Google)',
  kind: 'llm',
  envKey: 'GEMINI_API_KEY',
  modelEnv: 'GEMINI_MODEL',
  defaultModel: 'gemini-3.8-flash',
  async makeLesson(doubt, lang, ctx) {
    const model = encodeURIComponent(ctx.model || this.defaultModel);
    // The key goes in a header, never in the URL, so it can't end up in logs.
    const res = await call('gemini', `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': ctx.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt(lang) }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt(doubt) }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return parseLesson((data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''));
  },
};
