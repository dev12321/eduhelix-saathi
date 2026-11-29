// Shared fetch for plugins: timeout, and every failure turned into a classified
// ProviderError (auth, quota, rate, bad-request, server, timeout, network) with a
// short body excerpt that never contains the key.
import { classify, excerpt } from './errors';
import { ProviderAuthError, ProviderError, type Ctx, type ProviderId } from './types';

export async function call(provider: ProviderId, url: string, init: RequestInit, ctx: Pick<Ctx, 'key' | 'signal'>, timeoutMs = 20000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  ctx.signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (res.ok) return res;
    const body = await res.text().catch(() => '');
    const reason = classify(provider, res.status, body);
    const text = excerpt(body, [ctx.key]);
    throw reason === 'auth' ? new ProviderAuthError(provider, res.status, text) : new ProviderError(provider, reason, res.status, text);
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    throw new ProviderError(provider, (err as Error)?.name === 'AbortError' ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
    ctx.signal?.removeEventListener('abort', onAbort);
  }
}
