// Saathi's voice: the server voice plugin (ElevenLabs) when it's on, else the
// browser's speechSynthesis. A server failure switches to the browser for the session.
// The voice follows the language of the line (TurnOutput.lang), not the UI setting.
import { LANGUAGES, type LangCode } from '@/lib/lang/registry';
import type { Lang, Mood } from '@/lib/engine/types';
import * as api from './api';
import type { ByokSettings } from './keys';
import { chooseVoice, splitSentences, utteranceTimeoutMs } from './speech-text';
import { charsAt, evenTimes } from './typewriter';

export interface SpeakOpts {
  mood?: Mood; rate?: number; who?: 'saathi' | 'child'; pitch?: number; /** Language of the text (defaults to the UI language). */ lang?: Lang;
  /** Called as the line is spoken with how many characters of it (whitespace collapsed) have been said. */
  onProgress?: (spoken: number) => void;
}

/** Animation frames, with a timer where there are none (tests, background tabs). */
const nextFrame = (f: () => void): number => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(f, 50) as unknown as number));
const cancelFrame = (id: number) => { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); else clearTimeout(id); };

/** The text as the voice sees it: whitespace collapsed (the typewriter counts in this). */
export const spokenText = (text: string) => text.replace(/\s+/g, ' ').trim();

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
      const line = await api.tts(text, o.mood || 'warm', lang, settings, this.onRejected);
      if (my !== this.gen) return;
      if (line && line !== 'busy') return this.play(line.blob, o.rate || 1, line.times, spokenText(text).length, o.onProgress);
      if (line !== 'busy') { // busy = rate-limited right now: browser voice for this line only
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

  private play(blob: Blob, rate: number, times: number[] | null, length: number, onProgress?: (n: number) => void): Promise<void> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      this.audio = a;
      a.playbackRate = rate;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let frame = 0;
      // The typewriter follows the audio clock (media time, so "slower" stays in step).
      const tick = () => {
        if (!onProgress) return;
        const t = times && times.length === length ? times : evenTimes(length, a.duration);
        onProgress(charsAt(t, a.currentTime + 0.05));
        frame = nextFrame(tick);
      };
      const done = () => { clearTimeout(timer); cancelFrame(frame); onProgress?.(length); URL.revokeObjectURL(url); if (this.audio === a) this.audio = null; resolve(); };
      a.addEventListener('ended', done, { once: true });
      a.addEventListener('error', done, { once: true });
      a.addEventListener('playing', () => { cancelFrame(frame); tick(); }, { once: true });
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
    const full = spokenText(text);
    let from = 0; // where this sentence starts in the full line
    for (const part of splitSentences(text)) {
      if (my !== this.gen) return;
      const at = Math.max(from, full.indexOf(spokenText(part), from));
      o.onProgress?.(at + 1);
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        // Word boundaries move the typewriter where the browser reports them.
        u.onboundary = (e) => { if (my === this.gen) o.onProgress?.(at + e.charIndex + 1); };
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
      from = at + spokenText(part).length;
      o.onProgress?.(from);
    }
    o.onProgress?.(full.length);
  }
}
