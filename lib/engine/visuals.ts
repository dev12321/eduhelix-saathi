// Visual explainers: small declarative specs that the client renders as animated,
// interactive pictures (a roti cut into slices, a 10×10 percent grid, …).
// AI-made lessons pick from the same set, so the model never sends markup or code:
// parseVisual() accepts only these kinds and clamps every number and string.

export type Visual =
  | { kind: 'fraction'; parts: number; shaded: number; shape: 'roti' | 'pizza' | 'bar' }
  | { kind: 'percent'; shaded: number }
  | { kind: 'area'; w: number; h: number; unit: string }
  | { kind: 'share'; total: number; groups: number; emoji: string }
  | { kind: 'number-line'; min: number; max: number; marks: { value: number; label: string }[] }
  | { kind: 'flow'; steps: { emoji: string; label: string }[] }
  | { kind: 'slide'; surfaces: { label: string; emoji: string; friction: number }[] }
  /** Anything else: Claude draws an interactive diagram on the fly from this idea. */
  /** fallback: a built-in picture shown when the diagram can't be drawn (no AI key, failure). */
  | { kind: 'custom'; idea: string; caption?: string; fallback?: Exclude<Visual, { kind: 'custom' }>; /** Set by the server: this simulation's id in the library. */ simId?: number };

export const VISUAL_KINDS = ['fraction', 'percent', 'area', 'share', 'number-line', 'flow', 'slide', 'custom'] as const;

import { truncate } from './text';
import type { Answer } from './types';

type Obj = Record<string, unknown>;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const int = (x: number, lo: number, hi: number) => clamp(Math.round(x), lo, hi);
// Cut by graphemes, so an Indic letter never loses its vowel sign or virama.
const text = (x: unknown, max: number, fallback = ''): string =>
  typeof x === 'string' ? truncate(x.replace(/[<>{}]/g, '').trim(), max) || fallback : fallback;
const emoji = (x: unknown, fallback: string): string => {
  const s = typeof x === 'string' ? x.trim() : '';
  return s && [...s].length <= 4 && !/[<>{}a-z0-9]/i.test(s) ? s : fallback;
};

export function parseVisual(v: unknown): Visual | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Obj;
  switch (x.kind) {
    case 'fraction': {
      if (!isNum(x.parts) || !isNum(x.shaded)) return null;
      const parts = int(x.parts, 1, 12);
      const shape = x.shape === 'roti' || x.shape === 'pizza' ? x.shape : 'bar';
      return { kind: 'fraction', parts, shaded: int(x.shaded, 0, parts), shape };
    }
    case 'percent':
      return isNum(x.shaded) ? { kind: 'percent', shaded: int(x.shaded, 0, 100) } : null;
    case 'area':
      if (!isNum(x.w) || !isNum(x.h)) return null;
      return { kind: 'area', w: int(x.w, 1, 10), h: int(x.h, 1, 10), unit: text(x.unit, 4, 'm') };
    case 'share': {
      if (!isNum(x.total) || !isNum(x.groups)) return null;
      const total = int(x.total, 1, 24);
      return { kind: 'share', total, groups: int(x.groups, 1, Math.min(12, total)), emoji: emoji(x.emoji, '🍬') };
    }
    case 'number-line': {
      if (!isNum(x.min) || !isNum(x.max) || x.max <= x.min || !Array.isArray(x.marks)) return null;
      const { min, max } = x;
      const marks = (x.marks as Obj[])
        .filter((m) => m && isNum(m.value))
        .slice(0, 6)
        .map((m) => ({ value: clamp(m.value as number, min, max), label: text(m.label, 12) }));
      return marks.length ? { kind: 'number-line', min, max, marks } : null;
    }
    case 'flow': {
      if (!Array.isArray(x.steps)) return null;
      const steps = (x.steps as Obj[]).filter((s) => s && typeof s === 'object').slice(0, 5)
        .map((s) => ({ emoji: emoji(s.emoji, '•'), label: text(s.label, 24) }))
        .filter((s) => s.label);
      return steps.length >= 2 ? { kind: 'flow', steps } : null;
    }
    case 'slide': {
      if (!Array.isArray(x.surfaces)) return null;
      const surfaces = (x.surfaces as Obj[]).filter((s) => s && isNum(s.friction)).slice(0, 4)
        .map((s) => ({ label: text(s.label, 16, 'surface'), emoji: emoji(s.emoji, '▭'), friction: clamp(s.friction as number, 0, 1) }));
      return surfaces.length >= 2 ? { kind: 'slide', surfaces } : null;
    }
    case 'custom': {
      // idea: the drawing instruction for the diagram model (may be English, never shown);
      // caption: one short line for the child, in the lesson's language.
      const idea = text(x.idea, 400);
      const caption = text(x.caption, 140);
      const fb = x.fallback ? parseVisual(x.fallback) : null;
      const fallback = fb && fb.kind !== 'custom' ? fb : null;
      return idea ? { kind: 'custom', idea, ...(caption ? { caption } : {}), ...(fallback ? { fallback } : {}) } : null;
    }
    default:
      return null;
  }
}

/** Drawing limits parseVisual clamps to. */
export const VISUAL_LIMITS = { fractionParts: 12, areaSide: 10, shareTotal: 24, shareGroups: 12 } as const;

/**
 * Why a visual would be drawn wrong, or null if it is fine: a number outside the
 * drawing limits (parseVisual would clamp it, e.g. a 12x5 room drawn 10x5), or a
 * picture that does not match the question's answer. Lessons drop such visuals
 * rather than show a wrong picture.
 */
export function checkVisual(v: unknown, answer?: Answer): string | null {
  if (!v || typeof v !== 'object') return 'not a visual';
  const x = v as Obj;
  const over = (name: string, val: unknown, lo: number, hi: number) =>
    isNum(val) && (val < lo || val > hi) ? `${name} ${val} is outside ${lo}-${hi}` : null;
  let why: string | null = null;
  switch (x.kind) {
    case 'fraction': why = over('parts', x.parts, 1, VISUAL_LIMITS.fractionParts) || (isNum(x.parts) ? over('shaded', x.shaded, 0, x.parts) : null); break;
    case 'percent': why = over('shaded', x.shaded, 0, 100); break;
    case 'area': why = over('w', x.w, 1, VISUAL_LIMITS.areaSide) || over('h', x.h, 1, VISUAL_LIMITS.areaSide); break;
    case 'share': why = over('total', x.total, 1, VISUAL_LIMITS.shareTotal) || over('groups', x.groups, 1, VISUAL_LIMITS.shareGroups); break;
    case 'number-line':
      if (isNum(x.min) && isNum(x.max) && Array.isArray(x.marks)) {
        const bad = (x.marks as Obj[]).find((m) => m && isNum(m.value) && ((m.value as number) < (x.min as number) || (m.value as number) > (x.max as number)));
        if (bad) why = `mark ${bad.value} is outside ${x.min}-${x.max}`;
      }
      break;
    default: break;
  }
  if (why || !parseVisual(v)) return why || 'not a valid visual';
  if (answer?.kind === 'number' && x.kind === 'area' && (x.w as number) * (x.h as number) !== answer.value) return `area ${x.w}x${x.h} does not match the answer ${answer.value}`;
  if (answer?.kind === 'fraction' && x.kind === 'fraction' && (x.shaded as number) * answer.d !== answer.n * (x.parts as number)) return `fraction ${x.shaded}/${x.parts} does not match the answer ${answer.n}/${answer.d}`;
  return null;
}

/** Describes the visual kinds for the LLM prompt. */
export const VISUAL_PROMPT = `"visual": ONE picture that makes the idea visible. Choose by subject:
 MATHS: {"kind":"fraction","parts":N,"shaded":K,"shape":"roti"|"pizza"|"bar"} | {"kind":"percent","shaded":0-100} (a 10x10 grid) |
   {"kind":"area","w":1-10,"h":1-10,"unit":"m"} (unit squares) | {"kind":"share","total":N,"groups":G,"emoji":"🍬"} (sharing equally) |
   {"kind":"number-line","min":A,"max":B,"marks":[{"value":X,"label":"short"}]}
 SCIENCE (plants, the human body and its systems such as digestion or breathing, light, sound, forces and motion, electricity,
   magnets, the water cycle, states of matter, the earth and solar system, anything physical that happens or moves):
   {"kind":"custom","idea":"...","caption":"..."}: an ANIMATED SIMULATION of the real thing, drawn as a scene, not a flowchart.
   "idea" (English, for the artist): the scene, what moves, and the control the child uses. Example for photosynthesis:
   "A plant in soil under the sun: light rays travel from the sun to the leaves, water rises from the roots up the stem, CO2 bubbles
   drift into the leaves and O2 bubbles float out, the leaf glows as glucose is made; a sunlight slider changes how fast it all happens."
   "caption": one short sentence for the child about what to try, in the SAME language and script as the lesson.
 Only for friction on different surfaces: {"kind":"slide","surfaces":[{"label":"ice","emoji":"🧊","friction":0.1}, ... 2 to 4]}.
 Only for an abstract sequence with nothing physical to draw: {"kind":"flow","steps":[{"emoji":"☀️","label":"2-3 words"}, ... 2 to 5]}.
Each question may also have its own "visual" in the same format.`;
