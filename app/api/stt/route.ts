import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { failure, json, runPlugin } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 1024 * 1024; // about 10 s of compressed speech is far smaller than this

export async function POST(req: Request) {
  const limited = rateLimited('stt', req);
  if (limited) return limited;
  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: 'invalid-form' }, 400); }
  const file = form.get('audio');
  if (!(file instanceof Blob) || file.size === 0) return json({ error: 'empty-audio' }, 400);
  if (file.size > MAX_BYTES) return json({ error: 'too-large' }, 400);
  const rawLang = form.get('lang') ?? DEFAULT_LANG;
  if (!isLang(rawLang)) return json({ error: 'unsupported-lang' }, 400);
  const lang = rawLang;
  const audio = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || 'audio/webm';

  // Providers with no code for this language are skipped; none left = 503 (use the browser).
  const r = await runPlugin('stt', req.headers, (p, ctx) => p.transcribe(audio, mime, lang, ctx), { lang });
  if (!r.value) return failure(r, 'stt-failed');
  // confidence is null when the provider gives no score (Sarvam, OpenAI).
  return json({ text: r.value.text, confidence: r.value.confidence, provider: r.provider });
}
