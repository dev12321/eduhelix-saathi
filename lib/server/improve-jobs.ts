// "Improve with AI" for a library simulation: the AI rewrites the current code with
// a teacher's instruction. Like a new drawing this can take minutes, so it is a
// background job the page polls. The result is only a draft: nothing changes for
// children until the teacher saves it.
import crypto from 'node:crypto';
import type { Lang } from '@/lib/engine/types';
import { isLang } from '@/lib/lang/registry';
import { improveUserPrompt, parseVisualHtml, visualSystemPrompt } from '@/lib/plugins/llm/prompt';
import type { Ctx, LLMPlugin } from '@/lib/plugins/types';
import { resolveImproveChoice } from '@/lib/plugins/llm/choices';
import { runPlugin, type PluginRun } from './run-plugin';
import type { Simulation } from './simulations';

export interface ImproveJob { id: string; simId: number; status: 'pending' | 'done' | 'failed'; html: string | null; run: PluginRun<string> | null; at: number; done: Promise<void> }

const jobs = new Map<string, ImproveJob>();
const TTL_MS = 30 * 60_000;

export function startImprove(headers: Headers, sim: Simulation, instruction: string, pick: { model?: unknown; effort?: unknown } = {}, now = Date.now()): ImproveJob {
  for (const [k, j] of jobs) if (now - j.at > TTL_MS) jobs.delete(k);
  const lang = (isLang(sim.lang) ? sim.lang : 'en') as Lang;
  const job: ImproveJob = { id: crypto.randomUUID(), simId: sim.id, status: 'pending', html: null, run: null, at: now, done: Promise.resolve() };
  const ask = async (p: LLMPlugin, ctx: Ctx): Promise<string | null> => {
    // The teacher's model and effort (Claude); other providers use their gameplay settings.
    const choice = resolveImproveChoice(p.id, pick);
    const first = await p.complete(visualSystemPrompt(lang), improveUserPrompt(sim, instruction), ctx, { task: 'visual', ...choice });
    const html = first ? parseVisualHtml(first) : null;
    if (html) return html;
    const retry = await p.complete(visualSystemPrompt(lang), `${improveUserPrompt(sim, instruction)}\n\nThe last attempt was too long or broke the rules. Keep the whole reply under 8,000 characters.`, ctx, { task: 'visual', ...choice });
    return retry ? parseVisualHtml(retry) : null;
  };
  job.done = runPlugin('llm', headers, ask, { lang })
    .then((run) => { job.run = run; job.html = run.value; job.status = run.value ? 'done' : 'failed'; })
    .catch(() => { job.status = 'failed'; });
  jobs.set(job.id, job);
  return job;
}

export const improveJob = (id: string): ImproveJob | undefined => jobs.get(id);
