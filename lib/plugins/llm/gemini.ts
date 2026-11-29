import { call } from '../http';
import { KEY_ENV, MODELS } from '../config';
import type { LLMPlugin } from '../types';
import { lessonVia, limits, noteStop, visualVia } from './shared';

export const gemini: LLMPlugin = {
  id: 'gemini',
  label: 'Gemini (Google)',
  kind: 'llm',
  envKey: KEY_ENV.gemini,
  modelEnv: MODELS.gemini.env,
  defaultModel: MODELS.gemini.default,
  async complete(system, user, ctx, opts = {}) {
    const { maxTokens, timeoutMs, task } = limits(opts);
    const model = encodeURIComponent(ctx.model || this.defaultModel);
    // The key goes in a header, never in the URL, so it can't end up in logs.
    const res = await call('gemini', `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': ctx.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: maxTokens, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
      }),
    }, ctx, timeoutMs);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
    const stop = data.candidates?.[0]?.finishReason;
    if (noteStop('gemini', task, stop, stop === 'MAX_TOKENS') && task === 'visual') return null;
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
