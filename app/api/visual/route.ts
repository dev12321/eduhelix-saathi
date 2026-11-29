// Draws an interactive diagram on the fly for an idea Claude chose while teaching.
// Returns a validated, self-contained HTML snippet; the client runs it in a
// locked-down sandboxed iframe.
import { asLang, json, runPlugin } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const cache = new Map<string, string>(); // idea|title|lang -> html, so a repeat costs nothing
const CACHE_MAX = 100;

export async function POST(req: Request) {
  let body: { idea?: unknown; title?: unknown; explain?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const idea = typeof body.idea === 'string' ? body.idea.trim().slice(0, 200) : '';
  if (!idea) return json({ error: 'missing-idea' }, 400);
  const title = typeof body.title === 'string' ? body.title.slice(0, 80) : '';
  const explain = typeof body.explain === 'string' ? body.explain.slice(0, 600) : '';
  const lang = asLang(body.lang);

  const key = `${idea}|${title}|${lang}`;
  const hit = cache.get(key);
  if (hit) return json({ html: hit, cached: true });

  const r = await runPlugin('llm', req.headers, (p, ctx) => p.makeVisual(idea, { title, explain }, lang, ctx));
  if (!r.provider) return json({ error: 'key-not-set' }, 503);
  if (r.state === 'rejected') return json({ error: 'key-rejected', provider: r.provider }, 401);
  if (!r.value) return json({ error: 'visual-failed', provider: r.provider }, 502);
  cache.set(key, r.value);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return json({ html: r.value, provider: r.provider });
}
