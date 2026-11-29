// Finds which lesson a spoken doubt is about, and whether the guess is shaky
// enough that Saathi should ask "Fraction ya friction?" instead of answering.
import { normalize, tokens, hasPhrase, levenshtein } from './nlu';
import type { Lesson } from './types';

/** sure: an exact topic word, heard with confidence; no need to check with the child. */
export type Match = { kind: 'none' } | { kind: 'one'; topic: Lesson; sure: boolean } | { kind: 'ambiguous'; topics: [Lesson, Lesson] };

const isLatin = (s: string) => /^[a-z0-9 ]+$/.test(s);

function fuzzyHit(tok: string, keyword: string): boolean {
  if (keyword.includes(' ')) return false;
  if (isLatin(tok) !== isLatin(keyword)) return false;
  const min = isLatin(keyword) ? 5 : 4;
  if (tok.length < min || keyword.length < min) return false;
  const d = levenshtein(tok, keyword);
  const allowed = isLatin(keyword) ? 2 : 1;
  return d > 0 && d <= allowed && d / keyword.length <= 0.3;
}

export function scoreTopic(text: string, topic: Lesson) {
  const norm = normalize(text);
  const toks = tokens(text);
  let score = 0;
  let fuzzy = 0;
  let exact = false;
  for (const kw of topic.keywords || []) {
    const k = normalize(kw);
    if (!k) continue;
    if (hasPhrase(norm, k)) { score += 3; exact = true; continue; }
    if (toks.some((t) => fuzzyHit(t, k))) fuzzy = 1.5; // near-misses count once per topic
  }
  return { topic, score: Math.min(score, 6) + (exact ? 0 : fuzzy), exact };
}

export const SURE_CONFIDENCE = 0.8;

export function matchDoubt(text: string, topics: Lesson[], confidence = 1): Match {
  const scored = topics.map((t) => scoreTopic(text, t)).filter((s) => s.score > 0).sort((a, b) => (Number(b.exact) - Number(a.exact)) || (b.score - a.score));
  if (!scored.length) return { kind: 'none' };
  const [top, second] = scored;
  if (second && !top.exact && top.score - second.score < 1.5) {
    return { kind: 'ambiguous', topics: [top.topic, second.topic] };
  }
  // Sounds like two topics and is neither one: ask. Decided from what was heard, not a fixed list.
  return { kind: 'one', topic: top.topic, sure: top.exact && confidence >= SURE_CONFIDENCE };
}


/**
 * Topics whose words sound like something in the heard phrase (edit distance
 * relative to word length), for "did you mean…?" after the child says "nahi".
 */
export function similarTopics(text: string, topics: Lesson[], exclude: string[] = [], max = 3): Lesson[] {
  const toks = tokens(text).filter((t) => t.length >= 4);
  const scored: { topic: Lesson; d: number }[] = [];
  for (const topic of topics) {
    if (exclude.includes(topic.id)) continue;
    let best = 1;
    for (const kw of topic.keywords || []) {
      const k = normalize(kw);
      if (k.length < 4 || k.includes(' ')) continue;
      for (const t of toks) {
        if (isLatin(t) !== isLatin(k)) continue;
        best = Math.min(best, levenshtein(t, k) / Math.max(t.length, k.length));
      }
    }
    if (best <= 0.4) scored.push({ topic, d: best });
  }
  return scored.sort((a, b) => a.d - b.d).slice(0, max).map((x) => x.topic);
}
