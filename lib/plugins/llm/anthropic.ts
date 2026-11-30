import { call } from '../http';
import { KEY_ENV, MODELS, TASKS } from '../config';
import type { LLMPlugin } from '../types';
import { lessonVia, limits, noteStop, visualVia } from './shared';
import { resolveRolePick, roleOfTask } from './choices';
import { getAiSettings } from '@/lib/server/ai-settings';

/** Models that can hand a declined request to a fallback model inside the same call. */
const HAS_FALLBACK = /^claude-(sonnet|opus)-5-5$/;

export const anthropic: LLMPlugin = {
  id: 'anthropic',
  label: 'Claude (Anthropic)',
  kind: 'llm',
  envKey: KEY_ENV.anthropic,
  modelEnv: MODELS.anthropic.env,
  defaultModel: MODELS.anthropic.default,
  async complete(system, user, ctx, opts = {}) {
    const { maxTokens, timeoutMs, task } = limits(opts);
    // A teacher's one-off choice (improving a simulation), else the site-wide setting for
    // this job (chat: talking and lessons; sim: drawing), from /settings.
    const role = resolveRolePick('anthropic', getAiSettings()[roleOfTask(task)]);
    const model = opts.model || role.model || ctx.model || this.defaultModel;
    const effort = opts.effort || role.effort || TASKS[task].effort;
    const fallback = HAS_FALLBACK.test(model);
    const res = await call('anthropic', 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json', 'x-api-key': ctx.key, 'anthropic-version': '2023-06-01',
        ...(fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify({
        model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }],
        // Thinking is adaptive on current Claude models; effort sets how much (and how fast).
        output_config: { effort },
        ...(fallback ? { fallbacks: 'default' } : {}),
      }),
    }, ctx, timeoutMs);
    const data = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string };
    if (data.stop_reason === 'refusal') { console.warn(`[llm:anthropic] declined for task "${task}"`); return null; }
    if (noteStop('anthropic', task, data.stop_reason, data.stop_reason === 'max_tokens') && (task === 'visual' || task === 'live')) return null; // a cut-off reply is no reply
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  },
  makeLesson(doubt, lang, ctx, opts) { return lessonVia(this, doubt, lang, ctx, opts); },
  makeVisual(idea, context, lang, ctx) { return visualVia(this, idea, context, lang, ctx); },
};
