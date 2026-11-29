import crypto from 'node:crypto';
import { newSession, turn } from '@/lib/engine/tutor';
import { getSession, putSession } from '@/lib/engine/store';
import type { TurnAction, TurnDeps } from '@/lib/engine/types';
import { asLang, hasProvider, json, runPlugin } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS: TurnAction[] = ['start', 'repeat', 'slower', 'silence', 'new-doubt'];

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  let s = typeof body.sessionId === 'string' ? getSession(body.sessionId) : undefined;
  if (!s) s = newSession({ id: crypto.randomUUID(), lang: asLang(body.lang), demo: body.demo === true });
  if (body.lang) s.lang = asLang(body.lang);

  let llm: { id: string | null; state: string | null } | null = null;
  const deps: TurnDeps = hasProvider('llm', req.headers)
    ? {
        makeLesson: async (doubt, lang, opts) => {
          const r = await runPlugin('llm', req.headers, (p, ctx) => p.makeLesson(doubt, lang, ctx, opts));
          llm = { id: r.provider, state: r.state };
          return r.value;
        },
      }
    : {};

  const out = await turn(s, {
    text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
    confidence: typeof body.confidence === 'number' ? body.confidence : undefined,
    card: typeof body.card === 'string' ? body.card.slice(0, 64) : null,
    action: ACTIONS.includes(body.action as TurnAction) ? (body.action as TurnAction) : null,
  }, deps);
  putSession(s);
  return json({ sessionId: s.id, ...out, ...(llm ? { providers: { llm } } : {}) });
}
