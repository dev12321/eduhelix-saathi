import '@/lib/plugins';
import { describeProviders } from '@/lib/plugins/registry';
import { TOPICS } from '@/lib/engine/knowledge';
import { isLang, LANG_CODES } from '@/lib/lang/registry';
import { json } from '@/lib/server/run-plugin';
import { countSimulations } from '@/lib/server/simulations';
import { versionInfo } from '@/lib/version';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ?lang=<code> orders providers for that language and marks the ones that do not support it.
// A provider's state is "rejected" once it has refused that key (remembered in memory).
export async function GET(req: Request) {
  const lang = new URL(req.url).searchParams.get('lang');
  return json({
    capabilities: describeProviders(req.headers, process.env, isLang(lang) ? lang : undefined),
    topics: TOPICS.map((t) => ({ id: t.id, title: t.title, titleHi: t.titleHi, emoji: t.emoji, subject: t.subject })),
    languages: LANG_CODES,
    library: { simulations: safeCount() },
    build: versionInfo(),
  });
}

function safeCount(): number {
  try { return countSimulations(); } catch { return 0; }
}
