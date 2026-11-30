import type { Mood } from '@/lib/engine/types';
import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { failure, json, runPlugin } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MOODS: Mood[] = ['warm', 'cheerful', 'calm', 'excited', 'encouraging', 'playful'];
/** Longest text spoken in one request (longer text is chunked by the plugin up to this). */
const MAX_TEXT = 4000;

export async function POST(req: Request) {
  const limited = rateLimited('tts', req);
  if (limited) return limited;
  let body: { text?: unknown; mood?: unknown; lang?: unknown; timing?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'empty-text' }, 400);
  if (text.length > MAX_TEXT) return json({ error: 'too-long', max: MAX_TEXT }, 400);
  const lang = body.lang ?? DEFAULT_LANG;
  if (!isLang(lang)) return json({ error: 'unsupported-lang' }, 400);
  const mood = MOODS.includes(body.mood as Mood) ? (body.mood as Mood) : 'warm';

  const r = await runPlugin('tts', req.headers, (p, ctx) => p.synthesize(text, mood, lang, ctx, { timing: body.timing === true }), { lang });
  if (!r.value) return failure(r, 'tts-failed', 'Voice key not set. Using the browser voice.');
  if (body.timing === true) {
    // Audio plus when each character is spoken, so the screen can type the line in step with the voice.
    return json({ audio: Buffer.from(r.value.audio).toString('base64'), mime: r.value.mime, text: text.replace(/\s+/g, ' '), times: r.value.times ?? null }, 200, { 'x-saathi-provider': r.provider as string, 'cache-control': 'no-store' });
  }
  return new Response(r.value.audio as BodyInit, {
    status: 200,
    headers: { 'content-type': r.value.mime, 'cache-control': 'no-store', 'x-saathi-provider': r.provider as string },
  });
}
