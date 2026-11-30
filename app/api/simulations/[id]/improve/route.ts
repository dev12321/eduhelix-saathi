// POST {instruction, model?, effort?} (choices from /api/simulations/options): the AI rewrites this simulation as a draft (background job).
// GET ?job=: the draft when ready. Saving the draft is a PATCH of [id].
import { resolve } from '@/lib/plugins/registry';
import { failure, json } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';
import { getSimulation } from '@/lib/server/simulations';
import { improveJob, startImprove, type ImproveJob } from '@/lib/server/improve-jobs';
import { needPin } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { params: Promise<{ id: string }> };
const waitMs = () => Math.max(0, Number(process.env.VISUAL_WAIT_MS ?? 20_000) || 0);

function reply(job: ImproveJob): Response {
  if (job.status === 'done' && job.html) return json({ status: 'done', html: job.html, provider: job.run?.provider ?? null });
  if (job.status === 'failed') return job.run ? failure(job.run, 'improve-failed') : json({ error: 'improve-failed' }, 502);
  return json({ status: 'pending', job: job.id }, 202);
}

export async function POST(req: Request, p: P) {
  const denied = needPin(req);
  if (denied) return denied;
  const limited = rateLimited('visual', req);
  if (limited) return limited;
  const sim = getSimulation(Number((await p.params).id));
  if (!sim) return json({ error: 'not-found' }, 404);
  let b: { instruction?: unknown; model?: unknown; effort?: unknown };
  try { b = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const instruction = typeof b.instruction === 'string' ? b.instruction.trim().slice(0, 600) : '';
  if (!instruction) return json({ error: 'missing-instruction' }, 400);
  if (!resolve('llm', req.headers, process.env).plugin) return failure({ value: null, provider: null, state: null }, 'improve-failed', 'Add an AI key to improve simulations with AI.');
  const job = startImprove(req.headers, sim, instruction, { model: b.model, effort: b.effort });
  await Promise.race([job.done, new Promise((r) => setTimeout(r, waitMs()))]);
  return reply(job);
}

export async function GET(req: Request, p: P) {
  const id = Number((await p.params).id);
  const jobId = new URL(req.url).searchParams.get('job') || '';
  const job = /^[0-9a-f-]{36}$/.test(jobId) ? improveJob(jobId) : undefined;
  if (!job || job.simId !== id) return json({ error: 'unknown-job' }, 404);
  return reply(job);
}
