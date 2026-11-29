import { describe, expect, test } from 'vitest';
import { toHeaders, type ByokSettings } from '@/lib/client/keys';
import { createVad } from '@/lib/client/vad';
import { chooseInputMode } from '@/lib/client/input-mode';

describe('toHeaders', () => {
  test('maps keys, choices and voice to x-saathi headers and drops blanks', () => {
    const s: ByokSettings = {
      keys: { anthropic: 'a-key', sarvam: '  ', elevenlabs: 'e-key' },
      choice: { llm: 'anthropic', stt: 'auto', tts: '' },
      voiceId: 'v123',
      remember: false,
    };
    expect(toHeaders(s)).toEqual({
      'x-saathi-key-anthropic': 'a-key',
      'x-saathi-key-elevenlabs': 'e-key',
      'x-saathi-provider-llm': 'anthropic',
      'x-saathi-voice': 'v123',
    });
  });
  test('empty settings give no headers', () => {
    expect(toHeaders({ keys: {}, choice: {}, remember: false })).toEqual({});
  });
});

describe('createVad', () => {
  const run = (frames: [number, number][]) => {
    const v = createVad({ silenceMs: 1500, shyMs: 7000, threshold: 0.05 });
    return frames.map(([rms, t]) => v.push(rms, t));
  };
  test('speech then 1.5 s of quiet ends the utterance', () => {
    const out = run([[0, 0], [0.2, 500], [0.2, 900], [0.01, 1000], [0.01, 2000], [0.01, 2450]]);
    expect(out).toEqual(['waiting', 'speaking', 'speaking', 'speaking', 'speaking', 'end']);
  });
  test('a short pause does not end it', () => {
    const out = run([[0.2, 0], [0.01, 1000], [0.2, 2000], [0.01, 3000]]);
    expect(out).not.toContain('end');
  });
  test('shy child: reassure once at 7 s, give up at 14 s', () => {
    const out = run([[0, 0], [0, 7000], [0, 7100], [0, 14000]]);
    expect(out).toEqual(['waiting', 'shy', 'waiting', 'give-up']);
  });
});

describe('chooseInputMode', () => {
  const base = { hasWebSpeech: true, hasMediaRecorder: true, serverStt: true, sttFailed: false };
  test('server STT when available', () => expect(chooseInputMode(base)).toBe('server'));
  test('browser after a server failure', () => expect(chooseInputMode({ ...base, sttFailed: true })).toBe('browser'));
  test('browser when no MediaRecorder', () => expect(chooseInputMode({ ...base, hasMediaRecorder: false })).toBe('browser'));
  test('browser when no server STT', () => expect(chooseInputMode({ ...base, serverStt: false })).toBe('browser'));
  test('type when nothing can listen', () => expect(chooseInputMode({ hasWebSpeech: false, hasMediaRecorder: true, serverStt: false, sttFailed: false })).toBe('type'));
  test('type when server failed and no Web Speech', () => expect(chooseInputMode({ ...base, hasWebSpeech: false, sttFailed: true })).toBe('type'));
});
