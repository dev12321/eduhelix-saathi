// Saathi's voice: the server voice plugin (ElevenLabs) when it's on, else the
// browser's speechSynthesis. A server failure switches to the browser for the session.
import { LANGUAGES } from '@/lib/lang/registry';
import type { Lang, Mood } from '@/lib/engine/types';
import * as api from './api';
import type { ByokSettings } from './keys';

const SPEECH_LANG = Object.fromEntries(Object.values(LANGUAGES).map((l) => [l.code, l.bcp47])) as Record<Lang, string>;

export interface SpeakOpts { mood?: Mood; rate?: number; who?: 'saathi' | 'child'; pitch?: number }

export class Speaker {
  serverOn = false;
  failed = false;
  private audio: HTMLAudioElement | null = null;
  /** Bumped by every speak() and stop(); an older call that sees a newer value stops. */
  private gen = 0;

  constructor(private ctx: () => { settings: ByokSettings; lang: Lang }, private onRejected: api.Rejected, private onFallback: () => void) {}

  async speak(text: string, o: SpeakOpts = {}): Promise<void> {
    const my = ++this.gen;
    if (!text) return;
    if (o.who !== 'child' && this.serverOn && !this.failed) {
      const { settings, lang } = this.ctx();
      const blob = await api.tts(text, o.mood || 'warm', lang, settings, this.onRejected);
      if (my !== this.gen) return;
      if (blob) return this.play(blob, o.rate || 1);
      this.failed = true;
      this.onFallback();
    }
    return this.browser(text, o, my);
  }

  stop(): void {
    this.gen += 1;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    if (this.audio) { this.audio.pause(); this.audio.dispatchEvent(new Event('ended')); }
  }

  private play(blob: Blob, rate: number): Promise<void> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      this.audio = a;
      a.playbackRate = rate;
      const done = () => { URL.revokeObjectURL(url); this.audio = null; resolve(); };
      a.addEventListener('ended', done, { once: true });
      a.addEventListener('error', done, { once: true });
      a.play().catch(done);
    });
  }

  private pickVoice(who: 'saathi' | 'child'): SpeechSynthesisVoice | null {
    const voices = speechSynthesis.getVoices();
    const lang = this.ctx().lang;
    const by = (code: string) => voices.find((v) => v.lang.replace('_', '-').toLowerCase() === code.toLowerCase());
    const tries = who === 'child' ? ['en-IN', 'hi-IN'] : lang === 'hi' ? ['hi-IN', 'en-IN'] : [SPEECH_LANG[lang], 'hi-IN', 'en-IN'];
    for (const t of tries) { const v = by(t); if (v) return v; }
    return voices.find((v) => /-IN$/i.test(v.lang)) || null;
  }

  private browser(text: string, o: SpeakOpts, my: number): Promise<void> {
    return new Promise((resolve) => {
      if (typeof speechSynthesis === 'undefined') return resolve();
      speechSynthesis.cancel();
      // Chrome cuts long utterances off, so speak sentence by sentence.
      const parts = text.match(/[^.!?।]+[.!?।]?/g) || [text];
      const voice = this.pickVoice(o.who || 'saathi');
      let i = 0;
      const next = () => {
        if (i >= parts.length || my !== this.gen) return resolve();
        const u = new SpeechSynthesisUtterance(parts[i++].trim());
        if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'hi-IN';
        u.rate = (o.who === 'child' ? 1.05 : 0.95) * (o.rate || 1);
        u.pitch = o.pitch || 1;
        u.onend = next;
        u.onerror = next;
        speechSynthesis.speak(u);
      };
      next();
    });
  }
}
