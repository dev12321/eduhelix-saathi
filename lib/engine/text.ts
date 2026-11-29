// Script-neutral text handling for speech transcripts in any of Saathi's
// languages: normalisation, tokens, phrases, graphemes and fuzzy matching.
// Nothing here knows a word of any language; word lists come from lib/locales.
import type { Script } from '@/lib/lang/registry';
import type { FuzzyLimits, FuzzyTable } from './policy';
import { toLatin, skeleton } from './translit';

// Nukta signs of the Brahmic scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Telugu, Kannada).
const NUKTA = /[़়਼઼଼఼಼]/g;
const ZW = /[​-‍⁠﻿]/g;
const ND = /\p{Nd}/u;

const digitCache = new Map<string, string>();
/** Any Unicode decimal digit (Devanagari, Tamil, Bengali, …) to ASCII. Digit runs are blocks of ten starting at zero. */
function asciiDigit(d: string): string {
  let v = digitCache.get(d);
  if (v === undefined) {
    const cp = d.codePointAt(0) as number;
    let start = cp;
    while (start > 0 && ND.test(String.fromCodePoint(start - 1))) start--;
    v = String((cp - start) % 10);
    digitCache.set(d, v);
  }
  return v;
}

/** Extra per-language folding pairs (from the locale), e.g. chandrabindu to anusvara. */
export type Fold = readonly (readonly [string, string])[];

/**
 * Lowercase, NFC, every script's digits as ASCII, nuktas folded, zero-width joiners
 * removed, punctuation dropped (a '.' survives only inside a number, '/' and '%'
 * become their own tokens), spaces collapsed.
 */
export function normalize(text: unknown, fold?: Fold): string {
  let s = String(text ?? '').normalize('NFD').replace(NUKTA, '').normalize('NFC').toLowerCase().replace(ZW, '');
  s = s.replace(/\p{Nd}/gu, asciiDigit);
  if (fold) for (const [from, to] of fold) if (from) s = s.split(from).join(to);
  s = s
    .replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1') // 1,000 and 1,00,000
    .replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1')
    .replace(/\//g, ' / ')
    .replace(/%/g, ' % ')
    .replace(/[^\p{L}\p{M}\p{N}/.%\s]/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokens(text: unknown, fold?: Fold): string[] {
  const n = normalize(text, fold);
  return n ? n.split(' ') : [];
}

/** Does the normalised text contain this phrase as whole word(s)? */
export function hasPhrase(norm: string, phrase: string, fold?: Fold): boolean {
  const p = normalize(phrase, fold);
  if (!p) return false;
  return (' ' + norm + ' ').includes(' ' + p + ' ');
}

/** Token positions where the phrase (already tokenised) starts. */
export function phraseAt(toks: string[], phrase: string[]): number[] {
  const out: number[] = [];
  if (!phrase.length) return out;
  for (let i = 0; i + phrase.length <= toks.length; i++) {
    let ok = true;
    for (let j = 0; j < phrase.length; j++) if (toks[i + j] !== phrase[j]) { ok = false; break; }
    if (ok) out.push(i);
  }
  return out;
}

let segmenter: Intl.Segmenter | null = null;
export function graphemes(s: string): string[] {
  segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
  return Array.from(segmenter.segment(s), (x) => x.segment);
}

/** Grapheme-aware, grapheme-safe truncation. */
export function truncate(s: string, max: number): string {
  const g = graphemes(s);
  return g.length <= max ? s : g.slice(0, max).join('');
}

function editDistance<T>(a: T[], b: T[]): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Edit distance in graphemes (a matra or virama is part of its letter, not a letter of its own). */
export function levenshtein(a: string, b: string): number {
  return a === b ? 0 : editDistance(graphemes(a), graphemes(b));
}

const SCRIPT_RE: [Script, RegExp][] = [
  ['Latn', /\p{Script=Latin}/u],
  ['Deva', /\p{Script=Devanagari}/u],
  ['Beng', /\p{Script=Bengali}/u],
  ['Taml', /\p{Script=Tamil}/u],
  ['Telu', /\p{Script=Telugu}/u],
  ['Knda', /\p{Script=Kannada}/u],
  ['Gujr', /\p{Script=Gujarati}/u],
];

/** Script of the first letter of a word; 'other' for digits and anything else. */
export function scriptOf(word: string): Script | 'other' {
  const ch = word.match(/\p{L}/u)?.[0];
  if (!ch) return 'other';
  for (const [s, re] of SCRIPT_RE) if (re.test(ch)) return s;
  return 'other';
}

const within = (d: number, len: number, lim: FuzzyLimits) => d > 0 && d <= lim.maxDist && d / len <= lim.ratio;

/**
 * Near-miss of a single-word keyword ("frection" ~ "fraction"), with limits per
 * script measured in graphemes. A Roman word and a native-script word are compared
 * after transliterating both to a rough Roman sound skeleton.
 */
export function fuzzyHit(tok: string, keyword: string, table: FuzzyTable, cross?: FuzzyLimits): boolean {
  if (!tok || !keyword || keyword.includes(' ') || tok === keyword) return false;
  const st = scriptOf(tok), sk = scriptOf(keyword);
  if (st === 'other' || sk === 'other') return false;
  if (st === sk) {
    const lim = table[sk] || table.other;
    const gt = graphemes(tok).length, gk = graphemes(keyword).length;
    if (gt < lim.min || gk < lim.min) return false;
    return within(levenshtein(tok, keyword), gk, lim);
  }
  if (!cross) return false;
  const a = skeleton(st === 'Latn' ? tok : toLatin(tok));
  const b = skeleton(sk === 'Latn' ? keyword : toLatin(keyword));
  if (a.length < cross.min || b.length < cross.min) return false;
  if (a === b) return true;
  return within(editDistance([...a], [...b]), b.length, cross);
}
