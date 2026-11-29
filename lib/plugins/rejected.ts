// Remembers, in memory only, which keys a provider has rejected, so /api/status
// can say "key rejected" and auto mode stops trying them. Only a one-way hash of
// each key is kept; the key itself is never stored, logged or written to disk.
import crypto from 'node:crypto';
import type { ProviderId } from './types';

const TTL_MS = 60 * 60 * 1000;
const MAX = 1000;
const seen = new Map<string, number>(); // fingerprint -> when it was rejected

/** A short one-way fingerprint of a key, for in-memory lookups (never reversible). */
export const fingerprint = (provider: string, key: string) => crypto.createHash('sha256').update(`${provider}\0${key}`).digest('hex').slice(0, 32);

export function markRejected(provider: ProviderId, key: string): void {
  seen.delete(fingerprint(provider, key));
  seen.set(fingerprint(provider, key), Date.now());
  while (seen.size > MAX) seen.delete(seen.keys().next().value as string);
}

export function isRejected(provider: ProviderId, key: string): boolean {
  const fp = fingerprint(provider, key);
  const at = seen.get(fp);
  if (at === undefined) return false;
  if (Date.now() - at > TTL_MS) { seen.delete(fp); return false; }
  return true;
}

export const clearRejected = () => seen.clear();
