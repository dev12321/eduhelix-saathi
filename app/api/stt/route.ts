import { asLang, json, runPlugin } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 1024 * 1024; // about 10 s of compressed speech is far smaller than this

export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: 'invalid-form' }, 400); }
  const file = form.get('audio');
  if (!(file instanceof Blob) || file.size === 0) return json({ error: 'empty-audio' }, 400);
  if (file.size > MAX_BYTES) return json({ error: 'too-large' }, 400);
  const audio = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || 'audio/webm';

  const r = await runPlugin('stt', req.headers, (p, ctx) => p.transcribe(audio, mime, asLang(form.get('lang')), ctx));
  if (!r.provider) return json({ error: 'key-not-set' }, 503);
  if (r.state === 'rejected') return json({ error: 'key-rejected', provider: r.provider }, 401);
  if (!r.value) return json({ error: 'stt-failed', provider: r.provider }, 502);
  return json({ ...r.value, provider: r.provider });
}
