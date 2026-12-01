import { allSessions } from '@/lib/engine/store';
import { childReport, overview } from '@/lib/engine/report';
import { json } from '@/lib/server/run-plugin';
import { isLang } from '@/lib/lang/registry';
import { pinOk, pinRequired } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Session ids are long random values, so knowing one is proof the child used this device. */
const ID = /^[A-Za-z0-9-]{8,64}$/;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const name = params.get('name');
  // The parent page asks in its own language, so the summary it speaks matches its voice.
  const raw = params.get('lang');
  const lang = isLang(raw) ? raw : undefined;
  // Children's names are private: a device sees only its own children (the session ids it
  // kept); the whole class needs the teacher PIN (or a local demo with no PIN set).
  const ids = (params.get('ids') || '').split(',').map((x) => x.trim()).filter((x) => ID.test(x)).slice(0, 50);
  const all = params.get('all') === '1';
  if (all && pinRequired() && !pinOk(req)) return json({ error: 'pin-required', children: [] }, 401);
  const sessions = all ? allSessions() : allSessions().filter((s) => ids.includes(s.id));
  return json(name ? { ...childReport(sessions, name.slice(0, 40), lang), lang } : { children: overview(sessions, lang), lang, scope: all ? 'all' : 'device' });
}
