'use client';
import { Mic } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { LevelMeter } from '@/lib/client/meter';
import type { UiStrings } from '@/lib/client/i18n';

export type UiState = 'idle' | 'listening' | 'thinking' | 'speaking';

/** The big haldi mic, with a live level ring drawn while listening. */
export function MicButton({ state, meter, onPress, t }: { state: UiState; meter: LevelMeter; onPress: () => void; t: UiStrings }) {
  const label = { idle: t.micStart, listening: t.micStop, thinking: t.micThinking, speaking: t.micInterrupt }[state];
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    let raf = 0;
    const draw = () => {
      const W = c.width, H = c.height, cx = W / 2, cy = H / 2, n = 36;
      g.clearRect(0, 0, W, H);
      if (state === 'listening') {
        const color = getComputedStyle(document.documentElement).getPropertyValue('--margin').trim() || '#E2574C';
        const bars = meter.bars(n);
        g.strokeStyle = color;
        g.lineWidth = 4;
        g.lineCap = 'round';
        bars.forEach((v, i) => {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          const r0 = 64, r1 = r0 + 6 + v * 46;
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          g.stroke();
        });
        raf = requestAnimationFrame(draw);
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [state, meter]);

  return (
    <div className="mic-wrap">
      <canvas ref={canvas} className="wave" width={240} height={240} aria-hidden="true" />
      <button className="mic" type="button" aria-label={label} onClick={onPress} disabled={state === 'thinking'}>
        <Mic size={46} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}
