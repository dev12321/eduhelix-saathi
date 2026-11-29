// Lessons for AI-offered options, written in the background as soon as the
// options are shown, so tapping or saying one starts the lesson without
// another wait. Per session (and so per user's keys), short-lived, bounded.
import type { Clarify, Lesson } from '@/lib/engine/types';

type Result = Lesson | Clarify | null;
const TTL_MS = 10 * 60_000;
const MAX = 300;
const cache = new Map<string, { at: number; p: Promise<Result> }>();

export const prefetchKey = (sessionId: string, lang: string, title: string) => `${sessionId}|${lang}|${title}`;

export function remember(key: string, p: Promise<Result>, now = Date.now()): void {
  if (cache.has(key)) return;
  cache.set(key, { at: now, p: p.catch(() => null) });
  if (cache.size > MAX) {
    for (const [k, v] of cache) if (now - v.at > TTL_MS) cache.delete(k);
    while (cache.size > MAX) cache.delete(cache.keys().next().value as string);
  }
}

export const has = (key: string): boolean => cache.has(key);

/** The prefetched lesson (possibly still being written), once; undefined if none. */
export function take(key: string, now = Date.now()): Promise<Result> | undefined {
  const e = cache.get(key);
  cache.delete(key);
  return e && now - e.at <= TTL_MS ? e.p : undefined;
}
