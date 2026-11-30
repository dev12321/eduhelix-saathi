// Saathi's voice through ElevenLabs. Always model eleven_v4 (the owner's rule: no
// other ElevenLabs model, ever; without it the browser voice is used), with an
// audio tag and voice settings chosen from the line's mood (lower stability =
// more expressive), and the lesson language's code from the language registry.
import fs from 'node:fs';
import path from 'node:path';
import type { Lang, Mood } from '@/lib/engine/types';
import { LANGUAGES, LANG_CODES } from '@/lib/lang/registry';
import { call } from '../http';
import { KEY_ENV, SPEECH_TIMEOUT_MS, TTS_MODEL, envValue } from '../config';
import { fingerprint } from '../rejected';
import { ProviderError, type Ctx, type TTSPlugin } from '../types';

/** A premade ElevenLabs voice every account can use, for BYOK keys without a voice id. */
export const PREMADE_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';
/** Longest text sent in one request; longer lines are split on sentence boundaries. */
export const TTS_CHUNK_CHARS = 800;
const DEFAULT_FORMAT = 'mp3_44100_64';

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
const cache = new Map<string, Speech>();
export const clearTtsCache = () => cache.clear();

// ---------- voices.json: { "saathi": { "voice_id": default, "voices": { "<lang>": id } } } ----------

export interface Voices { default?: string; byLang: Partial<Record<Lang, string>> }
const voicesMemo = new Map<string, Voices>();
export const clearVoicesCache = () => voicesMemo.clear();
const VOICE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Saathi's voice ids, read once per file. A missing or broken file means "no server voice". */
export function loadVoices(file: string): Voices {
  const memo = voicesMemo.get(file);
  if (memo) return memo;
  let v: Voices = { byLang: {} };
  try {
    const s = (JSON.parse(fs.readFileSync(file, 'utf8')) as { saathi?: { voice_id?: unknown; voices?: Record<string, unknown> } }).saathi;
    const ok = (x: unknown): x is string => typeof x === 'string' && VOICE_ID.test(x);
    v = { default: ok(s?.voice_id) ? s.voice_id : undefined, byLang: {} };
    for (const c of LANG_CODES) { const id = s?.voices?.[c]; if (ok(id)) v.byLang[c] = id; }
  } catch { /* no file: premade voice */ }
  voicesMemo.set(file, v);
  return v;
}

// ---------- chunking ----------

/** Split text into pieces of at most `max` chars, at sentence ends (. ! ? । ॥), else at spaces. Nothing is dropped. */
export function splitForSpeech(text: string, max = TTS_CHUNK_CHARS): string[] {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean ? [clean] : [];
  // A sentence ends at . ! ? । ॥ followed by a space (so "2.5" stays whole).
  const sentences = clean.match(/.+?(?:[.!?।॥]+(?=\s|$)|$)/g)?.map((s) => s.trim()).filter(Boolean) || [clean];
  const out: string[] = [];
  let cur = '';
  const push = (piece: string) => {
    if (!cur) cur = piece;
    else if (cur.length + 1 + piece.length <= max) cur += ' ' + piece;
    else { out.push(cur); cur = piece; }
  };
  for (const s of sentences) {
    if (s.length <= max) { push(s); continue; }
    // One sentence longer than the limit: split it at word boundaries.
    for (const w of s.split(' ')) {
      if (w.length > max) { for (let i = 0; i < w.length; i += max) push(w.slice(i, i + max)); } else push(w);
    }
  }
  if (cur) out.push(cur);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

type Opts = { voicesFile?: string; /** Also return when each character is spoken (for the typewriter). */ timing?: boolean };
export interface Speech { audio: Uint8Array; mime: string; /** Start time (seconds) of each character of the spoken text (whitespace collapsed). */ times?: number[] }
interface Alignment { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }

/**
 * Per-character start times for `chunk`, from ElevenLabs' alignment of `${tag} ${chunk}`.
 * The mood tag is not shown, so its characters are skipped. Falls back to even spacing
 * when the alignment does not line up with the text.
 */
export function chunkTimes(chunk: string, tagged: string, a: Alignment | undefined, duration: number): number[] {
  const starts = a?.character_start_times_seconds || [];
  const chars = a?.characters || [];
  const skip = tagged.length - chunk.length;
  if (chars.length === tagged.length && starts.length === chars.length) return starts.slice(skip).map((t) => Math.max(0, t));
  const n = chunk.length || 1;
  return Array.from({ length: chunk.length }, (_, i) => (i / n) * duration);
}

const b64 = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'base64'));

export const elevenlabsTts: TTSPlugin & { synthesize(text: string, mood: Mood, lang: Lang, ctx: Ctx, opts?: Opts): Promise<Speech | null> } = {
  id: 'elevenlabs',
  label: 'ElevenLabs',
  kind: 'tts',
  envKey: KEY_ENV.elevenlabs,
  defaultModel: TTS_MODEL,
  supports: (lang) => Boolean(LANGUAGES[lang]?.tts.elevenlabs),
  async synthesize(text, mood, lang, ctx, opts: Opts = {}) {
    const code = LANGUAGES[lang]?.tts.elevenlabs;
    if (!code) throw new ProviderError('elevenlabs', 'bad-request', null, `no language code for ${lang}`);
    // The server's own Saathi voice belongs to the server's ElevenLabs account; a
    // user's own key can't use it, so BYOK without a voice id gets a premade voice.
    const serverVoice = () => {
      const v = loadVoices(opts.voicesFile || path.join(process.cwd(), 'voices.json'));
      return envValue(process.env, 'ELEVENLABS_VOICE_ID') || v.byLang[lang] || v.default;
    };
    const voice = ctx.voiceId || (ctx.keySource === 'byok' ? undefined : serverVoice()) || PREMADE_VOICE_ID;
    const m: Mood = mood in MOOD_TAGS ? mood : 'warm';
    const fmt = envValue(process.env, 'ELEVENLABS_OUTPUT_FORMAT');
    const format = fmt && /^mp3_\d{4,5}_\d{2,3}$/.test(fmt) ? fmt : DEFAULT_FORMAT;
    const chunks = splitForSpeech(text);
    if (!chunks.length) return null;

    // Scoped to the caller's key: cached audio is only ever served to a key that produced it.
    const cacheKey = [fingerprint('elevenlabs', ctx.key), voice, TTS_MODEL, code, format, m, opts.timing ? 't' : 'a', chunks.join(' ')].join('|');
    const hit = cache.get(cacheKey);
    if (hit) return hit;

    const parts: Uint8Array[] = [];
    const times: number[] = [];
    let offset = 0; // seconds of audio before this chunk
    for (const [i, chunk] of chunks.entries()) {
      const tagged = `${MOOD_TAGS[m]} ${chunk}`;
      const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}${opts.timing ? '/with-timestamps' : ''}?output_format=${format}`;
      const res = await call('elevenlabs', url, {
        method: 'POST',
        headers: { 'xi-api-key': ctx.key, 'content-type': 'application/json', accept: opts.timing ? 'application/json' : 'audio/mpeg' },
        body: JSON.stringify({ text: tagged, model_id: TTS_MODEL, language_code: code, voice_settings: MOOD_SETTINGS[m] }),
      }, ctx, SPEECH_TIMEOUT_MS);
      let audio: Uint8Array;
      if (opts.timing) {
        const j = (await res.json()) as { audio_base64?: string; alignment?: Alignment };
        audio = b64(j.audio_base64 || '');
        const ends = j.alignment?.character_end_times_seconds || [];
        const duration = ends.length ? ends[ends.length - 1] : 0;
        if (i > 0) times.push(offset); // the space joining two chunks
        times.push(...chunkTimes(chunk, tagged, j.alignment, duration).map((t) => t + offset));
        offset += duration;
      } else {
        audio = new Uint8Array(await res.arrayBuffer());
      }
      if (!audio.length) throw new ProviderError('elevenlabs', 'server', res.status, 'empty audio');
      parts.push(audio);
    }
    const speech: Speech = { audio: concat(parts), mime: 'audio/mpeg', ...(opts.timing ? { times } : {}) };
    cache.set(cacheKey, speech);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    return speech;
  },
};
