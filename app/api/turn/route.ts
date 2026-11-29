import crypto from 'node:crypto';
import { newSession, turn, setLanguage } from '@/lib/engine/tutor';
import { getSession, putSession } from '@/lib/engine/store';
import type { TurnAction, TurnDeps } from '@/lib/engine/types';
import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { resolve } from '@/lib/plugins/registry';
import { json, runPlugin } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';
import { has, prefetchKey, remember, take } from '@/lib/server/prefetch';
import { visualJob } from '@/lib/server/visual-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS: TurnAction[] = ['start', 'repeat', 'slower', 'silence', 'new-doubt'];

export async function POST(req: Request) {
  const limited = rateLimited('turn', req);
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  // An unknown language code is ignored (the session keeps its language), never mapped to another language.
  const lang = isLang(body.lang) ? body.lang : null;
  let s = typeof body.sessionId === 'string' ? getSession(body.sessionId) : undefined;
  if (!s) s = newSession({ id: crypto.randomUUID(), lang: lang ?? DEFAULT_LANG, demo: body.demo === true });
  if (lang) setLanguage(s, lang); // keeps an ongoing lesson, rebuilt in the new language
  const sid = s.id;

  let llm: { id: string | null; state: string | null; reason?: string } | null = null;
  const r = resolve('llm', req.headers, process.env, s.lang);
  // Only a known-rejected key: no AI this turn, but tell the UI.
  if (!r.plugin && r.rejected.length) llm = { id: r.rejected[0], state: 'rejected' };
  const deps: TurnDeps = r.plugin
    ? {
        makeLesson: async (doubt, l, opts) => {
          // A picked AI option: use the lesson already written in the background.
          const pending = opts?.chosen ? take(prefetchKey(sid, l, doubt)) : undefined;
          if (pending) {
            const ready = await pending;
            if (ready && !('kind' in ready && ready.kind === 'clarify')) return ready;
          }
          const run = await runPlugin('llm', req.headers, (p, ctx) => p.makeLesson(doubt, l, ctx, opts), { lang: l });
          llm = { id: run.provider, state: run.state, ...(run.error && run.error !== 'auth' && !run.value ? { reason: run.error } : {}) };
          return run.value;
        },
      }
    : {};

  const out = await turn(s, {
    text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
    // null (the recogniser gave no score) is passed on as "unknown" (undefined).
    confidence: typeof body.confidence === 'number' ? body.confidence : undefined,
    card: typeof body.card === 'string' ? body.card.slice(0, 64) : null,
    action: ACTIONS.includes(body.action as TurnAction) ? (body.action as TurnAction) : null,
  }, deps);
  putSession(s);
  // AI options on screen: start writing each option's lesson now (not awaited).
  if (r.plugin) {
    for (const card of out.show.cards) {
      if (!card.value.startsWith('ai:')) continue;
      const title = card.value.slice(3);
      const key = prefetchKey(sid, s.lang, title);
      if (has(key)) continue;
      const lang = s.lang;
      remember(key, runPlugin('llm', req.headers, (p, ctx) => p.makeLesson(title, lang, ctx, { confidence: 1, chosen: true }), { lang }).then((x) => x.value));
    }
  }
  // A lesson with an AI simulation: start drawing it now, while Saathi talks.
  const v = out.show.visual;
  if (r.plugin && v && v.kind === 'custom') visualJob(req.headers, v.idea, { title: out.show.title ?? '', explain: out.say.slice(0, 600) }, s.lang);
  return json({ sessionId: s.id, ...out, ...(llm ? { providers: { llm } } : {}) });
}
