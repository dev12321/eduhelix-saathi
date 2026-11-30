// Drawing an AI simulation can take longer than a proxy allows for one request
// (Cloudflare closes at ~100 s). So each drawing is a background job: started by
// the lesson turn as soon as the lesson has a simulation, or by the browser's
// request, whichever comes first; both share it. Short-lived and bounded.
import crypto from 'node:crypto';
import type { Lang } from '@/lib/engine/types';
import { resolve } from '@/lib/plugins/registry';
import { runPlugin, type PluginRun } from './run-plugin';
import { findSimulation, saveSimulation } from './simulations';

export interface VisualJob {
  id: string;
  status: 'pending' | 'done' | 'failed';
  html: string | null;
  run: PluginRun<string> | null;
  at: number;
  done: Promise<void>;
}

const TTL_MS = 30 * 60_000;
const MAX = 200;
const byKey = new Map<string, VisualJob>();
const byId = new Map<string, VisualJob>();

function prune(now: number) {
  for (const [k, j] of byKey) if (now - j.at > TTL_MS) { byKey.delete(k); byId.delete(j.id); }
  while (byKey.size > MAX) {
    const k = byKey.keys().next().value as string;
    const j = byKey.get(k);
    byKey.delete(k);
    if (j) byId.delete(j.id);
  }
}

/**
 * The job drawing this idea in this language with the caller's provider, started
 * if needed. Null when no provider has a usable key (the caller reports why).
 * Identified by provider + language + idea, so the server's early start and the
 * browser's request share one drawing.
 */
export function visualJob(headers: Headers, idea: string, ctx: { title?: string; explain?: string; description?: string; tags?: string[] }, lang: Lang, now = Date.now()): VisualJob | null {
  idea = normalizeIdea(idea); // one form for every caller, so they share the job and the library row
  const r = resolve('llm', headers, process.env, lang);
  if (!r.plugin) return null;
  const key = JSON.stringify([r.plugin.id, lang, idea]);
  const existing = byKey.get(key);
  if (existing && existing.status !== 'failed' && now - existing.at <= TTL_MS) return existing;
  const job: VisualJob = { id: crypto.randomUUID(), status: 'pending', html: null, run: null, at: now, done: Promise.resolve() };
  // Already in the library: nothing to draw.
  const saved = safeFind({ lang, title: ctx.title || '', idea });
  if (saved) {
    job.status = 'done';
    job.html = saved.html;
    job.run = { value: saved.html, provider: (saved.provider as PluginRun<string>['provider']) ?? null, state: null };
  } else {
    job.done = runPlugin('llm', headers, (p, c) => p.makeVisual(idea, { title: ctx.title, explain: ctx.explain }, lang, c), { lang })
      .then((run) => {
        job.run = run; job.html = run.value; job.status = run.value ? 'done' : 'failed';
        if (run.value) safeSave({ lang, title: ctx.title || '', idea, html: run.value, provider: run.provider, description: ctx.description, tags: ctx.tags });
      })
      .catch(() => { job.status = 'failed'; });
  }
  byKey.set(key, job);
  byId.set(job.id, job);
  prune(now);
  return job;
}

export const visualJobById = (id: string): VisualJob | undefined => byId.get(id);

/** The drawing instruction as stored and keyed everywhere: trimmed, at most 400 characters. */
export const normalizeIdea = (idea: string): string => String(idea).trim().slice(0, 400);

// The library must never break drawing: a database problem only means no reuse.
function safeFind(q: { lang: string; title: string; idea: string }) {
  try { return findSimulation(q, { count: false }); } catch (err) { console.warn('[library] lookup failed:', (err as Error).message); return null; }
}
function safeSave(s: { lang: string; title: string; idea: string; html: string; provider: string | null; description?: string; tags?: string[] }): Promise<number | null> {
  try {
    return saveSimulation(s).catch((err) => { console.warn('[library] save failed:', (err as Error).message); return null; });
  } catch (err) { console.warn('[library] save failed:', (err as Error).message); return Promise.resolve(null); }
}
