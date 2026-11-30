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
/** Saathi's voice for one line: the audio, and (when the provider gives it) when each character is spoken. */
export interface SpokenLine { blob: Blob; text: string; times: number[] | null }

export async function tts(text: string, mood: Mood, lang: Lang, s: ByokSettings, onRejected?: Rejected): Promise<SpokenLine | null | Busy> {
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...toHeaders(s) }, body: JSON.stringify({ text, mood, lang, timing: true }) });
    if (res.status === 429) return 'busy';
    if (res.status === 401) onRejected?.('tts');
    if (!res.ok) return null;
    const j = (await res.json()) as { audio?: string; mime?: string; text?: string; times?: unknown };
    if (!j.audio) return null;
    const bin = atob(j.audio);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const times = Array.isArray(j.times) && j.times.every((x) => typeof x === 'number') ? (j.times as number[]) : null;
    return { blob: new Blob([bytes], { type: j.mime || 'audio/mpeg' }), text: j.text || text, times };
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

/**
 * An AI-drawn simulation. The server answers 200 with the HTML, or 202 while it is
 * still being drawn (it can take a minute or two); then poll until ready.
 * Null when there is no AI key, it failed, or it took too long.
 */
export async function visual(
  req: { idea: string; title?: string | null; explain?: string; lang: Lang; simId?: number },
  s: ByokSettings,
  o: { pollMs?: number; maxMs?: number; signal?: AbortSignal } = {},
): Promise<string | null> {
  const pollMs = o.pollMs ?? 3000;
  const until = Date.now() + (o.maxMs ?? 420_000); // a cut-off first try plus one smaller retry
  const read = async (res: Response): Promise<{ html?: string; id?: string } | null> => {
    if (res.status === 200) return { html: ((await res.json()) as { html?: string }).html };
    if (res.status === 202) return { id: ((await res.json()) as { id?: string }).id };
    return null;
  };
  try {
    let r = await read(await fetch('/api/visual', {
      method: 'POST', signal: o.signal,
      headers: { 'content-type': 'application/json', ...toHeaders(s) },
      body: JSON.stringify({ idea: req.idea, title: req.title ?? '', explain: req.explain ?? '', lang: req.lang, ...(req.simId ? { simId: req.simId } : {}) }),
    }));
    while (r && !r.html && r.id && Date.now() < until) {
      await new Promise((ok) => setTimeout(ok, pollMs));
      if (o.signal?.aborted) return null;
      r = await read(await fetch(`/api/visual?id=${encodeURIComponent(r.id)}`, { signal: o.signal, cache: 'no-store' }));
    }
    return r?.html ?? null;
  } catch {
    return null;
  }
}
