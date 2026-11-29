// Every tunable number of the tutor in one place. The engine never hard-codes a
// threshold: it reads a TutorPolicy (DEFAULT_POLICY, optionally overridden per
// call through TurnDeps.policy).
import type { Script } from '@/lib/lang/registry';

/** Fuzzy word matching limits, counted in graphemes (what a reader sees as one letter). */
export interface FuzzyLimits {
  /** Shortest word (graphemes) that may match fuzzily at all. */
  min: number;
  /** Largest edit distance allowed. */
  maxDist: number;
  /** Largest distance relative to the keyword's length. */
  ratio: number;
}

export type FuzzyTable = Record<Script | 'other', FuzzyLimits>;

export interface TutorPolicy {
  /** Below this recogniser confidence the text is mostly a guess (treated as noise). */
  lowConfidence: number;
  /** At or above this, an exact topic word with a question cue starts the lesson without checking. */
  sureConfidence: number;
  /** At or above this, even a bare topic word (short utterance, no question cue) starts the lesson. */
  highConfidence: number;
  /** Confidence assumed when the input does not say (typed input sends 1 explicitly). */
  unknownConfidence: number;
  /** Words besides the topic word that still count as a "short" utterance. */
  shortExtraTokens: number;
  /** Words besides a command ("phir se") that still make the utterance a pure command ("phir se bolo"). */
  commandExtraTokens: number;
  questionsPerTopic: number;
  /** What happens after each wrong answer, in order; after the last step the answer is revealed. */
  retryLadder: ('reexplain' | 'hint')[];
  /** Unclear answers before Saathi shows answer cards (or, when it cannot, counts a miss). */
  unparsedBeforeCards: number;
  /** Failed hears / unknown doubts before the topic picker is shown. */
  failuresBeforePicker: number;
  /** Lessons with at least this many right answers earn a star. 0 = a star for finishing. */
  starMinCorrect: number;
  /** Report: a topic is a strength at or above this share of right answers, else it needs practice. */
  strongRatio: number;
  matcher: { exact: number; fuzzy: number; cap: number; margin: number };
  /** Fuzzy limits for topic names. */
  fuzzyTopic: FuzzyTable;
  /** Fuzzy limits for spoken word answers. */
  fuzzyAnswer: FuzzyTable;
  /** Fuzzy limits for comparing a Roman-script word with a native-script one after transliteration. */
  fuzzyCrossScript: FuzzyLimits;
  /** Longest first name kept, in graphemes. */
  maxNameLength: number;
}

const indic = (min: number): FuzzyLimits => ({ min, maxDist: 1, ratio: 0.34 });

export const DEFAULT_POLICY: TutorPolicy = {
  lowConfidence: 0.45,
  sureConfidence: 0.8,
  highConfidence: 0.9,
  unknownConfidence: 0.85,
  shortExtraTokens: 1,
  commandExtraTokens: 1,
  questionsPerTopic: 3,
  retryLadder: ['reexplain', 'hint'],
  unparsedBeforeCards: 2,
  failuresBeforePicker: 2,
  starMinCorrect: 0,
  strongRatio: 2 / 3,
  matcher: { exact: 3, fuzzy: 1.5, cap: 6, margin: 1.5 },
  fuzzyTopic: {
    // "prima" (5) must not become "prime"; "frection" (8) may be fraction/friction.
    Latn: { min: 6, maxDist: 2, ratio: 0.3 },
    Deva: indic(3), Beng: indic(3), Taml: indic(3), Telu: indic(3), Knda: indic(3), Gujr: indic(3),
    other: { min: 4, maxDist: 1, ratio: 0.3 },
  },
  fuzzyAnswer: {
    Latn: { min: 5, maxDist: 1, ratio: 0.25 },
    Deva: indic(3), Beng: indic(3), Taml: indic(3), Telu: indic(3), Knda: indic(3), Gujr: indic(3),
    other: { min: 4, maxDist: 1, ratio: 0.25 },
  },
  fuzzyCrossScript: { min: 5, maxDist: 1, ratio: 0.2 },
  maxNameLength: 20,
};

export function makePolicy(over?: Partial<TutorPolicy>): TutorPolicy {
  return over ? { ...DEFAULT_POLICY, ...over } : DEFAULT_POLICY;
}
