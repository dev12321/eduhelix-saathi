// The simulation library for teachers: search every saved simulation by meaning
// (?q=), optionally in one language (?lang=). Never the HTML (see [id]).
import { isLang } from '@/lib/lang/registry';
import { json } from '@/lib/server/run-plugin';
import { searchSimulations } from '@/lib/server/simulations';
import { pinRequired } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const lang = u.searchParams.get('lang');
  const q = (u.searchParams.get('q') || '').slice(0, 200);
  try {
    const simulations = await searchSimulations({ query: q, ...(isLang(lang) ? { lang } : {}), limit: 200 });
    return json({ simulations, pinRequired: pinRequired() });
  } catch (err) {
    console.warn('[library] search failed:', (err as Error).message);
    return json({ simulations: [], pinRequired: pinRequired() });
  }
}
