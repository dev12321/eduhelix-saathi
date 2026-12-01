// "Your turn": a soft two-note chime and a short buzz when Saathi hands the turn to
// the child, so a child who is not looking at the screen knows to speak.
let ctx: AudioContext | null = null;

export function playTurnChime(): void {
  try {
    const AC = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      ctx ??= new AC();
      const now = ctx.currentTime;
      [660, 880].forEach((hz, i) => {
        const o = ctx!.createOscillator(), g = ctx!.createGain();
        o.type = 'sine'; o.frequency.value = hz;
        const t0 = now + i * 0.12;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g).connect(ctx!.destination);
        o.start(t0); o.stop(t0 + 0.18);
      });
    }
    (navigator as Navigator & { vibrate?: (p: number) => boolean }).vibrate?.(35);
  } catch { /* no audio: the red mic still shows it */ }
}
