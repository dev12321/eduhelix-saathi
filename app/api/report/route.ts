import { allSessions } from '@/lib/engine/store';
import { childReport, overview } from '@/lib/engine/report';
import { json } from '@/lib/server/run-plugin';
import { isLang } from '@/lib/lang/registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const name = params.get('name');
  // The parent page asks in its own language, so the summary it speaks matches its voice.
  const raw = params.get('lang');
  const lang = isLang(raw) ? raw : undefined;
  const sessions = allSessions();
  return json(name ? { ...childReport(sessions, name.slice(0, 40), lang), lang } : { children: overview(sessions, lang), lang });
}
