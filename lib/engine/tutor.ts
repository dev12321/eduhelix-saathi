// Saathi's conversation engine: one state machine per child session.
//
//   name -> ask -> (disambiguate | pick) -> confirm -> question <-> question ... -> recap -> ask
//
// Every turn returns what Saathi says aloud plus what the screen shows. Every word
// comes from the session language's locale (lib/locales), every threshold from the
// TutorPolicy (lib/engine/policy.ts). The engine never answers a guessed question
// silently: it confirms what it heard when unsure, offers cards when two topics
// sound alike, and falls back to a picture topic picker after repeated failures.
import { langSpec } from '@/lib/lang/registry';
import { getLocale, type Locale } from '@/lib/locales';
import * as nlu from './nlu';
import { matchDoubt, sameTitle, similarTopics } from './matcher';
import { lessonFor, lessonsFor } from './knowledge';
import { makePolicy, type TutorPolicy } from './policy';
import { fuzzyHit, graphemes, levenshtein, scriptOf, truncate } from './text';
import { skeleton, toLatin } from './translit';
import { checkVisual, parseVisual } from './visuals';
import type { Answer, Card, Clarify, Lang, Lesson, Mood, Question, Session, TurnDeps, TurnInput, TurnOutput } from './types';

/** @deprecated read DEFAULT_POLICY.questionsPerTopic */
export const QUESTIONS_PER_TOPIC = makePolicy().questionsPerTopic;

const pick = <T,>(arr: T[], i: number): T => arr[i % arr.length];
const now = () => new Date().toISOString();

interface Ctx { s: Session; L: Locale; P: TutorPolicy; deps: TurnDeps }

export function newSession({ id, lang = 'hi', demo = false }: { id: string; lang?: Lang; demo?: boolean }): Session {
  return {
    id, lang, demo,
    name: null,
    state: 'name',
    topic: null,
    candidates: [],
    pending: null,
    qIndex: 0,
    attempts: 0,
    heardFails: 0,
    unparsed: 0,
    reexplained: 0,
    lessonResults: [],
    lessons: [],
    unsure: [],
    stars: 0,
    turns: 0,
    startedAt: now(),
    updatedAt: now(),
    last: null,
  };
}

const lessonLength = (t: Lesson, P: TutorPolicy) => Math.min(P.questionsPerTopic, t.questions.length);

/** The English title under the topic name, in languages other than English (null when it would repeat the title). */
function subtitle(s: Session, t: Lesson): string | null {
  if (s.lang === 'en' || !t.titleEn) return null;
  return sameTitle(t.titleEn, t.title, s.lang) && t.titleEn.toLowerCase() === t.title.toLowerCase() ? null : t.titleEn;
}

function topicCard(s: Session, t: Lesson): Card {
  return { label: t.title, sub: subtitle(s, t) ?? t.titleHi, emoji: t.emoji, value: 'topic:' + t.id };
}

function pickerCards(c: Ctx): Card[] {
  return lessonsFor(c.s.lang).map((t) => topicCard(c.s, t));
}

const yesNoCards = (L: Locale): Card[] => [{ label: L.msg.yes, emoji: '👍', value: 'yes' }, { label: L.msg.no, emoji: '✋', value: 'no' }];
const retryCard = (L: Locale): Card => ({ label: L.msg.somethingElse, emoji: '🔁', value: 'retry' });

interface Extra { mood?: Mood; listen?: boolean; rate?: number; emoji?: string; cards?: Card[]; heard?: string | null; event?: 'recap' }

function respond(c: Ctx, say: string, extra: Extra = {}): TurnOutput {
  const { s, P } = c;
  const t = s.topic;
  const out: TurnOutput = {
    say: say.replace(/\s+/g, ' ').trim(),
    lang: s.lang,
    mood: extra.mood || 'warm',
    state: s.state,
    listen: extra.listen !== false,
    rate: extra.rate || 1,
    show: {
      title: t ? t.title : null,
      titleHi: t ? t.titleHi ?? null : null,
      subtitle: t ? subtitle(s, t) : null,
      emoji: extra.emoji || (t ? t.emoji ?? null : null),
      subject: t ? t.subject ?? null : null,
      cards: extra.cards || [],
      stars: s.stars,
      progress: t && s.state === 'question' ? { done: s.qIndex, total: lessonLength(t, P) } : null,
      heard: extra.heard || null,
      name: s.name,
      visual: t && s.state === 'question' ? t.questions[s.qIndex]?.visual || t.visual || null : null,
    },
    event: extra.event || null,
  };
  s.last = out;
  s.updatedAt = now();
  return out;
}

function greet(c: Ctx): TurnOutput {
  c.s.state = 'name';
  return respond(c, c.L.msg.greet, { mood: 'cheerful', emoji: '🙏' });
}

function askForDoubt(c: Ctx, prefix = ''): TurnOutput {
  const { s } = c;
  s.state = 'ask';
  s.topic = null;
  s.candidates = [];
  s.pending = null;
  return respond(c, `${prefix} ${c.L.msg.askDoubt}`, { emoji: '🎤' });
}

function showPicker(c: Ctx, prefix: string): TurnOutput {
  c.s.state = 'pick';
  c.s.topic = null;
  return respond(c, `${prefix} ${c.L.msg.pickTopic}`, { cards: pickerCards(c), emoji: '👇' });
}

function confirmTopic(c: Ctx, topic: Lesson, heard: string): TurnOutput {
  c.s.state = 'confirm';
  c.s.candidates = [topic];
  return respond(c, c.L.msg.confirm(topic.title), { heard, emoji: topic.emoji, cards: yesNoCards(c.L) });
}

/** AI lessons arrive from outside: keep only usable questions, drop pictures that would be drawn wrong. */
function sanitize(t: Lesson): Lesson {
  if (t.source === 'offline') return t;
  const ok = (v: unknown, a?: Answer) => (v && !checkVisual(v, a) ? parseVisual(v) ?? undefined : undefined);
  const questions: Question[] = (t.questions || [])
    .filter((q) => q && typeof q.q === 'string' && q.q.trim() && q.answer && typeof q.answer === 'object')
    .map((q) => ({ ...q, visual: ok(q.visual, q.answer) }));
  return { ...t, questions, visual: ok(t.visual) };
}

function startLesson(c: Ctx, raw: Lesson, prefix = ''): TurnOutput {
  const { s, L } = c;
  const topic = sanitize(raw);
  s.aiOptions = undefined;
  s.qIndex = 0;
  s.attempts = 0;
  s.heardFails = 0;
  s.unparsed = 0;
  s.reexplained = 0;
  s.lessonResults = [];
  if (!topic.questions.length) {
    // Nothing to ask: explain, then take the next doubt.
    s.topic = null;
    s.state = 'ask';
    s.candidates = [];
    return respond(c, `${prefix} ${topic.explain} ${L.msg.askDoubt}`, { mood: 'calm', emoji: topic.emoji });
  }
  s.topic = topic;
  s.state = 'question';
  return respond(c, `${prefix} ${topic.explain} ${L.msg.nowYou} ${topic.questions[0].q}`, { mood: 'calm' });
}

function finishLesson(c: Ctx, lead: string): TurnOutput {
  const { s, L, P } = c;
  const t = s.topic as Lesson;
  const correct = s.lessonResults.filter((r) => r.correct).length;
  if (correct >= P.starMinCorrect) s.stars += 1;
  const total = s.lessonResults.length;
  s.lessons.push({
    topicId: t.id, title: t.title, subject: t.subject, emoji: t.emoji, next: t.next,
    correct, total,
    missed: s.lessonResults.filter((r) => !r.correct).map((r) => r.q),
    at: now(),
    source: t.source || 'offline',
  });
  s.state = 'ask';
  const out = respond(c, `${lead ? lead + ' ' : ''}${L.msg.recap({ name: s.name, topic: t.title, correct, total })}`, { mood: 'excited', emoji: '⭐', event: 'recap' });
  s.topic = null;
  return out;
}

/**
 * The child switched language: carry on in the new one. An offline lesson in
 * progress is rebuilt in the new language at the same question; offered topic
 * cards are rebuilt too. AI lessons stay as they were written.
 */
export function setLanguage(s: Session, lang: Lang): void {
  if (s.lang === lang) return;
  s.lang = lang;
  const rebuild = (t: Lesson): Lesson => (t.source === 'ai' || t.id.startsWith('ai-') ? t : lessonFor(t.id, lang) || t);
  if (s.topic) s.topic = rebuild(s.topic);
  s.candidates = s.candidates.map(rebuild);
  s.last = null; // a replay must not repeat the old language
  // Live mode: the old simulation's labels and the topic title are in the old language,
  // and the tutor must stop replying in it.
  s.visualNow = null;
  if (s.live) s.live = { ...s.live, title: s.live.titleEn || s.live.title };
  if (s.chat?.length) {
    const name = langSpec(lang).englishName;
    s.chat = [...s.chat, { who: 'saathi' as const, text: `(The child switched the language to ${name}. From now on I reply only in ${name}.)` }].slice(-16);
  }
}

/** Is this spoken answer right? null when no answer could be found in it. */
export function evaluate(answer: Answer, text: string, lang?: Lang, ctx: { question?: string; policy?: TutorPolicy } = {}): boolean | null {
  const quantities = nlu.extractQuantities(text, lang);
  const choose = <T,>(list: T[]): T | undefined => ('pick' in answer && answer.pick === 'first' ? list[0] : list[list.length - 1]);
  switch (answer.kind) {
    case 'number': {
      let nums = quantities.filter((x) => x.type === 'number').map((x) => x.value);
      // "100 mein se 30" to "how many percent?": only a part-of-whole was said; its part is the number.
      if (!nums.length) nums = quantities.filter((x): x is Extract<typeof x, { type: 'fraction' }> => x.type === 'fraction' && Boolean(x.of)).map((x) => x.n);
      const got = choose(nums);
      return got === undefined ? null : Math.abs(got - answer.value) < 1e-9;
    }
    case 'fraction': {
      const got = choose(quantities.filter((x): x is Extract<typeof x, { type: 'fraction' }> => x.type === 'fraction'));
      if (!got) return quantities.length ? false : null;
      return got.n * answer.d === answer.n * got.d;
    }
    case 'yesno': {
      const yn = nlu.yesNo(text, lang);
      if (yn !== null) return yn === answer.value;
      const st = ctx.question ? nlu.statementVerdict(text, ctx.question, lang) : null;
      return st === null ? null : st === answer.value;
    }
    case 'words':
      return nlu.wordsVerdict(answer.accept, answer.reject || [], text, lang, ctx.policy);
    default:
      return null;
  }
}

/** Answer cards for a question whose spoken answers could not be understood; [] when cards would give the answer away. */
function answerCards(c: Ctx, q: Question): Card[] {
  const card = (label: string, text: string): Card => ({ label, value: 'answer:' + text });
  const a = q.answer;
  switch (a.kind) {
    case 'yesno':
      return [card(c.L.msg.yes, c.L.lex.yes[0]), card(c.L.msg.no, c.L.lex.no[0])];
    case 'words': {
      const right = a.accept[0], wrong = (a.reject || [])[0];
      if (!right || !wrong) return [];
      const both = [card(right, right), card(wrong, wrong)];
      return c.s.qIndex % 2 ? both.reverse() : both;
    }
    case 'number': {
      const seen = new Set<number>([a.value]);
      for (const x of nlu.extractQuantities(q.q, c.s.lang)) {
        if (x.type === 'number') seen.add(x.value);
        else { seen.add(x.n); seen.add(x.d); }
      }
      if (seen.size < 2) { seen.add(a.value * 2); if (a.value > 1) seen.add(a.value - 1); }
      return [...seen].filter((n) => Number.isFinite(n) && n >= 0).slice(0, 4).sort((x, y) => x - y).map((n) => card(String(n), String(n)));
    }
    case 'fraction': {
      const opts = new Map<string, string>();
      const add = (n: number, d: number) => { if (d > 0 && n >= 0) opts.set(`${n}/${d}`, `${n} / ${d}`); };
      add(a.n, a.d);
      add(a.d, a.n);
      if (a.d - a.n > 0) add(a.d - a.n, a.d);
      return [...opts].sort().map(([label, text]) => card(label, text));
    }
    default:
      return [];
  }
}

/** A wrong answer, "I don't know", or an answer that could not be understood too often. */
function miss(c: Ctx, text: string, dontKnow: boolean): TurnOutput {
  const { s, L, P } = c;
  const t = s.topic as Lesson;
  const q = t.questions[s.qIndex];
  s.attempts += 1;
  s.unparsed = 0;
  const opener = dontKnow ? L.msg.noWorries : L.msg.tryAgain; // never "wrong"
  const step = P.retryLadder[s.attempts - 1];
  if (step === 'reexplain') {
    // Alternate the two explanations so a child never hears the same one twice in a row.
    const n = (s.reexplained = (s.reexplained || 0) + 1);
    const again = n % 2 === 1 ? t.explainAlt : t.explain;
    return respond(c, `${opener} ${L.msg.anotherWay} ${again} ${L.msg.tellMeNow} ${q.q}`, { heard: text, mood: 'encouraging', emoji: '💡' });
  }
  if (step === 'hint') {
    return respond(c, `${opener} ${L.msg.hintIntro} ${q.hint} ${L.msg.tellMeNow}`, { heard: text, mood: 'encouraging', emoji: '🔍' });
  }
  // Out of retries: give the answer kindly and move on.
  s.lessonResults.push({ q: q.q, correct: false, attempts: s.attempts });
  s.qIndex += 1;
  s.attempts = 0;
  const reveal = L.msg.reveal(q.say);
  if (s.qIndex >= lessonLength(t, P)) return finishLesson(c, reveal);
  return respond(c, `${reveal} ${L.msg.nextQuestion} ${t.questions[s.qIndex].q}`, { heard: text, mood: 'calm', emoji: '🙂' });
}

/** Could not understand the answer: ask again, then show answer cards, then count it as a miss. */
function unclear(c: Ctx, text: string | null): TurnOutput {
  const { s, L, P } = c;
  const q = (s.topic as Lesson).questions[s.qIndex];
  s.unparsed = (s.unparsed || 0) + 1;
  if (s.unparsed < P.unparsedBeforeCards) return respond(c, `${L.msg.answerNotUnderstood} ${q.q}`, { heard: text });
  const cards = s.unparsed === P.unparsedBeforeCards ? answerCards(c, q) : [];
  if (cards.length) return respond(c, `${L.msg.answerNotUnderstood} ${L.msg.answerCards}`, { heard: text, cards, emoji: '👇' });
  return miss(c, text || '', false);
}

/** A different doubt said in the middle of a lesson ("mujhe photosynthesis samjhao"). */
/**
 * Not an answer: is it a new doubt? Any real input (a question cue, or two or more
 * content words) may be: "mujhe digestive system samjhao", "2 aur 3 ko kaise jodte
 * hain", "photosynthesis". A stray "haan" or "umm" is not. About the topic being
 * taught ("fraction samajh nahi aaya") → explain it another way instead.
 */
async function newDoubtMidLesson(c: Ctx, text: string, confidence: number): Promise<TurnOutput | null> {
  const { s, L, P, deps } = c;
  if (nlu.isDontKnow(text, s.lang)) return null;
  const cue = nlu.hasQuestionCue(text, s.lang);
  const words = nlu.contentTokens(text, s.lang).length;
  const m = matchDoubt(text, lessonsFor(s.lang), confidence, { lang: s.lang, policy: P });
  const namesTopic = m.kind === 'one' && m.exact;
  if (!cue && words < 2 && !namesTopic) return null;
  if (namesTopic && m.topic.id === s.topic?.id) {
    const t = s.topic as Lesson;
    const q = t.questions[s.qIndex];
    return respond(c, `${L.msg.anotherWay} ${t.explainAlt} ${L.msg.nowYou} ${q ? q.q : ''}`.trim(), { heard: text, mood: 'encouraging', emoji: '💡' });
  }
  if (namesTopic || deps.makeLesson) {
    const out = await handleDoubt(c, text, confidence);
    // The doubt couldn't be answered after all: stay with the current question.
    if (s.state === 'question' && s.topic && out.say === L.msg.notUnderstood) return null;
    return out;
  }
  return null;
}

async function handleAnswer(c: Ctx, text: string, confidence: number): Promise<TurnOutput> {
  const { s, L, P } = c;
  const t = s.topic as Lesson;
  const q = t.questions[s.qIndex];
  if (!q) return askForDoubt(c);

  // A pure command ("phir se bolo", "ek baar aur") whose own words are not the answer.
  const cmd = nlu.commandOf(text, s.lang, P);
  if (cmd && evaluate(q.answer, cmd.rest, s.lang, { question: q.q, policy: P }) === null) return replay(c, cmd.cmd === 'slower' ? 0.75 : undefined);

  const dontKnow = nlu.isDontKnow(text, s.lang);
  const verdict = dontKnow ? false : evaluate(q.answer, text, s.lang, { question: q.q, policy: P });

  if (verdict === null) {
    const switched = await newDoubtMidLesson(c, text, confidence);
    if (switched) return switched;
    return unclear(c, text);
  }
  // Numbers in a question ("2 aur 3 ko kaise jodte hain") look like a wrong answer: ask first.
  if (!verdict && !dontKnow && nlu.hasQuestionCue(text, s.lang)) {
    const switched = await newDoubtMidLesson(c, text, confidence);
    if (switched) return switched;
  }
  if (!verdict) return miss(c, text, dontKnow);

  s.lessonResults.push({ q: q.q, correct: true, attempts: s.attempts + 1 });
  const praise = pick(L.msg.praise, s.qIndex + s.turns);
  s.qIndex += 1;
  s.attempts = 0;
  s.unparsed = 0;
  if (s.qIndex >= lessonLength(t, P)) return finishLesson(c, ''); // the recap itself praises
  const next = t.questions[s.qIndex];
  const harder = (next.level ?? 0) > (q.level ?? 0) ? L.msg.harder : L.msg.nextQuestion;
  return respond(c, `${praise} ${harder} ${next.q}`, { heard: text, mood: 'excited', emoji: '✅' });
}

/** Cards for topics that sound alike, plus "something else" to ask again. */
function offerChoices(c: Ctx, topics: Lesson[], say: string, heard: string | null, ai: Clarify['options'] = []): TurnOutput {
  const { s, L } = c;
  s.state = 'disambiguate';
  s.candidates = topics;
  s.aiOptions = ai.length ? ai.map((o) => o.title) : undefined;
  return respond(c, say, {
    heard,
    emoji: '🤔',
    cards: [
      ...topics.map((t) => topicCard(s, t)),
      ...ai.map((o) => ({ label: o.title, sub: o.titleHi, emoji: o.emoji, value: 'ai:' + o.title })),
      retryCard(L),
    ],
  });
}

/** The AI said the doubt could mean different topics: show its options. */
function offerAiChoices(c: Ctx, cl: Clarify, heard: string): TurnOutput {
  const { s, L } = c;
  s.state = 'disambiguate';
  s.candidates = [];
  s.pending = heard;
  s.aiOptions = cl.options.map((o) => o.title);
  return respond(c, L.msg.whichOne(cl.options.map((o) => o.title)), {
    heard,
    emoji: '🤔',
    cards: [...cl.options.map((o) => ({ label: o.title, sub: o.titleHi, emoji: o.emoji, value: 'ai:' + o.title })), retryCard(L)],
  });
}

/** An AI lesson for a doubt: start it when the doubt was heard clearly, else check first. */
function aiLesson(c: Ctx, lesson: Lesson, heard: string, confidence: number): TurnOutput {
  const { s, L, P } = c;
  s.pending = heard;
  if (confidence >= P.sureConfidence) return startLesson(c, lesson, L.msg.letsLearn(lesson.title));
  s.state = 'confirm';
  s.candidates = [lesson];
  const restated = (lesson.restated || '').replace(/[\s?.!।]+$/u, '');
  const say = restated && L.msg.confirmRestated ? L.msg.confirmRestated(restated) : L.msg.confirm(lesson.title);
  return respond(c, say, { heard, emoji: lesson.emoji, cards: yesNoCards(L) });
}

/** Build the AI lesson for a topic the child picked. */
/**
 * Which shown option did the child say? Scores each option by its distinctive words
 * (words the other options don't share: "Reflection" vs "Refraction", not "light"),
 * matched exactly, as a near-miss, or across scripts ("रिफ्लेक्शन" ~ "reflection").
 * Null when nothing, or more than one option, matches best.
 */
function pickOption(c: Ctx, text: string, titles: string[]): number | null {
  const { s, P } = c;
  if (!titles.length) return null;
  const said = nlu.tokens(text, s.lang);
  const words = titles.map((t) => nlu.tokens(t, s.lang).filter((w) => graphemes(w).length >= 3));
  const scores = words.map((ws, i) => {
    const distinct = ws.filter((w) => !words.some((o, j) => j !== i && o.includes(w)));
    // An exact word outweighs a near-miss ("reflection" is one option exactly and only near the other);
    // between near-misses the closer one wins (by sound skeleton, so it works across scripts).
    return distinct.reduce((n, w) => n + Math.max(0, ...said.map((t) => {
      if (t === w) return 2;
      if (!fuzzyHit(t, w, P.fuzzyTopic, P.fuzzyCrossScript)) return 0;
      const a = skeleton(scriptOf(t) === 'Latn' ? t : toLatin(t)), b = skeleton(scriptOf(w) === 'Latn' ? w : toLatin(w));
      return 1 + (1 - levenshtein(a, b) / Math.max(a.length, b.length, 1)) * 0.9;
    })), 0);
  });
  const best = Math.max(...scores);
  if (best <= 0 || scores.filter((x) => x === best).length > 1) return null;
  return scores.indexOf(best);
}

async function aiLessonFor(c: Ctx, title: string, deps: TurnDeps): Promise<TurnOutput> {
  const { s, L } = c;
  const reply = deps.makeLesson ? await deps.makeLesson(truncate(title, 80), s.lang, { confidence: 1, chosen: true }).catch(() => null) : null;
  if (reply && !('kind' in reply && reply.kind === 'clarify')) return startLesson(c, reply as Lesson, L.msg.letsLearn((reply as Lesson).title));
  s.unsure.push({ doubt: title, at: now(), reason: deps.makeLesson ? 'ai-failed' : 'not-in-offline-lessons' });
  return askForDoubt(c, L.msg.lessonFailed);
}

function replay(c: Ctx, rate?: number): TurnOutput {
  return c.s.last ? { ...c.s.last, ...(rate ? { rate } : {}) } : greet(c);
}

/** A doubt in the ask / pick state. */
async function handleDoubt(c: Ctx, text: string, confidence: number): Promise<TurnOutput> {
  const { s, L, P, deps } = c;
  const found = matchDoubt(text, lessonsFor(s.lang), confidence, { lang: s.lang, policy: P });
  // A doubt that only SOUNDS like an offline topic ("refraction" ~ "fraction") is not a guess
  // worth checking when an AI tutor can answer what was actually asked. Offline-only, the
  // sound-alike help stays: it is the only help there is.
  const soundAlikeOnly = found.kind === 'ambiguous' || (found.kind === 'one' && !found.exact);
  const m = soundAlikeOnly && deps.makeLesson ? ({ kind: 'none' } as const) : found;
  if (m.kind === 'one') {
    s.heardFails = 0;
    s.pending = text;
    if (m.sure) return startLesson(c, m.topic, L.msg.letsLearn(m.topic.title));
    // Heard clearly, has the topic word, but says something more without asking about the topic
    // ("fraction ka addition"): the AI tutor knows what is meant better than the intro lesson.
    if (m.exact && !m.cue && !m.short && confidence >= P.sureConfidence && deps.makeLesson) {
      const reply = await deps.makeLesson(text, s.lang, { confidence }).catch(() => null);
      if (reply && 'kind' in reply && reply.kind === 'clarify') return offerAiChoices(c, reply, text);
      if (reply) return aiLesson(c, reply as Lesson, text, confidence);
    }
    return confirmTopic(c, m.topic, text);
  }
  if (m.kind === 'ambiguous') {
    s.heardFails = 0;
    s.pending = text;
    return offerChoices(c, m.topics, L.msg.whichOne(m.topics.map((t) => t.title)), text);
  }
  // A clearly non-school ask ("movie dikhao"); "film projector kaise kaam karta hai" is a real doubt.
  const d = nlu.tokens(text, s.lang);
  const offTopic = getLocale(s.lang).lex.offTopic.some((w) => nlu.hasPhrase(d.join(' '), w, s.lang)) || getLocale('en').lex.offTopic.some((w) => nlu.hasPhrase(d.join(' '), w, s.lang));
  if (offTopic && !nlu.hasQuestionCue(text, s.lang)) {
    return respond(c, L.msg.offTopic, { heard: text, mood: 'playful', emoji: '😄' });
  }
  // Not in the offline lesson bank: the AI tutor plugin builds a lesson, or asks
  // which topic was meant when the (possibly misheard) doubt could mean several.
  const reply = deps.makeLesson ? await deps.makeLesson(text, s.lang, { confidence }).catch(() => null) : null;
  if (reply && 'kind' in reply && reply.kind === 'clarify') return offerAiChoices(c, reply, text);
  if (reply) return aiLesson(c, reply as Lesson, text, confidence);
  s.unsure.push({ doubt: text, at: now(), reason: deps.makeLesson ? 'ai-failed' : 'not-in-offline-lessons' });
  s.heardFails += 1;
  if (s.heardFails >= P.failuresBeforePicker) { s.heardFails = 0; return showPicker(c, L.msg.notInLessons); }
  return respond(c, L.msg.notUnderstood, { heard: text, emoji: '🤔' });
}

/** A child's first name, written in the script Saathi speaks (Hinglish is Roman: रिया -> Riya). */
export function nameInSpokenScript(name: string, lang: Lang): string {
  const target = langSpec(lang).script;
  const from = scriptOf(name);
  if (target === 'Latn' && from !== 'Latn' && from !== 'other') {
    const latin = toLatin(name);
    if (/^[a-z]+$/.test(latin)) return latin[0].toUpperCase() + latin.slice(1);
  }
  return name;
}

/** One conversational turn. Mutates the session. */
export async function turn(s: Session, input: TurnInput, deps: TurnDeps = {}): Promise<TurnOutput> {
  const c: Ctx = { s, L: getLocale(s.lang), P: makePolicy(deps.policy), deps };
  const { L, P } = c;
  s.turns += 1;
  switch (input.action) {
    case 'start': return greet(c);
    case 'repeat': return replay(c);
    case 'slower': return replay(c, 0.75);
    case 'new-doubt': return askForDoubt(c);
    case 'silence': return respond(c, L.msg.silence, { mood: 'calm' });
    default: break;
  }

  let card = input.card || null;
  let text = String(input.text || '').trim();
  // A missing confidence means "unknown", not "certain" (typed input sends 1).
  let confidence = typeof input.confidence === 'number' ? input.confidence : P.unknownConfidence;
  // An answer card is the child saying that answer.
  if (card && card.startsWith('answer:')) { text = card.slice(7); confidence = 1; card = null; }

  // Voice shortcuts, only when the whole utterance is the command. In a question the
  // answer is checked first (handleAnswer), so "friction se slow hota hai" is an answer.
  if (!card && text && s.state !== 'question') {
    const cmd = nlu.commandOf(text, s.lang, P);
    if (cmd) return replay(c, cmd.cmd === 'slower' ? 0.75 : undefined);
  }

  // Too noisy or too little to work with.
  if (!card && (!text || (confidence < P.lowConfidence && s.state !== 'name'))) {
    s.heardFails += 1;
    if (s.heardFails >= P.failuresBeforePicker) {
      if (s.state === 'ask' || s.state === 'pick') { s.heardFails = 0; return showPicker(c, L.msg.noisyPicker); }
      if (s.state === 'question') {
        // Repeated noise in a question: show the answer cards now (or count a miss).
        s.heardFails = 0;
        s.unparsed = Math.max(s.unparsed || 0, P.unparsedBeforeCards - 1);
        return unclear(c, text || null);
      }
    }
    return respond(c, L.msg.noisy, { heard: text || null, mood: 'calm', emoji: '🔇', cards: s.last?.state === s.state ? s.last.show.cards : [] });
  }

  switch (s.state) {
    case 'name': {
      // A child who skips the name and asks a doubt straight away: treat it as the doubt.
      // "mera naam Aayat hai" is a name even though आयत is also a topic word.
      const m = matchDoubt(text, lessonsFor(s.lang), confidence, { lang: s.lang, policy: P });
      if (nlu.looksLikeQuestion(text, s.lang) || (m.kind !== 'none' && !nlu.hasNameFiller(text, s.lang))) {
        s.state = 'ask';
        return handleDoubt(c, text, confidence);
      }
      const name = nlu.extractFirstName(text, s.lang, P);
      if (!name) return respond(c, L.msg.askName, { heard: text });
      s.name = nameInSpokenScript(name, s.lang); // first name only, nothing else is stored about the child
      return askForDoubt(c, L.msg.niceToMeet(s.name));
    }

    case 'ask':
    case 'pick': {
      if (card === 'retry') return askForDoubt(c);
      if (card && card.startsWith('topic:')) {
        const t = lessonFor(card.slice(6), s.lang);
        if (t) return startLesson(c, t);
      }
      if (card && card.startsWith('ai:')) return aiLessonFor(c, card.slice(3), deps);
      if (!text) return askForDoubt(c);
      return handleDoubt(c, text, confidence);
    }

    case 'disambiguate': {
      if (card === 'retry') return askForDoubt(c);
      if (card && card.startsWith('ai:')) return aiLessonFor(c, card.slice(3), deps);
      let chosen: Lesson | undefined;
      if (card && card.startsWith('topic:')) chosen = s.candidates.find((t) => 'topic:' + t.id === card) || lessonFor(card.slice(6), s.lang);
      if (!chosen && text) {
        if (nlu.isSomethingElse(text, s.lang) || nlu.yesNo(text, s.lang) === false) return askForDoubt(c);
        // Every card shown, in order: offline topics, then AI options.
        const titles = [...s.candidates.map((t) => t.title), ...(s.aiOptions || [])];
        let i = nlu.ordinal(text, s.lang);
        if (i === null || i >= titles.length) i = pickOption(c, text, titles);
        if (i !== null) {
          if (i < s.candidates.length) chosen = s.candidates[i];
          else return aiLessonFor(c, titles[i], deps);
        }
      }
      if (!chosen && text) {
        // Not one of the options: treat it as what the child wants to know. With an AI
        // tutor that goes to the AI; it never loops on "tap a card".
        if (deps.makeLesson || ++s.heardFails >= P.failuresBeforePicker) { s.heardFails = 0; return handleDoubt(c, text, confidence); }
      }
      if (!chosen) return respond(c, L.msg.chooseCard, { heard: text, cards: s.last ? s.last.show.cards : [] });
      return startLesson(c, chosen);
    }

    case 'confirm': {
      let yes: boolean | null;
      if (card === 'yes') yes = true;
      else if (card === 'no') yes = false;
      else yes = nlu.yesNo(text, s.lang);
      // Not a plain yes/no but a whole new doubt ("nahi, mujhe digestive system ke baare mein
      // jaanna hai", or just asking something else): take it as that doubt.
      const words = text ? nlu.contentTokens(text, s.lang).length : 0;
      if (yes !== true && text && (words >= 3 || (yes === null && (words >= 2 || nlu.hasQuestionCue(text, s.lang))))) {
        const m = matchDoubt(text, lessonsFor(s.lang), confidence, { lang: s.lang, policy: P });
        const sameAsChecked = m.kind === 'one' && m.topic.id === s.candidates[0]?.id;
        if (!sameAsChecked && (deps.makeLesson || (m.kind === 'one' && m.exact))) return handleDoubt(c, text, confidence);
      }
      if (yes === null) {
        // Maybe the child just restated the doubt.
        const m = matchDoubt(text, lessonsFor(s.lang), confidence, { lang: s.lang, policy: P });
        if (m.kind === 'one' && m.topic.id !== s.candidates[0]?.id) return m.sure ? startLesson(c, m.topic, L.msg.letsLearn(m.topic.title)) : confirmTopic(c, m.topic, text);
        return respond(c, L.msg.sayYesNo, { heard: text, cards: yesNoCards(L) });
      }
      if (yes) return startLesson(c, s.candidates[0]);
      // "No": with an AI tutor, ask it what the child may really have said; offline-only,
      // offer the offline topics that sound like what was heard.
      const rejected = s.candidates[0];
      const alike = deps.makeLesson ? [] : similarTopics(s.pending || '', lessonsFor(s.lang), rejected ? [rejected.id] : [], 3, s.lang);
      // With an AI tutor, also ask what the child may really have said (the recogniser may have misheard).
      let ai: Clarify['options'] = [];
      if (deps.makeLesson && s.pending && rejected) {
        const reply = await deps.makeLesson(s.pending, s.lang, { confidence: 0.3, notAbout: rejected.title }).catch(() => null);
        if (reply && 'kind' in reply && reply.kind === 'clarify') {
          // Drop what's already shown and copies of the rejected topic (incl. plural "Fractions").
          // A one-letter difference is kept: "Friction" is a different topic from "Fraction".
          const key = (x: string) => nlu.normalize(x, s.lang).replace(/(es|s)$/, '');
          const taken = [rejected.title, ...alike.map((t) => t.title)].map(key);
          ai = reply.options.filter((o) => !taken.includes(key(o.title))).slice(0, 3);
        }
      }
      if (alike.length || ai.length) {
        return offerChoices(c, alike, L.msg.didYouMean([...alike.map((t) => t.title), ...ai.map((o) => o.title)]), s.pending, ai);
      }
      s.heardFails += 1;
      if (s.heardFails >= P.failuresBeforePicker) { s.heardFails = 0; return showPicker(c, L.msg.cantHear); }
      return askForDoubt(c, L.msg.sorryMisheard);
    }

    case 'question':
      if (card) return respond(c, `${L.msg.answerCards}`, { cards: s.last?.show.cards || [] });
      return handleAnswer(c, text, confidence);

    default:
      return askForDoubt(c);
  }
}
