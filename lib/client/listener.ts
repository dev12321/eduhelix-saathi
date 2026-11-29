// Listening to the child: the server speech plugin (record + voice activity
// detection + /api/stt), or the browser's Web Speech recogniser. A server
// failure switches to the browser for the rest of the session.
import { LANGUAGES } from '@/lib/lang/registry';
import type { Lang } from '@/lib/engine/types';
import * as api from './api';
import { chooseInputMode, type InputMode } from './input-mode';
import type { ByokSettings } from './keys';
import type { LevelMeter } from './meter';
import { collectTranscript, isAndroid, recognitionErrorKind, type ListenErrorKind } from './recognition';
import { createVad } from './vad';

const SILENCE_MS = 1500;
const SHY_MS = 7000;
const BUSY_MS = 20_000;
const MAX_RECORD_MS = 15000; // a long doubt, said slowly, fits

/** `confidence: null` means unknown (the provider gave none): send the turn without one. */
export interface Heard { text: string; confidence: number | null }
export type { ListenErrorKind } from './recognition';
export interface ListenHooks {
  onInterim?: (text: string) => void;
  onShy?: () => void;
  onError?: (kind: ListenErrorKind) => void;
}

type Rec = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }> }) => void) | null;
};
type RecCtor = new () => Rec;

const recognitionCtor = (): RecCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

export class Listener {
  serverOn = false;
  failed = false;
  /** Until this time the server is rate-limiting: listen in the browser meanwhile. */
  busyUntil = 0;
  private stopFn: (() => void) | null = null;

  constructor(private meter: LevelMeter, private ctx: () => { settings: ByokSettings; lang: Lang }, private onRejected: api.Rejected, private onFallback: () => void) {}

  get mode(): InputMode {
    return chooseInputMode({
      hasWebSpeech: Boolean(recognitionCtor()),
      hasMediaRecorder: typeof window !== 'undefined' && 'MediaRecorder' in window,
      serverStt: this.serverOn && Date.now() >= this.busyUntil,
      sttFailed: this.failed,
    });
  }

  get active(): boolean { return this.stopFn !== null; }

  stop(): void { this.stopFn?.(); }

  async listen(h: ListenHooks = {}): Promise<Heard | null> {
    const mode = this.mode;
    if (mode === 'type') { h.onError?.('unsupported'); return null; }
    if (mode === 'server') {
      const r = await this.server(h);
      if (r !== 'failed') return r;
      this.failed = true;
      this.onFallback();
      if (!recognitionCtor()) { h.onError?.('unsupported'); return null; }
    }
    return this.browser(h);
  }

  private async server(h: ListenHooks): Promise<Heard | null | 'failed'> {
    const stream = await this.meter.start();
    if (!stream) { h.onError?.(this.meter.lastError === 'no-mic' ? 'no-mic' : 'no-permission'); return null; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    // The threshold is calibrated to this room's noise in the first moments.
    const vad = createVad({ silenceMs: SILENCE_MS, shyMs: SHY_MS });
    const started = performance.now();
    let spoke = false;

    const blob = await new Promise<Blob | null>((resolve) => {
      let timer = 0;
      const finish = (keep: boolean) => {
        window.clearInterval(timer);
        this.stopFn = null;
        rec.onstop = () => resolve(keep && chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null);
        if (rec.state !== 'inactive') rec.stop(); else rec.onstop(new Event('stop'));
      };
      this.stopFn = () => finish(spoke);
      rec.start(250);
      h.onInterim?.('');
      timer = window.setInterval(() => {
        const now = performance.now();
        const state = vad.push(this.meter.rms(), now);
        if (state === 'speaking') spoke = true;
        if (state === 'shy') h.onShy?.();
        if (state === 'end' || now - started > MAX_RECORD_MS) finish(spoke);
        if (state === 'give-up') finish(false);
      }, 100);
    });

    this.meter.stop();
    if (!blob) return null;
    h.onInterim?.('…');
    const { settings, lang } = this.ctx();
    const heard = await api.stt(blob, lang, settings, this.onRejected);
    if (heard === 'busy') {
      // Rate-limited right now: ask the child again, and listen in the browser for a short while.
      this.busyUntil = Date.now() + BUSY_MS;
      return { text: '', confidence: 0 };
    }
    if (!heard) return 'failed';
    return heard.text ? heard : { text: '', confidence: 0 };
  }

  private async browser(h: ListenHooks): Promise<Heard | null> {
    const Ctor = recognitionCtor();
    if (!Ctor) { h.onError?.('unsupported'); return null; }
    const android = isAndroid();
    // Desktop: open the mic for the level ring first and wait for it (two permission
    // prompts at once collide). Android: no meter at all while the recogniser runs —
    // holding a second capture stream there causes audio-capture errors and a flat meter.
    if (!android) await this.meter.start();
    const tag = LANGUAGES[this.ctx().lang]?.bcp47 || 'hi-IN';

    return new Promise((resolve) => {
      let best: { text: string; confidence: number | null } = { text: '', confidence: null };
      let heardAnything = false, shyCount = 0, restarts = 0, stopped = false;
      let errorKind: ListenErrorKind | null = null;
      let silenceTimer = 0, shyTimer = 0;
      let rec: Rec | null = null;

      const armShy = () => {
        window.clearTimeout(shyTimer);
        shyTimer = window.setTimeout(() => {
          if (heardAnything) return;
          shyCount += 1;
          if (shyCount === 1) { h.onShy?.(); armShy(); } else rec?.stop();
        }, SHY_MS);
      };

      const end = () => {
        window.clearTimeout(silenceTimer);
        window.clearTimeout(shyTimer);
        this.stopFn = null;
        if (!android) this.meter.stop();
        if (!best.text && errorKind && !stopped) h.onError?.(errorKind);
        // Chrome often reports 0 confidence for good results: unknown, treat as fairly sure.
        resolve(best.text ? { text: best.text, confidence: best.confidence ?? 0.85 } : null);
      };

      const begin = () => {
        const r = new Ctor();
        rec = r;
        r.lang = tag;
        r.interimResults = true;
        // Android Chrome's continuous mode repeats finals (duplicated words): one phrase per session there.
        r.continuous = !android;
        r.maxAlternatives = 1;
        r.onstart = () => { if (!restarts) armShy(); };
        r.onresult = (e) => {
          heardAnything = true;
          const cur = collectTranscript(e.results, android);
          if (cur.text) best = { text: cur.text, confidence: cur.confidence };
          h.onInterim?.(best.text);
          window.clearTimeout(silenceTimer);
          if (!android) silenceTimer = window.setTimeout(() => r.stop(), SILENCE_MS);
        };
        r.onerror = (e) => { errorKind = recognitionErrorKind(e.error); };
        r.onend = () => {
          // Android ends a one-phrase session after a few quiet seconds with "no-speech":
          // give a shy child one more go before saying so.
          if (!stopped && !best.text && errorKind === 'no-speech' && restarts < 1) {
            restarts += 1;
            errorKind = null;
            if (shyCount === 0) { shyCount = 1; h.onShy?.(); }
            try { begin(); return; } catch { /* fall through to end */ }
          }
          end();
        };
        r.start();
      };

      this.stopFn = () => { stopped = true; try { rec?.stop(); } catch { end(); } };
      try { begin(); } catch {
        errorKind = 'unsupported';
        end();
      }
    });
  }
}
