// Simple in-memory, per-IP, fixed-window rate limits for the routes that can spend
// a provider's credit. One process only (fine for the single docker container);
// a multi-instance deployment would need a shared store.
//   RATE_LIMIT_TURN / _STT / _TTS / _VISUAL : requests per window per IP (0 = off)
//   RATE_LIMIT_WINDOW_MS                    : window length (default 60000)
//   RATE_LIMIT_IP_HEADER                    : a header set by a trusted proxy that holds the client IP
//                                             (e.g. cf-connecting-ip behind a Cloudflare tunnel)
//   TRUST_PROXY_HOPS                        : reverse proxies in front of Saathi that append to
//                                             X-Forwarded-For. Default 0: X-Forwarded-For is NOT trusted
//                                             (Next.js keeps a client-sent one), all clients share a bucket.
import type { Env } from '@/lib/plugins/config';
import { json } from './run-plugin';

export type Limited = 'turn' | 'stt' | 'tts' | 'visual';
/** Per IP per minute. A whole class usually shares one school IP, so these are generous. */
export const DEFAULT_LIMITS: Record<Limited, number> = { turn: 300, stt: 300, tts: 600, visual: 30 };
const DEFAULTS = DEFAULT_LIMITS;
const MAX_BUCKETS = 10_000;

const buckets = new Map<string, { start: number; count: number }>();
export const resetRateLimits = () => buckets.clear();

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : d;
};

/** The client's address. X-Forwarded-For entries left of our own proxies can be forged, so count from the right. */
export function clientIp(req: Request, env: Env = process.env): string {
  const named = (env.RATE_LIMIT_IP_HEADER || '').trim().toLowerCase();
  if (named) {
    const v = req.headers.get(named)?.split(',')[0].trim();
    if (v) return v;
  }
  const hops = Math.floor(num(env.TRUST_PROXY_HOPS, 0));
  if (hops > 0) {
    // Each trusted proxy appends the address it saw; the client is `hops` entries from the right.
    const xff = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[Math.max(0, xff.length - hops)];
  }
  // No trusted proxy: a client can write any X-Forwarded-For, so it can't pick its own bucket.
  return 'direct';
}

export function checkRate(route: Limited, req: Request, env: Env = process.env, now = Date.now()): { ok: boolean; retryAfter: number } {
  const limit = num(env[`RATE_LIMIT_${route.toUpperCase()}`], DEFAULTS[route]);
  if (limit === 0) return { ok: true, retryAfter: 0 };
  const windowMs = Math.max(1000, num(env.RATE_LIMIT_WINDOW_MS, 60_000));
  const id = `${route}|${clientIp(req, env)}`;
  let b = buckets.get(id);
  if (!b || now - b.start >= windowMs) {
    b = { start: now, count: 0 };
    buckets.delete(id);
    buckets.set(id, b);
    if (buckets.size > MAX_BUCKETS) {
      for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
      while (buckets.size > MAX_BUCKETS) buckets.delete(buckets.keys().next().value as string);
    }
  }
  b.count += 1;
  return b.count <= limit ? { ok: true, retryAfter: 0 } : { ok: false, retryAfter: Math.max(1, Math.ceil((b.start + windowMs - now) / 1000)) };
}

/** A 429 response when this request is over its limit, else null. */
export function rateLimited(route: Limited, req: Request): Response | null {
  const r = checkRate(route, req);
  return r.ok ? null : json({ error: 'rate-limited', retryAfter: r.retryAfter }, 429, { 'retry-after': String(r.retryAfter) });
}
