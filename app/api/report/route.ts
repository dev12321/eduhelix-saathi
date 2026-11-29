import { allSessions } from '@/lib/engine/store';
import { childReport, overview } from '@/lib/engine/report';
import { json } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const name = new URL(req.url).searchParams.get('name');
  const sessions = allSessions();
  return json(name ? childReport(sessions, name.slice(0, 40)) : { children: overview(sessions) });
}
