// "What I learned today": each topic the child finishes adds a few short lines the
// child can read out at home. Kept on this device only.
import type { Lang } from '@/lib/engine/types';

export interface Learned { day: string; title: string; lines: string[]; lang: Lang; at: string }
const KEY = 'saathi-learned';
const MAX = 60;

/** The local calendar day, e.g. "2026-12-01". */
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function all(): Learned[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.title === 'string' && Array.isArray(x.lines)) : [];
  } catch { return []; }
}

export function learnedToday(now = new Date()): Learned[] {
  const day = dayOf(now);
  return all().filter((x) => x.day === day);
}

export function addLearned(title: string, lines: string[], lang: Lang, now = new Date()): Learned[] {
  if (!lines.length) return learnedToday(now);
  const item: Learned = { day: dayOf(now), title, lines: lines.slice(0, 3), lang, at: now.toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify([...all(), item].slice(-MAX))); } catch { /* storage blocked */ }
  return learnedToday(now);
}
