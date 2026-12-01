import type { Visual } from './visuals';
export type { Visual } from './visuals';

import type { LangCode } from '@/lib/lang/registry';
import type { TutorPolicy } from './policy';
/** A supported language code (see lib/lang/registry.ts). */
export type Lang = LangCode;

export type Answer =
  | { kind: 'number'; value: number; pick?: 'first' | 'last' }
  | { kind: 'fraction'; n: number; d: number; pick?: 'first' | 'last' }
  | { kind: 'yesno'; value: boolean }
  | { kind: 'words'; accept: string[]; reject?: string[] };

export interface Question {
  q: string;
  answer: Answer;
  say: string;
  hint: string;
  visual?: Visual;
  /** Difficulty 1-3 (offline lessons); Saathi says "a harder one" only when it rises. */
  level?: number;
}

export interface Lesson {
  id: string;
  title: string;
  /** Second name shown with the title (offline lessons: the locale's altTitle, e.g. "भिन्न"). */
  titleHi?: string;
  /** The topic's English title, shown as a subtitle in other languages. */
  titleEn?: string;
  subject?: string;
  emoji?: string;
  keywords?: string[];
  explain: string;
  explainAlt: string;
  questions: Question[];
  next?: string;
  source?: 'offline' | 'ai';
  restated?: string;
  visual?: Visual;
}

export type Mood = 'warm' | 'cheerful' | 'calm' | 'excited' | 'encouraging' | 'playful';
export type State = 'name' | 'ask' | 'pick' | 'disambiguate' | 'confirm' | 'question';

export interface Card {
  label: string;
  sub?: string;
  emoji?: string;
  value: string;
}

export interface TurnOutput {
  say: string;
  /** Language of `say` (pick the voice from this, not from the UI setting). */
  lang: Lang;
  mood: Mood;
  state: State;
  listen: boolean;
  rate: number;
  show: {
    title: string | null;
    titleHi: string | null;
    /** Second name for the topic shown under the title (e.g. the English term); null if none. */
    subtitle: string | null;
    emoji: string | null;
    subject: string | null;
    cards: Card[];
    stars: number;
    progress: { done: number; total: number } | null;
    heard: string | null;
    name: string | null;
    visual: Visual | null;
    /** Live mode: answers on the current topic so far (the progress trail). */
    score?: { correct: number; total: number } | null;
    /** On a recap: what the child can now explain, in a few short lines. */
    learned?: string[];
  };
  event: 'recap' | null;
}

export interface LessonRecord {
  topicId: string;
  title: string;
  subject?: string;
  emoji?: string;
  next?: string;
  correct: number;
  total: number;
  missed: string[];
  at: string;
  source: 'offline' | 'ai';
  /** What the child learned (live mode, written by the tutor when the topic ends). */
  learned?: string[];
}

export interface UnsureDoubt {
  doubt: string;
  at: string;
  reason: 'ai-failed' | 'not-in-offline-lessons' | 'distress';
}

export interface Session {
  id: string;
  lang: Lang;
  demo: boolean;
  name: string | null;
  state: State;
  topic: Lesson | null;
  candidates: Lesson[];
  /** AI-suggested topics offered as cards ("ai:<title>"). */
  aiOptions?: string[];
  pending: string | null;
  qIndex: number;
  attempts: number;
  heardFails: number;
  /** Answers in a row to the current question that could not be understood. */
  unparsed?: number;
  /** How many times the current lesson was re-explained (alternates the two explanations). */
  reexplained?: number;
  lessonResults: { q: string; correct: boolean; attempts: number }[];
  lessons: LessonRecord[];
  unsure: UnsureDoubt[];
  stars: number;
  turns: number;
  startedAt: string;
  updatedAt: string;
  last: TurnOutput | null;
  /** Live AI mode: the recent conversation (oldest first). */
  chat?: ChatMessage[];
  /** Live AI mode: the topic being talked about and how the child is doing on it. */
  live?: LiveTopic | null;
  /** Live AI mode: the picture or simulation on screen (stays until replaced or hidden). */
  visualNow?: Visual | null;
  /** Live mode: misses in a row (wrong answers, unclear speech, replies Saathi had to ask about again). Answer buttons show from 2. */
  stuck?: number;
}

export interface ChatMessage { who: 'child' | 'saathi'; text: string }
export interface LiveTopic { title: string; titleEn?: string; emoji?: string; subject?: string; correct: number; total: number; missed: string[] }

export type TurnAction = 'start' | 'repeat' | 'slower' | 'silence' | 'new-doubt' | 'switch-lang';

export interface TurnInput {
  text?: string;
  confidence?: number;
  card?: string | null;
  action?: TurnAction | null;
}

/** The AI's reply when a doubt could mean different topics: 2-3 options to choose from. */
export interface Clarify { kind: 'clarify'; options: { title: string; titleHi?: string; emoji?: string }[] }

export interface TurnDeps {
  /**
   * Builds a lesson for a doubt outside the offline bank, or asks which topic was meant
   * when the doubt is unclear. Null when no AI is available or it failed.
   */
  makeLesson?: (doubt: string, lang: Lang, opts?: { confidence?: number; notAbout?: string; chosen?: boolean }) => Promise<Lesson | Clarify | null>;
  /** Overrides of the tutor's thresholds (see lib/engine/policy.ts). */
  policy?: Partial<TutorPolicy>;
}
