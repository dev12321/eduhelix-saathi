import { describe, expect, test } from 'vitest';
import { charsAt, evenTimes, revealed } from '@/lib/client/typewriter';

describe('typewriter in step with the voice', () => {
  test('counts the characters already spoken', () => {
    const t = [0, 0.1, 0.2, 0.5, 0.9];
    expect(charsAt(t, -1)).toBe(0);
    expect(charsAt(t, 0)).toBe(1);
    expect(charsAt(t, 0.3)).toBe(3);
    expect(charsAt(t, 5)).toBe(5);
  });
  test('without times, characters are spread evenly over the audio', () => {
    evenTimes(4, 2).forEach((x, i) => expect(x).toBeCloseTo([0, 0.475, 0.95, 1.425][i]));
  });
  test('shows whole words: the word being spoken appears at once', () => {
    expect(revealed('Hello there Riya', 0)).toBe('');
    expect(revealed('Hello there Riya', 1)).toBe('Hello');
    expect(revealed('Hello there Riya', 7)).toBe('Hello there');
    expect(revealed('Hello there Riya', 13)).toBe('Hello there Riya');
  });
});
