// Provider plugins. Each capability (lesson AI, speech-to-text, text-to-speech)
// has a list of plugins; the registry picks one per request from the keys it has.
import type { Clarify, Lang, Lesson, Mood } from '@/lib/engine/types';

export type Kind = 'llm' | 'stt' | 'tts';
export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'elevenlabs' | 'sarvam';
export const PROVIDER_IDS: ProviderId[] = ['anthropic', 'openai', 'gemini', 'elevenlabs', 'sarvam'];

/** Where a provider's key comes from for this request. */
export type KeyState = 'server' | 'byok' | 'not-set' | 'rejected';

export interface Ctx {
  key: string;
  /** Where the key came from: the server's env, or the user's own (BYOK). */
  keySource?: 'server' | 'byok';
  model?: string;
  voiceId?: string;
  signal?: AbortSignal;
}

interface PluginBase<K extends Kind> {
  id: ProviderId;
  label: string;
  kind: K;
  /** Server env var holding this provider's key. */
  envKey: string;
  /** Optional env var overriding the default model. */
  modelEnv?: string;
  defaultModel: string;
}

export interface LLMPlugin extends PluginBase<'llm'> {
  /** One model call: system + user text in, reply text out (null on failure). */
  complete(system: string, user: string, ctx: Ctx, opts?: { json?: boolean; maxTokens?: number }): Promise<string | null>;
  makeLesson(doubt: string, lang: Lang, ctx: Ctx, opts?: { confidence?: number; notAbout?: string; chosen?: boolean }): Promise<Lesson | Clarify | null>;
  /** An interactive diagram (validated HTML snippet) for an idea, drawn on the fly. */
  makeVisual(idea: string, context: { title?: string; explain?: string }, lang: Lang, ctx: Ctx): Promise<string | null>;
}

export interface STTPlugin extends PluginBase<'stt'> {
  transcribe(audio: Uint8Array, mime: string, lang: Lang, ctx: Ctx): Promise<{ text: string; confidence: number } | null>;
}

export interface TTSPlugin extends PluginBase<'tts'> {
  synthesize(text: string, mood: Mood, lang: Lang, ctx: Ctx): Promise<{ audio: Uint8Array; mime: string } | null>;
}

export type Plugin = LLMPlugin | STTPlugin | TTSPlugin;
export type PluginOf<K extends Kind> = K extends 'llm' ? LLMPlugin : K extends 'stt' ? STTPlugin : TTSPlugin;

/** Thrown by a plugin when the provider rejects the key (HTTP 401/403). */
export class ProviderAuthError extends Error {
  constructor(public provider: ProviderId, status: number) {
    super(`${provider} rejected the key (HTTP ${status})`);
    this.name = 'ProviderAuthError';
  }
}
