// Turns a provider's error reply into one reason. Each provider signals the same
// problem differently: Gemini answers a bad key with 400, ElevenLabs answers an
// empty quota with 401, OpenAI uses 429 for both rate limits and an empty account.
import type { FailReason, ProviderId } from './types';

const has = (body: string, re: RegExp) => re.test(body);

function generic(status: number, body: string): FailReason {
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'quota';
  if (status === 429) return has(body, /quota|insufficient|billing|credit/i) ? 'quota' : 'rate';
  if (status === 408) return 'timeout';
  if (status >= 500) return 'server';
  return 'bad-request';
}

const RULES: Record<ProviderId, (status: number, body: string) => FailReason | undefined> = {
  anthropic: (status, body) => {
    if (status === 529) return 'server'; // overloaded
    if (has(body, /credit balance|billing/i)) return 'quota';
    return undefined;
  },
  openai: (status, body) => {
    if (has(body, /insufficient_quota|billing_hard_limit/i)) return 'quota';
    if (has(body, /invalid_api_key|incorrect api key/i)) return 'auth';
    return undefined;
  },
  gemini: (status, body) => {
    if (has(body, /API key not valid|API_KEY_INVALID|API key expired|PERMISSION_DENIED/i)) return 'auth';
    if (status === 429 || has(body, /RESOURCE_EXHAUSTED/)) return has(body, /quota/i) ? 'quota' : 'rate';
    return undefined;
  },
  elevenlabs: (status, body) => {
    if (has(body, /quota_exceeded|insufficient|credits|payment_required/i)) return 'quota';
    if (has(body, /detected_unusual_activity|too_many_concurrent|system_busy/i)) return 'rate';
    if (has(body, /invalid_api_key|needs_authorization|missing_permissions/i)) return 'auth';
    return undefined;
  },
  sarvam: (_status, body) => {
    if (has(body, /quota|credits|insufficient/i)) return 'quota';
    return undefined;
  },
};

export function classify(provider: ProviderId, status: number, body: string): FailReason {
  return RULES[provider](status, body) ?? generic(status, body);
}

// Anything that looks like a credential, in case a provider echoes one back.
const TOKENISH = /\b(?:sk-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+\S+)/g;

/** A short, single-line, key-free slice of an error body, safe to log. */
export function excerpt(body: string, secrets: (string | undefined)[], max = 200): string {
  let out = String(body || '');
  for (const s of secrets) if (s) out = out.split(s).join('[key]');
  return out.replace(TOKENISH, '[key]').replace(/\s+/g, ' ').trim().slice(0, max);
}
