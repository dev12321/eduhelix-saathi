// The simulation library: every AI-drawn simulation is kept, per language, and
// reused when a later lesson asks for the same thing, even worded differently.
// Matching is on the drawing instruction's key words (it is always English),
// with the topic title as a second signal. Different languages never share one:
// a simulation's labels are written in its language.
import { db } from './db';

export interface SimulationRow {
  id: number;
  lang: string;
  title: string;
  idea: string;
  provider: string | null;
  bytes: number;
  uses: number;
  createdAt: string;
  lastUsedAt: string | null;
}
export type Simulation = SimulationRow & { html: string };

const STOP = new Set(('the a an and or of to in into on from up down out with for is are be it its as at by this that then than which while when where each every one two all any some how what who make made show shows showing use using can will has have their they them these those there here very more most less also over under through about after before between above below like just your you child kid kids scene animated animation simulation slider button buttons tap tapping control controls drawn draw drawing').split(' '));

/** Key words of a text: lowercase, no common words, simple stemming (leaves → leav, moves → mov). */
export function keyWords(text: string): string[] {
  const out = new Set<string>();
  for (let w of String(text).toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 3 || STOP.has(w)) continue;
    for (const suf of ['ing', 'ed', 'es', 's']) if (w.endsWith(suf) && w.length - suf.length >= 3) { w = w.slice(0, -suf.length); break; }
    out.add(w);
  }
  return [...out];
}

/** Shared key words over the shorter side's key words (robust to one instruction being longer). */
function containment(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const B = new Set(b);
  const shared = a.filter((w) => B.has(w)).length;
  return shared / Math.min(a.length, b.length);
}

const sameTitle = (a: string, b: string) => {
  const x = keyWords(a).sort().join(' '), y = keyWords(b).sort().join(' ');
  return Boolean(x) && x === y;
};

/** Is a stored simulation a good match? Tuned on reworded instructions (same topic ≥ 0.5, other topics ≤ 0.22). */
export function isMatch(want: { title: string; words: string[] }, have: { title: string; words: string[] }): boolean {
  const c = containment(want.words, have.words);
  return c >= 0.4 || (sameTitle(want.title, have.title) && c >= 0.15);
}

const now = () => new Date().toISOString();
const COLS = 'id, lang, title, idea, provider, bytes, uses, created_at AS createdAt, last_used_at AS lastUsedAt';

export function saveSimulation(s: { lang: string; title: string; idea: string; html: string; provider: string | null }): void {
  const d = db();
  const words = keyWords(s.idea);
  const dup = d.prepare('SELECT id FROM simulations WHERE lang = ? AND idea = ?').get(s.lang, s.idea) as { id: number } | undefined;
  if (dup) {
    d.prepare('UPDATE simulations SET html = ?, provider = ?, bytes = ?, title = ? WHERE id = ?').run(s.html, s.provider, s.html.length, s.title, dup.id);
    return;
  }
  d.prepare('INSERT INTO simulations (lang, title, idea, words, html, provider, bytes, uses, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
    .run(s.lang, s.title, s.idea, words.join(' '), s.html, s.provider, s.html.length, now());
}

/** The best stored simulation for this language and idea, or null. Counts the reuse. */
export function findSimulation(q: { lang: string; title: string; idea: string }, o: { count?: boolean } = {}): Simulation | null {
  const d = db();
  const exact = d.prepare(`SELECT ${COLS}, html FROM simulations WHERE lang = ? AND idea = ? ORDER BY uses DESC LIMIT 1`).get(q.lang, q.idea) as unknown as Simulation | undefined;
  let hit: Simulation | undefined = exact;
  if (!hit) {
    const want = { title: q.title, words: keyWords(q.idea) };
    const rows = d.prepare(`SELECT ${COLS}, words FROM simulations WHERE lang = ? ORDER BY uses DESC, id DESC LIMIT 500`).all(q.lang) as unknown as (SimulationRow & { words: string })[];
    let best: { row: SimulationRow; score: number } | null = null;
    for (const r of rows) {
      const have = { title: r.title, words: r.words.split(' ').filter(Boolean) };
      if (!isMatch(want, have)) continue;
      const score = containment(want.words, have.words) + (sameTitle(want.title, have.title) ? 0.2 : 0);
      if (!best || score > best.score) best = { row: r, score };
    }
    if (best) hit = d.prepare(`SELECT ${COLS}, html FROM simulations WHERE id = ?`).get(best.row.id) as unknown as Simulation;
  }
  if (!hit) return null;
  if (o.count === false) return hit;
  d.prepare('UPDATE simulations SET uses = uses + 1, last_used_at = ? WHERE id = ?').run(now(), hit.id);
  return { ...hit, uses: hit.uses + 1 };
}

/** The library without the HTML (for listings). */
export function listSimulations(o: { lang?: string; limit?: number } = {}): SimulationRow[] {
  const d = db();
  const limit = Math.min(1000, o.limit ?? 200);
  return (o.lang
    ? d.prepare(`SELECT ${COLS} FROM simulations WHERE lang = ? ORDER BY uses DESC, id DESC LIMIT ?`).all(o.lang, limit)
    : d.prepare(`SELECT ${COLS} FROM simulations ORDER BY uses DESC, id DESC LIMIT ?`).all(limit)) as unknown as SimulationRow[];
}

/** How many simulations the library holds. */
export function countSimulations(): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM simulations').get() as { n: number }).n;
}
