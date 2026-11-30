// Site-wide AI settings, chosen by a teacher on /settings: which model talks with
// the children (chat) and which draws simulations (sim), each with a thinking
// effort. Stored in the database (so they survive restarts and the R2 backup);
// read on every model call, from a small in-process cache.
import { cleanRolePick, ROLE_DEFAULTS, type ModelRole, type RolePick } from '@/lib/plugins/llm/choices';
import { db } from './db';

export type AiSettings = Record<ModelRole, RolePick>;
const KEY = 'ai';

const g = globalThis as unknown as { __saathiAi?: { file: string; value: AiSettings } };
const fileKey = () => process.env.DATA_DIR || '';

const clean = (x: Partial<Record<ModelRole, unknown>> | null | undefined): AiSettings => ({
  chat: cleanRolePick('chat', x?.chat as RolePick | undefined),
  sim: cleanRolePick('sim', x?.sim as RolePick | undefined),
});

/** The current settings (defaults where none were saved). Never throws. */
export function getAiSettings(): AiSettings {
  if (g.__saathiAi && g.__saathiAi.file === fileKey()) return g.__saathiAi.value;
  let value: AiSettings = { ...ROLE_DEFAULTS };
  try {
    const row = db().prepare('SELECT value FROM settings WHERE key = ?').get(KEY) as { value: string } | undefined;
    if (row) value = clean(JSON.parse(row.value));
  } catch { /* unreadable: defaults */ }
  g.__saathiAi = { file: fileKey(), value };
  return value;
}

/** Saves the settings (unknown values become defaults) and returns what was stored. */
export function saveAiSettings(input: Partial<Record<ModelRole, unknown>>): AiSettings {
  const value = clean({ ...getAiSettings(), ...input });
  db().prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(KEY, JSON.stringify(value), new Date().toISOString());
  g.__saathiAi = { file: fileKey(), value };
  return value;
}

export const resetAiSettingsCache = () => { g.__saathiAi = undefined; };
