// Site-wide AI settings (teacher's choice): which model talks with children and which
// draws simulations, in plain words. Anyone can read them; changing them needs the
// teacher PIN when the site has one.
import { resolve } from '@/lib/plugins/registry';
import { roleChoices } from '@/lib/plugins/llm/choices';
import { getAiSettings, saveAiSettings } from '@/lib/server/ai-settings';
import { json } from '@/lib/server/run-plugin';
import { needPin, pinRequired } from '@/lib/server/teacher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function view(req: Request) {
  const r = resolve('llm', req.headers, process.env);
  return {
    ai: getAiSettings(),
    choices: { chat: roleChoices('chat'), sim: roleChoices('sim') },
    // The choices apply to Claude; another AI (a teacher's own OpenAI or Gemini key) uses its own model.
    provider: r.plugin?.id ?? null,
    providerLabel: r.plugin?.label ?? null,
    pinRequired: pinRequired(),
  };
}

export async function GET(req: Request) {
  return json(view(req), 200, { 'cache-control': 'no-store' });
}

export async function PUT(req: Request) {
  const denied = needPin(req);
  if (denied) return denied;
  let body: { ai?: Record<string, unknown> };
  try { body = await req.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  if (!body.ai || typeof body.ai !== 'object') return json({ error: 'missing-ai' }, 400);
  saveAiSettings({ chat: body.ai.chat, sim: body.ai.sim });
  return json(view(req));
}
