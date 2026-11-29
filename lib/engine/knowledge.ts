// Offline lesson bank: Class 6-8 maths and science (NCERT topics).
//
// This file is language-neutral: per topic it holds the subject, emoji, pictures
// and, per question, how the answer is checked. Every word a child hears or reads
// (title, explanation, questions, hints, word answers, picture labels) comes from
// the locale (lib/locales/<lang>.ts, `topics`). lessonFor(id, lang) merges the two.
//
// Answer kinds:
//   number   { value, pick: 'last'|'first' }  the spoken number to compare
//   fraction { n, d, pick }                   equal fractions also count (2/4 == 1/2)
//   yesno    { value: true|false }
//   words    {}                               accept / reject words come from the locale
//
// Picture labels are label ids ('ice', 'rub-hands'); the locale's topics[id].labels
// gives the words (falling back to English, then Hinglish, then the id).
import { getLocale } from '@/lib/locales';
import { TOPIC_IDS, type TopicId, type TopicText } from '@/lib/locales/types';
import { DEFAULT_LANG, type LangCode } from '@/lib/lang/registry';
import type { Answer, Lesson, Question } from './types';
import type { Visual } from './visuals';

type AnswerData = Exclude<Answer, { kind: 'words' }> | { kind: 'words' };

export interface QuestionData {
  answer: AnswerData;
  visual?: Visual;
  /** Difficulty 1-3; "harder" is said only when the next question's level is higher. */
  level: number;
}

export interface TopicData {
  id: TopicId;
  subject: 'Maths' | 'Science';
  emoji: string;
  visual: Visual;
  questions: [QuestionData, QuestionData, QuestionData];
}

const flow = (...steps: [string, string][]): Visual => ({ kind: 'flow', steps: steps.map(([emoji, label]) => ({ emoji, label })) });

export const TOPIC_DATA: Record<TopicId, TopicData> = {
  fractions: {
    id: 'fractions', subject: 'Maths', emoji: '🫓',
    visual: { kind: 'fraction', parts: 4, shaded: 1, shape: 'roti' },
    questions: [
      { level: 1, answer: { kind: 'fraction', n: 2, d: 4 }, visual: { kind: 'fraction', parts: 4, shaded: 2, shape: 'roti' } },
      { level: 2, answer: { kind: 'fraction', n: 3, d: 8 }, visual: { kind: 'fraction', parts: 8, shaded: 3, shape: 'pizza' } },
      { level: 3, answer: { kind: 'fraction', n: 1, d: 2, pick: 'first' }, visual: { kind: 'number-line', min: 0, max: 1, marks: [{ value: 0.25, label: '1/4' }, { value: 0.5, label: '1/2' }] } },
    ],
  },
  friction: {
    id: 'friction', subject: 'Science', emoji: '👟',
    visual: { kind: 'slide', surfaces: [{ label: 'ice', emoji: '🧊', friction: 0.08 }, { label: 'floor', emoji: '🟫', friction: 0.35 }, { label: 'rug', emoji: '🧶', friction: 0.8 }] },
    questions: [
      { level: 1, answer: { kind: 'words' } },
      { level: 2, answer: { kind: 'words' }, visual: flow(['🙌', 'rub-hands'], ['🔥', 'friction'], ['♨️', 'heat']) },
      { level: 3, answer: { kind: 'words' }, visual: flow(['🚲', 'press-brake'], ['🛞', 'wheel-rubs'], ['🛑', 'cycle-stops']) },
    ],
  },
  photosynthesis: {
    id: 'photosynthesis', subject: 'Science', emoji: '🌱',
    // Drawn as a live simulation when an AI tutor is available; the flow chart without one.
    visual: {
      kind: 'custom',
      idea: 'A green plant in soil under a bright sun: light rays travel from the sun to the leaves, water drops rise from the roots up the stem, CO2 bubbles drift from the air into the leaves and O2 bubbles float out of them, and the leaves glow as glucose is made. A sunlight slider changes how fast everything moves and how many O2 bubbles come out; at zero sunlight it stops. Tapping the sun, a leaf, the roots or a bubble shows its name.',
      fallback: flow(['☀️', 'sunlight'], ['💧', 'water'], ['💨', 'co2'], ['🍃', 'leaf'], ['🍬', 'glucose']) as Extract<Visual, { kind: 'flow' }>,
    },
    questions: [
      { level: 1, answer: { kind: 'words' } },
      { level: 2, answer: { kind: 'words' } },
      { level: 3, answer: { kind: 'words' } },
    ],
  },
  percentage: {
    id: 'percentage', subject: 'Maths', emoji: '💯',
    visual: { kind: 'percent', shaded: 50 },
    questions: [
      { level: 1, answer: { kind: 'number', value: 30 }, visual: { kind: 'percent', shaded: 30 } },
      { level: 2, answer: { kind: 'number', value: 10 }, visual: { kind: 'percent', shaded: 10 } },
      { level: 3, answer: { kind: 'number', value: 100 } },
    ],
  },
  area: {
    id: 'area', subject: 'Maths', emoji: '🍫',
    visual: { kind: 'area', w: 4, h: 3, unit: 'm' },
    questions: [
      { level: 1, answer: { kind: 'number', value: 10 }, visual: { kind: 'area', w: 5, h: 2, unit: 'm' } },
      { level: 2, answer: { kind: 'number', value: 24 }, visual: { kind: 'area', w: 6, h: 4, unit: 'm' } },
      { level: 3, answer: { kind: 'number', value: 49 }, visual: { kind: 'area', w: 7, h: 7, unit: 'cm' } },
    ],
  },
  prime: {
    id: 'prime', subject: 'Maths', emoji: '🍬',
    visual: { kind: 'share', total: 6, groups: 2, emoji: '🟠' },
    questions: [
      { level: 1, answer: { kind: 'yesno', value: true }, visual: { kind: 'share', total: 5, groups: 2, emoji: '🟠' } },
      { level: 2, answer: { kind: 'yesno', value: false }, visual: { kind: 'share', total: 9, groups: 3, emoji: '🟠' } },
      { level: 3, answer: { kind: 'number', value: 2, pick: 'first' } },
    ],
  },
};

const uniq = (a: string[]) => [...new Set(a)];

/** Picture labels in this language (label ids replaced by words). */
function localiseVisual(v: Visual | undefined, labels: (id: string) => string): Visual | undefined {
  if (!v) return undefined;
  switch (v.kind) {
    case 'flow': return { ...v, steps: v.steps.map((s) => ({ ...s, label: labels(s.label) })) };
    case 'custom': return v.fallback ? { ...v, fallback: localiseVisual(v.fallback, labels) as typeof v.fallback } : v;
    case 'slide': return { ...v, surfaces: v.surfaces.map((s) => ({ ...s, label: labels(s.label) })) };
    case 'number-line': return { ...v, marks: v.marks.map((m) => ({ ...m, label: labels(m.label) })) };
    default: return { ...v };
  }
}

function build(id: TopicId, lang: LangCode): Lesson {
  const data = TOPIC_DATA[id];
  const L = getLocale(lang), en = getLocale('en'), hi = getLocale(DEFAULT_LANG);
  const T: TopicText = L.topics[id];
  const E: TopicText = en.topics[id];
  const labels = (key: string) => T.labels?.[key] ?? E.labels?.[key] ?? hi.topics[id].labels?.[key] ?? key;
  const questions: Question[] = data.questions.map((d, i) => {
    const qt = T.questions[i], qe = E.questions[i];
    const answer: Answer = d.answer.kind === 'words'
      ? { kind: 'words', accept: uniq([...(qt.accept || []), ...(qe.accept || [])]), reject: uniq([...(qt.reject || []), ...(qe.reject || [])]) }
      : d.answer;
    return { q: qt.q, say: qt.say, hint: qt.hint, answer, visual: localiseVisual(d.visual, labels), level: d.level };
  });
  return {
    id,
    title: T.title,
    titleHi: T.altTitle,
    titleEn: E.title,
    subject: data.subject,
    emoji: data.emoji,
    // Children say the English term in every language.
    keywords: uniq([...T.keywords, ...E.keywords]),
    explain: T.explain,
    explainAlt: T.explainAlt,
    questions,
    next: T.next,
    source: 'offline',
    visual: localiseVisual(data.visual, labels),
  };
}

const built = new Map<LangCode, Lesson[]>();

/** All offline lessons, in this language. */
export function lessonsFor(lang: LangCode = DEFAULT_LANG): Lesson[] {
  let list = built.get(lang);
  if (!list) { list = TOPIC_IDS.map((id) => build(id, lang)); built.set(lang, list); }
  return list;
}

export function lessonFor(id: string, lang: LangCode = DEFAULT_LANG): Lesson | undefined {
  return lessonsFor(lang).find((l) => l.id === id);
}

/** The offline lessons in Hinglish (kept for callers that predate languages, e.g. /api/status). */
export const TOPICS: Lesson[] = lessonsFor(DEFAULT_LANG);
export const byId: Record<string, Lesson> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
