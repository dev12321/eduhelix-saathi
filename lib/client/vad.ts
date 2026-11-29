// Energy-based voice activity detection for server speech-to-text: decides when
// the child has finished speaking, and when a shy child needs reassurance.
//
// The threshold is not fixed: the first ~0.4 s measures the room's noise floor,
// and speech is anything clearly above it. The floor keeps adapting (slowly,
// only on quiet frames) while the child has not spoken. Pass `threshold` to fix it.
export type VadState = 'waiting' | 'speaking' | 'end' | 'shy' | 'give-up';

export interface VadOptions {
  silenceMs?: number;
  shyMs?: number;
  /** Fixed RMS threshold (skips calibration). */
  threshold?: number;
  calibrateMs?: number;
  /** Speech must be this many times the noise floor… */
  ratio?: number;
  /** …and at least this much above it… */
  margin?: number;
  /** …and never below this absolute level. */
  minThreshold?: number;
}

export function createVad({ silenceMs = 1500, shyMs = 7000, threshold, calibrateMs = 400, ratio = 3, margin = 0.008, minThreshold = 0.008 }: VadOptions = {}) {
  let start: number | null = null;
  let spoke = false;
  let lastLoud = 0;
  let shyFired = false;
  const calib: number[] = [];
  let floor: number | null = null;

  const level = () => (threshold !== undefined ? threshold : Math.max(minThreshold, (floor ?? 0) * ratio, (floor ?? 0) + margin));

  return {
    /** The current threshold (for debugging). */
    get threshold(): number { return level(); },
    push(rms: number, now: number): VadState {
      if (start === null) start = now;
      if (threshold === undefined && floor === null) {
        const obviousSpeech = rms >= 0.1;
        if (!obviousSpeech) calib.push(rms);
        // Still measuring, unless the child starts talking at once.
        if (now - start < calibrateMs && !obviousSpeech) return 'waiting';
        // Floor = a low percentile of the quiet frames; none yet means "assume a quiet room".
        const sorted = [...calib].sort((a, b) => a - b);
        floor = sorted.length ? sorted[Math.floor(sorted.length * 0.3)] : 0.003;
      }
      const loud = rms >= level();
      if (loud) {
        spoke = true;
        lastLoud = now;
        return 'speaking';
      }
      if (spoke) return now - lastLoud >= silenceMs ? 'end' : 'speaking';
      if (threshold === undefined && floor !== null) floor = floor * 0.95 + rms * 0.05;
      const waited = now - start;
      if (waited >= shyMs * 2) return 'give-up';
      if (waited >= shyMs && !shyFired) { shyFired = true; return 'shy'; }
      return 'waiting';
    },
  };
}
