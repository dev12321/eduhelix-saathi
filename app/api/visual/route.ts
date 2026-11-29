// Draws an interactive diagram on the fly for an idea Claude chose while teaching.
// Returns a validated, self-contained HTML snippet; the client runs it in a
// locked-down sandboxed iframe.
import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { failure, json, runPlugin } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// provider|lang|idea|title|explain -> html. Only reached after a provider with a
// usable key was resolved, so a cache hit never bypasses the key check.
const cache = new Map<string, string>();
const CACHE_MAX = 100;

export async function POST(req: Request) {
  const limited = rateLimited('visual', req);
  if (limited) return limited;
  let body: { idea?: unknown; title?: unknown; explain?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const idea = typeof body.idea === 'string' ? body.idea.trim().slice(0, 200) : '';
  if (!idea) return json({ error: 'missing-idea' }, 400);
  const title = typeof body.title === 'string' ? body.title.slice(0, 80) : '';
  const explain = typeof body.explain === 'string' ? body.explain.slice(0, 600) : '';
  const lang = body.lang ?? DEFAULT_LANG;
  if (!isLang(lang)) return json({ error: 'unsupported-lang' }, 400);

  let cached = false;
  const r = await runPlugin('llm', req.headers, async (p, ctx) => {
    const key = JSON.stringify([p.id, lang, idea, title, explain]);
    const hit = cache.get(key);
    if (hit) { cached = true; return hit; }
    const html = await p.makeVisual(idea, { title, explain }, lang, ctx);
    if (html) {
      cache.set(key, html);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    }
    return html;
  }, { lang });
  if (!r.value) return failure(r, 'visual-failed');
  return json({ html: r.value, provider: r.provider, ...(cached ? { cached: true } : {}) });
}
