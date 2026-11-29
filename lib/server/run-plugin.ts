// Runs a provider plugin for one request, trying each usable provider in order:
// a failure (quota, rate limit, outage, timeout, rejected key) moves on to the
// next provider; a rejected key is remembered so /api/status can report it. A
// plugin returning null (e.g. an off-topic doubt) is final. Errors are logged
// with every key redacted.
import '@/lib/plugins';
import type { Lang } from '@/lib/engine/types';
import { resolve } from '@/lib/plugins/registry';
import { redact } from '@/lib/plugins/keys';
import { markRejected } from '@/lib/plugins/rejected';
import { ProviderError, type Ctx, type FailReason, type Kind, type KeyState, type PluginOf, type ProviderId } from '@/lib/plugins/types';

export { asLang, isLang, LANG_CODES } from '@/lib/lang/registry';

export interface PluginRun<T> {
  value: T | null;
  /** The provider that answered, or the last one that failed; null when none had a key. */
  provider: ProviderId | null;
  state: KeyState | null;
  /** Why the last provider failed, when value is null because of a failure. */
  error?: FailReason;
  /** Providers whose key was rejected during or before this request. */
  rejected?: ProviderId[];
}

export function hasProvider(kind: Kind, headers: Headers, lang?: Lang): boolean {
  return resolve(kind, headers, process.env, lang).plugin !== null;
}

export async function runPlugin<K extends Kind, T>(
  kind: K,
  headers: Headers,
  fn: (plugin: PluginOf<K>, ctx: Ctx) => Promise<T | null>,
  opts: { lang?: Lang } = {},
): Promise<PluginRun<T>> {
  const r = resolve(kind, headers, process.env, opts.lang);
  const rejected = [...r.rejected];
  const withRejected = <X extends PluginRun<T>>(x: X): X => (rejected.length ? { ...x, rejected } : x);
  if (!r.candidates.length) {
    return rejected.length
      ? withRejected({ value: null, provider: rejected[0], state: 'rejected', error: 'auth' })
      : { value: null, provider: null, state: null };
  }
  let last: PluginRun<T> | null = null;
  for (const c of r.candidates) {
    const id = c.plugin.id;
    try {
      return withRejected({ value: await fn(c.plugin, { ...c.ctx }), provider: id, state: r.state[id] ?? null });
    } catch (err) {
      const reason: FailReason = err instanceof ProviderError ? err.reason : 'server';
      console.warn(`[${kind}:${id}] ${reason}:`, redact(err instanceof Error ? err.message : String(err), r.secrets));
      if (reason === 'auth') {
        markRejected(id, c.ctx.key);
        rejected.push(id);
        last ??= { value: null, provider: id, state: 'rejected', error: 'auth' };
      } else {
        last = { value: null, provider: id, state: r.state[id] ?? null, error: reason };
      }
    }
  }
  return withRejected(last as PluginRun<T>);
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

/** The error response for a failed provider run (no key / rejected key / provider failure). */
export function failure(r: PluginRun<unknown>, failCode: string, notSetMessage?: string): Response {
  if (!r.provider) return json({ error: 'key-not-set', ...(notSetMessage ? { message: notSetMessage } : {}) }, 503);
  if (r.state === 'rejected') return json({ error: 'key-rejected', provider: r.provider }, 401);
  return json({ error: failCode, provider: r.provider, ...(r.error ? { reason: r.error } : {}) }, 502);
}
