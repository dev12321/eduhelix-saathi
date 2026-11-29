// Browser speech recognition helpers and voice activity detection with a
// calibrated noise floor.
import { describe, expect, test } from 'vitest';
import { collectTranscript, heardInput, recognitionErrorKind } from '@/lib/client/recognition';

describe('mic ring geometry', () => {
  test('starts outside the actual button and stays inside the canvas, at desktop and phone sizes', () => {
    for (const [canvas, mic] of [[176, 108], [129, 80]]) {
      const g = ringGeometry(canvas, mic);
      expect(g.r0).toBeGreaterThan(mic / 2);
      expect(g.r0 + g.base + g.span).toBeLessThanOrEqual(canvas / 2);
    }
  });
});

describe('heardInput', () => {
  test('unknown confidence (null) is sent without a confidence field', () => {
    expect(heardInput({ text: 'aadha', confidence: null })).toEqual({ text: 'aadha' });
    expect('confidence' in heardInput({ text: 'aadha', confidence: null })).toBe(false);
  });
  test('a known confidence is sent as is', () => {
    expect(heardInput({ text: 'aadha', confidence: 0.4 })).toEqual({ text: 'aadha', confidence: 0.4 });
  });
});
import { createVad } from '@/lib/client/vad';
import { ringGeometry } from '@/lib/client/ring';

type R = { isFinal: boolean; 0: { transcript: string; confidence: number } };
const r = (transcript: string, isFinal: boolean, confidence = 0.9): R => ({ isFinal, 0: { transcript, confidence } });

describe('collectTranscript', () => {
  test('desktop: joins every final result once, plus the current interim', () => {
    const out = collectTranscript([r('fraction', true), r('kya hota', true), r('hai', false)], false);
    expect(out).toEqual({ final: 'fraction kya hota', text: 'fraction kya hota hai', confidence: 0.9 });
  });
  test('Android: finals repeat the whole phrase, so only the latest final counts', () => {
    const out = collectTranscript([r('fraction', true, 0.8), r('fraction kya', true, 0.7), r('fraction kya hota hai', true, 0.6)], true);
    expect(out.final).toBe('fraction kya hota hai');
    expect(out.text).toBe('fraction kya hota hai');
    expect(out.confidence).toBe(0.6);
  });
  test('zero confidence (Chrome often reports 0) is unknown, not zero', () => {
    expect(collectTranscript([r('haan', true, 0)], false).confidence).toBeNull();
  });
});

describe('recognitionErrorKind', () => {
  test('maps recogniser errors to what the child should be told', () => {
    expect(recognitionErrorKind('not-allowed')).toBe('no-permission');
    expect(recognitionErrorKind('service-not-allowed')).toBe('no-permission');
    expect(recognitionErrorKind('audio-capture')).toBe('no-mic');
    expect(recognitionErrorKind('language-not-supported')).toBe('language');
    expect(recognitionErrorKind('no-speech')).toBe('no-speech');
    expect(recognitionErrorKind('network')).toBe('network');
  });
  test('our own stop() is not an error', () => {
    expect(recognitionErrorKind('aborted')).toBeNull();
  });
});

describe('VAD noise-floor calibration', () => {
  const frames = (rms: number, from: number, to: number, step = 100): [number, number][] =>
    Array.from({ length: Math.floor((to - from) / step) }, (_, i) => [rms, from + i * step]);
  const run = (fs: [number, number][], o = {}) => { const v = createVad({ silenceMs: 1500, shyMs: 7000, ...o }); return fs.map(([x, t]) => v.push(x, t)); };

  test('a noisy room (floor 0.06, above the old fixed 0.04) is not mistaken for speech', () => {
    const out = run(frames(0.06, 0, 3000));
    expect(out).not.toContain('speaking');
  });
  test('speech well above a noisy floor is heard, and the room noise after it ends the turn', () => {
    const out = run([...frames(0.06, 0, 600), ...frames(0.25, 600, 1500), ...frames(0.06, 1500, 3200)]);
    expect(out).toContain('speaking');
    expect(out.at(-1)).toBe('end');
  });
  test('a quiet mic (speech at 0.02, below the old 0.04) is still heard over a near-silent floor', () => {
    const out = run([...frames(0.002, 0, 600), ...frames(0.02, 600, 1500), ...frames(0.002, 1500, 3200)]);
    expect(out).toContain('speaking');
    expect(out.at(-1)).toBe('end');
  });
  test('a child who starts talking at once (no quiet lead-in) is still heard', () => {
    const out = run([...frames(0.2, 0, 1200), ...frames(0.004, 1200, 3000)]);
    expect(out).toContain('speaking');
    expect(out.at(-1)).toBe('end');
  });
});
