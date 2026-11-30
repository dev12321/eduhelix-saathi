// The typewriter that follows Saathi's voice: how many characters of the line
// have been spoken at a given moment of the audio.

/** Characters whose start time is at or before `t` (times are sorted, in seconds). */
export function charsAt(times: number[], t: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Even spacing over the audio, for a voice that gives no per-character times. */
export function evenTimes(length: number, duration: number): number[] {
  const d = Number.isFinite(duration) && duration > 0 ? duration * 0.95 : length / 15;
  return Array.from({ length }, (_, i) => (i / Math.max(1, length)) * d);
}

/** The visible part of a line: whole words only, so a word never appears letter by letter mid-sound. */
export function revealed(text: string, n: number): string {
  if (n >= text.length) return text;
  if (n <= 0) return '';
  const cut = text.lastIndexOf(' ', n);
  // Show the word being spoken as soon as it starts.
  const end = text.indexOf(' ', n);
  return text.slice(0, end < 0 ? text.length : end) || text.slice(0, Math.max(cut, 0));
}
