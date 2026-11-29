// Picks the provider for each capability, per request:
//   1. the user's chosen provider, if it has a key (their own or the server's)
//   2. otherwise the first provider in PLUGINS order that has a key
//   3. otherwise the fallback: offline lessons, browser speech in and out
// "browser" or "none" as the choice forces the fallback.
import { readRequestKeys } from './keys';
import type { Ctx, Kind, KeyState, Plugin, PluginOf, ProviderId } from './types';

type Env = Record<string, string | undefined>;

const PLUGINS: { [K in Kind]: PluginOf<K>[] } = { llm: [], stt: [], tts: [] };

export function register<K extends Kind>(kind: K, plugins: PluginOf<K>[]): void {
  (PLUGINS[kind] as PluginOf<K>[]) = plugins;
}
/** Test hook: replace a capability's plugin list. */
export const registerForTest = register;
export const pluginsFor = <K extends Kind>(kind: K): PluginOf<K>[] => PLUGINS[kind];

export interface Resolved<K extends Kind> {
  plugin: PluginOf<K> | null;
  ctx: Omit<Ctx, 'signal'> | null;
  state: Partial<Record<ProviderId, KeyState>>;
  /** Every key this request could use, for redaction in logs. */
  secrets: string[];
}

export function resolve<K extends Kind>(kind: K, headers: Headers, env: Env = process.env): Resolved<K> {
  const req = readRequestKeys(headers);
  const list = PLUGINS[kind] as PluginOf<K>[];
  const state: Partial<Record<ProviderId, KeyState>> = {};
  const keyOf = (p: Plugin): string | undefined => req.keys[p.id] || env[p.envKey] || undefined;
  for (const p of list) state[p.id] = req.keys[p.id] ? 'byok' : env[p.envKey] ? 'server' : 'not-set';
  const secrets = list.map(keyOf).filter((k): k is string => Boolean(k));

  // The user's choice (header) wins; otherwise the server's LLM_PROVIDER / STT_PROVIDER / TTS_PROVIDER.
  const choice = req.choice[kind] || env[`${kind.toUpperCase()}_PROVIDER`];
  let plugin: PluginOf<K> | null = null;
  if (choice !== 'browser' && choice !== 'none' && choice !== 'offline') {
    plugin = list.find((p) => p.id === choice && keyOf(p)) || list.find((p) => keyOf(p)) || null;
  }
  if (!plugin) return { plugin: null, ctx: null, state, secrets };
  return {
    plugin,
    ctx: {
      key: keyOf(plugin) as string,
      keySource: req.keys[plugin.id] ? 'byok' : 'server',
      model: (plugin.modelEnv && env[plugin.modelEnv]) || plugin.defaultModel,
      voiceId: req.voiceId,
    },
    state,
    secrets,
  };
}

export type Active = ProviderId | 'browser' | 'offline';
export interface CapabilityInfo {
  active: Active;
  providers: { id: ProviderId; label: string; state: KeyState }[];
}

/** What /api/status reports: the active provider and key state per capability. Never includes keys. */
export function describeProviders(headers: Headers, env: Env = process.env): Record<Kind, CapabilityInfo> {
  const one = (kind: Kind): CapabilityInfo => {
    const r = resolve(kind, headers, env);
    return {
      active: r.plugin ? r.plugin.id : kind === 'llm' ? 'offline' : 'browser',
      providers: PLUGINS[kind].map((p) => ({ id: p.id, label: p.label, state: r.state[p.id] ?? 'not-set' })),
    };
  };
  return { llm: one('llm'), stt: one('stt'), tts: one('tts') };
}
