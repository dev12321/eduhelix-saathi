// Finds which lesson a spoken doubt is about, and whether the guess is shaky
// enough that Saathi should ask "Fraction ya friction?" instead of answering.
import { normalize, tokens, hasPhrase, levenshtein } from './nlu';
import { CONFUSABLE } from './knowledge';
import type { Lesson } from './types';

export type Match = { kind: 'none' } | { kind: 'one'; topic: Lesson } | { kind: 'ambiguous'; topics: [Lesson, Lesson] };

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

function confusablePartner(id: string): string | null {
  for (const group of CONFUSABLE) if (group.includes(id)) return group.find((g) => g !== id) ?? null;
  return null;
}

export function matchDoubt(text: string, topics: Lesson[], confidence = 1): Match {
  const scored = topics.map((t) => scoreTopic(text, t)).filter((s) => s.score > 0).sort((a, b) => (Number(b.exact) - Number(a.exact)) || (b.score - a.score));
  if (!scored.length) return { kind: 'none' };
  const [top, second] = scored;
  if (second && !top.exact && top.score - second.score < 1.5) {
    return { kind: 'ambiguous', topics: [top.topic, second.topic] };
  }
  const partnerId = confusablePartner(top.topic.id);
  if (partnerId && (!top.exact || confidence < 0.8)) {
    const partner = topics.find((t) => t.id === partnerId);
    if (partner) return { kind: 'ambiguous', topics: [top.topic, partner] };
  }
  return { kind: 'one', topic: top.topic };
}

