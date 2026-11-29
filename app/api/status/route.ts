import '@/lib/plugins';
import { describeProviders } from '@/lib/plugins/registry';
import { TOPICS } from '@/lib/engine/knowledge';
import { LANGS, json } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return json({
    capabilities: describeProviders(req.headers),
    topics: TOPICS.map((t) => ({ id: t.id, title: t.title, titleHi: t.titleHi, emoji: t.emoji, subject: t.subject })),
    languages: LANGS,
  });
}
