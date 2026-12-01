'use client';
// Animated, interactive pictures for each lesson. The spec comes from the lesson
// (offline or AI-made) and is validated on the server; this file only draws it.
// Every interaction is a real button or slider with a label, and motion is off
// under prefers-reduced-motion.
import { motion, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Lang } from '@/lib/engine/types';
import type { Visual } from '@/lib/engine/visuals';
import type { ByokSettings } from '@/lib/client/keys';
import { customCaption, visualToShow } from './caption';
import { visual as visualApi } from '@/lib/client/api';
import { buildSandboxDoc, diagramHeight, SIM_THEME } from '@/lib/client/sandbox';
import { LANGUAGES } from '@/lib/lang/registry';
import type { UiStrings } from '@/lib/client/i18n';

const INK = 'var(--ink)';
const HALDI = 'var(--haldi)';
const SOFT = 'var(--ink-soft)';
const PAPER = 'var(--card)';

export interface VisualContext { title: string | null; explain: string; lang: Lang; settings: ByokSettings; t: UiStrings }

export function VisualExplainer({ visual, context }: { visual: Visual | null; context: VisualContext }) {
  if (!visual) return null;
  // Remount when the spec changes so each question's picture animates in fresh.
  const key = JSON.stringify(visual);
  return <Figure key={key} visual={visual} context={context} />;
}

/** The picture card, with a button that fills the screen with it (a class change: the frame is never reloaded). */
function Figure({ visual, context }: { visual: Visual; context: VisualContext }) {
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('visual-open');
    return () => { document.removeEventListener('keydown', onKey); document.documentElement.classList.remove('visual-open'); };
  }, [big]);
  const label = big ? context.t.shrink : context.t.expand;
  return (
    <figure className={`visual${big ? ' big' : ''}`}>
      <button type="button" className="visual-size" aria-label={label} title={label} aria-pressed={big} onClick={() => setBig((b) => !b)}>
        {big ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}<span>{label}</span>
      </button>
      <Picture visual={visual} context={context} />
    </figure>
  );
}

function Picture({ visual, context }: { visual: Visual; context: VisualContext }) {
  switch (visual.kind) {
    case 'fraction': return <Fraction v={visual} t={context.t} />;
    case 'percent': return <Percent v={visual} t={context.t} />;
    case 'area': return <Area v={visual} t={context.t} />;
    case 'share': return <Share v={visual} t={context.t} />;
    case 'number-line': return <NumberLine v={visual} t={context.t} />;
    case 'flow': return <Flow v={visual} t={context.t} />;
    case 'slide': return <Slide v={visual} t={context.t} />;
    case 'custom': return <Custom v={visual} context={context} />;
    default: return null;
  }
}

// ---------- fraction: tap slices of a roti, pizza or bar ----------

function Fraction({ v, t }: { v: Extract<Visual, { kind: 'fraction' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [on, setOn] = useState<boolean[]>(() => Array.from({ length: v.parts }, (_, i) => i < v.shaded));
  const n = on.filter(Boolean).length;
  const toggle = (i: number) => setOn((a) => a.map((x, j) => (j === i ? !x : x)));
  // Unshaded parts stay pale; shaded parts are bright haldi so 2/4 reads at a glance.
  const fill = v.shape === 'pizza' ? '#FBE7C2' : v.shape === 'roti' ? '#F5E6C8' : PAPER;
  const shadedFill = v.shape === 'pizza' ? '#E8743B' : HALDI;

  return (
    <>
      {v.shape === 'bar' ? (
        <svg viewBox="0 0 320 70" className="visual-svg" role="group" aria-label={t.fractionCaption(n, v.parts)}>
          {on.map((x, i) => {
            const w = 300 / v.parts;
            return (
              <motion.rect key={i} x={10 + i * w} y={10} width={w - 4} height={50} rx={6}
                fill={x ? shadedFill : PAPER} stroke={INK} strokeWidth={2.5}
                initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : i * 0.05 }}
                role="button" tabIndex={0} aria-pressed={x} aria-label={t.fractionPart(i + 1)}
                onClick={() => toggle(i)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle(i))}
                style={{ cursor: 'pointer' }} />
            );
          })}
        </svg>
      ) : (
        <svg viewBox="-110 -110 220 220" className="visual-svg round" role="group" aria-label={t.fractionCaption(n, v.parts)}>
          <circle r={100} fill={fill} stroke={INK} strokeWidth={3} />
          {v.shape === 'roti' ? [[-40, -30], [35, -45], [10, 40], [-50, 35], [55, 20]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={6} fill="#B8823A" opacity={0.55} />) : null}
          {on.map((x, i) => {
            const a0 = (i / v.parts) * Math.PI * 2 - Math.PI / 2;
            const a1 = ((i + 1) / v.parts) * Math.PI * 2 - Math.PI / 2;
            const large = v.parts === 1 ? 1 : 0;
            const d = v.parts === 1
              ? 'M 0 -96 A 96 96 0 1 1 -0.01 -96 Z'
              : `M 0 0 L ${96 * Math.cos(a0)} ${96 * Math.sin(a0)} A 96 96 0 ${large} 1 ${96 * Math.cos(a1)} ${96 * Math.sin(a1)} Z`;
            const mid = (a0 + a1) / 2;
            return (
              <motion.path key={i} d={d} fill={x ? shadedFill : 'transparent'} fillOpacity={x ? 0.85 : 0} stroke={INK} strokeWidth={2.5}
                animate={{ x: x ? Math.cos(mid) * 6 : 0, y: x ? Math.sin(mid) * 6 : 0 }}
                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 18 }}
                role="button" tabIndex={0} aria-pressed={x} aria-label={t.fractionPart(i + 1)}
                onClick={() => toggle(i)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle(i))}
                style={{ cursor: 'pointer' }} />
            );
          })}
        </svg>
      )}
      <figcaption>
        <span className="visual-big" aria-live="polite">{n}/{v.parts}</span>
        <span>{t.fractionCaption(n, v.parts)}</span>
      </figcaption>
    </>
  );
}

// ---------- percent: a 10×10 grid with a slider ----------

function Percent({ v, t }: { v: Extract<Visual, { kind: 'percent' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [p, setP] = useState(v.shaded);
  const id = useId();
  return (
    <>
      <svg viewBox="0 0 210 210" className="visual-svg square" role="img" aria-label={`${p}%`}>
        {Array.from({ length: 100 }, (_, i) => (
          <motion.rect key={i} x={5 + (i % 10) * 20} y={5 + Math.floor(i / 10) * 20} width={17} height={17} rx={3}
            stroke={INK} strokeWidth={1.2}
            animate={{ fill: i < p ? 'var(--haldi)' : 'var(--card)' }}
            transition={{ duration: reduce ? 0 : 0.15, delay: reduce ? 0 : (i % 10) * 0.01 }} />
        ))}
      </svg>
      <figcaption>
        <span className="visual-big" aria-live="polite">{p}%</span>
        <label htmlFor={id}>{t.percentCaption(p)}</label>
        <input id={id} type="range" min={0} max={100} value={p} onChange={(e) => setP(Number(e.target.value))} />
      </figcaption>
    </>
  );
}

// ---------- area: unit squares with width and height sliders ----------

function Area({ v, t }: { v: Extract<Visual, { kind: 'area' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(v.w);
  const [h, setH] = useState(v.h);
  const idw = useId(), idh = useId();
  const cell = 22;
  return (
    <>
      <svg viewBox={`0 0 ${10 * cell + 40} ${10 * cell + 30}`} className="visual-svg square" role="img" aria-label={`${t.width} ${w} × ${t.height} ${h} = ${w * h}`}>
        {Array.from({ length: w * h }, (_, i) => (
          <motion.rect key={`${w}-${i}`} x={30 + (i % w) * cell} y={8 + Math.floor(i / w) * cell} width={cell - 3} height={cell - 3} rx={3}
            fill="var(--haldi)" stroke={INK} strokeWidth={1.2}
            initial={reduce ? false : { scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: reduce ? 0 : i * 0.012 }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        ))}
        <text x={30 + (w * cell) / 2} y={h * cell + 24} textAnchor="middle" fill={INK} fontSize={13} fontWeight={700}>{w} {v.unit}</text>
        <text x={18} y={8 + (h * cell) / 2} textAnchor="middle" fill={INK} fontSize={13} fontWeight={700} transform={`rotate(-90 18 ${8 + (h * cell) / 2})`}>{h} {v.unit}</text>
      </svg>
      <figcaption>
        <span className="visual-big" aria-live="polite">{w} × {h} = {w * h}</span>
        <label htmlFor={idw}>{t.width} {w}</label>
        <input id={idw} type="range" min={1} max={10} value={w} onChange={(e) => setW(Number(e.target.value))} />
        <label htmlFor={idh}>{t.height} {h}</label>
        <input id={idh} type="range" min={1} max={10} value={h} onChange={(e) => setH(Number(e.target.value))} />
      </figcaption>
    </>
  );
}

// ---------- share: things dealt out to children, equal or not ----------

function Share({ v, t }: { v: Extract<Visual, { kind: 'share' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [g, setG] = useState(v.groups);
  const equal = v.total % g === 0;
  const per = Math.floor(v.total / g);
  const left = v.total % g;
  const groups = Array.from({ length: g }, (_, i) => Array.from({ length: per }, (_, j) => i * per + j));
  return (
    <>
      <div className="share" role="img" aria-label={`${t.shareKids}: ${g}. ${equal ? t.shareEqual(per) : t.shareLeft(left)}`}>
        {groups.map((items, i) => (
          <div className="share-group" key={`${g}-${i}`}>
            <span aria-hidden="true">🧒</span>
            <div>{items.map((k) => (
              <motion.span key={k} className="share-item" initial={reduce ? false : { y: -24, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                transition={{ delay: reduce ? 0 : (k % per) * 0.12 + i * 0.05 }}>{v.emoji}</motion.span>
            ))}</div>
          </div>
        ))}
        {left ? <div className="share-left">{t.leftOver}: {Array.from({ length: left }, (_, i) => <span key={i}>{v.emoji}</span>)}</div> : null}
      </div>
      <figcaption>
        <span className="visual-big" aria-live="polite">{equal ? t.shareEqual(per) : t.shareLeft(left)}</span>
        <span>{t.shareAsk(v.total)} {v.emoji}</span>
        <span className="visual-steps" role="group" aria-label={t.shareKids}>
          {[1, 2, 3, 4, 5, 6].filter((n) => n <= v.total).map((n) => (
            <button key={n} type="button" className="btn ghost" aria-pressed={g === n} onClick={() => setG(n)}>{n}</button>
          ))}
        </span>
      </figcaption>
    </>
  );
}

// ---------- number line ----------

function NumberLine({ v, t }: { v: Extract<Visual, { kind: 'number-line' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const x = (n: number) => 20 + ((n - v.min) / (v.max - v.min)) * 280;
  return (
    <>
      <svg viewBox="0 0 320 90" className="visual-svg" role="img" aria-label={`${v.min} … ${v.max}: ${v.marks.map((m) => m.label || m.value).join(', ')}. ${t.numberLine}`}>
        <line x1={20} x2={300} y1={50} y2={50} stroke={INK} strokeWidth={3} strokeLinecap="round" />
        {[v.min, v.max].map((n) => (
          <g key={n}><line x1={x(n)} x2={x(n)} y1={42} y2={58} stroke={INK} strokeWidth={3} /><text x={x(n)} y={78} textAnchor="middle" fill={SOFT} fontSize={13}>{n}</text></g>
        ))}
        {v.marks.map((m, i) => (
          <motion.g key={i} initial={reduce ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.2 + i * 0.25 }}>
            <circle cx={x(m.value)} cy={50} r={8} fill={HALDI} stroke={INK} strokeWidth={2} />
            <text x={x(m.value)} y={28} textAnchor="middle" fill={INK} fontSize={15} fontWeight={700}>{m.label || m.value}</text>
          </motion.g>
        ))}
      </svg>
      <figcaption><span>{t.numberLine}</span></figcaption>
    </>
  );
}

// ---------- flow: an animated process, step by step ----------

function Flow({ v, t }: { v: Extract<Visual, { kind: 'flow' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? v.steps.length - 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setStep((s) => (s + 1) % (v.steps.length + 1)), 1100);
    return () => clearInterval(t);
  }, [reduce, v.steps.length]);
  return (
    <>
      <ol className="flow" aria-label={t.steps}>
        {v.steps.map((s, i) => (
          <li key={i} className="flow-step">
            <motion.button type="button" className="flow-node" aria-current={i === step ? 'step' : undefined}
              onClick={() => setStep(i)}
              animate={{ scale: i === step ? 1.12 : 1, opacity: i <= step || reduce ? 1 : 0.45 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
              <span className="flow-emoji" aria-hidden="true">{s.emoji}</span>
              <span>{s.label}</span>
            </motion.button>
            {i < v.steps.length - 1 ? <span className="flow-arrow" aria-hidden="true" data-on={i < step}>→</span> : null}
          </li>
        ))}
      </ol>
      <figcaption><span>{t.flowTap}</span></figcaption>
    </>
  );
}

// ---------- slide: a block sliding on surfaces with different friction ----------

function Slide({ v, t }: { v: Extract<Visual, { kind: 'slide' }>; t: UiStrings }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [run, setRun] = useState(0);
  const s = v.surfaces[i];
  // Same push on every surface: less friction, further slide.
  const distance = useMemo(() => 40 + (1 - s.friction) * 220, [s.friction]);
  return (
    <>
      <svg viewBox="0 0 320 110" className="visual-svg" role="img" aria-label={`${s.label}: ${s.friction < 0.2 ? t.slideFar : s.friction < 0.5 ? t.slideSome : t.slideStop}`}>
        <rect x={0} y={74} width={320} height={22} rx={4} fill={s.friction < 0.2 ? '#CFE8F7' : s.friction < 0.5 ? '#D8B98A' : '#B5654A'} stroke={INK} strokeWidth={2} />
        {s.friction >= 0.5 ? Array.from({ length: 30 }, (_, k) => <line key={k} x1={k * 11 + 3} x2={k * 11 + 7} y1={78} y2={90} stroke={INK} strokeWidth={1} opacity={0.4} />) : null}
        <motion.g key={`${i}-${run}`} initial={{ x: 0 }} animate={{ x: reduce ? distance : distance }}
          transition={reduce ? { duration: 0 } : { duration: 0.6 + (1 - s.friction) * 1.2, ease: [0.15, 0.7, 0.3, 1] }}>
          <rect x={8} y={44} width={40} height={30} rx={5} fill={HALDI} stroke={INK} strokeWidth={2.5} />
          <text x={28} y={64} textAnchor="middle" fontSize={14} aria-hidden="true">📦</text>
        </motion.g>
      </svg>
      <figcaption>
        <span className="visual-big" aria-live="polite">{s.emoji} {s.label}: {s.friction < 0.2 ? t.slideFar : s.friction < 0.5 ? t.slideSome : t.slideStop}</span>
        <span className="visual-steps" role="group" aria-label={t.surface}>
          {v.surfaces.map((x, k) => (
            <button key={k} type="button" className="btn ghost" aria-pressed={k === i} onClick={() => { setI(k); setRun((r) => r + 1); }}>{x.emoji} {x.label}</button>
          ))}
        </span>
      </figcaption>
    </>
  );
}

// ---------- custom: drawn by the AI on the fly, run in a locked-down sandbox ----------

function Custom({ v, context }: { v: Extract<Visual, { kind: 'custom' }>; context: VisualContext }) {
  const [state, setState] = useState<{ html?: string; failed?: boolean }>({});
  const { title, explain, lang, settings, t } = context;
  useEffect(() => {
    const ctrl = new AbortController();
    // A rich simulation can take a minute or two: the server draws it in the background
    // (often started when the lesson began) and this waits for it, showing the pencil meanwhile.
    visualApi({ idea: v.idea, title, explain, lang, simId: v.simId }, settings, { signal: ctrl.signal })
      .then((html) => { if (!ctrl.signal.aborted) setState(html ? { html } : { failed: true }); });
    return () => ctrl.abort();
    // Settings and text are read once per idea; a new idea remounts this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.idea, v.simId]);

  const doc = useMemo(() => {
    if (!state.html || typeof window === 'undefined') return '';
    // Always light paper: the drawings use fixed light colours (see SIM_THEME).
    return buildSandboxDoc(state.html, {
      ...SIM_THEME,
      font: LANGUAGES[lang]?.font,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.html]);

  // The sandboxed document reports its content height; only messages from this frame count.
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const h = diagramHeight(e.data);
      if (h) setHeight(h);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  if (state.failed) {
    // No AI key or the drawing failed: show the built-in picture, if the lesson has one.
    const fb = visualToShow(v, true);
    return fb ? <Picture visual={fb} context={context} /> : null;
  }
  return (
    <>
      {doc ? (
        <iframe ref={frame} className="visual-frame" title={t.diagramTitle(customCaption(v) || t.drawing)} sandbox="allow-scripts" srcDoc={doc} referrerPolicy="no-referrer" loading="lazy"
          style={height ? { height, aspectRatio: 'auto' } : undefined} />
      ) : (
        <div className="visual-drawing" role="status"><span aria-hidden="true">✏️</span> {t.drawing}</div>
      )}
      {customCaption(v) ? <figcaption><span>{customCaption(v)}</span></figcaption> : null}
    </>
  );
}
