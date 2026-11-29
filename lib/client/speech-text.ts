// Pure helpers for the browser voice (speechSynthesis): cutting a line into
// utterances, choosing an installed voice for the line's language, and a
// per-utterance timeout because onend/onerror sometimes never fire on Android.
import { LANGUAGES, type LangCode } from '@/lib/lang/registry';

const MAX_PART = 200; // Chrome drops or cuts very long utterances

/** Sentences, split only where punctuation is followed by a space or the end (so 0.5 stays whole). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?।॥])\s+/)) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length <= MAX_PART) { out.push(s); continue; }
    // Long sentence: pack comma-separated pieces into parts of at most MAX_PART.
    let cur = '';
    for (const piece of s.split(/(?<=[,;:])\s+/)) {
      if (cur && cur.length + 1 + piece.length > MAX_PART) { out.push(cur); cur = piece; } else cur = cur ? `${cur} ${piece}` : piece;
    }
    if (cur) out.push(cur);
  }
  return out;
}

export interface VoiceLike { lang: string; name: string; localService?: boolean; default?: boolean }

const norm = (tag: string) => tag.replace(/_/g, '-').toLowerCase();
const primary = (tag: string) => norm(tag).split('-')[0];

/**
 * The voice for a line in `lang`. Tries the registry's BCP-47 tag, then the same
 * language in any region; Roman-script languages may fall back to a Hindi or
 * Indian English voice, Devanagari ones to a Hindi voice. Another script is never
 * handed to a voice that can't read it: then null, and the caller sets u.lang.
 * The child in a demo gets a different voice of the same language when one exists.
 */
export function chooseVoice<V extends VoiceLike>(voices: readonly V[], lang: LangCode, who: 'saathi' | 'child' = 'saathi'): V | null {
  const spec = LANGUAGES[lang];
  if (!spec || !voices.length) return null;
  const want = norm(spec.bcp47);
  const tiers: ((v: V) => boolean)[] = [
    (v) => norm(v.lang) === want,
    (v) => primary(v.lang) === primary(want),
  ];
  if (spec.script === 'Latn') {
    tiers.push((v) => norm(v.lang) === 'hi-in', (v) => norm(v.lang) === 'en-in', (v) => primary(v.lang) === 'en');
  } else if (spec.script === 'Deva') {
    tiers.push((v) => norm(v.lang) === 'hi-in', (v) => primary(v.lang) === 'hi');
  }
  for (const match of tiers) {
    const found = voices.filter(match);
    if (!found.length) continue;
    // Prefer on-device voices: they start faster and work offline.
    found.sort((a, b) => Number(Boolean(b.localService)) - Number(Boolean(a.localService)));
    if (who === 'child' && found.length > 1) return found[1];
    return found[0];
  }
  return null;
}

/** How long one utterance may take before we stop waiting for onend. */
export function utteranceTimeoutMs(text: string, rate = 1): number {
  const perChar = 110; // slow, child-paced speech, generous for long-word scripts
  return Math.round(Math.max(4000, 2500 + (text.length * perChar) / Math.max(0.3, rate)));
}
