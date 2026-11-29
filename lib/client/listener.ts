// Listening to the child: the server speech plugin (record + voice activity
// detection + /api/stt), or the browser's Web Speech recogniser. A server
// failure switches to the browser for the rest of the session.
import { LANGUAGES } from '@/lib/lang/registry';
import type { Lang } from '@/lib/engine/types';
import * as api from './api';
import { chooseInputMode, type InputMode } from './input-mode';
import type { ByokSettings } from './keys';
import type { LevelMeter } from './meter';
import { createVad } from './vad';

const SPEECH_LANG = Object.fromEntries(Object.values(LANGUAGES).map((l) => [l.code, l.bcp47])) as Record<Lang, string>;
const SILENCE_MS = 1500;
const SHY_MS = 7000;
const MAX_RECORD_MS = 10000;

export interface Heard { text: string; confidence: number }
export interface ListenHooks {
  onInterim?: (text: string) => void;
  onShy?: () => void;
  onError?: (kind: 'no-permission' | 'network' | 'unsupported') => void;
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
  private stopFn: (() => void) | null = null;

  constructor(private meter: LevelMeter, private ctx: () => { settings: ByokSettings; lang: Lang }, private onRejected: api.Rejected, private onFallback: () => void) {}

  get mode(): InputMode {
    return chooseInputMode({
      hasWebSpeech: Boolean(recognitionCtor()),
      hasMediaRecorder: typeof window !== 'undefined' && 'MediaRecorder' in window,
      serverStt: this.serverOn,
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
    if (!stream) { h.onError?.('no-permission'); return null; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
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
        if (state === 'end' || now - started > MAX_RECORD_MS) finish(true);
        if (state === 'give-up') finish(false);
      }, 100);
    });

    this.meter.stop();
    if (!blob) return null;
    h.onInterim?.('…');
    const { settings, lang } = this.ctx();
    const heard = await api.stt(blob, lang, settings, this.onRejected);
    if (!heard) return 'failed';
    return heard.text ? heard : { text: '', confidence: 0 };
  }

  private async browser(h: ListenHooks): Promise<Heard | null> {
    const Ctor = recognitionCtor();
    if (!Ctor) { h.onError?.('unsupported'); return null; }
    // Open the mic for the level ring first and wait for it: two permission prompts at
    // once (meter + recogniser) collide on Android Chrome.
    await this.meter.start();
    return new Promise((resolve) => {
      const rec = new Ctor();
      rec.lang = SPEECH_LANG[this.ctx().lang] || 'hi-IN';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      let finalText = '';
      let latest = '';
      let confSum = 0, confN = 0, heardAnything = false, shyCount = 0;
      let silenceTimer = 0, shyTimer = 0;

      const armShy = () => {
        window.clearTimeout(shyTimer);
        shyTimer = window.setTimeout(() => {
          if (heardAnything) return;
          shyCount += 1;
          if (shyCount === 1) { h.onShy?.(); armShy(); } else rec.stop();
        }, SHY_MS);
      };
      this.stopFn = () => rec.stop();
      rec.onstart = () => armShy();
      rec.onresult = (e) => {
        heardAnything = true;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            finalText += r[0].transcript + ' ';
            if (r[0].confidence > 0) { confSum += r[0].confidence; confN += 1; }
          } else interim += r[0].transcript;
        }
        latest = (finalText + interim).trim();
        h.onInterim?.(latest);
        window.clearTimeout(silenceTimer);
        silenceTimer = window.setTimeout(() => rec.stop(), SILENCE_MS);
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') h.onError?.('no-permission');
        else if (e.error === 'network') h.onError?.('network');
      };
      rec.onend = () => {
        window.clearTimeout(silenceTimer);
        window.clearTimeout(shyTimer);
        this.stopFn = null;
        this.meter.stop();
        const text = finalText.trim() || latest;
        // Chrome often reports 0 confidence for good results: treat "unknown" as fairly sure.
        resolve(text ? { text, confidence: confN ? confSum / confN : 0.85 } : null);
      };
      try { rec.start(); } catch { this.stopFn = null; resolve(null); }
    });
  }
}
