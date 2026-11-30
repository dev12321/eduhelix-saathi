// One library simulation: GET it with its HTML and version history (or the HTML of
// one older version with ?version=N); PATCH changes it (title, description, tags,
// HTML), saved as a new version that children see from then on; DELETE removes it
// and its whole history (a child who asks again later gets a fresh drawing).
import { json } from '@/lib/server/run-plugin';
import { parseVisualHtml } from '@/lib/plugins/llm/prompt';
import { cleanTags, deleteSimulation, getSimulation, listVersions, updateSimulation, versionHtml } from '@/lib/server/simulations';
import { needPin } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { params: Promise<{ id: string }> };
const idOf = async (p: P) => { const n = Number((await p.params).id); return Number.isInteger(n) && n > 0 ? n : null; };

export async function GET(req: Request, p: P) {
  const id = await idOf(p);
  const sim = id ? getSimulation(id) : null;
  if (!id || !sim) return json({ error: 'not-found' }, 404);
  const v = Number(new URL(req.url).searchParams.get('version'));
  if (Number.isInteger(v) && v > 0) {
    const html = versionHtml(id, v);
    return html ? json({ html, version: v }) : json({ error: 'not-found' }, 404);
  }
  return json({ simulation: sim, versions: listVersions(id) });
}

export async function PATCH(req: Request, p: P) {
  const denied = needPin(req);
  if (denied) return denied;
  const id = await idOf(p);
  if (!id || !getSimulation(id)) return json({ error: 'not-found' }, 404);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const patch: { html?: string; title?: string; description?: string; tags?: string[] } = {};
  if (typeof b.html === 'string') {
    // The same safety check as an AI drawing: no network, no leaving the frame, size-limited.
    const html = parseVisualHtml(b.html);
    if (!html) return json({ error: 'unsafe-or-invalid-html', message: 'The HTML must be an <svg> or <div> snippet under 40 KB with no links, network calls or access outside its frame.' }, 400);
    patch.html = html;
  }
  if (typeof b.title === 'string' && b.title.trim()) patch.title = b.title.replace(/[<>]/g, '').trim();
  if (typeof b.description === 'string') patch.description = b.description.replace(/[<>]/g, '').trim();
  if (Array.isArray(b.tags)) patch.tags = cleanTags(b.tags);
  if (!Object.keys(patch).length) return json({ error: 'nothing-to-change' }, 400);
  const note = typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 200) : patch.html ? 'edited' : 'details edited';
  const sim = await updateSimulation(id, patch, note);
  return json({ simulation: sim, versions: listVersions(id) });
}

export async function DELETE(req: Request, p: P) {
  const denied = needPin(req);
  if (denied) return denied;
  const id = await idOf(p);
  if (!id || !deleteSimulation(id)) return json({ error: 'not-found' }, 404);
  return json({ deleted: id });
}
