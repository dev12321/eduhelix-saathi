// Saathi's conversation engine: one state machine per child session.
//
//   name -> ask -> (disambiguate | pick) -> confirm -> question <-> question ... -> recap -> ask
//
// Every turn returns what Saathi says aloud plus what the screen shows. The
// engine never answers a guessed question silently: it always confirms what it
// heard first, offers cards when two topics sound alike, and falls back to a
// picture topic picker after two failed attempts.
import * as nlu from './nlu';
import { matchDoubt } from './matcher';
import { TOPICS, byId } from './knowledge';
import type { Answer, Card, Lang, Lesson, Mood, Session, TurnDeps, TurnInput, TurnOutput } from './types';

const LOW_CONFIDENCE = 0.45; // below this the recogniser is mostly guessing
export const QUESTIONS_PER_TOPIC = 3;
const OFF_TOPIC = ['movie', 'film', 'game', 'pubg', 'free fire', 'freefire', 'song', 'gaana', 'गाना', 'फिल्म', 'गेम', 'cartoon', 'girlfriend', 'boyfriend', 'instagram', 'reel', 'reels'];
const PRAISE = ['Shabaash!', 'Bahut badhiya!', 'Ekdum sahi!', 'Wah, kamaal!'];
const YES_NO_CARDS: Card[] = [{ label: 'Haan', emoji: '👍', value: 'yes' }, { label: 'Nahi', emoji: '✋', value: 'no' }];

const pick = <T,>(arr: T[], i: number): T => arr[i % arr.length];
const now = () => new Date().toISOString();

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

function pickerCards(): Card[] {
  return TOPICS.map((t) => ({ label: t.title, sub: t.titleHi, emoji: t.emoji, value: 'topic:' + t.id }));
}

interface Extra { mood?: Mood; listen?: boolean; rate?: number; emoji?: string; cards?: Card[]; heard?: string | null; event?: 'recap' }

function respond(s: Session, say: string, extra: Extra = {}): TurnOutput {
  const out: TurnOutput = {
    say,
    mood: extra.mood || 'warm',
    state: s.state,
    listen: extra.listen !== false,
    rate: extra.rate || 1,
    show: {
      title: s.topic ? s.topic.title : null,
      titleHi: s.topic ? s.topic.titleHi ?? null : null,
      emoji: extra.emoji || (s.topic ? s.topic.emoji ?? null : null),
      subject: s.topic ? s.topic.subject ?? null : null,
      cards: extra.cards || [],
      stars: s.stars,
      progress: s.topic && s.state === 'question' ? { done: s.qIndex, total: s.topic.questions.length } : null,
      heard: extra.heard || null,
      name: s.name,
      visual: s.topic && s.state === 'question' ? s.topic.questions[s.qIndex]?.visual || s.topic.visual || null : null,
    },
    event: extra.event || null,
  };
  s.last = out;
  s.updatedAt = now();
  return out;
}

function greet(s: Session): TurnOutput {
  s.state = 'name';
  return respond(s, 'Namaste! Main Saathi hoon, tumhara padhai ka dost. Pehle batao, tumhara naam kya hai?', { mood: 'cheerful', emoji: '🙏' });
}

function askForDoubt(s: Session, prefix = ''): TurnOutput {
  s.state = 'ask';
  s.topic = null;
  s.candidates = [];
  s.pending = null;
  return respond(s, `${prefix}Apna sawal bolo. Maths ya science, kuch bhi. Hindi, English, dono mila ke bolo, chalega.`.trim(), { emoji: '🎤' });
}

function showPicker(s: Session, prefix: string): TurnOutput {
  s.state = 'pick';
  s.topic = null;
  return respond(s, `${prefix} Koi baat nahi. Neeche se ek topic chuno, ya uska naam bolo.`, { cards: pickerCards(), emoji: '👇' });
}

function confirmTopic(s: Session, topic: Lesson, heard: string): TurnOutput {
  s.state = 'confirm';
  s.candidates = [topic];
  return respond(s, `Aap pooch rahe ho: ${topic.title} kya hota hai, sahi?`, { heard, emoji: topic.emoji, cards: YES_NO_CARDS });
}

function startLesson(s: Session, topic: Lesson): TurnOutput {
  s.topic = topic;
  s.state = 'question';
  s.qIndex = 0;
  s.attempts = 0;
  s.heardFails = 0;
  s.lessonResults = [];
  return respond(s, `${topic.explain} Ab tum batao. ${topic.questions[0].q}`, { mood: 'calm' });
}

function finishLesson(s: Session): TurnOutput {
  const t = s.topic as Lesson;
  const correct = s.lessonResults.filter((r) => r.correct).length;
  s.stars += 1;
  const lesson = {
    topicId: t.id, title: t.title, subject: t.subject, emoji: t.emoji, next: t.next,
    correct, total: s.lessonResults.length,
    missed: s.lessonResults.filter((r) => !r.correct).map((r) => r.q),
    at: now(),
    source: t.source || 'offline',
  } as const;
  s.lessons.push({ ...lesson, missed: [...lesson.missed] });
  const name = s.name ? `${s.name}, ` : '';
  const say = `Shabaash ${name}aaj tumne ${t.title} seekha! ${lesson.total} mein se ${correct} sahi. Ye lo ek star! Aur koi sawal hai? Bolo.`;
  s.state = 'ask';
  const out = respond(s, say, { mood: 'excited', emoji: '⭐', event: 'recap' });
  s.topic = null;
  out.show.title = t.title;
  return out;
}

export function evaluate(answer: Answer, text: string): boolean | null {
  const quantities = nlu.extractQuantities(text);
  const choose = <T,>(list: T[]): T | undefined => ('pick' in answer && answer.pick === 'first' ? list[0] : list[list.length - 1]);
  switch (answer.kind) {
    case 'number': {
      const got = choose(quantities.filter((x) => x.type === 'number'));
      return got ? got.value === answer.value : null;
    }
    case 'fraction': {
      const got = choose(quantities.filter((x): x is Extract<typeof x, { type: 'fraction' }> => x.type === 'fraction'));
      if (!got) return quantities.length ? false : null;
      return got.n * answer.d === answer.n * got.d;
    }
    case 'yesno': {
      const yn = nlu.yesNo(text);
      return yn === null ? null : yn === answer.value;
    }
    case 'words': {
      const norm = nlu.normalize(text);
      const toks = nlu.tokens(text);
      const hit = (list: string[]) => list.some((w) => nlu.hasPhrase(norm, w) || toks.some((t) => t.length >= 5 && nlu.levenshtein(t, nlu.normalize(w)) === 1));
      if (hit(answer.accept)) return true;
      if (hit(answer.reject || [])) return false;
      return null;
    }
    default:
      return null;
  }
}

function handleAnswer(s: Session, text: string): TurnOutput {
  const t = s.topic as Lesson;
  const q = t.questions[s.qIndex];
  const dontKnow = nlu.isDontKnow(text);
  const verdict = dontKnow ? false : evaluate(q.answer, text);
  const total = Math.min(QUESTIONS_PER_TOPIC, t.questions.length);

  if (verdict === null) {
    // No answer found in what was said: ask again without counting a miss.
    return respond(s, `Mujhe jawab samajh nahi aaya. ${q.q}`, { heard: text });
  }

  if (verdict) {
    s.lessonResults.push({ q: q.q, correct: true, attempts: s.attempts + 1 });
    const praise = pick(PRAISE, s.qIndex + s.turns);
    s.qIndex += 1;
    s.attempts = 0;
    if (s.qIndex >= total) {
      const out = finishLesson(s);
      out.say = `${praise} ${out.say}`;
      return out;
    }
    return respond(s, `${praise} Ab thoda mushkil wala. ${t.questions[s.qIndex].q}`, { heard: text, mood: 'excited', emoji: '✅' });
  }

  // Wrong or "pata nahi". Never say "galat".
  s.attempts += 1;
  const opener = dontKnow ? 'Koi baat nahi!' : 'Achha try!';
  if (s.attempts === 1) {
    return respond(s, `${opener} Ek aur tareeke se samjhaata hoon. ${t.explainAlt} Ab batao. ${q.q}`, { heard: text, mood: 'encouraging', emoji: '💡' });
  }
  if (s.attempts === 2) {
    return respond(s, `${opener} Ek hint deta hoon. ${q.hint} Ab batao?`, { heard: text, mood: 'encouraging', emoji: '🔍' });
  }
  // Third miss: give the answer kindly and move on.
  s.lessonResults.push({ q: q.q, correct: false, attempts: s.attempts });
  s.qIndex += 1;
  s.attempts = 0;
  const reveal = `Jawab hai ${q.say}. Koi baat nahi, agli baar pakka!`;
  if (s.qIndex >= total) {
    const out = finishLesson(s);
    out.say = `${reveal} ${out.say}`;
    return out;
  }
  return respond(s, `${reveal} Chalo agla sawal. ${t.questions[s.qIndex].q}`, { heard: text, mood: 'calm', emoji: '🙂' });
}

const replay = (s: Session, rate?: number): TurnOutput => (s.last ? { ...s.last, ...(rate ? { rate } : {}) } : greet(s));

/** One conversational turn. Mutates the session. */
export async function turn(s: Session, input: TurnInput, deps: TurnDeps = {}): Promise<TurnOutput> {
  s.turns += 1;
  switch (input.action) {
    case 'start': return greet(s);
    case 'repeat': return replay(s);
    case 'slower': return replay(s, 0.75);
    case 'new-doubt': return askForDoubt(s);
    case 'silence': return respond(s, 'Koi baat nahi, aaram se bolo. Main sun raha hoon.', { mood: 'calm' });
    default: break;
  }

  const text = String(input.text || '').trim();
  const confidence = typeof input.confidence === 'number' ? input.confidence : 1;
  const card = input.card || null;

  // Voice shortcuts work in every state.
  if (!card && text && nlu.isSlowerRequest(text)) return replay(s, 0.75);
  if (!card && text && nlu.isRepeatRequest(text)) return replay(s);

  // Too noisy or too little to work with.
  if (!card && (!text || (confidence < LOW_CONFIDENCE && s.state !== 'name'))) {
    s.heardFails += 1;
    if (s.heardFails >= 2 && (s.state === 'ask' || s.state === 'pick')) {
      s.heardFails = 0;
      return showPicker(s, 'Thoda shor lag raha hai.');
    }
    return respond(s, 'Thoda shor hai, phir se bolo? Ho sake toh kisi shaant jagah se.', { heard: text || null, mood: 'calm', emoji: '🔇' });
  }

  switch (s.state) {
    case 'name': {
      // A child who skips the name and asks a doubt straight away: treat it as the doubt.
      if (matchDoubt(text, TOPICS, confidence).kind !== 'none' || nlu.looksLikeQuestion(text)) {
        s.state = 'ask';
        return turn(s, { text, confidence }, deps);
      }
      const name = nlu.extractFirstName(text);
      if (!name) return respond(s, 'Mujhe naam sunai nahi diya. Apna pehla naam bolo?', { heard: text });
      s.name = name; // first name only, nothing else is stored about the child
      return askForDoubt(s, `Achha ${name}! Milke khushi hui. `);
    }

    case 'ask':
    case 'pick': {
      if (card && card.startsWith('topic:')) {
        const t = byId[card.slice(6)];
        if (t) return startLesson(s, t);
      }
      const m = matchDoubt(text, TOPICS, confidence);
      if (m.kind === 'one') {
        s.heardFails = 0;
        s.pending = text;
        return confirmTopic(s, m.topic, text);
      }
      if (m.kind === 'ambiguous') {
        s.heardFails = 0;
        s.state = 'disambiguate';
        s.candidates = m.topics;
        const [a, b] = m.topics;
        return respond(s, `${a.title} ya ${b.title}? Kaunsa poochna chahte ho?`, {
          heard: text,
          emoji: '🤔',
          cards: m.topics.map((t) => ({ label: t.title, sub: t.titleHi, emoji: t.emoji, value: 'topic:' + t.id })),
        });
      }
      const norm = nlu.normalize(text);
      if (OFF_TOPIC.some((w) => nlu.hasPhrase(norm, w))) {
        return respond(s, 'Ye toh school ka sawal nahi lagta! Chalo, maths ya science ka koi sawal poocho.', { heard: text, mood: 'playful', emoji: '😄' });
      }
      // Not in the offline lesson bank: ask the AI tutor plugin, if one is available.
      const lesson = deps.makeLesson ? await deps.makeLesson(text, s.lang).catch(() => null) : null;
      if (lesson) {
        s.pending = text;
        s.state = 'confirm';
        s.candidates = [lesson];
        return respond(s, `Aap pooch rahe ho: ${(lesson.restated || lesson.title).replace(/[\s?.!।]+$/u, '')}, sahi?`, { heard: text, emoji: lesson.emoji, cards: YES_NO_CARDS });
      }
      s.unsure.push({ doubt: text, at: now(), reason: deps.makeLesson ? 'ai-failed' : 'not-in-offline-lessons' });
      s.heardFails += 1;
      if (s.heardFails >= 2) { s.heardFails = 0; return showPicker(s, 'Ye sawal abhi mere paas nahi hai.'); }
      return respond(s, 'Hmm, ye sawal mujhe samajh nahi aaya. Ek baar aur, thoda alag tareeke se bolo?', { heard: text, emoji: '🤔' });
    }

    case 'disambiguate': {
      let chosen: Lesson | undefined;
      if (card && card.startsWith('topic:')) chosen = s.candidates.find((t) => 'topic:' + t.id === card);
      if (!chosen && text) {
        const m = matchDoubt(text, s.candidates, 1);
        if (m.kind === 'one') chosen = m.topic;
        else {
          const norm = nlu.normalize(text);
          if (['pehla', 'pehle', 'पहला', 'पहले', 'first', 'ek'].some((w) => nlu.hasPhrase(norm, w))) chosen = s.candidates[0];
          if (['doosra', 'dusra', 'दूसरा', 'second'].some((w) => nlu.hasPhrase(norm, w))) chosen = s.candidates[1];
        }
      }
      if (!chosen) {
        const [a, b] = s.candidates;
        return respond(s, `${a.title} ya ${b.title}? Card dabao, ya naam bolo.`, { heard: text, cards: s.last ? s.last.show.cards : [] });
      }
      return startLesson(s, chosen);
    }

    case 'confirm': {
      let yes: boolean | null;
      if (card === 'yes') yes = true;
      else if (card === 'no') yes = false;
      else yes = nlu.yesNo(text);
      if (yes === null) {
        // Maybe the child just restated the doubt.
        const m = matchDoubt(text, TOPICS, confidence);
        if (m.kind === 'one' && m.topic !== s.candidates[0]) return confirmTopic(s, m.topic, text);
        return respond(s, 'Haan ya nahi bolo, ya neeche button dabao.', { heard: text, cards: YES_NO_CARDS });
      }
      if (yes) return startLesson(s, s.candidates[0]);
      s.heardFails += 1;
      if (s.heardFails >= 2) { s.heardFails = 0; return showPicker(s, 'Lagta hai main theek se sun nahi pa raha.'); }
      return askForDoubt(s, 'Sorry, main galat samjha. ');
    }

    case 'question':
      return handleAnswer(s, text);

    default:
      return askForDoubt(s);
  }
}
