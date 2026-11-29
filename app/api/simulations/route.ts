// The simulation library, for teachers and for checking what has been saved:
// titles, languages, sizes and how often each was reused. Never the HTML.
import { isLang } from '@/lib/lang/registry';
import { json } from '@/lib/server/run-plugin';
import { listSimulations } from '@/lib/server/simulations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const lang = new URL(req.url).searchParams.get('lang');
  try {
    return json({ simulations: listSimulations(isLang(lang) ? { lang } : {}) });
  } catch (err) {
    console.warn('[library] list failed:', (err as Error).message);
    return json({ simulations: [] });
  }
}
