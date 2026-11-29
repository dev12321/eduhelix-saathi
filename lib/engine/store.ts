// Session store: in memory, mirrored to a JSON file so the parent page survives
// restarts. Only the child's first name and lesson results are kept.
import fs from 'node:fs';
import path from 'node:path';
import type { Session } from './types';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'sessions.json');

// Survive Next.js dev hot reloads by keeping the map on globalThis.
const g = globalThis as unknown as { __saathiSessions?: Map<string, Session>; __saathiSaveTimer?: NodeJS.Timeout };
const sessions: Map<string, Session> = g.__saathiSessions ?? (g.__saathiSessions = load());

function load(): Map<string, Session> {
  const map = new Map<string, Session>();
  try {
    const list = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Session[];
    for (const s of list) map.set(s.id, { ...s, demo: s.demo ?? false });
  } catch { /* first run or unreadable file: start empty */ }
  return map;
}

function save() {
  clearTimeout(g.__saathiSaveTimer);
  g.__saathiSaveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const list = [...sessions.values()].slice(-500);
      fs.writeFileSync(FILE + '.tmp', JSON.stringify(list));
      fs.renameSync(FILE + '.tmp', FILE);
    } catch (err) {
      console.warn('[store] could not save:', (err as Error).message);
    }
  }, 300);
}

export const getSession = (id: string): Session | undefined => sessions.get(id);
export const putSession = (s: Session): void => { sessions.set(s.id, s); save(); };
export const allSessions = (): Session[] => [...sessions.values()];
