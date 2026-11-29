// Saathi's conversation engine: one state machine per child session.
//
//   name -> ask -> (disambiguate) -> confirm -> question <-> question ... -> recap -> ask
//
// Every turn returns what Saathi says aloud plus what the screen shows. The
// engine never answers a guessed question silently: it always confirms what it
// heard first, offers cards when two topics sound alike, and falls back to a
// picture topic picker after two failed attempts.
const nlu = require('./nlu');
const { matchDoubt } = require('./matcher');
const { TOPICS, byId } = require('./knowledge');

const LOW_CONFIDENCE = 0.45; // below this the recogniser is mostly guessing
const QUESTIONS_PER_TOPIC = 3;
const OFF_TOPIC = ['movie', 'film', 'game', 'pubg', 'free fire', 'freefire', 'song', 'gaana', 'गाना', 'फिल्म', 'गेम', 'cartoon', 'girlfriend', 'boyfriend', 'instagram', 'reel', 'reels'];

const PRAISE = ['Shabaash!', 'Bahut badhiya!', 'Ekdum sahi!', 'Wah, kamaal!'];
const pick = (arr, i) => arr[i % arr.length];

function newSession({ id, lang = 'hi' }) {
  return {
    id,
    lang,
    name: null,
    state: 'name',
    topic: null, // a lesson object (from the bank or the LLM)
    candidates: [],
    pending: null, // the doubt text waiting for confirmation
    qIndex: 0,
    attempts: 0,
    heardFails: 0,
    lessonResults: [],
    lessons: [], // finished lessons for the parent screen
    unsure: [], // doubts Saathi could not answer, for teacher review
    stars: 0,
    turns: 0,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    last: null,
  };
}

function pickerCards() {
  return TOPICS.map((t) => ({ label: t.title, sub: t.titleHi, emoji: t.emoji, value: 'topic:' + t.id }));
}

function respond(s, say, extra = {}) {
  const out = {
    say,
    mood: extra.mood || 'warm',
    state: s.state,
    listen: extra.listen !== false,
    rate: extra.rate || 1,
    show: {
      title: s.topic ? s.topic.title : null,
      titleHi: s.topic ? s.topic.titleHi : null,
      emoji: extra.emoji || (s.topic ? s.topic.emoji : null),
      subject: s.topic ? s.topic.subject : null,
      cards: extra.cards || [],
      stars: s.stars,
      progress: s.topic && (s.state === 'question') ? { done: s.qIndex, total: s.topic.questions.length } : null,
      heard: extra.heard || null,
      name: s.name,
    },
    event: extra.event || null,
  };
  s.last = out;
  s.updatedAt = new Date().toISOString();
  return out;
}

function greet(s) {
  s.state = 'name';
  return respond(s, 'Namaste! Main Saathi hoon, tumhara padhai ka dost. Pehle batao, tumhara naam kya hai?', { mood: 'cheerful', emoji: '🙏' });
}

function askForDoubt(s, prefix = '') {
  s.state = 'ask';
  s.topic = null;
  s.candidates = [];
  s.pending = null;
  return respond(s, `${prefix}Apna sawal bolo. Maths ya science, kuch bhi. Hindi, English, dono mila ke bolo, chalega.`.trim(), { emoji: '🎤' });
}

function showPicker(s, prefix) {
  s.state = 'pick';
  s.topic = null;
  return respond(s, `${prefix} Koi baat nahi. Neeche se ek topic chuno, ya uska naam bolo.`, { cards: pickerCards(), emoji: '👇' });
}

function confirmTopic(s, topic, heard) {
  s.state = 'confirm';
  s.candidates = [topic];
  return respond(s, `Aap pooch rahe ho: ${topic.title} kya hota hai, sahi?`, {
    heard,
    emoji: topic.emoji,
    cards: [{ label: 'Haan', emoji: '👍', value: 'yes' }, { label: 'Nahi', emoji: '✋', value: 'no' }],
  });
}

function startLesson(s, topic) {
  s.topic = topic;
  s.state = 'question';
  s.qIndex = 0;
  s.attempts = 0;
  s.heardFails = 0;
  s.lessonResults = [];
  const q = topic.questions[0];
  return respond(s, `${topic.explain} Ab tum batao. ${q.q}`, { mood: 'calm' });
}

function finishLesson(s) {
  const t = s.topic;
  const correct = s.lessonResults.filter((r) => r.correct).length;
  s.stars += 1;
  const lesson = {
    topicId: t.id, title: t.title, subject: t.subject, emoji: t.emoji, next: t.next,
    correct, total: s.lessonResults.length,
    missed: s.lessonResults.filter((r) => !r.correct).map((r) => r.q),
    at: new Date().toISOString(),
    source: t.source || 'offline',
  };
  s.lessons.push(lesson);
  const name = s.name ? `${s.name}, ` : '';
  const say = `Shabaash ${name}aaj tumne ${t.title} seekha! ${lesson.total} mein se ${correct} sahi. Ye lo ek star! Aur koi sawal hai? Bolo.`;
  s.state = 'ask';
  const out = respond(s, say, { mood: 'excited', emoji: '⭐', event: 'recap' });
  s.topic = null;
  out.show.title = t.title;
  return out;
}

function evaluate(answer, text) {
  const quantities = nlu.extractQuantities(text);
  const choose = (list) => (answer.pick === 'first' ? list[0] : list[list.length - 1]);
  switch (answer.kind) {
    case 'number': {
      const nums = quantities.filter((x) => x.type === 'number');
      const got = choose(nums);
      return got ? got.value === answer.value : null;
    }
    case 'fraction': {
      const fr = quantities.filter((x) => x.type === 'fraction');
      const got = choose(fr);
      if (!got) return quantities.length ? false : null;
      return got.n * answer.d === answer.n * got.d;
    }
    case 'yesno': {
      const yn = nlu.yesNo(text);
      return yn === null ? null : yn === answer.value;
    }
    case 'words': {
      const norm = nlu.normalize(text);
      const hit = (list) => list.some((w) => nlu.hasPhrase(norm, w) || nlu.tokens(text).some((t) => t.length >= 5 && nlu.levenshtein(t, nlu.normalize(w)) === 1));
      if (hit(answer.accept)) return true;
      if (hit(answer.reject || [])) return false;
      return null;
    }
    default:
      return null;
  }
}

function handleAnswer(s, text) {
  const t = s.topic;
  const q = t.questions[s.qIndex];
  const dontKnow = nlu.isDontKnow(text);
  const verdict = dontKnow ? false : evaluate(q.answer, text);

  if (verdict === null) {
    // We couldn't find an answer in what was said: ask again, without counting a miss.
    return respond(s, `Mujhe jawab samajh nahi aaya. ${q.q}`, { heard: text });
  }

  if (verdict) {
    s.lessonResults.push({ q: q.q, correct: true, attempts: s.attempts + 1 });
    const praise = pick(PRAISE, s.qIndex + s.turns);
    s.qIndex += 1;
    s.attempts = 0;
    if (s.qIndex >= Math.min(QUESTIONS_PER_TOPIC, t.questions.length)) {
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
  if (s.qIndex >= Math.min(QUESTIONS_PER_TOPIC, t.questions.length)) {
    const out = finishLesson(s);
    out.say = `${reveal} ${out.say}`;
    return out;
  }
  return respond(s, `${reveal} Chalo agla sawal. ${t.questions[s.qIndex].q}`, { heard: text, mood: 'calm', emoji: '🙂' });
}

/**
 * One conversational turn.
 * @param {object} s session (mutated)
 * @param {{text?: string, confidence?: number, card?: string, action?: string}} input
 * @param {{ llm?: { available: () => boolean, makeLesson: (doubt, lang) => Promise<object|null> } }} deps
 */
async function turn(s, input, deps = {}) {
  s.turns += 1;
  if (input.action === 'start') return greet(s);
  if (input.action === 'repeat') return s.last ? { ...s.last } : greet(s);
  if (input.action === 'slower') return s.last ? { ...s.last, rate: 0.75 } : greet(s);
  if (input.action === 'new-doubt') return askForDoubt(s);
  if (input.action === 'silence') {
    return respond(s, 'Koi baat nahi, aaram se bolo. Main sun raha hoon.', { mood: 'calm' });
  }

  const text = String(input.text || '').trim();
  const confidence = typeof input.confidence === 'number' ? input.confidence : 1;
  const card = input.card || null;

  // Voice shortcuts work in every state.
  if (!card && text && nlu.isSlowerRequest(text)) return s.last ? { ...s.last, rate: 0.75 } : greet(s);
  if (!card && text && nlu.isRepeatRequest(text)) return s.last ? { ...s.last } : greet(s);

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
      // Not in the offline lesson bank: ask the AI tutor if a key is set.
      if (deps.llm && deps.llm.available()) {
        const lesson = await deps.llm.makeLesson(text, s.lang).catch(() => null);
        if (lesson) {
          s.pending = text;
          s.state = 'confirm';
          s.candidates = [lesson];
          return respond(s, `Aap pooch rahe ho: ${lesson.restated || lesson.title}, sahi?`, {
            heard: text, emoji: lesson.emoji,
            cards: [{ label: 'Haan', emoji: '👍', value: 'yes' }, { label: 'Nahi', emoji: '✋', value: 'no' }],
          });
        }
      }
      s.unsure.push({ doubt: text, at: new Date().toISOString(), reason: deps.llm && deps.llm.available() ? 'ai-failed' : 'not-in-offline-lessons' });
      s.heardFails += 1;
      if (s.heardFails >= 2) { s.heardFails = 0; return showPicker(s, 'Ye sawal abhi mere paas nahi hai.'); }
      return respond(s, 'Hmm, ye sawal mujhe samajh nahi aaya. Ek baar aur, thoda alag tareeke se bolo?', { heard: text, emoji: '🤔' });
    }

    case 'disambiguate': {
      let chosen = null;
      if (card && card.startsWith('topic:')) chosen = s.candidates.find((t) => 'topic:' + t.id === card);
      if (!chosen && text) {
        const m = matchDoubt(text, s.candidates, 1);
        if (m.kind === 'one') chosen = m.topic;
        else {
          // "pehla" / "doosra" (first / second)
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
      let yes = null;
      if (card === 'yes') yes = true;
      else if (card === 'no') yes = false;
      else yes = nlu.yesNo(text);
      if (yes === null) {
        // Maybe the child just restated the doubt.
        const m = matchDoubt(text, TOPICS, confidence);
        if (m.kind === 'one' && m.topic !== s.candidates[0]) return confirmTopic(s, m.topic, text);
        return respond(s, 'Haan ya nahi bolo, ya neeche button dabao.', { heard: text, cards: s.last ? s.last.show.cards : [] });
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

module.exports = { newSession, turn, evaluate, QUESTIONS_PER_TOPIC };
