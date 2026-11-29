// Bring-your-own-key: keys and provider choices arrive as request headers and
// are used for that request only. Nothing here stores or logs them.
import { isPlaceholder } from './config';
import { PROVIDER_IDS, type Kind, type ProviderId } from './types';

export const KEY_HEADER = 'x-saathi-key-';
export const PROVIDER_HEADER = 'x-saathi-provider-';
export const VOICE_HEADER = 'x-saathi-voice';
const KINDS: Kind[] = ['llm', 'stt', 'tts'];
const MAX_LEN = 512;

export interface RequestKeys {
  keys: Partial<Record<ProviderId, string>>;
  choice: Partial<Record<Kind, string>>;
  voiceId?: string;
}

/** A header value, or '' when blank, a placeholder, or too long to be a real key (never truncated). */
const clean = (v: string | null) => {
  const t = (v || '').trim();
  return t && t.length <= MAX_LEN && !isPlaceholder(t) ? t : '';
};

export function readRequestKeys(headers: Headers): RequestKeys {
  const out: RequestKeys = { keys: {}, choice: {} };
  for (const id of PROVIDER_IDS) {
    const v = clean(headers.get(KEY_HEADER + id));
    if (v) out.keys[id] = v;
  }
  for (const k of KINDS) {
    const v = clean(headers.get(PROVIDER_HEADER + k));
    if (v) out.choice[k] = v;
  }
  const voice = clean(headers.get(VOICE_HEADER));
  if (voice && /^[A-Za-z0-9_-]{1,64}$/.test(voice)) out.voiceId = voice;
  return out;
}

/** Replace every occurrence of each secret with "[key]", for safe logging. */
export function redact(text: string, secrets: (string | undefined)[]): string {
  let out = String(text);
  for (const s of secrets) if (s) out = out.split(s).join('[key]');
  return out;
}
