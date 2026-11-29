// Picks the providers for each capability, per request, as an ordered list of
// candidates (the caller tries them in turn until one works):
//   1. the user's chosen provider (header), if it has a key (their own or the server's)
//   2. providers the user brought their own key for (BYOK), so the user's key pays first
//   3. the server's chosen provider (LLM_PROVIDER / STT_PROVIDER / TTS_PROVIDER)
//   4. the other server-keyed providers
// Within each group the priority order applies: <KIND>_ORDER_<LANG>, else <KIND>_ORDER,
// else the default (speech-to-text: Sarvam first for Indian languages, ElevenLabs first for English).
// A provider with no language code for the lesson language, or whose key was
// rejected, is skipped. "browser" / "none" / "offline" as the choice forces the
// fallback: offline lessons, browser speech in and out.
import type { Lang } from '@/lib/engine/types';
import { envValue, type Env } from './config';
import { readRequestKeys } from './keys';
import { isRejected } from './rejected';
import type { Ctx, Kind, KeyState, Plugin, PluginOf, ProviderId } from './types';

const PLUGINS: { [K in Kind]: PluginOf<K>[] } = { llm: [], stt: [], tts: [] };

export function register<K extends Kind>(kind: K, plugins: PluginOf<K>[]): void {
  (PLUGINS[kind] as PluginOf<K>[]) = plugins;
}
/** Test hook: replace a capability's plugin list. */
export const registerForTest = register;
export const pluginsFor = <K extends Kind>(kind: K): PluginOf<K>[] => PLUGINS[kind];

const FORCE_FALLBACK = new Set(['browser', 'none', 'offline']);

/** Default priority when no <KIND>_ORDER is set. */
function defaultOrder(kind: Kind, lang: Lang | undefined): ProviderId[] {
  if (kind === 'stt') return lang === 'en' ? ['elevenlabs', 'sarvam', 'openai'] : ['sarvam', 'elevenlabs', 'openai'];
  return PLUGINS[kind].map((p) => p.id);
}

/** Registered plugins in priority order: listed providers first, unlisted ones after, in registration order. */
export function ordered<K extends Kind>(kind: K, lang: Lang | undefined, env: Env): PluginOf<K>[] {
  const K = kind.toUpperCase();
  const raw = (lang && envValue(env, `${K}_ORDER_${lang.toUpperCase()}`)) || envValue(env, `${K}_ORDER`);
  const order = raw ? raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : defaultOrder(kind, lang);
  const list = PLUGINS[kind] as PluginOf<K>[];
  const rank = (p: Plugin) => { const i = order.indexOf(p.id); return i < 0 ? order.length + list.indexOf(p as PluginOf<K>) : i; };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export interface Candidate<K extends Kind> {
  plugin: PluginOf<K>;
  ctx: Omit<Ctx, 'signal'>;
}

export interface Resolved<K extends Kind> {
  /** The first candidate (null: use the fallback). */
  plugin: PluginOf<K> | null;
  ctx: Omit<Ctx, 'signal'> | null;
  /** Every usable provider, in the order to try them. */
  candidates: Candidate<K>[];
  state: Partial<Record<ProviderId, KeyState>>;
  /** Providers whose key is known to be rejected (skipped). */
  rejected: ProviderId[];
  /** Every key this request could use, for redaction in logs. */
  secrets: string[];
}

export function resolve<K extends Kind>(kind: K, headers: Headers, env: Env = process.env, lang?: Lang): Resolved<K> {
  const req = readRequestKeys(headers);
  const list = ordered(kind, lang, env);
  const byok = (p: Plugin) => req.keys[p.id];
  const keyOf = (p: Plugin): string | undefined => byok(p) || envValue(env, p.envKey);
  const state: Partial<Record<ProviderId, KeyState>> = {};
  const rejected: ProviderId[] = [];
  for (const p of list) {
    const k = keyOf(p);
    state[p.id] = !k ? 'not-set' : isRejected(p.id, k) ? 'rejected' : byok(p) ? 'byok' : 'server';
    if (state[p.id] === 'rejected') rejected.push(p.id);
  }
  const secrets = list.map(keyOf).filter((k): k is string => Boolean(k));

  const userChoice = req.choice[kind];
  const serverChoice = envValue(env, `${kind.toUpperCase()}_PROVIDER`);
  const choice = userChoice || serverChoice;
  const empty: Resolved<K> = { plugin: null, ctx: null, candidates: [], state, rejected, secrets };
  if (choice && FORCE_FALLBACK.has(choice)) return empty;

  const usable = list.filter((p) => (state[p.id] === 'byok' || state[p.id] === 'server') && (!lang || !p.supports || p.supports(lang)));
  const group = (p: Plugin) =>
    userChoice && p.id === userChoice ? 0 : state[p.id] === 'byok' ? 1 : serverChoice && p.id === serverChoice ? 2 : 3;
  const sorted = usable.map((p, i) => ({ p, i })).sort((a, b) => group(a.p) - group(b.p) || a.i - b.i).map((x) => x.p);

  const candidates = sorted.map((plugin) => ({
    plugin,
    ctx: {
      key: keyOf(plugin) as string,
      keySource: (byok(plugin) ? 'byok' : 'server') as 'byok' | 'server',
      model: envValue(env, plugin.modelEnv) || plugin.defaultModel,
      voiceId: req.voiceId,
    },
  }));
  return { ...empty, candidates, plugin: candidates[0]?.plugin ?? null, ctx: candidates[0]?.ctx ?? null };
}

export type Active = ProviderId | 'browser' | 'offline';
export interface CapabilityInfo {
  active: Active;
  /** In priority order for this request. `supported` is false when the provider has no code for the language asked about. */
  providers: { id: ProviderId; label: string; state: KeyState; supported: boolean }[];
}

/** What /api/status reports: the active provider and key state per capability. Never includes keys. */
export function describeProviders(headers: Headers, env: Env = process.env, lang?: Lang): Record<Kind, CapabilityInfo> {
  const one = (kind: Kind): CapabilityInfo => {
    const r = resolve(kind, headers, env, lang);
    return {
      active: r.plugin ? r.plugin.id : kind === 'llm' ? 'offline' : 'browser',
      providers: ordered(kind, lang, env).map((p) => ({
        id: p.id, label: p.label, state: r.state[p.id] ?? 'not-set', supported: !lang || !p.supports || p.supports(lang),
      })),
    };
  };
  return { llm: one('llm'), stt: one('stt'), tts: one('tts') };
}
