// Finds which lesson a spoken doubt is about, and whether the guess is shaky
// enough that Saathi should ask "Fraction ya friction?" instead of answering.
const { normalize, tokens, hasPhrase, levenshtein } = require('./nlu');
const { CONFUSABLE } = require('./knowledge');

const isLatin = (s) => /^[a-z0-9 ]+$/.test(s);

function fuzzyHit(tok, keyword) {
  if (keyword.includes(' ')) return false;
  if (isLatin(tok) !== isLatin(keyword)) return false;
  const min = isLatin(keyword) ? 5 : 4;
  if (tok.length < min || keyword.length < min) return false;
  const d = levenshtein(tok, keyword);
  const allowed = isLatin(keyword) ? 2 : 1;
  return d > 0 && d <= allowed && d / keyword.length <= 0.3;
}

function scoreTopic(text, topic) {
  const norm = normalize(text);
  const toks = tokens(text);
  let score = 0;
  let fuzzy = 0;
  let exact = false;
  for (const kw of topic.keywords) {
    const k = normalize(kw);
    if (!k) continue;
    if (hasPhrase(norm, k)) { score += 3; exact = true; continue; }
    if (toks.some((t) => fuzzyHit(t, k))) fuzzy = 1.5; // near-misses count once per topic
  }
  return { topic, score: Math.min(score, 6) + (exact ? 0 : fuzzy), exact };
}

function confusablePartner(id) {
  for (const group of CONFUSABLE) if (group.includes(id)) return group.find((g) => g !== id);
  return null;
}

/**
 * @returns {{ kind: 'none' } | { kind: 'one', topic } | { kind: 'ambiguous', topics: [a, b] }}
 */
function matchDoubt(text, topics, confidence = 1) {
  const scored = topics.map((t) => scoreTopic(text, t)).filter((s) => s.score > 0).sort((a, b) => (b.exact - a.exact) || (b.score - a.score));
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

module.exports = { matchDoubt, scoreTopic };
