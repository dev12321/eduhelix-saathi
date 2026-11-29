// Saathi's voice through ElevenLabs. Always model eleven_v4, with an audio tag
// and voice settings chosen from the line's mood (lower stability = more expressive).
import fs from 'node:fs';
import path from 'node:path';
import type { Lang, Mood } from '@/lib/engine/types';
import { call } from '../http';
import type { Ctx, TTSPlugin } from '../types';

const MODEL = 'eleven_v4';
/** A premade ElevenLabs voice every account can use, for BYOK keys without a voice id. */
export const PREMADE_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';

const MOOD_TAGS: Record<Mood, string> = {
  cheerful: '[cheerful]', warm: '[warmly]', calm: '[calmly]', excited: '[excited]', encouraging: '[encouragingly]', playful: '[playfully]',
};
const MOOD_SETTINGS: Record<Mood, { stability: number; similarity_boost: number; style: number }> = {
  calm: { stability: 0.6, similarity_boost: 0.8, style: 0.2 },
  warm: { stability: 0.5, similarity_boost: 0.8, style: 0.35 },
  cheerful: { stability: 0.4, similarity_boost: 0.8, style: 0.5 },
  encouraging: { stability: 0.45, similarity_boost: 0.8, style: 0.45 },
  excited: { stability: 0.3, similarity_boost: 0.8, style: 0.65 },
  playful: { stability: 0.35, similarity_boost: 0.8, style: 0.6 },
};

const CACHE_MAX = 200;
const cache = new Map<string, Uint8Array>();
export const clearTtsCache = () => cache.clear();

function voiceFromFile(file: string): string | undefined {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8')) as { saathi?: { voice_id?: string } };
    return v.saathi?.voice_id || undefined;
  } catch {
    return undefined;
  }
}

type Opts = { voicesFile?: string };

export const elevenlabsTts: TTSPlugin & { synthesize(text: string, mood: Mood, lang: Lang, ctx: Ctx, opts?: Opts): ReturnType<TTSPlugin['synthesize']> } = {
  id: 'elevenlabs',
  label: 'ElevenLabs',
  kind: 'tts',
  envKey: 'ELEVENLABS_API_KEY',
  defaultModel: MODEL,
  async synthesize(text, mood, _lang, ctx, opts: Opts = {}) {
    // The server's own Saathi voice belongs to the server's ElevenLabs account; a
    // user's own key can't use it, so BYOK without a voice id gets a premade voice.
    const serverVoice = () => process.env.ELEVENLABS_VOICE_ID || voiceFromFile(opts.voicesFile || path.join(process.cwd(), 'voices.json'));
    const voice = ctx.voiceId || (ctx.keySource === 'byok' ? undefined : serverVoice()) || PREMADE_VOICE_ID;
    const m: Mood = mood in MOOD_TAGS ? mood : 'warm';
    const clean = String(text).slice(0, 800);
    const cacheKey = `${voice}|${m}|${clean}`;
    const hit = cache.get(cacheKey);
    if (hit) return { audio: hit, mime: 'audio/mpeg' };

    const res = await call('elevenlabs', `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': ctx.key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: `${MOOD_TAGS[m]} ${clean}`, model_id: MODEL, voice_settings: MOOD_SETTINGS[m] }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const audio = new Uint8Array(await res.arrayBuffer());
    if (!audio.length) return null;
    cache.set(cacheKey, audio);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    return { audio, mime: 'audio/mpeg' };
  },
};
