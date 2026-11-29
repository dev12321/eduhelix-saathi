import type { Mood } from '@/lib/engine/types';
import { asLang, json, runPlugin } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MOODS: Mood[] = ['warm', 'cheerful', 'calm', 'excited', 'encouraging', 'playful'];

export async function POST(req: Request) {
  let body: { text?: unknown; mood?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'empty-text' }, 400);
  const mood = MOODS.includes(body.mood as Mood) ? (body.mood as Mood) : 'warm';

  const r = await runPlugin('tts', req.headers, (p, ctx) => p.synthesize(text, mood, asLang(body.lang), ctx));
  if (!r.provider) return json({ error: 'key-not-set', message: 'Voice key not set. Using the browser voice.' }, 503);
  if (r.state === 'rejected') return json({ error: 'key-rejected', provider: r.provider }, 401);
  if (!r.value) return json({ error: 'tts-failed', provider: r.provider }, 502);
  return new Response(r.value.audio as BodyInit, {
    status: 200,
    headers: { 'content-type': r.value.mime, 'cache-control': 'private, max-age=3600', 'x-saathi-provider': r.provider },
  });
}
