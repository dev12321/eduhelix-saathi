// The conversation on screen: Saathi's replies split into short bubbles (one per
// sentence, the question set apart) and the child's own words, in time order.
// Pure functions; the tutor screen keeps the list in state.
import type { Lang } from '@/lib/engine/types';
import { spokenText } from './speaker';

export interface Entry {
  id: string;
  who: 'saathi' | 'child';
  text: string;
  lang: Lang;
  /** Saathi: the reply this bubble belongs to (the typewriter runs per reply). */
  group?: string;
  /** Saathi: where this bubble starts in the reply's spoken text (whitespace collapsed). */
  start?: number;
  /** Saathi: this bubble is the question the child should answer. */
  question?: boolean;
  /** Child: still speaking (updates as the recogniser hears more). */
  interim?: boolean;
  /** A learned topic: a star card with what the child can now explain. */
  recap?: { title: string | null; learned: string[] };
}

/** Bubbles kept on screen (older ones scroll away). */
export const THREAD_MAX = 12;
/** A sentence shorter than this joins the next one ("Haan!" alone is not a bubble). */
const MIN_SENTENCE = 12;

/** Sentences of a reply: ends at . ! ? । ॥ followed by a space (so "2.5" stays whole). */
export function splitReply(say: string): { text: string; question: boolean }[] {
  const clean = spokenText(say);
  const raw = clean.match(/.+?(?:[.!?।॥]+(?=\s|$)|$)/g)?.map((x) => x.trim()).filter(Boolean) || [clean];
  const out: string[] = [];
  let carry = '';
  for (const s of raw) {
    const joined = carry ? `${carry} ${s}` : s;
    if (joined.length < MIN_SENTENCE && s !== raw[raw.length - 1]) { carry = joined; continue; }
    out.push(joined);
    carry = '';
  }
  if (carry) out.push(carry);
  return out.map((text) => ({ text, question: /[?？]$/.test(text) }));
}

/** Saathi's reply as bubbles, each with its start in the spoken line. */
export function saathiEntries(say: string, lang: Lang, group: string): Entry[] {
  const full = spokenText(say);
  let from = 0;
  return splitReply(say).map((p, i) => {
    const at = Math.max(from, full.indexOf(p.text, from));
    from = at + p.text.length;
    return { id: `${group}-${i}`, who: 'saathi' as const, text: p.text, lang, group, start: at, question: p.question };
  });
}

/** Appends entries (dropping a live "still speaking" line) and keeps the recent ones. */
export function addEntries(thread: Entry[], entries: Entry[]): Entry[] {
  return [...thread.filter((e) => !e.interim), ...entries].slice(-THREAD_MAX);
}

/** The child's words while they are still speaking (one live line at the end). */
export function setInterim(thread: Entry[], text: string, lang: Lang): Entry[] {
  return [...thread.filter((e) => !e.interim), { id: 'interim', who: 'child' as const, text, lang, interim: true }].slice(-THREAD_MAX);
}

export type WordState = 'done' | 'now' | 'next';

/** Each word of a bubble and whether it has been spoken (spoken = characters of the reply said so far). */
export function wordStates(text: string, start: number, spoken: number | null): { word: string; state: WordState }[] {
  const words = text.split(' ');
  if (spoken === null || spoken >= start + text.length) return words.map((word) => ({ word, state: 'done' }));
  let at = start;
  return words.map((word) => {
    const a = at, b = at + word.length;
    at = b + 1;
    const state: WordState = spoken > b ? 'done' : spoken > a ? 'now' : 'next';
    return { word, state };
  });
}
