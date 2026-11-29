// Saathi's voice: the server voice plugin (ElevenLabs) when it's on, else the
// browser's speechSynthesis. A server failure switches to the browser for the session.
// The voice follows the language of the line (TurnOutput.lang), not the UI setting.
import { LANGUAGES, type LangCode } from '@/lib/lang/registry';
import type { Lang, Mood } from '@/lib/engine/types';
import * as api from './api';
import type { ByokSettings } from './keys';
import { chooseVoice, splitSentences, utteranceTimeoutMs } from './speech-text';

export interface SpeakOpts { mood?: Mood; rate?: number; who?: 'saathi' | 'child'; pitch?: number; /** Language of the text (defaults to the UI language). */ lang?: Lang }

/** Voices load late on Chrome (getVoices() is empty at first): wait for voiceschanged, briefly. */
function loadVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speechSynthesis.removeEventListener?.('voiceschanged', finish);
      resolve(speechSynthesis.getVoices());
    };
    speechSynthesis.addEventListener?.('voiceschanged', finish);
    setTimeout(finish, timeoutMs);
  });
}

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
    const lang = o.lang || this.ctx().lang;
    if (o.who !== 'child' && this.serverOn && !this.failed) {
      const { settings } = this.ctx();
      const blob = await api.tts(text, o.mood || 'warm', lang, settings, this.onRejected);
      if (my !== this.gen) return;
      if (blob instanceof Blob) return this.play(blob, o.rate || 1);
      if (blob !== 'busy') { // busy = rate-limited right now: browser voice for this line only
        this.failed = true;
        this.onFallback();
      }
    }
    return this.browser(text, { ...o, lang }, my);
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
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => { clearTimeout(timer); URL.revokeObjectURL(url); if (this.audio === a) this.audio = null; resolve(); };
      a.addEventListener('ended', done, { once: true });
      a.addEventListener('error', done, { once: true });
      // If metadata never arrives or 'ended' never fires, don't hang the loop.
      a.addEventListener('loadedmetadata', () => {
        clearTimeout(timer);
        if (Number.isFinite(a.duration)) timer = setTimeout(done, (a.duration / rate) * 1000 + 3000);
      }, { once: true });
      timer = setTimeout(done, 60000);
      a.play().catch(done);
    });
  }

  private async browser(text: string, o: SpeakOpts & { lang: LangCode }, my: number): Promise<void> {
    if (typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    const voices = await loadVoices();
    if (my !== this.gen) return;
    const voice = chooseVoice(voices, o.lang, o.who || 'saathi');
    const tag = LANGUAGES[o.lang]?.bcp47 || 'hi-IN';
    const rate = (o.who === 'child' ? 1.05 : 0.95) * (o.rate || 1);
    // Chrome cuts long utterances off, so speak sentence by sentence.
    for (const part of splitSentences(text)) {
      if (my !== this.gen) return;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        if (voice) u.voice = voice;
        // No matching voice: still say which language this is, so the browser picks its own.
        u.lang = voice ? voice.lang.replace(/_/g, '-') : tag;
        u.rate = rate;
        u.pitch = o.pitch || 1;
        let settled = false;
        // onend/onerror sometimes never fire on Android: move on after a while.
        const timer = setTimeout(() => { if (!settled) { settled = true; speechSynthesis.cancel(); resolve(); } }, utteranceTimeoutMs(part, rate));
        const done = () => { if (settled) return; settled = true; clearTimeout(timer); resolve(); };
        u.onend = done;
        u.onerror = done;
        speechSynthesis.speak(u);
      });
    }
  }
}
