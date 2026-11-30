// The simulation library: every AI-drawn simulation is kept, per language, with a
// title, an English description and tags, and found again by meaning (local
// embeddings, see embed.ts) or, if the model is unavailable, by key words.
// Teachers can improve a simulation; every change is a new version and the newest
// one is what children see. Different languages never share a simulation: its
// labels are written in its language.
import { db } from './db';
import { cosine, embed } from './embed';

export interface SimulationRow {
  id: number;
  lang: string;
  title: string;
  description: string;
  tags: string[];
  idea: string;
  provider: string | null;
  bytes: number;
  uses: number;
  version: number;
  createdAt: string;
  updatedAt: string | null;
  lastUsedAt: string | null;
}
export type Simulation = SimulationRow & { html: string };
export type Hit = SimulationRow & { score: number };
export interface SimulationVersion { version: number; title: string; description: string; tags: string[]; note: string | null; createdAt: string; bytes: number }

const STOP = new Set(('the a an and or of to in into on from up down out with for is are be it its as at by this that then than which while when where each every one two all any some how what who make made show shows showing use using can will has have their they them these those there here very more most less also over under through about after before between above below like just your you child kid kids scene animated animation simulation slider button buttons tap tapping control controls drawn draw drawing idea kya kaise hai hota hote kyun mein aur').split(' '));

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

/** Is a stored simulation a good match by key words? (same topic ≥ 0.5, other topics ≤ 0.22 on reworded instructions) */
export function isMatch(want: { title: string; words: string[] }, have: { title: string; words: string[] }): boolean {
  const c = containment(want.words, have.words);
  // Strict: shared words alone (torch, beam, angle) must not turn reflection into refraction.
  return c >= 0.75 || (sameTitle(want.title, have.title) && c >= 0.3);
}

/** Similarity at or above which a "new" simulation is really one already stored. */
export const DUPLICATE_SCORE = 0.85;

const now = () => new Date().toISOString();
const COLS = 'id, lang, title, description, tags, idea, provider, bytes, uses, version, created_at AS createdAt, updated_at AS updatedAt, last_used_at AS lastUsedAt';
type Raw = Omit<SimulationRow, 'tags'> & { tags: string; html?: string; embedding?: string | null; words?: string };

const parseTags = (t: unknown): string[] => {
  try { const x = JSON.parse(String(t || '[]')); return Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []; } catch { return []; }
};
export const cleanTags = (tags: unknown): string[] =>
  Array.isArray(tags) ? [...new Set(tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12) : [];

function row(r: Raw): SimulationRow {
  const { html: _h, embedding: _e, words: _w, ...rest } = r;
  return { ...rest, tags: parseTags(r.tags) };
}

/** The text a simulation is found by. */
const searchText = (s: { title: string; description: string; tags: string[]; idea?: string }) =>
  [s.title, s.description, s.tags.join(', '), s.idea || ''].filter(Boolean).join('. ');

async function storeEmbedding(id: number, text: string): Promise<number[] | null> {
  const v = await embed(text);
  if (v) db().prepare('UPDATE simulations SET embedding = ? WHERE id = ?').run(JSON.stringify(v), id);
  return v;
}

/** Saves a new drawing (or replaces the html of the same instruction) and returns its id. */
export async function saveSimulation(s: { lang: string; title: string; idea: string; html: string; provider: string | null; description?: string; tags?: string[] }): Promise<number> {
  const d = db();
  const description = String(s.description || '').slice(0, 500);
  const tags = cleanTags(s.tags);
  const words = keyWords(`${s.idea} ${description} ${tags.join(' ')}`);
  const dup = d.prepare('SELECT id, version FROM simulations WHERE lang = ? AND idea = ?').get(s.lang, s.idea) as { id: number; version: number } | undefined;
  let id: number;
  if (dup) {
    id = dup.id;
    const version = dup.version + 1;
    d.prepare('UPDATE simulations SET html = ?, provider = ?, bytes = ?, title = ?, description = CASE WHEN ? <> \'\' THEN ? ELSE description END, tags = CASE WHEN ? <> \'[]\' THEN ? ELSE tags END, version = ?, updated_at = ? WHERE id = ?')
      .run(s.html, s.provider, s.html.length, s.title, description, description, JSON.stringify(tags), JSON.stringify(tags), version, now(), id);
    addVersion(id, version, 'redrawn');
  } else {
    const r = d.prepare('INSERT INTO simulations (lang, title, description, tags, idea, words, html, provider, bytes, uses, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)')
      .run(s.lang, s.title, description, JSON.stringify(tags), s.idea, words.join(' '), s.html, s.provider, s.html.length, now(), now());
    id = Number(r.lastInsertRowid);
    addVersion(id, 1, 'first drawing');
  }
  const cur = getSimulation(id) as Simulation;
  await storeEmbedding(id, searchText(cur));
  return id;
}

function addVersion(id: number, version: number, note: string | null) {
  const s = db().prepare('SELECT title, description, tags, html FROM simulations WHERE id = ?').get(id) as { title: string; description: string; tags: string; html: string };
  db().prepare('INSERT OR REPLACE INTO simulation_versions (sim_id, version, title, description, tags, html, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, version, s.title, s.description, s.tags, s.html, note ? note.slice(0, 200) : null, now());
}

export function getSimulation(id: number): Simulation | null {
  const r = db().prepare(`SELECT ${COLS}, html FROM simulations WHERE id = ?`).get(id) as unknown as Raw | undefined;
  return r ? { ...row(r), html: r.html as string } : null;
}

/** Counts one more child seeing this simulation. */
export function countUse(id: number): void {
  db().prepare('UPDATE simulations SET uses = uses + 1, last_used_at = ? WHERE id = ?').run(now(), id);
}

/**
 * The library ranked for a query: by meaning when the embedding model is available,
 * else by key words. An empty query lists everything (most used first).
 */
export async function searchSimulations(q: { query: string; lang?: string; limit?: number }): Promise<Hit[]> {
  return (await rank(q)).hits;
}

async function rank(q: { query: string; lang?: string; limit?: number }): Promise<{ hits: Hit[]; byMeaning: boolean }> {
  const d = db();
  const limit = Math.min(200, q.limit ?? 50);
  const rows = (q.lang
    ? d.prepare(`SELECT ${COLS}, embedding, words FROM simulations WHERE lang = ? ORDER BY uses DESC, id DESC LIMIT 2000`).all(q.lang)
    : d.prepare(`SELECT ${COLS}, embedding, words FROM simulations ORDER BY uses DESC, id DESC LIMIT 2000`).all()) as unknown as Raw[];
  const query = String(q.query || '').trim().slice(0, 500);
  if (!query) return { hits: rows.slice(0, limit).map((r) => ({ ...row(r), score: 0 })), byMeaning: false };

  const qv = await embed(query);
  const scored: Hit[] = [];
  if (qv) {
    for (const r of rows) {
      let v: number[] | null = null;
      try { v = r.embedding ? (JSON.parse(r.embedding) as number[]) : null; } catch { v = null; }
      if (!v || v.length !== qv.length) v = await storeEmbedding(r.id, searchText(row(r)));
      if (v) scored.push({ ...row(r), score: cosine(qv, v) });
    }
  } else {
    const want = keyWords(query);
    for (const r of rows) {
      const have = keyWords(searchText(row(r)));
      const B = new Set(have);
      const score = want.length ? want.filter((w) => B.has(w)).length / want.length : 0;
      if (score > 0) scored.push({ ...row(r), score });
    }
  }
  return { hits: scored.sort((a, b) => b.score - a.score || b.uses - a.uses).slice(0, limit), byMeaning: Boolean(qv) };
}

/** A stored simulation that is really the same as a new one about to be drawn, or null. */
export async function nearDuplicate(s: { lang: string; title: string; description: string; tags: string[]; idea?: string }): Promise<Hit | null> {
  const { hits, byMeaning } = await rank({ query: searchText(s), lang: s.lang, limit: 1 });
  const top = hits[0];
  if (!top) return null;
  if (byMeaning) return top.score >= DUPLICATE_SCORE ? top : null;
  // Key-word scores (no model) are coarser: need a near-total overlap, or the same title and a fair one.
  return top.score >= 0.8 || (sameTitle(top.title, s.title) && top.score >= 0.4) ? top : null;
}

/** Changes a simulation; every change is a new version (the old one stays in the history). */
export async function updateSimulation(id: number, patch: { html?: string; title?: string; description?: string; tags?: string[] }, note: string | null): Promise<Simulation | null> {
  const cur = getSimulation(id);
  if (!cur) return null;
  const next = {
    html: patch.html ?? cur.html,
    title: (patch.title ?? cur.title).slice(0, 80),
    description: (patch.description ?? cur.description).slice(0, 500),
    tags: patch.tags ? cleanTags(patch.tags) : cur.tags,
  };
  const version = cur.version + 1;
  db().prepare('UPDATE simulations SET html = ?, bytes = ?, title = ?, description = ?, tags = ?, version = ?, updated_at = ? WHERE id = ?')
    .run(next.html, next.html.length, next.title, next.description, JSON.stringify(next.tags), version, now(), id);
  addVersion(id, version, note);
  if (patch.title !== undefined || patch.description !== undefined || patch.tags !== undefined) await storeEmbedding(id, searchText({ ...next, idea: cur.idea }));
  return getSimulation(id);
}

export function listVersions(id: number): SimulationVersion[] {
  const rows = db().prepare('SELECT version, title, description, tags, note, created_at AS createdAt, length(html) AS bytes FROM simulation_versions WHERE sim_id = ? ORDER BY version DESC').all(id) as unknown as (Omit<SimulationVersion, 'tags'> & { tags: string })[];
  return rows.map((r) => ({ ...r, tags: parseTags(r.tags) }));
}

export function versionHtml(id: number, version: number): string | null {
  const r = db().prepare('SELECT html FROM simulation_versions WHERE sim_id = ? AND version = ?').get(id, version) as { html: string } | undefined;
  return r ? r.html : null;
}

/** Removes a simulation and all its versions for good. False when there was none. */
export function deleteSimulation(id: number): boolean {
  const d = db();
  d.exec('BEGIN');
  try {
    d.prepare('DELETE FROM simulation_versions WHERE sim_id = ?').run(id);
    const r = d.prepare('DELETE FROM simulations WHERE id = ?').run(id);
    d.exec('COMMIT');
    return Number(r.changes) > 0;
  } catch (err) {
    d.exec('ROLLBACK');
    throw err;
  }
}

/** Brings back an older version, as a new version (nothing is lost). */
export async function revertSimulation(id: number, version: number): Promise<Simulation | null> {
  const v = db().prepare('SELECT title, description, tags, html FROM simulation_versions WHERE sim_id = ? AND version = ?').get(id, version) as { title: string; description: string; tags: string; html: string } | undefined;
  if (!v) return null;
  return updateSimulation(id, { html: v.html, title: v.title, description: v.description, tags: parseTags(v.tags) }, `back to version ${version}`);
}

/** The best stored simulation for this language and drawing instruction by key words, or null. Counts the reuse. */
export function findSimulation(q: { lang: string; title: string; idea: string }, o: { count?: boolean } = {}): Simulation | null {
  const d = db();
  const exact = d.prepare(`SELECT ${COLS}, html FROM simulations WHERE lang = ? AND idea = ? ORDER BY uses DESC LIMIT 1`).get(q.lang, q.idea) as unknown as Raw | undefined;
  let hit: Raw | undefined = exact;
  if (!hit) {
    const want = { title: q.title, words: keyWords(q.idea) };
    const rows = d.prepare(`SELECT ${COLS}, words FROM simulations WHERE lang = ? ORDER BY uses DESC, id DESC LIMIT 500`).all(q.lang) as unknown as Raw[];
    let best: { id: number; score: number } | null = null;
    for (const r of rows) {
      const have = { title: r.title, words: String(r.words || '').split(' ').filter(Boolean) };
      if (!isMatch(want, have)) continue;
      const score = containment(want.words, have.words) + (sameTitle(want.title, have.title) ? 0.2 : 0);
      if (!best || score > best.score) best = { id: r.id, score };
    }
    if (best) hit = d.prepare(`SELECT ${COLS}, html FROM simulations WHERE id = ?`).get(best.id) as unknown as Raw;
  }
  if (!hit) return null;
  const sim = { ...row(hit), html: hit.html as string };
  if (o.count === false) return sim;
  countUse(sim.id);
  return { ...sim, uses: sim.uses + 1 };
}

/** The library without the HTML (for listings). */
export function listSimulations(o: { lang?: string; limit?: number } = {}): SimulationRow[] {
  const d = db();
  const limit = Math.min(1000, o.limit ?? 200);
  return ((o.lang
    ? d.prepare(`SELECT ${COLS} FROM simulations WHERE lang = ? ORDER BY uses DESC, id DESC LIMIT ?`).all(o.lang, limit)
    : d.prepare(`SELECT ${COLS} FROM simulations ORDER BY uses DESC, id DESC LIMIT ?`).all(limit)) as unknown as Raw[]).map(row);
}

/** How many simulations the library holds. */
export function countSimulations(): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM simulations').get() as { n: number }).n;
}
