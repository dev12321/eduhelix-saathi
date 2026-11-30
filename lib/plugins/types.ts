// Provider plugins. Each capability (lesson AI, speech-to-text, text-to-speech)
// has a list of plugins; the registry picks one per request from the keys it has.
import type { Clarify, Lang, Lesson, Mood } from '@/lib/engine/types';
import type { Effort, Task } from './config';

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
  /** False when the language registry has no code for this language for this provider: the registry then skips it. Absent = every language. */
  supports?(lang: Lang): boolean;
}

export interface LLMPlugin extends PluginBase<'llm'> {
  /** One model call: system + user text in, reply text out. Throws ProviderError on failure. */
  complete(system: string, user: string, ctx: Ctx, opts?: CompleteOpts): Promise<string | null>;
  makeLesson(doubt: string, lang: Lang, ctx: Ctx, opts?: { confidence?: number; notAbout?: string; chosen?: boolean }): Promise<Lesson | Clarify | null>;
  /** An interactive diagram (validated HTML snippet) for an idea, drawn on the fly. */
  makeVisual(idea: string, context: { title?: string; explain?: string }, lang: Lang, ctx: Ctx): Promise<string | null>;
}

export interface CompleteOpts {
  json?: boolean;
  /** Which task this call is for: sets the timeout and output-token limit (see TASKS in config.ts). */
  task?: Task;
  maxTokens?: number;
  timeoutMs?: number;
  /** A model for this one call (a teacher's choice); else the provider's configured model. */
  model?: string;
  /** Thinking effort for this call; else the task's (see TASKS). */
  effort?: Effort;
}

/** confidence is null when the provider gives no per-word scores (only ElevenLabs Scribe does). */
export interface Transcript { text: string; confidence: number | null }

export interface STTPlugin extends PluginBase<'stt'> {
  transcribe(audio: Uint8Array, mime: string, lang: Lang, ctx: Ctx): Promise<Transcript | null>;
}

export interface TTSPlugin extends PluginBase<'tts'> {
  synthesize(text: string, mood: Mood, lang: Lang, ctx: Ctx, opts?: { timing?: boolean }): Promise<{ audio: Uint8Array; mime: string; times?: number[] } | null>;
}

export type Plugin = LLMPlugin | STTPlugin | TTSPlugin;
export type PluginOf<K extends Kind> = K extends 'llm' ? LLMPlugin : K extends 'stt' ? STTPlugin : TTSPlugin;

/** Why a provider call failed. Only "auth" means the key itself is bad. */
export type FailReason = 'auth' | 'quota' | 'rate' | 'bad-request' | 'server' | 'timeout' | 'network';

/** Thrown by plugins for any failed provider call. `excerpt` is a short, key-redacted slice of the reply body. */
export class ProviderError extends Error {
  constructor(public provider: ProviderId, public reason: FailReason, public status: number | null = null, public excerpt = '') {
    super(`${provider} ${reason}${status ? ` (HTTP ${status})` : ''}${excerpt ? `: ${excerpt}` : ''}`);
    this.name = 'ProviderError';
  }
}

/** The provider rejected the key. */
export class ProviderAuthError extends ProviderError {
  constructor(provider: ProviderId, status: number | null = 401, excerpt = '') {
    super(provider, 'auth', status, excerpt);
    this.name = 'ProviderAuthError';
  }
}
