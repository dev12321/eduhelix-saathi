// Draws an interactive simulation on the fly for an idea Claude chose while teaching.
// Returns a validated, self-contained HTML snippet; the client runs it in a
// locked-down sandboxed iframe. Drawing runs as a background job (see
// lib/server/visual-jobs.ts): a quick drawing comes back directly (200); a slow
// one answers 202 {status:'pending', id} and the browser polls GET ?id=.
import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { resolve } from '@/lib/plugins/registry';
import { failure, json } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';
import { normalizeIdea, visualJob, visualJobById, type VisualJob } from '@/lib/server/visual-jobs';
import { countUse, findSimulation, getSimulation } from '@/lib/server/simulations';
import { translatesVia } from '@/lib/server/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const waitMs = () => Math.max(0, Number(process.env.VISUAL_WAIT_MS ?? 20_000) || 0);

function reply(job: VisualJob): Response {
  if (job.status === 'done' && job.html) return json({ html: job.html, provider: job.run?.provider ?? null });
  if (job.status === 'failed') return job.run ? failure(job.run, 'visual-failed') : json({ error: 'visual-failed' }, 502);
  return json({ status: 'pending', id: job.id }, 202);
}

export async function POST(req: Request) {
  const limited = rateLimited('visual', req);
  if (limited) return limited;
  let body: { idea?: unknown; title?: unknown; explain?: unknown; lang?: unknown; simId?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  // A library simulation by id (the newest version, which a teacher may have improved).
  if (typeof body.simId === 'number' && Number.isInteger(body.simId)) {
    try {
      const sim = getSimulation(body.simId);
      const want = isLang(body.lang) ? body.lang : null;
      const shared = want && translatesVia(want, req.headers) ? 'en' : want; // translated languages share English drawings
      if (sim && (!want || sim.lang === want || sim.lang === shared)) {
        countUse(sim.id);
        return json({ html: sim.html, provider: sim.provider, library: true, id: sim.id, version: sim.version });
      }
    } catch (err) { console.warn('[library] lookup failed:', (err as Error).message); }
  }
  const idea = typeof body.idea === 'string' ? normalizeIdea(body.idea) : '';
  if (!idea) return json({ error: 'missing-idea' }, 400);
  const title = typeof body.title === 'string' ? body.title.slice(0, 80) : '';
  const explain = typeof body.explain === 'string' ? body.explain.slice(0, 600) : '';
  const asked = body.lang ?? DEFAULT_LANG;
  if (!isLang(asked)) return json({ error: 'unsupported-lang' }, 400);
  // Translated languages (Tamil, Telugu, ...) draw once in English and share it.
  const lang = translatesVia(asked, req.headers) ? 'en' : asked;

  // From the library: instant, and works even without an AI key (it is already drawn).
  let saved = null;
  try { saved = findSimulation({ lang, title, idea }); } catch (err) { console.warn('[library] lookup failed:', (err as Error).message); }
  if (saved) return json({ html: saved.html, provider: saved.provider, library: true });

  const job = visualJob(req.headers, idea, { title, explain }, lang);
  if (!job) {
    const r = resolve('llm', req.headers, process.env, lang);
    return failure({ value: null, provider: r.rejected[0] ?? null, state: r.rejected.length ? 'rejected' : null }, 'visual-failed');
  }
  await Promise.race([job.done, new Promise((r) => setTimeout(r, waitMs()))]);
  return reply(job);
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') || '';
  const job = /^[0-9a-f-]{36}$/.test(id) ? visualJobById(id) : undefined;
  if (!job) return json({ error: 'unknown-job' }, 404);
  return reply(job);
}
