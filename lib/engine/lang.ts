// Per-language data the engine works with, built once per language from the
// locale (lib/locales). Children mix English words into every language, so each
// word list is the session language's list plus the English locale's.
import { getLocale, type Locale } from '@/lib/locales';
import type { Lexicon } from '@/lib/locales/types';
import { DEFAULT_LANG, isLang, type LangCode } from '@/lib/lang/registry';
import { normalize, tokens, type Fold } from './text';

type LexKey = Exclude<keyof Lexicon, 'negationPosition'>;
const LEX_KEYS: LexKey[] = ['yes', 'no', 'negation', 'dontKnow', 'repeat', 'slower', 'somethingElse', 'first', 'second', 'third', 'questionWords', 'nameFillers', 'offTopic', 'notTopic', 'nameSuffixes'];

/** A word list ready for matching: each entry as its normalised tokens, longest first. */
export type Phrases = string[][];

export interface LangData {
  code: LangCode;
  L: Locale;
  en: Locale;
  fold: Fold;
  lex: Record<LexKey, Phrases>;
  /** Single-token entries of a list, for quick membership tests. */
  words: Record<LexKey, Set<string>>;
  negationPosition: 'after' | 'before';
  norm: (text: unknown) => string;
  toks: (text: unknown) => string[];
  phrases: (list: readonly string[] | undefined) => Phrases;
}

const uniq = <T,>(a: T[]) => [...new Set(a)];
const cache = new Map<string, LangData>();

export function langData(lang: LangCode | undefined): LangData {
  const code = isLang(lang) ? lang : DEFAULT_LANG;
  let d = cache.get(code);
  if (d) return d;
  const L = getLocale(code);
  const en = getLocale('en');
  const fold: Fold = [...(L.fold || []), ...(en === L ? [] : en.fold || [])];
  const norm = (t: unknown) => normalize(t, fold);
  const toks = (t: unknown) => tokens(t, fold);
  const phrases = (list: readonly string[] | undefined): Phrases => {
    const seen = new Set<string>();
    const out: Phrases = [];
    for (const w of list || []) {
      const n = norm(w);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      out.push(n.split(' '));
    }
    return out.sort((a, b) => b.length - a.length);
  };
  const lex = {} as Record<LexKey, Phrases>;
  const words = {} as Record<LexKey, Set<string>>;
  for (const k of LEX_KEYS) {
    lex[k] = phrases(uniq([...(L.lex[k] || []), ...(en === L || k === 'nameSuffixes' ? [] : en.lex[k] || [])]));
    words[k] = new Set(lex[k].filter((p) => p.length === 1).map((p) => p[0]));
  }
  d = { code, L, en, fold, lex, words, negationPosition: L.lex.negationPosition || 'after', norm, toks, phrases };
  cache.set(code, d);
  return d;
}

/** Drop cached language data (tests that swap locales). */
export function resetLangCache(): void {
  cache.clear();
}

export interface Hit { start: number; end: number; /** index into the phrase list */ idx: number }

/** Every non-overlapping occurrence of any phrase, longest phrases winning, in spoken order. */
export function findPhrases(toks: string[], list: Phrases): Hit[] {
  const taken = new Array<boolean>(toks.length).fill(false);
  const hits: Hit[] = [];
  list.forEach((p, idx) => {
    for (let i = 0; i + p.length <= toks.length; i++) {
      let ok = true;
      for (let j = 0; j < p.length; j++) if (taken[i + j] || toks[i + j] !== p[j]) { ok = false; break; }
      if (!ok) continue;
      for (let j = 0; j < p.length; j++) taken[i + j] = true;
      hits.push({ start: i, end: i + p.length - 1, idx });
    }
  });
  return hits.sort((a, b) => a.start - b.start);
}

export const hasAny = (toks: string[], list: Phrases): boolean => findPhrases(toks, list).length > 0;
