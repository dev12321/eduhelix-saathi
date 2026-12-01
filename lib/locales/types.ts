// The contract for a language. One file per language (lib/locales/<code>.ts)
// exports a `Locale`. The tutor engine, the number/yes-no parser and the UI read
// ONLY from here, so supporting a new language never touches engine code.
//
// Writing a locale:
// - Write the way a patient older brother ("bhaiya") talks to a Class 6-8 child:
//   short sentences, everyday words, English technical terms kept in English.
//   Saathi refers to himself with masculine grammar where the language marks it.
// - Text is spoken aloud by text-to-speech: no markdown, no symbols, numbers as digits.
// - Word lists are what a child might SAY, as a speech recogniser would write it:
//   include the native script AND common Roman-script spellings, and include
//   English words children mix in ("yes", "no", "half").
// - Every string must be non-empty. Lists may be short but not empty unless noted.
import type { LangCode } from '@/lib/lang/registry';

export type TopicId = 'fractions' | 'friction' | 'photosynthesis' | 'percentage' | 'area' | 'prime';
export const TOPIC_IDS: TopicId[] = ['fractions', 'friction', 'photosynthesis', 'percentage', 'area', 'prime'];

/** Spoken lines. Functions fill in slots; keep their meaning, word order is free. */
export interface Messages {
  greet: string; // "Namaste! I'm Saathi, your study friend. First, what's your name?"
  askName: string; // didn't catch a name: "I didn't hear your name. Tell me your first name?"
  niceToMeet: (name: string) => string; // "Nice to meet you, {name}! "  (followed by askDoubt)
  askDoubt: string; // "Ask your question. Maths or science, anything. Mix languages, that's fine."
  sorryMisheard: string; // "Sorry, I understood wrong. " (followed by askDoubt)
  confirm: (topic: string) => string; // "You're asking: what is {topic}, right?"
  /** Optional. Confirming an AI lesson's restated doubt: "You're asking: {doubt}, right?" (falls back to confirm(title)). */
  confirmRestated?: (doubt: string) => string;
  letsLearn: (topic: string) => string; // "Let's understand {topic}. " (followed by the explanation)
  nowYou: string; // "Now you tell me." (between explanation and first question)
  praise: string[]; // 3-4 short praises: "Well done!", "Exactly right!"
  harder: string; // "Now a slightly harder one."
  tryAgain: string; // "Good try!" (never say "wrong")
  noWorries: string; // "No worries!" (after "I don't know")
  anotherWay: string; // "Let me explain another way."
  hintIntro: string; // "Here's a hint."
  tellMeNow: string; // "Now tell me?"
  reveal: (answer: string) => string; // "The answer is {answer}. No worries, next time for sure!"
  nextQuestion: string; // "Let's do the next question."
  recap: (o: { name: string | null; topic: string; correct: number; total: number }) => string; // "Well done {name}, today you learned {topic}! {correct} of {total} right. Here's a star! Any other question? Ask."
  answerNotUnderstood: string; // "I didn't understand the answer." (followed by the question again)
  answerCards: string; // "Pick an answer below, or say it." (when the child's answers can't be understood twice)
  noisy: string; // "It's a bit noisy, say it again? From a quiet place if you can."
  noisyPicker: string; // "It sounds noisy." (followed by pickTopic)
  pickTopic: string; // "No worries. Pick a topic below, or say its name."
  notInLessons: string; // "I don't have this question yet." (followed by pickTopic)
  notUnderstood: string; // "Hmm, I didn't understand that question. Say it once more, a bit differently?"
  cantHear: string; // "Looks like I can't hear you properly." (followed by pickTopic)
  offTopic: string; // "That doesn't sound like a school question! Ask a maths or science question."
  whichOne: (names: string[]) => string; // "{A} or {B}? Which one do you mean?"
  didYouMean: (names: string[]) => string; // "OK. Did you mean {A} or {B}? Or something else?"
  chooseCard: string; // "Tap a card, or say the topic name."
  sayYesNo: string; // "Say yes or no, or tap the button below."
  silence: string; // "No worries, take your time. I'm listening."
  lessonFailed: string; // "I couldn't make this lesson right now. " (followed by askDoubt)
  network: string; // "The network is weak. Wait a second, then tap the mic."
  // Card labels
  yes: string; // "Yes"
  no: string; // "No"
  somethingElse: string; // "Something else"
  // Parent / teacher report (spoken summary)
  report: {
    none: (name: string) => string; // "{name} hasn't finished a lesson yet."
    did: (o: { name: string; topics: string; correct: number; total: number }) => string; // "{name} did {total} questions on {topics}, {correct} right."
    needsPractice: (topic: string) => string; // "{topic} needs a bit more practice. Try it again tomorrow."
    wellDone: (next: string) => string; // "Great work! Tomorrow try {next}."
  };
}

/** Words a child says. Lowercase; native script + Roman spellings; may include English. */
export interface Lexicon {
  yes: string[];
  no: string[];
  /** Words that negate the word before or after them ("nahi", "not", "illa"). */
  negation: string[];
  dontKnow: string[]; // whole phrases: "pata nahi", "I don't know"
  repeat: string[]; // "say it again"
  slower: string[]; // "slowly"
  somethingElse: string[]; // "something else", "another question"
  first: string[]; // "the first one"
  second: string[];
  third: string[];
  questionWords: string[]; // what, how, why, which, explain, tell me …
  /** Words around a name that are not the name: "mera naam … hai", "my name is". */
  nameFillers: string[];
  offTopic: string[]; // clearly non-school asks: movie, game, song …
  /** Phrases that contain a topic word but are not that topic ("prime minister"). */
  notTopic: string[];
  /**
   * Optional. Where a negation word usually sits relative to the word it negates, used when it
   * stands between two answer words: 'after' ("kam NAHI zyada": kam is negated; most Indian
   * languages) or 'before' (English "NOT less, more"). Default 'after'. A negation next to only
   * one answer word always negates that word.
   */
  negationPosition?: 'after' | 'before';
  /** Optional. Case suffixes fused onto a name that are not part of it (Telugu "లక్ష్మిని" = Lakshmi + ని). */
  nameSuffixes?: string[];
}

export interface NumberWords {
  /** Every number word 0-100 a child might say (as many as practical, at least 0-20 and tens), native + Roman. */
  words: Record<string, number>;
  hundred: string[]; // "sau", "hundred" — "do sau" = 200
  thousand: string[];
  half: string[]; // "aadha", "half" = 1/2
  quarter: string[]; // "chauthai", "quarter" = 1/4
  threeQuarter: string[]; // "pauna", "three quarters" = 3/4
  oneAndHalf: string[]; // "dedh" = 1.5
  twoAndHalf: string[]; // "dhai" = 2.5
  /** "a JOIN b" means a/b: "by", "bata", "upon", "over". */
  fractionJoiners: string[];
  /** "b OUTOF a" means a/b, denominator first: Hindi "chaar MEIN SE do" = 2/4. Empty if the language has no such form. */
  outOf: string[];
  /** Words that are numbers only next to other numbers (Hindi "do" also means "give"). */
  ambiguous?: Record<string, number>;
  /** Optional. Decimal point words: "do POINT paanch" = 2.5. */
  decimal?: string[];
  /** Optional. "N and a half" prefix words: Hindi "SAADHE teen" = 3.5. */
  plusHalf?: string[];
  /**
   * Optional. Out-of markers that are fused onto the number as a case suffix (Tamil "நான்கில்",
   * Telugu "నాలుగులో", Kannada "4ರಲ್ಲಿ"). One-word outOf entries are already tried as suffixes;
   * list extra suffix-only forms here.
   */
  outOfSuffixes?: string[];
}

export interface QuestionText {
  q: string; // the question, answerable aloud in a word or two
  say: string; // the answer as Saathi says it when revealing it
  hint: string;
  /** For word answers only (friction / photosynthesis questions): words that mean the right answer. */
  accept?: string[];
  /** For word answers only: words that mean the wrong option offered in the question. */
  reject?: string[];
}

export interface TopicText {
  title: string; // "Fraction" in this language (keep the English term if that's what children say)
  /** Optional. A second name shown with the title, e.g. the native-script term ("भिन्न"). */
  altTitle?: string;
  keywords: string[]; // how a child would name this topic: native + Roman + the English term
  explain: string; // at most 3 short sentences, one everyday Indian example
  explainAlt: string; // a different explanation with a different example
  questions: [QuestionText, QuestionText, QuestionText];
  next: string; // what to practise next, a few words
  /**
   * Optional. Words drawn on this topic's pictures, by label id (ids in lib/engine/knowledge.ts,
   * e.g. { ice: 'barf', 'rub-hands': 'haath ragdo' }). Missing ids fall back to English, then Hinglish.
   */
  labels?: Record<string, string>;
}

/** Interface text (buttons, hints, labels). */
export interface UiStrings {
  skip: string;
  home: string;
  stars: (n: number) => string;
  language: string;
  keys: string;
  tapMic: string;
  hintIdle: string;
  hintListening: string;
  hintThinking: string;
  hintSpeaking: string;
  hintShy: string;
  micStart: string;
  micStop: string;
  micThinking: string;
  micInterrupt: string;
  youSaid: string;
  choose: string;
  question: (n: number, total: number) => string;
  repeat: string;
  slower: string;
  /** One-word labels under the round dock buttons. */
  againShort: string;
  slowerShort: string;
  typeShort: string;
  /** The menu with keys, demo, parents' page, dark mode, dev mode and version. */
  grownUps: string;
  /** Next to the thinking dots. */
  thinkingWord: string;
  /** Added to the thinking bubble after a few seconds. */
  slowNet: string;
  /** The picture's full-screen button. */
  expand: string;
  shrink: string;
  /** "What I learned today" sheet. */
  learnedTitle: string;
  learnedEmpty: string;
  /** The 🔊 on each of Saathi's lines. */
  sayAgain: string;
  readOut: string;
  typeInstead: string;
  typeLabel: string;
  typeNoVoice: string;
  typeNoPermission: string;
  typeNoNetwork: string;
  typePlaceholder: string;
  send: string;
  demo: string;
  demoIntro: string;
  demoRunning: string;
  demoStop: string;
  parents: string;
  more: string;
  close: string;
  network: string;
  lessons: string;
  listening: string;
  voice: string;
  offlineLessons: string;
  browser: string;
  keyRejected: string;
  voiceFallback: string;
  listenFallback: string;
  micHelp: string;
  noMic: string;
  /** Optional (UI falls back to English): the recogniser could not use the mic (Android "audio-capture": another app holds it). */
  micBusy: string; // "Another app is using the mic. Close it, then tap the mic again. Or type here."
  /** Optional: this phone's speech recognition doesn't know this language. */
  langNotSupported: string; // "This phone can't listen in this language yet. Type here, or install Google voice typing for it."
  /** Optional: the recogniser heard nothing at all. */
  noSpeech: string; // "I couldn't hear anything. Tap the mic and speak a little louder."
  // visuals
  fractionCaption: (n: number, parts: number) => string;
  fractionPart: (i: number) => string; // screen-reader label for one slice
  percentCaption: (n: number) => string;
  width: string;
  height: string;
  shareEqual: (per: number) => string;
  shareLeft: (left: number) => string;
  shareAsk: (total: number) => string;
  shareKids: string;
  leftOver: string;
  numberLine: string;
  flowTap: string;
  steps: string;
  slideFar: string;
  slideSome: string;
  slideStop: string;
  surface: string;
  drawing: string;
  diagramTitle: (idea: string) => string;
  // parent & teacher page
  parent: {
    title: string;
    lede: string;
    loading: string;
    empty: string;
    openSaathi: string;
    /** Link to the simulation library (teacher tool). */
    library: string;
    /** Link to the site-wide AI settings (teacher tool). */
    settings: string;
    /** Whose children the page shows: this phone's, or all (teacher PIN). */
    onThisPhone: string;
    seeAll: string;
    pinLabel: string;
    pinWrong: string;
    children: string;
    lastActive: (when: string) => string;
    play: string;
    stop: string;
    starsLabel: string;
    rightLabel: string;
    lessonsLabel: string;
    strong: string;
    strongNone: string;
    practice: string;
    practiceNone: string;
    history: string;
    historyNone: string;
    topic: string;
    right: string;
    when: string;
    teacher: string;
    teacherNone: string;
    demoBadge: string;
    ai: string;
  };
  // keys & providers sheet
  providers: {
    title: string;
    intro: string;
    lessons: string;
    listening: string;
    voice: string;
    auto: string;
    offline: string;
    browser: string;
    nowUsing: (name: string) => string;
    yourKeys: string;
    keyLabel: (provider: string) => string;
    paste: string;
    voiceId: string;
    voiceIdHelp: string;
    remember: string;
    save: string;
    clear: string;
    state: { server: string; byok: string; 'not-set': string; rejected: string };
    unlocks: { anthropic: string; openai: string; gemini: string; elevenlabs: string; sarvam: string };
  };
}

/** Demo conversations, in this language, that must run through the real engine (see tests/locales.test.ts). */
export interface DemoLines {
  childName: string; // a common first name in this region
  /** "my name is {childName}" as a child would say it. */
  nameLine: string;
  /** A clear fraction doubt, e.g. "what is a fraction?" — must match the fractions topic exactly. */
  fractionDoubt: string;
  /** Correct spoken answers to the 3 fraction questions, in order. */
  fractionAnswers: [string, string, string];
  /** A percentage doubt. */
  percentDoubt: string;
  /** Wrong, wrong, right for percentage question 2, then "I don't know", then right for question 3. */
  percentRecovery: { q1Right: string; q2Wrong1: string; q2Wrong2: string; q2Right: string; q3DontKnow: string; q3Right: string };
  /** Correct answers to the 3 friction questions (after choosing friction from the cards). */
  frictionAnswers: [string, string, string];
  /** Demo titles/blurbs for the demo sheet. */
  titles: { clean: string; cleanBlurb: string; noisy: string; noisyBlurb: string; recover: string; recoverBlurb: string };
}

export interface Locale {
  code: LangCode;
  msg: Messages;
  lex: Lexicon;
  num: NumberWords;
  topics: Record<TopicId, TopicText>;
  ui: UiStrings;
  demo: DemoLines;
  /** Optional. Extra spelling folds applied before matching, as [from, to] pairs (e.g. chandrabindu to anusvara). */
  fold?: [string, string][];
}
