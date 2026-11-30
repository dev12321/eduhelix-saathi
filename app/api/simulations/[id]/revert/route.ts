// Brings back an older version of a library simulation (as a new version).
import { json } from '@/lib/server/run-plugin';
import { listVersions, revertSimulation } from '@/lib/server/simulations';
import { needPin } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, p: { params: Promise<{ id: string }> }) {
  const denied = needPin(req);
  if (denied) return denied;
  const id = Number((await p.params).id);
  let b: { version?: unknown };
  try { b = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  if (!Number.isInteger(id) || typeof b.version !== 'number') return json({ error: 'bad-request' }, 400);
  const sim = await revertSimulation(id, b.version);
  return sim ? json({ simulation: sim, versions: listVersions(id) }) : json({ error: 'not-found' }, 404);
}
