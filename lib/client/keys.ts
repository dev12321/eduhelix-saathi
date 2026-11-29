// Bring-your-own-key settings, kept in this browser only: sessionStorage by
// default, localStorage when "Remember on this device" is ticked.
import type { Kind, ProviderId } from '@/lib/plugins/types';

export interface ByokSettings {
  keys: Partial<Record<ProviderId, string>>;
  choice: Partial<Record<Kind, string>>;
  voiceId?: string;
  remember: boolean;
}

const STORE_KEY = 'saathi.byok';
export const EMPTY_SETTINGS: ByokSettings = { keys: {}, choice: {}, remember: false };

export function toHeaders(s: ByokSettings): Record<string, string> {
  const h: Record<string, string> = {};
  for (const [id, v] of Object.entries(s.keys)) if (v && v.trim()) h[`x-saathi-key-${id}`] = v.trim();
  for (const [k, v] of Object.entries(s.choice)) if (v && v !== 'auto') h[`x-saathi-provider-${k}`] = v;
  if (s.voiceId && s.voiceId.trim()) h['x-saathi-voice'] = s.voiceId.trim();
  return h;
}

function read(storage: () => Storage): ByokSettings | null {
  try {
    const raw = storage().getItem(STORE_KEY);
    return raw ? { ...EMPTY_SETTINGS, ...(JSON.parse(raw) as ByokSettings) } : null;
  } catch {
    return null;
  }
}

export function loadSettings(): ByokSettings {
  return read(() => window.sessionStorage) || read(() => window.localStorage) || { ...EMPTY_SETTINGS };
}

export function saveSettings(s: ByokSettings): void {
  clearSettings();
  try {
    (s.remember ? window.localStorage : window.sessionStorage).setItem(STORE_KEY, JSON.stringify(s));
  } catch { /* storage blocked: settings last for this page only */ }
}

export function clearSettings(): void {
  for (const get of [() => window.sessionStorage, () => window.localStorage]) {
    try { get().removeItem(STORE_KEY); } catch { /* ignore */ }
  }
}
