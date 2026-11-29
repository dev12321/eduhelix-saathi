// Finds which lesson a spoken doubt is about, and whether the guess is shaky
// enough that Saathi should ask ("Fraction ya friction?", "sahi?") instead of starting.
import type { LangCode } from '@/lib/lang/registry';
import { findPhrases, langData } from './lang';
import { DEFAULT_POLICY, type TutorPolicy } from './policy';
import { fuzzyHit, graphemes, levenshtein, scriptOf } from './text';
import type { Lesson } from './types';

/**
 * sure: start the lesson without checking. True for an exact topic word heard with
 * confidence AND either a question / "explain" cue, or a short utterance heard with
 * high confidence (a bare "fraction"). exact / cue / short say why.
 */
export type Match =
  | { kind: 'none' }
  | { kind: 'one'; topic: Lesson; sure: boolean; exact: boolean; cue: boolean; short: boolean }
  | { kind: 'ambiguous'; topics: [Lesson, Lesson] };

export interface MatchOpts { lang?: LangCode; policy?: TutorPolicy }

/** Tokens of the doubt with phrases that only look like a topic ("prime minister") removed. */
function doubtTokens(text: string, lang?: LangCode): { toks: string[]; cue: boolean } {
  const d = langData(lang);
  const all = d.toks(text);
  const drop = new Set<number>();
  for (const h of findPhrases(all, d.lex.notTopic)) for (let i = h.start; i <= h.end; i++) drop.add(i);
  const toks = all.filter((_, i) => !drop.has(i));
  const cue = /[?？]/.test(text) || findPhrases(toks, d.lex.questionWords).length > 0;
  return { toks, cue };
}

export function scoreTopic(toks: string[], topic: Lesson, lang?: LangCode, policy: TutorPolicy = DEFAULT_POLICY) {
  const d = langData(lang);
  const W = policy.matcher;
  let score = 0, fuzzy = 0, exact = false;
  const covered = new Set<number>();
  for (const p of d.phrases(topic.keywords)) {
    let hit = false;
    for (let i = 0; i + p.length <= toks.length; i++) {
      if (p.every((w, j) => toks[i + j] === w)) { hit = true; for (let j = 0; j < p.length; j++) covered.add(i + j); }
    }
    if (hit) { score += W.exact; exact = true; continue; }
    if (p.length === 1 && toks.some((t) => fuzzyHit(t, p[0], policy.fuzzyTopic, policy.fuzzyCrossScript))) fuzzy = W.fuzzy; // near-misses count once per topic
  }
  return { topic, score: Math.min(score, W.cap) + (exact ? 0 : fuzzy), exact, covered };
}

export function matchDoubt(text: string, topics: Lesson[], confidence = 1, opts: MatchOpts = {}): Match {
  const policy = opts.policy || DEFAULT_POLICY;
  const d = langData(opts.lang);
  const { toks, cue } = doubtTokens(text, opts.lang);
  const scored = topics.map((t) => scoreTopic(toks, t, opts.lang, policy)).filter((s) => s.score > 0)
    .sort((a, b) => (Number(b.exact) - Number(a.exact)) || (b.score - a.score));
  if (!scored.length) return { kind: 'none' };
  const [top, second] = scored;
  // Sounds like two topics and is neither one: ask. Decided from what was heard, not a fixed list.
  if (second && !top.exact && top.score - second.score < policy.matcher.margin) {
    return { kind: 'ambiguous', topics: [top.topic, second.topic] };
  }
  const fill = new Set<number>();
  for (const h of [...findPhrases(toks, d.lex.questionWords), ...findPhrases(toks, d.lex.nameFillers)]) for (let i = h.start; i <= h.end; i++) fill.add(i);
  const extra = toks.filter((_, i) => !top.covered.has(i) && !fill.has(i)).length;
  const short = extra <= policy.shortExtraTokens;
  const sure = top.exact && confidence >= policy.sureConfidence && (cue || (short && confidence >= policy.highConfidence));
  return { kind: 'one', topic: top.topic, sure, exact: top.exact, cue, short };
}

/**
 * Topics whose words sound like something in the heard phrase (edit distance
 * relative to word length, in graphemes), for "did you mean…?" after "nahi".
 */
export function similarTopics(text: string, topics: Lesson[], exclude: string[] = [], max = 3, lang?: LangCode): Lesson[] {
  const d = langData(lang);
  const toks = d.toks(text).filter((t) => graphemes(t).length >= 3);
  const scored: { topic: Lesson; d: number }[] = [];
  for (const topic of topics) {
    if (exclude.includes(topic.id)) continue;
    let best = 1;
    for (const p of d.phrases(topic.keywords)) {
      if (p.length !== 1) continue;
      const k = p[0];
      const gk = graphemes(k).length;
      if (gk < 3) continue;
      for (const t of toks) {
        if (scriptOf(t) !== scriptOf(k)) continue;
        best = Math.min(best, levenshtein(t, k) / Math.max(graphemes(t).length, gk));
      }
    }
    if (best <= 0.4) scored.push({ topic, d: best });
  }
  return scored.sort((a, b) => a.d - b.d).slice(0, max).map((x) => x.topic);
}

/** The same title, give or take a plural or a typo ("Fractions" for "Fraction"), in any script. */
export function sameTitle(a: string, b: string, lang?: LangCode): boolean {
  const d = langData(lang);
  const x = d.norm(a), y = d.norm(b);
  if (x === y) return true;
  const gx = graphemes(x), gy = graphemes(y);
  const [s, l] = gx.length <= gy.length ? [gx, gy] : [gy, gx];
  if (l.length - s.length <= 2 && s.length >= 3 && s.every((g, i) => l[i] === g)) return true;
  return levenshtein(x, y) <= 1;
}

export { DEFAULT_POLICY };
/** @deprecated read DEFAULT_POLICY.sureConfidence */
export const SURE_CONFIDENCE = DEFAULT_POLICY.sureConfidence;
