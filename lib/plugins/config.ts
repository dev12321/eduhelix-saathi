// One place for provider configuration: env var names, default models, per-task
// limits and how env values are read. Plugins, docker-compose.yml and
// .env.example all follow this file.
import type { ProviderId } from './types';

export type Env = Record<string, string | undefined>;

/** Values like "your-openai-key-here" (from .env.example) are not real keys. */
export const isPlaceholder = (v: string): boolean => /^your-.*-here$/i.test(v.trim());

/** An env value, or undefined when it is blank or a placeholder. */
export function envValue(env: Env, name: string | undefined): string | undefined {
  if (!name) return undefined;
  const v = env[name]?.trim();
  return v && !isPlaceholder(v) ? v : undefined;
}

/** Default models (each overridable by its env var). */
export const MODELS = {
  anthropic: { env: 'CLAUDE_MODEL', default: 'claude-sonnet-5-5' },
  openai: { env: 'OPENAI_MODEL', default: 'chat-latest' },
  gemini: { env: 'GEMINI_MODEL', default: 'gemini-3.8-flash' },
  elevenlabsStt: { env: 'ELEVENLABS_STT_MODEL', default: 'scribe_v2' },
  sarvamStt: { env: 'SARVAM_STT_MODEL', default: 'saaras:v3' },
  openaiStt: { env: 'OPENAI_STT_MODEL', default: 'gpt-4o-transcribe' },
} as const;

/** The owner's rule: Saathi's ElevenLabs voice is always eleven_v4, never another model. */
export const TTS_MODEL = 'eleven_v4';

export const KEY_ENV: Record<ProviderId, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  elevenlabs: 'ELEVENLABS_API_KEY',
  sarvam: 'SARVAM_API_KEY',
};

/** Per-task limits for one LLM call, mapped by each plugin to its provider's own parameter. */
export type Task = 'lesson' | 'clarify' | 'visual' | 'live';
export const TASKS: Record<Task, { timeoutMs: number; maxTokens: number }> = {
  // Indian scripts cost several times the tokens of Roman text for the same lesson.
  lesson: { timeoutMs: 75_000, maxTokens: 6000 },
  clarify: { timeoutMs: 25_000, maxTokens: 1200 },
  // One live conversation turn: a few spoken sentences plus a little JSON.
  live: { timeoutMs: 30_000, maxTokens: 1500 },
  // A rich animated simulation is a lot of SVG and script.
  visual: { timeoutMs: 240_000, maxTokens: 24000 },
};

/** Speech calls: one short clip or one line of speech. */
export const SPEECH_TIMEOUT_MS = 20_000;
