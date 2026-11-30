// The "Improve with AI" choices for the AI provider this request would use (server
// key or the teacher's own key): plain-language model and effort options, or none
// when that provider has no choices (it then uses the gameplay model).
import { resolve } from '@/lib/plugins/registry';
import { improveChoices } from '@/lib/plugins/llm/choices';
import { json } from '@/lib/server/run-plugin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = resolve('llm', req.headers, process.env);
  const provider = r.plugin?.id ?? null;
  const c = improveChoices(provider);
  return json({
    provider,
    providerLabel: r.plugin?.label ?? null,
    choices: c ? { models: c.models.map(({ model: _m, ...rest }) => rest), efforts: c.efforts, defaultModel: c.defaultModel, defaultEffort: c.defaultEffort } : null,
  });
}
