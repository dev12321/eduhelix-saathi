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

/** Seconds the server asked us to wait (Retry-After header or JSON body), capped. */
async function retryAfter(res: Response, cap = 5): Promise<number> {
  let secs = Number(res.headers.get('retry-after'));
  if (!Number.isFinite(secs) || secs <= 0) {
    try { secs = Number(((await res.clone().json()) as { retryAfter?: unknown }).retryAfter); } catch { secs = 1; }
  }
  return Math.min(cap, Number.isFinite(secs) && secs > 0 ? secs : 1);
}

export async function turn(body: TurnInput & { sessionId?: string | null; lang: Lang; demo?: boolean }, s: ByokSettings): Promise<TurnResponse> {
  const send = () => fetch('/api/turn', { method: 'POST', headers: { 'content-type': 'application/json', ...toHeaders(s) }, body: JSON.stringify(body) });
  let res = await send();
  if (res.status === 429) {
    // A busy classroom network: wait as asked, then try once more.
    const wait = await retryAfter(res);
    await new Promise((r) => setTimeout(r, wait * 1000));
    res = await send();
  }
  if (!res.ok) throw new Error('turn failed: ' + res.status);
  return res.json();
}

/** "busy": the server is rate-limiting right now. Use the browser for this one call only. */
export type Busy = 'busy';

export async function status(s: ByokSettings): Promise<Status | null> {
  try {
    const res = await fetch('/api/status', { headers: toHeaders(s), cache: 'no-store' });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** Server voice. Null means "use the browser voice" (no key, rejected key or failure); "busy" means just this once. */
export async function tts(text: string, mood: Mood, lang: Lang, s: ByokSettings, onRejected?: Rejected): Promise<Blob | null | Busy> {
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...toHeaders(s) }, body: JSON.stringify({ text, mood, lang }) });
    if (res.status === 429) return 'busy';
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
export async function stt(audio: Blob, lang: Lang, s: ByokSettings, onRejected?: Rejected): Promise<{ text: string; confidence: number | null } | null | Busy> {
  const fd = new FormData();
  fd.append('audio', audio, 'speech.' + (audio.type.includes('mp4') ? 'm4a' : 'webm'));
  fd.append('lang', lang);
  try {
    const res = await fetch('/api/stt', { method: 'POST', headers: toHeaders(s), body: fd });
    if (res.status === 429) return 'busy';
    if (res.status === 401) onRejected?.('stt');
    if (res.status === 502) {
      // Only "the provider couldn't use this clip" (a cough, a too-short sound) is a failed hear:
      // Saathi asks again. Quota, outages and timeouts mean the provider is down: use the browser.
      const reason = await res.json().then((j: { reason?: unknown }) => j.reason, () => null);
      return reason === 'bad-request' ? { text: '', confidence: 0 } : null;
    }
    if (!res.ok) return null;
    const j = (await res.json()) as { text?: unknown; confidence?: unknown };
    const confidence = typeof j.confidence === 'number' && Number.isFinite(j.confidence) ? j.confidence : null;
    return { text: typeof j.text === 'string' ? j.text : '', confidence };
  } catch {
    return null;
  }
}
