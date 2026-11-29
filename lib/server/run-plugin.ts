// Runs a provider plugin for one request and turns every failure into a fallback:
// a rejected key becomes state "rejected", any other error becomes null. Errors
// are logged with every key redacted.
import '@/lib/plugins';
import { resolve } from '@/lib/plugins/registry';
import { redact } from '@/lib/plugins/keys';
import { ProviderAuthError, type Ctx, type Kind, type KeyState, type PluginOf, type ProviderId } from '@/lib/plugins/types';

export interface PluginRun<T> {
  value: T | null;
  provider: ProviderId | null;
  state: KeyState | null;
}

export function hasProvider(kind: Kind, headers: Headers): boolean {
  return resolve(kind, headers).plugin !== null;
}

export async function runPlugin<K extends Kind, T>(kind: K, headers: Headers, fn: (plugin: PluginOf<K>, ctx: Ctx) => Promise<T | null>): Promise<PluginRun<T>> {
  const r = resolve(kind, headers);
  if (!r.plugin || !r.ctx) return { value: null, provider: null, state: null };
  const state = r.state[r.plugin.id] ?? null;
  try {
    return { value: await fn(r.plugin, { ...r.ctx }), provider: r.plugin.id, state };
  } catch (err) {
    if (err instanceof ProviderAuthError) return { value: null, provider: r.plugin.id, state: 'rejected' };
    console.warn(`[${kind}:${r.plugin.id}]`, redact((err as Error).message, r.secrets));
    return { value: null, provider: r.plugin.id, state };
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const LANGS = ['hi', 'mr', 'ta', 'bn', 'en'] as const;
export const asLang = (x: unknown) => (LANGS as readonly string[]).includes(String(x)) ? (x as (typeof LANGS)[number]) : 'hi';
