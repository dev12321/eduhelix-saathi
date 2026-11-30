// When Saathi runs without an AI key (a fresh `docker compose up`), it falls back to
// its built-in offline tutor and the browser's voice. That works, but it is not the
// real experience, so the tutor screen says so plainly (see NoKeysNotice).
import type { CapabilityInfo } from '@/lib/plugins/registry';
import type { Kind } from '@/lib/plugins/types';

export interface NoKeys { ai: boolean; voice: boolean }

/** What runs in basic mode, or null when an AI key is set (or the status is unknown). */
export function noKeysNotice(caps: Record<Kind, CapabilityInfo> | undefined): NoKeys | null {
  if (!caps || caps.llm.active !== 'offline') return null;
  return { ai: true, voice: caps.tts.active === 'browser' || caps.stt.active === 'browser' };
}
