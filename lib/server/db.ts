// Saathi's database: one SQLite file (DATA_DIR/saathi.db) using Node's built-in
// node:sqlite, so there are no native packages to build in Docker. It holds the
// children's progress (sessions) and the library of AI-drawn simulations.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS: string[] = [
  // 1: sessions (progress) and the simulation library
  `CREATE TABLE IF NOT EXISTS sessions (
     id TEXT PRIMARY KEY,
     name TEXT,
     lang TEXT,
     demo INTEGER NOT NULL DEFAULT 0,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS sessions_name ON sessions(name);
   CREATE INDEX IF NOT EXISTS sessions_updated ON sessions(updated_at);
   CREATE TABLE IF NOT EXISTS simulations (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     lang TEXT NOT NULL,
     title TEXT NOT NULL,
     idea TEXT NOT NULL,
     words TEXT NOT NULL,
     html TEXT NOT NULL,
     provider TEXT,
     bytes INTEGER NOT NULL,
     uses INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL,
     last_used_at TEXT
   );
   CREATE INDEX IF NOT EXISTS simulations_lang ON simulations(lang);`,
  // 2: searchable, editable library (description, tags, meaning vector, versions)
  `ALTER TABLE simulations ADD COLUMN description TEXT NOT NULL DEFAULT '';
   ALTER TABLE simulations ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE simulations ADD COLUMN embedding TEXT;
   ALTER TABLE simulations ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
   ALTER TABLE simulations ADD COLUMN updated_at TEXT;
   CREATE TABLE IF NOT EXISTS simulation_versions (
     sim_id INTEGER NOT NULL,
     version INTEGER NOT NULL,
     title TEXT NOT NULL,
     description TEXT NOT NULL,
     tags TEXT NOT NULL,
     html TEXT NOT NULL,
     note TEXT,
     created_at TEXT NOT NULL,
     PRIMARY KEY (sim_id, version)
   );
   INSERT OR IGNORE INTO simulation_versions (sim_id, version, title, description, tags, html, note, created_at)
     SELECT id, 1, title, '', '[]', html, 'first drawing', created_at FROM simulations;`,
  // 3: site-wide settings set by a teacher (which AI model talks and which draws)
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );`,
];

const g = globalThis as unknown as { __saathiDb?: { db: DatabaseSync; file: string } };

export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), 'data');
}

/** The open database for the current DATA_DIR (reopened if DATA_DIR changed, e.g. in tests). */
export function db(): DatabaseSync {
  const file = path.join(dataDir(), 'saathi.db');
  if (g.__saathiDb && g.__saathiDb.file === file) return g.__saathiDb.db;
  closeDb();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;');
  const version = (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    d.exec('BEGIN');
    try {
      d.exec(MIGRATIONS[v]);
      d.exec(`PRAGMA user_version = ${v + 1}`);
      d.exec('COMMIT');
    } catch (err) {
      d.exec('ROLLBACK');
      throw err;
    }
  }
  g.__saathiDb = { db: d, file };
  return d;
}

export function closeDb(): void {
  if (!g.__saathiDb) return;
  try { g.__saathiDb.db.close(); } catch { /* already closed */ }
  g.__saathiDb = undefined;
}
