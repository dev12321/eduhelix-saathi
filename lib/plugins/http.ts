// Shared fetch for plugins: timeout, JSON, and 401/403 -> ProviderAuthError.
import { ProviderAuthError, type ProviderId } from './types';

export async function call(provider: ProviderId, url: string, init: RequestInit, timeoutMs = 20000, signal?: AbortSignal): Promise<Response | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) throw new ProviderAuthError(provider, res.status);
    if (!res.ok) {
      console.warn(`[${provider}] HTTP ${res.status}`);
      return null;
    }
    return res;
  } catch (err) {
    if (err instanceof ProviderAuthError) throw err;
    console.warn(`[${provider}] request failed: ${(err as Error).name === 'AbortError' ? 'timeout' : 'network error'}`);
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
