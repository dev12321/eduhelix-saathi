import { describe, expect, test } from 'vitest';
import { noKeysNotice } from '@/lib/client/no-keys';

const caps = (llm: string, stt: string, tts: string) => ({
  llm: { active: llm, providers: [] }, stt: { active: stt, providers: [] }, tts: { active: tts, providers: [] },
}) as never;

describe('the "no keys" notice', () => {
  test('shown when no AI key is set (server or your own), with what is missing', () => {
    expect(noKeysNotice(caps('offline', 'browser', 'browser'))).toEqual({ ai: true, voice: true });
    expect(noKeysNotice(caps('offline', 'sarvam', 'elevenlabs'))).toEqual({ ai: true, voice: false });
  });
  test('hidden when an AI key is set, or before the status is known', () => {
    expect(noKeysNotice(caps('anthropic', 'browser', 'browser'))).toBeNull();
    expect(noKeysNotice(undefined)).toBeNull();
  });
});
