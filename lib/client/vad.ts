// Energy-based voice activity detection for server speech-to-text: decides when
// the child has finished speaking, and when a shy child needs reassurance.
export type VadState = 'waiting' | 'speaking' | 'end' | 'shy' | 'give-up';

export function createVad({ silenceMs = 1500, shyMs = 7000, threshold = 0.04 } = {}) {
  let start: number | null = null;
  let spoke = false;
  let lastLoud = 0;
  let shyFired = false;
  return {
    push(rms: number, now: number): VadState {
      if (start === null) start = now;
      if (rms >= threshold) {
        spoke = true;
        lastLoud = now;
        return 'speaking';
      }
      if (spoke) return now - lastLoud >= silenceMs ? 'end' : 'speaking';
      const waited = now - start;
      if (waited >= shyMs * 2) return 'give-up';
      if (waited >= shyMs && !shyFired) { shyFired = true; return 'shy'; }
      return 'waiting';
    },
  };
}
