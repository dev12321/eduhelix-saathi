// Language understanding for speech transcripts in any of Saathi's languages.
// Speech recognisers return a mix of native script, Roman script and digits
// ("फ्रैक्शन क्या होता है", "fraction ka matlab", "2 बटा 4"), so every matcher
// accepts all of them. Every word list comes from the session's locale (plus the
// English locale's); the default language is Hinglish.
import type { LangCode } from '@/lib/lang/registry';
import { findPhrases, langData, type Hit, type Phrases } from './lang';
import { DEFAULT_POLICY, type TutorPolicy } from './policy';
import { fuzzyHit, graphemes, levenshtein as graphemeLevenshtein } from './text';
import { extractQuantities as quantities, type Quantity } from './numbers';

export type { Quantity } from './numbers';

export const normalize = (text: unknown, lang?: LangCode): string => langData(lang).norm(text);
export const tokens = (text: unknown, lang?: LangCode): string[] => langData(lang).toks(text);
export function hasPhrase(norm: string, phrase: string, lang?: LangCode): boolean {
  const p = langData(lang).norm(phrase);
  return Boolean(p) && (' ' + norm + ' ').includes(' ' + p + ' ');
}
export const levenshtein = graphemeLevenshtein;
export const extractQuantities = (text: string, lang?: LangCode): Quantity[] => quantities(text, lang);

// ---------- clauses: a comma or full stop ends what a negation can reach ----------

interface Clauses { toks: string[]; clause: number[] }
function clauses(text: string, lang?: LangCode): Clauses {
  const d = langData(lang);
  const toks: string[] = [], clause: number[] = [];
  String(text || '').split(/[,;!?？।॥]|\.(?!\d)/u).forEach((part, c) => {
    for (const t of d.toks(part)) { toks.push(t); clause.push(c); }
  });
  return { toks, clause };
}

const covered = (hits: Hit[]) => {
  const s = new Set<number>();
  for (const h of hits) for (let i = h.start; i <= h.end; i++) s.add(i);
  return s;
};

/**
 * Which spans a negation word negates. A negation next to one span (within two
 * words, same clause, nothing in between) negates it; between two spans it
 * negates the one the locale's negationPosition points at.
 */
function negatedSpans(c: Clauses, spans: { start: number; end: number }[], negators: number[], pos: 'after' | 'before', window = 2): boolean[] {
  const neg = spans.map(() => false);
  for (const k of negators) {
    let before = -1, after = -1;
    spans.forEach((sp, i) => {
      if (sp.end < k && k - sp.end <= window && c.clause[sp.end] === c.clause[k] && (before < 0 || sp.end > spans[before].end)) before = i;
      if (sp.start > k && sp.start - k <= window && c.clause[sp.start] === c.clause[k] && (after < 0 || sp.start < spans[after].start)) after = i;
    });
    const pick = before >= 0 && after >= 0 ? (pos === 'after' ? before : after) : before >= 0 ? before : after;
    if (pick >= 0) neg[pick] = true;
  }
  return neg;
}

// ---------- yes / no / don't know / commands ----------

export function isDontKnow(text: string, lang?: LangCode): boolean {
  const d = langData(lang);
  return findPhrases(d.toks(text), d.lex.dontKnow).length > 0;
}

/** true / false / null; a yes word that is negated ("sahi nahi", "theek nahi") is a no. The first answer said wins. */
export function yesNo(text: string, lang?: LangCode): boolean | null {
  const d = langData(lang);
  if (isDontKnow(text, lang)) return null;
  const c = clauses(text, lang);
  const yes = findPhrases(c.toks, d.lex.yes);
  const no = findPhrases(c.toks, d.lex.no).filter((h) => !yes.some((y) => h.start <= y.end && h.end >= y.start));
  if (!yes.length && !no.length) return null;
  const inYes = covered(yes);
  const negators = c.toks.map((t, i) => (d.words.negation.has(t) && !inYes.has(i) ? i : -1)).filter((i) => i >= 0);
  const neg = negatedSpans(c, yes, negators, d.negationPosition, 1);
  const said = [...yes.map((h, i) => ({ at: h.start, v: !neg[i] })), ...no.map((h) => ({ at: h.start, v: false }))].sort((a, b) => a.at - b.at);
  return said[0].v;
}

export type Command = 'repeat' | 'slower';

/** A voice shortcut only when the whole utterance is the command ("phir se bolo"), plus what else was said. */
export function commandOf(text: string, lang?: LangCode, policy: TutorPolicy = DEFAULT_POLICY): { cmd: Command; rest: string } | null {
  const d = langData(lang);
  const toks = d.toks(text);
  if (!toks.length) return null;
  for (const cmd of ['slower', 'repeat'] as const) {
    const hits = findPhrases(toks, d.lex[cmd]);
    if (!hits.length) continue;
    const inCmd = covered(hits);
    const rest = toks.filter((_, i) => !inCmd.has(i));
    if (rest.length <= policy.commandExtraTokens) return { cmd, rest: rest.join(' ') };
  }
  return null;
}

export const isRepeatRequest = (text: string, lang?: LangCode): boolean => commandOf(text, lang)?.cmd === 'repeat';
export const isSlowerRequest = (text: string, lang?: LangCode): boolean => commandOf(text, lang)?.cmd === 'slower';

export function isSomethingElse(text: string, lang?: LangCode): boolean {
  const d = langData(lang);
  return findPhrases(d.toks(text), d.lex.somethingElse).length > 0;
}

/** 0, 1, 2 for "the first / second / third one"; null if none. */
export function ordinal(text: string, lang?: LangCode): number | null {
  const d = langData(lang);
  const toks = d.toks(text);
  const lists: Phrases[] = [d.lex.first, d.lex.second, d.lex.third];
  let best: { at: number; i: number } | null = null;
  lists.forEach((list, i) => {
    const h = findPhrases(toks, list)[0];
    if (h && (!best || h.start < best.at)) best = { at: h.start, i };
  });
  return best ? (best as { i: number }).i : null;
}

// ---------- is this a question? ----------

/** A question mark or a question / "explain" word. */
export function hasQuestionCue(text: string, lang?: LangCode): boolean {
  if (/[?？]/.test(String(text))) return true;
  const d = langData(lang);
  return findPhrases(d.toks(text), d.lex.questionWords).length > 0;
}

/** Words that carry meaning: not name fillers, question words, yes/no or negation. */
export function contentTokens(text: string, lang?: LangCode): string[] {
  const d = langData(lang);
  const toks = d.toks(text);
  const skip = covered([...findPhrases(toks, d.lex.nameFillers), ...findPhrases(toks, d.lex.questionWords), ...findPhrases(toks, d.lex.yes), ...findPhrases(toks, d.lex.no)]);
  return toks.filter((t, i) => !skip.has(i) && !d.words.negation.has(t));
}

/** A spoken name is short and never a question; a doubt usually has a question word. */
export function looksLikeQuestion(text: string, lang?: LangCode): boolean {
  if (hasQuestionCue(text, lang)) return true;
  const d = langData(lang);
  const toks = d.toks(text);
  const fill = covered(findPhrases(toks, d.lex.nameFillers));
  return toks.filter((_, i) => !fill.has(i)).length > 3;
}

export function hasNameFiller(text: string, lang?: LangCode): boolean {
  const d = langData(lang);
  return findPhrases(d.toks(text), d.lex.nameFillers).length > 0;
}

// ---------- first name ----------

export function extractFirstName(text: string, lang?: LangCode, policy: TutorPolicy = DEFAULT_POLICY): string | null {
  const d = langData(lang);
  const toks = d.toks(text);
  const skip = covered([...findPhrases(toks, d.lex.nameFillers), ...findPhrases(toks, d.lex.yes), ...findPhrases(toks, d.lex.questionWords)]);
  const i = toks.findIndex((t, k) => !skip.has(k) && /\p{L}/u.test(t) && !/^\d/.test(t));
  const w = toks[i];
  if (!w || graphemes(w).length > policy.maxNameLength) return null;
  const stripped = stripNameSuffix(w, d.lex.nameSuffixes.map((p) => p.join('')));
  // Matching ran on folded text (nukta removed, lowercased); return the child's own spelling.
  const orig = originalTokens(text);
  if (orig.length === toks.length && orig[i]) {
    const cut = graphemes(w).length - graphemes(stripped).length;
    const g = graphemes(orig[i]);
    return capitalise(g.slice(0, g.length - cut).join(''));
  }
  return capitalise(stripped);
}

/** Tokens split the same way as normalize(), but keeping the original letters (NFC). */
function originalTokens(text: string): string[] {
  return String(text ?? '').normalize('NFC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\//g, ' / ').replace(/%/g, ' % ')
    .replace(/[^\p{L}\p{M}\p{N}/.%\s]/gu, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .split(/\s+/).filter(Boolean);
}

/** "లక్ష్మిని" -> "లక్ష్మి" when the locale lists "ని" as a name suffix (a name keeps at least 2 letters). */
function stripNameSuffix(w: string, suffixes: string[]): string {
  for (const suf of [...suffixes].sort((a, b) => b.length - a.length)) {
    if (suf && w.endsWith(suf) && graphemes(w.slice(0, -suf.length)).length >= 2) return w.slice(0, -suf.length);
  }
  return w;
}

function capitalise(w: string): string {
  return /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w;
}

// ---------- word answers ----------

interface Cand { start: number; end: number; accept: boolean; exact: boolean; phrase: string[] }

/**
 * Verdict for a spoken word answer. Every accepted / rejected word is found with
 * its position (compounds "moon light" = "moonlight"; near-misses allowed), a
 * negation next to it flips it, and the last affirmed word wins:
 * "kam nahi, zyada" = zyada. "carbon monoxide" is not "carbon (dioxide)".
 */
export function wordsVerdict(accept: string[], reject: string[], text: string, lang?: LangCode, policy: TutorPolicy = DEFAULT_POLICY): boolean | null {
  const d = langData(lang);
  const c = clauses(text, lang);
  const { toks } = c;
  if (!toks.length) return null;
  const A = d.phrases(accept), R = d.phrases(reject);
  const all: Cand[] = [];
  const scan = (list: Phrases, ok: boolean) => {
    for (const p of list) {
      const joined = p.join('');
      for (let i = 0; i < toks.length; i++) {
        if (i + p.length <= toks.length && p.every((w, j) => toks[i + j] === w)) all.push({ start: i, end: i + p.length - 1, accept: ok, exact: true, phrase: p });
        if (p.length === 1 && i + 1 < toks.length && toks[i] + toks[i + 1] === joined && c.clause[i] === c.clause[i + 1]) all.push({ start: i, end: i + 1, accept: ok, exact: true, phrase: p });
        if (p.length > 1 && toks[i] === joined) all.push({ start: i, end: i, accept: ok, exact: true, phrase: p });
        if (p.length === 1 && fuzzyHit(toks[i], p[0], policy.fuzzyAnswer, policy.fuzzyCrossScript)) all.push({ start: i, end: i, accept: ok, exact: false, phrase: p });
      }
    }
  };
  scan(A, true);
  scan(R, false);
  // Longest span first, exact before fuzzy; no two candidates share a word.
  all.sort((a, b) => (b.end - b.start) - (a.end - a.start) || Number(b.exact) - Number(a.exact) || Number(a.accept) - Number(b.accept));
  const used = new Set<number>();
  const picked: Cand[] = [];
  for (const k of all) {
    let free = true;
    for (let i = k.start; i <= k.end; i++) if (used.has(i)) free = false;
    if (!free) continue;
    for (let i = k.start; i <= k.end; i++) used.add(i);
    picked.push({ ...k });
  }
  if (!picked.length) return null;
  picked.sort((a, b) => a.start - b.start);

  // "carbon" is right as short for "carbon dioxide", but "carbon monoxide" is another thing.
  for (const k of picked) {
    if (!k.accept) continue;
    const longer = A.filter((q) => q.length > k.phrase.length && k.phrase.every((w, j) => q[j] === w));
    const next = toks[k.end + 1];
    if (!longer.length || next === undefined || c.clause[k.end + 1] !== c.clause[k.end] || used.has(k.end + 1)) continue;
    if (graphemes(next).length < 5 || d.words.negation.has(next)) continue;
    const fits = longer.some((q) => { const w = q[k.phrase.length]; return w === next || fuzzyHit(next, w, policy.fuzzyAnswer, policy.fuzzyCrossScript); });
    if (!fits) k.accept = false;
  }

  const negators = toks.map((t, i) => (d.words.negation.has(t) && !used.has(i) ? i : -1)).filter((i) => i >= 0);
  const neg = negatedSpans(c, picked, negators, d.negationPosition);
  const affirmed = picked.filter((_, i) => !neg[i]);
  if (affirmed.length) return affirmed[affirmed.length - 1].accept;
  // Only negated words: "zyada nahi" (not the wrong one) is right, "kam nahi" is wrong.
  const negA = picked.some((k, i) => neg[i] && k.accept), negR = picked.some((k, i) => neg[i] && !k.accept);
  if (negR && !negA) return true;
  if (negA && !negR) return false;
  return null;
}

/**
 * A yes/no question answered with a statement instead of "haan": "5 prime hai"
 * repeats the question's words, so it affirms; with a negation it denies.
 */
export function statementVerdict(text: string, question: string, lang?: LangCode): boolean | null {
  const d = langData(lang);
  const said = contentTokens(text, lang);
  const asked = new Set(contentTokens(question, lang));
  const shared = said.filter((t) => asked.has(t) && (/^\d/.test(t) || graphemes(t).length >= 3));
  if (!shared.length) return null;
  return !d.toks(text).some((t) => d.words.negation.has(t));
}
