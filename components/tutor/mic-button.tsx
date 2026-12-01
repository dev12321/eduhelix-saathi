'use client';
import { Hand, Hourglass, Mic } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { LevelMeter } from '@/lib/client/meter';
import type { UiStrings } from '@/lib/client/i18n';
import { ringGeometry } from '@/lib/client/ring';

export type UiState = 'idle' | 'listening' | 'thinking' | 'speaking';

/** The big haldi mic, with a live level ring drawn while listening. */
export function MicButton({ state, meter, onPress, t }: { state: UiState; meter: LevelMeter; onPress: () => void; t: UiStrings }) {
  const label = { idle: t.micStart, listening: t.micStop, thinking: t.micThinking, speaking: t.micInterrupt }[state];
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const c = canvas.current, b = button.current;
    if (!c || !b || state !== 'listening') {
      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const g = c.getContext('2d');
    if (!g) return;
    // Measured once per listening turn (and on resize), never per frame.
    const color = getComputedStyle(document.documentElement).getPropertyValue('--margin').trim() || '#E2574C';
    let geo = ringGeometry(1, 1), css = 0, dpr = 1;
    const measure = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      css = c.clientWidth;
      const px = Math.max(1, Math.round(css * dpr));
      if (c.width !== px || c.height !== px) { c.width = px; c.height = px; }
      geo = ringGeometry(css, b.offsetWidth);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(c);
    ro?.observe(b);
    const n = 36;
    let raf = 0;
    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, css, css);
      const cx = css / 2, cy = css / 2;
      g.strokeStyle = color;
      g.lineWidth = geo.width;
      g.lineCap = 'round';
      const bars = meter.bars(n);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        const r1 = geo.r0 + geo.base + bars[i] * geo.span;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * geo.r0, cy + Math.sin(a) * geo.r0);
        g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); };
  }, [state, meter]);

  return (
    <div className="mic-wrap">
      <canvas ref={canvas} className="wave" aria-hidden="true" />
      {/* The mic itself says whose turn it is: red to speak, white "stop" while Saathi talks, grey while thinking. */}
      <button ref={button} className="mic" data-state={state} type="button" aria-label={label} onClick={onPress} disabled={state === 'thinking'}>
        {state === 'speaking' ? <Hand size={40} strokeWidth={2.2} aria-hidden="true" />
          : state === 'thinking' ? <Hourglass size={36} strokeWidth={2.2} aria-hidden="true" />
          : <Mic size={46} strokeWidth={2.2} aria-hidden="true" />}
      </button>
    </div>
  );
}
