// Browser calls to Saathi's API. Every call carries the user's own keys (BYOK) as headers.
import type { Lang, Mood, TurnInput, TurnOutput } from '@/lib/engine/types';
import type { CapabilityInfo } from '@/lib/plugins/registry';
import type { Kind } from '@/lib/plugins/types';
import { toHeaders, type ByokSettings } from './keys';

export type TurnResponse = TurnOutput & { sessionId: string; providers?: { llm?: { id: string | null; state: string | null } } };
export interface Status {
  capabilities: Record<Kind, CapabilityInfo>;
  topics: { id: string; title: string; titleHi?: string; emoji?: string; subject?: string }[];
  languages: Lang[];
}
export type Rejected = (kind: Kind) => void;

export async function turn(body: TurnInput & { sessionId?: string | null; lang: Lang; demo?: boolean }, s: ByokSettings): Promise<TurnResponse> {
  const res = await fetch('/api/turn', { method: 'POST', headers: { 'content-type': 'application/json', ...toHeaders(s) }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('turn failed: ' + res.status);
  return res.json();
}

export async function status(s: ByokSettings): Promise<Status | null> {
  try {
    const res = await fetch('/api/status', { headers: toHeaders(s), cache: 'no-store' });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** Server voice. Null means "use the browser voice" (no key, rejected key or failure). */
export async function tts(text: string, mood: Mood, lang: Lang, s: ByokSettings, onRejected?: Rejected): Promise<Blob | null> {
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...toHeaders(s) }, body: JSON.stringify({ text, mood, lang }) });
    if (res.status === 401) onRejected?.('tts');
    return res.ok ? res.blob() : null;
  } catch {
    return null;
  }
}

/**
 * Server speech-to-text. Null means it failed: switch to the browser recogniser.
 * `confidence: null` means the provider gave none (unknown): send the turn without one.
 */
export async function stt(audio: Blob, lang: Lang, s: ByokSettings, onRejected?: Rejected): Promise<{ text: string; confidence: number | null } | null> {
  const fd = new FormData();
  fd.append('audio', audio, 'speech.' + (audio.type.includes('mp4') ? 'm4a' : 'webm'));
  fd.append('lang', lang);
  try {
    const res = await fetch('/api/stt', { method: 'POST', headers: toHeaders(s), body: fd });
    if (res.status === 401) onRejected?.('stt');
    // The provider couldn't make sense of this one clip (a cough, a very short sound):
    // treat it as a failed hear so Saathi asks again, instead of giving up on the provider.
    if (res.status === 502) return { text: '', confidence: 0 };
    if (!res.ok) return null;
    const j = (await res.json()) as { text?: unknown; confidence?: unknown };
    const confidence = typeof j.confidence === 'number' && Number.isFinite(j.confidence) ? j.confidence : null;
    return { text: typeof j.text === 'string' ? j.text : '', confidence };
  } catch {
    return null;
  }
}
