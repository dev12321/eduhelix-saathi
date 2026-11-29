// Progress store: every session (first name, language, lessons, stars, doubts for
// the teacher) is saved in the database (lib/server/db.ts). An old
// DATA_DIR/sessions.json from before the database is imported once.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, db } from '@/lib/server/db';
import type { Session } from './types';

const imported = new Set<string>();

/** One-time import of the pre-database JSON file (renamed afterwards, never deleted). */
function importLegacy(): void {
  const dir = dataDir();
  if (imported.has(dir)) return;
  imported.add(dir);
  const file = path.join(dir, 'sessions.json');
  if (!fs.existsSync(file)) return;
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8')) as Session[];
    for (const s of list) if (s && s.id) write({ ...s, demo: s.demo ?? false, lessons: s.lessons ?? [], unsure: s.unsure ?? [] } as Session, true);
    fs.renameSync(file, file + '.imported');
  } catch (err) {
    console.warn('[store] could not import sessions.json:', (err as Error).message);
  }
}

function write(s: Session, keepExisting = false): void {
  const sql = keepExisting
    ? 'INSERT OR IGNORE INTO sessions (id, name, lang, demo, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    : `INSERT INTO sessions (id, name, lang, demo, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, lang = excluded.lang, demo = excluded.demo, data = excluded.data, updated_at = excluded.updated_at`;
  db().prepare(sql).run(s.id, s.name ?? null, s.lang ?? null, s.demo ? 1 : 0, JSON.stringify(s), s.updatedAt || new Date().toISOString());
}

const parse = (row: { data: string } | undefined): Session | undefined => {
  if (!row) return undefined;
  const s = JSON.parse(row.data) as Session;
  return { ...s, demo: s.demo ?? false };
};

export function getSession(id: string): Session | undefined {
  importLegacy();
  return parse(db().prepare('SELECT data FROM sessions WHERE id = ?').get(id) as { data: string } | undefined);
}

export function putSession(s: Session): void {
  importLegacy();
  write(s);
}

/** Recent sessions (the parent page groups them by child). */
export function allSessions(limit = 5000): Session[] {
  importLegacy();
  const rows = db().prepare('SELECT data FROM sessions ORDER BY updated_at DESC LIMIT ?').all(limit) as { data: string }[];
  return rows.map((r) => parse(r) as Session).reverse();
}
