// Browser voice helpers: how a line is cut into utterances, which installed
// voice reads it, and how long an utterance may take before we move on.
import { describe, expect, test } from 'vitest';
import { chooseVoice, splitSentences, utteranceTimeoutMs, type VoiceLike } from '@/lib/client/speech-text';

describe('splitSentences', () => {
  test('splits on sentence punctuation followed by a space or the end', () => {
    expect(splitSentences('Shabaash! Ab agla sawal. Kya tum taiyaar ho?')).toEqual(['Shabaash!', 'Ab agla sawal.', 'Kya tum taiyaar ho?']);
  });
  test('never breaks decimals', () => {
    expect(splitSentences('Aadha matlab 0.5 hota hai. Aur 2.75 bhi ek number hai.')).toEqual(['Aadha matlab 0.5 hota hai.', 'Aur 2.75 bhi ek number hai.']);
  });
  test('Devanagari danda ends a sentence', () => {
    expect(splitSentences('यह आधा है। अब बताओ।')).toEqual(['यह आधा है।', 'अब बताओ।']);
  });
  test('text without punctuation is one part; blanks are dropped', () => {
    expect(splitSentences('bas itna')).toEqual(['bas itna']);
    expect(splitSentences('  ')).toEqual([]);
  });
  test('a very long sentence is cut at commas so Chrome does not drop it', () => {
    const long = Array.from({ length: 12 }, (_, i) => `yeh hissa number ${i} hai`).join(', ') + '.';
    const parts = splitSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(long);
  });
});

describe('chooseVoice', () => {
  const v = (lang: string, name = lang, local = true): VoiceLike => ({ lang, name, localService: local, default: false });
  const voices = [v('en-US'), v('en-IN', 'English India'), v('hi-IN', 'Hindi'), v('hi-IN', 'Hindi 2'), v('ta_IN', 'Tamil'), v('mr-IN', 'Marathi')];

  test('exact bcp47 match, with Android-style underscores', () => {
    expect(chooseVoice(voices, 'ta')?.name).toBe('Tamil');
    expect(chooseVoice(voices, 'mr')?.name).toBe('Marathi');
  });
  test('Hinglish (Roman) is read by a Hindi voice, then Indian English', () => {
    expect(chooseVoice(voices, 'hi')?.name).toBe('Hindi');
    expect(chooseVoice([v('en-IN', 'English India'), v('en-US')], 'hi')?.name).toBe('English India');
  });
  test('same language in another region is fine', () => {
    expect(chooseVoice([v('bn-BD', 'Bangla BD'), v('hi-IN')], 'bn')?.name).toBe('Bangla BD');
  });
  test('never hands another script to a Hindi voice', () => {
    expect(chooseVoice([v('hi-IN'), v('en-IN')], 'ta')).toBeNull();
    expect(chooseVoice([v('hi-IN'), v('en-IN')], 'bn')).toBeNull();
    expect(chooseVoice([v('hi-IN'), v('en-IN')], 'gu')).toBeNull();
  });
  test('Marathi may use a Hindi voice (same Devanagari script) when no Marathi voice exists', () => {
    expect(chooseVoice([v('hi-IN', 'Hindi'), v('en-IN')], 'mr')?.name).toBe('Hindi');
  });
  test('English prefers Indian English', () => {
    expect(chooseVoice(voices, 'en')?.name).toBe('English India');
  });
  test('no voices: null (the caller sets u.lang so the browser can still pick one)', () => {
    expect(chooseVoice([], 'hi')).toBeNull();
  });
  test('the child in a demo gets a different voice of the same language when there is one', () => {
    expect(chooseVoice(voices, 'hi', 'child')?.name).toBe('Hindi 2');
    expect(chooseVoice(voices, 'ta', 'child')?.name).toBe('Tamil');
  });
});

describe('utteranceTimeoutMs', () => {
  test('grows with text length and shrinks with a faster rate, with a floor', () => {
    expect(utteranceTimeoutMs('ok', 1)).toBeGreaterThanOrEqual(4000);
    expect(utteranceTimeoutMs('a'.repeat(200), 1)).toBeGreaterThan(utteranceTimeoutMs('a'.repeat(50), 1));
    expect(utteranceTimeoutMs('a'.repeat(200), 0.5)).toBeGreaterThan(utteranceTimeoutMs('a'.repeat(200), 1));
  });
});
